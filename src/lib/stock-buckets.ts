import type { Prisma } from '@prisma/client';
import type { db } from './db';
import { SHIPPING_GONE } from './order-state';
import { onHandWhere, reservedForProducts, shippedForProducts, type ShippedUnits } from './reservation';
import { heldOfVariants, shippedOfVariants } from './product-variants';
import { addOnUnitsBack, lineUnitsBack } from './returning-units';

type Tx = Prisma.TransactionClient | typeof db;

/**
 * THE FOUR BUCKETS OF A PIECE — the owner's model of 13/12. متاح → محجوز → مشحون → مسلَّم.
 *
 * ── THE RULE, IN HIS WORDS ──
 *
 *   متاح     free to promise: nobody holds it.
 *   محجوز    a confirmed order holds it, and it is still in our building.
 *   مشحون    the courier has it — from the press «إغلاق الشحنة — سُلّمت للشركة», not from delivery and not from the printer.
 *   مسلَّم   delivered: it left the books (the SALE) — the only moment batches go down, as they always did.
 *
 *   A return goes back on top of «متاح» only once it is RECEIVED at the warehouse (the returns desk), never when the courier
 *   says «راجع». So between the two it is still «مشحون».
 *
 *   بالمستودع = متاح + محجوز          what is physically here (and so what a count should find, less the packed box).
 *   الكل      = متاح + محجوز + مشحون   everything the shop owns that has not been delivered.
 *
 * ── WHERE IT LIVES: NOWHERE ──
 *
 * «مشحون» is a number computed from the rows that already exist (`shippedAt`, the shipping state, the trolley's status,
 * `reservedQty`, `sourceWarehouseId`, `OrderItemVariant`) — not a column, not a table, not a ledger. A courier's-custody
 * column is forbidden by `the-inventory-invariants.test.ts`, and it would be a second stock to keep in step with the first.
 * Batches keep going down at delivery only, so the FIFO cost, `estimatedCostOfGoods` and the profit are exactly what they
 * were: this file moves no money and writes nothing.
 *
 * The three that add up — free, booked and shipped-while-held — are one base: «still held» (`holdingWhere`), cut in two by
 * `handedToCourierWhere`. So `booked` can never go negative and the three can never disagree with the shelf; `free` is the
 * very number `availableStock` has always answered (negative when oversold, as today).
 *
 * ── «راجع من طرد مستهلَك» ──
 *
 * One kind of «مشحون» holds nothing: a parcel the books ALREADY consumed that is on its way back — a partial delivery (the
 * refused units), or a delivery that was undone. Its units left the batches by the SALE, so they are not in `onHand`, and its
 * reservation was cleared by the delivery. They are still the courier's and still ours until the returns desk counts them
 * (`receiveReturn` then puts them back as a `RET-` batch). That is `owedBack`, counted by the same `lineUnitsBack` the desk
 * counts by, and it is the only term that makes `owned` more than the shelf's own number. A combination's share of it is not
 * computed (the delivery drew every combination down; which colour comes back is the counter's call), so a combination's
 * `owedBack` is 0 and the product's figure says so.
 */

/**
 * The ledger's word for «the delivery took this off the books». It is `SALE` in `stock-consumption.ts` (not exported there:
 * `alreadyMoved`, `parcelLeftTheShelf`) and read as the same literal by `delivery-undo.ts` and `old-stock-home.ts`; a test
 * keeps the three in step.
 */
export const SALE_LINE = 'SALE';

export interface StockBuckets {
  /** متاح — what a new order may still be promised: `onHand − held`. Negative when the shop oversold, exactly as `availableStock` says. */
  free: number;
  /** محجوز — held by an order that is confirmed and still in the building: `held − what the courier has of it`. */
  booked: number;
  /** مشحون — with the courier. */
  shipped: {
    /** `withCourier + returning + owedBack`. */
    total: number;
    /** On the road or at the door: handed over and not coming back. Still held. */
    withCourier: number;
    /** The courier says it is coming back and nobody here has counted it. Still held, until the returns desk. */
    returning: number;
    /** Coming back from a parcel the books already consumed (no hold, no `onHand`). Product level only. */
    owedBack: number;
  };
  /** بالمستودع — `free + booked` = `onHand − shipped-while-held`: here, in the building. */
  inWarehouse: number;
  /** الكل — `free + booked + shipped.total` = `onHand + owedBack`. */
  owned: number;
}

