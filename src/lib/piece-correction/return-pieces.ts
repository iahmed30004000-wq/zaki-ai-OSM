import type { Prisma } from '@prisma/client';
import type { db } from '@/lib/db';
import { addOnUnitsBack, lineUnitsBack } from '@/lib/returning-units';
import { VARIANT_SELECT, activeVariants, type VariantRow } from '@/lib/product-variants';
import { parcelLeftTheShelf } from '@/lib/stock-consumption';
import { VARIANT_MOVE } from '@/lib/variant-stock';
import { layCounts, recolourDeltas, reorderAfterReturn, type PieceChange, type PieceState, type ReturnedPiece } from './pieces';
import { logCorrections, readLinePieces, writeOrderedPieces } from './rows';
import { freeNegative, moveCounts, sendToSuccessor, type Who } from './stock';
import { matchSuccessor } from './successor';

type Tx = Prisma.TransactionClient | typeof db;

/**
 * «تصحيح الألوان والمرتجع بالقطعة» — THE RETURNS DESK'S PART (the owner, 7/12).
 *
 * A return of an order whose product has the switch ON is inspected PIECE BY PIECE: the desk names the REAL combination of
 * each piece that came back and its state (سليم · تالف · ناقص). `preparePieces` checks that BEFORE anything is written and
 * refuses with a word (nothing written). Inside the receipt's transaction `correctPieces` rewrites the original order's pieces
 * to the real combinations — with the audit row of each — and, only for a parcel the delivery had already taken off the books,
 * moves the combination counts (`RECOLOUR`); the receipt then runs exactly as it always does; and `sendPiecesToSuccessor` moves
 * the sound pieces to the successor product when one is set. MONEY, QUANTITY AND PRICE ARE NEVER TOUCHED.
 *
 * A product with the switch OFF never reaches any of this (`preparePieces` answers `null` and the receipt is the code it was).
 */

export interface PiecesInput {
  orderItemId: string;
  pieces: { variantId: string; state: PieceState }[];
}

export type PiecesRefusalCode =
  | 'PIECES_REQUIRED'
  | 'NEEDS_PIECES'
  | 'PIECES_NOT_ALLOWED'
  | 'PIECE_NOT_AVAILABLE'
  | 'PIECES_MISMATCH'
  | 'SUCCESSOR_NO_MATCH';

export interface PreparedLine {
  item: { id: string; productId: string; quantity: number; freeQuantity: number; units: number };
  optionsRaw: string | null;
  rows: VariantRow[];
  returned: ReturnedPiece[];
  counts: { sound: number; damaged: number; missing: number };
  successor: { productId: string; map: Map<string, string> } | null;
}

export interface Prepared {
  lines: PreparedLine[];
  successorProductIds: string[];
}

export type PrepareResult =
  | { ok: true; prepared: Prepared | null }
  | { ok: false; code: PiecesRefusalCode; status: number; body: Record<string, unknown> };

const refuse = (code: PiecesRefusalCode, status: number, error: string, extra: Record<string, unknown> = {}): PrepareResult => ({
  ok: false,
  code,
  status,
  body: { error, errorAr: error, code, ...extra },
});

