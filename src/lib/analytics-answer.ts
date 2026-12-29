import { NextResponse } from 'next/server';
import { projectAnalytics } from '@/lib/analytics-projection';
import { apiErrorResponse } from '@/lib/api-error';
import { can } from '@/lib/authorization';
import type { SessionUser } from '@/types/auth';
import { getCompanyAnalytics, reportRange, previousRange, DateFilter } from '@/lib/analytics';
import { rateLimit } from '@/lib/rate-limit';
import { db } from '@/lib/db';
import { REPORT_TTL_MS, heavyOnce } from '@/lib/heavy-lane';
import { expensesOf } from '@/lib/expense-scope';
import { countOutcomes } from '@/lib/order-outcome';
import { DELIVERED_SHIPPING, rateOf, whereDelivered } from '@/lib/order-state';
import {
  DOOR_FAILED_SHIPPING,
  DOOR_RETURNED_SHIPPING,
  UNCOLLECTED_SETTLEMENT,
  UNRECORDED_SETTLEMENT,
  doorOutcome,
  trustOf,
  type DoorOutcome,
} from '@/lib/cod-vitals';

/**
 * WHAT THE DOOR DECIDED, FOR ONE WINDOW.
 *
 * Three counts rather than a groupBy so the three sets read as the three
 * facts they are, and so `doorOutcome` — which owns the denominator — is the
 * only place the arithmetic happens.
 */
async function doorFor(
  where: Record<string, unknown>
): Promise<DoorOutcome & { delivered: number; failed: number; returned: number; returnRequested: number; returnRateReceived: number | null }> {
  const [delivered, failed, returned, returnRequested] = await Promise.all([
    db.order.count({ where: { ...where, ...whereDelivered() } }),
    db.order.count({ where: { ...where, shippingStatus: { in: [...DOOR_FAILED_SHIPPING] } } }),
    db.order.count({ where: { ...where, shippingStatus: { in: [...DOOR_RETURNED_SHIPPING] } } }),
    // 26/12: how many of «returned» are only a return REQUEST — the parcel has not reached the warehouse. The rate above counts them on purpose
    // (the customer refused, the fees are spent); the screen says so and shows the rate of the parcels that are back, beside it.
    db.order.count({ where: { ...where, shippingStatus: 'RETURN_REQUESTED' } }),
  ]);
  const outcome = doorOutcome({ delivered, failed, returned });
  return {
    delivered, failed, returned, returnRequested, ...outcome,
    returnRateReceived: rateOf(Math.max(0, returned - returnRequested), outcome.decided),
  };
}

/** Every shipping status the door has finished with, for a per-product rate. */
const DOOR_DECIDED_SHIPPING = [
  ...DELIVERED_SHIPPING,
  ...DOOR_FAILED_SHIPPING,
  ...DOOR_RETURNED_SHIPPING,
];

export interface ProductReturns {
  productId: string;
  returned: number;
  decided: number;
  /** Whole-number percentage, or null when the door decided nothing for it. */
  rate: number | null;
}

/**
 * WHICH PRODUCT THE CUSTOMER REFUSES AT THE DOOR.
 *
 * Nothing in this system computed it. `productStats` counts rejections — the
 * refusal on the PHONE, before a fee was paid — and stops there, so the
 * expensive half of the same question had no answer anywhere: 22% of parcels
 * that reached a verdict came back, and no screen could say which product
 * they were.
 *
 * Grouped on (productId, orderId) and counted one per pair, exactly the way
 * `getCompanyAnalytics` reads its product stats. Counting LINES instead
 * would make a product ordered twice on one parcel come back twice, and a
 * rate whose numerator and denominator count different things is the defect
 * that put a delivery rate over 100% in this file's history.
 */