/**
 * THE BUCKETS OF ONE COUNT — pure. The inputs are the numbers the readers below return (or, for a warehouse, the numbers its
 * own figures return): `onHand` is the shelf's, `held` is what open orders hold of it, `shipped` is the part of `held` the
 * courier has. `shipped ⊆ held` by construction (one base, `handedHoldingWhere`), so none of the parts is negative for numbers
 * that come from them; the function does not hide a caller that passes numbers that do not.
 */
export function bucketsOf(p: {
  onHand: number;
  held: number;
  shipped?: Partial<ShippedUnits>;
  owedBack?: number;
}): StockBuckets {
  const withCourier = p.shipped?.withCourier ?? 0;
  const returning = p.shipped?.returning ?? 0;
  const owedBack = p.owedBack ?? 0;
  const shippedWhileHeld = withCourier + returning;
  const free = p.onHand - p.held;
  const booked = p.held - shippedWhileHeld;
  return {
    free,
    booked,
    shipped: { total: shippedWhileHeld + owedBack, withCourier, returning, owedBack },
    inWarehouse: free + booked,
    owned: free + booked + shippedWhileHeld + owedBack,
  };
}

/**
 * THE UNITS A CONSUMED PARCEL OWES BACK, per product — the parcels the books took off the shelf (a SALE) that are still on
 * their way back and nobody here has counted: a partial delivery's refused units, or a whole parcel whose delivery was undone.
 *
 * Which orders: the courier's states a parcel can still be coming back from (`SHIPPING_GONE` but not `DELIVERED`), with no
 * return receipt yet (the desk's count closes it) and no live hold left (what is still held is `shippedForProducts`'s).
 * «Consumed» is the ledger's word, as everywhere (`alreadyMoved`): a SALE line carrying the order's id for the product. An
 * order that left before the opening count has none, was never in the books, and is owed nothing. How many: `lineUnitsBack`
 * and `addOnUnitsBack` — the very rule the returns desk expects by and `restoreOrderStock` puts back by.
 *
 * Reads only: one statement for the orders (nested: lines and add-ons), one for the ledger — two, whatever the number of
 * products. A product nothing is owed of is not in the answer (read it as zero).
 */
export async function owedBackForProducts(
  tx: Tx,
  p: { companyId: string; storeId?: string | null; productIds: string[]; sourceWarehouseId?: string | null }
): Promise<Map<string, number>> {
  const owed = new Map<string, number>();
  const productIds = [...new Set(p.productIds)];
  if (productIds.length === 0) return owed;
  const asked = new Set(productIds);
  const mine = { productId: { in: productIds } };
  const comingBack = SHIPPING_GONE.filter((s) => s !== 'DELIVERED');
  const orders = await tx.order.findMany({
    where: {
      companyId: p.companyId,
      ...(p.storeId ? { storeId: p.storeId } : {}),
      ...(p.sourceWarehouseId === undefined ? {} : { sourceWarehouseId: p.sourceWarehouseId }),
      shippingStatus: { in: [...comingBack] },
      returnReceipt: { is: null },
      items: { none: { reservedQty: { gt: 0 } } },
      addOns: { none: { reservedQty: { gt: 0 } } },
      OR: [{ items: { some: mine } }, { addOns: { some: mine } }],
    },
    select: {
      id: true,
      items: { select: { productId: true, quantity: true, freeQuantity: true, deliveredQty: true } },
      addOns: { select: { productId: true, quantity: true } },
    },
  });
  if (orders.length === 0) return owed;
  const sales = await tx.inventoryMovement.findMany({
    where: { companyId: p.companyId, type: SALE_LINE, productId: { in: productIds }, referenceId: { in: orders.map((o) => o.id) } },
    select: { referenceId: true, productId: true },
  });
  const consumed = new Set(sales.map((m) => `${m.referenceId}|${m.productId}`));
  const add = (productId: string, units: number) => owed.set(productId, (owed.get(productId) ?? 0) + units);
  for (const o of orders) {
    for (const line of o.items) {
      if (asked.has(line.productId) && consumed.has(`${o.id}|${line.productId}`)) add(line.productId, lineUnitsBack(line));
    }
    for (const addOn of o.addOns) {
      if (asked.has(addOn.productId) && consumed.has(`${o.id}|${addOn.productId}`)) add(addOn.productId, addOnUnitsBack(o.items, addOn));
    }
  }
  for (const [productId, units] of owed) if (units <= 0) owed.delete(productId);
  return owed;
}

