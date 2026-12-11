import type { Prisma } from '@prisma/client';
import { db } from './db';
import { periodOf } from './commission';
import { minorUnitOfEntry } from './commission-rules';
import { roundMinor } from './money';
import { zonedTimeToInstant } from './business-calendar';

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
 * The daily prize (ج٥) is NOT a base for this percent: `EXCLUDED_FROM_TEAM_SHARE` names the metrics left out, and ج٥ adds its own there.
 */

/** The rule type of a supervisor's percent, kept apart from the three types a person's own rule has (`COMMISSION_TYPES`) so no old path can read it. */
export const TEAM_PERCENT = 'TEAM_PERCENT';
/** The metric such a rule carries — a label, never counted: the period accrual of `measure` never sees a rule of this type. */
export const TEAM_METRIC = 'TEAM_COMMISSION';
/** What the editor PRE-FILLS (the owner's decision of 2026-12-11), never what the engine assumes for a rule that names none. */
export const DEFAULT_TEAM_PERCENT = 20;
export const TEAM_PERCENT_BOUNDS = { min: 0.01, max: 100 } as const;

/** The metrics of a member's rule that are not a base for the supervisor's percent. Empty until the daily prize (ج٥) exists; it adds its metric here. */
const EXCLUDED_FROM_TEAM_SHARE: string[] = [];

/** How many member entries one supervisor's people are shared in one run — the next run takes the rest, so a long backlog never holds the job. */
const SHARES_PER_RUN = 500;

export function isTeamRule(rule: { type?: string | null }): boolean {
  return rule.type === TEAM_PERCENT;
}

/** The supervisor's share of one member entry, rounded by the entry's own currency decimals. */
export function teamShare(entryAmount: number, percent: number, minorUnit: number): number {
  return roundMinor(Math.max(0, (entryAmount * percent) / 100), minorUnit);
}

/** Why the percent may not be saved — null when it may. */
export function teamPercentProblem(percent: unknown): string | null {
  if (typeof percent !== 'number' || !Number.isFinite(percent)) return 'أدخل نسبة المشرف';
  if (percent < TEAM_PERCENT_BOUNDS.min || percent > TEAM_PERCENT_BOUNDS.max) {
    return `نسبة المشرف من ${TEAM_PERCENT_BOUNDS.min} إلى ${TEAM_PERCENT_BOUNDS.max}`;
  }
  return null;
}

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
  params: { companyId: string; storeId: string; now: Date; minorUnit: number; currencyCode: string }
): Promise<TeamAccrualResult> {
  const out: TeamAccrualResult = { created: 0, amount: 0, reversed: 0 };

  // An ENDED rule is switched off at once, yet an entry written before its end may not have been shared yet, and a reversal arrives whenever it arrives.
  const rules = await tx.commissionRule.findMany({
    where: {
      companyId: params.companyId,
      storeId: params.storeId,
      type: TEAM_PERCENT,
      appliesToUserId: { not: null },
      OR: [{ isActive: true }, { effectiveTo: { not: null } }],
    },
  });

  for (const rule of rules) {
    const supervisor = await tx.user.findFirst({
      where: { id: rule.appliesToUserId!, companyId: params.companyId },
      select: { id: true, role: true, status: true },
    });
    if (!supervisor) continue;
    const percent = Number(rule.value);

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
        const until = [s.validTo, rule.effectiveTo].filter((d): d is Date => d !== null).sort((a, b) => a.getTime() - b.getTime())[0];
        const entries = await tx.commissionEntry.findMany({
          where: {
            companyId: params.companyId,
            userId: s.memberId,
            amount: { gt: 0 },
            status: { in: ['ACCRUED', 'PAYABLE', 'PAID'] },
            sourceEntryId: null,
            // Not a base twice: a share is never shared again, and an entry already reversed is not shared at all.
            reversedBy: null,
            rule: { is: { storeId: params.storeId, metric: { notIn: EXCLUDED_FROM_TEAM_SHARE } } },
            createdAt: { gte: from, ...(until ? { lt: until } : {}) },
            teamShares: { none: { ruleId: rule.id } },
          },
          orderBy: { createdAt: 'asc' },
          take: SHARES_PER_RUN,
        });
        for (const entry of entries) {
          const amount = teamShare(Number(entry.amount), percent, minorUnitOfEntry(entry.currencyCode, params.minorUnit, params.currencyCode));
          if (amount <= 0) continue;
          await tx.commissionEntry.create({
            data: {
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
            },
          });
          out.created++;
          out.amount += amount;
        }
      }
    }

    // 2) A member entry that came back (the order was returned) takes its share with it — exactly that share, through the link.
    const staleShares = await tx.commissionEntry.findMany({
      where: {
        companyId: params.companyId,
        ruleId: rule.id,
        sourceEntryId: { not: null },
        amount: { gt: 0 },
        status: { in: ['ACCRUED', 'PAYABLE', 'PAID'] },
        reversedBy: null,
        sourceEntry: { is: { reversedBy: { isNot: null } } },
      },
      take: SHARES_PER_RUN,
    });
    for (const share of staleShares) {
      await tx.commissionEntry.create({
        data: {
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
        },
      });
      out.reversed++;
    }
  }
  return out;
}
