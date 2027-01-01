import type { Prisma } from '@prisma/client';
import { holdingWhere } from '../reservation';
import { handedToCourier } from '../order-seal';
import { placesOf } from '../stock-places';
import { warehouseHolds } from '../warehouse-figures';
import { applyCounterOp } from '../stock-counter';
import { addOnUnitsBack, lineUnitsBack } from '../returning-units';
import { consumedCandidatesWhere, SALE_LINE } from '../stock-buckets';

/**
 * THE BACKFILL OF THE STOCK COUNTERS (step S24, 02-architecture §3.3, build plan S24) — what today's shelves say, as counter rows.
 *
 *   plan   = facts (what the database holds today) → rows of the counter + problems that stop it + notes that do not          `planBackfill`   pure
 *   facts  = read with the product's own rules (`placesOf`, `holdingWhere`, `handedToCourier`, `warehouseHolds`)            `readBackfillFacts`
 *   apply  = write the rows that do not exist yet through the one writer, each as RECEIPT → RESERVE → SHIP                      `applyBackfill`
 *   diff   = plan vs the counters as they stand — the acceptance gate, «zero differences»                                       `diffAgainstCounters`
 *
 * Per placed store and per product, per warehouse:
 *   available = today's free figure (`figureOf`: on hand − held by orders sourced from it − units a pending exit or transfer asked of it)
 *   reserved  = units held by orders NOT handed to the courier     shipped = units held by orders the courier has taken (`handedToCourier`: the handover press, 13/12)
 * so «الكل = available + reserved + shipped» is what the warehouse's batches hold, less what is pending (the one place the plan's «free figure» and its «الكل» differ; the report prints it).
 *
 * WHERE A HOLD IS COUNTED (`placeOfHold`): the warehouse its order ships from; before a shipment names one, the warehouse the shadow reserved it on (`reservedWarehouseId`: the
 * shelves do not know a place for such a hold, so it is the counter's own choice); with neither, the home below.
 *
 * UNITS THE BOOKS CONSUMED THAT ARE COMING BACK: a partial delivery consumes the whole parcel, while the counter keeps the refused units on `shipped` until the returns desk has them.
 * They are in nobody's hold, so `readBackfillFacts` adds them (`StoreFacts.owedBack`) — only as many as the orders' own events say are still shipped, never more than the parcel owes back.
 *
 * WHERE UNITS GO THAT NAME NO WAREHOUSE: the store's old-stock home (`warehouse_placements.oldStockWarehouseId`, the owner's 27/11 ruling) — batch rows with no
 * place, and units held by orders that name no warehouse. A store with units like that and no home has a PROBLEM, listed, and the run does not apply.
 * Units on the road between two warehouses are NOT counted (they are nowhere until they arrive; the ERP's arrival is a RECEIPT) — a note says how many.
 *
 * Several products may share one ERP item (twins) and several stores one warehouse: rows are summed by (warehouse, item, variant).
 * Reads only the product's own tables; selects no customer column. A store marked `isTest` never touches a counter and is left out.
 */

type Tx = Prisma.TransactionClient;

export type ProblemCode =
  | 'STORE_NOT_PLACED'
  | 'PRODUCT_NOT_LINKED'
  | 'VARIANT_NOT_LINKED'
  | 'UNPLACED_STOCK_NO_HOME'
  | 'UNSOURCED_HOLD_NO_HOME'
  | 'VARIANT_HOLD_UNASSIGNED'
  | 'HOLD_MISMATCH'
  | 'NEGATIVE_TOTAL'
  | 'VARIANT_TOTAL_DIFFERS';
export type NoteCode = 'IN_TRANSIT_NOT_COUNTED' | 'PENDING_CARVED_OUT' | 'VARIANT_PENDING_IGNORED' | 'TEST_STORE_LEFT_OUT' | 'UNSOURCED_HOLD_TO_HOME';

export interface Finding<C extends string> {
  code: C;
  storeId: string;
  productId?: string;
  variantId?: string;
  warehouseId?: string;
  units?: number;
  detail?: string;
}

