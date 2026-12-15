/**
 * WHERE A PRODUCT'S UNITS ARE — the balances screen's per-warehouse figures (the warehouse plan, W2c).
 *
 * Pure: the batches the balances door already read, in; the figures, out. No database, no money, no arithmetic in a
 * screen — the screen prints what this returns.
 *
 * Units live only in batches (`receiving.ts`), and after a store's opening placement every batch row is in one of three
 * states (`batch-split.ts`, `warehouse-placement.ts`):
 *
 *   in a warehouse   `warehouseId` set                                  → that warehouse's figure
 *   on the road      `warehouseId` NULL, `inTransitTransferId` set       → «بالطريق»
 *   with no place    `warehouseId` NULL, no transfer                     → «بلا مكان» — the units that were out with the
 *                                                                         courier when the store was placed stay so
 *
 * The three add up to the store's «على الرف» exactly, because they are the same rows summed in three groups. That sum is
 * the store total the screen printed before the warehouses existed, and it is not recomputed from these figures: the
 * door keeps sending `remaining` as it always did.
 */

import { figureOf, type WarehouseHold } from './warehouse-figures';
import type { PageBuckets } from './stock-buckets-page';

export interface PlaceRow {
  quantityRemaining: number;
  warehouseId?: string | null;
  inTransitTransferId?: string | null;
}

export interface ProductPlaces {
  /** Units per warehouse, in the order of the warehouses given, then any other warehouse a row names. Zeros left out. */
  warehouses: { id: string; onHand: number }[];
  /** Units on the road between two warehouses of this store. */
  inTransit: number;
  /** Units in rows with no place and no transfer. */
  unplaced: number;
}

export function placesOf(rows: readonly PlaceRow[], warehouseOrder: readonly string[] = []): ProductPlaces {
  const per = new Map<string, number>();
  let inTransit = 0;
  let unplaced = 0;
  for (const r of rows) {
    if (r.warehouseId) per.set(r.warehouseId, (per.get(r.warehouseId) ?? 0) + r.quantityRemaining);
    else if (r.inTransitTransferId) inTransit += r.quantityRemaining;
    else unplaced += r.quantityRemaining;
  }
  const order = [...warehouseOrder, ...[...per.keys()].filter((id) => !warehouseOrder.includes(id))];
  const warehouses = order
    .filter((id) => (per.get(id) ?? 0) !== 0)
    .map((id) => ({ id, onHand: per.get(id)! }));
  return { warehouses, inTransit, unplaced };
}

export interface ShownPlaces {
  /**
   * 27/11: «على الرف · محجوز · متاح» of each warehouse (`warehouse-figures.ts`); `pending` = asked by an exit or a transfer.
   * 13/12: and, when asked (`held.withShipped`), the owner's words — `shipped` (the courier has them), `wrapped` (packed, waiting), `inWarehouse`, `booked`.
   */
  warehouses: { id: string; onHand: number; held?: number; free?: number; pending?: number; shipped?: number; wrapped?: number; inWarehouse?: number; booked?: number }[];
  /**
   * 13/12: the product's buckets as the product page prints them (`stock-buckets-page.pageBucketsOf`) — added by the balances door for a
   * placed store, absent when they could not be read.
   */
  buckets?: PageBuckets;
  /** 27/11: units reserved by orders that are in no warehouse yet (confirmed, not on a shipment). */
  unassigned?: number;
  /** 27/11: units with the courier of orders that name no warehouse — the old stock, until its press. */
  unsourcedWithCourier?: number;
  inTransit: number;
  /** Units of this store's orders that have left and still hold their reservation (`warehouse-placement.unitsWithCourier`). */
  withCourier: number;
  /**
   * Units in rows with no place — SENT ONLY WHEN IT IS NOT the courier figure. Right after the placement the two are the
   * same units (the placement leaves exactly the courier's units unplaced), and printing both would read as twice as many.
   * They part once deliveries draw from the oldest rows, which have places (the draw by warehouse is a later request): then
   * the book holds units with no place that are not with the courier, and the screen says so.
   */
  unplaced?: number;
}

/** What the balances card prints for a placed store: the places, and the courier's units beside them. */
export function shownPlaces(
  p: ProductPlaces,
  withCourier: number,
  held?: { order: readonly string[]; holds: ReadonlyMap<string, ReadonlyMap<string, WarehouseHold>>; productId: string; reserved: number; unsourced: number; withShipped?: boolean }
): ShownPlaces {
  const rest = { inTransit: p.inTransit, withCourier, ...(p.unplaced !== withCourier ? { unplaced: p.unplaced } : {}) };
  // No holds asked: the places alone.
  if (!held) return { warehouses: p.warehouses, ...rest };
  const onHandOf = new Map(p.warehouses.map((w) => [w.id, w.onHand]));
  const ids = [...new Set([...held.order, ...onHandOf.keys()])];
  const warehouses = ids
    .map((id) => ({ id, ...figureOf(onHandOf.get(id) ?? 0, held.holds.get(id)?.get(held.productId), held.withShipped === true) }))
    // A warehouse with nothing on its shelf is still shown when something of it is held.
    .filter((w) => w.onHand !== 0 || w.held !== 0);
  const sourced = warehouses.reduce((s, w) => s + w.held - w.pending, 0);
  return { warehouses, unassigned: held.reserved - sourced - held.unsourced, unsourcedWithCourier: held.unsourced, ...rest };
}
