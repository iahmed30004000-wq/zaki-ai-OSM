import type { Prisma } from '@prisma/client';
import type { CounterStepInput } from '../stock-counter';
import { diff, guardedRead, isLockTimeout, nextSavepoint, SHADOW_LOCK_TIMEOUT, shadowOrderOf, shadowOrdersOf, type ShadowOrder } from './shadow';

/**
 * THE SHELF FOLLOWS THE ORDER (step S26c-2) — SHIP and UNSHIP in SHADOW, from the ORDER'S OWN STATE.
 *
 * The facts that say «this parcel is off the keeper's shelf» — `labelPrintedAt`, `shippedAt`, `shippingStatus` — are written in many places (the label press, the shipment
 * close, the courier's status, a cancel, a trolley that lets go…). A hook per writer would be a counter op per place, and the one forgotten would never be seen. So there is ONE
 * function, `shadowShelf(tx, orderId)`, and every writer of those facts calls it AFTER its own write, in its own transaction. It asks the legacy rule — `offTheShelfWhere`, the
 * owner's ruling of 29/11 «الطلب بيطلع من الرف لحظة طباعة البوليصة», the very question every figure about the shelf asks — and brings the counter to it:
 *
 *   · the order is OFF the shelf and a line it still holds is `reserved` on the counter → SHIP those units (`reserved −= q; shipped += q`);
 *   · the order is ON the shelf and a line it still holds is `shipped` on the counter → UNSHIP them (the label torn up, the parcel back from the trolley).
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

export async function shadowShelf(tx: Prisma.TransactionClient, orderId: string, known?: ShadowOrder): Promise<void> {
  const order = known ?? (await shadowOrderOf(tx, orderId));
  if (!order) return;
  const { companyId } = order;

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
    await move(tx, orderId, order);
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
  const inShadow = await shadowOrdersOf(tx, orderIds);
  const until = Date.now() + budgetMs;
  const ids = [...inShadow.keys()].sort();
  // The shadow never costs the press its commit: past its budget the rest is left for the next writer that touches those orders and for `compare-counters`, which will show the difference.
  // The first order left behind gets ONE `SHADOW_DIFF` (how many were left), so the stop is never silent and a press of hundreds does not write hundreds of rows after its budget.
  for (let i = 0; i < ids.length; i++) {
    if (Date.now() > until) {
      const first = inShadow.get(ids[i]);
      if (first) await diff(tx, first.companyId, ids[i], 'SHADOW_ERROR', { error: 'BUDGET', left: ids.length - i });
      return;
    }
    await shadowShelf(tx, ids[i], inShadow.get(ids[i]));
  }
}

/** How long one bulk call may spend on counters before it leaves the rest (the routes allow their transaction 30 s; the order's own writes come first, and each order here holds its products' locks until commit). */
export const SHELF_BUDGET_MS = 2_500;

interface Held {
  id: string;
  productId: string;
  qty: number;
}

async function move(tx: Prisma.TransactionClient, orderId: string, order: ShadowOrder): Promise<void> {
  // the legacy rule, asked as it is asked everywhere (loaded here: `order-state.ts` is no business of the files that import this one)
  const { offTheShelfWhere } = await import('../order-state');
  const read = await guardedRead(tx, async () => {
    const off = (await tx.order.count({ where: { id: orderId, ...offTheShelfWhere() } })) > 0;
    const lines = await tx.orderItem.findMany({ where: { orderId, reservedQty: { gt: 0 } }, select: { id: true, productId: true, reservedQty: true } });
    const addOns = await tx.orderAddOn.findMany({ where: { orderId, reservedQty: { gt: 0 } }, select: { id: true, productId: true, reservedQty: true } });
    const held: Held[] = [...lines, ...addOns].map((l) => ({ id: l.id, productId: l.productId, qty: l.reservedQty }));
    const rows = held.length
      ? await tx.$queryRaw<{ order_item_id: string; warehouse_id: string; item_key: string; variant_key: string; reserved: bigint; shipped: bigint }[]>`
          SELECT "order_item_id", "warehouse_id", "item_key", "variant_key", SUM("d_reserved") AS reserved, SUM("d_shipped") AS shipped
          FROM "stock_counter_events"
          WHERE "company_id" = ${order.companyId} AND "order_id" = ${orderId} AND "order_item_id" = ANY(${held.map((h) => h.id)})
          GROUP BY "order_item_id", "warehouse_id", "item_key", "variant_key"
          HAVING SUM("d_reserved") <> 0 OR SUM("d_shipped") <> 0
          ORDER BY "order_item_id", "warehouse_id", "item_key", "variant_key"`
      : [];
    return { off, held, rows };
  });
  if (!read || read.held.length === 0 || read.rows.length === 0) return;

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
  if (steps.length === 0) return;

  // the product locks of the legacy reservers come first (stock-counter.ts, lock order): the same ones, in key order, inside the savepoint
  // ALL the products of the order, held or not: a legacy reserver after this call locks the whole order's set, and a lock set that is a part of it, taken first, can meet another transaction's the wrong way round.
  const whole = await guardedRead(tx, async () => [
    ...(await tx.orderItem.findMany({ where: { orderId }, select: { productId: true } })),
    ...(await tx.orderAddOn.findMany({ where: { orderId }, select: { productId: true } })),
  ]);
  const { lockProductsStock } = await import('../reservation');
  await lockProductsStock(tx, order.companyId, [...new Set([...read.held.map((h) => h.productId), ...(whole ?? []).map((w) => w.productId)])].sort());
  const { applyCounterOp } = await import('../stock-counter');
  const result = await applyCounterOp(tx, { companyId: order.companyId, key: `shadow:shelf:${orderId}:${crypto.randomUUID()}`, source: 'OMS', allowNegative: true, steps });
  if (!result.ok) {
    await diff(tx, order.companyId, orderId, 'COUNTER_REFUSED', {
      refusal: result.code,
      step: result.step,
      rows: result.rows.map((x) => ({ warehouseId: x.warehouseId, itemKey: x.itemKey, variantKey: x.variantKey, available: x.available, reserved: x.reserved, shipped: x.shipped })),
    });
  }
}