/** units per warehouse id; '' = the units name no warehouse */
export type PerWarehouse = Record<string, number>;
export interface Holds {
  onShelf: PerWarehouse;
  offShelf: PerWarehouse;
}
export interface VariantFacts {
  variantId: string;
  label: string;
  erpVariantId: string | null;
  onHand: PerWarehouse;
  unplaced: number;
  inTransit: number;
  held: Holds;
}
export interface ProductFacts {
  productId: string;
  name: string;
  erpItemId: string | null;
  /** The product's own batches: on hand per warehouse, units with no place, units on the road. */
  onHand: PerWarehouse;
  unplaced: number;
  inTransit: number;
  /** Units a pending exit or a transfer waiting for approval has asked, per warehouse. */
  pending: PerWarehouse;
  held: Holds;
  /** Units held by lines of this product that carry no variant pieces. */
  heldWithoutVariant: number;
  variants: VariantFacts[];
}
export interface StoreFacts {
  storeId: string;
  name: string;
  isTest: boolean;
  placed: boolean;
  /** The warehouse all the old stock belongs to; null = not pressed. */
  home: string | null;
  products: ProductFacts[];
  /** Differences the reader found between its own split of the held units and `warehouseHolds` (the figure every screen shows): reported, never guessed. */
  mismatches?: Finding<ProblemCode>[];
  /** Units of consumed parcels on their way back that the orders' own counter events still hold on `shipped`, as counter rows. */
  owedBack?: { warehouseId: string; itemKey: string; variantKey: string; units: number }[];
}

export interface PlanRow {
  warehouseId: string;
  itemKey: string;
  variantKey: string;
  available: number;
  reserved: number;
  shipped: number;
  /** `<storeId>/<productId>[/<variantId>]` — who contributed (a twin or a second store adds to the same row). */
  from: string[];
}
export interface Plan {
  rows: PlanRow[];
  problems: Finding<ProblemCode>[];
  notes: Finding<NoteCode>[];
}

const sum = (m: PerWarehouse) => Object.values(m).reduce((a, b) => a + b, 0);
const rowKey = (r: { warehouseId: string; itemKey: string; variantKey: string }) => `${r.warehouseId}\u0000${r.itemKey}\u0000${r.variantKey}`;

