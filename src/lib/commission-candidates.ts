import type { Prisma } from '@prisma/client';
import { db } from './db';
import { ORDER_AWAITING_COMMISSION, isPerOrderRule, partiesOf, ruleFor, type RuleLike } from './commission';

/**
 * WHICH DELIVERED ORDERS ARE PUT THROUGH `accrueForOrder` — the nightly job's read and the «احتساب» door's (F-07, A-068).
 *
 * The read used to be `take: 500` with no order and no paging. An order no rule pays gets no entry (`accrueForOrder` answers NO_RULE and writes
 * nothing), so it stays in the set for ever; once a store held 500 of them they were the whole batch every night and no newer order was ever
 * looked at. Now:
 *
 *   · THE PAGES walk the set by a key no write can move, until a page comes back short — the next one would be empty — so a run always
 *     reaches the store's last candidate. The dated sweep pages on `(deliveredAt, id)` — `orderBy: [{ deliveredAt: 'asc' }, { id: 'asc' }]`,
 *     resumed with `deliveredAt > last OR (deliveredAt = last AND id > last id)` ANDed onto the question — which the index
 *     `(companyId, storeId, deliveredAt)` serves as a range; the sweep of the orders with no `deliveredAt` pages on `id` alone. An order that
 *     leaves the set between two pages (its entry was just written) moves no key, so nothing behind it is skipped. No time budget cuts the
 *     nightly sweep and no cursor is kept between runs (that variant changes «the same night» and waits for the owner).
 *   · THE BOUND below is the earliest `effectiveFrom` of the store's live per-order rules: `ruleFor` never pays an order delivered before a
 *     rule starts, so nothing earlier can be paid — those orders are not read, only counted (one count) so the sentence still says they wait.
 *     The delivered orders whose `deliveredAt` is NULL are judged as of the moment they are judged (`accrueForOrder`: `deliveredAt ?? new
 *     Date()`), so they are a sweep of their own beside the dated one — never folded in through an OR.
 *   · A STORE WITH NO LIVE PER-ORDER RULE has nothing a run could pay: no candidate is read, and ONE count says how many are waiting, so the
 *     run's sentence still tells the owner a rule is missing.
 *   · THE SCREEN (`mayEarn`) keeps an order no rule pays at the cost of a row of a page, not a transaction: the store's live per-order rules are
 *     read once, each page brings the two seats `partiesOf` reads and `deliveredAt`, and only an order where `ruleFor` finds a rule for one of
 *     its seats goes on to `accrueForOrder`. It is the same two functions over the same rules (`readPerOrderRules` asks exactly what
 *     `accrueForOrder` asks), never a second copy of a rule. `accrueForOrder` does not change and decides again inside its transaction, so no
 *     amount moves: the screen can only let through an order that then earns nothing (an amount that rounds to 0, an entry already standing),
 *     never hold back one that would earn. An order the screen leaves out is counted (`tally.noRule`) and said as «بلا قاعدة عمولة تغطّيها».
 *
 * The WHERE (which orders are «delivered and waiting» — `awaitingFor`) is written here once, and the nightly job
 * (`jobs/definitions/accrue-commission.ts`) and the «احتساب» door (`POST /api/finance/commission`) both read through `awaitingCommission`.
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

/** What one store's read went through and what it left out. */
export interface CandidateTally {
  /** Orders the pages read. */
  rows: number;
  /** Delivered orders waiting that no live per-order rule pays — left out by the screen, delivered before the earliest rule, or the whole set of a store with no rule. */
  noRule: number;
  /** The read stopped at its ceiling of rows (`maxRows`) with candidates possibly left: `noRule` counts only what was read. */
  cut: boolean;
}

export const newTally = (): CandidateTally => ({ rows: 0, noRule: 0, cut: false });

/**
 * WHICH ORDERS WAIT FOR THEIR COMMISSION — the one question of the nightly job and of the «احتساب» door: this store's delivered orders that
 * still wait for an entry, never the imported history.
 */
