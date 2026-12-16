import { NextResponse } from 'next/server';
import { readLimit, readPage } from '@/lib/numeric-input';
import { db } from '@/lib/db';
import { nextBatchNumber, retryOnTakenNumber } from '@/lib/batch-number';
import { requireContext } from '@/lib/geo-context';

import { logAudit } from '@/lib/audit';
import { can } from '@/lib/authorization';
import { apiErrorResponse } from '@/lib/api-error';
import { courierCityGaps } from '@/lib/couriers/city-gaps';
import { courierScope } from '@/lib/couriers/scope';
import { ShipmentPlaceRefused, shipmentPlace, shipmentPlaceBody, shipmentWarehouseChoices } from '@/lib/shipment-warehouse';
import { reachesWarehouse, warehousesReachedBy } from '@/lib/warehouses';

/**
 * GET  /api/shipping-batches — company-scoped list (with order counts)
 * POST /api/shipping-batches — create batch (orders.change_status holders)
 *
 * Batch numbering is server-generated: SB-<year>-<####> per company.
 */
export async function GET(req: Request) {
  try {
    const { user, companyId, storeId } = await requireContext();
    // The key of the screen that reads it (route-registry: /ops/batches): `ops.batches` (PR-8). It asked the packing key OR
    // the tracking key before, and nothing at all before that — any signed-in member of the store read every batch, its
    // courier and who made it. The migration gave the box to everybody who held either, so nobody lost the page.
    if (!can(user, 'ops.batches')) {
      return NextResponse.json({ error: 'دفعات الشحن ليست من صلاحيّاتك.', errorAr: 'دفعات الشحن ليست من صلاحيّاتك.' }, { status: 403 });
    }
    const { searchParams } = new URL(req.url);
    const page = readPage(searchParams);
    const limit = readLimit(searchParams, 50, 100);

    /*
     * W4c — A PLACED STORE ONLY: the warehouses the screen's picker offers, `?warehouse=` narrows the list to one of them,
     * and every batch carries the name of the warehouse it leaves from. For a store that is not placed `warehouses` is
     * null: the parameter is not read, the read below is the one it always was, and the answer has no new field.
     */
    const warehouses = await shipmentWarehouseChoices(db, { companyId, storeId, reached: (ws) => warehousesReachedBy(user, companyId, ws) });
    const askedWarehouse = searchParams.get('warehouse');
    const onlyWarehouse = warehouses && askedWarehouse && warehouses.some((w) => w.id === askedWarehouse) ? askedWarehouse : null;
    const listWhere = { companyId, storeId, ...(onlyWarehouse ? { warehouseId: onlyWarehouse } : {}) };

    const [total, batches] = await Promise.all([
      db.shippingBatch.count({ where: listWhere }),
      db.shippingBatch.findMany({
        where: listWhere,
        include: {
          // `apiEnabled` decides whether "رحّل إلى الشركة" means anything
          // for this batch: a manual courier has no server to send to.
          provider: { select: { id: true, name: true, code: true, kind: true, apiEnabled: true, adapterCode: true } },
          creator: { select: { id: true, name: true } },
          _count: { select: { orders: true } },
          ...(warehouses ? { warehouse: { select: { id: true, name: true } } } : {}),
        },
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
    ]);

    // A WARNING BEFORE THE PRESS (RV166): the parcels of an open trolley that the courier has no city id for.
    const gaps = await courierCityGaps({
      companyId,
      storeId,
      batches: batches.map((b) => ({ id: b.id, status: b.status, deliveryProviderId: b.deliveryProviderId })),
    });

    /*
     * WHAT «خرج للتوصيل لكل الدفعة» WOULD MOVE (2/11): the parcels of each batch still at «مشحون». The button is drawn only
     * for a batch that has some, and says how many on its face; the press counts them again, itself, when it is pressed.
     * One grouped count for the whole page — never one query per batch.
     */
    const waiting = batches.length
      ? await db.order.groupBy({
          by: ['shippingBatchId'],
          where: { companyId, storeId, shippingBatchId: { in: batches.map((b) => b.id) }, shippingStatus: 'SHIPPED' },
          _count: { _all: true },
        })
      : [];
    const shippedCounts = new Map<string, number>(waiting.map((w) => [w.shippingBatchId as string, w._count._all]));

    return NextResponse.json({
      ...(warehouses ? { warehouses } : {}),
      batches: batches.map((b) => ({ ...b, courierCityGap: gaps.get(b.id) ?? null, shippedCount: shippedCounts.get(b.id) ?? 0 })),
      pagination: { total, page, limit, totalPages: Math.ceil(total / limit) },
    });
  } catch (error) {
    // A refusal is a refusal, not «خطأ داخلي» with a 400.
    return apiErrorResponse(error);
  }
}

export async function POST(req: Request) {
  try {
    const { user, companyId, storeId } = await requireContext();
    if (!can(user, 'orders.change_status')) {
      return NextResponse.json({ error: 'Forbidden: cannot manage shipping batches', errorAr: 'إدارة دفعات الشحن ليست من صلاحيّاتك.' }, { status: 403 });
    }

    const body = await req.json();
    const { deliveryProviderId, notes, warehouseId } = body as { deliveryProviderId?: string; notes?: string; warehouseId?: unknown };

    let providerId: string | null = null;
    if (deliveryProviderId) {
      // F-12 · A-126: a trolley is opened only on a courier of THIS store that is switched on (`couriers/scope.ts`).
      const provider = await db.deliveryProvider.findFirst({ where: { id: deliveryProviderId, ...courierScope(companyId, storeId), isActive: true } });
      if (!provider) return NextResponse.json({ error: 'Provider not found in this store', errorAr: 'شركة الشحن هاي مش من شركات هالمتجر، أو موقوفة.' }, { status: 404 });
      providerId = provider.id;
    }

    // W4a: a store placed in warehouses names the warehouse the trolley leaves from (one she reaches); `null` for a store
    // that is not placed, and nothing below changes for it.
    const place = await shipmentPlace(db, { companyId, storeId, warehouseId, mayUse: (w) => reachesWarehouse(user, companyId, w) });

    // One open trolley per courier: everything going to them rides on the
    // same batch until it is handed over. A second open batch splits one
    // pickup into two lists nobody can tell apart afterwards.
    if (providerId) {
      const open = await db.shippingBatch.findFirst({
        // W4a: and per warehouse of a placed store — a trolley never mixes warehouses.
        where: { companyId, storeId, deliveryProviderId: providerId, status: 'READY', ...(place ? { warehouseId: place.id } : {}) },
        orderBy: { createdAt: 'desc' },
      });
      if (open) {
        return NextResponse.json({ batch: open, reused: true });
      }
    }

    // Server-generated batch number (company-scoped sequence with retry)
    // F-16 · A-043: the highest number that exists + 1 (never a count of rows); a number another press took first is read again.
    let batchNumber = '';
    const batch = await retryOnTakenNumber(async () => {
      batchNumber = await nextBatchNumber(db, companyId, 'SB', 5);
      return db.shippingBatch.create({
        data: {
          companyId,            // session-derived
          storeId,              // selected store
          batchNumber,          // server-generated
          deliveryProviderId: providerId,
          createdById: user.id, // server-derived actor
          notes: notes?.trim() || null,
          ...(place ? { warehouseId: place.id } : {}),
        },
        include: { provider: { select: { id: true, name: true, code: true, kind: true, apiEnabled: true, adapterCode: true } } },
      });
    });

    await logAudit({
      companyId, userId: user.id, action: 'SHIPPING_BATCH_CREATED',
      entity: 'ShippingBatch', entityId: batch.id,
      newData: { batchNumber, providerId, by: user.name },
    });

    return NextResponse.json({ success: true, batch });
  } catch (error: any) {
    if (error instanceof ShipmentPlaceRefused) return NextResponse.json(shipmentPlaceBody(error), { status: error.status });
    // P2002 duplicate batch number under race → generic conflict
    return NextResponse.json({ error: 'حدث خطأ داخلي' }, { status: 400 });
  }
}
