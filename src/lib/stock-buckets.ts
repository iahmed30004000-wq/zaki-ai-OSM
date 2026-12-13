import type { Prisma } from '@prisma/client';
import type { db } from './db';
import { DELIVERED_SHIPPING, SHIPPING_GONE } from './order-state';
import { onHandWhere, reservedForProducts, shippedForProducts, type ShippedUnits } from './reservation';
import { heldOfVariants, shippedOfVariants } from './product-variants';
import { deliveredUnitsByProduct } from './product-sold';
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
 * ── EVERY COMBINATION HAS ITS OWN FOUR ──
 *
 * A product with options (size × colour) has the four buckets for EACH combination, per warehouse; the product's figures are
 * the sum of its combinations plus «غير موزّع» — what is only known at the product (a line with no pieces, an add-on, a
 * count of batches that the combinations' own counts do not add up to). `bucketsForVariants` answers per combination,
 * `bucketsForProducts` per product, and `unattributedBuckets` is the difference, so a screen can print the gap instead of
 * hiding it. Where a combination's share of a figure is not recorded (which colour of a consumed parcel comes back, which
 * pieces of a partly delivered parcel were kept) it follows the convention the returns desk already puts the pieces back by
 * (`restoreVariants`: the first pieces of the line, in the order the rows were written) — one rule for the shelf and the books.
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
 * `handedToCourierWhere`. So, for the numbers one snapshot gives, `booked` is not negative by construction and `free` is the
 * very number `availableStock` has always answered (negative when oversold, as today). Nothing here clips a number to hide
 * a disagreement: the readers are separate statements, and a caller that wants ONE snapshot (the product page, PR-3) hands in
 * a single read-only REPEATABLE READ transaction — see `bucketsForProducts`.
 *
 * ── «راجع من طرد مستهلَك» ──
 *
 * One kind of «مشحون» holds nothing: a parcel the books ALREADY consumed that is on its way back — a partial delivery (the
 * refused units), or a delivery that was undone. Its units left the batches by the SALE, so they are not in `onHand`, and its
 * reservation was cleared by the delivery. They are still the courier's and still ours until the returns desk counts them
 * (`receiveReturn` then puts them back as a `RET-` batch). That is `owedBack`, counted by the same `lineUnitsBack` the desk
 * counts by, and it is the only term that makes `owned` more than the shelf's own number. A combination's share of it is the
 * first `back` pieces of the line (above); the add-ons' units have no pieces, so they stay «غير موزّع».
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
    /** Coming back from a parcel the books already consumed (no hold, no `onHand`). */
    owedBack: number;
  };
  /** بالمستودع — `free + booked` = `onHand − shipped-while-held`: here, in the building. */
  inWarehouse: number;
  /** الكل — `free + booked + shipped.total` = `onHand + owedBack`. */
  owned: number;
  /**
   * مسلَّم — the units a delivery took off the books (a SALE). NOT part of `owned`: they are gone. Present only when the
   * reader was asked for it (`withDelivered`), so a screen that does not print it pays for no statement.
   */
  delivered?: number;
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
  delivered?: number;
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
    ...(p.delivered === undefined ? {} : { delivered: p.delivered }),
  };
}

/**
 * THE GAP BETWEEN A PRODUCT AND ITS COMBINATIONS — «غير موزّع». Pure.
 *
 * Every figure is `product − Σ combinations`. Zero when the combinations say all there is to say; otherwise the part only the
 * product knows (a line with no pieces, an add-on, batches that the combinations' own counts do not add up to). It can be
 * negative — the colour counts add up to MORE than the batches — and that is exactly what the owner must see, so it is never
 * clipped. `delivered` is in the answer only when the product and every combination carry it.
 */
export function unattributedBuckets(product: StockBuckets, combinations: Iterable<StockBuckets>): StockBuckets {
  const list = [...combinations];
  const sum = (pick: (b: StockBuckets) => number) => list.reduce((a, b) => a + pick(b), 0);
  const withDelivered = product.delivered !== undefined && list.every((b) => b.delivered !== undefined);
  return {
    free: product.free - sum((b) => b.free),
    booked: product.booked - sum((b) => b.booked),
    shipped: {
      total: product.shipped.total - sum((b) => b.shipped.total),
      withCourier: product.shipped.withCourier - sum((b) => b.shipped.withCourier),
      returning: product.shipped.returning - sum((b) => b.shipped.returning),
      owedBack: product.shipped.owedBack - sum((b) => b.shipped.owedBack),
    },
    inWarehouse: product.inWarehouse - sum((b) => b.inWarehouse),
    owned: product.owned - sum((b) => b.owned),
    ...(withDelivered ? { delivered: (product.delivered ?? 0) - sum((b) => b.delivered ?? 0) } : {}),
  };
}

