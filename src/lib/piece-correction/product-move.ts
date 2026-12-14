import { randomUUID } from 'node:crypto';
import type { Prisma } from '@prisma/client';
import type { db } from '@/lib/db';
import { FamilyCost, familyRootOf } from '@/lib/batch-family';
import { drawDownStock, onHandTotal, receiveStock } from '@/lib/receiving';
import { roundMinor } from '@/lib/money';
import { VARIANT_SELECT, parseVariantOptions, type VariantRow } from '@/lib/product-variants';
import { bucketsForProducts, bucketsForVariants } from '@/lib/stock-buckets';
import { JIT_MODE, PLAN_CACHE_MODE, SNAPSHOT_START, STATEMENT_TIMEOUT } from '@/lib/stock-buckets-page';
import { VARIANT_MOVE, changeVariants, lockVariants, placeHolds, type PlaceRow } from '@/lib/variant-stock';
import { IntakePlaceRefused, intakeRefusalBody, returnPlace, type WarehouseRef } from '@/lib/warehouse-intake';
import { matchSuccessor, pairsOf } from './successor';

type Tx = Prisma.TransactionClient | typeof db;

/**
 * THE OWNER MOVES PIECES FROM ONE PRODUCT TO ANOTHER, BY HAND, WITH THEIR REAL COLOURS (the owner, 13/12).
 *
 * «كل طلب جديد على YUVA 2. الطلب المرتجع من الهودي القديم: بيستلمو مكتب المرتجعات، وبعدين أنا بنقل قطعو لـYUVA 2 بألوانها
 * الحقيقية، بنقلة صريحة وبسبب. ولا شي بيوصل YUVA 2 لحالو.» — the successor link of the old hoodie stays OFF; this is the one door.
 *
 * WHAT MOVES: ONLY FREE PIECES (متاح). A piece an order holds (محجوز), a piece with the courier (مشحون) and a parcel coming back
 * that nobody has counted (راجع) is not on the shelf to be handed over — the door refuses it and says how many ARE free. Free is
 * asked of the PR-1 readers (`stock-buckets.ts`) — the very numbers the product page prints — and the least of them wins: the
 * product's free pieces, the combination's free pieces for the whole store, and (a store placed in warehouses) the same two
 * counted IN THE WAREHOUSE the move names. The move never leaves a store that promised more than it has.
 *
 * WHAT IT WRITES — one transaction, nothing written when anything is refused:
 *   · the source's batches — the returned order's own `RET-` batch first (when the owner names it, so the cost follows the
 *     returned piece), then oldest first (`drawDownStock`, `allowNegative: false`) — NEVER clipped (`sendToSuccessor` clips: a
 *     shortage there must not block a return; here a shortage is a refusal);
 *   · the target's batch, opened at the real cost of what left (`roundMinor(cost ÷ units)` a piece, as `sendToSuccessor` does):
 *     no money invented, none lost beyond the rounding of a unit cost, which the answer states (`roundingGap`);
 *   · one ledger line per product (`PRODUCT_MOVE_OUT` / `PRODUCT_MOVE_IN` — not `SUCCESSOR_*`: a report tells the owner's move
 *     from the automatic link) and, for combinations, the counts of the real colours — a placed store through its one writer
 *     (`changeVariants`), an unplaced one with a guarded `updateMany`;
 *   · every line carries the same `referenceId` (the move's id) and the reason; the door adds the audit row.
 *
 * LOCKS, in the order every stock door keeps: the products' stock locks (`returnPlace`, sorted — the lock a reservation takes, so
 * a move and a confirmation wait for each other and never in a circle) → the batch rows → the combination rows, ALL of them in ONE
 * sorted statement (`lockVariants` — the statement a delivery takes too, in a placed store inside `changeVariants`), then the writes.
 * Holding the product locks, no confirmation can hold more of what was read as free. A DELIVERY takes no product lock (it moves
 * `onHand` and what is held by the same amount, so free does not move under it — but it may commit BETWEEN the two reads that make
 * the figure), so free is asked AGAIN after the writes (`assertNothingHeldWasTaken`): a bucket the move took from that is below
 * zero is a refusal and the transaction rolls back.
 *
 * NO MONEY OF ANY ORDER: no price, no commission, no wallet, no profit is read or written. The cost of the pieces moves from
 * one product's batches to the other's; the two products' stock value together changes only by the rounding of a unit cost.
 */

export const PRODUCT_MOVE_OUT = 'PRODUCT_MOVE_OUT';
export const PRODUCT_MOVE_IN = 'PRODUCT_MOVE_IN';

export const MOVE_REASON_MIN = 3;
export const MOVE_REASON_MAX = 300;
/** One move: a ceiling a door can hold in a transaction (a few dozen lines is a day's work, not a move). */
export const MOVE_MAX_LINES = 60;
export const MOVE_MAX_UNITS_PER_LINE = 100_000;

