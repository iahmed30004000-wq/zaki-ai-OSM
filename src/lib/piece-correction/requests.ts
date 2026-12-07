import type { Prisma } from '@prisma/client';
import { db } from '@/lib/db';
import { logAudit } from '@/lib/audit';
import { recordedPieces } from './pieces';
import { changePieces, loadPieceLine, pieceModeFor } from './changes';
import { freeOfVariants, VARIANT_SELECT } from '@/lib/product-variants';

type Tx = Prisma.TransactionClient | typeof db;

/**
 * «طلب تعديل لون القطعة» — A COLOUR CHANGE AFTER THE YES IS A REQUEST (the owner, 7/12).
 *
 * Before the order is confirmed a girl edits pieces freely (the pieces door, no stock effect). After confirmation, for a product
 * whose switch is ON, she cannot: she files a request — which piece, which new combination, why — in its OWN table
 * (`piece_change_requests`; it is not an `OrderChangeRequest`, and no queue, SLA or escalation of those flows reads it). The owner
 * (`orders.piece_decide`) approves — the hold moves from the old combination to the new one, REFUSED when the new one has no free
 * piece — or rejects, which changes nothing. The owner may also change a piece directly (the pieces door). Everything is audited.
 */

export class PieceRefusal extends Error {
  constructor(readonly code: string, readonly status: number, readonly ar: string) {
    super(ar);
  }
  get body() {
    return { error: this.ar, errorAr: this.ar, code: this.code };
  }
}

export const REASON_MIN = 3;
export const REASON_MAX = 300;

export interface NewRequest {
  orderId: string;
  itemId: string;
  /** 1-based, paid pieces first. */
  pieceNo: number;
  toVariantId: string;
  reason: string;
}

export async function fileRequest(client: Tx, p: { companyId: string; userId: string; input: NewRequest }) {
  const reason = p.input.reason.trim();
  if (reason.length < REASON_MIN) throw new PieceRefusal('REASON_REQUIRED', 400, 'اكتب سبب التعديل.');
  const loaded = await loadPieceLine(client, { companyId: p.companyId, orderId: p.input.orderId, itemId: p.input.itemId });
  if (!loaded) throw new PieceRefusal('NOT_FOUND', 404, 'السطر غير موجود');
  const { order, item } = loaded;
  const rows = await pieceModeFor(client, p.companyId, item);
  if (!rows) throw new PieceRefusal('NOT_PIECE_MODE', 409, 'هذا المنتج ما عليه تصحيح بالقطعة.');
  if (order.confirmationStatus !== 'CONFIRMED') {
    throw new PieceRefusal('NOT_CONFIRMED', 409, 'الطلب لسه مو مؤكّد — عدّل اللون مباشرة من الطلب.');
  }
  if (item.reservedQty <= 0) throw new PieceRefusal('PARCEL_ALREADY_LEFT', 409, 'الطرد خرج من المخزون — التصحيح بيصير من «الألوان الحقيقية» أو عند المرتجع.');
  const units = item.quantity + item.freeQuantity;
  if (!Number.isInteger(p.input.pieceNo) || p.input.pieceNo < 1 || p.input.pieceNo > units) throw new PieceRefusal('PIECE_NOT_FOUND', 400, 'القطعة غير موجودة بهذا السطر.');
  const to = rows.find((r) => r.id === p.input.toVariantId);
  if (!to) throw new PieceRefusal('PIECE_NOT_AVAILABLE', 400, 'اللون المطلوب غير متاح لهذا المنتج.');
  const dbRows = await client.orderItemVariant.findMany({
    where: { orderItemId: item.id },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    select: { variantId: true, label: true, quantity: true, freeQuantity: true, priceDelta: true },
  });
  const piece = recordedPieces(dbRows, { paid: item.quantity, gift: item.freeQuantity })[p.input.pieceNo - 1];
  if (piece.variantId === to.id) throw new PieceRefusal('SAME_COMBINATION', 400, 'القطعة أصلاً بهذا اللون.');
  const pending = await client.pieceChangeRequest.findFirst({ where: { orderItemId: item.id, pieceNo: p.input.pieceNo, status: 'PENDING' }, select: { id: true } });
  if (pending) throw new PieceRefusal('REQUEST_PENDING', 409, 'في طلب تعديل معلّق على هذه القطعة.');
  const created = await client.pieceChangeRequest.create({
    data: {
      companyId: p.companyId, orderId: order.id, orderItemId: item.id, pieceNo: p.input.pieceNo,
      fromVariantId: piece.variantId, toVariantId: to.id, reason, requestedById: p.userId, status: 'PENDING',
    },
  });
  await logAudit({
    companyId: p.companyId, userId: p.userId, action: 'PIECE_CHANGE_REQUESTED', entity: 'Order', entityId: order.id,
    newData: { requestId: created.id, pieceNo: p.input.pieceNo, from: piece.variantId ? piece.label : null, to: to.label },
  });
  return created;
}