export async function preparePieces(
  client: Tx,
  p: {
    companyId: string;
    order: {
      /** `product` is read WITH the order (one nested select, no query of its own): absent or off = the switch is off. */
      items: {
        id: string; productId: string; quantity: number; freeQuantity: number; deliveredQty: number | null;
        product?: { pieceCorrection?: boolean | null; successorProductId?: string | null; variantOptions?: string | null } | null;
      }[];
      addOns: { quantity: number }[];
    };
    receivedQty: number;
    damagedQty: number;
    pieces: readonly PiecesInput[] | undefined;
    whole: boolean;
  }
): Promise<PrepareResult> {
  const given = p.pieces ?? [];
  // The switch is read off the order's own select: an order none of whose products has it ON asks the database nothing more.
  const candidates = p.order.items.filter((i) => i.product?.pieceCorrection === true);
  const rowsOf = new Map<string, VariantRow[]>();
  for (const i of candidates) {
    if (!rowsOf.has(i.productId)) rowsOf.set(i.productId, await activeVariants(client, p.companyId, i.productId));
  }
  // ON and with combinations to choose from — a product with the switch ON and no combination behaves as OFF.
  const eligible = candidates.filter((i) => (rowsOf.get(i.productId) ?? []).length > 0);
  if (eligible.length === 0) {
    if (given.length > 0) return refuse('PIECES_NOT_ALLOWED', 400, 'هذا الطلب ما عليه تصحيح بالقطعة.');
    return { ok: true, prepared: null };
  }
  // Nothing came back: no piece to inspect, the receipt is the plain «nothing came back» one.
  if (p.receivedQty + p.damagedQty <= 0) return { ok: true, prepared: null };
  if (p.whole) return refuse('NEEDS_PIECES', 409, 'الطلب فيه قطع بتنفحص قطعة قطعة — بينستلم من نافذته.');
  if (given.length === 0) return refuse('PIECES_REQUIRED', 400, 'سجّل لون وحالة كل قطعة رجعت.');

  const eligibleIds = new Set(eligible.map((i) => i.id));
  if (new Set(given.map((g) => g.orderItemId)).size !== given.length || given.some((g) => !eligibleIds.has(g.orderItemId))) {
    return refuse('PIECES_NOT_ALLOWED', 400, 'القطع المرسلة ما بتطابق سطور الطلب.');
  }

  const lines: PreparedLine[] = [];
  for (const item of eligible) {
    const units = lineUnitsBack(item);
    if (units <= 0) continue;
    const entry = given.find((g) => g.orderItemId === item.id);
    if (!entry) return refuse('PIECES_REQUIRED', 400, 'سجّل لون وحالة كل قطعة رجعت.');
    if (entry.pieces.length > units) return refuse('PIECES_MISMATCH', 400, 'عدد القطع أكبر من الراجع على هذا السطر.');
    const rows = rowsOf.get(item.productId)!;
    const ids = new Set(rows.map((r) => r.id));
    if (entry.pieces.some((x) => !ids.has(x.variantId))) {
      return refuse('PIECE_NOT_AVAILABLE', 400, 'أحد الألوان المختارة غير متاح لهذا المنتج.');
    }
    const sound = entry.pieces.filter((x) => x.state === 'SOUND').length;
    const damaged = entry.pieces.filter((x) => x.state === 'DAMAGED').length;
    lines.push({
      item: { id: item.id, productId: item.productId, quantity: item.quantity, freeQuantity: item.freeQuantity, units },
      optionsRaw: null,
      rows,
      returned: entry.pieces.map((x) => ({ variantId: x.variantId, state: x.state })),
      counts: { sound, damaged, missing: units - sound - damaged },
      successor: null,
    });
  }

  // The desk's totals must lay over the lines the way the receipt lays them — sound, broken, missing, in line order.
  const all = [
    ...p.order.items.map((i) => ({ units: lineUnitsBack(i), id: i.id })),
    ...p.order.addOns.map((a) => ({ units: addOnUnitsBack(p.order.items, a), id: null as string | null })),
  ];
  const expected = all.reduce((s, l) => s + l.units, 0);
  const lay = layCounts(all, { sound: p.receivedQty, damaged: p.damagedQty, missing: expected - p.receivedQty - p.damagedQty });
  for (const l of lines) {
    const at = lay[all.findIndex((x) => x.id === l.item.id)];
    if (!at || at.sound !== l.counts.sound || at.damaged !== l.counts.damaged || at.missing !== l.counts.missing) {
      return refuse('PIECES_MISMATCH', 400, 'عدد القطع السليمة والتالفة والناقصة ما بيطابق الكميات المسجّلة.');
    }
  }

  // The successor: every sound piece needs a combination to land in, found by option id and value id — or nothing is written.
  const successorIds = new Set<string>();
  const missingLabels: string[] = [];
  for (const l of lines) {
    const source = eligible.find((i) => i.id === l.item.id);
    const successorId = source?.product?.successorProductId ?? null;
    const soundIds = new Set(l.returned.filter((x) => x.state === 'SOUND').map((x) => x.variantId));
    l.optionsRaw = source?.product?.variantOptions ?? null;
    if (!successorId || soundIds.size === 0) continue;
    const successor = await client.product.findFirst({ where: { companyId: p.companyId, id: successorId }, select: { id: true, variantOptions: true } });
    const targetRows = successor
      ? await client.productVariant.findMany({ where: { companyId: p.companyId, productId: successor.id }, select: VARIANT_SELECT })
      : [];
    const map = new Map<string, string>();
    for (const id of soundIds) {
      const row = l.rows.find((r) => r.id === id)!;
      const to = successor ? matchSuccessor(l.optionsRaw, row, successor.variantOptions, targetRows) : null;
      if (to) map.set(id, to);
      else missingLabels.push(row.label);
    }
    if (successor) {
      l.successor = { productId: successor.id, map };
      successorIds.add(successor.id);
    }
  }
  if (missingLabels.length > 0) {
    return refuse('SUCCESSOR_NO_MATCH', 409, `المنتج البديل ما عنده: ${[...new Set(missingLabels)].join('، ')} — ما انكتب شي.`, { missing: [...new Set(missingLabels)] });
  }

  return { ok: true, prepared: { lines, successorProductIds: [...successorIds] } };
}