export type MoveRefusalCode =
  | 'SAME_PRODUCT'
  | 'PRODUCT_NOT_FOUND'
  | 'PRODUCT_ARCHIVED'
  | 'OPTIONS_MISMATCH'
  | 'REASON_REQUIRED'
  | 'LINES_REQUIRED'
  | 'VARIANT_REQUIRED'
  | 'VARIANT_NOT_FOUND'
  | 'NO_COUNTERPART'
  | 'TARGET_VARIANT_STOPPED'
  | 'NOT_ENOUGH_FREE'
  | 'ORDER_NOT_FOUND'
  | 'ORDER_NOT_RECEIVED'
  | 'STOCK_CHANGED';

/** A refusal of the move, with its sentence — raised before anything is written, never a crash. */
export class MoveRefused extends Error {
  constructor(
    public readonly code: MoveRefusalCode,
    message: string,
    public readonly status: number = 409,
    public readonly details: Record<string, unknown> = {}
  ) {
    super(message);
    this.name = 'MoveRefused';
  }
}

export function moveRefusalBody(e: MoveRefused) {
  return { ...e.details, error: e.message, errorAr: e.message, code: e.code };
}

/** Both kinds of refusal a door has to answer: the move's own, and the warehouse's (`warehouse-intake`). */
export function refusalOf(e: unknown): { status: number; body: Record<string, unknown> } | null {
  if (e instanceof MoveRefused) return { status: e.status, body: moveRefusalBody(e) };
  if (e instanceof IntakePlaceRefused) return { status: e.status, body: intakeRefusalBody(e) };
  return null;
}

const CHANGED_AR = 'المخزون عم يتغيّر بنفس اللحظة من باب تاني. ما انكتب شي — جرّب كمان مرة.';

export interface MoveLineInput {
  /** The combination the pieces leave. Null only when the source has no options. */
  fromVariantId: string | null;
  /** The combination they arrive in. Null: the counterpart is found by option id and value id (`matchSuccessor`), or refused. */
  toVariantId: string | null;
  quantity: number;
}

export interface MoveInput {
  companyId: string;
  storeId: string;
  userId: string;
  /** The country's minor unit — the unit cost is rounded to it, once. */
  minorUnit: number;
  fromProductId: string;
  toProductId: string;
  /** Required for a store placed in warehouses (the pieces stay in this warehouse); not read for one that is not placed. */
  warehouseId: string | null;
  reason: string;
  /** The returned order whose `RET-` batch gives the pieces first, so the cost follows them. */
  orderNumber: string | null;
  lines: readonly MoveLineInput[];
  /** Does the person reach this warehouse? (`warehouses.reachesWarehouse`) — asked for a placed store. */
  mayUse?: (warehouse: WarehouseRef) => Promise<boolean>;
  /** The ledger's reference for every line of this move. Generated when absent. */
  moveId?: string;
}

export interface MovedLine {
  fromVariantId: string | null;
  toVariantId: string | null;
  fromLabel: string | null;
  toLabel: string | null;
  quantity: number;
}

export interface MoveResult {
  moveId: string;
  dryRun: boolean;
  units: number;
  /** What left the source's batches, rounded once. */
  costOut: number;
  /** What the target's batch carries: the unit cost × the units. */
  costIn: number;
  unitCost: number;
  /** |costOut − costIn| — only ever the rounding of a unit cost (at most half a minor unit a piece). */
  roundingGap: number;
  /** How many of the pieces came from the named order's `RET-` batch. */
  fromReturnBatch: number;
  warehouseId: string | null;
  from: { id: string; name: string };
  to: { id: string; name: string };
  lines: MovedLine[];
}

/* ───────────────────────── the pure part: what may move ───────────────────────── */

export interface MoveProductRef {
  id: string;
  name: string;
  status: string;
  variantOptions: string | null;
}

export interface MoveVariantRef {
  id: string;
  label: string;
  optionValues: string;
  status: string;
}

/** What the readers said about one combination of the SOURCE. `place*` only for a store placed in warehouses. */
export interface MoveVariantFree {
  /** The combination's own count for the store (`ProductVariant.onHand`). */
  onHand: number;
  /** `onHand − what open orders hold of it` — for the whole store. */
  freeStore: number;
  /** Its count in the warehouse of the move (`ProductVariantStock`). */
  placeOnHand: number | null;
  /** `placeOnHand − what open orders that joined a shipment out of this warehouse hold of it`. */
  freePlace: number | null;
}

export interface MoveFrees {
  /** The product's free pieces: the store's whole shelf. */
  productStore: number;
  /** …and the warehouse's own (placed store; the batches in that warehouse, never on the road). */
  productPlace: number | null;
  variants: ReadonlyMap<string, MoveVariantFree>;
}

export interface MovePlanLine extends MovedLine {
  /** The most of this combination that may move now: the least of the free figures (never below zero). */
  free: number | null;
}

