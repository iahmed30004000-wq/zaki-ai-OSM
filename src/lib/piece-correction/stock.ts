import type { Prisma } from '@prisma/client';
import type { db } from '@/lib/db';
import { drawDownStock, onHandTotal, receiveStock } from '@/lib/receiving';
import { roundMinor } from '@/lib/money';
import { VARIANT_SELECT, freeOfVariants } from '@/lib/product-variants';
import { VARIANT_MOVE, changeVariants, drawPlan, variantsArePlaced, type VariantMoveType } from '@/lib/variant-stock';

type Tx = Prisma.TransactionClient | typeof db;

/**
 * «تصحيح الألوان والمرتجع بالقطعة» — the stock side. Counts of combinations (never below zero), and the move of pieces
 * from a returned order's product to its successor. No price, no wallet, no commission is read or written here.
 */

export interface Who {
  companyId: string;
  storeId: string | null;
  userId: string | null;
  orderId: string | null;
  /** The document the lines belong to when it is not an order — a receipt's batch (`receive-variants.ts`). */
  referenceId?: string | null;
}

/**
 * Moves the counts of combinations by `delta` each (negative = leaves, positive = arrives), ONE ledger type for the call.
 * A count never goes below zero — what is short is returned, not refused (the owner's rule: a correction of a parcel that
 * left never blocks). A placed store goes through the one writer of its places (`changeVariants`): leaving draws the way a
 * delivery does, arriving lands on `arriveAt` (the receiving warehouse, or «بلا مكان»).
 */
export async function moveCounts(
  tx: Tx,
  who: Who,
  moves: ReadonlyMap<string, number> | readonly { variantId: string; delta: number }[],
  type: VariantMoveType,
  reason: string,
  where: { sourceWarehouseId?: string | null; arriveAt?: string | null } = {}
): Promise<{ short: Map<string, number> }> {
  const merged = new Map<string, number>();
  const list: readonly { variantId: string; delta: number }[] = moves instanceof Map ? [...moves].map(([variantId, delta]) => ({ variantId, delta })) : (moves as readonly { variantId: string; delta: number }[]);
  for (const m of list) merged.set(m.variantId, (merged.get(m.variantId) ?? 0) + m.delta);
  const short = new Map<string, number>();
  const todo = [...merged].filter(([, d]) => d !== 0);
  if (todo.length === 0) return { short };

  if (await variantsArePlaced(tx, who.storeId)) {
    await changeVariants(
      tx,
      { companyId: who.companyId, storeId: who.storeId, userId: who.userId, orderId: who.orderId, ...(who.referenceId ? { referenceId: who.referenceId } : {}) },
      todo.map(([variantId, delta]) => ({
        variantId,
        type,
        reason,
        plan: (places) => {
          if (delta > 0) return [{ warehouseId: where.arriveAt ?? null, delta }];
          const plan = drawPlan(places, -delta, where.sourceWarehouseId ?? null);
          const took = plan.reduce((s, p) => s - p.delta, 0);
          if (took < -delta) short.set(variantId, -delta - took);
          return plan;
        },
      }))
    );
    return { short };
  }

  for (const [variantId, delta] of [...todo].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))) {
    if (delta > 0) {
      await tx.productVariant.update({ where: { id: variantId }, data: { onHand: { increment: delta } } });
      continue;
    }
    const gone = -delta;
    // Atomic, so two receipts naming one combination at once cannot both write over the same figure.
    const took = await tx.productVariant.updateMany({ where: { id: variantId, onHand: { gte: gone } }, data: { onHand: { decrement: gone } } });
    if (took.count === 0) {
      const row = await tx.productVariant.findFirst({ where: { id: variantId }, select: { onHand: true } });
      const had = Math.max(0, row?.onHand ?? 0);
      await tx.productVariant.updateMany({ where: { id: variantId, onHand: { gt: 0 } }, data: { onHand: 0 } });
      short.set(variantId, gone - had);
    }
  }
  return { short };
}

/** The combinations whose free count (own count − what open orders hold) is below zero — a warning for the screen, never a refusal. */
export async function freeNegative(
  tx: Tx,
  p: { companyId: string; productId: string; storeId: string | null; variantIds: readonly string[] }
): Promise<{ variantId: string; label: string; free: number }[]> {
  const ids = [...new Set(p.variantIds)];
  if (ids.length === 0) return [];
  const rows = await tx.productVariant.findMany({ where: { companyId: p.companyId, productId: p.productId, id: { in: ids } }, select: VARIANT_SELECT });
  const free = await freeOfVariants(tx, { companyId: p.companyId, productId: p.productId, rows, storeId: p.storeId });
  return rows.filter((r) => (free.get(r.id) ?? 0) < 0).map((r) => ({ variantId: r.id, label: r.label, free: free.get(r.id) ?? 0 }));
}

/** What `sendToSuccessor` moved. */
export interface SuccessorMove {
  units: number;
  cost: number;
}

