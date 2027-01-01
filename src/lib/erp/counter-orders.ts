import type { Prisma } from '@prisma/client';
import { handedToCourier } from '../order-seal';
import { holdingWhere } from '../reservation';
import { applyCounterOp, type CounterStepInput } from '../stock-counter';
import type { CounterOp } from '../stock-counter-core';
import { placeOfHold, readComingBack, type Plan } from './backfill';

/**
 * WHAT EACH ORDER LINE SHOULD HOLD ON THE COUNTERS, AND HOW TO BRING ITS EVENTS THERE.
 *
 * Every follower of the shadow (`shadowShelf`, `shadowDeliver`, `shadowReturn`, the release in `shadow.ts`) moves only what the ORDER'S OWN EVENTS say the counter holds for it. The first fill of a
 * country wrote its orders as one sum per row, naming none, so an order that was already on the road when the counters started moved nothing the day it was delivered or came back: the
 * counter kept its units for ever and the comparison with the shelves grew by every such order. Here the sum is replaced by the orders themselves:
 *
 *   · `readLineTargets`   what today's shelves and orders say every line should hold, and where (the plan's own rules: `holdingWhere`, `handedToCourier`, `placeOfHold`, `readComingBack`);
 *   · `readLineEvents`    what the events of those lines add up to now;
 *   · `stepsBetween`      the ops from one to the other. Pure;
 *   · `attributeOrders`   «جهّز العدّاد» (the country is OFF): every row is brought to the plan with each order's units written in the order's own name. It also puts right a row that had already
 *                         drifted. Source BACKFILL: nothing is told to the ERP. No order is changed but for the line's `reserved_warehouse_id`, the shadow's own column.
 *
 * The hourly catch-up of a watched country (`counter-catchup.ts`) uses the same three readers.
 */

type Tx = Prisma.TransactionClient;

export interface CounterPlace {
  warehouseId: string;
  itemKey: string;
  variantKey: string;
}
export interface Held {
  reserved: number;
  shipped: number;
}
export interface LineTarget {
  orderId: string;
  orderNumber: string;
  storeId: string;
  lineId: string;
  kind: 'LINE' | 'ADDON';
  productId: string;
  /** true: the shelves still hold these units for the order. false: the books consumed them and the refused ones are on their way back. */
  holds: boolean;
  /** what `reserved_warehouse_id` says now */
  named: string | null;
  /** null = it cannot be put on a counter row (no linked item, pieces that do not add up, no warehouse): the plan reports those as problems */
  rows: (CounterPlace & Held)[] | null;
}
export interface LineEvents extends CounterPlace, Held {
  orderId: string;
  lineId: string;
}

export const placeKey = (r: CounterPlace) => `${r.warehouseId}\u0000${r.itemKey}\u0000${r.variantKey}`;

interface Piece {
  variantId: string | null;
  units: number;
  variantKey: string | null;
}

