import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { requireContext } from '@/lib/geo-context';
import { can } from '@/lib/authorization';
import { apiErrorResponse } from '@/lib/api-error';

/**
 * GET /api/piece-requests?status=PENDING|APPROVED|REJECTED — the owner's list of colour-change requests (`orders.piece_decide`).
 * Order numbers, product names, colours, the reason and the people's names: no customer, no money.
 */
export async function GET(req: Request) {
  try {
    const { user, companyId, storeId } = await requireContext();
    if (!can(user, 'orders.piece_decide')) return NextResponse.json({ error: 'هذا القسم ليس من صلاحيّاتك.', code: 'PIECE_DECIDE_FORBIDDEN' }, { status: 403 });
    const status = new URL(req.url).searchParams.get('status') ?? 'PENDING';
    if (!['PENDING', 'APPROVED', 'REJECTED', 'CANCELLED'].includes(status)) return NextResponse.json({ error: 'حالة غير معروفة' }, { status: 400 });
    const rows = await db.pieceChangeRequest.findMany({
      where: { companyId, status, order: { storeId } },
      orderBy: { createdAt: status === 'PENDING' ? 'asc' : 'desc' },
      take: 100,
      include: { order: { select: { orderNumber: true } } },
    });
    const variantIds = [...new Set(rows.flatMap((r) => [r.fromVariantId, r.toVariantId]).filter((x): x is string => !!x))];
    const labels = new Map((variantIds.length ? await db.productVariant.findMany({ where: { companyId, id: { in: variantIds } }, select: { id: true, label: true } }) : []).map((v) => [v.id, v.label]));
    const items = rows.length ? await db.orderItem.findMany({ where: { id: { in: rows.map((r) => r.orderItemId) } }, select: { id: true, productName: true } }) : [];
    const productName = new Map(items.map((i) => [i.id, i.productName]));
    const userIds = [...new Set(rows.flatMap((r) => [r.requestedById, r.decidedById]).filter((x): x is string => !!x))];
    const names = new Map((userIds.length ? await db.user.findMany({ where: { id: { in: userIds }, companyId }, select: { id: true, name: true } }) : []).map((u) => [u.id, u.name]));
    return NextResponse.json({
      requests: rows.map((r) => ({
        id: r.id, orderId: r.orderId, orderNumber: r.order.orderNumber, productName: productName.get(r.orderItemId) ?? null, pieceNo: r.pieceNo,
        from: r.fromVariantId ? labels.get(r.fromVariantId) ?? null : null, to: labels.get(r.toVariantId) ?? null, reason: r.reason, status: r.status,
        requestedBy: names.get(r.requestedById) ?? null, createdAt: r.createdAt, decidedBy: r.decidedById ? names.get(r.decidedById) ?? null : null,
        decidedAt: r.decidedAt, decisionNote: r.decisionNote,
      })),
    });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
