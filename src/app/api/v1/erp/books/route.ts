import { requireSystemToken } from '@/lib/v1/system-token';
import { V1_CODE, V1Fault, requestIdOf, v1ErrorResponse, v1Ok } from '@/lib/v1/door';
import { readBooks, readId, readStoreBooks } from '@/lib/erp/books';

/**
 * GET /api/v1/erp/books[?store_id=] — the order system's own money and stock figures, for the ERP to SHOW (never to book): contracts/oms-erp.v1.
 *
 * Without `store_id`: the stores and every wallet with its balance. With it: that store's revenue, costs, expenses, profit by month, partners and goods.
 * Scope `erp.books.read` — its own, so no key made before it can read money. Read only, aggregates only, no customer and no order.
 */
export async function GET(req: Request) {
  const requestId = requestIdOf(req);
  try {
    const caller = await requireSystemToken(req, 'erp.books.read');
    const storeId = readId(new URL(req.url).searchParams.get('store_id'), 'store_id');
    if (storeId === null) return v1Ok(requestId, { ...(await readBooks(caller.companyId)) });
    const answer = await readStoreBooks(caller.companyId, storeId);
    if (!answer) throw new V1Fault(404, V1_CODE.NOT_FOUND, 'No such store', { field: 'store_id' });
    return v1Ok(requestId, { ...answer });
  } catch (error) {
    return v1ErrorResponse(requestId, error);
  }
}