/** What every order line of the country should hold on the counters. `orderIds` narrows it to those orders. Reads only; no customer column. */
export async function readLineTargets(tx: Tx, p: { companyId: string; countryId: string; orderIds?: readonly string[] }): Promise<LineTarget[]> {
  const { companyId, countryId } = p;
  const real = new Set((await tx.warehouse.findMany({ where: { companyId, countryId }, select: { id: true } })).map((w) => w.id));
  const stores = await tx.store.findMany({
    where: { companyId, countryId, isTest: false },
    select: { id: true, warehousePlacement: { select: { oldStockWarehouseId: true } } },
    orderBy: { id: 'asc' },
  });
  const out: LineTarget[] = [];
  for (const store of stores) {
    if (!store.warehousePlacement) continue; // not placed in warehouses: the plan says so as a problem
    const home = store.warehousePlacement.oldStockWarehouseId;
    const products = await tx.product.findMany({ where: { companyId, storeId: store.id }, select: { id: true, erpItemId: true, _count: { select: { variants: true } } } });
    if (products.length === 0) continue;
    const productOf = new Map(products.map((x) => [x.id, { itemKey: x.erpItemId, hasVariants: x._count.variants > 0 }]));

    const holding = holdingWhere({ companyId, productId: { in: products.map((x) => x.id) }, storeId: store.id, ...(p.orderIds ? { orderId: { in: [...p.orderIds] } } : {}) });
    const order = { select: { orderNumber: true, sourceWarehouseId: true, shippedAt: true, shippingStatus: true, shippingBatch: { select: { status: true } } } } as const;
    const lines = await tx.orderItem.findMany({ where: holding, select: { id: true, orderId: true, productId: true, reservedQty: true, reservedWarehouseId: true, order }, orderBy: { id: 'asc' } });
    const addOns = await tx.orderAddOn.findMany({ where: holding, select: { id: true, orderId: true, productId: true, reservedQty: true, reservedWarehouseId: true, order }, orderBy: { id: 'asc' } });
    const back = await readComingBack(tx, { companyId, storeId: store.id, orderIds: p.orderIds });

    const withPieces = [...lines.filter((l) => productOf.get(l.productId)?.hasVariants).map((l) => l.id), ...back.filter((l) => l.kind === 'LINE' && productOf.get(l.productId)?.hasVariants).map((l) => l.lineId)];
    const pieces = await readPieces(tx, withPieces);

    const place = (productId: string, warehouse: string | null, units: number, exact: boolean, lineId: string): CounterPlaceUnits[] | null => {
      const product = productOf.get(productId);
      const w = warehouse ?? home;
      if (!product?.itemKey || !w || !real.has(w)) return null;
      if (!product.hasVariants) return [{ warehouseId: w, itemKey: product.itemKey, variantKey: '', units }];
      const mine = pieces.get(lineId) ?? [];
      if (mine.some((x) => !x.variantKey)) return null;
      if (exact && mine.reduce((a, x) => a + x.units, 0) !== units) return null;
      // the units that come back are the line's first pieces — the order `restoreVariants` puts them back in
      let left = units;
      const perVariant = new Map<string, number>();
      for (const x of mine) {
        const q = Math.min(left, x.units);
        if (q <= 0) continue;
        perVariant.set(x.variantKey!, (perVariant.get(x.variantKey!) ?? 0) + q);
        left -= q;
      }
      if (left > 0) return null;
      return [...perVariant].map(([variantKey, n]) => ({ warehouseId: w, itemKey: product.itemKey!, variantKey, units: n }));
    };

    for (const [kind, list] of [['LINE', lines], ['ADDON', addOns]] as const) {
      for (const l of list) {
        const off = handedToCourier({ shippingStatus: l.order.shippingStatus, shippedAt: l.order.shippedAt, batchStatus: l.order.shippingBatch?.status ?? null });
        const at = place(l.productId, placeOfHold(l.order.sourceWarehouseId, l.reservedWarehouseId, real), l.reservedQty, true, l.id);
        out.push({
          orderId: l.orderId, orderNumber: l.order.orderNumber, storeId: store.id, lineId: l.id, kind, productId: l.productId, holds: true, named: l.reservedWarehouseId,
          rows: at && at.map(({ units, ...r }) => ({ ...r, reserved: off ? 0 : units, shipped: off ? units : 0 })),
        });
      }
    }
    for (const l of back) {
      const at = place(l.productId, l.sourceWarehouseId, l.back, false, l.lineId);
      out.push({
        orderId: l.orderId, orderNumber: l.orderNumber, storeId: store.id, lineId: l.lineId, kind: l.kind, productId: l.productId, holds: false, named: null,
        rows: at && at.map(({ units, ...r }) => ({ ...r, reserved: 0, shipped: units })),
      });
    }
  }
  return out;
}
type CounterPlaceUnits = CounterPlace & { units: number };

async function readPieces(tx: Tx, lineIds: readonly string[]): Promise<Map<string, Piece[]>> {
  const out = new Map<string, Piece[]>();
  for (let i = 0; i < lineIds.length; i += 500) {
    const rows = await tx.orderItemVariant.findMany({
      where: { orderItemId: { in: lineIds.slice(i, i + 500) } },
      select: { orderItemId: true, variantId: true, quantity: true, freeQuantity: true, variant: { select: { erpVariantId: true } } },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    });
    for (const r of rows) out.set(r.orderItemId, [...(out.get(r.orderItemId) ?? []), { variantId: r.variantId, units: r.quantity + r.freeQuantity, variantKey: r.variant?.erpVariantId ?? null }]);
  }
  return out;
}