/**
 * THE BUCKETS OF MANY PRODUCTS — the store's whole shelf, or ONE warehouse's.
 *
 * Store level (`sourceWarehouseId` left out): `onHand` is the sum of the store's batches (`onHandWhere`), held and shipped
 * are every open order's. One warehouse: the caller hands over that warehouse's own `onHandOf` (its figures already know
 * which rows are on its shelf and which are on the road), and held and shipped are the orders that joined a shipment out of
 * it (`null`: the orders that name none yet). Every requested product is in the answer, zeros included.
 *
 * Statements: one for the shelf (store level), two for what is held, four for what is shipped, two for what is owed back —
 * a fixed number whatever the number of products, never one per product.
 */
export async function bucketsForProducts(
  tx: Tx,
  p: { companyId: string; storeId?: string | null; productIds: string[] } & (
    | { sourceWarehouseId?: undefined; onHandOf?: undefined }
    | { sourceWarehouseId: string | null; onHandOf: Map<string, number> }
  )
): Promise<Map<string, StockBuckets>> {
  const productIds = [...new Set(p.productIds)];
  const buckets = new Map<string, StockBuckets>();
  if (productIds.length === 0) return buckets;
  const scope = { companyId: p.companyId, storeId: p.storeId, productIds, sourceWarehouseId: p.sourceWarehouseId };
  const [onHandOf, held, shipped, owed] = await Promise.all([
    p.onHandOf ?? onHandForProducts(tx, { companyId: p.companyId, storeId: p.storeId, productIds }),
    reservedForProducts(tx, scope),
    shippedForProducts(tx, scope),
    owedBackForProducts(tx, scope),
  ]);
  for (const productId of productIds) {
    buckets.set(
      productId,
      bucketsOf({
        onHand: onHandOf.get(productId) ?? 0,
        held: held.get(productId) ?? 0,
        shipped: shipped.get(productId),
        owedBack: owed.get(productId),
      })
    );
  }
  return buckets;
}

/** The store's shelf for many products at once — `onHand`, grouped (the very `where` `onHand` and `stockPoolsFor` read). */
async function onHandForProducts(
  tx: Tx,
  p: { companyId: string; storeId?: string | null; productIds: string[] }
): Promise<Map<string, number>> {
  const rows = await tx.productionBatch.groupBy({
    by: ['productId'],
    where: onHandWhere(p.companyId, { in: p.productIds }, p.storeId),
    _sum: { quantityRemaining: true },
  });
  return new Map(rows.map((r) => [r.productId, r._sum?.quantityRemaining ?? 0]));
}

/**
 * THE BUCKETS OF EACH COMBINATION (size × colour) OF ONE PRODUCT — every combination on its own.
 *
 * The caller hands over each combination's `onHand` (`ProductVariant.onHand` for the store, `ProductVariantStock.onHand`
 * for one warehouse): this file never writes a count and never decides which of the two a screen means. Held and shipped
 * are read from the pieces of the lines (`OrderItemVariant`), by the same `holdingWhere` the product's own are — so a
 * combination's `free` is `freeOfVariants`, as today. A combination's `owedBack` is 0 (see the head of this file).
 */
export async function bucketsForVariants(
  tx: Tx,
  p: {
    companyId: string;
    productId: string;
    storeId?: string | null;
    sourceWarehouseId?: string | null;
    variants: { id: string; onHand: number }[];
  }
): Promise<Map<string, StockBuckets>> {
  const buckets = new Map<string, StockBuckets>();
  if (p.variants.length === 0) return buckets;
  const ask = {
    companyId: p.companyId,
    productId: p.productId,
    variantIds: p.variants.map((v) => v.id),
    storeId: p.storeId,
    sourceWarehouseId: p.sourceWarehouseId,
  };
  const [held, shipped] = await Promise.all([heldOfVariants(tx, ask), shippedOfVariants(tx, ask)]);
  for (const v of p.variants) {
    buckets.set(v.id, bucketsOf({ onHand: v.onHand, held: held.get(v.id) ?? 0, shipped: shipped.get(v.id) }));
  }
  return buckets;
}
