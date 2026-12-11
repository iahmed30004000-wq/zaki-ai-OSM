import { erpWriteDoor } from '@/lib/erp/write-door';
import { warehouseLinksBody, replaceWarehouseLinks } from '@/lib/erp/links';

/**
 * PUT /api/v1/erp/warehouse-links — a write door of `oms-erp.v1` (contracts/oms-erp.v1), scope `erp.write`, header `Idempotency-Key` required.
 * What it does, what it refuses and why is said in `src/lib/erp/links.ts`; how every write door answers and replays is said in `src/lib/erp/write-door.ts`.
 */
export async function PUT(req: Request) {
  return erpWriteDoor(req, { method: 'PUT', schema: warehouseLinksBody, run: ({ caller, data }) => replaceWarehouseLinks(caller.companyId, data) });
}
