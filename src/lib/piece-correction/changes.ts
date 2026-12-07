import type { Prisma } from '@prisma/client';
import type { db } from '@/lib/db';
import { VARIANT_SELECT, activeVariants, type VariantRow } from '@/lib/product-variants';
import { VARIANT_MOVE } from '@/lib/variant-stock';
import { assignAll, recolourDeltas, type PieceChange } from './pieces';
import { logCorrections, readLinePieces, writeOrderedPieces, type CorrectionSource } from './rows';
import { freeNegative, moveCounts, type Who } from './stock';

type Tx = Prisma.TransactionClient | typeof db;

/**
 * «تصحيح الألوان بالقطعة» — CHANGING PIECES OUTSIDE A RETURN (the owner, 7/12): «الألوان الحقيقية», an approved request, a
 * direct change by the owner. One function, so the three cannot drift:
 *
 *   · the line's pieces are rewritten (piece `i` becomes `assigned[i]`; `null` leaves it) and the audit row of each is written;
 *   · a parcel the delivery had ALREADY taken off the books (`consumed`) moves the combination counts the way a correction of it
 *     must (`RECOLOUR`: the recorded colour gets its piece back, the real one gives it up); a parcel still on the books needs
 *     nothing more — its hold is derived from the rows and follows them;
 *   · MONEY, QUANTITY AND PRICE ARE NEVER TOUCHED, and nothing here checks that a free piece exists: whoever calls decides
 *     (the request door checks it before it calls).
 */
export async function changePieces(
  tx: Tx,
  p: {
    who: Who;
    orderNumber: string;
    item: { id: string; productId: string; quantity: number; freeQuantity: number };
    assigned: ReadonlyArray<string | null>;
    rows: readonly VariantRow[];
    source: CorrectionSource;
    consumed: boolean;
    requestId?: string | null;
    note?: string | null;
  }
): Promise<{ changes: PieceChange[]; freeNegative: { variantId: string; label: string; free: number }[] }> {
  const labelOf = (id: string) => p.rows.find((r) => r.id === id)?.label ?? id;
  const recorded = await readLinePieces(tx, p.item);
  const { pieces, changes } = assignAll(recorded, p.assigned, labelOf);
  if (changes.length === 0) return { changes, freeNegative: [] };
  await writeOrderedPieces(tx, { companyId: p.who.companyId, orderId: p.who.orderId!, orderItemId: p.item.id, productId: p.item.productId, pieces });
  await logCorrections(tx, {
    companyId: p.who.companyId, orderId: p.who.orderId!, orderItemId: p.item.id, productId: p.item.productId,
    changes, source: p.source, userId: p.who.userId, requestId: p.requestId, note: p.note,
  });
  if (p.consumed) {
    await moveCounts(tx, p.who, recolourDeltas(changes), VARIANT_MOVE.RECOLOUR, `تصحيح ألوان قطع الطلب ${p.orderNumber}`);
  }
  const touched = changes.flatMap((c) => [c.fromVariantId, c.toVariantId]).filter((x): x is string => !!x);
  return {
    changes,
    freeNegative: await freeNegative(tx, { companyId: p.who.companyId, productId: p.item.productId, storeId: p.who.storeId, variantIds: touched }),
  };
}

/** The line, its product's switch and the order facts every piece door needs — one read. Null = not found. */
export async function loadPieceLine(
  client: Tx,
  p: { companyId: string; orderId: string; itemId: string }
) {
  const order = await client.order.findFirst({
    where: { id: p.orderId, companyId: p.companyId },
    select: {
      id: true, orderNumber: true, storeId: true, confirmationStatus: true, confirmedAt: true, shippingStatus: true, sourceWarehouseId: true,
      store: { select: { realColoursBefore: true, country: { select: { timezone: true } } } },
    },
  });
  if (!order) return null;
  const item = await client.orderItem.findFirst({
    where: { id: p.itemId, orderId: p.orderId, companyId: p.companyId },
    select: {
      id: true, productId: true, productName: true, quantity: true, freeQuantity: true, reservedQty: true,
      product: { select: { id: true, pieceCorrection: true, variantOptions: true } },
    },
  });
  if (!item) return null;
  return { order, item };
}

/** The switch is ON and the product has combinations to choose among. */
export async function pieceModeFor(client: Tx, companyId: string, item: { productId: string; product: { pieceCorrection: boolean } | null }): Promise<VariantRow[] | null> {
  if (!item.product?.pieceCorrection) return null;
  const rows = await activeVariants(client, companyId, item.productId);
  return rows.length > 0 ? rows : null;
}

export { VARIANT_SELECT };
