import { db } from './db';
import { inStore } from './store-filter';

/**
 * WHAT THE STOCK VERDICT IS MEASURED AGAINST — the delivered-order record.
 *
 * Moved here, unchanged, from `api/inventory/route.ts`, because a second
 * door needs the same two facts: `/api/v1/products?fields=stock_days` hands
 * the media buyer the same «تكفي كم يوم» the inventory screen prints, and a
 * copy of these two functions in a second route would be a second answer to
 * one question the day either is edited.
 */

export const DAY_MS = 86_400_000;

/**
 * HOW FAR BACK THIS STORE'S DELIVERY RECORD GOES.
 *
 * The one number the whole reading rests on. A rate is units divided by a
 * window, and a window taken from a wish rather than from the record turns a
 * product selling 7.7 a day into one selling 1.2 a day — measured on this
 * database, where the delivered record is 13.4 days deep and the caller asks
 * for 90.
 *
 * Zero when nothing has ever been delivered, which `stock-health` reads as
 * «no rate may be stated» rather than as a rate of zero.
 */
export async function ledgerDepthDays(companyId: string, storeId: string | null, now: Date): Promise<number> {
  const first = await db.order.findFirst({
    where: { ...inStore(companyId, storeId), shippingStatus: 'DELIVERED', deliveredAt: { not: null } },
    orderBy: { deliveredAt: 'asc' },
    select: { deliveredAt: true },
  });
  if (!first?.deliveredAt) return 0;
  return Math.max(0, (now.getTime() - first.deliveredAt.getTime()) / DAY_MS);
}

/**
 * WHAT ACTUALLY LEFT, PER PRODUCT, AND WHEN.
 *
 * Read from DELIVERED ORDERS, not from the stock ledger, and the difference
 * is not academic. `inventory_movements` of type SALE were backfilled onto
 * this database on 2026-09-21 by `scripts/backfill-delivered-stock.ts`, so
 * every one of the 119 rows carries the backfill's timestamp: the movement
 * ledger reads 8.1 days deep where the orders read 13.4, and «last sold»
 * taken from it would be the day somebody ran a script. The order knows when
 * the customer took the parcel. Nothing else does.
 *
 * SHIPPED IS NOT SOLD. Only DELIVERED counts — a parcel that went out and
 * came back sold nothing, and counting it as velocity buys stock against a
 * sale that did not happen. The 32 RETURNED orders on this database fall out
 * of this filter by themselves.
 *
 * `deliveredQty` first where a partial delivery recorded it, and the ordered
 * quantity plus gift units otherwise. Gift units are real stock off a real
 * shelf; leaving them out understates how fast the shelf empties.
 */
export async function deliveredPerProduct(
  companyId: string,
  storeId: string | null,
  since: Date
): Promise<Map<string, { units: number; lines: number; lastAt: Date }>> {
  const out = new Map<string, { units: number; lines: number; lastAt: Date }>();
  // `inStore(companyId, null)` matches nothing — «no store chosen» is not «the whole company». The same answer, without asking.
  if (!storeId) return out;
  /*
   * F-48 · A-063 — THE SUM IS MADE BY THE DATABASE (it used to read every delivered order line of the window, joined to its order, and add them up
   * here: unbounded in order volume, and the largest cost left on the balances screen). One grouped statement, the same rule line for line:
   *   · the order is this company's and this store's, `DELIVERED`, delivered on or after `since` (a delivery date there is, so none is missing);
   *   · a line counts `deliveredQty` where a partial delivery recorded it, else `quantity + freeQuantity`; a line that delivered nothing (≤ 0) is not
   *     an observation of selling and is left out BEFORE the count and the latest date, exactly as the old `continue` did;
   *   · per product: the units added, the number of lines counted, and the latest delivery date among those lines.
   * THE WINDOW'S START IS COMPARED IN UTC, not in the session's zone: `deliveredAt` is a `timestamp(3)` without a zone (Prisma stores UTC), and a raw `Date` bound against it is cast
   * through whatever `TimeZone` the connection has — the edge moved by the offset on a server that is not UTC. An ISO string with its `Z` is one instant, whatever the session.
   * Proved number for number against the old read on a real PostgreSQL, also with the session in another zone: `scripts/verify-on-postgres/delivered-per-product.mjs`.
   */
  const rows = await db.$queryRaw<{ productId: string; units: bigint | number; lines: bigint | number; lastAt: Date }[]>`
    SELECT oi."productId" AS "productId",
           SUM(COALESCE(oi."deliveredQty", oi."quantity" + oi."freeQuantity"))::bigint AS "units",
           COUNT(*)::bigint AS "lines",
           MAX(o."deliveredAt") AS "lastAt"
    FROM "order_items" oi
    JOIN "orders" o ON o."id" = oi."orderId"
    WHERE o."companyId" = ${companyId} AND o."storeId" = ${storeId}
      AND o."shippingStatus" = 'DELIVERED' AND o."deliveredAt" >= (${since.toISOString()}::timestamptz AT TIME ZONE 'UTC')
      AND COALESCE(oi."deliveredQty", oi."quantity" + oi."freeQuantity") > 0
    GROUP BY oi."productId"`;
  for (const r of rows) out.set(r.productId, { units: Number(r.units), lines: Number(r.lines), lastAt: r.lastAt });
  return out;
}