/** What the counters hold for the country's order lines, by their own events (lines that add up to nothing are left out). `orderIds` narrows it. */
export async function readLineEvents(tx: Tx, p: { companyId: string; countryId: string; orderIds?: readonly string[] }): Promise<LineEvents[]> {
  const ids = p.orderIds ? [...p.orderIds] : null;
  const rows = await tx.$queryRaw<{ order_id: string; order_item_id: string; warehouse_id: string; item_key: string; variant_key: string; reserved: number; shipped: number }[]>`
    SELECT e."order_id", e."order_item_id", e."warehouse_id", e."item_key", e."variant_key", SUM(e."d_reserved")::int AS reserved, SUM(e."d_shipped")::int AS shipped
    FROM "stock_counter_events" e
    JOIN "orders" o ON o."id" = e."order_id"
    JOIN "stores" s ON s."id" = o."storeId"
    WHERE e."company_id" = ${p.companyId} AND e."order_id" IS NOT NULL AND e."order_item_id" IS NOT NULL AND s."countryId" = ${p.countryId}
      AND (${ids}::text[] IS NULL OR e."order_id" = ANY(${ids}::text[]))
    GROUP BY e."order_id", e."order_item_id", e."warehouse_id", e."item_key", e."variant_key"
    HAVING SUM(e."d_reserved") <> 0 OR SUM(e."d_shipped") <> 0
    ORDER BY e."order_id", e."order_item_id", e."warehouse_id", e."item_key", e."variant_key"`;
  return rows.map((r) => ({ orderId: r.order_id, lineId: r.order_item_id, warehouseId: r.warehouse_id, itemKey: r.item_key, variantKey: r.variant_key, reserved: r.reserved, shipped: r.shipped }));
}

/** The ops that bring what one line (or the units no order is named for) holds on one row from `have` to `want`. Pure. */
export function stepsBetween(have: Held, want: Held): { op: 'RESERVE' | 'SHIP' | 'UNSHIP' | 'RELEASE'; qty: number }[] {
  const ship = want.shipped - have.shipped;
  const out: { op: 'RESERVE' | 'SHIP' | 'UNSHIP' | 'RELEASE'; qty: number }[] = [];
  if (ship < 0) out.push({ op: 'UNSHIP', qty: -ship });
  const reservedNow = have.reserved + Math.max(0, -ship);
  const needed = want.reserved + Math.max(0, ship);
  if (needed > reservedNow) out.push({ op: 'RESERVE', qty: needed - reservedNow });
  if (needed < reservedNow) out.push({ op: 'RELEASE', qty: reservedNow - needed });
  if (ship > 0) out.push({ op: 'SHIP', qty: ship });
  return out;
}

/** One line's rows, have and want, as steps in an order the counter never refuses: what leaves a row first, then what arrives (`RESERVE` may take `available` below zero, as the shelves do). */
export function lineSteps(line: { orderId: string; orderNumber: string; storeId: string; lineId: string }, have: readonly (CounterPlace & Held)[], want: readonly (CounterPlace & Held)[]): CounterStepInput[] {
  const at = new Map<string, { place: CounterPlace; have: Held; want: Held }>();
  const slot = (r: CounterPlace) => {
    const k = placeKey(r);
    let s = at.get(k);
    if (!s) at.set(k, (s = { place: { warehouseId: r.warehouseId, itemKey: r.itemKey, variantKey: r.variantKey }, have: { reserved: 0, shipped: 0 }, want: { reserved: 0, shipped: 0 } }));
    return s;
  };
  for (const r of have) {
    const s = slot(r);
    s.have = { reserved: s.have.reserved + r.reserved, shipped: s.have.shipped + r.shipped };
  }
  for (const r of want) {
    const s = slot(r);
    s.want = { reserved: s.want.reserved + r.reserved, shipped: s.want.shipped + r.shipped };
  }
  const who = { orderId: line.orderId, orderItemId: line.lineId, orderNumber: line.orderNumber, storeId: line.storeId };
  const steps: CounterStepInput[] = [];
  for (const k of [...at.keys()].sort()) {
    const s = at.get(k)!;
    steps.push(...stepsBetween(s.have, s.want).map((x) => ({ ...x, ...s.place, ...who })));
  }
  return steps;
}

