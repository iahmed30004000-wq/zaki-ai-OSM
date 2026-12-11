import { readLimit } from '@/lib/numeric-input';
import { requireSystemToken } from '@/lib/v1/system-token';
import { requestIdOf, v1ErrorResponse, v1Ok } from '@/lib/v1/door';
import { COUNTERS_PAGE_DEFAULT, COUNTERS_PAGE_MAX, decodeCursor, readCountersPage } from '@/lib/erp/counters-page';

/**
 * GET /api/v1/erp/counters?warehouse_id=&after_key=&limit= — the stock counters, one page of «متاح · محجوز · مشحون» per warehouse × item × variant
 * (contracts/oms-erp.v1), for the ERP's nightly reconciliation.
 *
 * Scope `erp.read`. The company is the key's. Read only. Until a counter is first written (S25/S26) the table is empty and this answers an empty page.
 */
export async function GET(req: Request) {
  const requestId = requestIdOf(req);
  try {
    const caller = await requireSystemToken(req, 'erp.read');
    const { searchParams } = new URL(req.url);
    const after = decodeCursor(searchParams.get('after_key'));
    const limit = readLimit(searchParams, COUNTERS_PAGE_DEFAULT, COUNTERS_PAGE_MAX);
    const warehouseId = searchParams.get('warehouse_id');
    return v1Ok(requestId, { ...(await readCountersPage(caller.companyId, { warehouseId: warehouseId && warehouseId.length <= 80 ? warehouseId : null, after, limit })) });
  } catch (error) {
    return v1ErrorResponse(requestId, error);
  }
}