/** What may leave: the least of the store's free figure and (a placed store) the warehouse's, never below zero. */
export const movable = (store: number, place: number | null | undefined, placed: boolean): number =>
  Math.max(0, Math.min(store, placed ? place ?? 0 : Number.POSITIVE_INFINITY));

/**
 * The target's combination that WOULD be the counterpart if it were not stopped — by option id and value id, as the matcher goes
 * (`matchSuccessor` offers active rows only). A stopped one is not a missing colour: the cure is to switch it back on.
 */
function stoppedCounterpart(from: MoveProductRef, fromRow: MoveVariantRef, to: MoveProductRef, toRows: readonly MoveVariantRef[]): MoveVariantRef | null {
  const fromOptions = parseVariantOptions(from.variantOptions);
  const toOptions = parseVariantOptions(to.variantOptions);
  if (fromOptions.length === 0 || fromOptions.length !== toOptions.length) return null;
  const want = pairsOf(fromOptions, fromRow);
  return toRows.find((r) => r.status !== 'ACTIVE' && pairsOf(toOptions, r) === want) ?? null;
}

/**
 * WHAT MAY MOVE, FROM WHAT THE DATABASE SAID — pure. Throws `MoveRefused` for the first thing that is wrong; returns one line per
 * (from, to) pair, quantities added up, in the order they were given.
 *
 * Rules, in this order: two different products of the store, neither archived · both with options or both without · every
 * line names a combination of the source (when it has options) and has a counterpart in the target — the owner's own pick if
 * given, else the one `matchSuccessor` finds by option id and value id, never by label — and an ACTIVE one · what a
 * combination gives is at most its free pieces (store and warehouse) and what the product gives is at most its free pieces.
 */
