import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { requireContext } from '@/lib/geo-context';
import { requirePermission } from '@/lib/authorization';
import { inStore } from '@/lib/store-filter';
import { apiErrorResponse } from '@/lib/api-error';
import { placedWarehouseChoices } from '@/lib/placed-warehouse-choices';
import { PAGE_READ } from '@/lib/stock-buckets-page';
import { readVariantShelf } from '@/lib/variant-shelf';

/**
 * GET /api/inventory/receive-options?product=<id> (inventory.adjust) — the rows of the «استلام» window's table for a product
 * with colours or sizes: each combination that is on sale, and how many are on the shelf now. Read only.
 *
 *   { combinations: [{ variantId, label, onShelf, warehouses?: { [warehouseId]: onShelf } }] }
 *
 * THE KEY IS THE RECEIVE DOOR'S OWN: a keeper who may put goods in is told what she is filling in, whether or not she may open
 * the products screens (`products.view`, which `GET /api/products/[id]/variants` asks). No price and no cost is in the answer.
 * The figure is the SHELF (`variant-shelf`: the count less what is with the courier) — what a person standing there finds; a
 * placed store's is per warehouse she reaches. `null` = it could not be read: the window shows a dash and still receives.
 */
export async function GET(req: Request) {
  try {
    const { user, companyId, storeId } = await requireContext();
    await requirePermission('inventory.adjust');

    const id = new URL(req.url).searchParams.get('product')?.trim() ?? '';
    const product = id ? await db.product.findFirst({ where: { id, ...inStore(companyId, storeId) }, select: { id: true } }) : null;
    if (!product) return NextResponse.json({ error: 'المنتج غير موجود في شركتك' }, { status: 404 });

    const rows = await db.productVariant.findMany({
      where: { companyId, productId: product.id, status: 'ACTIVE' },
      orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }],
      select: { id: true, label: true },
    });
    if (rows.length === 0) return NextResponse.json({ combinations: [] });

    const choices = await placedWarehouseChoices(user, companyId, storeId);
    const shelf = await readVariantShelf(db, {
      companyId,
      productId: product.id,
      storeId,
      warehouseIds: choices?.warehouses.map((w) => w.id) ?? [],
      options: PAGE_READ,
    });
    return NextResponse.json({
      combinations: rows.map((r) => ({
        variantId: r.id,
        label: r.label,
        onShelf: shelf?.combinations[r.id]?.onShelf ?? null,
        ...(choices
          ? { warehouses: Object.fromEntries(choices.warehouses.map((w) => [w.id, shelf?.warehouses?.[w.id]?.[r.id]?.onShelf ?? null])) }
          : {}),
      })),
    });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
