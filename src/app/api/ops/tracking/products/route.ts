import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { requireContext } from '@/lib/geo-context';
import { requirePermission } from '@/lib/authorization';
import { apiErrorResponse } from '@/lib/api-error';
import { storeProductChoices } from '@/lib/ops-product-choices';

/**
 * GET /api/ops/tracking/products — «المنتج»: the store's products to filter the shipment follow-up by (16/12).
 *
 *   { products: [{ id, name, sku }, …] }
 *
 * Asked of the follow-up's own key (`ops.track`), like the list it narrows. Names and codes only — no price, no stock, no
 * customer — of THIS store (`ops-product-choices.ts`).
 */
export async function GET() {
  try {
    const { companyId, storeId } = await requireContext();
    await requirePermission('ops.track');
    return NextResponse.json({ products: await storeProductChoices(db, { companyId, storeId }) });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
