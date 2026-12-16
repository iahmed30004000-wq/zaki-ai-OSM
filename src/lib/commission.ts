import { earnedBy, entryCurrencyOf, minorUnitOfEntry, parseTiers, type CommissionType } from './commission-rules';
import type { Prisma } from '@prisma/client';
import { db } from './db';
import { roundMinor } from './money';
import { LEGACY_CLOSE_ACTION } from './legacy-closeout-words';

type Tx = Prisma.TransactionClient | typeof db;

/**
 * COMMISSION — one source of truth.
 *
 * Rules are DATA with an effective_from date, so changing a rule today never
 * recalculates a closed period. Commission is ACCRUED when the order is
 * delivered and becomes PAYABLE only after the settlement that covers it is
 * approved. A returned order generates zero commission for every party, and
 * a correction is a reversing entry — an approved month is never rewritten.
 *
 * The legacy per-user `User.commissionRate` is NOT used here: two sources
 * would diverge the first time someone edited one of them.
 */

export function periodOf(date: Date): string {
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}`;
}

export interface RuleLike {
  id: string;
  appliesToRole: string | null;
  appliesToUserId: string | null;
  type: string;
  value: number | Prisma.Decimal;
  effectiveFrom: Date;
  effectiveTo: Date | null;
  isActive: boolean;
  /** What it counts. Absent on a rule written before metrics existed. */
  metric?: string | null;
  /** Over what span. PER_ORDER accrues here; the rest are the scheduler's. */
  period?: string | null;
  tiers?: unknown;
  minOrders?: number | null;
  productId?: string | null;
  /** The currency the rule's amounts are written in (null = the person's, else the order's). */
  currency?: string | null;
}

/** A rule that pays as each order is delivered — what this file accrues. */
export function isPerOrderRule(rule: { metric?: string | null; period?: string | null }): boolean {
  return (rule.period ?? 'PER_ORDER') === 'PER_ORDER' && (rule.metric ?? 'ORDER_DELIVERED') === 'ORDER_DELIVERED';
}

/**
 * The rule that governs an order: the most specific one (a rule for this
 * person beats a rule for their role) that was in force ON THE DAY the
 * order was delivered — not today.
 */
export function ruleFor(
  rules: RuleLike[],
  params: { userId: string; role: string; at: Date }
): RuleLike | null {
  const candidates = rules.filter(
    (r) =>
      r.isActive &&
      r.effectiveFrom <= params.at &&
      (!r.effectiveTo || r.effectiveTo >= params.at) &&
      (r.appliesToUserId === params.userId || (!r.appliesToUserId && r.appliesToRole === params.role))
  );
  if (candidates.length === 0) return null;

  return candidates.sort((a, b) => {
    const specific = Number(!!b.appliesToUserId) - Number(!!a.appliesToUserId);
    if (specific !== 0) return specific;
    return b.effectiveFrom.getTime() - a.effectiveFrom.getTime();
  })[0];
}

/**
 * What one delivered order earns under a per-order rule.
 *
 * A per-order rule has no count to band on — the count is one — so its tiers
 * are read against the SALE VALUE instead: "an order over 200 pays more".
 * A rule with no tiers keeps its single value, exactly as before.
 */
export function commissionAmount(rule: RuleLike, orderRevenue: number, minorUnit: number): number {
  const tiers = parseTiers(rule.tiers);
  const earned = earnedBy({
    type: (rule.type as CommissionType) ?? 'FIXED',
    value: Number(rule.value),
    tiers,
    count: tiers ? orderRevenue : 1,
    sample: 1,
    amount: orderRevenue,
    minorUnit,
  });
  return earned.amount;
}

/**
 * ═══════════════════════════════════════════════════════════════════════
 * WHO GETS A LINE ON A DELIVERED ORDER — the one place it is decided.
 *
 * Two parties can earn on one order: its responsible moderator (`moderatorId` — for a person who does not hand orders out,
 * whoever typed it: D10, `responsible-moderator.ts`) and whoever gave the yes (`confirmedById`). One person in both seats is
 * one line (T-06, `who-types-and-confirms-is-paid-once.test.ts`).
 *
 * THE OWNER'S RULING, 3/11, on RV693: «التأكيد» — the commission goes to the one who CONFIRMS. An order a confirmation agent
 * typed and a colleague confirmed (the «أكّده الآن» box unticked, or her cap full) paid the agent rate twice: a 45 JOD order,
 * 2.100 + 2.100 = 4.200. So when the moderator seat holds a CONFIRMATION_AGENT and a DIFFERENT person confirmed, her line is
 * not written — only the confirmer's: 2.100.
 *
 * WHAT IT DOES NOT CHANGE:
 *   · an order a MODERATOR typed: the moderator's line stays (1.000 + 2.100 = 3.100) — bringing the order is her work;
 *   · an order the agent typed and confirmed herself: one line, as before;
 *   · an order nobody confirmed (no `confirmedById`): the moderator seat keeps its line, whoever sits in it;
 *   · any rate, rounding or amount — this decides WHICH people, never HOW MUCH;
 *   · an entry already written: nothing is rewritten or backfilled; the accrual's own guard still finds it.
 *
 * By the person's role at accrual time — the same `User.role` the rules themselves are matched on (`ruleFor`), so the
 * question «is this an agent's line» is asked in the words the rule that would pay it was written in.
 * ═══════════════════════════════════════════════════════════════════════
 */
export const PAID_BY_CONFIRMING_ROLES: readonly string[] = ['CONFIRMATION_AGENT'];

type PartySeat = { id: string; role: string; commissionCurrency?: string | null } | null | undefined;

export interface CommissionParty {
  userId: string;
  role: string;
  currency: string | null;
}

export function partiesOf(order: { moderator?: PartySeat; confirmer?: PartySeat }): CommissionParty[] {
  const moderator = order.moderator ?? null;
  const confirmer = order.confirmer ?? null;
  const confirmedByAnother = !!confirmer && confirmer.id !== moderator?.id;
  // RV693: an agent's line in the moderator seat is earned by confirming — and somebody else confirmed.
  const typistLosesTheLine = !!moderator && confirmedByAnother && PAID_BY_CONFIRMING_ROLES.includes(moderator.role);

  const parties: CommissionParty[] = [];
  if (moderator && !typistLosesTheLine) {
    parties.push({ userId: moderator.id, role: moderator.role, currency: moderator.commissionCurrency ?? null });
  }
  if (confirmer && confirmedByAnother) {
    parties.push({ userId: confirmer.id, role: confirmer.role, currency: confirmer.commissionCurrency ?? null });
  }
  return parties;
}

/**
 * AN ENTRY THAT STILL STANDS FOR ITS ORDER (A-081 / RV2229).
 *
 * A reversal never changes the entry it cancels: `reverseForOrder` writes a second, negative row that points back at it through
 * `reversalOfId`, and the original stays ACCRUED (or PAYABLE, or PAID) for ever. So «this person already has her commission on this
 * order» is NOT «an ACCRUED/PAYABLE/PAID entry exists» — after «تراجع عن التسليم» that entry exists and is worth nothing (it and its
 * negative net to 0). It is «an entry that nothing has reversed». The accrual's «already accrued?» read, the nightly job's and the
 * button's «which delivered orders still wait for their commission?» read all ask with this one filter, so the three cannot disagree.
 *
 * Read as `commissions: { none: LIVE_ORDER_ENTRY }` on an order: no standing entry at all — a reversal row has status REVERSED, and a
 * reversed original has `reversedBy`, so an order whose only entries are a cancelled pair is read again once it is delivered again.
 *
 * AND AN ENTRY THAT WAS PAID STILL STANDS, REVERSED OR NOT. Money that left is not taken back through the ledger («it is counted and said» —
 * `noteLeftPaidEntries`): she keeps it. A PAID entry, or one already attached to a payout, therefore counts as her commission on this order
 * even after its negative row, and a new delivery of the same order earns her nothing more — a second entry would pay her twice.
 */
export const LIVE_ORDER_ENTRY = {
  status: { in: ['ACCRUED', 'PAYABLE', 'PAID'] },
  OR: [{ reversedBy: { is: null } }, { status: 'PAID' }, { payoutId: { not: null } }],
} satisfies Prisma.CommissionEntryWhereInput;

/**
 * A CANCELLED ENTRY STILL WAITING FOR THE REAL DELIVERY'S (A-081): reversed, never paid and on no payout, and nothing has taken its place yet.
 *
 * `replacedBy` here is the COMMISSION ENTRY's own link (the entry that names this one in `replacesEntryId`), not an order's replacement — the
 * question `superseded.ts` owns is a different one, about orders. Written as the `null` shorthand of the to-one filter.
 */
export const CANCELLED_ENTRY_AWAITING_REPLACEMENT = {
  status: { in: ['ACCRUED', 'PAYABLE'] },
  payoutId: null,
  reversedBy: { isNot: null },
  replacedBy: null,
} satisfies Prisma.CommissionEntryWhereInput;

/**
 * WHICH DELIVERED ORDERS STILL WAIT FOR A COMMISSION ENTRY — the nightly job's and the «احتساب» button's one question.
 *
 * Either nothing stands for anybody (a new delivery, or one whose every entry is a cancelled pair), OR one person's entry was cancelled by
 * «تراجع عن التسليم» and nothing has replaced it yet. The second arm is needed because «nothing stands» is asked of the whole ORDER: with two
 * people on it, a PAID entry of one of them stands for ever (it stays hers), and without that arm the other person's real delivery is never
 * read again. Who earns what is still judged per person by `accrueForOrder` (`LIVE_ORDER_ENTRY`), so an order picked here writes only what is
 * missing. An order whose cancelled entry was replaced leaves the second arm, so the set does not grow night after night.
 */
export const ORDER_AWAITING_COMMISSION = {
  OR: [{ commissions: { none: LIVE_ORDER_ENTRY } }, { commissions: { some: CANCELLED_ENTRY_AWAITING_REPLACEMENT } }],
} satisfies Prisma.OrderWhereInput;

export interface AccrualResult {
  created: number;
  skipped: 'NOT_DELIVERED' | 'RETURNED' | 'NO_RULE' | 'ALREADY_ACCRUED' | null;
  amount?: number;
}

/**
 * Accrue commission for one delivered order. Idempotent: a second call for
 * the same order and person does nothing, so a retried job cannot double-pay.
 */
export async function accrueForOrder(
  tx: Tx,
  params: { companyId: string; orderId: string; minorUnit: number }
): Promise<AccrualResult> {
  const order = await tx.order.findFirst({
    where: { id: params.orderId, companyId: params.companyId },
    select: {
      id: true, storeId: true, shippingStatus: true, deliveredAt: true, currency: true,
      totalAmount: true, deliveryFee: true, priceIncludesDelivery: true,
      moderatorId: true, claimedById: true, confirmedById: true,
      // commissionCurrency: what this person's commission is counted in.
      // An Egyptian moderator earns in pounds even in a Syrian store's
      // order — and is paid from whatever wallet has the money, at a rate
      // the owner writes when they pay it (commission-payout.ts).
      moderator: { select: { id: true, role: true, commissionCurrency: true } },
      confirmer: { select: { id: true, role: true, commissionCurrency: true } },
    },
  });
  if (!order) throw new Error('Order not found');

  // A returned order earns nobody anything.
  if (['RETURNED', 'RETURN_REQUESTED', 'FAILED_DELIVERY'].includes(order.shippingStatus)) {
    return { created: 0, skipped: 'RETURNED' };
  }
  // DELIVERED, AND ONLY DELIVERED — A PARTIAL DELIVERY EARNS NOTHING.
  //
  // This is a decision, not an oversight, and it does not follow from the
  // line below: `!== 'DELIVERED'` happens to exclude PARTIALLY_DELIVERED,
  // and somebody widening it to `['DELIVERED', 'PARTIALLY_DELIVERED']` for
  // consistency with the stock, settlement and returns paths — which were
  // all deliberately widened — would start paying commission on partials
  // without anybody deciding to.
  //
  // The profit line does count a partial's revenue, so the two are
  // asymmetric on purpose: the money came in, and nobody earns on it.
  if (order.shippingStatus !== 'DELIVERED') return { created: 0, skipped: 'NOT_DELIVERED' };

  const at = order.deliveredAt ?? new Date();
  const period = periodOf(at);

  /**
   * This STORE's agreement, never the company's.
   *
   * The rules used to be company-wide, so one store's arrangement with its
   * agents paid out on another store's deliveries — money leaving the wrong
   * books, and nobody notices until the month closes. A rule with no store
   * has not been placed yet and pays nothing: allowing it everywhere is the
   * same leak in a different shape.
   */
  // ONLY the rules that pay per order. A rule counting a day's confirmed
  // orders cannot be answered from one order — the day has not closed —
  // and it is accrued by the scheduler instead (commission-period.ts).
  const rules = ((await tx.commissionRule.findMany({
    where: { companyId: params.companyId, storeId: order.storeId, isActive: true },
  })) as unknown as RuleLike[]).filter(isPerOrderRule);

  // Commission is earned on the sale, not on the courier's fee. `totalAmount`
  // holds the COD figure from computeCod, and COD minus the fee is the sale
  // revenue under BOTH pricing modes: with the fee included COD is the net and
  // revenue is net − fee; with it added on top COD is net + fee, so
  // COD − fee is the net again. One expression covers both on purpose.
  const revenue = Number(order.totalAmount) - Number(order.deliveryFee ?? 0);

  const parties = partiesOf(order);

  let created = 0;
  let total = 0;
  for (const party of parties) {
    const rule = ruleFor(rules, { userId: party.userId, role: party.role, at });
    if (!rule) continue;

    // Already earned on THIS delivery? Only an entry nothing has reversed counts (LIVE_ORDER_ENTRY): after «تراجع عن التسليم» the original is still
    // ACCRUED beside its negative, and reading it as «already accrued» left the real second delivery with no entry — the profit line summed +X and −X to 0.
    const existing = await tx.commissionEntry.findFirst({
      where: { orderId: order.id, userId: party.userId, ...LIVE_ORDER_ENTRY },
      select: { id: true },
    });
    if (existing) continue;
    // The entry the undo cancelled, if there is one: the new entry names it (`replacesEntryId`) — the same link a corrected period entry uses. It is what the
    // database's per-order key reads: one entry per (order, person, status) among the ORIGINALS, and each cancelled entry replaced at most once
    // (`commission_entries_order_live_key` + `commission_entries_replaces_entry_id_key`), so two accruals racing for the same re-delivery cannot both write.
    // The NEWEST cancelled entry — after a second undo and a third delivery that is the second entry, never the first again. It has no replacement
    // yet by construction: a replacement is written after the entry it replaces, so it would be newer — and it is not standing (we are here) and
    // not reversed (it would be the newest). Should that ever be wrong, the database refuses the second replacement loudly; nothing is paid twice.
    const cancelled = await tx.commissionEntry.findFirst({
      where: { orderId: order.id, userId: party.userId, status: { in: ['ACCRUED', 'PAYABLE', 'PAID'] }, reversedBy: { isNot: null } },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      select: { id: true },
    });

    // The entry's currency first (the rule's own, then the person's, then the order's), and its rounding by THAT currency's decimals — never the store's for a foreign one.
    const currencyCode = entryCurrencyOf(rule.currency, party.currency, order.currency);
    const amount = commissionAmount(rule, revenue, minorUnitOfEntry(currencyCode, params.minorUnit, order.currency));
    if (amount <= 0) continue;

    await tx.commissionEntry.create({
      data: {
        companyId: params.companyId,
        orderId: order.id,
        userId: party.userId,
        role: party.role,
        ruleId: rule.id,
        amount,
        // The rule's where it names one; theirs where they have one; the order's where they do not,
        // which is how it always worked and stays right for everybody local.
        currencyCode,
        status: 'ACCRUED',
        periodMonth: period,
        ...(cancelled ? { replacesEntryId: cancelled.id } : {}),
      },
    });
    created++;
    total += amount;
  }

  if (created === 0) return { created: 0, skipped: 'NO_RULE' };
  return { created, skipped: null, amount: roundMinor(total, params.minorUnit) };
}

/**
 * Reverse every commission of an order — used when a delivered order comes
 * back. The original entries stay; a reversing entry cancels them out.
 */
export async function reverseForOrder(
  tx: Tx,
  params: { companyId: string; orderId: string; reason: string }
) {
  const entries = await tx.commissionEntry.findMany({
    where: { companyId: params.companyId, orderId: params.orderId, status: { in: ['ACCRUED', 'PAYABLE', 'PAID'] } },
  });

  let reversed = 0;
  for (const entry of entries) {
    const already = await tx.commissionEntry.findUnique({ where: { reversalOfId: entry.id } });
    if (already) continue;

    await tx.commissionEntry.create({
      data: {
        companyId: entry.companyId,
        orderId: entry.orderId,
        userId: entry.userId,
        role: entry.role,
        ruleId: entry.ruleId,
        amount: Number(entry.amount) * -1,
        currencyCode: entry.currencyCode,
        status: 'REVERSED',
        // The reversal lands in the CURRENT period: an approved month is closed.
        periodMonth: periodOf(new Date()),
        reversalOfId: entry.id,
        reversalReason: params.reason,
      },
    });
    reversed++;
  }
  return reversed;
}

/**
 * WHAT THE COMMISSION ON A SET OF ORDERS ACTUALLY COST.
 *
 * The one number the profit line may subtract. Read from the LEDGER, so it
 * is the same money the commission screen shows and the same money a payout
 * would pay — rather than a second figure computed another way, which is
 * what `Order.moderatorCommission` was.
 *
 * EVERY status is summed, REVERSED included, because a reversal is a
 * NEGATIVE entry: the original and its reversal cancel, which is exactly
 * what a returned order should do to the month's cost. Filtering them out
 * would leave the profit line carrying commission on an order that came
 * back.
 *
 * Scoped by the ORDERS, not by the entry's period: profit is asked about a
 * window of orders, and an entry belongs to the order that generated it.
 */
export async function commissionCostForOrders(
  orderWhere: Record<string, unknown>
): Promise<number> {
  const rows = await ledgerByOrderCurrency(orderWhere, ['currencyCode']);
  // Only what is written in the ORDER'S OWN currency comes off a profit written in it — compared order currency by order currency, so a SYP entry on a USD order
  // never counts even when another order in the same window is SYP. An entry in another currency (a rule that pays in SYP in a USD store) is a different money:
  // subtracting it as if it were the same number would be the silent conversion this ledger never does.
  return rows.filter((r) => r.currencyCode === r.orderCurrency).reduce((sum, r) => sum + r.amount, 0);
}

interface LedgerRow { orderCurrency: string; currencyCode: string; userId?: string; amount: number }

/**
 * The ledger of the orders asked about, grouped by the entries' currency (and by person when asked) AND tagged with the currency of the orders it belongs to.
 * Prisma cannot group by a relation column, so it is one grouped read per currency the orders are written in (the order set's currencies first — one small
 * grouped read — then one ledger read each, in parallel; a window of one currency is two reads in all).
 */
async function ledgerByOrderCurrency(
  orderWhere: Record<string, unknown>,
  by: ['currencyCode'] | ['userId', 'currencyCode']
): Promise<LedgerRow[]> {
  const currencies = (await db.order.groupBy({ by: ['currency'], where: orderWhere })).map((r) => r.currency);
  const perCurrency = await Promise.all(
    currencies.map(async (orderCurrency) => {
      const groups = await db.commissionEntry.groupBy({
        by,
        where: { order: { AND: [orderWhere, { currency: orderCurrency }] } },
        _sum: { amount: true },
      });
      return groups.map((g) => ({
        orderCurrency,
        currencyCode: g.currencyCode,
        userId: 'userId' in g ? (g.userId as string) : undefined,
        amount: Number(g._sum.amount ?? 0),
      }));
    })
  );
  return perCurrency.flat();
}

export interface OtherCurrencyAmount { currency: string; amount: number }

/**
 * WHAT EACH PERSON EARNED ON A SET OF ORDERS.
 *
 * The leaderboard's commission column, read from the same ledger the profit
 * line and the payout read, so the three agree by construction.
 *
 * Keyed on the ENTRY's userId, not the order's `moderatorId`: an order can
 * earn commission for somebody who is not the moderator of record (a
 * confirmer, a second party on a rule), and the money belongs to whoever
 * the rule named. REVERSED entries are summed with the rest — a reversal is
 * a negative entry, so a returned order nets to nothing.
 *
 * `own` is what is written in the orders' own currency (the figure the
 * column always showed); `other` is what is written in any other currency,
 * per person and per currency, never added into `own` and never converted.
 */
export async function commissionByUserForOrders(
  orderWhere: Record<string, unknown>
): Promise<{ own: Map<string, number>; other: Map<string, OtherCurrencyAmount[]> }> {
  const rows = await ledgerByOrderCurrency(orderWhere, ['userId', 'currencyCode']);
  const own = new Map<string, number>();
  const otherSums = new Map<string, Map<string, number>>();
  for (const r of rows) {
    const userId = r.userId as string;
    if (r.currencyCode === r.orderCurrency) {
      own.set(userId, (own.get(userId) ?? 0) + r.amount);
    } else {
      const per = otherSums.get(userId) ?? new Map<string, number>();
      per.set(r.currencyCode, (per.get(r.currencyCode) ?? 0) + r.amount);
      otherSums.set(userId, per);
    }
  }
  const other = new Map<string, OtherCurrencyAmount[]>();
  for (const [userId, per] of otherSums) other.set(userId, [...per].map(([currency, amount]) => ({ currency, amount })));
  return { own, other };
}

/**
 * Settlement approval is what makes commission payable: before the money is
 * in, nobody is owed anything.
 */
export async function markPayableForOrders(tx: Tx, companyId: string, orderIds: string[]) {
  if (orderIds.length === 0) return 0;
  const res = await tx.commissionEntry.updateMany({
    // Never an entry that has been reversed (A-081 / RV2229): after «تراجع عن التسليم» the original is still ACCRUED beside its negative, and promoting it
    // made a cancelled entry payable. The payout door's own promotion already asks the same (`PROMOTABLE_BY_PAYOUT`).
    where: { companyId, orderId: { in: orderIds }, status: 'ACCRUED', reversedBy: { is: null } },
    data: { status: 'PAYABLE' },
  });
  return res.count;
}

/**
 * ─────────────────────────────────────────────────────────────────────────
 * AND THE PAYOUT DOOR PROMOTES WHAT IS ALREADY SETTLED.
 *
 * `markPayableForOrders` above is a MOMENT. It runs once, inside the
 * transaction that approves a statement, over the orders that statement
 * matched. The condition it stands for — "the money for this order is in" —
 * is a STATE: the order is settled, and it stays settled for ever.
 *
 * A MOMENT CANNOT CATCH WHAT ARRIVES AFTER IT. And on the normal path the
 * entry arrives after it:
 *
 *   statement approval — ONE transaction, in this order:
 *     markPayableForOrders(matched orders)   ← no entry exists yet: 0 promoted
 *     the orders become DELIVERED and SETTLED
 *     (delivery is what the statement proves; the accrual is not here)
 *   the nightly accrual job, hours later, or somebody pressing the button:
 *     accrueForOrder creates the entry — status ACCRUED
 *
 * The entry is now ACCRUED for ever. Its order is SETTLED, the cash is in
 * the wallet, and the only writer of PAYABLE already ran. The payout door
 * then refuses it with NOT_PAYABLE and tells the owner it «becomes payable
 * when the collection statement is approved» — an approval already months
 * past. Two orders on the golden-path walk ended exactly there, and it is
 * not an edge case: it is every order the statement delivers, which is
 * every order nobody ticked by hand.
 *
 * Re-ordering the statement transaction would not fix it either. The accrual
 * does not happen in that transaction at all, and making it happen there
 * would put the most delicate transaction in the system in charge of
 * commission rules, tiers and currencies. The moment is in the wrong place
 * for a reason that cannot be moved.
 *
 * So the door asks the STATE instead of trusting that the moment caught it.
 * This is the where-clause it asks with — a filter and not a boolean, on
 * purpose: a read, a decision in JavaScript, and then a write would let two
 * payouts both see ACCRUED and both pay. One conditional UPDATE cannot.
 * ─────────────────────────────────────────────────────────────────────────
 */
export const PROMOTABLE_BY_PAYOUT: Prisma.CommissionEntryWhereInput = {
  // ACCRUED and nothing else. Not PAYABLE — that one needs no promoting.
  // Not PAID — the money already left. Not REVERSED — that row IS the
  // negative correction, and promoting it would make the business "owe" a
  // negative amount it would then try to pay out.
  status: 'ACCRUED',
  // Never one already attached to a payment. Status and payout are two
  // facts, and an entry whose status was dragged backwards by hand while a
  // payoutId still hung off it would otherwise be paid a second time.
  payoutId: null,
  /**
   * NEVER AN ENTRY THAT HAS BEEN REVERSED.
   *
   * A reversal does not touch the entry it cancels. `reverseForOrder` writes
   * a SECOND, negative entry pointing back at the first through
   * `reversalOfId` — so the original of a returned order is still sitting at
   * ACCRUED, untouched, looking exactly like an entry waiting to be paid.
   *
   * And its order can perfectly well be SETTLED: delivered, settled, the
   * money collected, and only then returned. Nothing un-settles an order
   * that came back. Promote that entry and the business pays commission on
   * goods sitting back on its own shelf. The negative entry nets it out of
   * the profit line and the leaderboard — and does not net it out of the
   * wallet, because nothing pays a negative entry.
   */
  reversedBy: { is: null },
  /**
   * THE STATE THE MOMENT STOOD FOR, asked directly.
   *
   * SETTLED only. Not PARTIALLY_SETTLED and not COLLECTED: the invariant is
   * that no commission is payable before the settlement that covers it is
   * approved, and a partial settlement is money still outstanding.
   *
   * A null `orderId` — a PERIOD entry, earned over a span rather than on one
   * order ("150 confirmed in a day") — has no order to be settled, and this
   * filter excludes it because Prisma reads a relation filter on a nullable
   * relation as "the related row exists AND matches". That is the right
   * answer and not an accident: no statement covers a period entry, so
   * there is no settlement for the door to find. See the report below.
   *
   * AND NEVER AN ORDER THE OWNER CLOSED AS «COLLECTED BEFORE THE SYSTEM».
   *
   * «أقفل القديمة بلا باركود» (12/11) marks old orders SETTLED with no wallet movement: their money was collected before the
   * barcode and the settlement existed, and the owner said «بدون ما تأثر على المالية». SETTLED here would otherwise make the
   * commission of those orders payable — a payout the owner never asked for, and for a commission he may have paid long ago
   * in the old way. Such an order carries one activity row, `LEGACY_CLOSE_ACTION`, written in the same transaction as the
   * close; the entry stays ACCRUED exactly as it was before the close (and as one the nightly job writes later will). The
   * order's own rows are the only thing read: no flag was added to the order.
   */
  order: { settlementStatus: 'SETTLED', activities: { none: { action: LEGACY_CLOSE_ACTION } } },
};

/**
 * ─────────────────────────────────────────────────────────────────────────
 * A PERIOD ENTRY IS PAYABLE WHEN IT IS WRITTEN — AND A SUPERVISOR'S SHARE WHEN ITS SOURCE IS.
 *
 * `PROMOTABLE_BY_PAYOUT` above answers for an entry that an ORDER earned: its money is in when the order is settled. An entry with no order — one a CLOSED
 * SPAN produced («150 مؤكَّد باليوم»، «كل N يوم» after its waiting days) or a supervisor's share of somebody's entry — has no order to be settled, so that filter
 * never held it and the payout door refused it for ever with `NOT_PAYABLE`: the commission was calculated, shown, and could not be paid.
 *
 * What makes such an entry final is when it is WRITTEN: the period accrual (`commission-period.ts`) writes only after the span has closed — and, for «كل N يوم»,
 * after its settle-lag days — so a period entry is payable at once. A share has no span of its own (it is a percent of ONE member entry), so it follows its source:
 * payable when the source is payable or paid, or would be promoted by one of the two arms (an order settled, or a period entry) — and never while the source has been
 * reversed (the job reverses the share next, and nothing may pay it in between).
 *
 * Additive and separate on purpose: `PROMOTABLE_BY_PAYOUT` is read by tests that pin its shape and by the legacy close-out; it is unchanged. The readers (the
 * balance, the screen, the payout door) take the OR of the two.
 * ─────────────────────────────────────────────────────────────────────────
 */
/** An entry written by a closed span: no order, a span, and not itself a share. */
const PERIOD_ENTRY: Prisma.CommissionEntryWhereInput = { orderId: null, sourceEntryId: null, periodStart: { not: null } };

/** A member entry whose supervisor's share may be paid: standing (not reversed), and paid, payable, or promotable by either arm. */
const SOURCE_READY: Prisma.CommissionEntryWhereInput = {
  reversedBy: { is: null },
  OR: [
    { status: { in: ['PAYABLE', 'PAID'] } },
    { status: 'ACCRUED', OR: [{ order: PROMOTABLE_BY_PAYOUT.order as Prisma.OrderWhereInput }, PERIOD_ENTRY] },
  ],
};

export const PROMOTABLE_PERIOD_ENTRY: Prisma.CommissionEntryWhereInput = {
  status: 'ACCRUED',
  // Only what is owed: a zero or negative row is never netted into a payout through this arm.
  amount: { gt: 0 },
  payoutId: null,
  // As the arm above: never one that has been reversed — the negative entry nets it out of the ledger, and nothing pays a negative entry.
  reversedBy: { is: null },
  OR: [PERIOD_ENTRY, { sourceEntryId: { not: null }, sourceEntry: { is: SOURCE_READY } }],
};

/**
 * THE DEDUCTION OF A PAID SUPERVISOR'S SHARE (pre-release fix of #736).
 *
 * A supervisor's share is a percent of ONE member entry and follows it: when that entry is reversed (a return) the hourly job writes a NEGATIVE row against the share.
 * When the share was still unpaid, the negative and the share cancel (the payout no longer counts a reversed original — see `owedTo`). When the share was ALREADY PAID the
 * money is out, and the replacement entry of the correction earns a full new share: paid 2,200, then 2,100 on top = 4,300 for a figure that is 2,100. That negative row is
 * therefore netted into the supervisor's NEXT payout — the figure owed is the new shares MINUS what was paid for the old one; if that is not above zero nothing is paid and the
 * debt stays (the row is only attached to a payout when the payout really used it).
 *
 * Only for a SHARE (`sourceEntryId` set): a member's own paid entry is never taken back through the ledger («it is counted and said» — see `noteLeftPaidEntries`).
 * Still status REVERSED (never promoted, never "paid out" as a negative): only `payoutId` is set, by a conditional claim, when a payout nets it.
 */
export const DEDUCTION_OF_PAID_SHARE: Prisma.CommissionEntryWhereInput = {
  status: 'REVERSED',
  payoutId: null,
  amount: { lt: 0 },
  reversalOf: { is: { status: 'PAID', sourceEntryId: { not: null } } },
};

/**
 * Promote the entries a payout is about to pay, if their money is already in.
 *
 * Scoped to the exact entries being paid, to this company and to this one
 * person: a payout for Sara must not quietly make Omar's commission payable
 * as a side effect, because the figure he was shown a second earlier would
 * then be a different figure from the one in the database.
 *
 * Idempotent by construction. `status: 'ACCRUED'` is in the WHERE, so a
 * second call promotes nothing — and under Postgres' row locks a concurrent
 * payout blocks here, re-reads the committed row, finds PAYABLE instead of
 * ACCRUED, and promotes nothing either. The promotion can never run twice on
 * one entry, so it can never be the thing that lets one entry be paid twice.
 */
export async function promoteSettledToPayable(
  tx: Tx,
  params: { companyId: string; userId: string; entryIds: string[] }
): Promise<number> {
  if (params.entryIds.length === 0) return 0;
  const res = await tx.commissionEntry.updateMany({
    where: {
      // The two arms: an entry an order earned (its order is settled) or one a closed span / a supervisor's share earned (PROMOTABLE_PERIOD_ENTRY).
      OR: [PROMOTABLE_BY_PAYOUT, PROMOTABLE_PERIOD_ENTRY],
      id: { in: params.entryIds },
      companyId: params.companyId,
      userId: params.userId,
    },
    data: { status: 'PAYABLE' },
  });
  return res.count;
}
