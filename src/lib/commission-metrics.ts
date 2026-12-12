import type { Prisma } from '@prisma/client';
import { db } from './db';
import { CONFIRMATION_REFUSED, DELIVERED_SHIPPING, rateOf } from './order-state';
import { whereCountsTowardCommission } from './commission-fairness';
import type { CommissionMetric, CountBy } from './commission-rules';
import { upsellUnits } from './line-upsell';

type Tx = Prisma.TransactionClient | typeof db;

/**
 * WHAT A PERSON DID IN A SPAN — the numbers a commission rule counts.
 *
 * Each metric is read from the same columns the performance screens read, so
 * a payslip and a screen can never disagree about the same week. In
 * particular "delivered" includes a partial delivery everywhere EXCEPT the
 * accrual rule in commission.ts, which the owner deliberately limited to a
 * full delivery — see the comment there before widening anything.
 */

export interface MetricScope {
  companyId: string;
  storeId: string;
  userId: string;
  start: Date;
  /** Exclusive: the first moment AFTER the span. */
  end: Date;
  /** A target on one product rather than on everything sold. */
  productId?: string | null;
  /** What a «pieces sold» rule counts: every piece (the default) or once per delivered order that has any — read only by CROSS_SELL_UNITS and UPSELL_UNITS. */
  countBy?: CountBy | null;
}

export interface MetricResult {
  /** What the rule's tiers are matched against. */
  count: number;
  /** The money a PERCENT rule applies to. */
  amount: number;
  /** The orders behind the figure, so an entry can point at them. */
  orderIds: string[];
}

const EMPTY: MetricResult = { count: 0, amount: 0, orderIds: [] };

/**
 * A CANCELLED ORDER IS NEVER IN A COMMISSION BASE.
 *
 * The owner's rule: «قاعدة عمولة صحيح ما بظهر ولا طلب ملغي سواء قبل التأكيد
 * او بعد التأكيد». Composed with `AND` rather than spread, deliberately: a
 * spread would collide with the `confirmationStatus` key that two of the
 * readers below already pin, and whichever one came second in the object
 * would silently win. `AND` says "countable, and also this" and cannot be
 * broken by reordering.
 *
 * The predicate itself lives in `commission-fairness.ts` so this file and the
 * fairness measure ask one question rather than two spellings of it.
 */
function countable(where: Prisma.OrderWhereInput): Prisma.OrderWhereInput {
  return { AND: [whereCountsTowardCommission(), where] };
}

/**
 * Orders whose sale money counts: delivered inside the span.
 *
 * The cancellation guard is redundant here today — `assertCancellable`
 * refuses to cancel an order that has left the warehouse, so a DELIVERED
 * order cannot also be cancelled — but `order-state.ts` states plainly that
 * "a cancelled shipment is cancelled whatever the confirmation says", so the
 * two columns are allowed to disagree by design. A base that relies on a
 * guard in a different file to stay correct is a base that breaks the day
 * that guard is relaxed.
 */
function deliveredIn(scope: MetricScope): Prisma.OrderWhereInput {
  return countable({
    companyId: scope.companyId,
    storeId: scope.storeId,
    shippingStatus: { in: [...DELIVERED_SHIPPING] },
    deliveredAt: { gte: scope.start, lt: scope.end },
  });
}

/** The sale, without the courier's fee — the same basis accrual uses. */
function saleOf(order: { totalAmount: number | Prisma.Decimal; deliveryFee: number | Prisma.Decimal | null }): number {
  return Number(order.totalAmount) - Number(order.deliveryFee ?? 0);
}

async function ordersFor(tx: Tx, where: Prisma.OrderWhereInput) {
  return tx.order.findMany({
    where,
    select: { id: true, totalAmount: true, deliveryFee: true },
  });
}

