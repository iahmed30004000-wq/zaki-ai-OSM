import type { db } from './db';
import { bucketsForProducts, bucketsForVariants, type StockBuckets } from './stock-buckets';
import { JIT_MODE, PAGE_READ, PLAN_CACHE_MODE, SNAPSHOT_START, STATEMENT_TIMEOUT } from './stock-buckets-page';

/**
 * WHAT THE RETURNS DESK SHOWS BESIDE A PARCEL (the owner, 16/12): for each product coming back — and for each colour of a product
 * with colours — the stock of the place the receipt will write to, in his four words:
 *
 *   الكل            on hand in that place — `inWarehouse` (متاح + محجوز: here, in the building)
 *   محجوز           held for orders not yet out — `booked`
 *   متاح هلق        `free` = الكل − محجوز
 *   بعد الاستلام    متاح هلق + the pieces marked «سليم» (the screen adds them: they are the clerk's, not the database's)
 *
 * NO ARITHMETIC OF ITS OWN: the figures are the stock buckets (`stock-buckets.ts`, the owner's model of 13/12) — the very readers the
 * product page and the pieces-move door (`piece-correction/product-move.ts › readMoveState`) ask, with the same inputs:
 *   · a store not placed in warehouses: the store's shelf (its batches; each colour's `ProductVariant.onHand`);
 *   · a placed store: ONE warehouse — its own batches and colour rows (never on the road: `inTransitTransferId` null), and the orders
 *     that joined a shipment out of it (`sourceWarehouseId`).
 *
 * ONE `REPEATABLE READ READ ONLY` transaction with the page's settings (`stock-buckets-page`: the figures add up only when read from one
 * instant), a fixed number of statements for the products and a few per product with colours — never one per piece. It never throws
 * and never writes: a read that fails is `null`, and the dialog shows no figures rather than wrong ones. Quantities only: no money,
 * no customer.
 */

export interface DeskFigures {
  /** الكل — on hand in the place (متاح + محجوز). */
  all: number;
  /** محجوز — held for orders that have not left. */
  reserved: number;
  /** متاح هلق — `all − reserved`. Negative when the place promised more than it has, as every screen says it. */
  free: number;
}

export const deskFiguresOf = (b: StockBuckets): DeskFigures => ({ all: b.inWarehouse, reserved: b.booked, free: b.free });

export interface DeskStock {
  /** The warehouse the figures are of; null — the store's one shelf (a store not placed in warehouses). */
  warehouseId: string | null;
  /** Per product of the parcel. */
  products: Record<string, DeskFigures>;
  /** Per ACTIVE colour (combination) of the products whose pieces the desk asks about. */
  variants: Record<string, DeskFigures>;
}

export async function readDeskStock(
  client: Pick<typeof db, '$transaction'>,
  p: { companyId: string; storeId: string; warehouseId: string | null; productIds: readonly string[]; colourProductIds: readonly string[] }
): Promise<DeskStock | null> {
  const productIds = [...new Set(p.productIds)];
  const colourProductIds = [...new Set(p.colourProductIds)].filter((id) => productIds.includes(id));
  const startedAt = Date.now();
  try {
    return await client.$transaction(async (tx) => {
      await tx.$executeRawUnsafe(SNAPSHOT_START);
      await tx.$queryRaw`SELECT set_config('statement_timeout', ${STATEMENT_TIMEOUT}, true), set_config('plan_cache_mode', ${PLAN_CACHE_MODE}, true), set_config('jit', ${JIT_MODE}, true)`;
      const answer: DeskStock = { warehouseId: p.warehouseId, products: {}, variants: {} };
      if (productIds.length === 0) return answer;
      const here = p.warehouseId;

      // The products: the store's shelf, or the warehouse's own batches handed in as its `onHand` (`bucketsForProducts`).
      let products: Map<string, StockBuckets>;
      if (here) {
        const rows = await tx.productionBatch.groupBy({
          by: ['productId'],
          where: { companyId: p.companyId, storeId: p.storeId, productId: { in: productIds }, warehouseId: here, inTransitTransferId: null },
          _sum: { quantityRemaining: true },
        });
        const onHandOf = new Map(rows.map((r) => [r.productId, r._sum?.quantityRemaining ?? 0]));
        products = await bucketsForProducts(tx, { companyId: p.companyId, storeId: p.storeId, productIds, sourceWarehouseId: here, onHandOf });
      } else {
        products = await bucketsForProducts(tx, { companyId: p.companyId, storeId: p.storeId, productIds });
      }
      for (const [id, b] of products) answer.products[id] = deskFiguresOf(b);

      // The colours: each combination's own count — the store's, or the warehouse's row — and its own buckets (`bucketsForVariants`).
      if (colourProductIds.length > 0) {
        const variants = await tx.productVariant.findMany({
          where: { companyId: p.companyId, productId: { in: colourProductIds }, status: 'ACTIVE' },
          select: { id: true, productId: true, onHand: true },
        });
        const placeOnHand = new Map<string, number>();
        if (here && variants.length > 0) {
          const rows = await tx.productVariantStock.findMany({
            where: { variantId: { in: variants.map((v) => v.id) }, warehouseId: here, inTransitTransferId: null },
            select: { variantId: true, onHand: true },
          });
          for (const r of rows) placeOnHand.set(r.variantId, (placeOnHand.get(r.variantId) ?? 0) + r.onHand);
        }
        for (const productId of colourProductIds) {
          const mine = variants.filter((v) => v.productId === productId);
          if (mine.length === 0) continue;
          const buckets = await bucketsForVariants(tx, {
            companyId: p.companyId,
            productId,
            storeId: p.storeId,
            ...(here ? { sourceWarehouseId: here } : {}),
            variants: mine.map((v) => ({ id: v.id, onHand: here ? placeOnHand.get(v.id) ?? 0 : v.onHand })),
          });
          for (const [id, b] of buckets) answer.variants[id] = deskFiguresOf(b);
        }
      }
      return answer;
    }, PAGE_READ);
  } catch (e) {
    // What KIND of failure and how long it took — never the message (it can carry a statement and its parameters).
    const code = (e as { code?: unknown } | null)?.code;
    console.warn(
      'The returns desk’s stock could not be read, the dialog goes on without it:',
      e instanceof Error ? e.name : 'unknown',
      typeof code === 'string' && /^[A-Za-z0-9]{3,8}$/.test(code) ? code : '-',
      `${Date.now() - startedAt}ms`
    );
    return null;
  }
}
