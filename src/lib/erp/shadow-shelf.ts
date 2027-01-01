import type { Prisma } from '@prisma/client';
import type { CounterStepInput } from '../stock-counter';
import { diff, guardedRead, isLockTimeout, nextSavepoint, SHADOW_LOCK_TIMEOUT, shadowOrderOf, shadowOrdersOf, withinShadow, type ShadowOrder } from './shadow';

/**
 * THE SHELF FOLLOWS THE ORDER (step S26c-2; the stamp moved to the HANDOVER in PR-6 of the stock buckets, 15/12) — SHIP and UNSHIP in SHADOW, from the ORDER'S OWN STATE.
 *
 * The facts that say «this parcel is with the courier» — `shippedAt`, `shippingStatus`, the status of its batch — are written in many places (the handover press, the shipment
 * close, the courier's status, a cancel, a trolley that lets go…). A hook per writer would be a counter op per place, and the one forgotten would never be seen. So there is ONE
 * function, `shadowShelf(tx, orderId)`, and every writer of those facts (and of `labelPrintedAt`, which no longer moves anything — see below) calls it AFTER its own write, in its own
 * transaction. It asks `handedToCourierWhere` (`order-seal.ts`) — the owner's model of 13/12, «مشحون بيبدأ عند ضغطة إغلاق الشحنة — سُلّمت للشركة» — the very question the stock buckets
 * ask, and brings the counter to it:
 *
 *   · the order is HANDED to the courier and a line it still holds is `reserved` on the counter → SHIP those units (`reserved −= q; shipped += q`);
 *   · the order is NOT handed and a line it still holds is `shipped` on the counter → UNSHIP them (the parcel back from the trolley, a cancel that took it off).
 *
 * WHAT CHANGED IN PR-6: until then the question was `offTheShelfWhere` — the owner's ruling of 29/11 «الطلب بيطلع من الرف لحظة طباعة البوليصة» — so printing a waybill SHIPPED the
 * counter. That ruling still answers the SHELF's own question (the count sheet, the quick count: a boxed parcel is not on the keeper's shelf), but «مشحون» on the counter is the
 * courier's: a printed waybill alone is a box still on our floor, counted «reserved». The label press keeps calling `shadowShelfAll` (the guard test lists it) and it now finds
 * nothing to move; the handover press is what SHIPs. `backfill.ts` (the plan `compare-counters` compares the counters with) asks the same question, so they moved together.
 * The ERP is OFF in every country today, so nothing live moved; a country that is turned to SHADOW later is caught up by running `shadowShelfAll` over its held orders
 * (it brings every order to its state and asks nothing else; asked twice it moves nothing the second time).
 *
 * «A line it still holds» = the line's legacy `reservedQty` is above zero, and the units moved never exceed it. A line the legacy code no longer holds (delivered, returned,
 * released) is NOT this function's business: its release, delivery and return are S26c-3. The line's own counter state is read from the append-only events of that line
 * (`stock_counter_events` by `order_id`) — what the counters did for THIS order, nothing of anyone else's figures; so calling the function twice, or from two writers in one
 * transaction, moves nothing the second time.
 *
 * IT NEVER FAILS, DELAYS OR CHANGES THE ORDER — the same promise as `shadow.ts`: every read and the counter op sit in a savepoint (`SHADOW_LOCK_TIMEOUT` = 400 ms, below the
 * deadlock detector); a refusal (RESERVED_TOO_LOW / SHIPPED_TOO_LOW: the counter drifted from the shelves) or an error rolls back to the savepoint and leaves ONE `SHADOW_DIFF`.
 * With the country's switch OFF — today, everywhere — it is one guarded read of the order and nothing else. `compare-counters` does NOT call it: the comparison is read only, and its
 * job is to reveal a writer that forgot — the guard test `src/lib/erp/every-writer-of-the-shelf-facts-calls-shadow-shelf.test.ts` lists every writer.
 */

