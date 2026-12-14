import type { Prisma } from '@prisma/client';
import { db } from './db';
import { periodOf } from './commission';
import { periodEarning, type PeriodRule } from './commission-period';
import { TEAM_PERCENT } from './commission-team-shared';

type Tx = Prisma.TransactionClient | typeof db;

/**
 * A RETURNED ORDER TAKES ITS SHARE OUT OF THE PERIOD ENTRIES TOO (CM-P1).
 *
 * `reverseForOrder` cancels the entries an order EARNED (they carry its id). A period entry — «٢٢ طلب باليوم × ٥٠٠» — carries no order: the order is one of the
 * twenty-two it counted, and when it comes back the entry went on holding the full eleven thousand, payable since the day it was written. «ما في عمولة على طلب راجع».
 *
 * WHAT THIS DOES, in the return's own transaction, for each period entry that COULD have counted the order (her span holds the order's delivery — or its
 * confirmation, for the delivery rate — and the rule's metric is one that delivery decides): the span is worth again, by the SAME function the accrual wrote it with
 * (`periodEarning`: the gate, the count, the band — no second copy of the arithmetic), now that the order is no longer delivered.
 *   · the same or more → nothing (the order was not in it, or the rule does not mind);
 *   · less → the entry is REVERSED in the ordinary way (a negative entry; the original stays, untouched) and a REPLACEMENT entry for what the span is worth now takes its
 *     place, naming it (`replacesEntryId`). Worth nothing now (the order was the only one counted) → the reversal alone.
 *
 * WHAT IT NEVER TOUCHES: an entry already PAID or attached to a payment (there is no way to take money back through the ledger — it is counted and said, as a paid
 * order's entry is) · confirmation / sourcing counts (those orders WERE confirmed and brought; a return does not undo them) · the daily prize and the supervisor's
 * share (a share follows its source entry: the hourly job reverses the share of a reversed entry and shares the replacement). A partial delivery still counts as
 * delivered, as its metric says.
 *
 * A rule whose delivery-rate GATE sits on a confirmed/sourced count is deliberately not followed (its metric is not decided by delivery; the gate is read at accrual, as ever).
 * The replacement is priced by the rule in force now, through the accrual's own function; the entry is touched only when the count fell (a rule edited after the accrual re-prices nothing).
 *
 * CONCURRENCY: each entry's row is locked FOR UPDATE and read again before anything is written (a payout or another return that got there first is seen); an entry the
 * other press already reversed is followed to its replacement, which is recounted under the lock — so two returns of one agent-day end at the true count, never at one
 * of them, and never on a unique-key error that would roll the receipt back.
 */

/** The metrics a return changes: the ones that count what was DELIVERED. Confirmed and sourced counts are not touched by a return. */
const DELIVERY_DECIDED = ['ORDER_DELIVERED', 'DELIVERY_RATE', 'CROSS_SELL_UNITS', 'MULTI_UNIT_ORDERS', 'UPSELL_UNITS'];

export interface CorrectionResult {
  /** Entries reversed. */
  reversed: number;
  /** Of them, those a replacement was written for (the rest are worth nothing now). */
  replaced: number;
  /** Entries looked at and left as they are. */
  kept: number;
  /** Why an entry was left alone though it is worth less now. */
  skipped: Record<string, number>;
  /** The PAID (or payout-attached) entries that were left because money cannot be taken back through the ledger — said by the caller in the order's thread, so a person can settle it. */
  paidLeft: { entryId: string; userId: string; amount: number; currencyCode: string }[];
}

/**
 * SAYS IN THE ORDER'S THREAD WHAT THE CORRECTION COULD NOT TAKE BACK: a paid entry that counted the returned order stays as it was paid (the ledger never takes paid money
 * back), and until now nobody was told. One internal note, entry ids only (no amount, no name — the thread is read by everyone who can read the order); nothing is written when nothing was left.
 */
export async function noteLeftPaidEntries(
  tx: Tx,
  params: { companyId: string; orderId: string; authorId?: string | null; result: CorrectionResult | null | undefined }
): Promise<number> {
  const left = params.result?.paidLeft ?? [];
  if (left.length === 0) return 0;
  // The thread is read by everyone who can read the order: NO amounts and no names here (what a person earns is not theirs to read) — the entry ids only; the figures are in the ledger rows.
  const MAX_IDS = 20;
  const ids = left.slice(0, MAX_IDS).map((e) => e.entryId).join('، ');
  await tx.orderNote.create({
    data: {
      companyId: params.companyId,
      orderId: params.orderId,
      authorId: params.authorId ?? null,
      kind: 'internal',
      body:
        `${left.length} قيد عمولة فترة مدفوع سابقاً عدّ هذا الطلب ولم ينعكس (المدفوع ما بيرجع من الدفتر) — القيود: ${ids}` +
        (left.length > MAX_IDS ? ` و${left.length - MAX_IDS} أخرى` : '') +
        ' — بتنحل بالتسوية اليدوية مع الموظف.',
    },
  });
  return left.length;
}

