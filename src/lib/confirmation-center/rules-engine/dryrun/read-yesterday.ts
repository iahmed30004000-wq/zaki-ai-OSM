import type { Prisma } from '@prisma/client';
import { zonedParts, zonedTimeToInstant } from '../../../business-calendar';
import type { db } from '../../../db';
import { readConfirmationRule } from '../../../confirmation-rule-settings';
import { readEngineDesk, type EngineDeskCountry } from '../desk';
import { bucketOfLine } from '../pull';
import type { BaseState } from '../resolve';
import { DRY_BUCKETS, type DryBucket, type DryOrder, type DryPull, type DryWorld } from './world';

/**
 * ═══════════════════════════════════════════════════════════════════════
 * THE READER OF YESTERDAY (RE5a1). «أمس» is the store-local previous day. It reads, with the injected database (the real client or a transaction, as the other readers take it):
 *   · the pull lines of that day (`OrderClaimHistory`: who, when, which order, the bucket the line says) · the orders made that day or pulled that day (ids, times, source, channel, product, offer,
 *     region, count of calls, status and value in its own currency) · the desk through `readEngineDesk` as it stood that day (shifts, rest days, attendance).
 * NO name, phone or address is selected — a test pins the `select` keys. BOUNDED: at most `MAX_ORDERS` orders and `MAX_PULLS` lines are read, and the result says when it cut.
 * ═══════════════════════════════════════════════════════════════════════
 */

export const MAX_ORDERS = 3000;
export const MAX_PULLS = 2000;

export type YesterdayDb = Prisma.TransactionClient | typeof db;

export interface YesterdayContext {
  companyId: string;
  storeId: string;
  userIds: readonly string[];
  country: EngineDeskCountry;
  /** The instant «today» is read at — a parameter, never a clock. */
  now: Date;
  baseAt: DryWorld['baseAt'];
}

export type YesterdayRead = DryWorld;

export const ORDER_SELECT = {
  id: true, createdAt: true, source: true, productId: true, offerId: true, regionId: true, totalAmount: true, currency: true, confirmationStatus: true, postponedUntil: true, nextFollowUpAt: true,
  channel: { select: { kind: true } },
  _count: { select: { contactAttempts: true } },
} satisfies Prisma.OrderSelect;
export const PULL_SELECT = { userId: true, orderId: true, createdAt: true, metadata: true } satisfies Prisma.OrderClaimHistorySelect;

const two = (n: number) => String(n).padStart(2, '0');
const isDryBucket = (b: string | null): b is DryBucket => (DRY_BUCKETS as readonly (string | null)[]).includes(b);

export async function readYesterday(db: YesterdayDb, ctx: YesterdayContext): Promise<YesterdayRead> {
  const today = zonedParts(ctx.now, ctx.country.timezone);
  const todayStart = zonedTimeToInstant(ctx.country.timezone, today.year, today.month, today.day, 0, 0).getTime();
  // Yesterday: the instant a few hours before today's start, read in the store's zone (a day is not always 24 hours).
  const y = zonedParts(new Date(todayStart - 3 * 3_600_000), ctx.country.timezone);
  const dayStartMs = zonedTimeToInstant(ctx.country.timezone, y.year, y.month, y.day, 0, 0).getTime();
  const dayEndMs = todayStart;
  const range = { gte: new Date(dayStartMs), lt: new Date(dayEndMs) };
  const store = { storeId: ctx.storeId };

  const [lines, desk] = await Promise.all([
    db.orderClaimHistory.findMany({
      where: { companyId: ctx.companyId, action: 'CLAIMED', reason: 'PULL_NEXT', createdAt: range, order: store },
      select: PULL_SELECT,
      orderBy: { createdAt: 'asc' },
      take: MAX_PULLS + 1,
    }),
    readEngineDesk(db, { companyId: ctx.companyId, storeId: ctx.storeId, userIds: ctx.userIds, country: ctx.country, now: new Date(dayStartMs + 12 * 3_600_000) }),
  ]);
  const pullsCut = lines.length > MAX_PULLS;
  const kept = lines.slice(0, MAX_PULLS);
  const bucketOf = new Map<string, DryBucket | null>();
  const pulledAt = new Map<string, number>();
  const pulls: DryPull[] = [];
  const known = new Set(ctx.userIds);
  for (const l of kept) {
    const bucket = bucketOfLine(l.metadata);
    if (!bucketOf.has(l.orderId)) {
      bucketOf.set(l.orderId, isDryBucket(bucket) ? bucket : null);
      pulledAt.set(l.orderId, l.createdAt.getTime());
    }
    // A win-back pull cannot be replayed from here: its slot is left out rather than guessed.
    if (isDryBucket(bucket) && known.has(l.userId)) pulls.push({ atMs: l.createdAt.getTime(), agentId: l.userId });
  }

  const pulledIds = [...bucketOf.keys()];
  const rows = await db.order.findMany({
    where: { companyId: ctx.companyId, storeId: ctx.storeId, OR: [{ createdAt: range }, ...(pulledIds.length > 0 ? [{ id: { in: pulledIds } }] : [])] },
    select: ORDER_SELECT,
    orderBy: { createdAt: 'asc' },
    take: MAX_ORDERS + 1,
  });
  const ordersCut = rows.length > MAX_ORDERS;
  const orders: DryOrder[] = [];
  for (const r of rows.slice(0, MAX_ORDERS)) {
    const pulled = bucketOf.has(r.id);
    const bucket = pulled ? bucketOf.get(r.id) : 'NEW';
    if (!bucket) continue;
    const created = r.createdAt.getTime();
    const when = (r.postponedUntil ?? r.nextFollowUpAt)?.getTime();
    const taken = pulledAt.get(r.id) ?? dayEndMs;
    // «الجديد»: ready when made (an older one was already waiting when the day began). The others: ready at the promised time, when it fell inside the day before the pull.
    const arrival = bucket === 'NEW' ? Math.max(created, dayStartMs) : when !== undefined && when >= dayStartMs && when <= taken ? when : dayStartMs;
    orders.push({
      id: r.id, arrivalMs: arrival, promisedAtMs: when ?? null, createdAtMs: created, bucket, confirmationStatus: bucket === 'NEW' ? 'NEW' : r.confirmationStatus, source: r.source, channelKind: r.channel?.kind ?? null,
      productId: r.productId, offerId: r.offerId, regionId: r.regionId, attempts: bucket === 'NEW' ? 0 : Math.max(1, r._count.contactAttempts), value: Number(r.totalAmount), currency: r.currency,
    });
  }
  return { day: `${y.year}-${two(y.month)}-${two(y.day)}`, timezone: ctx.country.timezone, dayStartMs, dayEndMs, agents: desk, orders, pulls, baseAt: ctx.baseAt, truncated: { orders: ordersCut, pulls: pullsCut }, freshMinutes: (await readConfirmationRule(db, ctx.companyId)).freshMinutes };
}

/** Kept for the door: the base is today's settings; nothing of the world changes it. */
export type BaseAt = (agentId: string, minute: number) => BaseState;
