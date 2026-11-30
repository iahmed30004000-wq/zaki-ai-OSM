import { NextRequest, NextResponse } from 'next/server';
import { apiErrorResponse } from '@/lib/api-error';
import { requirePermission } from '@/lib/authorization';
import { requireContext } from '@/lib/geo-context';
import { assertOrderReadable } from '@/lib/rbac';
import { ORDER_NOT_FOUND } from '@/lib/order-refusals';
import { rateLimit } from '@/lib/rate-limit';
import { readJourney } from './read';

/**
 * GET /api/confirmation/distribution/journey?orderId=… — the journey of ONE order for «التوزيع»: its timeline (the order's own log,
 * helper readings included), the next step, and «ليش هون». Reading only; no money, no status, no write path.
 *
 * WHO ASKS: `confirmation.supervise` AND `team.monitor`, both before anything is read. `confirmation.supervise` alone is NOT enough: the live
 * agent role holds it (see `orders/[id]/confirmation/route.ts`), and an agent must never receive a colleague's order. `team.monitor` is the
 * supervisor's («see agents' numbers»); the agent role does not hold it. The order is then read through the store door
 * (`assertOrderReadable`): another company's or another store's order answers «not found», like an order that does not exist.
 */

const READS_PER_WINDOW = 120;
const READ_WINDOW_MS = 60_000;
const TOO_MANY = 'طلبات كتير ورا بعض — استنّى دقيقة وجرّب';
const BAD_ORDER = 'رقم الطلب مش مفهوم';

export async function GET(request: NextRequest) {
  try {
    const { user, companyId, storeId } = await requireContext();
    await requirePermission('confirmation.supervise');
    await requirePermission('team.monitor');

    const limit = rateLimit(`distribution-journey:${user.id}`, READS_PER_WINDOW, READ_WINDOW_MS);
    if (!limit.allowed) {
      return NextResponse.json({ error: TOO_MANY, errorAr: TOO_MANY, code: 'RATE_LIMITED' }, { status: 429, headers: { 'Retry-After': String(limit.retryAfterSec) } });
    }

    const orderId = new URL(request.url).searchParams.get('orderId');
    if (!orderId || orderId.length > 64) return NextResponse.json({ error: BAD_ORDER, errorAr: BAD_ORDER, code: 'BAD_ORDER' }, { status: 400 });

    const access = await assertOrderReadable(orderId, user, { companyId, storeId });
    if (!access.allowed) return NextResponse.json({ error: ORDER_NOT_FOUND, errorAr: ORDER_NOT_FOUND }, { status: 404 });

    const o = access.order;
    return NextResponse.json(
      await readJourney({
        id: o.id as string,
        companyId: o.companyId as string,
        orderNumber: o.orderNumber as string,
        confirmationStatus: o.confirmationStatus as string,
        claimedById: (o.claimedById as string | null) ?? null,
        nextFollowUpAt: (o.nextFollowUpAt as Date | null) ?? null,
        postponedUntil: (o.postponedUntil as Date | null) ?? null,
      })
    );
  } catch (error) {
    return apiErrorResponse(error);
  }
}