async function returnsByProduct(where: Record<string, unknown>): Promise<ProductReturns[]> {
  const [returnedPairs, decidedPairs] = await Promise.all([
    db.orderItem.groupBy({
      by: ['productId', 'orderId'],
      where: { order: { ...where, shippingStatus: { in: [...DOOR_RETURNED_SHIPPING] } } },
    }),
    db.orderItem.groupBy({
      by: ['productId', 'orderId'],
      where: { order: { ...where, shippingStatus: { in: DOOR_DECIDED_SHIPPING } } },
    }),
  ]);

  const tally = new Map<string, { returned: number; decided: number }>();
  const at = (id: string) => {
    const row = tally.get(id) ?? { returned: 0, decided: 0 };
    tally.set(id, row);
    return row;
  };
  for (const p of decidedPairs) at(p.productId).decided++;
  for (const p of returnedPairs) at(p.productId).returned++;

  return [...tally.entries()]
    .map(([productId, v]) => ({ productId, ...v, rate: rateOf(v.returned, v.decided) }))
    // Most parcels back first. By COUNT and not by rate: one product out of
    // three coming back is 33% and one parcel, and thirty out of a hundred
    // and fifty is the money. The rate travels beside each row with its own
    // verdict, which is where a small sample gets refused.
    .sort((a, b) => b.returned - a.returned || (b.rate ?? 0) - (a.rate ?? 0));
}

/**
 * EVERY NUMBER OF THE ANSWER, BEFORE ANYONE'S KEY DECIDES WHAT THEY MAY READ OF IT.
 *
 * The user-independent half of `answerAnalytics`, moved here unchanged so it can be computed ONCE for a question and shared
 * (`heavyOnce`, lib/heavy-lane.ts): the board, the dashboard and every open tab asking for the same company, store and window read
 * the same bundle, and it runs in the reports' lane so its dozen parallel queries never take the pool the rest of the site uses.
 * Who may see which part of it is decided AFTER, per person, by `answerAnalytics` — nothing here reads `user`.
 */
async function computeBundle(scope: { companyId: string; storeId: string }, filter: DateFilter, timeZone: string | null) {
  const { companyId, storeId } = scope;
    // «الكل» on the dashboard is the whole history — asked for here, by
    // name, and not by the engine's default (see `reportRange`).
    const analytics = await getCompanyAnalytics({ companyId, storeId }, filter, reportRange(filter, timeZone));
    // Where every order ended up, in the owner's words — over the WHOLE
    // history, not the period: «how did my orders end» is asked of all of them.
    const outcomes = await countOutcomes(db, { companyId, storeId });

    /**
     * AND THE SAME FIGURES FOR THE WINDOW BEFORE THIS ONE.
     *
     * «٣٧٥ ديناراً» is not information. «٣٧٥، وكانت ٥١٠» is a morning's
     * work. Every number a manager opens this screen for is a comparison
     * they were going to make in their head anyway, usually wrongly.
     *
     * Only the handful the cards show, and only when the period HAS a
     * before: «الكل» has no previous, so the cards simply draw no line.
     */
    const prior = previousRange(filter, timeZone);

    /**
     * THE COD VITALS — the numbers this screen was missing, and the gate
     * that decides whether the ones it already had may be printed.
     *
     * Computed here rather than inside `getCompanyAnalytics` because that
     * function is the profit engine that four screens and the assistant all
     * read, and none of the others asks these questions. What it owns — the
     * window, the scope, the revenue rule — is reused rather than rebuilt.
     */
    const { start, end } = reportRange(filter, timeZone);
    const scopeWhere = { companyId, ...(storeId ? { storeId } : {}) };
    const windowWhere = {
      ...scopeWhere,
      ...(start && end ? { createdAt: { gte: start, lte: end } } : {}),
    };

    const [door, priorDoor, productReturns, deliveredCount, costedCount, expenseRows, outstanding, unrecorded] =
      await Promise.all([
        doorFor(windowWhere),
        prior ? doorFor({ ...scopeWhere, createdAt: { gte: prior.start, lte: prior.end } }) : Promise.resolve(null),
        returnsByProduct(windowWhere),

        /**
         * THE COVERAGE OF THE ONE FIELD THE WHOLE PROFIT LINE RESTS ON.
         *
         * Measured on the live database before this was written: cost of
         * goods is recorded on 4 of 119 delivered orders, so the margin the
         * cards printed was 76.93% — revenue with the word «ربح» over it.
         * The count is cheap and it is the difference between a screen that
         * lies confidently and one that says which field to go and fill in.
         */
        db.order.count({ where: { ...windowWhere, ...whereDelivered() } }),
        db.order.count({ where: { ...windowWhere, ...whereDelivered(), estimatedCostOfGoods: { gt: 0 } } }),

        // Expenses have no per-order denominator — they are company-wide
        // rows — so they are not a coverage share. An empty table is still a
        // hole in the net profit, and the screen says so rather than
        // subtracting zero and calling the result net.
        db.expense.count({
          where: { ...expensesOf(companyId, storeId), ...(start && end ? { expenseDate: { gte: start, lte: end } } : {}) },
        }),

        /**
         * THE MONEY DELIVERED AND NOT YET IN OUR HANDS.
         *
         * DELIBERATELY NOT WINDOWED. Money a courier owes us is owed
         * whatever month the order was typed in, and a figure that shrinks
         * when somebody clicks «اليوم» would be read as an exposure that
         * shrank. Every other number on this screen belongs to the chosen
         * period; this one belongs to the shop, and the card says so.
         *
         * The two halves are summed apart because Prisma has no COALESCE
         * aggregate — the same shape, for the same reason, as the delivered
         * revenue in `analytics.ts`, and the same rule: what the door
         * recorded where it recorded anything, the order's total where it
         * did not.
         */
        Promise.all([
          db.order.aggregate({
            where: {
              ...scopeWhere,
              shippingStatus: { in: [...DELIVERED_SHIPPING] },
              settlementStatus: { in: [...UNCOLLECTED_SETTLEMENT] },
              collectedAmount: { not: null },
            },
            _sum: { collectedAmount: true },
            _count: { _all: true },
          }),
          db.order.aggregate({
            where: {
              ...scopeWhere,
              shippingStatus: { in: [...DELIVERED_SHIPPING] },
              settlementStatus: { in: [...UNCOLLECTED_SETTLEMENT] },
              collectedAmount: null,
            },
            _sum: { totalAmount: true },
            _count: { _all: true },
          }),
        ]),

        // Delivered, and nobody wrote down whether the cash came back. Not
        // a debt and not a settlement — a hole, counted so it can be named.
        db.order.count({
          where: {
            ...scopeWhere,
            shippingStatus: { in: [...DELIVERED_SHIPPING] },
            settlementStatus: { in: [...UNRECORDED_SETTLEMENT] },
          },
        }),
      ]);

    const previous = prior
      ? await getCompanyAnalytics({ companyId, storeId }, filter, prior).then((p) => ({
          netProfit: p.financials.netProfit,
          deliveredRevenue: p.financials.deliveredRevenue,
          confirmationRate: p.rates.confirmationRate,
          deliveryRate: p.rates.deliveryRate,
          orders: p.ordersCount.total,
          returnRate: priorDoor?.returnRate ?? null,
        }))
      : null;

  return { analytics, outcomes, previous, door, productReturns, deliveredCount, costedCount, expenseRows, outstanding, unrecorded };
}

