import { requireSystemToken } from '@/lib/v1/system-token';
import { requestIdOf, v1ErrorResponse, v1Ok } from '@/lib/v1/door';

/**
 * GET /api/v1/erp/counters?warehouse_id=&after_key=&limit= — the stock counters (contracts/oms-erp.v1).
 *
 * Answers an EMPTY page until step S24 creates the counter tables: the door exists so the ERP can be pointed at the real order system now and
 * find the same shape it will find later. Scope `erp.read`; nothing is read from the database.
 */
export async function GET(req: Request) {
  const requestId = requestIdOf(req);
  try {
    await requireSystemToken(req, 'erp.read');
    return v1Ok(requestId, { items: [], next_after_key: null });
  } catch (error) {
    return v1ErrorResponse(requestId, error);
  }
}
