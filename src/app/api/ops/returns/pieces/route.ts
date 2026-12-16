import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { requireContext } from '@/lib/geo-context';
import { can, requirePermission } from '@/lib/authorization';
import { apiErrorResponse } from '@/lib/api-error';
import { deskAsksColour, deskColourSettings, deskPieceLines } from '@/lib/piece-correction/desk';
import { addOnUnitsBack, lineUnitsBack } from '@/lib/returning-units';
import { storeIsPlaced } from '@/lib/warehouse-intake';
import { warehousesOfStore, warehousesReachedBy } from '@/lib/warehouses';
import { readDeskStock, type DeskStock } from '@/lib/returns-desk-stock';

/**
 * GET /api/ops/returns/pieces?orderId=[&warehouseId=][&stock=0|&stockOnly=1] — what the returns desk needs to receive ONE order (`ops.returns`):
 *
 *   lines   the lines to inspect piece by piece: a product with «تصحيح الألوان بالقطعة» on (7/12), or — the owner, 16/12 — any
 *           product with more than one active colour (`deskAsksColour`) — that one for the figures ONLY (`required: false`: the
 *           dialog never sends its pieces, the receipt is by count). `[]` for any other order: the dialog is the one it was.
 *   stock   16/12: «الكل · محجوز · متاح هلق» of each product of the parcel — and of each colour of the products in `lines` — in the
 *           place the receipt will write to (`returns-desk-stock.ts`): a placed store's warehouse named in `warehouseId` (absent: the
 *           warehouse the parcel left from, as the receipt itself falls back; empty: none chosen yet, no figures), or a store that is
 *           not placed, its one shelf. A NAMED warehouse must be one the dialog offers (the store's country, running, reached by the
 *           person — the list of `GET …/returns/warehouses`): 404 / 403 otherwise; the fallback that is not is just no figures.
 *           Only for a holder of `inventory.view` (the key of every other stock door): anyone else gets `stock: null` and
 *           `stockHidden: true`. `null` too when there is no place yet or the figures could not be read.
 *   lineProducts  which product each line of the parcel is (items and add-ons, by the ids the returns list gives its lines).
 *
 * The dialog reads the lines once when it opens (`stock=0`), and the figures once the place is known and again on each warehouse
 * change (`stockOnly=1`, which reads no line). Combination ids and labels, product ids and quantities only: no customer, no money.
 * Its own door so the returns LIST is read exactly as before.
 */
export async function GET(req: Request) {
  try {
    const { user, companyId, storeId } = await requireContext();
    await requirePermission('ops.returns');
    const params = new URL(req.url).searchParams;
    const orderId = params.get('orderId');
    if (!orderId) return NextResponse.json({ error: 'رقم الطلب مطلوب' }, { status: 400 });
    // `stock=0`: the lines only (the dialog's first read). `stockOnly=1`: the figures only (each place the dialog names).
    const wantLines = params.get('stockOnly') !== '1';
    const wantStock = params.get('stock') !== '0';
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
    const items = order.items ?? [];
    const addOns = order.addOns ?? [];
    const lineProducts: Record<string, string> = {};
    for (const i of items) lineProducts[i.id] = i.productId;
    for (const a of addOns) lineProducts[a.id] = a.productId;
    const lines = wantLines ? (await deskPieceLines(db, { companyId, orders: [order] })).get(order.id) ?? [] : null;
    const answer = (stock: DeskStock | null, extra: Record<string, unknown> = {}) =>
      NextResponse.json({ ...(lines ? { lines } : {}), stock, lineProducts, ...extra });
    if (!wantStock) return answer(null);

    // WHO SEES STOCK: the key every other stock door asks. Without it the dialog says why it shows no figures — the lines still come.
    if (!can(user, 'inventory.view')) return answer(null, { stockHidden: true });

    // WHERE THE RECEIPT WILL WRITE: the rule of `return-receipt.ts` — a placed store, the named warehouse or the one it left from.
    let warehouseId: string | null = null;
    if (await storeIsPlaced(storeId)) {
      const wanted = asked === undefined ? order.sourceWarehouseId ?? null : asked;
      if (!wanted) return answer(null);
      const own = await warehousesOfStore(companyId, storeId);
      const found = own.find((w) => w.id === wanted);
      const reached = found ? await warehousesReachedBy(user, companyId, [{ ...found, companyId }]) : [];
      if (!found || reached.length === 0) {
        // Only a warehouse the dialog NAMED is refused; the fallback (the one it left from, stopped or out of reach) is just no figures.
        if (asked === undefined) return answer(null);
        return !found
          ? NextResponse.json({ error: 'المخزن غير موجود', code: 'WAREHOUSE_NOT_FOUND' }, { status: 404 })
          : NextResponse.json({ error: 'هالمخزن مش من مخازنك.', code: 'WAREHOUSE_NOT_REACHED' }, { status: 403 });
      }
      warehouseId = found.id;
    }

    const productIds = [
      ...items.filter((i) => lineUnitsBack(i) > 0).map((i) => i.productId),
      ...addOns.filter((a) => addOnUnitsBack(items, a) > 0).map((a) => a.productId),
    ];
    // The colours asked about: the lines just read, or — figures only — the same rule (`deskAsksColour`) on the lines coming back.
    let colourProductIds: string[];
    if (lines) {
      colourProductIds = lines.map((l) => lineProducts[l.orderItemId]).filter((id): id is string => !!id);
    } else {
      const settings = await deskColourSettings(db, companyId, items.map((i) => i.productId));
      colourProductIds = items.filter((i) => lineUnitsBack(i) > 0 && deskAsksColour(settings.get(i.productId))).map((i) => i.productId);
    }
    return answer(await readDeskStock(db, { companyId, storeId, warehouseId, productIds, colourProductIds }));
  } catch (error) {
    return apiErrorResponse(error);
  }
}