export function planBackfill(stores: readonly StoreFacts[]): Plan {
  const rows = new Map<string, PlanRow>();
  const problems: Finding<ProblemCode>[] = [];
  const notes: Finding<NoteCode>[] = [];
  const add = (r: { warehouseId: string; itemKey: string; variantKey: string; available: number; reserved: number; shipped: number }, from: string) => {
    const k = rowKey(r);
    const cur = rows.get(k) ?? { warehouseId: r.warehouseId, itemKey: r.itemKey, variantKey: r.variantKey, available: 0, reserved: 0, shipped: 0, from: [] };
    cur.available += r.available;
    cur.reserved += r.reserved;
    cur.shipped += r.shipped;
    cur.from.push(from);
    rows.set(k, cur);
  };

  for (const s of stores) {
    problems.push(...(s.mismatches ?? []));
    if (s.isTest) {
      notes.push({ code: 'TEST_STORE_LEFT_OUT', storeId: s.storeId });
      continue;
    }
    if (!s.placed) {
      problems.push({ code: 'STORE_NOT_PLACED', storeId: s.storeId, detail: s.name });
      continue;
    }
    for (const o of s.owedBack ?? []) add({ warehouseId: o.warehouseId, itemKey: o.itemKey, variantKey: o.variantKey, available: 0, reserved: 0, shipped: o.units }, `${s.storeId}/coming-back`);
    for (const p of s.products) {
      const where = (w: string) => (w === '' ? s.home : w);
      /** One product (or one variant) → its rows, one per warehouse. Returns false when it had units it could not place. */
      const spread = (
        item: { itemKey: string; variantKey: string; from: string; variantId?: string },
        facts: { onHand: PerWarehouse; unplaced: number; held: Holds; pending: PerWarehouse }
      ) => {
        const at = (what: PerWarehouse, w: string) => what[w] ?? 0;
        const names = new Set<string>([...Object.keys(facts.onHand), ...Object.keys(facts.pending), ...Object.keys(facts.held.onShelf), ...Object.keys(facts.held.offShelf)]);
        const target = new Map<string, { onHand: number; reserved: number; shipped: number; pending: number }>();
        const slot = (w: string) => {
          let t = target.get(w);
          if (!t) target.set(w, (t = { onHand: 0, reserved: 0, shipped: 0, pending: 0 }));
          return t;
        };
        for (const n of names) {
          const w = where(n);
          if (w === null) continue; // handled below with a problem
          const t = slot(w);
          t.onHand += at(facts.onHand, n);
          t.reserved += at(facts.held.onShelf, n);
          t.shipped += at(facts.held.offShelf, n);
          t.pending += at(facts.pending, n);
        }
        if (s.home === null) {
          const unsourced = at(facts.held.onShelf, '') + at(facts.held.offShelf, '');
          if (facts.unplaced !== 0) problems.push({ code: 'UNPLACED_STOCK_NO_HOME', storeId: s.storeId, productId: p.productId, variantId: item.variantId, units: facts.unplaced });
          if (unsourced !== 0) problems.push({ code: 'UNSOURCED_HOLD_NO_HOME', storeId: s.storeId, productId: p.productId, variantId: item.variantId, units: unsourced });
        } else {
          if (facts.unplaced !== 0) slot(s.home).onHand += facts.unplaced;
          // Confirmed orders not yet on a shipment name no warehouse: they are charged to the home, whatever shelf the goods really stand on. Said, so S26's warehouse choice is read with it in mind.
          const unsourced = at(facts.held.onShelf, '') + at(facts.held.offShelf, '');
          if (unsourced !== 0) notes.push({ code: 'UNSOURCED_HOLD_TO_HOME', storeId: s.storeId, productId: p.productId, variantId: item.variantId, warehouseId: s.home, units: unsourced });
        }
        for (const [w, t] of target) {
          if (t.onHand === 0 && t.reserved === 0 && t.shipped === 0 && t.pending === 0) continue;
          const available = t.onHand - t.reserved - t.shipped - t.pending;
          if (t.onHand - t.pending < 0) problems.push({ code: 'NEGATIVE_TOTAL', storeId: s.storeId, productId: p.productId, variantId: item.variantId, warehouseId: w, units: t.onHand - t.pending });
          if (t.pending !== 0) notes.push({ code: 'PENDING_CARVED_OUT', storeId: s.storeId, productId: p.productId, variantId: item.variantId, warehouseId: w, units: t.pending });
          add({ warehouseId: w, itemKey: item.itemKey, variantKey: item.variantKey, available, reserved: t.reserved, shipped: t.shipped }, item.from);
        }
      };
      const usesVariants = p.variants.length > 0;
      const anyUnits = (m: PerWarehouse) => sum(m) !== 0;
      const hasStuff =
        anyUnits(p.onHand) || p.unplaced !== 0 || anyUnits(p.pending) || anyUnits(p.held.onShelf) || anyUnits(p.held.offShelf) || p.variants.some((v) => anyUnits(v.onHand) || v.unplaced !== 0 || anyUnits(v.held.onShelf) || anyUnits(v.held.offShelf));
      if (!hasStuff) continue;
      if (p.inTransit !== 0) notes.push({ code: 'IN_TRANSIT_NOT_COUNTED', storeId: s.storeId, productId: p.productId, units: p.inTransit });
      if (!p.erpItemId) {
        problems.push({ code: 'PRODUCT_NOT_LINKED', storeId: s.storeId, productId: p.productId, detail: p.name });
        continue;
      }
      if (!usesVariants) {
        spread({ itemKey: p.erpItemId, variantKey: '', from: `${s.storeId}/${p.productId}` }, { onHand: p.onHand, unplaced: p.unplaced, held: p.held, pending: p.pending });
        continue;
      }
      if (p.heldWithoutVariant !== 0) problems.push({ code: 'VARIANT_HOLD_UNASSIGNED', storeId: s.storeId, productId: p.productId, units: p.heldWithoutVariant });
      if (anyUnits(p.pending)) notes.push({ code: 'VARIANT_PENDING_IGNORED', storeId: s.storeId, productId: p.productId, units: sum(p.pending) });
      let variantUnits = 0;
      for (const v of p.variants) {
        variantUnits += sum(v.onHand) + v.unplaced;
        if (v.inTransit !== 0) notes.push({ code: 'IN_TRANSIT_NOT_COUNTED', storeId: s.storeId, productId: p.productId, variantId: v.variantId, units: v.inTransit });
        const vHas = anyUnits(v.onHand) || v.unplaced !== 0 || anyUnits(v.held.onShelf) || anyUnits(v.held.offShelf);
        if (!vHas) continue;
        if (!v.erpVariantId) {
          problems.push({ code: 'VARIANT_NOT_LINKED', storeId: s.storeId, productId: p.productId, variantId: v.variantId, detail: v.label });
          continue;
        }
        spread({ itemKey: p.erpItemId, variantKey: v.erpVariantId, from: `${s.storeId}/${p.productId}/${v.variantId}`, variantId: v.variantId }, { onHand: v.onHand, unplaced: v.unplaced, held: v.held, pending: {} });
      }
      const productUnits = sum(p.onHand) + p.unplaced;
      if (variantUnits !== productUnits) problems.push({ code: 'VARIANT_TOTAL_DIFFERS', storeId: s.storeId, productId: p.productId, units: variantUnits - productUnits, detail: `${variantUnits} / ${productUnits}` });
    }
  }
  const out = [...rows.values()].sort((a, b) => rowKey(a).localeCompare(rowKey(b)));
  return { rows: out, problems, notes };
}