export async function correctPeriodEntriesForOrder(
  tx: Tx,
  params: { companyId: string; orderId: string; reason: string; /** When it was delivered, if the caller has just cleared it from the order. */ deliveredAt?: Date | null }
): Promise<CorrectionResult> {
  const out: CorrectionResult = { reversed: 0, replaced: 0, kept: 0, skipped: {}, paidLeft: [] };
  const skip = (why: string) => { out.skipped[why] = (out.skipped[why] ?? 0) + 1; };

  const order = await tx.order.findFirst({
    where: { id: params.orderId, companyId: params.companyId },
    select: {
      storeId: true, confirmedById: true, moderatorId: true, deliveredAt: true, confirmedAt: true,
      items: { select: { addedById: true, raisedById: true } },
    },
  });
  if (!order) return out;

  // Whoever confirmed it, whoever holds it, whoever added a line, AND whoever last RAISED a line's quantity («أب سيل» — `raisedById`): she may not be the confirmer, and her
  // upsell entry counted this order too.
  const actors = [...new Set([order.confirmedById, order.moderatorId, ...order.items.flatMap((i) => [i.addedById, i.raisedById])].filter((x): x is string => !!x))];
  const deliveredOn = params.deliveredAt ?? order.deliveredAt;
  const moments = [deliveredOn, order.confirmedAt].filter((d): d is Date => !!d);
  if (actors.length === 0 || moments.length === 0 || !order.storeId) return out;
  const storeId = order.storeId;

  const entries = await tx.commissionEntry.findMany({
    where: {
      companyId: params.companyId,
      userId: { in: actors },
      orderId: null,
      sourceEntryId: null,
      periodStart: { not: null },
      periodEnd: { not: null },
      status: { in: ['ACCRUED', 'PAYABLE', 'PAID'] },
      amount: { gt: 0 },
      reversedBy: { is: null },
      rule: { is: { storeId, metric: { in: deliveredOn ? DELIVERY_DECIDED : ['DELIVERY_RATE'] }, type: { not: TEAM_PERCENT } } },
      OR: moments.map((t) => ({ periodStart: { lte: t }, periodEnd: { gt: t } })),
    },
    include: { rule: true },
  });
  if (entries.length === 0) return out;

  const store = await tx.store.findUnique({ where: { id: storeId }, select: { countryId: true } });
  const country = store ? await tx.country.findUnique({ where: { id: store.countryId }, select: { minorUnit: true, currencyCode: true } }) : null;
  if (!country) return out;
  const people = new Map((await tx.user.findMany({ where: { id: { in: actors }, companyId: params.companyId }, select: { id: true, commissionCurrency: true } })).map((u) => [u.id, u]));
  const place = { companyId: params.companyId, storeId, minorUnit: country.minorUnit, currencyCode: country.currencyCode };

  for (const first of entries) {
    // Two returns of the same agent-day at once: the row is locked, then READ AGAIN — what the other press wrote (a reversal, a payout) is seen here, and when the
    // entry was already replaced the replacement is the one to correct (it was written before this order's return was visible to the other press).
    let current: typeof first | null = first;
    for (let hop = 0; current && hop < 4; hop++) {
      await tx.$queryRaw`SELECT "id" FROM "commission_entries" WHERE "id" = ${current.id} FOR UPDATE`;
      const entry: (typeof first & { reversedBy: { id: string } | null }) | null = await tx.commissionEntry.findUnique({
        where: { id: current.id },
        include: { rule: true, reversedBy: { select: { id: true } } },
      });
      if (!entry) break;
      if (entry.reversedBy) {
        current = await tx.commissionEntry.findUnique({ where: { replacesEntryId: entry.id }, include: { rule: true, reversedBy: { select: { id: true } } } });
        continue;
      }
      current = null;
      const isPaid = entry.status === 'PAID' || !!entry.payoutId;
      const rule = entry.rule as unknown as PeriodRule | null;
      const person = people.get(entry.userId);
      if (!rule || !person || !entry.periodStart || !entry.periodEnd) { skip('UNREADABLE'); continue; }

      const now = await periodEarning(tx, place, rule, person, entry.periodStart, entry.periodEnd);
      if (now.ok && now.currencyCode !== entry.currencyCode) { skip('CURRENCY_CHANGED'); continue; }
      const worth = now.ok ? now.earned.amount : 0;
      const was = Number(entry.amount);
      // Only a CHANGE OF THE COUNT (or a gate that closed) is a correction. A rule the owner edited after the accrual re-prices nothing here: the entry keeps what it was
      // earned on, and is touched only when this return made the span count fewer orders than it was written for.
      if (now.ok && entry.counted != null && now.count >= entry.counted) { out.kept++; continue; }
      if (worth === was) { out.kept++; continue; }
      // A return only ever takes away. A span that is worth MORE now is not a correction this door makes.
      if (worth > was) { skip('WORTH_MORE'); continue; }
      // A PAID entry is judged exactly as an open one (so the note below is about an entry this return REALLY made worth less) — and then it is left: the ledger never takes paid money back.
      if (isPaid) {
        skip('PAID_NOT_TOUCHED');
        out.paidLeft.push({ entryId: entry.id, userId: entry.userId, amount: was, currencyCode: entry.currencyCode });
        continue;
      }

      const month = periodOf(new Date());
      await tx.commissionEntry.create({
        data: {
          companyId: entry.companyId,
          orderId: null,
          userId: entry.userId,
          role: entry.role,
          ruleId: entry.ruleId,
          amount: was * -1,
          currencyCode: entry.currencyCode,
          status: 'REVERSED',
          // The correction lands in the CURRENT period: an approved month is closed.
          periodMonth: month,
          periodStart: entry.periodStart,
          periodEnd: entry.periodEnd,
          reversalOfId: entry.id,
          reversalReason: `${params.reason} — مرتجع داخل فترة القيد`,
        },
      });
      out.reversed++;

      if (now.ok && worth > 0) {
        await tx.commissionEntry.create({
          data: {
            companyId: entry.companyId,
            orderId: null,
            userId: entry.userId,
            role: entry.role,
            ruleId: entry.ruleId,
            amount: worth,
            currencyCode: entry.currencyCode,
            status: 'ACCRUED',
            periodMonth: month,
            periodStart: entry.periodStart,
            periodEnd: entry.periodEnd,
            counted: now.count,
            tierLabel: now.earned.tierLabel,
            replacesEntryId: entry.id,
          },
        });
        out.replaced++;
      }
    }
  }
  return out;
}
