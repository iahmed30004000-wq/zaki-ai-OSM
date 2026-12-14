import type { db } from './db';
import { bucketsForProducts, type StockBuckets } from './stock-buckets';

/**
 * THE BUCKETS, AS A PAGE READS THEM — «متاح · محجوز · مشحون · بالمستودع · الكل» (the owner's model of 13/12), for the product page and
 * the products list.
 *
 * `stock-buckets.ts` is the reader: it counts, it never decides who may be told or how a screen waits for it. This file is the one
 * place a REQUEST asks it, so the two doors that do (the product's `GET …/stock` and the catalogue's `GET /api/products/stats`) cannot
 * ask it two different ways.
 *
 * ── ONE SNAPSHOT ──
 *
 * The buckets only add up (`booked` is not negative, `free` is the number `availableStock` says) when they are read from ONE instant:
 * the readers are separate statements, and a delivery landing between two of them would print «محجوز −2» for a moment. So the call is
 * ONE `REPEATABLE READ READ ONLY` transaction on the main pool — PostgreSQL itself refuses any write inside it, and every statement
 * sees the same rows — with an explicit timeout and an explicit wait for a connection (the first request path that does this;
 * `scripts/erp/baseline.ts` and `scripts/stock/buckets-report.ts` are the same transaction for a script). `runInHeavyLane` is the
 * fallback the performance gate (BACKLOG STK-9) names, if the numbers ever say so: it is six shared connections and no snapshot.
 *
 * ── EVERY STATEMENT PLANNED WITH ITS OWN VALUES (measured, BACKLOG STK-9) ──
 *
 * The readers ask the ledger and the orders with long lists (`referenceId IN (…the returning parcels…)`, `productId IN (…the catalogue…)`).
 * A driver that keeps prepared statements (Prisma does) is given a GENERIC plan by PostgreSQL after the fifth run of a statement, and a
 * generic plan cannot turn a list of parameters into a hash: it compares every row of the product's ledger with every id of the list.
 * Measured on the hoodie of the gate's data set (28k sale lines, 640 returning parcels): 6 ms planned with the values, 300–600 ms as a
 * generic plan — the same rows, the same index. So the page's transaction asks for a plan per run (`plan_cache_mode`, local to the
 * transaction, gone when it ends): a fraction of a millisecond of planning per statement, and the cost follows the data, not the run count.
 *
 * ── THE WHOLE SHELF, ON PURPOSE ──
 *
 * `storeId: null`: the product's whole shelf, wherever the batches and the holding orders are — exactly what the page's old numbers
 * (`productCost`, `reservedElsewhere`, `productCosts`) have always asked, no store filter. A product belongs to one store, so this
 * is the same rows; it is said out loud so the new `free` is the old `available` to the unit and no screen shows two answers.
 *
 * ── A DASH IS BETTER THAN A WRONG NUMBER, AND A PAGE THAT DOES NOT LOAD IS WORSE ──
 *
 * It never throws. A read that fails, runs out of time or cannot get a connection is `null`: the door leaves the `buckets` key OUT
 * (absent, never zero — a zero is the claim «nothing is with the courier»), and the screens say so. The numbers that were on the
 * page before are untouched beside it.
 */

/**
 * The transaction's first statement: from then on PostgreSQL refuses any write and every read sees one instant. The very statement
 * of `READ_ONLY_START` (`scripts/erp/baseline.ts`) — `stock-buckets-page.test.ts` keeps the two the same.
 */
export const SNAPSHOT_START = 'SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY';

/**
 * How long a PAGE waits for its numbers: the whole read, and the wait for a free connection. The performance gate (STK-9) holds a
 * product's buckets to well under a second; this is the ceiling after which the page goes on without them.
 */
export const READ_OPTIONS = { timeout: 8_000, maxWait: 2_000 } as const;

/** One statement may not run longer than this inside the transaction (local to it: gone when it ends). */
export const STATEMENT_TIMEOUT = '4s';

/** Plan every statement of the transaction with the values it is run with, never a cached generic plan (see «EVERY STATEMENT PLANNED…»). */
export const PLAN_CACHE_MODE = 'force_custom_plan';

/**
 * WHAT THE SCREEN PRINTS — the reader's buckets with «راجع» already added up, so no screen does arithmetic on stock.
 *
 *   inWarehouse = free + booked              here, in the building (what a count should find, less the packed box)
 *   owned       = free + booked + shipped    everything the shop owns that has not been delivered
 *   shipped.comingBack = returning + owedBack   «راجع»: the courier says it is coming back and the returns desk has not counted it
 */
export interface PageBuckets {
  /** متاح — what a new order may still be promised. Negative when the shop oversold. */
  free: number;
  /** محجوز — a confirmed order holds it and it is still in the building. */
  booked: number;
  /** مشحون — with the courier. */
  shipped: {
    total: number;
    /** On the road or at the door. */
    withCourier: number;
    /** «راجع» — on its way back, not counted at the warehouse yet. */
    comingBack: number;
  };
  /** بالمستودع */
  inWarehouse: number;
  /** الكل */
  owned: number;
}

export function pageBucketsOf(b: StockBuckets): PageBuckets {
  return {
    free: b.free,
    booked: b.booked,
    shipped: { total: b.shipped.total, withCourier: b.shipped.withCourier, comingBack: b.shipped.returning + b.shipped.owedBack },
    inWarehouse: b.inWarehouse,
    owned: b.owned,
  };
}

/**
 * THE BUCKETS OF THESE PRODUCTS, OR `null` WHEN THEY COULD NOT BE READ. Every requested product is in the answer, zeros included.
 * «مسلَّم» is not asked (`withDelivered` off): neither screen prints it, and it is two more statements.
 */
export async function readPageBuckets(
  client: Pick<typeof db, '$transaction'>,
  p: { companyId: string; productIds: string[] }
): Promise<Map<string, PageBuckets> | null> {
  const productIds = [...new Set(p.productIds)];
  if (productIds.length === 0) return new Map();
  try {
    const answer = await client.$transaction(async (tx) => {
      await tx.$executeRawUnsafe(SNAPSHOT_START);
      await tx.$queryRaw`SELECT set_config('statement_timeout', ${STATEMENT_TIMEOUT}, true), set_config('plan_cache_mode', ${PLAN_CACHE_MODE}, true)`;
      return bucketsForProducts(tx, { companyId: p.companyId, storeId: null, productIds, withDelivered: false });
    }, READ_OPTIONS);
    return new Map([...answer].map(([productId, buckets]): [string, PageBuckets] => [productId, pageBucketsOf(buckets)]));
  } catch (e) {
    // The error's NAME only: a message can carry a statement and its parameters.
    console.warn('The stock buckets could not be read, the page goes on without them:', e instanceof Error ? e.name : 'unknown');
    return null;
  }
}