// ───────────────────────── reading the facts ─────────────────────────

const add = (m: PerWarehouse, w: string | null | undefined, n: number) => {
  if (n === 0) return;
  const k = w ?? '';
  m[k] = (m[k] ?? 0) + n;
};

export interface Scope {
  companyId: string;
  countryId?: string | null;
}

/** The warehouse a hold is counted in: the one its order ships from, else the one the shadow reserved it on (a real one of the store's country — never «none», never a stale id), else unknown (null = the home). */
export const placeOfHold = (sourceWarehouseId: string | null, reservedWarehouseId: string | null, real: ReadonlySet<string>): string | null =>
  sourceWarehouseId ?? (reservedWarehouseId && real.has(reservedWarehouseId) ? reservedWarehouseId : null);

/** A line (or add-on) of a parcel the books consumed that is on its way back, and how many of its units are owed. */
export interface ComingBackLine {
  orderId: string;
  orderNumber: string;
  sourceWarehouseId: string | null;
  lineId: string;
  kind: 'LINE' | 'ADDON';
  productId: string;
  back: number;
}

/**
 * The consumed parcels of one store that are on their way back — the stock buckets' own question (`consumedCandidatesWhere`, the ledger's SALE line, and `returning-units` for how many): a
 * partial delivery's refused units, or a delivery that was undone. No receipt yet and nothing held.
 */
export async function readComingBack(tx: Tx, p: { companyId: string; storeId: string; orderIds?: readonly string[] }): Promise<ComingBackLine[]> {
  const orders = await tx.order.findMany({
    where: { ...consumedCandidatesWhere({ companyId: p.companyId, storeId: p.storeId }), ...(p.orderIds ? { id: { in: [...p.orderIds] } } : {}) },
    select: {
      id: true,
      orderNumber: true,
      sourceWarehouseId: true,
      items: { select: { id: true, productId: true, quantity: true, freeQuantity: true, deliveredQty: true }, orderBy: { id: 'asc' } },
      addOns: { select: { id: true, productId: true, quantity: true }, orderBy: { id: 'asc' } },
    },
    orderBy: { id: 'asc' },
  });
  const out: ComingBackLine[] = [];
  for (let i = 0; i < orders.length; i += 1000) {
    const part = orders.slice(i, i + 1000);
    const productIds = [...new Set(part.flatMap((o) => [...o.items, ...o.addOns].map((l) => l.productId)))];
    const sales = await tx.inventoryMovement.findMany({
      where: { companyId: p.companyId, type: SALE_LINE, productId: { in: productIds }, referenceId: { in: part.map((o) => o.id) } },
      select: { referenceId: true, productId: true },
    });
    const sold = new Set(sales.map((m) => `${m.referenceId}|${m.productId}`));
    for (const o of part) {
      const base = { orderId: o.id, orderNumber: o.orderNumber, sourceWarehouseId: o.sourceWarehouseId };
      const lines: ComingBackLine[] = [
        ...o.items.map((l) => ({ ...base, lineId: l.id, kind: 'LINE' as const, productId: l.productId, back: lineUnitsBack(l) })),
        ...o.addOns.map((a) => ({ ...base, lineId: a.id, kind: 'ADDON' as const, productId: a.productId, back: addOnUnitsBack(o.items, a) })),
      ];
      out.push(...lines.filter((l) => l.back > 0 && sold.has(`${o.id}|${l.productId}`)));
    }
  }
  return out;
}

