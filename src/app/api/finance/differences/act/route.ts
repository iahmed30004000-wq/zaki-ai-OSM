import { NextResponse } from 'next/server';
import { z } from 'zod';
import { requireContext } from '@/lib/geo-context';
import { requirePermission } from '@/lib/authorization';
import { apiErrorResponse } from '@/lib/api-error';
import { actOnDifference } from '@/lib/differences-act';

/**
 * POST /api/finance/differences/act — the three buttons of «الفروقات» that are facts about an order (item د, `differences-act.ts`).
 *
 * `{ kind, orderId }`. Every press needs the matching's key (`settlement.review`); «ما طلع مع الشركة» moves a parcel back to the packed
 * shelf, so it needs the shipping key too (`ops.ship`, the one that makes and hands over trolleys). The door asks the box again for this
 * order before it writes anything.
 */
const Body = z.object({
  kind: z.enum(['RETURN_NOT_RECEIVED', 'NOT_PICKED_UP', 'MISSING_STATEMENT']),
  orderId: z.string().uuid(),
}).strict();

export async function POST(req: Request) {
  try {
    const { user, companyId, storeId } = await requireContext();
    await requirePermission('settlement.review');
    const parsed = Body.safeParse(await req.json().catch(() => null));
    if (!parsed.success) {
      const errorAr = 'طلب غير مفهوم — حدّث الصفحة.';
      return NextResponse.json({ error: errorAr, errorAr, code: 'INVALID_BODY' }, { status: 400 });
    }
    if (parsed.data.kind === 'NOT_PICKED_UP') await requirePermission('ops.ship');
    const done = await actOnDifference({ ...parsed.data, companyId, storeId, user });
    if (!done.ok) return NextResponse.json({ error: done.error, errorAr: done.error, code: done.code }, { status: done.status });
    return NextResponse.json({ ok: true, orderNumber: done.orderNumber });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
