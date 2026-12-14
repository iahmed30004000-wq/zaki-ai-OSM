import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { requireContext } from '@/lib/geo-context';
import { authorize } from '@/lib/authorization';
import { inStore } from '@/lib/store-filter';
import { apiErrorResponse } from '@/lib/api-error';
import { placedWarehouseChoices } from '@/lib/placed-warehouse-choices';
import { PAGE_READ } from '@/lib/stock-buckets-page';
import { readVariantShelf } from '@/lib/variant-shelf';

/**
 * GET /api/products/[id]/variants/stock — WHERE EACH COLOUR'S PIECES ARE (the owner's model of 13/12). Read only.
 *
 *   { shelf: { combinations: { [id]: { onHand, offShelf, onShelf, buckets } }, warehouses?: { [warehouseId]: { [id]: { onHand, offShelf, onShelf } } }, gap } | null }
 *
 * The colour card's count box is the SHELF (`lib/variant-shelf.ts`): what a person standing there finds, which is the stored count
 * less the pieces that are off the shelf (with the courier, or packed and waiting). The card reads its starting figure — and the
 * columns «محجوز · مشحون · متاح» and the line «فرق الألوان عن الدفعات» — from here, and the save (`PUT …/variants`) sends the figure
 * back as the basis of what she typed.
 *
 * It is a door of its own, beside `GET …/variants`, on purpose: that one answers exactly what it always answered (a store that never
 * counted by shelf, an old page, the stock documents' combination boxes all read it). `shelf` is `null` — and the card keeps
 * working with the figures it has — when the read could not be made (`readVariantShelf`: one read-only snapshot, the page's own
 * ceiling). WHO: the card's own key — whoever sees the colours' counts sees these, the same quantities read another way.
 */
export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await ctx.params;
    const { user, companyId, storeId } = await requireContext();
    const product = await db.product.findFirst({
      where: { id, ...inStore(companyId, storeId) },
      select: { id: true, companyId: true, storeId: true, categoryId: true },
    });
    if (!product || product.companyId !== companyId) return NextResponse.json({ error: 'المنتج غير موجود' }, { status: 404 });
    if (!authorize(user, 'products.view', product).allowed) {
      return NextResponse.json({ error: 'عرض المنتجات ليس من صلاحيّاتك.' }, { status: 403 });
    }
    // A placed store counts per warehouse: the ones this person may count in — the very list the card offers and the save accepts.
    const choices = await placedWarehouseChoices(user, companyId, product.storeId);
    const shelf = await readVariantShelf(db, {
      companyId,
      productId: product.id,
      storeId: product.storeId,
      warehouseIds: choices?.warehouses.map((w) => w.id) ?? [],
      options: PAGE_READ,
    });
    return NextResponse.json({ shelf });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
