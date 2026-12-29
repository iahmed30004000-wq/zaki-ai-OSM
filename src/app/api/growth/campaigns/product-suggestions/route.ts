import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { requireContext } from '@/lib/geo-context';
import { requirePermission } from '@/lib/authorization';
import { apiErrorResponse } from '@/lib/api-error';
import { inStore } from '@/lib/store-filter';
import { SUGGEST_MIN_CHARS, readMinChars, suggestProducts } from '@/lib/campaign-product-suggest';

/**
 * GET /api/growth/campaigns/product-suggestions?minChars=4 — «اقترح منتجاً للحملات بلا منتج» (26/12).
 *
 * READS ONLY. The campaigns of THIS store that advertise no product at all (no `productId`, and no landing page naming one — the
 * `campaignProductId` rule), the store's products, and the proposals `suggestProducts` makes from their names. Nothing is written
 * here: the person confirms in the screen, and the bulk door (`POST …/bulk`, action `setProducts`) writes. The one number,
 * `minChars` (default 4, 2–20), is the screen's. Needs `campaigns.manage` — the key of the write it prepares.
 */
export async function GET(req: Request) {
  try {
    const { companyId, storeId } = await requireContext();
    await requirePermission('campaigns.manage');
    const minChars = readMinChars(new URL(req.url).searchParams.get('minChars'));

    const [campaigns, products] = await Promise.all([
      db.campaign.findMany({
        where: { ...inStore(companyId, storeId), productId: null, OR: [{ landingPageId: null }, { landingPage: { productId: null } }] },
        select: { id: true, name: true },
        orderBy: { createdAt: 'desc' },
        take: 2000,
      }),
      db.product.findMany({ where: inStore(companyId, storeId), select: { id: true, name: true }, orderBy: { name: 'asc' }, take: 2000 }),
    ]);

    return NextResponse.json({
      minChars,
      limits: { min: SUGGEST_MIN_CHARS.min, max: SUGGEST_MIN_CHARS.max, default: SUGGEST_MIN_CHARS.default },
      withoutProduct: campaigns.length,
      products,
      suggestions: suggestProducts(campaigns, products, minChars),
    });
  } catch (e) {
    return apiErrorResponse(e);
  }
}