/**
 * THE SCOPE EVERY READER HERE ASKS IN. `storeId` is required on purpose — `null` says «the company's whole shelf» out loud, so a
 * caller can never widen a question to every store by forgetting a field. `sourceWarehouseId`: left out, every warehouse; a
 * string, the orders that joined a shipment out of it; `null`, the orders that name none yet.
 */
interface Scope {
  companyId: string;
  storeId: string | null;
  sourceWarehouseId?: string | null;
}

/** Below this many products the orders read are narrowed to those that mention one (a product page); above it every order would, so the narrowing costs more than it saves. */
const NARROW_UP_TO = 10;

/** How many ids go into one `IN (…)` — far below Postgres's bind-parameter ceiling, however long a legacy store's list of returns is. */
const IN_CHUNK = 2000;

function chunked<T>(items: readonly T[], size = IN_CHUNK): T[][] {
  const parts: T[][] = [];
  for (let i = 0; i < items.length; i += size) parts.push(items.slice(i, i + size));
  return parts;
}

/**
 * THE PIECES OF A LINE, SPLIT AT A COUNT — pure. `rows` are the line's pieces by combination, in the order the rows were
 * written (the order `restoreVariants` lays them back in). The FIRST `n` units go to `front`, the rest to `rest`; a row is
 * cut where `n` falls inside it. This is the single convention for «which colour of the line is the part that came back»
 * (the returns desk puts the first pieces back) and, by the same cut, «which were kept».
 */
export function splitPieces(
  rows: readonly { variantId: string; units: number }[],
  n: number
): { front: Map<string, number>; rest: Map<string, number> } {
  const front = new Map<string, number>();
  const rest = new Map<string, number>();
  let left = Math.max(0, n);
  for (const row of rows) {
    const units = Math.max(0, row.units);
    const toFront = Math.min(units, left);
    left -= toFront;
    if (toFront > 0) front.set(row.variantId, (front.get(row.variantId) ?? 0) + toFront);
    if (units - toFront > 0) rest.set(row.variantId, (rest.get(row.variantId) ?? 0) + (units - toFront));
  }
  return { front, rest };
}

interface PieceRow {
  orderItemId: string;
  variantId: string | null;
  quantity: number;
  freeQuantity: number;
}

/** The pieces of some lines, by combination, in the order the rows were written — `restoreVariants`' own order (the id breaks a tie so two reads never disagree). */
async function piecesOfLines(tx: Tx, p: { companyId: string; itemIds: string[] }): Promise<Map<string, { variantId: string; units: number }[]>> {
  const byLine = new Map<string, { variantId: string; units: number }[]>();
  for (const ids of chunked(p.itemIds)) {
    const rows = (await tx.orderItemVariant.findMany({
      where: { companyId: p.companyId, orderItemId: { in: ids }, variantId: { not: null } },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      select: { orderItemId: true, variantId: true, quantity: true, freeQuantity: true },
    })) as PieceRow[];
    for (const r of rows) {
      if (!r.variantId) continue;
      byLine.set(r.orderItemId, [...(byLine.get(r.orderItemId) ?? []), { variantId: r.variantId, units: r.quantity + r.freeQuantity }]);
    }
  }
  return byLine;
}

interface ConsumedLine {
  itemId: string;
  productId: string;
  /** Units of the line still on their way back: `lineUnitsBack`. */
  back: number;
}

/**
 * THE PARCELS THE BOOKS CONSUMED THAT ARE COMING BACK — the lines, and the add-ons' units, shared by the product's figure and
 * each combination's (so the two can never be counted by different rules).
 *
 * Which orders: the courier's states a parcel can still be coming back from (`SHIPPING_GONE` but not `DELIVERED`), with no
 * return receipt yet (the desk's count closes it) and no live hold left (what is still held is `shippedForProducts`'s).
 * «Consumed» is the ledger's word, as everywhere (`alreadyMoved`): a SALE line carrying the order's id for the product. An
 * order that left before the opening count has none, was never in the books, and is owed nothing.
 */