export function planMove(p: {
  from: MoveProductRef;
  to: MoveProductRef;
  fromVariants: readonly MoveVariantRef[];
  toVariants: readonly MoveVariantRef[];
  frees: MoveFrees;
  lines: readonly MoveLineInput[];
  placed: boolean;
}): MovePlanLine[] {
  const { from, to } = p;
  if (from.id === to.id) throw new MoveRefused('SAME_PRODUCT', 'ما بتقدر تنقل قطع لنفس المنتج — اختار منتج تاني.', 400);
  for (const prod of [from, to]) {
    if (prod.status === 'ARCHIVED') throw new MoveRefused('PRODUCT_ARCHIVED', `المنتج «${prod.name}» مؤرشف — ما بينقل منو ولا إلو. رجّعو أول.`);
  }
  if (p.lines.length === 0 || p.lines.length > MOVE_MAX_LINES) {
    throw new MoveRefused('LINES_REQUIRED', p.lines.length === 0 ? 'اكتب كمّية وحدة على الأقل.' : `النقلة الواحدة بحدّها ${MOVE_MAX_LINES} سطر.`, 400);
  }
  const fromHasOptions = parseVariantOptions(from.variantOptions).length > 0;
  const toHasOptions = parseVariantOptions(to.variantOptions).length > 0;
  if (fromHasOptions !== toHasOptions) {
    throw new MoveRefused('OPTIONS_MISMATCH', 'أحد المنتجين بألوان أو مقاسات والتاني بلا — ما بينقل قطع بينهم. وحّد خياراتهم أول.');
  }

  const fromById = new Map(p.fromVariants.map((v) => [v.id, v]));
  const toById = new Map(p.toVariants.map((v) => [v.id, v]));
  const merged = new Map<string, MovePlanLine>();
  for (const l of p.lines) {
    if (!Number.isInteger(l.quantity) || l.quantity < 1 || l.quantity > MOVE_MAX_UNITS_PER_LINE) {
      throw new MoveRefused('LINES_REQUIRED', 'الكمّية لازم تكون رقم صحيح من 1 وطالع.', 400);
    }
    let fromVariantId: string | null = null;
    let toVariantId: string | null = null;
    let fromLabel: string | null = null;
    let toLabel: string | null = null;
    if (fromHasOptions) {
      if (!l.fromVariantId) throw new MoveRefused('VARIANT_REQUIRED', 'اختار اللون أو المقاس لكل سطر.', 400);
      const fromVariant = fromById.get(l.fromVariantId);
      if (!fromVariant) throw new MoveRefused('VARIANT_NOT_FOUND', 'هاد اللون أو المقاس مش من المنتج المصدر.', 404);
      fromVariantId = fromVariant.id;
      fromLabel = fromVariant.label;
      const match = l.toVariantId ?? matchSuccessor(from.variantOptions, fromVariant, to.variantOptions, p.toVariants);
      if (!match) {
        const stopped = stoppedCounterpart(from, fromVariant, to, p.toVariants);
        if (stopped) {
          throw new MoveRefused('TARGET_VARIANT_STOPPED', `«${stopped.label}» بالمنتج «${to.name}» موقوف — فعّلو أو اختار غيرو.`, 409, { toVariantId: stopped.id, label: stopped.label });
        }
        throw new MoveRefused('NO_COUNTERPART', `ما في مقابل لـ«${fromVariant.label}» بالمنتج «${to.name}» — أضفو من بطاقة الألوان أول، وبعدين انقل. ما بنخلق لون لحالو.`, 409, {
          fromVariantId: fromVariant.id,
          label: fromVariant.label,
        });
      }
      const toVariant = toById.get(match);
      if (!toVariant) throw new MoveRefused('VARIANT_NOT_FOUND', 'المقابل اللي اخترتو مش من المنتج الهدف.', 404);
      if (toVariant.status !== 'ACTIVE') {
        throw new MoveRefused('TARGET_VARIANT_STOPPED', `«${toVariant.label}» بالمنتج «${to.name}» موقوف — فعّلو أو اختار غيرو.`, 409, { toVariantId: toVariant.id, label: toVariant.label });
      }
      toVariantId = toVariant.id;
      toLabel = toVariant.label;
    } else if (l.fromVariantId || l.toVariantId) {
      // A product with no options has no combinations: a line that names one is a caller's slip, never guessed away.
      throw new MoveRefused('VARIANT_NOT_FOUND', 'هالمنتج بلا ألوان أو مقاسات — ما في شي يتسمّى.', 404);
    }
    const key = `${fromVariantId ?? ''}→${toVariantId ?? ''}`;
    const line = merged.get(key);
    if (line) line.quantity += l.quantity;
    else merged.set(key, { fromVariantId, toVariantId, fromLabel, toLabel, quantity: l.quantity, free: null });
  }

  const lines = [...merged.values()];
  const where = p.placed ? ' بهالمخزن' : '';
  // What each combination of the source gives (several lines may come out of the same one), then what the product gives.
  const givenBy = new Map<string, number>();
  for (const l of lines) if (l.fromVariantId) givenBy.set(l.fromVariantId, (givenBy.get(l.fromVariantId) ?? 0) + l.quantity);
  for (const l of lines) {
    if (!l.fromVariantId) continue;
    const f = p.frees.variants.get(l.fromVariantId);
    // A combination the readers did not answer for has nothing free — a refusal that says so, never a pass.
    const free = movable(f?.freeStore ?? 0, f?.freePlace, p.placed);
    l.free = free;
    const wanted = givenBy.get(l.fromVariantId) ?? 0;
    if (wanted > free) {
      throw new MoveRefused(
        'NOT_ENOUGH_FREE',
        `المتاح${where} من «${l.fromLabel}» ${free} بس، والمطلوب ${wanted} — المحجوز والمشحون والراجع ما بينتقلوا.`,
        409,
        { label: l.fromLabel, fromVariantId: l.fromVariantId, available: free, wanted }
      );
    }
  }
  const total = lines.reduce((s, l) => s + l.quantity, 0);
  const productFree = movable(p.frees.productStore, p.frees.productPlace, p.placed);
  if (total > productFree) {
    throw new MoveRefused(
      'NOT_ENOUGH_FREE',
      `المتاح${where} من «${from.name}» ${productFree} بس، والمطلوب ${total} — المحجوز والمشحون والراجع ما بينتقلوا.`,
      409,
      { label: from.name, available: productFree, wanted: total }
    );
  }
  if (!fromHasOptions) for (const l of lines) l.free = productFree;
  return lines;
}

/* ───────────────────────── the reads ───────────────────────── */

/** The state the planner needs, read with the products already locked. */
export interface MoveState {
  from: MoveProductRef;
  to: MoveProductRef;
  fromVariants: VariantRow[];
  toVariants: VariantRow[];
  frees: MoveFrees;
  placed: boolean;
}

/**
 * THE STORE'S TWO PRODUCTS, THEIR COMBINATIONS AND THE FREE FIGURES — read, never written. `placeId` is the warehouse of a placed
 * store (the pieces move inside it), null for a store that is not placed. Free = the PR-1 readers' `free` (`onHand − held`):
 * the very figure the product page prints, so what the owner sees is what the door checks.
 */
