import type { Prisma } from '@prisma/client';
import { db } from './db';
import { isPerOrderRule, partiesOf, ruleFor, type RuleLike } from './commission';

/**
 * WHICH DELIVERED ORDERS ARE PUT THROUGH `accrueForOrder` — the nightly job's read and the «احتساب» door's (F-07, A-068).
 *
 * The read used to be `take: 500` with no order and no paging. An order no rule pays gets no entry (`accrueForOrder` answers NO_RULE and writes
 * nothing), so it stays in the set for ever; once a store held 500 of them they were the whole batch every night and no newer order was ever
 * looked at. Now:
 *
 *   · THE PAGES walk the set on `id` alone (`orderBy: { id: 'asc' }`, `id: { gt: <the last id of the page before> }`) until a page comes back
 *     short — the next one would be empty — so a run always reaches the store's last candidate. `deliveredAt` is nullable and no key to page on.
 *     No time budget cuts a sweep and no cursor is kept between runs (that variant changes «the same night» and waits for the owner).
 *   · THE BOUND below is the earliest `effectiveFrom` of the store's live per-order rules: `ruleFor` never pays an order delivered before a
 *     rule starts, so nothing earlier can be paid. The delivered orders whose `deliveredAt` is NULL are judged as of the moment they are judged
 *     (`accrueForOrder`: `deliveredAt ?? new Date()`), so they are a sweep of their own beside the dated one — never folded in through an OR.
 *   · A STORE WITH NO LIVE PER-ORDER RULE has nothing a run could pay: no candidate is read, and ONE count says how many are waiting, so the
 *     run's sentence still tells the owner a rule is missing.
 *   · THE SCREEN (`mayEarn`) keeps an order no rule pays at the cost of a row of a page, not a transaction: the store's live per-order rules are
 *     read once, each page brings the two seats `partiesOf` reads and `deliveredAt`, and only an order where `ruleFor` finds a rule for one of
 *     its seats goes on to `accrueForOrder`. It is the same two functions over the same rules (`readPerOrderRules` asks exactly what
 *     `accrueForOrder` asks), never a second copy of a rule. `accrueForOrder` does not change and decides again inside its transaction, so no
 *     amount moves: the screen can only let through an order that then earns nothing (an amount that rounds to 0, an entry already standing),
 *     never hold back one that would earn. An order the screen leaves out is counted (`tally.noRule`) and said as «بلا قاعدة عمولة تغطّيها».
 *
 * The WHERE (which orders are «delivered and waiting» — `ORDER_AWAITING_COMMISSION`, the legacy-import exclusion) is the caller's: it is the
 * job's own question, written once in `jobs/definitions/accrue-commission.ts` and asked by the door through it.
 */

/** How many orders one page reads. A page is a row each, never a transaction. */
export const CANDIDATE_PAGE = 500;

/** What a page reads of each order: exactly the fields `partiesOf` and `ruleFor` are asked about in `accrueForOrder`, and `deliveredAt`. */
const SCREEN_SELECT = {
  id: true,
  deliveredAt: true,
  moderator: { select: { id: true, role: true, commissionCurrency: true } },
  confirmer: { select: { id: true, role: true, commissionCurrency: true } },
} satisfies Prisma.OrderSelect;

type Seat = { id: string; role: string; commissionCurrency?: string | null } | null;

/** One order as a page reads it. A field that is absent (`undefined`) was not read — not «empty» — and the screen lets such an order through. */
export interface ScreenRow {
  id: string;
  deliveredAt?: Date | null;
  moderator?: Seat;
  confirmer?: Seat;
}

/** What one store's read cost and what it left out. */
export interface CandidateTally {
  /** Database reads: the rules, every page, and the one count of a store with no rule. */
  reads: number;
  /** Orders a page read. */
  rows: number;
  /** Delivered orders waiting that no live per-order rule pays — left out by the screen, or the whole set of a store with no rule. */
  noRule: number;
}

export const newTally = (): CandidateTally => ({ reads: 0, rows: 0, noRule: 0 });

/** The store's live per-order rules — the very read `accrueForOrder` makes, and the same filter after it. */
export async function readPerOrderRules(client: Pick<typeof db, 'commissionRule'>, scope: { companyId: string; storeId: string }): Promise<RuleLike[]> {
  const rules = (await client.commissionRule.findMany({
    where: { companyId: scope.companyId, storeId: scope.storeId, isActive: true },
  })) as unknown as RuleLike[];
  return rules.filter(isPerOrderRule);
}

/**
 * THE SCREEN: could `accrueForOrder` pay this order anybody, under these rules?
 *
 * `partiesOf` names who sits on it and `ruleFor` asks for each whether a rule was in force on the delivery day — `deliveredAt`, or `now` for an
 * order with none, as `accrueForOrder` does. A row whose seats or date were not read is let through: `accrueForOrder` reads it again.
 */
export function mayEarn(row: ScreenRow, rules: RuleLike[], now: Date): boolean {
  if (row.moderator === undefined || row.confirmer === undefined || row.deliveredAt === undefined) return true;
  const at = row.deliveredAt ?? now;
  return partiesOf(row).some((party) => ruleFor(rules, { userId: party.userId, role: party.role, at }) !== null);
}

/** One sweep: every page of `where`, in `id` order, yielding the orders the screen lets through. */
async function* sweep(where: Prisma.OrderWhereInput, rules: RuleLike[], tally: CandidateTally): AsyncGenerator<string> {
  let after: string | null = null;
  for (;;) {
    const page: ScreenRow[] = await db.order.findMany({
      where: after === null ? where : { ...where, id: { gt: after } },
      select: SCREEN_SELECT,
      orderBy: { id: 'asc' },
      take: CANDIDATE_PAGE,
    });
    tally.reads++;
    tally.rows += page.length;
    // The instant `accrueForOrder` will read as the delivery day of an order with none is its own `new Date()`, a moment after this one.
    const now = new Date();
    for (const row of page) {
      if (mayEarn(row, rules, now)) yield row.id;
      else tally.noRule++;
    }
    // A short page is the last one: the next would be empty.
    if (page.length < CANDIDATE_PAGE) return;
    after = page[page.length - 1].id;
  }
}

/**
 * Every delivered order of one store that waits for its commission and that a live rule could pay, in `id` order — the dated sweep, then the
 * sweep of the orders with no `deliveredAt`. `where` is the caller's whole question (store, DELIVERED, waiting, not imported); this adds only
 * the bound, the pages and the screen. Stop early by leaving the loop: nothing is held open.
 */
export async function* awaitingCommission(
  scope: { companyId: string; storeId: string; where: Prisma.OrderWhereInput },
  tally: CandidateTally
): AsyncGenerator<string> {
  const rules = await readPerOrderRules(db, scope);
  tally.reads++;
  if (rules.length === 0) {
    // Nothing here can be paid: no candidate is read, and the one count is how the owner learns a rule is missing.
    tally.noRule += await db.order.count({ where: scope.where });
    tally.reads++;
    return;
  }
  const earliest = new Date(Math.min(...rules.map((r) => r.effectiveFrom.getTime())));
  yield* sweep({ ...scope.where, deliveredAt: { gte: earliest } }, rules, tally);
  yield* sweep({ ...scope.where, deliveredAt: null }, rules, tally);
}
