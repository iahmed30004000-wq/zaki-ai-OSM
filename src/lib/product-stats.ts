/**
 * THE FIGURES ABOVE THE PRODUCTS LIST, AND THE «المبيعات» COLUMN BESIDE EVERY ROW — ONE SUMMARY, FROM THE SERVER.
 *
 * The owner, 21/10: «بطاقات ذكية في المنتجات زي احصائيات» and «المبيعات في جدول المنتجات فش ارقام؟». Both come from one
 * finding. The column read `analytics.totalSold`, which is the sum of `ProductionBatch.quantitySold` — a counter that is
 * only moved when a delivery draws its units from a production batch. A delivery recorded before batches existed, or one
 * the courier statement closed, never touched it: measured on the local database, 14 products carry 17,664 delivered units
 * and the column showed 0 for 13 of them. A counter that is right only for the deliveries that happened to be recorded one
 * way is not «sales».
 *
 * WHAT «SOLD» IS HERE. The units a customer actually took: for every line of an order that reached the door as delivered
 * (`DELIVERED` or `PARTIALLY_DELIVERED`), `deliveredQty` where the door settled the parcel — the part of a part-delivery that
 * was kept — and otherwise `quantity + freeQuantity`, because the gift is a real unit of the same product that left the shelf
 * (the rule `stock-consumption.ts` draws by). Since the first order: a sales column is a running total, and a window would make
 * it say a different thing every month.
 *
 * Nothing here is arithmetic about MONEY except the value of the stock, which is the sum of what `product-cost.ts` already
 * says each product's stock is worth — one owner for that figure, summed and not recomputed.
 *
 * WHERE THE PIECES ARE (the owner, 13/12: «بالمستودع 284 … والجرد 208»). `unitsOnHand` is what it always was — the batches' units,
 * which stay on the books until a delivery takes them off, so it includes what the courier holds. Beside it, from the buckets
 * (`stock-buckets-page.ts`): per product «بالمستودع» (in the building) and «مشحون» (with the courier, coming back included),
 * and their sums. They are ABSENT — never zero, never the old number in their place — when the buckets could not be read, and
 * the screen says so. The value of the stock does not move: the goods with the courier are still ours and still cost what they cost.
 */

import type { PageBuckets } from './stock-buckets-page';

export interface StatsProduct {
  id: string;
  status: string;
  categoryId: string | null;
}

export interface ProductStats {
  /** Delivered units per product, since the first order. A product nobody has received is absent — the screen reads it as 0 once this answer is in. */
  unitsSold: Record<string, number>;
  /**
   * Where each product's pieces are: `inWarehouse` (بالمستودع — here, in the building) and `shipped` (مشحون — with the courier, «راجع»
   * included). EVERY product of the catalogue the reader answered for, zeros included — or the whole key ABSENT when the buckets could
   * not be read (and a product the reader did not answer for has no entry): a screen must be able to tell «none with the courier» from
   * «not known».
   */
  stock?: Record<string, { inWarehouse: number; shipped: number }>;
  totals: {
    /** Every product in the caller's catalogue scope. */
    products: number;
    /** …of which the status is «نشط». */
    active: number;
    /** …of which have no category. */
    unfiled: number;
    /** …of which hold no units here: none in the building (`stock`) — or, with no buckets, none on hand. */
    outOfStock: number;
    /** Units on hand, summed over the products — the batches' units, the courier's included (what it always was). */
    unitsOnHand: number;
    /** بالمستودع, summed over the products (the positive ones, like `unitsOnHand`). ABSENT with `stock`. */
    unitsInWarehouse?: number;
    /** مشحون, summed over the products. ABSENT with `stock`. */
    unitsShipped?: number;
    /** Units delivered, summed over the products. */
    unitsSold: number;
    /** What the stock on hand is worth. ABSENT — not zero — for a caller who may not see what goods cost. */
    stockValue?: number;
  };
  /** The product with the most delivered units, if any was delivered at all. */
  top: { id: string; units: number } | null;
}

/**
 * What the door SENDS: the whole answer to a caller who may read the smart cards (`insights.view`), only the units per product
 * — the columns in the list (sold, and where the pieces are) — to everybody else. `totals` and `top` are ABSENT then, never zero.
 */
export type ProductStatsAnswer = Pick<ProductStats, 'unitsSold' | 'stock'> & Partial<Pick<ProductStats, 'totals' | 'top'>>;

export function summariseProducts(input: {
  products: readonly StatsProduct[];
  /** Units on hand per product (a product with none may be absent). */
  onHand: ReadonlyMap<string, number>;
  /** Value of the stock per product, or `null` when the caller may not see cost. */
  stockValue: ReadonlyMap<string, number> | null;
  /** Delivered units per product. */
  unitsSold: ReadonlyMap<string, number>;
  /** Where each product's pieces are, or `null`/absent when they could not be read (then the answer carries no `stock`). */
  buckets?: ReadonlyMap<string, PageBuckets> | null;
}): ProductStats {
  const sold: Record<string, number> = {};
  let unitsSold = 0;
  let unitsOnHand = 0;
  let unitsInWarehouse = 0;
  let unitsShipped = 0;
  const stock: Record<string, { inWarehouse: number; shipped: number }> = {};
  let value = 0;
  let active = 0;
  let unfiled = 0;
  let outOfStock = 0;
  let top: ProductStats['top'] = null;

  for (const p of input.products) {
    if (p.status === 'ACTIVE') active += 1;
    if (p.categoryId === null) unfiled += 1;

    const held = input.onHand.get(p.id) ?? 0;
    if (held > 0) unitsOnHand += held;
    if (input.buckets) {
      // The reader answers for every product it is asked about, zeros included. One it did not answer for has no row here — the
      // screen says «—» for it — and no card counts it out of stock or adds it up: a zero would claim what nobody read.
      const b = input.buckets.get(p.id);
      if (b) {
        stock[p.id] = { inWarehouse: b.inWarehouse, shipped: b.shipped.total };
        if (b.inWarehouse > 0) unitsInWarehouse += b.inWarehouse;
        unitsShipped += b.shipped.total;
        if (b.inWarehouse <= 0) outOfStock += 1;
      }
    } else if (held <= 0) {
      outOfStock += 1;
    }

    value += input.stockValue?.get(p.id) ?? 0;

    const units = input.unitsSold.get(p.id) ?? 0;
    if (units > 0) {
      sold[p.id] = units;
      unitsSold += units;
      // A tie goes to the smaller id, so two reads of the same data name the same product.
      if (top === null || units > top.units || (units === top.units && p.id < top.id)) top = { id: p.id, units };
    }
  }

  return {
    unitsSold: sold,
    ...(input.buckets ? { stock } : {}),
    totals: {
      products: input.products.length,
      active,
      unfiled,
      outOfStock,
      unitsOnHand,
      ...(input.buckets ? { unitsInWarehouse, unitsShipped } : {}),
      unitsSold,
      ...(input.stockValue ? { stockValue: Number(value.toFixed(3)) } : {}),
    },
    top,
  };
}