/** What the counters still hold of those units on `shipped`, by the orders' own events, never more than is owed. A parcel the counters never followed has no events and adds nothing. */
async function readOwedBack(tx: Tx, companyId: string, storeId: string): Promise<NonNullable<StoreFacts['owedBack']>> {
  const lines = await readComingBack(tx, { companyId, storeId });
  if (lines.length === 0) return [];
  const rows = await tx.$queryRaw<{ order_item_id: string; warehouse_id: string; item_key: string; variant_key: string; shipped: number }[]>`
    SELECT "order_item_id", "warehouse_id", "item_key", "variant_key", SUM("d_shipped")::int AS shipped
    FROM "stock_counter_events"
    WHERE "company_id" = ${companyId} AND "order_id" = ANY(${[...new Set(lines.map((l) => l.orderId))]}) AND "order_item_id" = ANY(${lines.map((l) => l.lineId)})
    GROUP BY "order_item_id", "warehouse_id", "item_key", "variant_key"
    HAVING SUM("d_shipped") > 0
    ORDER BY "order_item_id", "warehouse_id", "item_key", "variant_key"`;
  const left = new Map(lines.map((l) => [l.lineId, l.back]));
  const out: NonNullable<StoreFacts['owedBack']> = [];
  for (const r of rows) {
    const units = Math.min(r.shipped, left.get(r.order_item_id) ?? 0);
    if (units <= 0) continue;
    left.set(r.order_item_id, (left.get(r.order_item_id) ?? 0) - units);
    out.push({ warehouseId: r.warehouse_id, itemKey: r.item_key, variantKey: r.variant_key, units });
  }
  return out;
}

