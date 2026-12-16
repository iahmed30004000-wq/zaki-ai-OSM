import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { requireContext } from '@/lib/geo-context';
import { requirePermission } from '@/lib/authorization';
import { apiErrorResponse } from '@/lib/api-error';
import { deskPieceLines } from '@/lib/piece-correction/desk';
import { addOnUnitsBack, lineUnitsBack } from '@/lib/returning-units';
import { storeIsPlaced } from '@/lib/warehouse-intake';
import { warehousesOfStore, warehousesReachedBy } from '@/lib/warehouses';
import { readDeskStock } from '@/lib/returns-desk-stock';

/**
 * GET /api/ops/returns/pieces?orderId=[&warehouseId=] — what the returns desk needs to receive ONE order (`ops.returns`):
 *
 *   lines   the lines to inspect piece by piece: a product with «تصحيح الألوان بالقطعة» on (7/12), or — the owner, 16/12 — any
 *           product with more than one active colour (`deskAsksColour`). `[]` for any other order: the dialog is the one it was.
 *   stock   16/12: «الكل · محجوز · متاح هلق» of each product of the parcel — and of each colour of the products in `lines` — in the
 *           place the receipt will write to (`returns-desk-stock.ts`): a placed store's warehouse named in `warehouseId` (absent: the
 *           warehouse the parcel left from, as the receipt itself falls back), or a store that is not placed, its one shelf. Only a
 *           warehouse the receipt dialog offers is read (the store's country, running, reached by the person — the very list of
 *           `GET …/returns/warehouses`); `null` when there is no such place yet or the figures could not be read.
 *   lineProducts  which product each line of the parcel is (items and add-ons, by the ids the returns list gives its lines).
 *
 * Combination ids and labels, product ids and quantities only: no customer, no money. Its own door so the returns LIST is read
 * exactly as before; the dialog reads it once when it opens, and once more when the receiving warehouse changes.
 */
export async function GET(req: Request) {
  try {
    const { user, companyId, storeId } = await requireContext();
    await requirePermission('ops.returns');
    const params = new URL(req.url).searchParams;
    const orderId = params.get('orderId');
    if (!orderId) return NextResponse.json({ error: 'رقم الطلب مطلوب' }, { status: 400 });
    // Absent: the receipt's own fallback (the warehouse the parcel left from). Present and empty: the dialog has none chosen yet.
    const raw = params.get('warehouseId');
    const asked = raw === null ? undefined : raw.trim() || null;
    const order = await db.order.findFirst({
      where: { id: orderId, companyId, storeId },
      select: {
        id: true,
        sourceWarehouseId: true,
        items: { select: { id: true, productId: true, productName: true, quantity: true, freeQuantity: true, deliveredQty: true } },
        addOns: { select: { id: true, productId: true, quantity: true } },
      },
    });
    if (!order) return NextResponse.json({ error: 'الطلب غير موجود' }, { status: 404 });
    const lines = (await deskPieceLines(db, { companyId, orders: [order] })).get(order.id) ?? [];

    // WHERE THE RECEIPT WILL WRITE: the rule of `return-receipt.ts` — a placed store, the named warehouse or the one it left from.
    let place: { warehouseId: string | null } | null = { warehouseId: null };
    if (await storeIsPlaced(storeId)) {
      const wanted = asked === undefined ? order.sourceWarehouseId ?? null : asked;
      if (!wanted) {
        place = null;
      } else {
        const own = await warehousesOfStore(companyId, storeId);
        const found = own.find((w) => w.id === wanted);
        if (!found) return NextResponse.json({ error: 'المخزن غير موجود', code: 'WAREHOUSE_NOT_FOUND' }, { status: 404 });
        const reached = await warehousesReachedBy(user, companyId, [{ ...found, companyId }]);
        if (reached.length === 0) {
          return NextResponse.json({ error: 'هالمخزن مش من مخازنك.', code: 'WAREHOUSE_NOT_REACHED' }, { status: 403 });
        }
        place = { warehouseId: found.id };
      }
    }

    const items = order.items ?? [];
    const addOns = order.addOns ?? [];
    const lineProducts: Record<string, string> = {};
    for (const i of items) lineProducts[i.id] = i.productId;
    for (const a of addOns) lineProducts[a.id] = a.productId;
    const productIds = [
      ...items.filter((i) => lineUnitsBack(i) > 0).map((i) => i.productId),
      ...addOns.filter((a) => addOnUnitsBack(items, a) > 0).map((a) => a.productId),
    ];
    const colourProductIds = lines.map((l) => lineProducts[l.orderItemId]).filter((id): id is string => !!id);
    const stock = place
      ? await readDeskStock(db, { companyId, storeId, warehouseId: place.warehouseId, productIds, colourProductIds })
      : null;
    return NextResponse.json({ lines, stock, lineProducts });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
