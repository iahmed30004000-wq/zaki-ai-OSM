import { requireSystemToken } from '@/lib/v1/system-token';
import { LANDING_DOOR, scopeOf } from '@/lib/v1/landing-country';
import { requestIdOf, v1ErrorResponse, v1Ok } from '@/lib/v1/door';
import { includeHiddenAsked, listLandingProducts } from '@/lib/v1/landing-door';

/**
 * GET /api/v1/landing/products — every product, for the page builder's picker (a country-bound key: its country's only).
 * `?include_hidden=1` adds the hidden rescue offers, each offer then carrying `hidden` (2026-12-04); without it the
 * answer is the one it always was.
 */
export async function GET(req: Request) {
  const requestId = requestIdOf(req);
  try {
    const caller = await requireSystemToken(req, 'products.read', LANDING_DOOR);
    const products = includeHiddenAsked(req)
      ? await listLandingProducts(caller.companyId, scopeOf(caller), { includeHidden: true })
      : await listLandingProducts(caller.companyId, scopeOf(caller));
    return v1Ok(requestId, { products });
  } catch (error) {
    return v1ErrorResponse(requestId, error);
  }
}