export async function shadowShelf(tx: Prisma.TransactionClient, orderId: string, known?: ShadowOrder, prefetched?: ShelfRead): Promise<void> {
  const order = known ?? (await shadowOrderOf(tx, orderId));
  if (!order) return;
  // a bulk caller already read this order's facts for all its orders at once: when they say there is nothing to move, no savepoint is opened for it
  const steps = prefetched ? shelfSteps(orderId, order, prefetched) : undefined;
  if (steps && steps.length === 0) return;
  await inShadowSavepoint(tx, order.companyId, orderId, () => move(tx, orderId, order, prefetched, steps));
}

/**
 * The shadow's promise, once for every follower: the work runs in a savepoint with a 400 ms lock timeout; any failure rolls back to it and leaves ONE `SHADOW_DIFF`
 * (`LOCK_TIMEOUT` / `SHADOW_ERROR`); the transaction's own lock timeout is put back; nothing the shadow does ever fails or changes the order.
 * (If even the savepoint cannot be made, or cannot be rolled back, the connection is not in a state to shadow anything: nothing is done, or the original error is thrown, which the order's transaction would have met anyway.)
 */
export async function inShadowSavepoint(tx: Prisma.TransactionClient, companyId: string, orderId: string, work: () => Promise<boolean | void>): Promise<void> {
  // ONE BUDGET FOR THE WHOLE TRANSACTION, whoever asks (a statement close walks hundreds of orders in one): past `TX_BUDGET_MS` of shadow work, or `TX_MAX_WRITES` savepoints that wrote
  // (each gets a subtransaction id of its own, and past 64 PostgreSQL's per-backend cache overflows and slows every other connection), the shadow stops, says so ONCE (`SHADOW_ERROR / BUDGET`)
  // and leaves the rest to `compare-counters`, which will show the difference. The order is never made to pay for its shadow.
  const budget = budgetOf(tx);
  if (budget.ms > TX_BUDGET_MS || budget.writes >= TX_MAX_WRITES) {
    if (!budget.said) {
      budget.said = true;
      await diff(tx, companyId, orderId, 'SHADOW_ERROR', { error: 'BUDGET' });
    }
    return;
  }
  const started = Date.now();
  try {
    await inSavepoint(tx, companyId, orderId, async () => {
      if ((await work()) === true) budget.writes++;
    });
  } finally {
    budget.ms += Date.now() - started;
  }
}

/** Shadow work one transaction may spend, and how many savepoints that wrote it may leave behind. */
export const TX_BUDGET_MS = 2_500;
export const TX_MAX_WRITES = 50;
const budgets = new WeakMap<object, { ms: number; writes: number; said: boolean }>();
const budgetOf = (tx: object) => {
  let b = budgets.get(tx);
  if (!b) budgets.set(tx, (b = { ms: 0, writes: 0, said: false }));
  return b;
};

async function inSavepoint(tx: Prisma.TransactionClient, companyId: string, orderId: string, work: () => Promise<void>): Promise<void> {
  const sp = nextSavepoint();
  let previous: string;
  try {
    [{ v: previous }] = await tx.$queryRaw<{ v: string }[]>`SELECT current_setting('lock_timeout') AS v`;
    await tx.$executeRawUnsafe(`SAVEPOINT ${sp}`);
  } catch {
    return;
  }
  try {
    await tx.$executeRaw`SELECT set_config('lock_timeout', ${SHADOW_LOCK_TIMEOUT}, true)`;
    await withinShadow(tx, work);
  } catch (e) {
    try {
      await tx.$executeRawUnsafe(`ROLLBACK TO SAVEPOINT ${sp}`);
      await tx.$executeRawUnsafe(`RELEASE SAVEPOINT ${sp}`);
    } catch {
      throw e; // the transaction itself is unusable: nothing the shadow can do
    }
    await diff(tx, companyId, orderId, isLockTimeout(e) ? 'LOCK_TIMEOUT' : 'SHADOW_ERROR', isLockTimeout(e) ? {} : { error: (e as Error)?.name || 'unknown' });
    return;
  }
  try {
    await tx.$executeRaw`SELECT set_config('lock_timeout', ${previous}, true)`;
    await tx.$executeRawUnsafe(`RELEASE SAVEPOINT ${sp}`);
  } catch {
    // never fails the order
  }
}

