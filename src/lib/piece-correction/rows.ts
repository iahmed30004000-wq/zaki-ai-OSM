import type { Prisma } from '@prisma/client';
import type { db } from '@/lib/db';
import { variantSummary } from '@/lib/product-variants';
import { groupsOfPieces, recordedPieces, rowsInOrder, type PieceChange, type RecordedPiece } from './pieces';

type Tx = Prisma.TransactionClient | typeof db;

/**
 * «تصحيح الألوان والمرتجع بالقطعة» — reading and writing a line's pieces, and the audit of every change.
 *
 * Money is never read or written here: a piece keeps its own `priceDelta`, the line's price is untouched.
 */

export type CorrectionSource = 'RETURN' | 'REAL_COLOURS' | 'REQUEST' | 'DIRECT';

/** The switch of each product: on/off and where its returned pieces land. Missing product = off. */
export interface PieceSetting {
  on: boolean;
  successorId: string | null;
  hasVariants: boolean;
  /**
   * 16/12: how many ACTIVE combinations the product has — counted for a product with the switch ON or with options
   * (`variantOptions`); 0 for any other. The returns desk asks the colour of each piece of a product with more than one
   * (`deskAsksColour`), whatever the switch says.
   */
  colours: number;
}

/** The setting of every product named. A product with the switch ON but no active combination behaves as OFF (`hasVariants`). */
export async function pieceSettings(tx: Tx, companyId: string, productIds: readonly string[]): Promise<Map<string, PieceSetting>> {
  const out = new Map<string, PieceSetting>();
  const ids = [...new Set(productIds)];
  if (ids.length === 0) return out;
  const products = await tx.product.findMany({
    where: { companyId, id: { in: ids } },
    select: { id: true, pieceCorrection: true, successorProductId: true, variantOptions: true },
  });
  const colours = new Map<string, number>();
  // The switch ON, or options to choose from: only those can have combinations the desk asks about (one read for all of them).
  const asked = products.filter((p) => p.pieceCorrection || !!p.variantOptions).map((p) => p.id);
  if (asked.length > 0) {
    const rows = await tx.productVariant.findMany({ where: { companyId, productId: { in: asked }, status: 'ACTIVE' }, select: { productId: true } });
    for (const r of rows) colours.set(r.productId, (colours.get(r.productId) ?? 0) + 1);
  }
  for (const p of products) {
    const n = colours.get(p.id) ?? 0;
    out.set(p.id, { on: p.pieceCorrection, successorId: p.successorProductId, hasVariants: n > 0, colours: n });
  }
  return out;
}

/** The switch is on AND the product has combinations to choose from. */
export const pieceModeOf = (s: PieceSetting | undefined): boolean => !!s && s.on && s.hasVariants;

/**
 * 16/12 (the owner): THE RETURNS DESK ASKS THE COLOUR OF EACH PIECE of a product with the switch ON (as since 7/12) — and of
 * ANY product with more than one active combination, the switch or not. A product with one combination or none is received
 * by count, as it always was. Only the desk is widened: the successor, «الألوان الحقيقية» and the change requests stay the
 * switch's (`pieceModeOf`).
 */
export const deskAsksColour = (p: { on: boolean; colours: number }): boolean => (p.on && p.colours > 0) || p.colours > 1;

/** A line's recorded pieces, paid first then gifts (`unitsOfGroups`' order — what the pieces door shows), padded with «unknown». */
export async function readLinePieces(
  tx: Tx,
  item: { id: string; quantity: number; freeQuantity: number }
): Promise<RecordedPiece[]> {
  const rows = await tx.orderItemVariant.findMany({
    where: { orderItemId: item.id },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    select: { variantId: true, label: true, quantity: true, freeQuantity: true, priceDelta: true },
  });
  return recordedPieces(rows, { paid: item.quantity, gift: item.freeQuantity });
}

/**
 * Rewrites a line's rows so that the row order IS the piece order (distinct `createdAt`, one millisecond apart — `createMany`
 * would give every row the same instant and the order would be anybody's), and updates the line's summary.
 * A piece with no combination writes no row.
 */
export async function writeOrderedPieces(
  tx: Tx,
  p: { companyId: string; orderId: string; orderItemId: string; productId: string; pieces: readonly RecordedPiece[] }
) {
  await tx.orderItemVariant.deleteMany({ where: { orderItemId: p.orderItemId } });
  const rows = rowsInOrder(p.pieces);
  const base = Date.now();
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    await tx.orderItemVariant.create({
      data: {
        companyId: p.companyId,
        orderId: p.orderId,
        orderItemId: p.orderItemId,
        productId: p.productId,
        variantId: r.variantId,
        label: r.label,
        quantity: r.quantity,
        freeQuantity: r.freeQuantity,
        priceDelta: r.priceDelta,
        createdAt: new Date(base + i),
      },
    });
  }
  await tx.orderItem.update({ where: { id: p.orderItemId }, data: { variantSummary: variantSummary(groupsOfPieces(p.pieces)) } });
}

/** The audit of the pieces that changed colour: one row each — who, when, which order, from → to. Never edited. */
export async function logCorrections(
  tx: Tx,
  p: {
    companyId: string;
    orderId: string;
    orderItemId: string;
    productId: string;
    changes: readonly PieceChange[];
    source: CorrectionSource;
    userId: string | null;
    requestId?: string | null;
    note?: string | null;
  }
) {
  if (p.changes.length === 0) return;
  await tx.orderPieceCorrection.createMany({
    data: p.changes.map((c) => ({
      companyId: p.companyId,
      orderId: p.orderId,
      orderItemId: p.orderItemId,
      productId: p.productId,
      pieceNo: c.pieceNo,
      fromVariantId: c.fromVariantId,
      fromLabel: c.fromLabel,
      toVariantId: c.toVariantId,
      toLabel: c.toLabel,
      source: p.source,
      requestId: p.requestId ?? null,
      createdById: p.userId,
      note: p.note ?? null,
    })),
  });
}
