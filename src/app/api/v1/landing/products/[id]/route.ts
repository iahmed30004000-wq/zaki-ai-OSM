import { requireSystemToken } from '@/lib/v1/system-token';
import { LANDING_DOOR, scopeOf } from '@/lib/v1/landing-country';
import { requestIdOf, v1ErrorResponse, v1Ok } from '@/lib/v1/door';
import { includeHiddenAsked, readLandingProduct } from '@/lib/v1/landing-door';

interface Ctx {
  params: Promise<{ id: string }>;
}

/**
 * GET /api/v1/landing/products/:id — one product, as its page shows it. `?include_hidden=1` adds the hidden rescue
 * offers, each offer then carrying `hidden` — for a page whose owner switched «show hidden offer» on (2026-12-04).
 */
export async function GET(req: Request, ctx: Ctx) {
  const requestId = requestIdOf(req);
  try {
    const caller = await requireSystemToken(req, 'products.read', LANDING_DOOR);
    const { id } = await ctx.params;
    const product = includeHiddenAsked(req)
      ? await readLandingProduct(caller.companyId, id, scopeOf(caller), { includeHidden: true })
      : await readLandingProduct(caller.companyId, id, scopeOf(caller));
    return v1Ok(requestId, product);
  } catch (error) {
    return v1ErrorResponse(requestId, error);
  }
}
