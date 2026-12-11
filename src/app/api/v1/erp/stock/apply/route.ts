import { erpWriteDoor } from '@/lib/erp/write-door';
import { stockApplyBody, applyErpOps } from '@/lib/erp/apply-ops';

/**
 * POST /api/v1/erp/stock/apply — a write door of `oms-erp.v1` (contracts/oms-erp.v1), scope `erp.write`, header `Idempotency-Key` required.
 * What it does, what it refuses and why is said in `src/lib/erp/apply-ops.ts`; how every write door answers and replays is said in `src/lib/erp/write-door.ts`.
 */
export async function POST(req: Request) {
  return erpWriteDoor(req, { method: 'POST', schema: stockApplyBody, run: ({ caller, data, key }) => applyErpOps(caller.companyId, key, data) });
}