/** Every store of the scope with what its shelves and its open orders hold today. Reads only; no customer column is selected. */
export async function readBackfillFacts(tx: Tx, scope: Scope): Promise<StoreFacts[]> {
  const stores = await tx.store.findMany({
    where: { companyId: scope.companyId, ...(scope.countryId ? { countryId: scope.countryId } : {}) },
    select: { id: true, name: true, isTest: true, countryId: true },
    orderBy: { id: 'asc' },
  });
  const warehouses = await tx.warehouse.findMany({ where: { companyId: scope.companyId }, select: { id: true, countryId: true }, orderBy: { id: 'asc' } });
  const warehouseIds = warehouses.map((w) => w.id);
  const out: StoreFacts[] = [];
  for (const store of stores) {
    const placement = await tx.warehousePlacement.findUnique({ where: { storeId: store.id }, select: { oldStockWarehouseId: true } });
    const facts: StoreFacts = { storeId: store.id, name: store.name, isTest: store.isTest, placed: !!placement, home: placement?.oldStockWarehouseId ?? null, products: [] };
    out.push(facts);
    if (store.isTest || !placement) continue;
    const products = await tx.product.findMany({
      where: { companyId: scope.companyId, storeId: store.id },
      select: { id: true, name: true, erpItemId: true, variants: { select: { id: true, label: true, erpVariantId: true }, orderBy: { id: 'asc' } } },
      orderBy: { id: 'asc' },
    });
    if (products.length === 0) continue;
    const productIds = products.map((p) => p.id);
    const [batchRows, holds, variantStockRows] = await Promise.all([
      tx.productionBatch.findMany({
        // an emptied batch adds nothing to any figure: leave it out of the read
        where: { companyId: scope.companyId, productId: { in: productIds }, quantityRemaining: { not: 0 } },
        select: { productId: true, quantityRemaining: true, warehouseId: true, inTransitTransferId: true },
      }),
      warehouseHolds(tx, { companyId: scope.companyId, storeId: store.id, warehouseIds, productIds }),
      tx.productVariantStock.findMany({
        where: { companyId: scope.companyId, variant: { productId: { in: productIds } }, onHand: { not: 0 } },
        select: { variantId: true, warehouseId: true, onHand: true, inTransitTransferId: true },
      }),
    ]);

    const batches = new Map<string, typeof batchRows>();
    for (const b of batchRows) batches.set(b.productId, [...(batches.get(b.productId) ?? []), b]);
    const variantStock = new Map<string, typeof variantStockRows>();
    for (const r of variantStockRows) variantStock.set(r.variantId, [...(variantStock.get(r.variantId) ?? []), r]);

    // Held units, split by whether the order has left the shelf, per product and per sourcing warehouse ('' = names none); per line for the variants.
    const held = new Map<string, Holds>();
    const heldOf = (productId: string) => {
      let h = held.get(productId);
      if (!h) held.set(productId, (h = { onShelf: {}, offShelf: {} }));
      return h;
    };
    const lineHolds = new Map<string, { productId: string; warehouseId: string; reserved: number; off: boolean }>();
    const all = holdingWhere({ companyId: scope.companyId, productId: { in: productIds }, storeId: store.id });
    // THE PLAN ASKS THE COURIER'S QUESTION (PR-6 of the stock buckets, 15/12): «shipped» (`مشحون`) on the counter begins at the HANDOVER press «إغلاق الشحنة — سُلّمت للشركة», not at the
    // waybill — exactly the question the live counters' writer (`shadow-shelf.ts`, `handedToCourierWhere`) asks, so the plan and the counters it is compared with (`compare-counters`)
    // agree. (Until PR-6 both asked the legacy `offTheShelfWhere`: waybill printed or shipped; they moved to the new stamp TOGETHER, in this PR.) The orders are read ONCE, with the three
    // facts the question needs, and split IN CODE by `handedToCourier` — the predicate `a-handed-over-parcel-reads-the-same-in-code-and-in-the-query.test.ts` proves equal to
    // `handedToCourierWhere` on every combination. Not a `NOT (handedToCourierWhere)` query: its `shippingBatch` relation term is `… IN (SELECT …)`, and `NOT` of that is NULL — not
    // true — for an order on no batch, which would silently drop every unbatched order from the «on the shelf» side.
    const orderFacts = { sourceWarehouseId: true, shippedAt: true, shippingStatus: true, shippingBatch: { select: { status: true } } } as const;
    const handed = (o: { shippedAt: Date | null; shippingStatus: string; shippingBatch: { status: string } | null }) =>
      handedToCourier({ shippingStatus: o.shippingStatus, shippedAt: o.shippedAt, batchStatus: o.shippingBatch?.status ?? null });
    const real = new Set(warehouses.filter((w) => w.countryId === store.countryId).map((w) => w.id));
    // what the ORDERS say (the shipment's warehouse alone), for the check against `warehouseHolds` below: a place only the shadow named is not a place the shelves know
    const sourced = new Map<string, PerWarehouse>();
    const sourcedOf = (productId: string) => {
      let m = sourced.get(productId);
      if (!m) sourced.set(productId, (m = {}));
      return m;
    };
    const hasVariants = new Set(products.filter((p) => p.variants.length > 0).map((p) => p.id));
    const withoutVariant = new Map<string, number>();
    {
      const [lines, addOns] = await Promise.all([
        tx.orderItem.findMany({ where: all, select: { id: true, productId: true, reservedQty: true, reservedWarehouseId: true, order: { select: orderFacts } } }),
        tx.orderAddOn.findMany({ where: all, select: { productId: true, reservedQty: true, reservedWarehouseId: true, order: { select: orderFacts } } }),
      ]);
      for (const l of lines) {
        const off_ = handed(l.order);
        const place = placeOfHold(l.order.sourceWarehouseId, l.reservedWarehouseId, real);
        add(off_ ? heldOf(l.productId).offShelf : heldOf(l.productId).onShelf, place, l.reservedQty);
        add(sourcedOf(l.productId), l.order.sourceWarehouseId, l.reservedQty);
        lineHolds.set(l.id, { productId: l.productId, warehouseId: place ?? '', reserved: l.reservedQty, off: off_ });
      }
      for (const a of addOns) {
        const off_ = handed(a.order);
        add(off_ ? heldOf(a.productId).offShelf : heldOf(a.productId).onShelf, placeOfHold(a.order.sourceWarehouseId, a.reservedWarehouseId, real), a.reservedQty);
        add(sourcedOf(a.productId), a.order.sourceWarehouseId, a.reservedQty);
        // An add-on carries no variant: on a product with variants its units cannot be put on any variant row.
        if (hasVariants.has(a.productId) && a.reservedQty > 0) withoutVariant.set(a.productId, (withoutVariant.get(a.productId) ?? 0) + a.reservedQty);
      }
    }
    // The variants' share: the pieces of every held line, per variant. A line whose pieces do not add up to what it holds cannot be told apart.
    const variantHeld = new Map<string, Holds>();
    const lineIds = [...lineHolds.keys()];
    const pieces = new Map<string, { variantId: string | null; n: number }[]>();
    for (let i = 0; i < lineIds.length; i += 500) {
      const rows = await tx.orderItemVariant.findMany({
        where: { orderItemId: { in: lineIds.slice(i, i + 500) } },
        select: { orderItemId: true, variantId: true, quantity: true, freeQuantity: true },
      });
      for (const r of rows) pieces.set(r.orderItemId, [...(pieces.get(r.orderItemId) ?? []), { variantId: r.variantId, n: r.quantity + r.freeQuantity }]);
    }
    for (const [lineId, l] of lineHolds) {
      if (!hasVariants.has(l.productId)) continue;
      const mine = pieces.get(lineId) ?? [];
      const total = mine.reduce((a, b) => a + b.n, 0);
      if (total !== l.reserved || mine.some((m) => !m.variantId)) {
        withoutVariant.set(l.productId, (withoutVariant.get(l.productId) ?? 0) + l.reserved);
        continue;
      }
      for (const m of mine) {
        let h = variantHeld.get(m.variantId!);
        if (!h) variantHeld.set(m.variantId!, (h = { onShelf: {}, offShelf: {} }));
        add(l.off ? h.offShelf : h.onShelf, l.warehouseId, m.n);
      }
    }

    for (const p of products) {
      const mine = batches.get(p.id) ?? [];
      const places = placesOf(mine);
      const onHand: PerWarehouse = {};
      for (const w of places.warehouses) onHand[w.id] = w.onHand;
      const pending: PerWarehouse = {};
      for (const [w, perProduct] of holds) {
        const n = perProduct.get(p.id)?.pending ?? 0;
        if (n) pending[w] = n;
      }
      const h = held.get(p.id) ?? { onShelf: {}, offShelf: {} };
      const vs: VariantFacts[] = p.variants.map((v) => {
        const rows = variantStock.get(v.id) ?? [];
        const vh = variantHeld.get(v.id) ?? { onShelf: {}, offShelf: {} };
        const vOn: PerWarehouse = {};
        let unplaced = 0;
        let inTransit = 0;
        for (const r of rows) {
          if (r.warehouseId) add(vOn, r.warehouseId, r.onHand);
          else if (r.inTransitTransferId) inTransit += r.onHand;
          else unplaced += r.onHand;
        }
        return { variantId: v.id, label: v.label, erpVariantId: v.erpVariantId, onHand: vOn, unplaced, inTransit, held: vh };
      });
      facts.products.push({
        productId: p.id,
        name: p.name,
        erpItemId: p.erpItemId,
        onHand,
        unplaced: places.unplaced,
        inTransit: places.inTransit,
        pending,
        held: h,
        heldWithoutVariant: withoutVariant.get(p.id) ?? 0,
        variants: vs,
      });
    }
    // The per-warehouse holds my split must agree with `warehouseHolds` (the figure every screen shows): a difference is a finding, not a guess.
    for (const p of facts.products) {
      for (const [w, perProduct] of holds) {
        const mine = sourced.get(p.productId)?.[w] ?? 0;
        const theirs = perProduct.get(p.productId)?.reserved ?? 0;
        if (mine !== theirs) (facts.mismatches ??= []).push({ code: 'HOLD_MISMATCH', storeId: store.id, productId: p.productId, warehouseId: w, units: mine - theirs });
      }
    }
    const owedBack = await readOwedBack(tx, scope.companyId, store.id);
    if (owedBack.length) facts.owedBack = owedBack;
  }
  return out;
}