/**
 * How many units this person ADDED to orders — the confirmation agent's
 * cross-sell.
 *
 * Only what was added AFTER intake, by this person. An order that arrived
 * already carrying three units because the landing page offered a bundle was
 * sold by the page, not by the agent on the phone, and it earns them
 * nothing: those lines are stamped INTAKE at creation, by every door.
 */
async function crossSellUnits(tx: Tx, scope: MetricScope): Promise<MetricResult> {
  const orders = await ordersFor(tx, deliveredIn(scope));
  if (orders.length === 0) return EMPTY;

  const lines = await tx.orderItem.findMany({
    where: {
      companyId: scope.companyId,
      orderId: { in: orders.map((o) => o.id) },
      addedById: scope.userId,
      addedStage: { not: 'INTAKE' },
      ...(scope.productId ? { productId: scope.productId } : {}),
    },
    select: { orderId: true, quantity: true },
  });

  const touched = new Set(lines.map((l) => l.orderId));
  return {
    count: scope.countBy === 'ORDER' ? touched.size : lines.reduce((sum, l) => sum + l.quantity, 0),
    amount: orders.filter((o) => touched.has(o.id)).reduce((sum, o) => sum + saleOf(o), 0),
    orderIds: [...touched],
  };
}

/**
 * أب سيل — the pieces this person RAISED on a line that came with fewer (`line-upsell.ts`): the delivered quantity above the entry quantity, in the name of whoever
 * raised it. Only delivered orders (the same base as every delivered-decided metric), only lines that carry an entry quantity. A rule counts every piece or once per
 * order that has any (`countBy`); the amount a PERCENT rule applies to is the sale of the orders touched.
 */
async function upsellUnitsOf(tx: Tx, scope: MetricScope): Promise<MetricResult> {
  // PERSON FIRST: her raised lines are a handful, the store's delivered orders are thousands — the order condition rides on the line as a relation, and only the orders her
  // lines touch are read afterwards (for the money a PERCENT rule applies to). One small id list, however big the store's span is.
  const lines = await tx.orderItem.findMany({
    where: {
      companyId: scope.companyId,
      raisedById: scope.userId,
      entryQuantity: { not: null },
      order: { is: deliveredIn(scope) },
      ...(scope.productId ? { productId: scope.productId } : {}),
    },
    select: { orderId: true, quantity: true, entryQuantity: true, deliveredQty: true },
  });
  if (lines.length === 0) return EMPTY;

  const perOrder = new Map<string, number>();
  for (const l of lines) {
    const units = upsellUnits(l);
    if (units > 0) perOrder.set(l.orderId, (perOrder.get(l.orderId) ?? 0) + units);
  }
  if (perOrder.size === 0) return EMPTY;
  const orders = await tx.order.findMany({ where: { companyId: scope.companyId, id: { in: [...perOrder.keys()] } }, select: { id: true, totalAmount: true, deliveryFee: true } });
  return {
    count: scope.countBy === 'ORDER' ? perOrder.size : [...perOrder.values()].reduce((sum, n) => sum + n, 0),
    amount: orders.reduce((sum, o) => sum + saleOf(o), 0),
    orderIds: [...perOrder.keys()],
  };
}

/**
 * Orders this moderator brought that arrived with more than one unit — the
 * moderator's cross-sell, and a DIFFERENT thing from the agent's.
 *
 * The agent earns on units they added during a call. The moderator earns on
 * an order that came in multi-unit at all, because the offer that sold it is
 * theirs. Merging the two would pay one person for the other's work.
 */
async function multiUnitOrders(tx: Tx, scope: MetricScope): Promise<MetricResult> {
  const orders = await tx.order.findMany({
    where: { ...deliveredIn(scope), moderatorId: scope.userId },
    select: {
      id: true, totalAmount: true, deliveryFee: true,
      items: {
        ...(scope.productId ? { where: { productId: scope.productId } } : {}),
        select: { quantity: true, freeQuantity: true },
      },
    },
  });

  const multi = orders.filter(
    (o) => o.items.reduce((sum, i) => sum + i.quantity + i.freeQuantity, 0) > 1
  );
  return {
    count: multi.length,
    amount: multi.reduce((sum, o) => sum + saleOf(o), 0),
    orderIds: multi.map((o) => o.id),
  };
}

