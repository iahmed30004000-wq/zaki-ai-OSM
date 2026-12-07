import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { requireContext } from '@/lib/geo-context';
import { requirePermission } from '@/lib/authorization';
import { apiErrorResponse } from '@/lib/api-error';
import { deskPieceLines } from '@/lib/piece-correction/desk';

/**
 * GET /api/ops/returns/pieces?orderId= — what the returns desk needs to inspect ONE order piece by piece (`ops.returns`):
 * `{ lines: [] }` for an order with no line whose product has «تصحيح الألوان بالقطعة» on — the dialog is then the one it always was.
 * Combination ids and labels only: no customer, no money. Its own door so the returns LIST is read exactly as before.
 */
export async function GET(req: Request) {
  try {
    const { companyId, storeId } = await requireContext();
    await requirePermission('ops.returns');
    const orderId = new URL(req.url).searchParams.get('orderId');
    if (!orderId) return NextResponse.json({ error: 'رقم الطلب مطلوب' }, { status: 400 });
    const order = await db.order.findFirst({
      where: { id: orderId, companyId, storeId },
      select: { id: true, items: { select: { id: true, productId: true, productName: true, quantity: true, freeQuantity: true, deliveredQty: true } } },
    });
    if (!order) return NextResponse.json({ error: 'الطلب غير موجود' }, { status: 404 });
    const lines = (await deskPieceLines(db, { companyId, orders: [order] })).get(order.id) ?? [];
    return NextResponse.json({ lines });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