// ───────────────────────── applying and comparing ─────────────────────────

export interface ApplyReport {
  written: number;
  alreadyThere: number;
  /** rows that already exist and differ from the plan: never changed here, shown by `compare-counters` */
  differing: number;
}

/** The three steps that bring a row from nothing to (available, reserved, shipped), as `RECEIPT → RESERVE → SHIP`. */
export function stepsFor(r: Pick<PlanRow, 'available' | 'reserved' | 'shipped'>): { op: 'RECEIPT' | 'RESERVE' | 'SHIP'; qty: number }[] {
  const all = r.available + r.reserved + r.shipped;
  const held = r.reserved + r.shipped;
  const steps: { op: 'RECEIPT' | 'RESERVE' | 'SHIP'; qty: number }[] = [];
  if (all > 0) steps.push({ op: 'RECEIPT', qty: all });
  if (held > 0) steps.push({ op: 'RESERVE', qty: held });
  if (r.shipped > 0) steps.push({ op: 'SHIP', qty: r.shipped });
  return steps;
}

/**
 * Write the rows that do not exist yet. A row that exists is NEVER touched (a second run changes nothing; a row someone already moved is for `compare-counters` to show).
 * Event keys are `backfill:<run>:<row>`. No outbox row is written: the ERP reads the counters through the counters door and reconciles; a flood of
 * `stock.reserved` for orders that were reserved long ago would tell it nothing.
 */
