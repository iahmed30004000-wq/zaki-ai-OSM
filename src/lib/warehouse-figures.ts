import type { Prisma } from '@prisma/client';
import type { db as prismaDb } from './db';
import { handedHoldingWhere, holdingWhere } from './reservation';
import { PENDING_EXIT } from './stock-exit-reasons';
import { offShelfHoldingWhere } from './warehouse-count';

type Tx = Prisma.TransactionClient | typeof prismaDb;

/**
 * WHAT EACH WAREHOUSE HOLDS — «على الرف · محجوز · متاح», per warehouse (the owner, 27/11: «لازم متاح محجوز و ع الرف لكل
 * مخزن» and «النقل من المتاح»).
 *
 *   على الرف   the units in the warehouse's batch rows (`stock-places.placesOf`)
 *   محجوز      units still held by orders SOURCED from it — an order is the warehouse's once it joins a shipment from it
 *              (`Order.sourceWarehouseId`) — plus the units a pending exit, or a transfer waiting for the owner, has asked
 *              of it
 *   متاح       على الرف − محجوز
 *
 * The same terms as `stock-transfers.freeStockOf` (the figure the transfer and exit doors judge by), asked of every
 * warehouse and product at once. `warehouse-figures.test.ts` holds the two to one answer.
 *
 * 13/12 (the stock buckets, PR-4) — WHEN ASKED (`withShipped`), the same warehouse also says what of its books the COURIER has
 * and what is packed and waiting, in the owner's words:
 *
 *   مشحون        units of orders that left THIS warehouse and the press «سُلّمت للشركة» handed over (`handedHoldingWhere`)
 *   مغلّف        held, off the shelf (a printed waybill), not handed over — still in the building (`offShelfHoldingWhere` − مشحون)
 *   بالمستودع    على الرف − مشحون = متاح + محجوز
 *   محجوز        held − مشحون (orders, exits and transfers that still wait for the units in the building)
 *
 * Asked or not, `متاح` is the figure it always was; the books' number («على الرف») is unchanged. A caller that does not ask
 * (the transfer and exit doors, the count) reads the very statements it always read.
 *
 * Pure reads. Nothing here writes, and no money.
 */

export interface WarehouseHold {
  /** Units open orders sourced from the warehouse still hold. */
  reserved: number;
  /** Units asked of it and not yet taken: pending exits, transfers waiting for approval. */
  pending: number;
  /** 13/12 — of `reserved`: what the courier has (only when asked: `withShipped`). */
  shipped?: number;
  /** 13/12 — of `reserved`: packed under a printed waybill and not handed over — in the building, off the shelf (only when asked). */
  wrapped?: number;
}

export interface WarehouseFigure {
  onHand: number;
  held: number;
  free: number;
  pending: number;
  /** 13/12 — present only when the figure was asked with the courier's units (`withShipped`). */
  shipped?: number;
  wrapped?: number;
  inWarehouse?: number;
  booked?: number;
}

/**
 * `withShipped` — the caller asked for the owner's buckets, so a warehouse nothing is held in answers its zeros too (the screen draws one
 * shape for every warehouse of a product). Left out: the figure as it always was, byte for byte.
 */
export const figureOf = (onHand: number, hold: WarehouseHold | undefined, withShipped = hold?.shipped !== undefined): WarehouseFigure => {
  const reserved = hold?.reserved ?? 0;
  const pending = hold?.pending ?? 0;
  const base = { onHand, held: reserved + pending, free: onHand - reserved - pending, pending };
  if (!withShipped) return base;
  const shipped = hold?.shipped ?? 0;
  return { ...base, shipped, wrapped: hold?.wrapped ?? 0, inWarehouse: onHand - shipped, booked: reserved + pending - shipped };
};

/**
 * warehouseId → productId → what it holds. Four grouped reads per warehouse, whatever the number of products — eight with `withShipped`
 * (the units the courier has, and the units off the shelf, for the lines and for the add-ons).
 */
