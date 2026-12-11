import { erpWriteDoor } from '@/lib/erp/write-door';
import { referenceCostsBody, setReferenceCosts } from '@/lib/erp/reference-costs';

/**
 * PUT /api/v1/erp/reference-costs — a write door of `oms-erp.v1` (contracts/oms-erp.v1), scope `erp.write`, header `Idempotency-Key` required.
 * What it does, what it refuses and why is said in `src/lib/erp/reference-costs.ts`; how every write door answers and replays is said in `src/lib/erp/write-door.ts`.
 */
export async function PUT(req: Request) {
  return erpWriteDoor(req, { method: 'PUT', schema: referenceCostsBody, run: ({ caller, data }) => setReferenceCosts(caller.companyId, data) });
}