export async function readMoveState(
  tx: Tx,
  p: { companyId: string; storeId: string; fromProductId: string; toProductId: string; placeId: string | null }
): Promise<MoveState> {
  const products = await tx.product.findMany({
    where: { id: { in: [p.fromProductId, p.toProductId] }, companyId: p.companyId, storeId: p.storeId },
    select: { id: true, name: true, status: true, variantOptions: true },
  });
  const from = products.find((x) => x.id === p.fromProductId);
  const to = products.find((x) => x.id === p.toProductId);
  if (!from || !to) throw new MoveRefused('PRODUCT_NOT_FOUND', 'المنتج غير موجود بهالمتجر.', 404);

  const variants = await tx.productVariant.findMany({
    where: { companyId: p.companyId, productId: { in: [p.fromProductId, p.toProductId] } },
    select: { ...VARIANT_SELECT, productId: true },
    orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }],
  });
  const fromVariants = variants.filter((v) => v.productId === p.fromProductId);
  const toVariants = variants.filter((v) => v.productId === p.toProductId);

  const placed = p.placeId !== null;
  const shelf = { companyId: p.companyId, storeId: p.storeId, productIds: [p.fromProductId] };
  const productStore = (await bucketsForProducts(tx, shelf)).get(p.fromProductId)?.free ?? 0;
  let productPlace: number | null = null;
  if (p.placeId) {
    // The batches in THIS warehouse (never on the road): the pieces a move inside it can reach — the rows `drawDownStock` would draw.
    const here = await tx.productionBatch.aggregate({
      where: { companyId: p.companyId, productId: p.fromProductId, storeId: p.storeId, warehouseId: p.placeId, inTransitTransferId: null },
      _sum: { quantityRemaining: true },
    });
    const onHandOf = new Map([[p.fromProductId, here._sum?.quantityRemaining ?? 0]]);
    productPlace = (await bucketsForProducts(tx, { ...shelf, sourceWarehouseId: p.placeId, onHandOf })).get(p.fromProductId)?.free ?? 0;
  }

  const varFree = new Map<string, MoveVariantFree>();
  if (fromVariants.length > 0) {
    const atStore = await bucketsForVariants(tx, {
      companyId: p.companyId,
      productId: p.fromProductId,
      storeId: p.storeId,
      variants: fromVariants.map((v) => ({ id: v.id, onHand: v.onHand })),
    });
    const placeOnHand = new Map<string, number>();
    const atPlace = new Map<string, number>();
    if (p.placeId) {
      const rows = await tx.productVariantStock.findMany({
        where: { variantId: { in: fromVariants.map((v) => v.id) }, warehouseId: p.placeId, inTransitTransferId: null },
        select: { variantId: true, onHand: true },
      });
      for (const r of rows) placeOnHand.set(r.variantId, r.onHand);
      const buckets = await bucketsForVariants(tx, {
        companyId: p.companyId,
        productId: p.fromProductId,
        storeId: p.storeId,
        sourceWarehouseId: p.placeId,
        variants: fromVariants.map((v) => ({ id: v.id, onHand: placeOnHand.get(v.id) ?? 0 })),
      });
      for (const [id, b] of buckets) atPlace.set(id, b.free);
    }
    for (const v of fromVariants) {
      varFree.set(v.id, {
        onHand: v.onHand,
        freeStore: atStore.get(v.id)?.free ?? 0,
        placeOnHand: placed ? placeOnHand.get(v.id) ?? 0 : null,
        freePlace: placed ? atPlace.get(v.id) ?? 0 : null,
      });
    }
  }
  return { from, to, fromVariants, toVariants, frees: { productStore, productPlace, variants: varFree }, placed };
}

/* ───────────────────────── the write ───────────────────────── */

/**
 * The number of the batch the target opens: `MOV-` and the first 12 hex characters of the move's id (48 bits). A batch number is unique per
 * company (`@@unique([companyId, batchNumber])`): 8 characters (32 bits) would meet a twin after a few tens of thousands of moves, 12 never will.
 */
export const movBatchNumber = (moveId: string) => `MOV-${moveId.replace(/-/g, '').slice(0, 12)}`;

/**
 * «(مرتجع الطلب N)» names the returned order ONLY for pieces that really came out of its own batch — all of them, or «X من Y». A number the
 * owner typed that gave nothing (the batch sits in another warehouse, is spent or is another product's) leaves no mark on the ledger.
 */
export const orderTag = (order: string | null, fromReturnBatch: number, units: number) =>
  order && fromReturnBatch > 0 ? (fromReturnBatch >= units ? ` (مرتجع الطلب ${order})` : ` (مرتجع الطلب ${order}: ${fromReturnBatch} من ${units})`) : '';
const outSentence = (to: string, why: string, tag: string) => `نقل قطع لـ«${to}»${tag} — ${why}`;
const inSentence = (from: string, why: string, tag: string) => `قطع منقولة من «${from}»${tag} — ${why}`;

/**
 * Takes `quantity` of the product's pieces out of its batches: the named order's own `RET-` batch first, then oldest first.
 * Never more than is there — `allowNegative: false` — and never clipped: a shortage is the caller's refusal.
 *
 * The `RET-` rows are written the way `drawDownStock` writes any row it empties: the row's own arithmetic stays true
 * (`quantityRemaining = quantityProduced + quantityMovedIn − quantitySold − quantityMovedOut`, so `quantitySold` moves with
 * `quantityRemaining`), the write is guarded by the figure that was read, and the cost is the family's (`batch-family.ts`).
 */