async function consumedComingBack(
  tx: Tx,
  p: Scope & { productIds: string[] }
): Promise<{ lines: ConsumedLine[]; addOnUnits: Map<string, number> }> {
  const lines: ConsumedLine[] = [];
  const addOnUnits = new Map<string, number>();
  const productIds = [...new Set(p.productIds)];
  if (productIds.length === 0) return { lines, addOnUnits };
  const asked = new Set(productIds);
  const mine = { companyId: p.companyId, productId: { in: productIds } };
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
      ...(productIds.length <= NARROW_UP_TO ? { OR: [{ items: { some: mine } }, { addOns: { some: mine } }] } : {}),
    },
    select: {
      id: true,
      items: { select: { id: true, productId: true, quantity: true, freeQuantity: true, deliveredQty: true } },
      addOns: { select: { productId: true, quantity: true } },
    },
  });
  // Many products: the statement could not narrow, so narrow here, before the ledger is asked about any order.
  const relevant = orders.filter((o) => o.items.some((i) => asked.has(i.productId)) || o.addOns.some((a) => asked.has(a.productId)));
  if (relevant.length === 0) return { lines, addOnUnits };
  const consumed = new Set<string>();
  for (const ids of chunked(relevant.map((o) => o.id))) {
    const sales = await tx.inventoryMovement.findMany({
      where: { companyId: p.companyId, type: SALE_LINE, productId: { in: productIds }, referenceId: { in: ids } },
      select: { referenceId: true, productId: true },
    });
    for (const m of sales) consumed.add(`${m.referenceId}|${m.productId}`);
  }
  for (const o of relevant) {
    for (const line of o.items) {
      if (!asked.has(line.productId) || !consumed.has(`${o.id}|${line.productId}`)) continue;
      const back = lineUnitsBack(line);
      if (back > 0) lines.push({ itemId: line.id, productId: line.productId, back });
    }
    for (const addOn of o.addOns) {
      if (!asked.has(addOn.productId) || !consumed.has(`${o.id}|${addOn.productId}`)) continue;
      const back = addOnUnitsBack(o.items, addOn);
      if (back > 0) addOnUnits.set(addOn.productId, (addOnUnits.get(addOn.productId) ?? 0) + back);
    }
  }
  return { lines, addOnUnits };
}

/**
 * THE UNITS A CONSUMED PARCEL OWES BACK, per product — a partial delivery's refused units, or a whole parcel whose delivery
 * was undone, still on their way back and not counted here (`consumedComingBack` says which orders).
 *
 * Reads only: one statement for the orders (nested: lines and add-ons), one (or one per ~2000 orders) for the ledger — whatever
 * the number of products. A product nothing is owed of is not in the answer (read it as zero). Unbounded in the number of
 * returns a legacy store never closed: measure it on a real store before the screens call it (BACKLOG STK-9).
 */
export async function owedBackForProducts(tx: Tx, p: Scope & { productIds: string[] }): Promise<Map<string, number>> {
  const owed = new Map<string, number>();
  const { lines, addOnUnits } = await consumedComingBack(tx, p);
  for (const l of lines) owed.set(l.productId, (owed.get(l.productId) ?? 0) + l.back);
  for (const [productId, units] of addOnUnits) owed.set(productId, (owed.get(productId) ?? 0) + units);
  return owed;
}

/**
 * THE UNITS A CONSUMED PARCEL OWES BACK, per combination of one product — the same parcels as `owedBackForProducts`, and for
 * each line the first `back` pieces (`splitPieces`), the ones `restoreVariants` puts back when the desk counts it. A line with no
 * pieces, or fewer pieces than units, leaves the rest «غير موزّع». A combination nothing is owed of is not in the answer.
 */
export async function owedBackOfVariants(
  tx: Tx,
  p: Scope & { productId: string; variantIds: string[] }
): Promise<Map<string, number>> {
  const owed = new Map<string, number>();
  const wanted = new Set(p.variantIds);
  if (wanted.size === 0) return owed;
  const { lines } = await consumedComingBack(tx, { ...p, productIds: [p.productId] });
  if (lines.length === 0) return owed;
  const pieces = await piecesOfLines(tx, { companyId: p.companyId, itemIds: lines.map((l) => l.itemId) });
  for (const line of lines) {
    const { front } = splitPieces(pieces.get(line.itemId) ?? [], line.back);
    for (const [variantId, units] of front) if (wanted.has(variantId)) owed.set(variantId, (owed.get(variantId) ?? 0) + units);
  }
  return owed;
}