/**
 * `shadowShelf` for many orders — a label press, a shipment close. ONE read finds which of them are in a SHADOW country (none, today: that read is all it costs), and each of those is brought to the shelf's state in turn.
 */
export async function shadowShelfAll(tx: Prisma.TransactionClient, orderIds: readonly string[], budgetMs = SHELF_BUDGET_MS): Promise<void> {
  await walkShelf(tx, await shadowOrdersOf(tx, orderIds), budgetMs);
}

/**
 * THE CATCH-UP OF A COUNTRY (STK-48) — the same walk as `shadowShelfAll`, for orders the CALLER names and vouches for: the owner's «جهّز العدّاد» (`counter-prep.ts`) runs it over the
 * country's orders that hold stock BEFORE the country's switch says SHADOW, so it cannot ask the switch which orders are in SHADOW. It brings every order to its shelf state and asks
 * nothing else; asked twice it moves nothing the second time. Answers how many orders it walked and how many it left behind (its own budget); `shadowWorkOf` says whether the
 * transaction's shadow budget stopped a write.
 */
export async function shelfCatchUp(tx: Prisma.TransactionClient, orders: ReadonlyMap<string, ShadowOrder>, budgetMs = SHELF_BUDGET_MS): Promise<{ walked: number; left: number }> {
  return walkShelf(tx, orders, budgetMs);
}

/** What the shadow did in this transaction so far: savepoints that wrote, and whether its budget stopped it (`SHADOW_ERROR / BUDGET`). */
export function shadowWorkOf(tx: object): { writes: number; stopped: boolean } {
  const b = budgets.get(tx);
  return { writes: b?.writes ?? 0, stopped: b?.said ?? false };
}

async function walkShelf(tx: Prisma.TransactionClient, inShadow: ReadonlyMap<string, ShadowOrder>, budgetMs: number): Promise<{ walked: number; left: number }> {
  const until = Date.now() + budgetMs;
  const ids = [...inShadow.keys()].sort();
  // THE BULK PREFETCH: what each order needs to be judged (its off-the-shelf fact, its held lines, what its own events say) is read for ALL of them in four statements, not four per order;
  // an order with nothing to move costs nothing more, one with something to move pays only its savepoint, its locks and the counter op. A failed prefetch leaves every order to its own reads.
  const pre = await prefetchShelf(tx, ids, inShadow);
  // The shadow never costs the press its commit: past its budget the rest is left for the next writer that touches those orders and for `compare-counters`, which will show the difference.
  // The first order left behind gets ONE `SHADOW_DIFF` (how many were left), so the stop is never silent and a press of hundreds does not write hundreds of rows after its budget.
  for (let i = 0; i < ids.length; i++) {
    if (Date.now() > until) {
      const first = inShadow.get(ids[i]);
      if (first) await diff(tx, first.companyId, ids[i], 'SHADOW_ERROR', { error: 'BUDGET', left: ids.length - i });
      return { walked: i, left: ids.length - i };
    }
    await shadowShelf(tx, ids[i], inShadow.get(ids[i]), pre?.get(ids[i]));
  }
  return { walked: ids.length, left: 0 };
}

/** How long one bulk call may spend on counters before it leaves the rest (the routes allow their transaction 30 s; the order's own writes come first, and each order here holds its products' locks until commit). */
export const SHELF_BUDGET_MS = 2_500;

interface Held {
  id: string;
  productId: string;
  qty: number;
}

/** What the shadow needs to know about one order's shelf: the legacy fact, the lines the legacy still holds, and what the order's own counter events say per line and row. */
export interface ShelfRead {
  off: boolean;
  held: Held[];
  rows: { order_item_id: string; warehouse_id: string; item_key: string; variant_key: string; reserved: bigint; shipped: bigint }[];
  /** every product of the order, held or not (the lock set): only when a bulk caller read it */
  whole?: string[];
}

