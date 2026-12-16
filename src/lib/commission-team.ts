import type { Prisma } from '@prisma/client';
import { db } from './db';
import { periodOf } from './commission';
import { minorUnitOfEntry } from './commission-rules';
import { zonedParts, zonedTimeToInstant } from './business-calendar';
import { TEAM_PERCENT, teamShare } from './commission-team-shared';
import { RANK_PRIZE } from './commission-rank';

type Tx = Prisma.TransactionClient | typeof db;

/**
 * نسبة المشرف (ج٤ of the commission plan): «المشرفة تأخذ ٢٠٪ مما حصّلته بناتها».
 *
 * A supervisor's percent is NOT taken out of her people's pay: it is a second entry, in HER name, for a percent of each entry one of them earned. The member
 * keeps every piece of what she earned; the owner pays the supervisor's share on top. That is why this file never edits or deletes a member's entry — it only
 * reads them and writes the supervisor's own.
 *
 * ONE SHARE PER MEMBER ENTRY, linked to it (`sourceEntryId`). The plan said one entry per period over the sum; a share per entry is the same sum, and it
 * answers two things a period sum cannot: (1) an entry that lands in the ledger AFTER the span was summed (a «كل N يوم» entry matures days later) is simply
 * picked up on the next run, never missed; (2) a member entry that is reversed later finds ITS share by the link and reverses exactly that share — never
 * «proportionally» by a guess. Nothing in the delivery path is touched: the job reads the ledger afterwards, hourly, and running it twice changes nothing.
 *
 * What counts as a member's entry: positive, ACCRUED / PAYABLE / PAID, a real rule's of THIS store, written while she was under the supervisor (the
 * supervision's dates are read against the entry's own creation time), inside the rule's own dates, and never itself a share (a supervisor's pay is not a
 * member's, so nothing is taken a percent of twice). No conversion anywhere: a share is in its source's currency.
 *
 * The daily prize (ج٥) is NOT a base for this percent: `EXCLUDED_FROM_TEAM_SHARE` names the metrics left out, and it is there.
 */

/** The metrics of a member's rule that are not a base for the supervisor's percent: the daily prize (ج٥) is the member's own, not a thing her supervisor takes a percent of. */
const EXCLUDED_FROM_TEAM_SHARE: string[] = [RANK_PRIZE];

/** How long after a rule ENDS the job still looks at it: a late entry is shared and a return is reversed within this, and after it a settled rule costs the hourly job nothing. */
const GRACE_DAYS = 180;

/** How many member entries one supervisor's people are shared in one run — the next run takes the rest, so a long backlog never holds the job. */
const SHARES_PER_RUN = 500;

/**
 * The instant a calendar day (`YYYY-MM-DD`, the STORE's own) begins — `plusDays` 1 gives the start of the day AFTER it, which is how «until this day, inclusive»
 * becomes the exclusive end a supervision keeps. Null for a date that does not exist («2026-02-31»), which would reach the database as an invalid one.
 */
export function storeDayStart(timeZone: string, ymd: string, plusDays = 0): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(ymd);
  if (!m) return null;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const check = new Date(Date.UTC(y, mo - 1, d));
  if (check.getUTCFullYear() !== y || check.getUTCMonth() !== mo - 1 || check.getUTCDate() !== d) return null;
  const day = new Date(Date.UTC(y, mo - 1, d + plusDays));
  return zonedTimeToInstant(timeZone, day.getUTCFullYear(), day.getUTCMonth() + 1, day.getUTCDate(), 0, 0);
}

/** Today's date in the STORE's own calendar as `YYYY-MM-DD` — what «not before today» is judged by, so the editor and the door agree on the day. */
export function storeToday(timeZone: string, now = new Date()): string {
  const p = zonedParts(now, timeZone);
  return `${p.year}-${String(p.month).padStart(2, '0')}-${String(p.day).padStart(2, '0')}`;
}

export interface TeamAccrualResult {
  /** Supervisor shares written. */
  created: number;
  /** Their sum — a head-count of the money, mixed currencies, for the job's log only. */
  amount: number;
  /** Shares reversed because the member entry they were a percent of was reversed. */
  reversed: number;
}

/**
 * Write the supervisors' shares of one store, and reverse the ones whose source was reversed. Idempotent: one share per (rule, member entry) is the
 * database's own rule, and a share whose source is already reversed is never written.
 */