export async function applyBackfill(tx: Tx, companyId: string, run: string, plan: Plan): Promise<ApplyReport> {
  if (plan.problems.length > 0) throw new Error(`the plan has ${plan.problems.length} open problem(s): nothing is written until they are solved`);
  const report: ApplyReport = { written: 0, alreadyThere: 0, differing: 0 };
  const existing = await tx.stockCounter.findMany({ where: { companyId }, select: { warehouseId: true, itemKey: true, variantKey: true, available: true, reserved: true, shipped: true } });
  const have = new Map(existing.map((r) => [rowKey(r), r]));
  for (const [i, r] of plan.rows.entries()) {
    const cur = have.get(rowKey(r));
    if (cur) {
      report.alreadyThere++;
      if (cur.available !== r.available || cur.reserved !== r.reserved || cur.shipped !== r.shipped) report.differing++;
      continue;
    }
    const steps = stepsFor(r);
    if (steps.length === 0) continue; // a row of nothing is not written
    const res = await applyCounterOp(tx, {
      companyId,
      key: `backfill:${run}:${i}`,
      source: 'BACKFILL',
      allowNegative: true,
      steps: steps.map((s) => ({ ...s, warehouseId: r.warehouseId, itemKey: r.itemKey, variantKey: r.variantKey })),
    });
    if (!res.ok) throw new Error(`backfill refused at row ${i} (${r.warehouseId}/${r.itemKey}/${r.variantKey}): ${res.code}`);
    if (res.replay) throw new Error(`the run label \`${run}\` was used before (row ${i}): give this run a new --run label`);
    report.written++;
  }
  return report;
}

export interface Difference {
  kind: 'MISSING' | 'DIFFERS' | 'UNEXPECTED';
  warehouseId: string;
  itemKey: string;
  variantKey: string;
  plan?: { available: number; reserved: number; shipped: number };
  counter?: { available: number; reserved: number; shipped: number };
}

/**
 * The gate: the plan, recomputed from today's shelves, against the counters as they stand. Empty = they agree.
 * `warehouseIds` narrows the counters it reads to those warehouses (a plan of ONE country is compared with that country's warehouses, not with another country's counters, which it
 * would otherwise call «UNEXPECTED»). Left out: every counter of the company, as before.
 */
export async function diffAgainstCounters(tx: Tx, companyId: string, plan: Plan, warehouseIds?: readonly string[]): Promise<Difference[]> {
  const existing = await tx.stockCounter.findMany({ where: { companyId, ...(warehouseIds ? { warehouseId: { in: [...warehouseIds] } } : {}) }, select: { warehouseId: true, itemKey: true, variantKey: true, available: true, reserved: true, shipped: true } });
  const counters = new Map(existing.map((r) => [rowKey(r), r]));
  const out: Difference[] = [];
  const planned = new Set<string>();
  for (const r of plan.rows) {
    const k = rowKey(r);
    planned.add(k);
    const c = counters.get(k);
    const p = { available: r.available, reserved: r.reserved, shipped: r.shipped };
    if (!c) {
      if (p.available !== 0 || p.reserved !== 0 || p.shipped !== 0) out.push({ kind: 'MISSING', warehouseId: r.warehouseId, itemKey: r.itemKey, variantKey: r.variantKey, plan: p });
    } else if (c.available !== p.available || c.reserved !== p.reserved || c.shipped !== p.shipped) {
      out.push({ kind: 'DIFFERS', warehouseId: r.warehouseId, itemKey: r.itemKey, variantKey: r.variantKey, plan: p, counter: { available: c.available, reserved: c.reserved, shipped: c.shipped } });
    }
  }
  for (const [k, c] of counters) {
    if (planned.has(k) || (c.available === 0 && c.reserved === 0 && c.shipped === 0)) continue;
    out.push({ kind: 'UNEXPECTED', warehouseId: c.warehouseId, itemKey: c.itemKey, variantKey: c.variantKey, counter: { available: c.available, reserved: c.reserved, shipped: c.shipped } });
  }
  return out.sort((a, b) => rowKey(a).localeCompare(rowKey(b)));
}
