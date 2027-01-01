import { readLimit } from '@/lib/numeric-input';
import { requireSystemToken } from '@/lib/v1/system-token';
import { V1_CODE, V1Fault, requestIdOf, v1ErrorResponse, v1Ok } from '@/lib/v1/door';
import { MOVEMENTS_PAGE_DEFAULT, MOVEMENTS_PAGE_MAX, readId, readWalletMovements } from '@/lib/erp/books';

/**
 * GET /api/v1/erp/books/movements?wallet_id=&after=&limit= — one wallet's movements, newest first (contracts/oms-erp.v1).
 *
 * Scope `erp.books.read`. Kind, direction, amount and dates only: the party and the note are free text and never leave. Read only.
 */
export async function GET(req: Request) {
  const requestId = requestIdOf(req);
  try {
    const caller = await requireSystemToken(req, 'erp.books.read');
    const { searchParams } = new URL(req.url);
    const walletId = readId(searchParams.get('wallet_id'), 'wallet_id');
    if (walletId === null) throw new V1Fault(400, V1_CODE.VALIDATION_FAILED, '`wallet_id` is required', { field: 'wallet_id' });
    const answer = await readWalletMovements(caller.companyId, {
      walletId,
      after: readId(searchParams.get('after'), 'after'),
      limit: readLimit(searchParams, MOVEMENTS_PAGE_DEFAULT, MOVEMENTS_PAGE_MAX),
    });
    if (!answer) throw new V1Fault(404, V1_CODE.NOT_FOUND, 'No such wallet', { field: 'wallet_id' });
    return v1Ok(requestId, { ...answer });
  } catch (error) {
    return v1ErrorResponse(requestId, error);
  }
}