export type Decision = { decision: 'APPROVE' | 'REJECT'; note?: string | null };

/** Approves or rejects a request. APPROVE moves the hold (refused when the target combination has no free piece); REJECT changes nothing. */
export async function decideRequest(
  clientDb: typeof db,
  p: { companyId: string; storeId: string | null; userId: string; requestId: string; input: Decision }
) {
  const note = p.input.note?.trim() || null;
  const out = await clientDb.$transaction(async (tx) => {
    const req = await tx.pieceChangeRequest.findFirst({ where: { id: p.requestId, companyId: p.companyId } });
    if (!req) throw new PieceRefusal('NOT_FOUND', 404, 'الطلب غير موجود');
    // The guard against two deciders at once: only a PENDING row can be decided, and only once.
    const claimed = await tx.pieceChangeRequest.updateMany({
      where: { id: req.id, status: 'PENDING' },
      data: p.input.decision === 'REJECT'
        ? { status: 'REJECTED', decidedById: p.userId, decidedAt: new Date(), decisionNote: note }
        : { status: 'APPROVED', decidedById: p.userId, decidedAt: new Date(), decisionNote: note },
    });
    if (claimed.count !== 1) throw new PieceRefusal('ALREADY_DECIDED', 409, 'انحسم هذا الطلب قبل.');
    if (p.input.decision === 'REJECT') return { status: 'REJECTED' as const, changes: 0, req };

    const loaded = await loadPieceLine(tx, { companyId: p.companyId, orderId: req.orderId, itemId: req.orderItemId });
    if (!loaded) throw new PieceRefusal('NOT_FOUND', 404, 'السطر غير موجود');
    const { order, item } = loaded;
    const rows = await pieceModeFor(tx, p.companyId, item);
    if (!rows) throw new PieceRefusal('NOT_PIECE_MODE', 409, 'هذا المنتج ما عليه تصحيح بالقطعة.');
    if (order.confirmationStatus === 'CANCELLED' || order.confirmationStatus === 'REJECTED') throw new PieceRefusal('ORDER_ENDED', 409, 'الطلب ملغى أو مرفوض.');
    if (item.reservedQty <= 0) throw new PieceRefusal('PARCEL_ALREADY_LEFT', 409, 'الطرد خرج من المخزون — استعمل «الألوان الحقيقية».');
    const to = rows.find((r) => r.id === req.toVariantId);
    if (!to) throw new PieceRefusal('PIECE_NOT_AVAILABLE', 409, 'اللون المطلوب ما عاد متاح.');
    const units = item.quantity + item.freeQuantity;
    const dbRows = await tx.orderItemVariant.findMany({
      where: { orderItemId: item.id }, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      select: { variantId: true, label: true, quantity: true, freeQuantity: true, priceDelta: true },
    });
    const piece = recordedPieces(dbRows, { paid: item.quantity, gift: item.freeQuantity })[req.pieceNo - 1];
    if (!piece || req.pieceNo > units || piece.variantId !== req.fromVariantId) {
      throw new PieceRefusal('STALE_REQUEST', 409, 'القطعة تغيّرت من وقت الطلب — اطلب من جديد.');
    }
    // THE FREE CHECK: the target combination must still have a piece nobody else holds.
    const target = await tx.productVariant.findMany({ where: { companyId: p.companyId, id: to.id }, select: VARIANT_SELECT });
    const free = await freeOfVariants(tx, { companyId: p.companyId, productId: item.productId, rows: target, storeId: order.storeId });
    if ((free.get(to.id) ?? 0) < 1) throw new PieceRefusal('NO_FREE_PIECE', 409, `ما في قطعة متاحة من «${to.label}» — ما انتقل شي.`);

    const assigned: (string | null)[] = Array.from({ length: units }, () => null);
    assigned[req.pieceNo - 1] = to.id;
    const done = await changePieces(tx, {
      who: { companyId: p.companyId, storeId: order.storeId, userId: p.userId, orderId: order.id },
      orderNumber: order.orderNumber, item, assigned, rows, source: 'REQUEST', consumed: false, requestId: req.id, note: req.reason,
    });
    await tx.pieceChangeRequest.update({ where: { id: req.id }, data: { appliedAt: new Date() } });
    return { status: 'APPROVED' as const, changes: done.changes.length, req };
  });
  await logAudit({
    companyId: p.companyId, userId: p.userId, action: out.status === 'APPROVED' ? 'PIECE_CHANGE_APPROVED' : 'PIECE_CHANGE_REJECTED',
    entity: 'Order', entityId: out.req.orderId, newData: { requestId: out.req.id, pieceNo: out.req.pieceNo, note },
  });
  return out;
}