async function drawForMove(
  tx: Tx,
  p: { companyId: string; storeId: string; productId: string; quantity: number; placeId: string | null; orderNumber: string | null }
): Promise<{ taken: number; cost: number; fromReturnBatch: number }> {
  let taken = 0;
  let cost = 0;
  let fromReturnBatch = 0;
  if (p.orderNumber) {
    const batches = await tx.productionBatch.findMany({
      where: {
        companyId: p.companyId,
        productId: p.productId,
        storeId: p.storeId,
        batchNumber: { startsWith: `RET-${p.orderNumber}-${p.productId.slice(0, 6)}` },
        quantityRemaining: { gt: 0 },
        inTransitTransferId: null,
        ...(p.placeId ? { warehouseId: p.placeId } : {}),
      },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      select: { id: true, quantityRemaining: true, quantitySold: true, costPerUnit: true, splitFromBatchId: true },
    });
    const familyOf = await familyRootOf(tx, p.companyId, [p.productId], batches);
    const costs = new FamilyCost();
    for (const b of batches) {
      if (taken >= p.quantity) break;
      const take = Math.min(b.quantityRemaining, p.quantity - taken);
      // Written only if the row still holds what was read: a row somebody else just spent is skipped, the rest comes oldest first.
      const done = await tx.productionBatch.updateMany({
        where: { id: b.id, quantityRemaining: b.quantityRemaining },
        data: { quantityRemaining: b.quantityRemaining - take, quantitySold: b.quantitySold + take },
      });
      if (done.count === 0) continue;
      taken += take;
      fromReturnBatch += take;
      costs.add(familyOf(b), take, b.costPerUnit ?? 0);
    }
    cost += costs.total();
  }
  if (taken < p.quantity) {
    try {
      const drawn = await drawDownStock(tx, {
        companyId: p.companyId,
        storeId: p.storeId,
        productId: p.productId,
        quantity: p.quantity - taken,
        allowNegative: false,
        ...(p.placeId ? { warehouseId: p.placeId } : {}),
      });
      taken += drawn.taken;
      cost += drawn.cost;
    } catch (e) {
      // `drawDownStock` says in words that there is not enough (or that the rows keep changing): the move's own refusal, nothing written.
      if (e instanceof Error && e.message.startsWith('المخزون غير كافٍ')) {
        throw new MoveRefused('NOT_ENOUGH_FREE', 'الدفعات ما فيها الكمّية المطلوبة — حدّث الصفحة وجرّب.');
      }
      if (e instanceof Error && e.message.startsWith('المخزون عم يتغيّر')) throw new MoveRefused('STOCK_CHANGED', CHANGED_AR);
      throw e;
    }
  }
  return { taken, cost, fromReturnBatch };
}

/**
 * FREE, ASKED AGAIN AFTER THE WRITES — the same readers, the same transaction, so it sees what the move wrote. A delivery takes no product lock and moves
 * `onHand` and what is held by the same amount: it can commit BETWEEN the two reads that make the figure (`onHand` read before it, `held` after), and the
 * planner then saw more free than there was. Now the batch rows are ours (the guarded writes), a reservation needs the product lock we hold, so what the
 * readers say is final: a bucket the move TOOK FROM (the product, the combinations it gave, the warehouse of a placed store) that is below zero means a
 * held piece was handed over — the whole transaction is refused and rolls back. A bucket the move did not touch is never judged (an old figure that was
 * already negative is not this move's).
 */
async function assertNothingHeldWasTaken(
  tx: Tx,
  p: { companyId: string; storeId: string; fromProductId: string; toProductId: string; placeId: string | null },
  lines: readonly MovePlanLine[]
): Promise<void> {
  const after = await readMoveState(tx, p);
  const negative = (n: number | null | undefined) => (n ?? 0) < 0;
  let short = negative(after.frees.productStore) || (after.placed && negative(after.frees.productPlace));
  for (const l of lines) {
    if (short || !l.fromVariantId) continue;
    const f = after.frees.variants.get(l.fromVariantId);
    short = !f || negative(f.freeStore) || (after.placed && negative(f.freePlace));
  }
  if (short) throw new MoveRefused('STOCK_CHANGED', CHANGED_AR);
}

/**
 * THE MOVE ITSELF — inside the caller's transaction. Throws `MoveRefused` / `IntakePlaceRefused` (the caller's transaction then
 * rolls back whatever was written before the refusal) or returns what moved.
 */