/** The shadow's own column on the lines, raw so that the order's `updatedAt` is not touched: where the counter holds the line from now on. */
export async function nameWarehouses(tx: Tx, targets: readonly LineTarget[]): Promise<void> {
  const by = new Map<string, { kind: LineTarget['kind']; warehouseId: string; ids: string[] }>();
  for (const t of targets) {
    const w = t.holds ? t.rows?.[0]?.warehouseId : undefined;
    if (!w || t.named === w) continue;
    const k = `${t.kind}:${w}`;
    const g = by.get(k) ?? { kind: t.kind, warehouseId: w, ids: [] };
    g.ids.push(t.lineId);
    by.set(k, g);
  }
  for (const g of by.values()) {
    if (g.kind === 'LINE') await tx.$executeRaw`UPDATE "order_items" SET "reserved_warehouse_id" = ${g.warehouseId} WHERE "id" = ANY(${g.ids}) AND "reservedQty" > 0`;
    else await tx.$executeRaw`UPDATE "order_add_ons" SET "reserved_warehouse_id" = ${g.warehouseId} WHERE "id" = ANY(${g.ids}) AND "reservedQty" > 0`;
  }
}

const OP_ORDER: readonly CounterOp[] = ['RESERVE', 'SHIP', 'UNSHIP', 'RELEASE'];
/** The most steps one call of the writer takes. */
const MAX_STEPS = 200;

/** One counter row: its figures, the figures the plan wants, and what every order has and should have on it. → the steps. Pure. */
export function rowSteps(p: { place: CounterPlace; counter: Held & { available: number }; available: number; lines: readonly { who: Pick<CounterStepInput, 'orderId' | 'orderItemId'>; have: Held; want: Held }[] }): CounterStepInput[] {
  const { place, counter } = p;
  const named = p.lines.reduce((a, l) => ({ reserved: a.reserved + l.have.reserved, shipped: a.shipped + l.have.shipped }), { reserved: 0, shipped: 0 });
  // the units no order is named for (the old sums, and whatever had drifted): none is left
  const nobody: CounterStepInput[] = stepsBetween({ reserved: counter.reserved - named.reserved, shipped: counter.shipped - named.shipped }, { reserved: 0, shipped: 0 }).map((s) => ({ ...s, ...place }));
  const orders: CounterStepInput[] = p.lines.flatMap((l) => stepsBetween(l.have, l.want).map((s) => ({ ...s, ...place, ...l.who })));
  orders.sort((a, b) => OP_ORDER.indexOf(a.op) - OP_ORDER.indexOf(b.op)); // stable: what arrives first, so that no step finds its row too low
  const steps = [...nobody, ...orders];
  const sum = (op: CounterOp) => steps.reduce((a, s) => a + (s.op === op ? s.qty : 0), 0);
  const left = counter.available + sum('RELEASE') - sum('RESERVE');
  const off = p.available - left;
  if (off > 0) steps.push({ op: 'RECEIPT', qty: off, ...place });
  // ISSUE refuses to go below zero, and an oversold shelf is below zero: the units are then taken by the three ops that may
  if (off < 0 && left >= -off) steps.push({ op: 'ISSUE', qty: -off, ...place });
  else if (off < 0) steps.push({ op: 'RESERVE', qty: -off, ...place }, { op: 'SHIP', qty: -off, ...place }, { op: 'RETURN_LOST', qty: -off, ...place });
  return steps;
}

/** The writer refused one of the steps: nothing may be kept (the caller's transaction rolls back). */
export class CounterRefusedOrders extends Error {}

export interface Attributed {
  /** orders whose units were written in their own name, or moved */
  orders: number;
  /** rows that were there before and differed from the plan */
  corrected: number;
  steps: number;
}

