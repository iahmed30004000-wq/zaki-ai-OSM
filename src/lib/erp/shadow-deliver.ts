import type { Prisma } from '@prisma/client';
import type { CounterStepInput } from '../stock-counter';
import { diff, guardedRead, shadowOrderOf, type ShadowOrder } from './shadow';
import { inShadowSavepoint, lockOrderProducts, shadowShelf } from './shadow-shelf';

/**
 * THE PARCEL REACHED THE CUSTOMER (step S26c-3a) — DELIVER in SHADOW.
 *
 * Every door that records a delivery (the manual status, the courier statement, a partial delivery at the door, a parcel swap, a write-off that turns out delivered) takes the
 * goods off the shelf's books through ONE function, `consumeOrderStock`. That function calls `shadowDeliver(tx, orderId)` before it clears the holds, in its own transaction. So there is one
 * hook for the five doors, and the guard test of the shelf writers still lists who writes the facts.
 *
 * WHAT IS DELIVERED. The legacy consumes the whole parcel at the delivery (the refused units are «in the van» and come back on the shelf when the returns desk counts them in),
 * but the COUNTER says what is true: a unit that reached the customer leaves `shipped` (DELIVER); a unit the customer refused STAYS on `shipped` until the returns desk says sound
 * (RETURN_SOUND) or lost (RETURN_LOST) — that is S26c-3b. So per line the units delivered are `deliveredQty` when a partial delivery recorded one, else the whole line (add-ons: always whole),
 * never more than the line's events say the counter still holds for it (`shipped + reserved` of that line's rows), and never more than the line's quantity less what an earlier DELIVER of this line already took:
 * the function is idempotent, two calls move nothing the second time. A line the counter never held (migrated history, an order made before the counters, `NOT_ON_COUNTER`) has no events: nothing moves.
 *
 * It first asks `shadowShelf` to bring the counter to the order's shelf state (a parcel that was never labelled and is delivered anyway is SHIPPED here, not fallen-back-on); if the units are still only `reserved`
 * the counter's own rule applies — DELIVER falls back to them and marks the event `review`, the signal that a writer of the shelf facts forgot.
 *
 * Same promise as every follower (`inShadowSavepoint`): never fails, delays or changes the order; with the country's switch OFF it is one guarded read.
 */
export async function shadowDeliver(tx: Prisma.TransactionClient, orderId: string, known?: ShadowOrder): Promise<void> {
  const order = known ?? (await shadowOrderOf(tx, orderId));
  if (!order) return;
  await shadowShelf(tx, orderId, order);
  await inShadowSavepoint(tx, order.companyId, orderId, () => deliver(tx, orderId, order));
}

/** A parcel the courier is bringing back, or has given up on, is not a delivery: the write-off door consumes the shelf through the same function, and its loss is S26c-3b's RETURN_LOST. */
const NOT_A_DELIVERY = ['RETURN_REQUESTED', 'RETURNED'] as const;

interface Wanted {
  id: string;
  productId: string;
  /** units that reached the customer on this line */
  qty: number;
}