export async function moveBetweenProducts(tx: Tx, input: MoveInput): Promise<Omit<MoveResult, 'dryRun'>> {
  const moveId = input.moveId ?? randomUUID();
  const reason = input.reason.trim();
  if (reason.length < MOVE_REASON_MIN || reason.length > MOVE_REASON_MAX) {
    throw new MoveRefused('REASON_REQUIRED', `اكتب سبب النقل (من ${MOVE_REASON_MIN} لـ${MOVE_REASON_MAX} حرف).`, 400);
  }
  if (input.fromProductId === input.toProductId) throw new MoveRefused('SAME_PRODUCT', 'ما بتقدر تنقل قطع لنفس المنتج — اختار منتج تاني.', 400);

  // The stock locks of both products (sorted), then the warehouse's checks — named, the store's country, running, reached, not under a count.
  const placeId = await returnPlace(tx, {
    companyId: input.companyId,
    storeId: input.storeId,
    productIds: [input.fromProductId, input.toProductId],
    warehouseId: input.warehouseId,
    mayUse: input.mayUse,
  });

  // The returned order the owner names must be received by the desk: a parcel still coming back is «مشحون، راجع», not free.
  const orderNumber = input.orderNumber?.trim() || null;
  if (orderNumber) {
    const order = await tx.order.findFirst({
      where: { companyId: input.companyId, storeId: input.storeId, orderNumber },
      select: { id: true, returnReceipt: { select: { id: true } } },
    });
    if (!order) throw new MoveRefused('ORDER_NOT_FOUND', 'ما لقيت هالطلب بهالمتجر.', 404);
    if (!order.returnReceipt) throw new MoveRefused('ORDER_NOT_RECEIVED', 'الطلب لسا ما انستلم بمكتب المرتجعات — قطعو «مشحون، راجع» ومش متاحة للنقل.');
  }

  // Everything below is read AFTER the locks: what the planner sees is what the writes find.
  const state = await readMoveState(tx, { companyId: input.companyId, storeId: input.storeId, fromProductId: input.fromProductId, toProductId: input.toProductId, placeId });
  const lines = planMove({ from: state.from, to: state.to, fromVariants: state.fromVariants, toVariants: state.toVariants, frees: state.frees, lines: input.lines, placed: state.placed });
  const units = lines.reduce((s, l) => s + l.quantity, 0);

  const who = { companyId: input.companyId, storeId: input.storeId, userId: input.userId, orderId: null, referenceId: moveId };

  // 1) the source's batches
  const drawn = await drawForMove(tx, { companyId: input.companyId, storeId: input.storeId, productId: input.fromProductId, quantity: units, placeId, orderNumber });
  if (drawn.taken !== units) throw new MoveRefused('STOCK_CHANGED', CHANGED_AR);
  // The ledger names the returned order only for what came out of its batch — known now, not before the draw.
  const tag = orderTag(orderNumber, drawn.fromReturnBatch, units);
  const outReason = outSentence(state.to.name, reason, tag);
  const inReason = inSentence(state.from.name, reason, tag);
  await tx.inventoryMovement.create({
    data: {
      companyId: input.companyId,
      storeId: input.storeId,
      ...(placeId ? { warehouseId: placeId } : {}),
      productId: input.fromProductId,
      type: PRODUCT_MOVE_OUT,
      quantity: -units,
      balanceAfter: await onHandTotal(tx, input.companyId, input.fromProductId),
      referenceId: moveId,
      reason: outReason,
      createdById: input.userId,
    },
  });

  // 2) the target's batch, at the real cost of what left (rounded once, to the country's minor unit)
  const costOut = roundMinor(drawn.cost, input.minorUnit);
  const unitCost = roundMinor(costOut / units, input.minorUnit);
  await receiveStock(tx, {
    companyId: input.companyId,
    storeId: input.storeId,
    productId: input.toProductId,
    quantity: units,
    unitCost,
    batchNumber: movBatchNumber(moveId),
    note: inReason,
    createdById: input.userId,
    ...(placeId ? { warehouseId: placeId } : {}),
    mayUse: input.mayUse,
    movement: { type: PRODUCT_MOVE_IN, referenceId: moveId, reason: inReason },
  });

  // 3) the counts of the real colours — never clipped: a count that is short is a refusal, and the transaction rolls back
  const out = new Map<string, number>();
  const into = new Map<string, number>();
  for (const l of lines) {
    if (l.fromVariantId) out.set(l.fromVariantId, (out.get(l.fromVariantId) ?? 0) + l.quantity);
    if (l.toVariantId) into.set(l.toVariantId, (into.get(l.toVariantId) ?? 0) + l.quantity);
  }
  if (out.size > 0) {
    if (placeId) {
      await changeVariants(tx, who, [
        ...[...out].map(([variantId, n]) => ({
          variantId,
          type: VARIANT_MOVE.PRODUCT_MOVE_OUT,
          reason: outReason,
          plan: (places: readonly PlaceRow[]) => {
            if (placeHolds(places, { warehouseId: placeId }) < n) throw new MoveRefused('STOCK_CHANGED', CHANGED_AR);
            return [{ warehouseId: placeId, delta: -n }];
          },
        })),
        ...[...into].map(([variantId, n]) => ({ variantId, type: VARIANT_MOVE.PRODUCT_MOVE_IN, reason: inReason, plan: () => [{ warehouseId: placeId, delta: n }] })),
      ]);
    } else {
      // ONE sorted statement locks every combination row first — the order a delivery keeps (`product-variants.ts`), so the two never wait in a circle.
      await lockVariants(tx, [...out.keys(), ...into.keys()]);
      const byId = ([a]: [string, number], [b]: [string, number]) => (a < b ? -1 : a > b ? 1 : 0);
      for (const [variantId, n] of [...out].sort(byId)) {
        const took = await tx.productVariant.updateMany({ where: { id: variantId, companyId: input.companyId, onHand: { gte: n } }, data: { onHand: { decrement: n } } });
        if (took.count === 0) throw new MoveRefused('STOCK_CHANGED', CHANGED_AR);
      }
      for (const [variantId, n] of [...into].sort(byId)) {
        await tx.productVariant.update({ where: { id: variantId }, data: { onHand: { increment: n } } });
      }
    }
  }

  // 4) free, asked again: nothing the move took may be a piece an order holds (a delivery that committed between the reads)
  await assertNothingHeldWasTaken(tx, { companyId: input.companyId, storeId: input.storeId, fromProductId: input.fromProductId, toProductId: input.toProductId, placeId }, lines);

  const costIn = roundMinor(unitCost * units, input.minorUnit);
  return {
    moveId,
    units,
    costOut,
    costIn,
    unitCost,
    roundingGap: roundMinor(Math.abs(costOut - costIn), input.minorUnit),
    fromReturnBatch: drawn.fromReturnBatch,
    warehouseId: placeId,
    from: { id: state.from.id, name: state.from.name },
    to: { id: state.to.id, name: state.to.name },
    lines: lines.map(({ fromVariantId, toVariantId, fromLabel, toLabel, quantity }) => ({ fromVariantId, toVariantId, fromLabel, toLabel, quantity })),
  };
}