/**
 * The one state in which a line can have refused units: the door settled it (`deliveredQty`) below what left. A `DELIVERED`
 * parcel took every unit by definition, whatever `deliveredQty` says. (`satisfies` keeps it inside `DELIVERED_SHIPPING`.)
 */
const PARTLY_DELIVERED = 'PARTIALLY_DELIVERED' satisfies (typeof DELIVERED_SHIPPING)[number];

/**
 * THE UNITS A DELIVERY TOOK, per combination of one product — «مسلَّم». The orders are `deliveredUnitsByProduct`'s (RV87): the
 * ones that reached the door as delivered (`DELIVERED_SHIPPING`).
 *
 * A parcel that is `DELIVERED`, or a partly delivered one the door did not settle line by line, took every piece: ONE grouped
 * statement over the pieces, whatever the number of deliveries. Only a partly delivered parcel the door DID settle is cut
 * line by line — the first `quantity + freeQuantity − deliveredQty` pieces are the refused ones (`restoreVariants`' order), the
 * rest were kept — and those are few: the rows read are the lines of `PARTIALLY_DELIVERED` orders, never the thousands of
 * delivered ones. So a combination's «مسلَّم» is what left its count for good.
 *
 * It is the product's own number (`deliveredUnitsByProduct`, which follows `deliveredQty`) whenever a `DELIVERED` order's
 * `deliveredQty` is what it should be, every unit. If the door ever wrote a smaller one on such an order, the product's number
 * is the smaller and `unattributedBuckets` says so, as a negative «مسلَّم» — never hidden. A line with no pieces is «غير موزّع».
 */
export async function deliveredOfVariants(
  tx: Tx,
  p: Scope & { productId: string; variantIds: string[] }
): Promise<Map<string, number>> {
  const delivered = new Map<string, number>();
  const variantIds = [...new Set(p.variantIds)];
  if (variantIds.length === 0) return delivered;
  const ordersIn = (statuses: readonly string[]) => ({
    companyId: p.companyId,
    ...(p.storeId ? { storeId: p.storeId } : {}),
    ...(p.sourceWarehouseId === undefined ? {} : { sourceWarehouseId: p.sourceWarehouseId }),
    shippingStatus: { in: [...statuses] },
  });
  const full = DELIVERED_SHIPPING.filter((s) => s !== PARTLY_DELIVERED);
  const [whole, settled] = await Promise.all([
    tx.orderItemVariant.groupBy({
      by: ['variantId'],
      where: {
        companyId: p.companyId,
        variantId: { in: variantIds },
        orderItem: {
          companyId: p.companyId,
          productId: p.productId,
          OR: [{ order: ordersIn(full) }, { order: ordersIn([PARTLY_DELIVERED]), deliveredQty: null }],
        },
      },
      _sum: { quantity: true, freeQuantity: true },
    }),
    tx.orderItem.findMany({
      where: { companyId: p.companyId, productId: p.productId, deliveredQty: { not: null }, order: ordersIn([PARTLY_DELIVERED]) },
      select: { id: true, quantity: true, freeQuantity: true, deliveredQty: true },
    }),
  ]);
  const add = (variantId: string, units: number) => delivered.set(variantId, (delivered.get(variantId) ?? 0) + units);
  for (const r of whole) if (r.variantId) add(r.variantId, (r._sum?.quantity ?? 0) + (r._sum?.freeQuantity ?? 0));
  if (settled.length > 0) {
    const wanted = new Set(variantIds);
    const pieces = await piecesOfLines(tx, { companyId: p.companyId, itemIds: settled.map((i) => i.id) });
    for (const item of settled) {
      const { rest } = splitPieces(pieces.get(item.id) ?? [], lineUnitsBack(item));
      for (const [variantId, units] of rest) if (wanted.has(variantId)) add(variantId, units);
    }
  }
  return delivered;
}

/**
 * THE BUCKETS OF MANY PRODUCTS — the store's whole shelf, or ONE warehouse's.
 *
 * Store level (`sourceWarehouseId` left out): `onHand` is the sum of the store's batches (`onHandWhere`), held and shipped
 * are every open order's. One warehouse: the caller hands over that warehouse's own `onHandOf` (its figures already know
 * which rows are on its shelf and which are on the road), and held and shipped are the orders that joined a shipment out of
 * it (`null`: the orders that name none yet). Every requested product is in the answer, zeros included.
 * `withDelivered` adds «مسلَّم» (`deliveredUnitsByProduct`, two more statements); left out, `delivered` is absent.
 *
 * Statements: a fixed number whatever the number of products, never one per product — the shelf (store level), two for what
 * is held, four for what is shipped, two for what is owed back (one more per ~2000 orders for the ledger), two for «مسلَّم».
 * Prisma runs a nested select as one more statement per relation, so the owed-back orders cost three on the wire.
 *
 * The statements are separate reads, not one snapshot: a caller that needs the buckets to agree to the unit under writes
 * (the product page) wraps the call in one read-only REPEATABLE READ transaction, or `runInHeavyLane` — PR-3 does.
 */
