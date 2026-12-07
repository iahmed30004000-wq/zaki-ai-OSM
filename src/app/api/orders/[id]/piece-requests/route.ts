import { NextResponse } from 'next/server';
import { z } from 'zod';
import { db } from '@/lib/db';
import { requireContext } from '@/lib/geo-context';
import { authorize, can } from '@/lib/authorization';
import { ORDER_ACCESS_STATUS, assertOrderAccess, assertOrderReadable } from '@/lib/rbac';
import { apiErrorResponse } from '@/lib/api-error';
import { PieceRefusal, REASON_MAX, fileRequest } from '@/lib/piece-correction/requests';
import { createNotification } from '@/lib/notification';
import { recordedPieces } from '@/lib/piece-correction/pieces';
import { pieceModeFor } from '@/lib/piece-correction/changes';

/**
 * /api/orders/[id]/piece-requests — «طلب تعديل لون» (the owner, 7/12): after the yes, a colour change is a REQUEST.
 *
 *   GET  → { requests: [{ id, itemId, pieceNo, from, to, reason, status, … }] } — this order's requests, newest first.
 *   POST { itemId, pieceNo, toVariantId, reason } → files one (409 while the piece has a pending one).
 *
 * Her own table (`piece_change_requests`) — not an `OrderChangeRequest`; no queue, SLA or escalation reads it. The owner decides at
 * `/api/piece-requests/[id]/decide` (`orders.piece_decide`). Filing needs the right to edit the order, like the pieces door.
 */
const body = z.object({
  itemId: z.string().trim().min(1).max(64),
  pieceNo: z.number().int().min(1).max(200),
  toVariantId: z.string().trim().min(1).max(64),
  reason: z.string().trim().min(1).max(REASON_MAX),
});

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const { user, companyId, storeId } = await requireContext();
    const access = await assertOrderReadable(id, user, { companyId, storeId }, 'orders.view');
    if (!access.allowed) return NextResponse.json({ error: 'الطلب غير موجود أو ليس بين يديك' }, { status: ORDER_ACCESS_STATUS[access.reason] });
    const rows = await db.pieceChangeRequest.findMany({ where: { orderId: id, companyId }, orderBy: { createdAt: 'desc' }, take: 100 });
    const variantIds = [...new Set(rows.flatMap((r) => [r.fromVariantId, r.toVariantId]).filter((x): x is string => !!x))];
    const labels = new Map((variantIds.length ? await db.productVariant.findMany({ where: { companyId, id: { in: variantIds } }, select: { id: true, label: true } }) : []).map((v) => [v.id, v.label]));
    // The lines a request may be filed on: a CONFIRMED order, a product whose switch is ON, a parcel still holding stock.
    const order = await db.order.findFirst({
      where: { id, companyId },
      select: {
        confirmationStatus: true,
        items: { select: { id: true, productId: true, productName: true, quantity: true, freeQuantity: true, reservedQty: true, product: { select: { pieceCorrection: true } } } },
      },
    });
    const lines = [];
    if (order && order.confirmationStatus === 'CONFIRMED') {
      for (const i of order.items) {
        if (i.reservedQty <= 0) continue;
        const combos = await pieceModeFor(db, companyId, i);
        if (!combos) continue;
        const pieces = await db.orderItemVariant.findMany({
          where: { orderItemId: i.id }, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
          select: { variantId: true, label: true, quantity: true, freeQuantity: true, priceDelta: true },
        });
        lines.push({
          id: i.id, productName: i.productName, units: i.quantity + i.freeQuantity,
          recorded: recordedPieces(pieces, { paid: i.quantity, gift: i.freeQuantity }).map((p) => ({ variantId: p.variantId, label: p.label })),
          combinations: combos.map((c) => ({ id: c.id, label: c.label })),
        });
      }
    }
    return NextResponse.json({
      lines,
      mayDecide: can(user, 'orders.piece_decide'),
      requests: rows.map((r) => ({
        id: r.id, itemId: r.orderItemId, pieceNo: r.pieceNo, from: r.fromVariantId ? labels.get(r.fromVariantId) ?? null : null, to: labels.get(r.toVariantId) ?? null,
        reason: r.reason, status: r.status, createdAt: r.createdAt, decidedAt: r.decidedAt, decisionNote: r.decisionNote,
      })),
    });
  } catch (error) {
    return apiErrorResponse(error);
  }
}

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const { user, companyId, storeId } = await requireContext();
    const access = await assertOrderAccess(id, user, { companyId, storeId }, 'orders.view');
    if (!access.allowed) return NextResponse.json({ error: 'الطلب غير موجود أو ليس بين يديك' }, { status: ORDER_ACCESS_STATUS[access.reason] });
    if (!authorize(user, 'orders.edit', access.order).allowed) {
      return NextResponse.json({ error: 'تعديل الطلب ليس من صلاحيّاتك.', code: 'EDIT_FORBIDDEN' }, { status: 403 });
    }
    const parsed = body.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return NextResponse.json({ error: 'اكتب سبب التعديل واختر اللون.', code: 'REASON_REQUIRED' }, { status: 400 });
    try {
      const created = await fileRequest(db, { companyId, userId: user.id, input: { orderId: id, ...parsed.data } });
      // The owner is told (the bell, with the order's own guard) — order number only, no customer. Never throws.
      await createNotification({
        companyId, storeId, actorId: user.id, audience: { permission: 'orders.piece_decide' }, orderId: id, link: `/orders?highlight=${id}`,
        title: 'طلب تعديل لون قطعة', message: `طلب تعديل لون قطعة على الطلب ${(access.order as { orderNumber?: string }).orderNumber ?? ''} بانتظار موافقتك.`,
      });
      return NextResponse.json({ ok: true, id: created.id, status: created.status }, { status: 201 });
    } catch (e) {
      if (e instanceof PieceRefusal) return NextResponse.json(e.body, { status: e.status });
      throw e;
    }
  } catch (error) {
    return apiErrorResponse(error);
  }
}
