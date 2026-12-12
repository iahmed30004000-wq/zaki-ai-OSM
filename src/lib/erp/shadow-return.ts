import type { Prisma } from '@prisma/client';
import { addOnUnitsBack, lineUnitsBack } from '../returning-units';
import { diff, guardedRead, shadowOrderOf, type ShadowOrder } from './shadow';
import { planReturn } from './shadow-return-plan';
import { inShadowSavepoint, lockOrderProducts } from './shadow-shelf';

/**
 * THE PARCEL CAME BACK (step S26c-3b) — RETURN_SOUND and RETURN_LOST in SHADOW.
 *
 * Two legacy doors end a parcel that did not reach the customer, and each calls `shadowReturn(tx, orderId, …)` once, in its own transaction, BEFORE it clears the line holds:
 *
 *   · the returns desk (`receiveReturn`, the single door and «استلام الكل» alike): the units the desk counted SOUND go back to a shelf (`RETURN_SOUND`: `shipped −= q` on the row the parcel left, `available += q` on the receiving one);
 *     every other unit of what was owed back — damaged or missing — is gone for good (`RETURN_LOST`: `shipped −= q`). A receipt that COMPLETES a write-off (the parcel turned up after it was given up on) puts the sound units on the receiving shelf only (`side: TO`):
 *     the loss already took them off `shipped`.
 *   · the write-off door (`ops/tracking/write-off`): nothing came back, so everything still owed back is lost.
 *
 * WHAT IS OWED BACK is the legacy's own rule (`returning-units.ts`, the one the desk, the receipt and the shelf all read): a line's units less what the customer kept, an add-on whole when nothing was kept. The sound units are shared
 * over the lines in the legacy order (lines, then add-ons — `restoreOrderStock`'s), the rest of each line is lost, and nothing is moved twice: what an earlier RETURN op of this order took from a line is read from the order's
 * own append-only events. A unit the counter still holds only as `reserved` (the parcel was never SHIPped: refused whole at the door, or a writer that did not tell it) is SHIPped first in the same call — it physically left.
 *
 * Same promise as every follower (`inShadowSavepoint`): never fails, delays or changes the order; with the country's switch OFF it is one guarded read. A line the counter never held has no events: nothing moves.
 */
export interface ReturnFacts {
  /** Units the desk counted sound (0 for a write-off). */
  sound: number;
  /** The warehouse that received the parcel (a store placed in warehouses); absent: the row the parcel left. */
  receiverWarehouseId?: string | null;
  /** The receipt completes a write-off: the sound units are found stock, the rest stays lost. */
  completing?: boolean;
}

export async function shadowReturn(tx: Prisma.TransactionClient, orderId: string, facts: ReturnFacts, known?: ShadowOrder): Promise<void> {
  const order = known ?? (await shadowOrderOf(tx, orderId));
  if (!order) return;
  await inShadowSavepoint(tx, order.companyId, orderId, () => back(tx, orderId, order, facts));
}

interface Row {
  order_item_id: string;
  warehouse_id: string;
  item_key: string;
  variant_key: string;
  reserved: bigint;
  shipped: bigint;
  sound_from: bigint;
  sound_to: bigint;
  lost: bigint;
}
const n = (v: bigint) => Math.max(0, Number(v));

async function back(tx: Prisma.TransactionClient, orderId: string, order: ShadowOrder, facts: ReturnFacts): Promise<boolean> {
  const { companyId } = order;
  const first = await guardedRead(tx, async () => ({
    lines: await tx.orderItem.findMany({ where: { orderId, companyId }, select: { id: true, productId: true, quantity: true, freeQuantity: true, deliveredQty: true } }),
    addOns: await tx.orderAddOn.findMany({ where: { orderId, companyId }, select: { id: true, productId: true, quantity: true } }),
  }));
  if (first === null) throw new Error('READ');
  const owed = [
    ...first.lines.map((l) => ({ id: l.id, productId: l.productId, back: lineUnitsBack(l) })),
    ...first.addOns.map((a) => ({ id: a.id, productId: a.productId, back: addOnUnitsBack(first.lines, a) })),
  ].filter((l) => l.back > 0);
  if (owed.length === 0) return false;

  const readRows = () =>
    guardedRead(
      tx,
      () => tx.$queryRaw<Row[]>`
      SELECT "order_item_id", "warehouse_id", "item_key", "variant_key", SUM("d_reserved") AS reserved, SUM("d_shipped") AS shipped,
             SUM(CASE WHEN "op" = 'RETURN_SOUND' AND "d_shipped" < 0 THEN "qty" ELSE 0 END) AS sound_from,
             SUM(CASE WHEN "op" = 'RETURN_SOUND' AND "d_available" > 0 THEN "qty" ELSE 0 END) AS sound_to,
             SUM(CASE WHEN "op" = 'RETURN_LOST' THEN "qty" ELSE 0 END) AS lost
      FROM "stock_counter_events"
      WHERE "company_id" = ${companyId} AND "order_id" = ${orderId} AND "order_item_id" = ANY(${owed.map((l) => l.id)})
      GROUP BY "order_item_id", "warehouse_id", "item_key", "variant_key"
      ORDER BY "order_item_id", "warehouse_id", "item_key", "variant_key"`
    );
  // A parcel already on the road when the country went SHADOW has no events: ONE cheap read says so, before any lock is taken.
  const probe = await readRows();
  if (probe === null) throw new Error('READ');
  if (probe.length === 0) return false;
  // THE LOCKS, THEN THE READ AGAIN (two receipts of one parcel queue here, and the second reads what the first wrote)
  const every = [...first.lines, ...first.addOns].map((l) => l.productId);
  await lockOrderProducts(tx, companyId, orderId, every, every);
  const rows = await readRows();
  if (rows === null) throw new Error('READ');
  if (rows.length === 0) return false;

  const plan = planReturn(
    owed,
    rows.map((r) => ({ ...r, reserved: n(r.reserved), shipped: n(r.shipped), sound_from: n(r.sound_from), sound_to: n(r.sound_to), lost: n(r.lost) })),
    facts,
    { orderId, orderNumber: order.orderNumber, storeId: order.store.id }
  );
  // owed back and not movable (no row holds it, or the loss it completes was never on the counter): said once, ids and numbers only
  if (plan.unmovable > 0) await diff(tx, companyId, orderId, 'SHADOW_ERROR', { error: 'RETURN_UNMOVABLE', units: plan.unmovable });
  const steps = plan.steps;
  if (steps.length === 0) return false;

  const { applyCounterOp } = await import('../stock-counter');
  const result = await applyCounterOp(tx, { companyId, key: `shadow:return:${orderId}:${crypto.randomUUID()}`, source: 'OMS', allowNegative: true, steps });
  if (!result.ok) {
    await diff(tx, companyId, orderId, 'COUNTER_REFUSED', {
      stage: 'RETURN',
      refusal: result.code,
      step: result.step,
      rows: result.rows.map((x) => ({ warehouseId: x.warehouseId, itemKey: x.itemKey, variantKey: x.variantKey, available: x.available, reserved: x.reserved, shipped: x.shipped })),
    });
  }
  return true;
}