export interface CorrectedLine {
  line: PreparedLine;
  changes: PieceChange[];
}

/**
 * INSIDE THE RECEIPT'S TRANSACTION, BEFORE THE SHELF IS TOUCHED: the original order's pieces become the real ones.
 * Returns whether the parcel had already left the books (read here, before the receipt clears the holds), and what changed.
 */
export async function correctPieces(
  tx: Tx,
  p: { who: Who; prepared: Prepared; orderId: string; orderNumber: string; placed: boolean; sourceWarehouseId: string | null; receiverWarehouseId: string | null }
): Promise<{ consumed: boolean; corrected: CorrectedLine[]; changedPieces: number }> {
  const { who } = p;
  const consumed = await parcelLeftTheShelf(tx, { orderId: p.orderId, companyId: who.companyId });
  const corrected: CorrectedLine[] = [];
  const delta = new Map<string, number>();
  for (const line of p.prepared.lines) {
    const labelOf = (id: string) => line.rows.find((r) => r.id === id)?.label ?? id;
    const recorded = await readLinePieces(tx, line.item);
    const { pieces, changes } = reorderAfterReturn(recorded, line.returned, labelOf);
    await writeOrderedPieces(tx, { companyId: who.companyId, orderId: p.orderId, orderItemId: line.item.id, productId: line.item.productId, pieces });
    await logCorrections(tx, {
      companyId: who.companyId, orderId: p.orderId, orderItemId: line.item.id, productId: line.item.productId,
      changes, source: 'RETURN', userId: who.userId,
    });
    if (consumed) for (const [k, v] of recolourDeltas(changes)) delta.set(k, (delta.get(k) ?? 0) + v);
    corrected.push({ line, changes });
  }
  if (consumed && delta.size > 0) {
    await moveCounts(tx, who, delta, VARIANT_MOVE.RECOLOUR, `تصحيح ألوان قطع الطلب ${p.orderNumber} عند استلام المرتجع`, {
      sourceWarehouseId: p.sourceWarehouseId, arriveAt: p.receiverWarehouseId,
    });
  }
  return { consumed, corrected, changedPieces: corrected.reduce((s, c) => s + c.changes.length, 0) };
}

/** AFTER THE ORDINARY RECEIPT: the sound pieces of every line whose product has a successor leave for it. */
export async function sendPiecesToSuccessor(
  tx: Tx,
  p: {
    who: Who; prepared: Prepared; orderNumber: string; minorUnit: number; consumed: boolean;
    placed: boolean; sourceWarehouseId: string | null; receiverWarehouseId: string | null;
  }
): Promise<{ units: number; successorProductIds: string[]; freeNegative: { variantId: string; label: string; free: number }[] }> {
  const byProduct = new Map<string, { to: string; sound: Map<string, number>; map: Map<string, string> }>();
  for (const l of p.prepared.lines) {
    if (!l.successor) continue;
    const entry = byProduct.get(l.item.productId) ?? { to: l.successor.productId, sound: new Map<string, number>(), map: new Map<string, string>() };
    for (const x of l.returned) if (x.state === 'SOUND') entry.sound.set(x.variantId, (entry.sound.get(x.variantId) ?? 0) + 1);
    for (const [k, v] of l.successor.map) entry.map.set(k, v);
    byProduct.set(l.item.productId, entry);
  }
  let units = 0;
  const warn: { variantId: string; label: string; free: number }[] = [];
  for (const [fromProductId, e] of byProduct) {
    const moved = await sendToSuccessor(tx, {
      who: p.who, orderNumber: p.orderNumber, minorUnit: p.minorUnit, fromProductId, toProductId: e.to,
      sound: e.sound, map: e.map, consumed: p.consumed, placed: p.placed,
      receiverWarehouseId: p.receiverWarehouseId, sourceWarehouseId: p.sourceWarehouseId,
    });
    units += moved.units;
    warn.push(...(await freeNegative(tx, { companyId: p.who.companyId, productId: fromProductId, storeId: p.who.storeId, variantIds: [...e.sound.keys()] })));
  }
  return { units, successorProductIds: [...new Set([...byProduct.values()].map((e) => e.to))], freeNegative: warn };
}