/**
 * THE ANSWER BOTH BOARDS READ — and nothing else decides who may ask.
 *
 * The dashboard (`/api/analytics`) and the performance board
 * (`/api/analytics/performance`) read the same builder and the same
 * projection; each route asks `reports.view` itself BEFORE calling this (never
 * `dashboard.view`, which nearly every role holds). The rate window is per door
 * (`rateKey`) so two open boards do not share one.
 */
export async function answerAnalytics(
  req: Request,
  who: {
    companyId: string;
    storeId: string;
    user: SessionUser;
    /**
     * The zone «اليوم» is cut in (F-33): the store's when «يوم التقارير بتوقيت المتجر» is on (`reportDayZone`), else null or
     * absent — the server's midnight, the answer this door has always given.
     */
    timeZone?: string | null;
  },
  rateKey: string,
) {
  try {
    const { companyId, storeId, user } = who;
    const timeZone = who.timeZone ?? null;

    // Heavy analytics query — rate limit generously (30/min per user) so the
    // dashboard's 30s polling never hits it, but runaway clients are capped.
    const rl = rateLimit(`${rateKey}:${companyId}:${user.id}`, 30, 60 * 1000);
    if (!rl.allowed) {
      return NextResponse.json(
        { errorAr: `طلبات كثيرة جداً. أعد المحاولة بعد ${rl.retryAfterSec} ثانية` },
        { status: 429 }
      );
    }

    const { searchParams } = new URL(req.url);

    const period = (searchParams.get('period') as any) || 'all';
    const startDate = searchParams.get('startDate') || undefined;
    const endDate = searchParams.get('endDate') || undefined;

    const filter: DateFilter = { period, startDate, endDate };
    // ONE COMPUTATION PER QUESTION: the same company, store and window share it (and it is kept for a minute — `REPORT_TTL_MS`).
    // What is shared is the user-independent bundle; the projection below is per person. The zone is part of the question (F-33):
    // a bundle cut at the store's midnight is never handed to a reader of the server's — and off, the key is the one it always was.
    const range = reportRange(filter, timeZone);
    const key = [
      'analytics',
      companyId,
      storeId ?? '',
      filter.period ?? '',
      filter.startDate ?? '',
      filter.endDate ?? '',
      range.start?.toISOString() ?? '',
      range.end?.toISOString() ?? '',
      ...(timeZone ? [`tz:${timeZone}`] : []),
    ].join('|');
    // «الكل» is the whole history and the dashboard asks for it every two minutes: it is kept five times longer than a named window,
    // which stays at a minute (13/11). A window with both ends is exactly the question it was a minute ago.
    const ttl = range.start && range.end ? REPORT_TTL_MS : 5 * REPORT_TTL_MS;
    const { analytics, outcomes, previous, door, productReturns, deliveredCount, costedCount, expenseRows, outstanding, unrecorded } =
      await heavyOnce(key, ttl, () => computeBundle({ companyId, storeId }, filter, timeZone));

    const [collected, uncollected] = outstanding;
    const outstandingMoney =
      Number(collected._sum.collectedAmount || 0) + Number(uncollected._sum.totalAmount || 0);

    /*
     * THE MONEY LEAVES ONLY FOR SOMEBODY ALLOWED TO SEE MONEY.
     *
     * This answer was gated on `analytics.view`, which the engine resolved
     * to `reports.view` — and a MODERATOR holds that. So the payload was
     * handing a salesperson the company's `netProfit`, `grossProfit`,
     * `profitMargin`, `costOfGoodsSold`, `commission` and
     * `operationalExpenses`.
     *
     * The dashboard never SHOWED them those cards: it wraps every
     * financial tile in `canFinance`, which reads `finance.view`. So the
     * rule was already decided and already written down — on the client,
     * where it is a decoration. «A control hidden in the UI but permitted
     * by the API is not a permission.»
     *
     * Verified as `sara@bioderma.com` (MODERATOR, no `finance.view`):
     * `GET /api/analytics?period=today` answered 200 with the whole
     * `financials` object.
     *
     * The COUNTS stay. How many orders were confirmed or delivered is
     * this person's own work, and the rates are what the screen is for.
     */
    const maySeeMoney = can(user, 'finance.view');

    return NextResponse.json({
      // Money in every shape — products, rankings, colleagues' sales and
      // commission, the AI context — and colleagues' names, each to its own
      // key; the latest orders with their customers' phones to nobody. See
      // analytics-projection.ts.
      ...projectAnalytics(analytics as unknown as Record<string, unknown>, user),
      outcomes,
      previous: maySeeMoney
        ? previous
        : previous && (({ netProfit, deliveredRevenue, ...p }) => p)(previous as typeof previous & { deliveredRevenue?: unknown }),
      vitals: {
        door: {
          delivered: door.delivered,
          failed: door.failed,
          returned: door.returned,
          // 26/12 — additive: the part of «returned» that is a request not yet received, and the rate of the parcels that ARE back.
          returnRequested: door.returnRequested,
          returnRateReceived: door.returnRateReceived,
          decided: door.decided,
          returnRate: door.returnRate,
          failureRate: door.failureRate,
        },
        // The verdict travels with the figures it governs, so no screen has
        // to remember which of them rest on a cost.
        cost: trustOf({ present: costedCount, population: deliveredCount, subject: 'كلفة البضاعة' }),
        expenses: { rows: expenseRows },
        // Keyed by product id and NOT joined to a name here: `productStats`
        // in the same payload already carries every product's name, and
        // sending it twice is how one screen comes to show a product under
        // two spellings.
        // The return rate of each product is a smart card (PR-10): ABSENT without `insights.view`.
        ...(can(user, 'insights.view') ? { returnsByProduct: productReturns } : {}),
        outstanding: {
          orders: collected._count._all + uncollected._count._all,
          // The money still out with couriers is money: the tile showing it
          // is behind «عرض المالية» on the screen, and now here too.
          ...(maySeeMoney ? { money: Math.round(outstandingMoney * 100) / 100 } : {}),
          unrecordedOrders: unrecorded,
        },
      },
    });
  } catch (error: any) {
    return apiErrorResponse(error);
  }
}