/**
 * THE PIECES OF A RETURNED ORDER GO TO THE SUCCESSOR PRODUCT (the owner and the coordinator, 7/12).
 *
 * Runs AFTER the ordinary receipt, which has already put the parcel back exactly as it always does (a delivered parcel's pieces
 * are back in the old product's batch and combinations; a refused parcel never left them). Here the sound pieces leave the old
 * product — its count by REAL combination (`SUCCESSOR_OUT`), its batches — and arrive in the successor:
 *
 *   · a delivered parcel took its pieces out of the old books at delivery and the receipt just put them back under the
 *     `RET-` batch of this order: THAT batch is taken out first, so the old product's other batches are left as they were;
 *   · a refused parcel never left: the old product's batches are drawn oldest first (FIFO), as every draw is.
 *
 * The successor's batch is opened at the pieces' REAL cost — what the old product's batches (or the `RET-` batch, which
 * carries the old product's last cost, today's rule) gave up — so no money is invented or lost. Its combinations receive the
 * pieces by the value ids the matching found (`sound` → `map`). A shortage on the old side (a batch already sold on) is
 * never a refusal: the draw takes what is there and the successor still receives the pieces that really arrived.
 */
export async function sendToSuccessor(
  tx: Tx,
  p: {
    who: Who;
    orderNumber: string;
    minorUnit: number;
    fromProductId: string;
    toProductId: string;
    /** Sound pieces by the OLD (real) combination. */
    sound: ReadonlyMap<string, number>;
    /** The successor's combination for each old one. */
    map: ReadonlyMap<string, string>;
    /** The delivery had taken the parcel off the books (`parcelLeftTheShelf`). */
    consumed: boolean;
    placed: boolean;
    /** Where the pieces were received (placed stores). */
    receiverWarehouseId: string | null;
    /** Where the parcel left from (placed stores). */
    sourceWarehouseId: string | null;
  }
): Promise<SuccessorMove> {
  const total = [...p.sound.values()].reduce((s, n) => s + n, 0);
  if (total <= 0) return { units: 0, cost: 0 };
  const { who } = p;
  const tag = `${p.orderNumber}-${p.fromProductId.slice(0, 6)}`;
  let cost = 0;
  let taken = 0;

  if (p.consumed) {
    const batches = await tx.productionBatch.findMany({
      where: {
        companyId: who.companyId,
        productId: p.fromProductId,
        batchNumber: { startsWith: `RET-${p.orderNumber}-${p.fromProductId.slice(0, 6)}` },
        quantityRemaining: { gt: 0 },
        ...(who.storeId ? { storeId: who.storeId } : {}),
      },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      select: { id: true, quantityRemaining: true, costPerUnit: true },
    });
    for (const b of batches) {
      if (taken >= total) break;
      const take = Math.min(b.quantityRemaining, total - taken);
      const done = await tx.productionBatch.updateMany({ where: { id: b.id, quantityRemaining: { gte: take } }, data: { quantityRemaining: { decrement: take } } });
      if (done.count === 0) continue;
      taken += take;
      cost += take * (b.costPerUnit ?? 0);
    }
  }
  if (taken < total) {
    const from = p.placed ? (p.sourceWarehouseId ? { prefer: p.sourceWarehouseId } : { unplacedFirst: true }) : {};
    const drawn = await drawDownStock(tx, {
      companyId: who.companyId,
      storeId: who.storeId,
      productId: p.fromProductId,
      quantity: total - taken,
      allowNegative: true,
      ...from,
    });
    taken += drawn.taken;
    cost += drawn.cost;
  }

  const outReason = `انتقال قطع مرتجع الطلب ${p.orderNumber} إلى المنتج البديل`;
  if (taken > 0) {
    await tx.inventoryMovement.create({
      data: {
        companyId: who.companyId,
        storeId: who.storeId,
        ...(p.placed && (p.consumed ? p.receiverWarehouseId : p.sourceWarehouseId) ? { warehouseId: (p.consumed ? p.receiverWarehouseId : p.sourceWarehouseId)! } : {}),
        productId: p.fromProductId,
        type: 'SUCCESSOR_OUT',
        quantity: -taken,
        balanceAfter: await onHandTotal(tx, who.companyId, p.fromProductId),
        referenceId: who.orderId,
        reason: outReason,
        createdById: who.userId,
      },
    });
  }

  // The successor opens a batch at the real cost of what left the old one (never a guessed price).
  const totalCost = roundMinor(cost, p.minorUnit);
  await receiveStock(tx, {
    companyId: who.companyId,
    storeId: who.storeId,
    productId: p.toProductId,
    quantity: total,
    unitCost: roundMinor(totalCost / total, p.minorUnit),
    batchNumber: `SUC-${tag}`,
    note: `مرتجع الطلب ${p.orderNumber} من المنتج القديم — قطع صالحة بألوانها الحقيقية`,
    createdById: who.userId ?? 'system',
    ...(p.placed && p.receiverWarehouseId ? { warehouseId: p.receiverWarehouseId } : {}),
    movement: { type: 'SUCCESSOR_IN', referenceId: who.orderId ?? p.orderNumber, reason: `قطع مرتجع الطلب ${p.orderNumber} من المنتج القديم` },
  });

  // The combinations: the old ones give up their pieces by REAL colour, the successor's matching ones receive them.
  await moveCounts(tx, who, new Map([...p.sound].map(([v, n]) => [v, -n])), VARIANT_MOVE.SUCCESSOR_OUT, outReason, { sourceWarehouseId: p.consumed ? p.receiverWarehouseId : p.sourceWarehouseId });
  const arriving = new Map<string, number>();
  for (const [oldId, n] of p.sound) {
    const to = p.map.get(oldId);
    if (to) arriving.set(to, (arriving.get(to) ?? 0) + n);
  }
  await moveCounts(tx, who, arriving, VARIANT_MOVE.SUCCESSOR_IN, `قطع مرتجع الطلب ${p.orderNumber} من المنتج القديم`, { arriveAt: p.receiverWarehouseId });

  return { units: total, cost: totalCost };
}
