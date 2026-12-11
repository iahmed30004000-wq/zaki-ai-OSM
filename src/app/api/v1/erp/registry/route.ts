import { readLimit } from '@/lib/numeric-input';
import { requireSystemToken } from '@/lib/v1/system-token';
import { requestIdOf, v1ErrorResponse, v1Ok } from '@/lib/v1/door';
import { REGISTRY_PRODUCTS_DEFAULT, REGISTRY_PRODUCTS_MAX, readRegistry } from '@/lib/erp/registry';

/**
 * GET /api/v1/erp/registry[?products_after=<id>&products_limit=<n>] — the order system's setup for the «الإدارة العامة» app: countries, stores,
 * warehouses, couriers, products with variants, campaigns, expense categories and twin articles (contracts/oms-erp.v1).
 *
 * Scope `erp.read`. Products are paged by id (`next_products_after` in the answer, null on the last page); every page carries every other list.
 * Read only, no customer, no price, no credential.
 */
export async function GET(req: Request) {
  const requestId = requestIdOf(req);
  try {
    const caller = await requireSystemToken(req, 'erp.read');
    const { searchParams } = new URL(req.url);
    const after = searchParams.get('products_after');
    const answer = await readRegistry(caller.companyId, {
      productsAfter: after && after.length <= 80 ? after : null,
      productsLimit: readLimit(new URLSearchParams({ limit: searchParams.get('products_limit') ?? '' }), REGISTRY_PRODUCTS_DEFAULT, REGISTRY_PRODUCTS_MAX),
    });
    return v1Ok(requestId, { ...answer });
  } catch (error) {
    return v1ErrorResponse(requestId, error);
  }
}