async function readShelf(tx: Prisma.TransactionClient, orderId: string, order: ShadowOrder): Promise<ShelfRead | null> {
  // the courier's question, asked as the stock buckets ask it (loaded here: `order-seal.ts` is no business of the files that import this one)
  const { handedToCourierWhere } = await import('../order-seal');
  return guardedRead(tx, async () => {
    const off = (await tx.order.count({ where: { id: orderId, ...handedToCourierWhere() } })) > 0;
    const lines = await tx.orderItem.findMany({ where: { orderId, reservedQty: { gt: 0 } }, select: { id: true, productId: true, reservedQty: true } });
    const addOns = await tx.orderAddOn.findMany({ where: { orderId, reservedQty: { gt: 0 } }, select: { id: true, productId: true, reservedQty: true } });
    const held: Held[] = [...lines, ...addOns].map((l) => ({ id: l.id, productId: l.productId, qty: l.reservedQty }));
    const rows = held.length
      ? await tx.$queryRaw<ShelfRead['rows']>`
          SELECT "order_item_id", "warehouse_id", "item_key", "variant_key", SUM("d_reserved") AS reserved, SUM("d_shipped") AS shipped
          FROM "stock_counter_events"
          WHERE "company_id" = ${order.companyId} AND "order_id" = ${orderId} AND "order_item_id" = ANY(${held.map((h) => h.id)})
          GROUP BY "order_item_id", "warehouse_id", "item_key", "variant_key"
          HAVING SUM("d_reserved") <> 0 OR SUM("d_shipped") <> 0
          ORDER BY "order_item_id", "warehouse_id", "item_key", "variant_key"`
      : [];
    return { off, held, rows };
  });
}

/** The same facts for many orders in four statements (see `shadowShelfAll`). Null on any failure: the orders then read for themselves. */
async function prefetchShelf(tx: Prisma.TransactionClient, ids: readonly string[], orders: ReadonlyMap<string, ShadowOrder>): Promise<Map<string, ShelfRead> | null> {
  if (ids.length === 0) return null;
  const { handedToCourierWhere } = await import('../order-seal');
  return guardedRead(tx, async () => {
    const offIds = new Set((await tx.order.findMany({ where: { id: { in: [...ids] }, ...handedToCourierWhere() }, select: { id: true } })).map((o) => o.id));
    const every = await tx.orderItem.findMany({ where: { orderId: { in: [...ids] } }, select: { id: true, orderId: true, productId: true, reservedQty: true } });
    const everyAddOn = await tx.orderAddOn.findMany({ where: { orderId: { in: [...ids] } }, select: { id: true, orderId: true, productId: true, reservedQty: true } });
    const out = new Map<string, ShelfRead>();
    for (const id of ids) out.set(id, { off: offIds.has(id), held: [], rows: [], whole: [] });
    for (const l of [...every, ...everyAddOn]) {
      const r = out.get(l.orderId);
      if (!r) continue;
      r.whole!.push(l.productId);
      if (l.reservedQty > 0) r.held.push({ id: l.id, productId: l.productId, qty: l.reservedQty });
    }
    const heldIds = [...out.values()].flatMap((r) => r.held.map((h) => h.id));
    if (heldIds.length) {
      const rows = await tx.$queryRaw<(ShelfRead['rows'][number] & { order_id: string; company_id: string })[]>`
        SELECT "company_id", "order_id", "order_item_id", "warehouse_id", "item_key", "variant_key", SUM("d_reserved") AS reserved, SUM("d_shipped") AS shipped
        FROM "stock_counter_events"
        WHERE "company_id" = ANY(${[...new Set([...orders.values()].map((o) => o.companyId))]}) AND "order_id" = ANY(${[...ids]}) AND "order_item_id" = ANY(${heldIds})
        GROUP BY "company_id", "order_id", "order_item_id", "warehouse_id", "item_key", "variant_key"
        HAVING SUM("d_reserved") <> 0 OR SUM("d_shipped") <> 0
        ORDER BY "order_id", "order_item_id", "warehouse_id", "item_key", "variant_key"`;
      for (const r of rows) {
        const o = orders.get(r.order_id);
        if (o && o.companyId === r.company_id) out.get(r.order_id)?.rows.push(r); // the company of the event is the company of the order: nobody else's rows
      }
    }
    return out;
  });
}

