import { readLimit } from '@/lib/numeric-input';
import { requireSystemToken } from '@/lib/v1/system-token';
import { requestIdOf, v1ErrorResponse, v1Ok } from '@/lib/v1/door';
import { EVENTS_PAGE_DEFAULT, EVENTS_PAGE_MAX, readAfter, readEventsPage } from '@/lib/erp/events-page';

/**
 * GET /api/v1/erp/events?after=<seq>&limit=<n> — the facts the «الإدارة العامة» app must hear, in order, once each (contracts/oms-erp.v1).
 *
 * Scope `erp.read`. The company is the key's. Read only: it never writes, never calls out, and an answer carries no customer
 * (`pii-guard.ts`). With the link switched off nothing is ever written to the outbox, so this answers an empty page.
 */
export async function GET(req: Request) {
  const requestId = requestIdOf(req);
  try {
    const caller = await requireSystemToken(req, 'erp.read');
    const { searchParams } = new URL(req.url);
    const after = readAfter(searchParams.get('after'));
    const limit = readLimit(searchParams, EVENTS_PAGE_DEFAULT, EVENTS_PAGE_MAX);
    return v1Ok(requestId, { ...(await readEventsPage(caller.companyId, after, limit)) });
  } catch (error) {
    return v1ErrorResponse(requestId, error);
  }
}