/** How long the preview may take — the whole read, and the wait for a connection. Its statements are the page reader's (~6 ms each when planned with their values, STK-9): this is a ceiling, not a budget. */
export const PREVIEW_READ = { timeout: 8_000, maxWait: 2_000 } as const;

/**
 * THE PREVIEW'S READS, AS A PAGE READS ITS NUMBERS (PR-3, BACKLOG STK-9): the very statements the move reads after its locks (`readMoveState`) in
 * ONE `REPEATABLE READ READ ONLY` transaction — the free pieces of the two products and of every colour come from ONE instant, so they add up, and
 * PostgreSQL itself refuses a write inside it — with each statement planned with its own values and without JIT (a cached generic plan is 50–100×
 * slower on the hoodie's ledger), none longer than `STATEMENT_TIMEOUT`. Nothing is locked and nothing is written: only the move takes the locks.
 */
export async function readMovePreview(client: Pick<typeof db, '$transaction'>, input: Parameters<typeof readMoveState>[1]): Promise<MoveState> {
  return client.$transaction(async (tx) => {
    await tx.$executeRawUnsafe(SNAPSHOT_START);
    await tx.$queryRaw`SELECT set_config('statement_timeout', ${STATEMENT_TIMEOUT}, true), set_config('plan_cache_mode', ${PLAN_CACHE_MODE}, true), set_config('jit', ${JIT_MODE}, true)`;
    return readMoveState(tx, input);
  }, PREVIEW_READ);
}

class Rollback extends Error {
  constructor(public readonly result: Omit<MoveResult, 'dryRun'>) {
    super('rollback');
  }
}

/** One transaction long enough for the locks and the reads; a timeout or a refusal rolls everything back. */
export const MOVE_TX_OPTIONS = { timeout: 30_000, maxWait: 10_000 } as const;

/**
 * THE MOVE IN ITS OWN TRANSACTION — or, with `dryRun`, the whole of it carried out and then rolled back, so the owner sees the
 * cost, the rounding and every refusal BEFORE the real press, from the very code that will write (never a second calculation).
 */
export async function runMove(client: Pick<typeof db, '$transaction'>, input: MoveInput, opts: { dryRun?: boolean } = {}): Promise<MoveResult> {
  try {
    const result = await client.$transaction(async (tx) => {
      // The transaction's FIRST statement, before any lock or read: every statement is planned with the values it runs with and without
      // JIT — the two settings the page's reader asks for (`stock-buckets-page.ts`, measured on the hoodie: 6 ms planned with the
      // values, 300–600 ms as a cached generic plan — BACKLOG STK-9). Local to this transaction (`true`): gone when it ends, so the
      // pooled connection the next request gets is untouched. No read-only snapshot here: this one writes, and it must read AFTER it
      // holds the product locks, never from an instant before them.
      await tx.$queryRaw`SELECT set_config('plan_cache_mode', ${PLAN_CACHE_MODE}, true), set_config('jit', ${JIT_MODE}, true)`;
      const done = await moveBetweenProducts(tx, input);
      if (opts.dryRun) throw new Rollback(done);
      return done;
    }, MOVE_TX_OPTIONS);
    return { ...result, dryRun: false };
  } catch (e) {
    if (e instanceof Rollback) return { ...e.result, dryRun: true };
    throw e;
  }
}