/** Orders this person confirmed inside the span. */
async function confirmedCount(tx: Tx, scope: MetricScope): Promise<MetricResult> {
  const orders = await ordersFor(tx, countable({
    companyId: scope.companyId,
    storeId: scope.storeId,
    confirmedById: scope.userId,
    confirmationStatus: 'CONFIRMED',
    confirmedAt: { gte: scope.start, lt: scope.end },
    ...(scope.productId ? { items: { some: { productId: scope.productId } } } : {}),
  }));
  return {
    count: orders.length,
    amount: orders.reduce((sum, o) => sum + saleOf(o), 0),
    orderIds: orders.map((o) => o.id),
  };
}

/**
 * Orders this moderator brought in, counted when they arrived.
 *
 * THIS READER HAD NO STATUS FILTER AT ALL, and it is the one the owner is
 * complaining about: «قاعدة عمولة صحيح ما بظهر ولا طلب ملغي». Every order a
 * moderator entered in the span was counted, cancelled ones included — so a
 * cancelled order sat both in the count a tiered rule bands on and in the
 * `amount` a PERCENT rule multiplies. Measured on this database on
 * 2026-09-29: 1 of the 150 orders in this base, carrying 20.00 of sale value.
 * Small here only because the whole record holds 7 refusals; a live COD shop
 * refuses nothing like 0.7%, and every one of those would have been paid on.
 *
 * Unlike the delivered readers above, this one counts orders AT ARRIVAL —
 * before anybody knows what becomes of them — which is exactly why it needed
 * the filter most and was the only place without it.
 */
async function sourcedCount(tx: Tx, scope: MetricScope): Promise<MetricResult> {
  const orders = await ordersFor(tx, countable({
    companyId: scope.companyId,
    storeId: scope.storeId,
    moderatorId: scope.userId,
    createdAt: { gte: scope.start, lt: scope.end },
    ...(scope.productId ? { items: { some: { productId: scope.productId } } } : {}),
  }));
  return {
    count: orders.length,
    amount: orders.reduce((sum, o) => sum + saleOf(o), 0),
    orderIds: orders.map((o) => o.id),
  };
}

/** Orders delivered in the span that this person confirmed. */
async function orderDelivered(tx: Tx, scope: MetricScope): Promise<MetricResult> {
  const orders = await ordersFor(tx, {
    ...deliveredIn(scope),
    confirmedById: scope.userId,
    ...(scope.productId ? { items: { some: { productId: scope.productId } } } : {}),
  });
  return {
    count: orders.length,
    amount: orders.reduce((sum, o) => sum + saleOf(o), 0),
    orderIds: orders.map((o) => o.id),
  };
}

/**
 * Orders this person confirmed and did not have refused — the DENOMINATOR of
 * the delivery rate, and the population its minimum sample is measured over.
 *
 * One definition for both, because they were two copies of the same five
 * lines: a rate could be computed over one population while the sample floor
 * was checked against another, and nothing on any screen would look wrong.
 */
function everConfirmedBy(scope: MetricScope): Prisma.OrderWhereInput {
  return countable({
    companyId: scope.companyId,
    storeId: scope.storeId,
    confirmedById: scope.userId,
    confirmationStatus: { notIn: [...CONFIRMATION_REFUSED] },
    confirmedAt: { gte: scope.start, lt: scope.end },
  });
}

/**
 * Delivered out of what this person confirmed, as a whole number.
 *
 * The denominator is every order they confirmed in the span — including the
 * ones that shipped and the ones that came back — because an order confirmed
 * is an order the courier was given. `count` is the RATE here, which is what
 * a tier like "70% and above" is matched against; `amount` is the money of
 * the delivered ones, for a rule that pays a percentage of it.
 */
