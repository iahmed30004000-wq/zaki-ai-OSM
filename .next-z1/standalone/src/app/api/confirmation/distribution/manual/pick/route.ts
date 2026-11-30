import { NextRequest, NextResponse } from 'next/server';
import { apiErrorResponse } from '@/lib/api-error';
import { requirePermission } from '@/lib/authorization';
import { requireContext } from '@/lib/geo-context';
import { rateLimit } from '@/lib/rate-limit';
import { pickFromQueue } from '@/lib/confirmation-center/manual/manual-door';

/**
 * POST /api/confirmation/distribution/manual/pick { orderId } — «اسحبيه»: an agent takes the order she chose from the queue list.
 *
 * WHO: `confirmation.pull` (403 otherwise: an agent without it works only on orders transferred to her). Open only in the manual mode with the agents
 * picking. It IS the pull, told which order to deal (`pullNextOrder`): the hand limit, the no-attempt cap, «اسحب أول», «الشغل أول», the pull speed and
 * the customer lock are the pull's own; an order held by somebody, or reserved for a colleague, is never dealt. Audit: «manual assignment».
 */

const PICKS_PER_WINDOW = 60;
const PICK_WINDOW_MS = 60_000;
const TOO_MANY = 'طلبات كتير ورا بعض — استنّى دقيقة وجرّب';
const BAD = 'اختاري طلب من الطابور';

export async function POST(request: NextRequest) {
  try {
    const { user, companyId, storeId, country } = await requireContext();
    await requirePermission('confirmation.pull');

    const limit = rateLimit(`distribution-manual-pick:${user.id}`, PICKS_PER_WINDOW, PICK_WINDOW_MS);
    if (!limit.allowed) {
      return NextResponse.json({ error: TOO_MANY, errorAr: TOO_MANY, code: 'RATE_LIMITED' }, { status: 429, headers: { 'Retry-After': String(limit.retryAfterSec) } });
    }

    const body = (await request.json().catch(() => null)) as { orderId?: unknown } | null;
    const orderId = body?.orderId;
    if (typeof orderId !== 'string' || orderId.length === 0 || orderId.length > 64) {
      return NextResponse.json({ error: BAD, errorAr: BAD, code: 'BAD_REQUEST' }, { status: 400 });
    }

    const result = await pickFromQueue({ user: { id: user.id, role: user.role, name: user.name }, companyId, storeId, country }, orderId);
    if (!result.ok) return NextResponse.json({ error: result.said, errorAr: result.said, code: result.code }, { status: result.status });
    return NextResponse.json({ orderId: result.orderId, gotInstead: result.gotInstead }, { status: 201 });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
