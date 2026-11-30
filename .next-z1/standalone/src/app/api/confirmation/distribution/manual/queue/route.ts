import { NextResponse } from 'next/server';
import { apiErrorResponse } from '@/lib/api-error';
import { requirePermission } from '@/lib/authorization';
import { requireContext } from '@/lib/geo-context';
import { rateLimit } from '@/lib/rate-limit';
import { queueRows, readManualDoors } from '@/lib/confirmation-center/manual/manual-door';

/**
 * GET /api/confirmation/distribution/manual/queue — «البنات بيختاروا»: the queue list an agent picks from.
 *
 * WHO: `confirmation.pull`. Open only when the store's mode is manual with the agents picking; otherwise the list is empty and says why. The rows are
 * orders NOBODY holds and that no colleague has reserved: order number, product, city. Never another agent's order, name, phone or numbers.
 */

const READS_PER_WINDOW = 120;
const READ_WINDOW_MS = 60_000;
const TOO_MANY = 'طلبات كتير ورا بعض — استنّى دقيقة وجرّب';

export async function GET() {
  try {
    const { user, companyId, storeId } = await requireContext();
    await requirePermission('confirmation.pull');

    const limit = rateLimit(`distribution-manual-queue:${user.id}`, READS_PER_WINDOW, READ_WINDOW_MS);
    if (!limit.allowed) {
      return NextResponse.json({ error: TOO_MANY, errorAr: TOO_MANY, code: 'RATE_LIMITED' }, { status: 429, headers: { 'Retry-After': String(limit.retryAfterSec) } });
    }

    const doors = await readManualDoors(companyId, storeId);
    if (!doors.pick) return NextResponse.json({ open: false, queue: [] });
    return NextResponse.json({ open: true, queue: await queueRows({ companyId, storeId }, { forUserId: user.id }) });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