async function deliveryRate(tx: Tx, scope: MetricScope): Promise<MetricResult> {
  const confirmed = await tx.order.findMany({
    where: everConfirmedBy(scope),
    select: { id: true, shippingStatus: true, totalAmount: true, deliveryFee: true },
  });
  if (confirmed.length === 0) return EMPTY;

  const delivered = confirmed.filter((o) => (DELIVERED_SHIPPING as readonly string[]).includes(o.shippingStatus));
  return {
    count: rateOf(delivered.length, confirmed.length) ?? 0,
    amount: delivered.reduce((sum, o) => sum + saleOf(o), 0),
    orderIds: delivered.map((o) => o.id),
  };
}

/**
 * THE COUNTS A DELIVERY-RATE GATE READS: of the orders this person confirmed in the span (and did not have refused — the same population as the rate's
 * denominator), how many are delivered. Two plain counts, so the gate can compare them exactly instead of the rounded rate.
 */
export async function gateCounts(tx: Tx, scope: MetricScope): Promise<{ confirmed: number; delivered: number }> {
  // One grouped read of the cohort: the total and the delivered statuses are summed from its buckets.
  const groups = await tx.order.groupBy({ by: ['shippingStatus'], where: everConfirmedBy(scope), _count: { _all: true } });
  const delivered = new Set<string>(DELIVERED_SHIPPING);
  return {
    confirmed: groups.reduce((sum, g) => sum + g._count._all, 0),
    delivered: groups.filter((g) => delivered.has(g.shippingStatus)).reduce((sum, g) => sum + g._count._all, 0),
  };
}

const READERS: Record<Exclude<CommissionMetric, 'RANK_PRIZE'>, (tx: Tx, scope: MetricScope) => Promise<MetricResult>> = {
  ORDER_DELIVERED: orderDelivered,
  CONFIRMED_COUNT: confirmedCount,
  SOURCED_COUNT: sourcedCount,
  DELIVERY_RATE: deliveryRate,
  CROSS_SELL_UNITS: crossSellUnits,
  UPSELL_UNITS: upsellUnitsOf,
  MULTI_UNIT_ORDERS: multiUnitOrders,
};

/**
 * WHEN a person reached her confirmed figure: the time of the LAST of the orders she confirmed (her count became what it is with that one). The daily prize
 * (ج٥) tells two people level on the same count apart by it — the one who reached it earlier stands higher. Null when none of the orders has a time.
 */
export async function reachedAt(tx: Tx, orderIds: string[]): Promise<number | null> {
  if (orderIds.length === 0) return null;
  const last = await tx.order.aggregate({ where: { id: { in: orderIds } }, _max: { confirmedAt: true } });
  return last._max.confirmedAt ? last._max.confirmedAt.getTime() : null;
}

/** What this person did in this span, by the measure a rule asks for. */
export async function measure(tx: Tx, metric: string, scope: MetricScope): Promise<MetricResult> {
  const read = READERS[metric as keyof typeof READERS];
  if (!read) return EMPTY;
  return read(tx, scope);
}

/**
 * How many ORDERS the figure rests on.
 *
 * A delivery rate of 100% out of two orders is not performance, and a rule
 * can refuse to pay below a minimum. For the rate that is the confirmed
 * count, not the delivered one; for everything else the count is itself.
 */
export async function sampleSize(tx: Tx, metric: string, scope: MetricScope): Promise<number> {
  if (metric !== 'DELIVERY_RATE') return (await measure(tx, metric, scope)).count;
  // The SAME clause the rate's denominator uses, by calling it rather than
  // repeating it. These two were separate copies of one five-line filter, so
  // a rate could be computed over one population and refused for a small
  // sample measured over another — and nothing would have looked wrong.
  return tx.order.count({ where: everConfirmedBy(scope) });
}