export function awaitingFor(store: { id: string; companyId: string }): Prisma.OrderWhereInput {
  return {
    companyId: store.companyId,
    storeId: store.id,
    shippingStatus: 'DELIVERED',
    // Still waiting for an entry (A-081 / RV2229): no standing entry at all, or one person's entry cancelled by «تراجع عن التسليم» and not
    // replaced yet — delivered again, it waits like any other. «No entry at all» skipped it for ever, and its profit line carried no commission.
    ...ORDER_AWAITING_COMMISSION,
    // Imported history (scripts/migration) was paid in the old system
    // and names nobody here, so it never accrues — 10,391 such rows
    // would be read and screened out every night for nothing.
    source: { not: 'Legacy import' },
  };
}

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

type Page = Prisma.OrderFindManyArgs['orderBy'];

/**
 * One sweep: every page of `where` in the order `orderBy`, each page after the first resumed by `after(last row)` ANDed onto the question
 * (`where` keeps its own top-level OR, A-081's), yielding the orders the screen lets through. With `maxRows` it stops before a page once that
 * many rows were read, and says so (`tally.cut`).
 */
async function* sweep(
  where: Prisma.OrderWhereInput,
  orderBy: Page,
  after: (last: ScreenRow) => Prisma.OrderWhereInput,
  rules: RuleLike[],
  tally: CandidateTally,
  maxRows: number | undefined
): AsyncGenerator<string> {
  let last: ScreenRow | null = null;
  for (;;) {
    if (maxRows !== undefined && tally.rows >= maxRows) {
      tally.cut = true;
      return;
    }
    const page: ScreenRow[] = await db.order.findMany({
      where: last === null ? where : { AND: [where, after(last)] },
      select: SCREEN_SELECT,
      orderBy,
      take: CANDIDATE_PAGE,
    });
    tally.rows += page.length;
    // The instant `accrueForOrder` will read as the delivery day of an order with none is its own `new Date()`, a moment after this one.
    const now = new Date();
    for (const row of page) {
      if (mayEarn(row, rules, now)) yield row.id;
      else tally.noRule++;
    }
    // A short page is the last one: the next would be empty.
    if (page.length < CANDIDATE_PAGE) return;
    last = page[page.length - 1];
  }
}

/** The dated sweep resumes after the last row's `(deliveredAt, id)`: a later day, or the same instant and a later id. */
function afterDelivery(last: ScreenRow): Prisma.OrderWhereInput {
  if (!(last.deliveredAt instanceof Date)) throw new Error('صفحة الطلبات المسلَّمة رجعت طلباً بلا تاريخ تسليم');
  return { OR: [{ deliveredAt: { gt: last.deliveredAt } }, { deliveredAt: last.deliveredAt, id: { gt: last.id } }] };
}

/**
 * Every delivered order of one store that waits for its commission (`awaitingFor`) and that a live rule could pay — the dated sweep in
 * delivery order, then the sweep of the orders with no `deliveredAt` in `id` order. Stop early by leaving the loop: nothing is held open.
 * `maxRows` (the door's) caps the rows read; the nightly job passes none and reads to the last page.
 */
export async function* awaitingCommission(
  store: { id: string; companyId: string },
  tally: CandidateTally,
  opts: { maxRows?: number } = {}
): AsyncGenerator<string> {
  const where = awaitingFor(store);
  const rules = await readPerOrderRules(db, { companyId: store.companyId, storeId: store.id });
  if (rules.length === 0) {
    // Nothing here can be paid: no candidate is read, and the one count is how the owner learns a rule is missing.
    tally.noRule += await db.order.count({ where });
    return;
  }
  const earliest = new Date(Math.min(...rules.map((r) => r.effectiveFrom.getTime())));
  // What the bound leaves out waits too, and no rule can pay it: counted, never read, so the sentence never says «nothing waits» over it.
  tally.noRule += await db.order.count({ where: { ...where, deliveredAt: { lt: earliest } } });
  yield* sweep({ ...where, deliveredAt: { gte: earliest } }, [{ deliveredAt: 'asc' }, { id: 'asc' }], afterDelivery, rules, tally, opts.maxRows);
  if (tally.cut) return;
  yield* sweep({ ...where, deliveredAt: null }, { id: 'asc' }, (last) => ({ id: { gt: last.id } }), rules, tally, opts.maxRows);
}