export async function accrueForTeams(
  tx: Tx,
  params: { companyId: string; storeId: string; timeZone: string; now: Date; minorUnit: number; currencyCode: string }
): Promise<TeamAccrualResult> {
  const out: TeamAccrualResult = { created: 0, amount: 0, reversed: 0 };

  // An ENDED rule is switched off at once, yet an entry written before its end may not have been shared yet, and a reversal arrives whenever it arrives.
  const rules = await tx.commissionRule.findMany({
    where: {
      companyId: params.companyId,
      storeId: params.storeId,
      type: TEAM_PERCENT,
      appliesToUserId: { not: null },
      OR: [{ isActive: true }, { effectiveTo: { gte: new Date(params.now.getTime() - GRACE_DAYS * 86_400_000) } }],
    },
  });

  for (const rule of rules) {
    const supervisor = await tx.user.findFirst({
      where: { id: rule.appliesToUserId!, companyId: params.companyId },
      select: { id: true, role: true, status: true },
    });
    if (!supervisor) continue;
    const percent = Number(rule.value);
    // An entry too small to earn her even the smallest unit would stay «unshared» for ever and be re-read every hour, crowding out newer ones: it is not asked for.
    // Judged at the finest decimals any currency has (3): a foreign-currency entry rounds by its own, and a floor from the store's coarser unit would drop shares that are real.
    const smallest = (0.5 / 10 ** 3) * (100 / percent);

    // 1) The shares of entries written inside the rule's own dates, while the person was under her.
    if (supervisor.status === 'ACTIVE') {
      const supervisions = await tx.commissionSupervision.findMany({
        where: {
          companyId: params.companyId,
          storeId: params.storeId,
          supervisorId: supervisor.id,
          validFrom: { lte: params.now },
          OR: [{ validTo: null }, { validTo: { gt: rule.effectiveFrom } }],
        },
      });
      for (const s of supervisions) {
        const from = s.validFrom > rule.effectiveFrom ? s.validFrom : rule.effectiveFrom;
        // A rule's last day is a calendar DATE (the ordinary door stores it as that day at 23:59:59 UTC): its end is the start of the next day in the STORE's calendar, as a supervision's is.
        const ruleEnd = rule.effectiveTo ? storeDayStart(params.timeZone, rule.effectiveTo.toISOString().slice(0, 10), 1) : null;
        const until = [s.validTo, ruleEnd].filter((d): d is Date => d !== null).sort((a, b) => a.getTime() - b.getTime())[0];
        const entries = await tx.commissionEntry.findMany({
          where: {
            companyId: params.companyId,
            userId: s.memberId,
            amount: { gte: smallest },
            status: { in: ['ACCRUED', 'PAYABLE', 'PAID'] },
            sourceEntryId: null,
            // Not a base twice: a share is never shared again, and an entry already reversed is not shared at all.
            reversedBy: { is: null },
            rule: { is: { storeId: params.storeId, metric: { notIn: EXCLUDED_FROM_TEAM_SHARE } } },
            // WHEN SHE WAS UNDER A SUPERVISOR is judged by the WORK's period, not by the day the row was written: an ordinary entry is written just after its span closes, so its
            // creation time says «that period»; a REPLACEMENT (`replacesEntryId`, written by a return days later) would say «today» and hand the share to whoever supervises
            // today. It carries the original span verbatim, so its span's end is the date — the same one the entry it replaces was judged by, on every hop of a chain.
            // An ORDER entry that replaces one (A-081: the real delivery after «تراجع عن التسليم») has no span (`periodEnd` NULL, so the second arm never holds it): it is
            // the work of the day it was written, like any order entry — dated by its creation, or the supervisor whose share of the cancelled entry was reversed earns nothing.
            OR: [
              { replacesEntryId: null, createdAt: { gte: from, ...(until ? { lt: until } : {}) } },
              { replacesEntryId: { not: null }, periodEnd: { gte: from, ...(until ? { lt: until } : {}) } },
              { replacesEntryId: { not: null }, orderId: { not: null }, createdAt: { gte: from, ...(until ? { lt: until } : {}) } },
            ],
            // Never two shares of one entry for one supervisor — not even from two rules that overlap by an hour.
            teamShares: { none: { userId: supervisor.id, rule: { is: { type: TEAM_PERCENT } } } },
          },
          orderBy: { createdAt: 'asc' },
          take: SHARES_PER_RUN,
        });
        const shares = entries.flatMap((entry) => {
          const amount = teamShare(Number(entry.amount), percent, minorUnitOfEntry(entry.currencyCode, params.minorUnit, params.currencyCode));
          return amount > 0
            ? [{
                companyId: params.companyId,
                orderId: null,
                userId: supervisor.id,
                role: supervisor.role,
                ruleId: rule.id,
                amount,
                currencyCode: entry.currencyCode,
                status: 'ACCRUED',
                // The month it is WRITTEN in: a month the owner already approved is closed, and a late share must not land in it.
                periodMonth: periodOf(params.now),
                tierLabel: `${percent}٪ من عمولة الفريق`,
                sourceEntryId: entry.id,
              }]
            : [];
        });
        // One round trip, and `skipDuplicates` on the unique (rule, source entry): a parallel run of the job writes each share once between them.
        const written = shares.length ? await tx.commissionEntry.createMany({ data: shares, skipDuplicates: true }) : { count: 0 };
        out.created += written.count;
        // The log's figure counts only what was really written: a duplicate skipped by the database is not money.
        if (written.count === shares.length) out.amount += shares.reduce((sum, x) => sum + x.amount, 0);
      }
    }

    // 2) A member entry that came back (the order was returned) takes its share with it — exactly that share, through the link.
    const staleShares = await tx.commissionEntry.findMany({
      where: {
        companyId: params.companyId,
        ruleId: rule.id,
        sourceEntryId: { not: null },
        amount: { gt: 0 },
        createdAt: { gte: new Date(params.now.getTime() - GRACE_DAYS * 86_400_000) },
        status: { in: ['ACCRUED', 'PAYABLE', 'PAID'] },
        reversedBy: { is: null },
        sourceEntry: { is: { reversedBy: { isNot: null } } },
      },
      take: SHARES_PER_RUN,
    });
    if (staleShares.length > 0) {
      const reversals = await tx.commissionEntry.createMany({
        data: staleShares.map((share) => ({
          companyId: share.companyId,
          orderId: null,
          userId: share.userId,
          role: share.role,
          ruleId: share.ruleId,
          amount: Number(share.amount) * -1,
          currencyCode: share.currencyCode,
          status: 'REVERSED',
          // As every reversal: it lands in the CURRENT month, an approved one is closed.
          periodMonth: periodOf(params.now),
          reversalOfId: share.id,
          reversalReason: 'عُكست عمولة عضو الفريق التي هذه نسبتها',
        })),
        // `reversalOfId` is unique: a parallel run reverses a share once between them.
        skipDuplicates: true,
      });
      out.reversed += reversals.count;
    }
  }
  return out;
}
