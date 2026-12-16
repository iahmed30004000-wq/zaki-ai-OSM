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
 * ── WHEN THE ROWS CANNOT SAY WHICH COLOUR CAME BACK ──
 *
 * STK-13: `writeLineVariants` now stamps each piece of a NEW line with its own `createdAt` (1 ms apart, in line order) and
 * `restoreVariants` reads `[createdAt, id]`, so a new line is always decidable. Rows written BEFORE that (one `createMany`, the
 * SAME `createdAt` for every piece of the line) still tie, and the code's second key (`id`) is not the order they were written
 * in (`piece-correction/rows.ts`). This reader never invents an order for them: for a tie group the cut falls INSIDE, a combination gets
 * what it gets in EVERY order the rows could come in (at least `cut − (the group's other units)` of it back, at least
 * `units − cut` of it kept) and the rest of the group is not attributed — it stays in `unattributedBuckets`, «غير موزّع». So
 * the reader and the writer agree wherever the rows decide, and the reader says «غير موزّع» wherever the rows leave it to
 * chance. (Lines written after STK-13 have no tie group, so nothing of theirs stays there.)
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
 *
 * ── ONE CORNER, COUNTED ONCE (BACKLOG STK-14 — the coordinator's ruling of 13/12) ──
 *
 * A courier feed can write `PARTIALLY_DELIVERED` without ever recording a line (`partial-delivery.ts:660-667`; the state table
 * allows the move, `shipping-workflow.ts:42`), so a parcel can sit there with no `deliveredQty` on any line. By `lineUnitsBack`
 * it is entirely «راجع» (nothing was settled as kept), and the sold count (RV87, `deliveredUnitsByProduct`) would count the
 * same line «مسلَّم» (no line says otherwise) — twice. The ruling: it is counted «راجع» ONLY. So «مسلَّم» here takes those
 * units off (`unsettledPartialByProduct` at the product; `deliveredOfVariants` reads every line of the partial parcels, per
 * combination), and the report says
 * so beside the number (⚠️ «طرد جزئي بلا كمية مسلّمة»). `deliveredUnitsByProduct` itself is untouched — other screens' sold
 * counts keep their rule. A line with no recorded delivered quantity has no delivered unit on record, whether the parcel is
 * still owed back, was already received (the units are on the shelf again), or never reached the books: «مسلَّم» is zero for it
 * in every case.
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

/**
 * Up to this many products the statement narrows the orders to those that mention one of them (an `OR` of two `some`s — a
 * product page asks for one). With more, that `OR` over a long `IN` list costs more than it saves: the candidates (parcels in the
 * courier's hands, coming back, with no receipt and no live hold — the base filter already cuts them to what is open) are read
 * whole and narrowed here, before the ledger is asked about any of them.
 */
const NARROW_UP_TO = 10;

/** How many ids go into one `IN (…)` — far below Postgres's bind-parameter ceiling, however long a legacy store's list of returns is. */
const IN_CHUNK = 2000;

function chunked<T>(items: readonly T[], size = IN_CHUNK): T[][] {
  const parts: T[][] = [];
  for (let i = 0; i < items.length; i += size) parts.push(items.slice(i, i + size));
  return parts;
}

/** One row of a line's pieces: a combination, its units (`quantity + freeQuantity`), and when the row was written (ms; none = unknown). */
export interface PieceOfLine {
  variantId: string;
  units: number;
  at?: number | null;
}

/**
 * THE PIECES OF A LINE, SPLIT AT A COUNT — pure. `rows` are the line's pieces by combination, in the order the database reads
 * them (`createdAt asc`, `restoreVariants`' order). The FIRST `n` units go to `front`, the rest to `rest`; a row is cut where `n`
 * falls inside it. This is the single convention for «which colour of the line is the part that came back» (the returns desk
 * puts the first pieces back) and, by the same cut, «which were kept».
 *
 * TIES. Rows with the same `at` are one tie group: the database's order among them is anybody's, so the answer must hold in
 * every order. A group wholly inside the cut goes to `front`, wholly outside to `rest`. A group the cut falls INSIDE
 * (`0 < left < g`, `g` the group's units) gives a combination with `u` units in it only what no order can take away:
 * `max(0, left − (g − u))` to `front` (the other combinations cannot absorb more of the cut than `g − u`) and `max(0, u − left)`
 * to `rest` (the cut cannot take more than `left` of it). The remainder is in neither map — not attributed. A row with no `at`
 * is a group of its own (its place in `rows` is its order).
 */
export function splitPieces(
  rows: readonly PieceOfLine[],
  n: number
): { front: Map<string, number>; rest: Map<string, number> } {
  const front = new Map<string, number>();
  const rest = new Map<string, number>();
  const add = (into: Map<string, number>, variantId: string, units: number) => {
    if (units > 0) into.set(variantId, (into.get(variantId) ?? 0) + units);
  };
  let left = Math.max(0, n);
  for (let i = 0; i < rows.length; ) {
    let j = i + 1;
    const at = rows[i].at;
    if (at != null) while (j < rows.length && rows[j].at === at) j++;
    const units = new Map<string, number>();
    let group = 0;
    for (let k = i; k < j; k++) {
      const u = Math.max(0, rows[k].units);
      if (u === 0) continue;
      units.set(rows[k].variantId, (units.get(rows[k].variantId) ?? 0) + u);
      group += u;
    }
    i = j;
    if (group === 0) continue;
    if (left >= group) {
      for (const [variantId, u] of units) add(front, variantId, u);
      left -= group;
    } else if (left === 0) {
      for (const [variantId, u] of units) add(rest, variantId, u);
    } else {
      for (const [variantId, u] of units) {
        add(front, variantId, left - (group - u));
        add(rest, variantId, u - left);
      }
      left = 0;
    }
  }
  return { front, rest };
}

interface PieceRow {
  orderItemId: string;
  variantId: string | null;
  quantity: number;
  freeQuantity: number;
  createdAt?: Date | null;
}

/**
 * The pieces of some lines, by combination, read in `restoreVariants`' order (`createdAt asc`) with each row's stamp, so
 * `splitPieces` can tell the rows the database ordered from the rows it left to chance. The id only keeps two reads of the
 * same rows in the same order — the answer never depends on it (a tie group is answered whatever its order).
 */
async function piecesOfLines(tx: Tx, p: { companyId: string; itemIds: string[] }): Promise<Map<string, PieceOfLine[]>> {
  const byLine = new Map<string, PieceOfLine[]>();
  for (const ids of chunked(p.itemIds)) {
    const rows = (await tx.orderItemVariant.findMany({
      where: { companyId: p.companyId, orderItemId: { in: ids }, variantId: { not: null } },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      select: { orderItemId: true, variantId: true, quantity: true, freeQuantity: true, createdAt: true },
    })) as PieceRow[];
    for (const r of rows) {
      if (!r.variantId) continue;
      let line = byLine.get(r.orderItemId);
      if (!line) byLine.set(r.orderItemId, (line = []));
      line.push({ variantId: r.variantId, units: r.quantity + r.freeQuantity, at: r.createdAt ? r.createdAt.getTime() : null });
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
 * The courier's states a parcel can still be coming back from: `SHIPPING_GONE` but not `DELIVERED`. The orders in them are what
 * the owed-back read drives from, before its receipt and live-hold filters — so their number, not the survivors', is what the
 * read scans (the performance review of PR-1, STK-9) and the report counts them (`scripts/stock/buckets-report.ts`).
 */
export const COMING_BACK_STATES = SHIPPING_GONE.filter((s) => s !== 'DELIVERED');

/**
 * THE ORDERS `consumedComingBack` READS BEFORE IT ASKS THE LEDGER — the base filter, with no product narrowing: the courier's states a
 * parcel can still be coming back from, no return receipt, no live hold. Exported so a report can COUNT them with the very same
 * filter (`scripts/stock/buckets-report.ts`, BACKLOG STK-9 — the read is unbounded, and the number of these is what says how much
 * it costs); nothing else calls it.
 */
export function consumedCandidatesWhere(p: Scope) {
  return {
    companyId: p.companyId,
    ...(p.storeId ? { storeId: p.storeId } : {}),
    ...(p.sourceWarehouseId === undefined ? {} : { sourceWarehouseId: p.sourceWarehouseId }),
    shippingStatus: { in: [...COMING_BACK_STATES] },
    returnReceipt: { is: null },
    items: { none: { companyId: p.companyId, reservedQty: { gt: 0 } } },
    addOns: { none: { companyId: p.companyId, reservedQty: { gt: 0 } } },
  };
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
  const orders = await tx.order.findMany({
    where: {
      ...consumedCandidatesWhere(p),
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
 * Reads only: the orders (a nested select is one more statement per relation, so three on the wire), then the ledger (one per ~2000
 * orders) — whatever the number of products. A product nothing is owed of is not in the answer (read it as zero). Unbounded in the number of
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
 * The one state in which a line can have refused units: the door settled it (`deliveredQty`) below what left, or never settled
 * it at all (STK-14: then all of it is «راجع»). A `DELIVERED` parcel took every unit by definition, whatever `deliveredQty`
 * says. (`satisfies` keeps it inside `DELIVERED_SHIPPING`.)
 */
const PARTLY_DELIVERED = 'PARTIALLY_DELIVERED' satisfies (typeof DELIVERED_SHIPPING)[number];

/**
 * THE UNITS A DELIVERY TOOK, per combination of one product — «مسلَّم». The orders are `deliveredUnitsByProduct`'s (RV87): the
 * ones that reached the door as delivered (`DELIVERED_SHIPPING`).
 *
 * Every piece of every line of such a parcel is counted by ONE grouped statement, whatever the number of deliveries. Then, for the
 * lines of the partly delivered parcels (`PARTIALLY_DELIVERED`), the refused pieces are taken off: the first
 * `quantity + freeQuantity − deliveredQty` of the line (`restoreVariants`' order, `splitPieces`), the rest were kept. A line the
 * door never settled (no `deliveredQty`, BACKLOG STK-14) has no kept unit on record — all of it is «راجع» (`lineUnitsBack`) — so
 * ALL its pieces are taken off: it is counted once, never in both. Those lines are read one by one, and are expected to be few (one
 * product's partly delivered parcels, never the thousands of delivered ones) — an assumption the performance gate of PR-3
 * measures, BACKLOG STK-9. So a combination's «مسلَّم» is what left its count for good, and where the rows cannot say which
 * colour was refused (a tie, `splitPieces`) the doubtful pieces are in neither «مسلَّم» nor «راجع» — they are «غير موزّع».
 *
 * ONE SNAPSHOT, OR IT CAN GO NEGATIVE: the figure is `whole − Σ(units − rest)`, two reads that must see the same orders. Read in
 * two snapshots, a parcel that turns partly delivered between them takes its pieces off a `whole` that never counted them, and a
 * colour shows a NEGATIVE number (not just a stale one). So call it only inside the one REPEATABLE READ transaction (the
 * report does; the product page must — BACKLOG STK-9), never as separate statements on the pool.
 *
 * The DELIVERED parcels add up to the product's own number (`bucketsForProducts`' «مسلَّم»: `deliveredUnitsByProduct`, which follows
 * `deliveredQty`, less the unsettled partial lines) as long as the door wrote every unit of them as delivered. If it ever wrote a
 * smaller `deliveredQty` on such an order, the product's number is the smaller and `unattributedBuckets` says so, as a negative
 * «مسلَّم» — never hidden. A line with no pieces, or fewer pieces than units, leaves the rest «غير موزّع».
 */
export async function deliveredOfVariants(
  tx: Tx,
  p: Scope & { productId: string; variantIds: string[] }
): Promise<Map<string, number>> {
  const delivered = new Map<string, number>();
  const variantIds = [...new Set(p.variantIds)];
  if (variantIds.length === 0) return delivered;
  const wanted = new Set(variantIds);
  const ordersIn = (statuses: readonly string[]) => ({
    companyId: p.companyId,
    ...(p.storeId ? { storeId: p.storeId } : {}),
    ...(p.sourceWarehouseId === undefined ? {} : { sourceWarehouseId: p.sourceWarehouseId }),
    shippingStatus: { in: [...statuses] },
  });
  const [whole, partial] = await Promise.all([
    tx.orderItemVariant.groupBy({
      by: ['variantId'],
      where: {
        companyId: p.companyId,
        variantId: { in: variantIds },
        orderItem: { companyId: p.companyId, productId: p.productId, order: ordersIn(DELIVERED_SHIPPING) },
      },
      _sum: { quantity: true, freeQuantity: true },
    }),
    tx.orderItem.findMany({
      where: { companyId: p.companyId, productId: p.productId, order: ordersIn([PARTLY_DELIVERED]) },
      select: { id: true, quantity: true, freeQuantity: true, deliveredQty: true },
    }),
  ]);
  const add = (variantId: string, units: number) => delivered.set(variantId, (delivered.get(variantId) ?? 0) + units);
  for (const r of whole) if (r.variantId) add(r.variantId, (r._sum?.quantity ?? 0) + (r._sum?.freeQuantity ?? 0));
  if (partial.length > 0) {
    const pieces = await piecesOfLines(tx, { companyId: p.companyId, itemIds: partial.map((i) => i.id) });
    for (const item of partial) {
      const rows = pieces.get(item.id) ?? [];
      const { rest } = splitPieces(rows, lineUnitsBack(item));
      const units = new Map<string, number>();
      for (const row of rows) units.set(row.variantId, (units.get(row.variantId) ?? 0) + row.units);
      // What the line's pieces gave to `whole` less what is surely kept = what was (or may have been) refused.
      for (const [variantId, u] of units) if (wanted.has(variantId)) add(variantId, (rest.get(variantId) ?? 0) - u);
    }
  }
  return delivered;
}

/**
 * THE UNITS ON A PARTIAL PARCEL'S UNSETTLED LINES, per product (BACKLOG STK-14) — lines of `PARTIALLY_DELIVERED` orders that
 * carry no `deliveredQty`: `quantity + freeQuantity` of them. The door never said how many the customer kept, so by the ruling
 * they are «راجع» (`lineUnitsBack`) and not «مسلَّم»; `bucketsForProducts` takes them off the sold count. One grouped statement,
 * the same orders and the same lines as the unsettled half of `deliveredUnitsByProduct`, narrowed to the partial state — so from
 * one snapshot it is never more than the sold count. A product with none is not in the answer (read it as zero).
 */
export async function unsettledPartialByProduct(tx: Tx, p: Scope & { productIds: string[] }): Promise<Map<string, number>> {
  const units = new Map<string, number>();
  const productIds = [...new Set(p.productIds)];
  if (productIds.length === 0) return units;
  const rows = await tx.orderItem.groupBy({
    by: ['productId'],
    where: {
      companyId: p.companyId,
      productId: { in: productIds },
      deliveredQty: null,
      order: {
        companyId: p.companyId,
        ...(p.storeId ? { storeId: p.storeId } : {}),
        ...(p.sourceWarehouseId === undefined ? {} : { sourceWarehouseId: p.sourceWarehouseId }),
        shippingStatus: PARTLY_DELIVERED,
      },
    },
    _sum: { quantity: true, freeQuantity: true },
  });
  for (const r of rows) units.set(r.productId, (r._sum?.quantity ?? 0) + (r._sum?.freeQuantity ?? 0));
  return units;
}

/**
 * «مسلَّم» of many products — the sold count (RV87) less the partial parcels' unsettled lines, which are «راجع» only (STK-14).
 *
 * ONE SNAPSHOT, OR IT CAN GO NEGATIVE: the figure is `sold − unsettled`, two reads that must see the same orders (they run side by
 * side, on one connection or two). If a parcel turns partly delivered between them, its unsettled units come off a sold count
 * that never counted them, and a product can read LESS than it is — even below zero. Ask for it inside ONE read-only REPEATABLE
 * READ transaction (the report does; the product page must — BACKLOG STK-9), never as separate statements on the pool; the same
 * rule `deliveredOfVariants` states per combination.
 */
async function deliveredForProducts(tx: Tx, p: Scope & { productIds: string[] }): Promise<Map<string, number>> {
  const [sold, unsettled] = await Promise.all([deliveredUnitsByProduct(tx, p), unsettledPartialByProduct(tx, p)]);
  const delivered = new Map(sold);
  for (const [productId, units] of unsettled) delivered.set(productId, (delivered.get(productId) ?? 0) - units);
  return delivered;
}

/**
 * THE BUCKETS OF MANY PRODUCTS — the store's whole shelf, or ONE warehouse's.
 *
 * Store level (`sourceWarehouseId` left out): `onHand` is the sum of the store's batches (`onHandWhere`), held and shipped
 * are every open order's. One warehouse: the caller hands over that warehouse's own `onHandOf` (its figures already know
 * which rows are on its shelf and which are on the road), and held and shipped are the orders that joined a shipment out of
 * it (`null`: the orders that name none yet). Every requested product is in the answer, zeros included.
 * `withDelivered` adds «مسلَّم» (`deliveredUnitsByProduct` less the partial parcels' unsettled lines, STK-14: three more statements);
 * left out, `delivered` is absent.
 *
 * Statements: a fixed number whatever the number of products, never one per product — the shelf (store level), two for what
 * is held, four for what is shipped, two for what is owed back (one more per ~2000 orders for the ledger), three for «مسلَّم».
 * Prisma runs a nested select as one more statement per relation, so the owed-back orders cost three on the wire.
 *
 * The statements are separate reads, not one snapshot: a caller that needs the buckets to agree to the unit under writes (the
 * product page) wraps the call in ONE read-only REPEATABLE READ transaction on the main pool (`withDelivered` most of all: its
 * «مسلَّم» is a difference of two reads and can read negative off-snapshot — `deliveredForProducts`) — warehouses read one after another
 * inside it, with an explicit timeout (`READ_ONLY_START`, `scripts/erp/baseline.ts:38`; `TX_OPTIONS`, `stock-transfer-door.ts:66`).
 * `runInHeavyLane` only if the performance gate of PR-3 fails: it is six shared connections and no snapshot (BACKLOG STK-9).
 */
export async function bucketsForProducts(
  tx: Tx,
  p: {
    companyId: string;
    storeId: string | null;
    productIds: string[];
    withDelivered?: boolean;
    /**
     * 16/12 (the returns desk): skip «راجع من طرد مستهلَك» (`owedBack`, the heaviest read) — for a caller that prints only
     * `inWarehouse · booked · free`, none of which reads it. Left out, the call is exactly what it always was.
     */
    withoutOwedBack?: boolean;
  } & (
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
    p.withoutOwedBack ? new Map<string, number>() : owedBackForProducts(tx, scope),
    p.withDelivered ? deliveredForProducts(tx, scope) : undefined,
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
    /** 16/12: as `bucketsForProducts` — skip `owedBack` for a caller that does not print it; left out, the call is what it was. */
    withoutOwedBack?: boolean;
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
    p.withoutOwedBack ? new Map<string, number>() : owedBackOfVariants(tx, ask),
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