/**
 * Bring every counter row of the country to the plan, each order's units in the order's own name. Inside the caller's transaction, with the country OFF. Asked again with nothing changed
 * it writes nothing. Only rows of the country's OWN warehouses are put right; a row it shares with another country is left to the comparison that follows.
 */
export async function attributeOrders(tx: Tx, p: { companyId: string; countryId: string; run: string; plan: Pick<Plan, 'rows'>; own: readonly string[]; before: ReadonlyMap<string, Held & { available: number }> }): Promise<Attributed> {
  const { companyId, countryId } = p;
  const own = new Set(p.own);
  if (own.size === 0) return { orders: 0, corrected: 0, steps: 0 };
  const targets = await readLineTargets(tx, { companyId, countryId });
  const events = await readLineEvents(tx, { companyId, countryId });
  const counters = await tx.stockCounter.findMany({ where: { companyId, warehouseId: { in: [...own] } }, select: { warehouseId: true, itemKey: true, variantKey: true, available: true, reserved: true, shipped: true } });

  interface Row { place: CounterPlace; counter: Held & { available: number }; available: number; lines: Map<string, { who: { orderId: string; orderItemId: string }; have: Held; want: Held }> }
  const rows = new Map<string, Row>();
  const rowOf = (r: CounterPlace): Row | null => {
    if (!own.has(r.warehouseId)) return null;
    const k = placeKey(r);
    let x = rows.get(k);
    if (!x) rows.set(k, (x = { place: { warehouseId: r.warehouseId, itemKey: r.itemKey, variantKey: r.variantKey }, counter: { available: 0, reserved: 0, shipped: 0 }, available: 0, lines: new Map() }));
    return x;
  };
  const lineOf = (r: CounterPlace, orderId: string, lineId: string) => {
    const row = rowOf(r);
    if (!row) return null;
    let l = row.lines.get(lineId);
    if (!l) row.lines.set(lineId, (l = { who: { orderId, orderItemId: lineId }, have: { reserved: 0, shipped: 0 }, want: { reserved: 0, shipped: 0 } }));
    return l;
  };
  for (const c of counters) rowOf(c)!.counter = { available: c.available, reserved: c.reserved, shipped: c.shipped };
  for (const r of p.plan.rows) {
    const row = rowOf(r);
    if (row) row.available = r.available;
  }
  for (const e of events) {
    const l = lineOf(e, e.orderId, e.lineId);
    if (l) l.have = { reserved: l.have.reserved + e.reserved, shipped: l.have.shipped + e.shipped };
  }
  for (const t of targets) {
    for (const r of t.rows ?? []) {
      const l = lineOf(r, t.orderId, t.lineId);
      if (l) l.want = { reserved: l.want.reserved + r.reserved, shipped: l.want.shipped + r.shipped };
    }
  }

  const steps: CounterStepInput[] = [];
  const moved = new Set<string>();
  let corrected = 0;
  for (const k of [...rows.keys()].sort()) {
    const row = rows.get(k)!;
    const want = [...row.lines.values()].reduce((a, l) => ({ reserved: a.reserved + l.want.reserved, shipped: a.shipped + l.want.shipped }), { reserved: 0, shipped: 0 });
    const was = p.before.get(k);
    if (was && (was.available !== row.available || was.reserved !== want.reserved || was.shipped !== want.shipped)) corrected++;
    const mine = rowSteps({ ...row, lines: [...row.lines.values()] });
    for (const s of mine) if (s.orderId) moved.add(s.orderId);
    steps.push(...mine);
  }
  for (let i = 0; i < steps.length; i += MAX_STEPS) {
    const r = await applyCounterOp(tx, { companyId, key: `orders:${p.run}:${i / MAX_STEPS}`, source: 'BACKFILL', allowNegative: true, steps: steps.slice(i, i + MAX_STEPS) });
    if (!r.ok) throw new CounterRefusedOrders(`step ${i + r.step}: ${r.code}`);
  }
  await nameWarehouses(tx, targets);
  return { orders: moved.size, corrected, steps: steps.length };
}
