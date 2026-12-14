import type { Prisma } from '@prisma/client';
import type { db as prismaDb } from './db';
import { holdingWhere } from './reservation';
import { offTheShelfWhere } from './order-state';
import { handedToCourierWhere } from './order-seal';

type Tx = Prisma.TransactionClient | typeof prismaDb;

/**
 * THE ORDER'S SIDE OF «NOT ON THE SHELF» — one `where` fragment (`{ OR }`), spread or wrapped by whoever asks.
 *
 * Two facts take a parcel off the keeper's shelf, and the shelf has to hear both (the owner's model of 13/12):
 *   · the shelf's own line (`offTheShelfWhere`, the 29/11 ruling): shipped, or the waybill PRINTED — the box is packed under
 *     the order's name and nobody counts it;
 *   · the courier's (`handedToCourierWhere`): the press «إغلاق الشحنة — سُلّمت للشركة» took the batch. The press stamps
 *     `shippedAt` on the parcels that were «جاهز للاستلام» on it, but a parcel that joined the batch AFTER the press (the
 *     transfer door) or is in another state has no stamp and maybe no waybill — it is on the batch the courier has, so it is
 *     not in the building. Asked by the shelf's old line alone it stayed «on the shelf» and the count expected too much.
 *
 * The union, not either alone: a parcel with a waybill on an open trolley is off the shelf but not with the courier (the
 * buckets' «مغلّف بانتظار التسليم»), and a parcel on a handed batch without paper is with the courier but was never labelled.
 * Terms both lines share are written once. A function and not a constant, for the reason `leftWarehouseWhere` gives.
 */
export function offTheShelfOrHandedWhere(): {
  OR: (ReturnType<typeof offTheShelfWhere>['OR'][number] | ReturnType<typeof handedToCourierWhere>['OR'][number])[];
} {
  const seen = new Set<string>();
  const OR = [...offTheShelfWhere().OR, ...handedToCourierWhere().OR].filter((term) => {
    const key = JSON.stringify(term);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  return { OR };
}

/**
 * The units that are NOT ON THE SHELF: «still held» (the reservation's rule) AND «off the shelf» (the shelf's line of the
 * order states, `order-state.offTheShelfWhere`: shipped, or the waybill printed — or, since the owner's model of 13/12, the
 * courier's: the order is on a batch the press «سُلّمت للشركة» handed over, `offTheShelfOrHandedWhere`). One `where` for the
 * quick count, for every figure of the count sheet — a product's, a combination's, and the parcels that name no warehouse — and
 * for the opening placement and the balances' «مع الشحن» (`warehouse-placement.unitsWithCourier`).
 */
export function offShelfHoldingWhere(p: { companyId: string; storeId: string | null; productIds: string[]; sourceWarehouseId?: string | null }) {
  const held = holdingWhere({ companyId: p.companyId, productId: { in: [...new Set(p.productIds)] }, storeId: p.storeId });
  // `sourceWarehouseId` (13/12): only the orders that LEFT that warehouse (`null`: those that name none yet). Left out: every warehouse, as it always was.
  return { ...held, order: { ...held.order, ...offTheShelfOrHandedWhere(), ...(p.sourceWarehouseId === undefined ? {} : { sourceWarehouseId: p.sourceWarehouseId }) } };
}

/**
 * THE QUICK COUNT OF ONE WAREHOUSE (the warehouse plan, W2b — the owner's decision 4, his «نفّذ» of 20/11).
 *
 * In a store placed in warehouses, «جرد» is no longer the AVAILABLE of the whole store (his ruling of 8/11, which still
 * holds, word for word, for every store that is not placed). It is what is PHYSICALLY on one warehouse's shelf:
 *
 *   expected = Σ remaining of the product's rows IN that warehouse (rows on the road have no warehouse, so none is here)
 *            − units of this store's orders that LEFT that warehouse with the courier and still hold their reservation
 *
 *   · «left with the courier» is `offShelfHoldingWhere` below: the reservation's «still held» AND, since the owner's
 *     29/11 ruling («الطلب بيطلع من الرف لحظة طباعة البوليصة»), a waybill printed, shipped, or past it. «جاهز للاستلام»
 *     alone is NOT it: an order gets that status when it joins a shipment, before any paper exists;
 *   · «that warehouse» is the order's `sourceWarehouseId`, stamped when it joined a shipment (W4a);
 *   · a confirmed order whose waybill is not printed is still on the shelf, so it IS counted — its units are in the rows
 *     and nothing takes them off.
 *
 * Pure reads. Nothing here writes; the door decides what a difference does.
 */

export interface WarehouseCountFacts {
  /** Σ remaining of the product's rows in the warehouse. */
  book: number;
  /** Units of orders that left this warehouse with the courier and are not delivered or received back. */
  withCourier: number;
  /** What a person standing in the warehouse should find: `book − withCourier`. */
  expected: number;
}

export async function expectedInWarehouse(
  tx: Tx,
  p: { companyId: string; storeId: string; productId: string; warehouseId: string }
): Promise<WarehouseCountFacts> {
  const rows = await tx.productionBatch.aggregate({
    where: { companyId: p.companyId, storeId: p.storeId, productId: p.productId, warehouseId: p.warehouseId, inTransitTransferId: null },
    _sum: { quantityRemaining: true },
  });
  const left = offShelfHoldingWhere({ companyId: p.companyId, storeId: p.storeId, productIds: [p.productId] });
  const where = { ...left, order: { ...left.order, sourceWarehouseId: p.warehouseId } };
  const [lines, addOns] = await Promise.all([
    tx.orderItem.aggregate({ where, _sum: { reservedQty: true } }),
    tx.orderAddOn.aggregate({ where, _sum: { reservedQty: true } }),
  ]);
  const book = rows._sum?.quantityRemaining ?? 0;
  const withCourier = (lines._sum?.reservedQty ?? 0) + (addOns._sum?.reservedQty ?? 0);
  return { book, withCourier, expected: book - withCourier };
}

/**
 * WHAT A QUICK COUNT OF A PLACED STORE DOES WITH WHAT IT FOUND — pure.
 *
 * His rule (20/11): «a difference is approved by a person OTHER than the counter». The quick count has one hand — the
 * person pressing — so it never writes a difference: a match is recorded and nothing moves; a difference is recorded
 * (the audit row names the warehouse, the counter, the counted and the expected) and the stock is left as it is, for a
 * second person — the shortfall through «إخراج بضاعة» (W6a, approved by another person), the surplus through the count
 * sheet with two hands (W5a). The store total is never written by this count.
 */
export function quickCountVerdict(counted: number, facts: WarehouseCountFacts): { difference: number; matches: boolean } {
  const difference = counted - facts.expected;
  return { difference, matches: difference === 0 };
}

/** The sentence a difference answers with (409) — nothing was written. */
export function differenceWaitsAr(name: string, counted: number, difference: number): string {
  const signed = difference > 0 ? `زيادة ${difference}` : `نقص ${Math.abs(difference)}`;
  return (
    `بمخزن «${name}» انعدّ ${counted} وطلع ${signed} عن الدفتر. العدّ انحفظ باسمك، وما انكتب على المخزون شي: ` +
    'الفرق بدّو اعتماد شخص تاني — النقص بطلب من «إخراج بضاعة»، والزيادة بتستنى ورقة الجرد.'
  );
}

export const COUNT_MATCHES_AR = (name: string) => `الجرد مطابق بمخزن «${name}» — ما انكتب شي.`;