export async function bucketsForProducts(
  tx: Tx,
  p: { companyId: string; storeId: string | null; productIds: string[]; withDelivered?: boolean } & (
    | { sourceWarehouseId?: undefined; onHandOf?: undefined }
    | { sourceWarehouseId: string | null; onHandOf: Map<string, number> }
  )
): Promise<Map<string, StockBuckets>> {
  const productIds = [...new Set(p.productIds)];
  const buckets = new Map<string, StockBuckets>();
  if (productIds.length === 0) return buckets;
  const scope = { companyId: p.companyId, storeId: p.storeId, productIds, sourceWarehouseId: p.sourceWarehouseId };
  const [onHandOf, held, shipped, owed, delivered] = await Promise.all([
    p.onHandOf ?? onHandForProducts(tx, { companyId: p.companyId, storeId: p.storeId, productIds }),
    reservedForProducts(tx, scope),
    shippedForProducts(tx, scope),
    owedBackForProducts(tx, scope),
    p.withDelivered ? deliveredUnitsByProduct(tx, scope) : undefined,
  ]);
  for (const productId of productIds) {
    buckets.set(
      productId,
      bucketsOf({
        onHand: onHandOf.get(productId) ?? 0,
        held: held.get(productId) ?? 0,
        shipped: shipped.get(productId),
        owedBack: owed.get(productId),
        ...(delivered ? { delivered: delivered.get(productId) ?? 0 } : {}),
      })
    );
  }
  return buckets;
}

/** The store's shelf for many products at once — `onHand`, grouped (the very `where` `onHand` and `stockPoolsFor` read). */
async function onHandForProducts(
  tx: Tx,
  p: { companyId: string; storeId: string | null; productIds: string[] }
): Promise<Map<string, number>> {
  const rows = await tx.productionBatch.groupBy({
    by: ['productId'],
    where: onHandWhere(p.companyId, { in: p.productIds }, p.storeId),
    _sum: { quantityRemaining: true },
  });
  return new Map(rows.map((r) => [r.productId, r._sum?.quantityRemaining ?? 0]));
}

/**
 * THE BUCKETS OF EACH COMBINATION (size × colour) OF ONE PRODUCT — every combination on its own, all four.
 *
 * The caller hands over each combination's `onHand` (`ProductVariant.onHand` for the store, `ProductVariantStock.onHand`
 * for one warehouse): this file never writes a count and never decides which of the two a screen means. Held and shipped
 * are read from the pieces of the lines (`OrderItemVariant`), by the same `holdingWhere` the product's own are — so a
 * combination's `free` is `freeOfVariants`, as today. `owedBack` and `delivered` are the combination's share by the
 * convention of `splitPieces`; what no piece records stays at the product (`unattributedBuckets`).
 *
 * ONE PRODUCT'S PAGE only (a handful of combinations, a few statements each): a warehouse form is a full call per warehouse,
 * so a screen that draws many warehouses reads them one by one, not in a loop over products.
 */
export async function bucketsForVariants(
  tx: Tx,
  p: {
    companyId: string;
    productId: string;
    storeId: string | null;
    sourceWarehouseId?: string | null;
    variants: { id: string; onHand: number }[];
    withDelivered?: boolean;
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
  const [held, shipped, owed, delivered] = await Promise.all([
    heldOfVariants(tx, ask),
    shippedOfVariants(tx, ask),
    owedBackOfVariants(tx, ask),
    p.withDelivered ? deliveredOfVariants(tx, ask) : undefined,
  ]);
  for (const v of p.variants) {
    buckets.set(
      v.id,
      bucketsOf({
        onHand: v.onHand,
        held: held.get(v.id) ?? 0,
        shipped: shipped.get(v.id),
        owedBack: owed.get(v.id),
        ...(delivered ? { delivered: delivered.get(v.id) ?? 0 } : {}),
      })
    );
  }
  return buckets;
}