async function deliver(tx: Prisma.TransactionClient, orderId: string, order: ShadowOrder): Promise<boolean> {
  const { companyId } = order;
  const first = await guardedRead(tx, async () => {
    if ((await tx.order.count({ where: { id: orderId, shippingStatus: { in: [...NOT_A_DELIVERY] } } })) > 0) return 'NOT_A_DELIVERY' as const;
    const lines = await tx.orderItem.findMany({ where: { orderId, companyId }, select: { id: true, productId: true, quantity: true, freeQuantity: true, deliveredQty: true } });
    const addOns = await tx.orderAddOn.findMany({ where: { orderId, companyId }, select: { id: true, productId: true, quantity: true } });
    return { lines, addOns };
  });
  if (first === null) throw new Error('READ'); // a failed read is an error to say: the savepoint writes ONE `SHADOW_ERROR`
  if (first === 'NOT_A_DELIVERY') return false;
  const wanted: Wanted[] = [
    ...first.lines.map((l) => ({ id: l.id, productId: l.productId, qty: l.deliveredQty ?? l.quantity + l.freeQuantity })),
    ...first.addOns.map((a) => ({ id: a.id, productId: a.productId, qty: a.quantity })),
  ].filter((w) => w.qty > 0);
  if (wanted.length === 0) return false;

  // THE LOCKS FIRST, THEN THE READ: two deliveries of one order (the statement and a hand press) queue here and the second reads what the first wrote — a double DELIVER is never refused by the counter.
  const every = [...first.lines, ...first.addOns].map((l) => l.productId);
  await lockOrderProducts(tx, companyId, orderId, every, every);
  const rows = await guardedRead(
    tx,
    () => tx.$queryRaw<{ order_item_id: string; warehouse_id: string; item_key: string; variant_key: string; reserved: bigint; shipped: bigint; delivered: bigint }[]>`
      SELECT "order_item_id", "warehouse_id", "item_key", "variant_key", SUM("d_reserved") AS reserved, SUM("d_shipped") AS shipped,
             SUM(CASE WHEN "op" = 'DELIVER' THEN "qty" ELSE 0 END) AS delivered
      FROM "stock_counter_events"
      WHERE "company_id" = ${companyId} AND "order_id" = ${orderId} AND "order_item_id" = ANY(${wanted.map((w) => w.id)})
      GROUP BY "order_item_id", "warehouse_id", "item_key", "variant_key"
      ORDER BY "order_item_id", "warehouse_id", "item_key", "variant_key"`
  );
  if (rows === null) throw new Error('READ');
  if (rows.length === 0) return false;

  const left = new Map<string, number>(); // per line: the units still to deliver (what the line is owed, less what an earlier DELIVER took, from whichever figure it fell back to)
  for (const w of wanted) left.set(w.id, w.qty);
  for (const r of rows) left.set(r.order_item_id, (left.get(r.order_item_id) ?? 0) - Math.max(0, Number(r.delivered)));

  const steps: CounterStepInput[] = [];
  const base = { orderId, orderNumber: order.orderNumber, storeId: order.store.id };
  for (const r of rows) {
    const held = Math.max(0, Number(r.shipped)) + Math.max(0, Number(r.reserved));
    const q = Math.min(held, Math.max(0, left.get(r.order_item_id) ?? 0));
    if (q <= 0) continue;
    steps.push({ op: 'DELIVER', qty: q, warehouseId: r.warehouse_id, itemKey: r.item_key, variantKey: r.variant_key, orderItemId: r.order_item_id, ...base });
    left.set(r.order_item_id, (left.get(r.order_item_id) ?? 0) - q);
  }
  if (steps.length === 0) return false;

  const { applyCounterOp } = await import('../stock-counter');
  const result = await applyCounterOp(tx, { companyId, key: `shadow:deliver:${orderId}:${crypto.randomUUID()}`, source: 'OMS', allowNegative: true, steps });
  if (!result.ok) {
    await diff(tx, companyId, orderId, 'COUNTER_REFUSED', {
      stage: 'DELIVER',
      refusal: result.code,
      step: result.step,
      rows: result.rows.map((x) => ({ warehouseId: x.warehouseId, itemKey: x.itemKey, variantKey: x.variantKey, available: x.available, reserved: x.reserved, shipped: x.shipped })),
    });
  } else if (result.applied.some((a) => a.review)) {
    // DELIVER never refuses: when the units were not on `shipped` it fell back to `reserved` (or `available`) and said `review`. That is a writer of the shelf facts that did not tell the counter: say it once.
    await diff(tx, companyId, orderId, 'DELIVERED_NOT_SHIPPED', { rows: result.applied.filter((a) => a.review).length });
  }
  return true;
}