export async function warehouseHolds(
  tx: Tx,
  p: { companyId: string; storeId: string; warehouseIds: readonly string[]; productIds: readonly string[]; withShipped?: boolean }
): Promise<Map<string, Map<string, WarehouseHold>>> {
  const out = new Map<string, Map<string, WarehouseHold>>();
  const productIds = [...new Set(p.productIds)];
  const warehouseIds = [...new Set(p.warehouseIds)];
  if (productIds.length === 0) return out;
  const held = holdingWhere({ companyId: p.companyId, productId: { in: productIds }, storeId: p.storeId });
  for (const warehouseId of warehouseIds) {
    const per = new Map<string, WarehouseHold>();
    const at = (productId: string) => {
      let h = per.get(productId);
      if (!h) per.set(productId, (h = { reserved: 0, pending: 0 }));
      return h;
    };
    const where = { ...held, order: { ...held.order, sourceWarehouseId: warehouseId } };
    // 13/12: what the courier has, and what is off the shelf — the same two questions every other door asks (`handedHoldingWhere`, `offShelfHoldingWhere`).
    const handed = p.withShipped ? handedHoldingWhere({ companyId: p.companyId, productId: { in: productIds }, storeId: p.storeId, sourceWarehouseId: warehouseId }) : null;
    const off = p.withShipped ? offShelfHoldingWhere({ companyId: p.companyId, storeId: p.storeId, productIds, sourceWarehouseId: warehouseId }) : null;
    const [lines, addOns, exits, awaiting, handedLines, handedAddOns, offLines, offAddOns] = await Promise.all([
      tx.orderItem.groupBy({ by: ['productId'], where, _sum: { reservedQty: true } }),
      tx.orderAddOn.groupBy({ by: ['productId'], where, _sum: { reservedQty: true } }),
      tx.stockExitLine.groupBy({
        by: ['productId'],
        where: { productId: { in: productIds }, exit: { companyId: p.companyId, storeId: p.storeId, warehouseId, status: PENDING_EXIT } },
        _sum: { quantity: true },
      }),
      tx.stockTransferLine.groupBy({
        by: ['productId'],
        where: {
          productId: { in: productIds },
          transfer: { companyId: p.companyId, storeId: p.storeId, fromWarehouseId: warehouseId, status: 'AWAITING_APPROVAL' },
        },
        _sum: { quantitySent: true },
      }),
      handed ? tx.orderItem.groupBy({ by: ['productId'], where: handed, _sum: { reservedQty: true } }) : Promise.resolve([]),
      handed ? tx.orderAddOn.groupBy({ by: ['productId'], where: handed, _sum: { reservedQty: true } }) : Promise.resolve([]),
      off ? tx.orderItem.groupBy({ by: ['productId'], where: off, _sum: { reservedQty: true } }) : Promise.resolve([]),
      off ? tx.orderAddOn.groupBy({ by: ['productId'], where: off, _sum: { reservedQty: true } }) : Promise.resolve([]),
    ]);
    for (const r of [...lines, ...addOns]) at(r.productId).reserved += r._sum?.reservedQty ?? 0;
    for (const r of exits) at(r.productId).pending += r._sum?.quantity ?? 0;
    for (const r of awaiting) at(r.productId).pending += r._sum?.quantitySent ?? 0;
    if (p.withShipped) {
      const shipped = new Map<string, number>();
      for (const r of [...handedLines, ...handedAddOns]) shipped.set(r.productId, (shipped.get(r.productId) ?? 0) + (r._sum?.reservedQty ?? 0));
      const offShelf = new Map<string, number>();
      for (const r of [...offLines, ...offAddOns]) offShelf.set(r.productId, (offShelf.get(r.productId) ?? 0) + (r._sum?.reservedQty ?? 0));
      for (const id of new Set([...shipped.keys(), ...offShelf.keys()])) {
        const hold = at(id);
        hold.shipped = shipped.get(id) ?? 0;
        // The handed units are inside the off-the-shelf ones (`offTheShelfOrHandedWhere` is the union), so what is left is the packed, waiting ones.
        hold.wrapped = Math.max(0, (offShelf.get(id) ?? 0) - hold.shipped);
      }
    }
    out.set(warehouseId, per);
  }
  return out;
}

/** Units held by orders that have left and name no warehouse, per product — the «old stock» a placement leaves behind. */
export async function unsourcedHolds(
  tx: Tx,
  p: { companyId: string; storeId: string; productIds: readonly string[]; left: Record<string, unknown> }
): Promise<Map<string, number>> {
  const out = new Map<string, number>();
  const productIds = [...new Set(p.productIds)];
  if (productIds.length === 0) return out;
  const held = holdingWhere({ companyId: p.companyId, productId: { in: productIds }, storeId: p.storeId });
  const where = { ...held, order: { ...held.order, ...p.left, sourceWarehouseId: null } };
  const [lines, addOns] = await Promise.all([
    tx.orderItem.groupBy({ by: ['productId'], where, _sum: { reservedQty: true } }),
    tx.orderAddOn.groupBy({ by: ['productId'], where, _sum: { reservedQty: true } }),
  ]);
  for (const r of [...lines, ...addOns]) out.set(r.productId, (out.get(r.productId) ?? 0) + (r._sum?.reservedQty ?? 0));
  return out;
}
