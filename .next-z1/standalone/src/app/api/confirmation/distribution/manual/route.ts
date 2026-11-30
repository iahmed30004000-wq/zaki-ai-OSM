import { NextResponse } from 'next/server';
import { apiErrorResponse } from '@/lib/api-error';
import { requirePermission } from '@/lib/authorization';
import { requireContext } from '@/lib/geo-context';
import { rateLimit } from '@/lib/rate-limit';
import { onDutyAgents, queueRows, readManualDoors } from '@/lib/confirmation-center/manual/manual-door';

/**
 * GET /api/confirmation/distribution/manual — what «المشرف بيوزّع» shows the supervisor: which manual doors are open in this store, the queue
 * (order number, product, city — no name, phone or street) and the agents on duty with what each holds and how much room is left.
 *
 * WHO ASKS: `confirmation.reassign` AND `team.monitor`, both before anything is read. An agent holds neither: she never receives a colleague's
 * numbers. Scope is the store the session stands in; nothing is read from the request.
 */

const READS_PER_WINDOW = 120;
const READ_WINDOW_MS = 60_000;
const TOO_MANY = 'طلبات كتير ورا بعض — استنّى دقيقة وجرّب';

export async function GET() {
  try {
    const { user, companyId, storeId, country } = await requireContext();
    await requirePermission('confirmation.reassign');
    await requirePermission('team.monitor');

    const limit = rateLimit(`distribution-manual:${user.id}`, READS_PER_WINDOW, READ_WINDOW_MS);
    if (!limit.allowed) {
      return NextResponse.json({ error: TOO_MANY, errorAr: TOO_MANY, code: 'RATE_LIMITED' }, { status: 429, headers: { 'Retry-After': String(limit.retryAfterSec) } });
    }

    const doors = await readManualDoors(companyId, storeId);
    if (!doors.assign) return NextResponse.json({ doors, queue: [], agents: [] });
    const ctx = { user, companyId, storeId, country };
    const [queue, agents] = await Promise.all([queueRows(ctx), onDutyAgents(ctx)]);
    return NextResponse.json({ doors, queue, agents });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