/** The counter steps that bring the counter to the order's shelf state. Pure. */
export function shelfSteps(orderId: string, order: ShadowOrder, read: ShelfRead): CounterStepInput[] {
  if (read.held.length === 0 || read.rows.length === 0) return [];
  const heldOf = new Map(read.held.map((h) => [h.id, h.qty]));
  const shippedSoFar = new Map<string, number>(); // per line, the units already on `shipped` (they count against what the legacy still holds)
  for (const r of read.rows) shippedSoFar.set(r.order_item_id, (shippedSoFar.get(r.order_item_id) ?? 0) + Math.max(0, Number(r.shipped)));

  const steps: CounterStepInput[] = [];
  const base = { orderId, orderNumber: order.orderNumber, storeId: order.store.id };
  for (const r of read.rows) {
    const budget = heldOf.get(r.order_item_id) ?? 0;
    const row = { warehouseId: r.warehouse_id, itemKey: r.item_key, variantKey: r.variant_key, orderItemId: r.order_item_id, ...base };
    if (read.off) {
      const left = budget - (shippedSoFar.get(r.order_item_id) ?? 0);
      const q = Math.min(Math.max(0, Number(r.reserved)), Math.max(0, left));
      if (q > 0) {
        steps.push({ op: 'SHIP', qty: q, ...row });
        shippedSoFar.set(r.order_item_id, (shippedSoFar.get(r.order_item_id) ?? 0) + q);
      }
    } else {
      const q = Math.min(Math.max(0, Number(r.shipped)), budget);
      if (q > 0) steps.push({ op: 'UNSHIP', qty: q, ...row });
    }
  }
  return steps;
}

async function move(tx: Prisma.TransactionClient, orderId: string, order: ShadowOrder, prefetched?: ShelfRead, planned?: CounterStepInput[]): Promise<boolean> {
  const read = prefetched ?? (await readShelf(tx, orderId, order));
  if (!read) return false;
  const steps = planned ?? shelfSteps(orderId, order, read);
  if (steps.length === 0) return false;

  await lockOrderProducts(tx, order.companyId, orderId, read.held.map((h) => h.productId), read.whole);
  const { applyCounterOp } = await import('../stock-counter');
  const result = await applyCounterOp(tx, { companyId: order.companyId, key: `shadow:shelf:${orderId}:${crypto.randomUUID()}`, source: 'OMS', allowNegative: true, steps });
  if (!result.ok) {
    await diff(tx, order.companyId, orderId, 'COUNTER_REFUSED', {
      refusal: result.code,
      step: result.step,
      rows: result.rows.map((x) => ({ warehouseId: x.warehouseId, itemKey: x.itemKey, variantKey: x.variantKey, available: x.available, reserved: x.reserved, shipped: x.shipped })),
    });
  }
  return true;
}

/**
 * The product locks of the legacy reservers come first (stock-counter.ts, lock order): the same ones, in key order, inside the savepoint.
 * ALL the products of the order, whether the caller moves them or not: a legacy reserver after the shadow locks the whole order's set, and a lock set that is a part of it, taken first, can meet another transaction's the wrong way round.
 */
export async function lockOrderProducts(tx: Prisma.TransactionClient, companyId: string, orderId: string, moved: readonly string[], whole?: readonly string[]): Promise<void> {
  // (inside the shadow's savepoint a failed read throws to it; outside, `guardedRead` answers null and the moved products alone are locked)
  const all =
    whole ??
    ((await guardedRead(tx, async () => [
      ...(await tx.orderItem.findMany({ where: { orderId }, select: { productId: true } })),
      ...(await tx.orderAddOn.findMany({ where: { orderId }, select: { productId: true } })),
    ])) ?? []).map((w) => w.productId);
  const { lockProductsStock } = await import('../reservation');
  await lockProductsStock(tx, companyId, [...new Set([...moved, ...all])].sort());
}
