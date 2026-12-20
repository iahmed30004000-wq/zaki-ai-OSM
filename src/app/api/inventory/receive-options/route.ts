import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { requireContext } from '@/lib/geo-context';
import { can, requirePermission } from '@/lib/authorization';
import { countableVariants } from '@/lib/count-variants';
import { inStore } from '@/lib/store-filter';
import { apiErrorResponse } from '@/lib/api-error';
import { placedWarehouseChoices } from '@/lib/placed-warehouse-choices';
import { PAGE_READ } from '@/lib/stock-buckets-page';
import { warehousesUnderCount } from '@/lib/stock-count-freeze';
import { readVariantShelf } from '@/lib/variant-shelf';

/**
 * GET /api/inventory/receive-options?product=<id> (inventory.adjust) — the rows of the «استلام» window's table for a product
 * with colours or sizes: each combination that is on sale, and how many are on the shelf now. Read only.
 *
 *   { combinations: [{ variantId, label, onShelf }] }                                a store that is not placed
 *   { combinations: [{ variantId, label, warehouses: { [warehouseId]: onShelf } }] }   a placed store: no whole-store figure
 *
 * THE KEY IS THE RECEIVE DOOR'S OWN: a keeper who may put goods in is told what she is filling in, whether or not she may open
 * the products screens (`products.view`, which `GET /api/products/[id]/variants` asks). No price and no cost is in the answer.
 * The figure is the SHELF (`variant-shelf`: the count less what is with the courier) — what a person standing there finds; a
 * placed store's is per warehouse she reaches. `null` = it could not be read: the window shows a dash and still receives.
 *
 * A COUNT STAYS BLIND: while a sheet of a warehouse is open, this very figure is what the counter must not be told, so it is
 * `null` there for everyone but who approves counts (`inventory.count_approve`, the sheet's own rule). Nothing can be received
 * into that warehouse meanwhile anyway.
 *
 * `&for=count` — the rows of «جرد مخزون» (20/12): `{ combinations: [{ variantId, label }] }`, the colours that count must name
 * (`count-variants.countableVariants`) and NO figure, for anybody: who counts is not told what the system holds of a colour.
 */
export async function GET(req: Request) {
  try {
    const { user, companyId, storeId } = await requireContext();
    await requirePermission('inventory.adjust');

    const query = new URL(req.url).searchParams;
    const id = query.get('product')?.trim() ?? '';
    const product = id ? await db.product.findFirst({ where: { id, ...inStore(companyId, storeId) }, select: { id: true } }) : null;
    if (!product) return NextResponse.json({ error: 'المنتج غير موجود في شركتك' }, { status: 404 });

    if (query.get('for') === 'count') {
      const asked = await countableVariants(db, companyId, product.id);
      return NextResponse.json({ combinations: asked.map((c) => ({ variantId: c.id, label: c.label })) });
    }

    const rows = await db.productVariant.findMany({
      where: { companyId, productId: product.id, status: 'ACTIVE' },
      orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }],
      select: { id: true, label: true },
    });
    if (rows.length === 0) return NextResponse.json({ combinations: [] });

    const choices = await placedWarehouseChoices(user, companyId, storeId);
    const blind = choices && !can(user, 'inventory.count_approve') ? await warehousesUnderCount(db, choices.warehouses.map((w) => w.id)) : null;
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
        ...(choices
          ? { warehouses: Object.fromEntries(choices.warehouses.map((w) => [w.id, blind?.has(w.id) ? null : shelf?.warehouses?.[w.id]?.[r.id]?.onShelf ?? null])) }
          : { onShelf: shelf?.combinations[r.id]?.onShelf ?? null }),
      })),
    });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
