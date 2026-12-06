/**
 * THE POOL, BASKET BY BASKET — what the supervisor's «الطلبات الجديدة» opens (P6, the queue screen).
 *
 * The screen used to draw the first 200 orders of the pool under its numbers and never ended. A number on a card is now a BASKET: pressing it opens that basket's orders, a page at
 * a time. Nothing here is a second rule — every basket is one of the predicates the card's number is counted over (`waitingByPlan` / `waitingBreakdown` / `postponedNotDueCount`), so
 * the figure on the card and the rows behind it are one set.
 *
 *   plan ON  (`returns.cadence`): fresh · promise · retry · rest      — «جديد» · «وعد وصل» · «إعادة حان موعدها» · «الباقي», a partition of the pool
 *   plan OFF                    : fresh · returned · due              — the three old parts
 *   both                        : postponed                           — waiting on a date that has not come (not pullable, said apart)
 *
 * Pure of the database except through the client it is handed; nothing is written; no customer field is chosen here (the door picks its own columns).
 */
import type { Prisma } from '@prisma/client';
import type { db } from './db';
import {
  duePostponedWhere,
  planBasketFilters,
  postponedNotDueWhere,
  readyToPullWhere,
  type QueueScope,
} from './confirmation-queue';
import type { ReturnsMode } from './no-answer-returns';

type Client = Prisma.TransactionClient | typeof db;

export const BASKET_KEYS = ['fresh', 'promise', 'retry', 'rest', 'returned', 'due', 'postponed'] as const;
export type BasketKey = (typeof BASKET_KEYS)[number];

export const isBasketKey = (v: unknown): v is BasketKey => typeof v === 'string' && (BASKET_KEYS as readonly string[]).includes(v);

/** The baskets that exist in the mode in force, in the order the cards draw them. */
export function basketsFor(plan: boolean): BasketKey[] {
  return plan ? ['fresh', 'promise', 'retry', 'rest', 'postponed'] : ['fresh', 'returned', 'due', 'postponed'];
}

type Planned = ReturnsMode & { cadence: { since: Date } };

/** The filter of one basket, or null when that basket does not exist in this mode (the door answers 400). */
export async function basketFilter(
  client: Client,
  scope: QueueScope,
  now: Date,
  returns: ReturnsMode | null,
  key: BasketKey
): Promise<Prisma.OrderWhereInput | null> {
  const plan = !!returns?.cadence;
  if (!basketsFor(plan).includes(key)) return null;
  if (key === 'postponed') return postponedNotDueWhere(scope, now, returns);
  if (plan) {
    const four = await planBasketFilters(client, scope, now, returns as Planned);
    return four[key as 'fresh' | 'promise' | 'retry' | 'rest'];
  }
  const ready = readyToPullWhere(scope, undefined, now, returns);
  if (key === 'fresh') return { ...ready, contactAttempts: { none: {} } };
  if (key === 'returned') return { ...ready, contactAttempts: { some: {} } };
  return duePostponedWhere(scope, now, returns);
}

/** What a supervisor's search box and status filter add to a basket: an order number or a customer's name/phone, and one confirmation status. Empty = nothing added. */
export function narrowing(q: string | null, status: string | null): Prisma.OrderWhereInput {
  const and: Prisma.OrderWhereInput[] = [];
  const text = (q ?? '').trim().slice(0, 60);
  if (text) {
    and.push({
      OR: [
        { orderNumber: { contains: text, mode: 'insensitive' } },
        { customer: { fullName: { contains: text, mode: 'insensitive' } } },
        { customer: { phone: { contains: text } } },
      ],
    });
  }
  if (status) and.push({ confirmationStatus: status });
  return and.length ? { AND: and } : {};
}

/** A page number the door will honour: a whole number from 1 to `MAX_PAGE`; anything else is the first page. */
export const MAX_PAGE = 1000;
export function pageOf(raw: string | null): number {
  const n = Number(raw);
  return Number.isInteger(n) && n >= 1 && n <= MAX_PAGE ? n : 1;
}
