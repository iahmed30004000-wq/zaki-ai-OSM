# a-shipment-is-made-only-with-a-courier-of-this-store.test.ts

A failing vitest test: it fails on `7af334d` and must pass after the fix. Kept here as text; to run it see [../README.md](../README.md).

Proves:

- **A-126** — A courier of another store — or one switched off — is accepted by its id on eight doors: its fees are changed, and this store's orders, batches and statements are tied to it

```ts
import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * AUDIT (shipping) — which courier «إنشاء شحنة» accepts.
 *
 * `src/lib/couriers/scope.ts` states the rule: «a courier belongs to ONE store … `storeId = null` means NOT PLACED YET …
 * unusable … One function, used by every listing and every guard … the one that drifts here creates a parcel under another
 * store's account, with the money coming back to the wrong books.» The screen's list obeys it (`/api/ops/references` →
 * `courierScope(companyId, storeId)` + `isActive`), and so does the dispatch door.
 *
 * The door that creates the batch does not: `POST /api/ops/shipments` reads the courier with
 * `db.deliveryProvider.findFirst({ where: { id: deliveryProviderId, companyId } })` (`route.ts:370`) — the company only.
 * A courier of another store, one not placed in any store, or one switched off after the screen loaded its list is
 * accepted, a batch is opened for it in THIS store and the orders are priced and stamped with it.
 *
 * The CORRECT behaviour asserted here: such a courier is refused and nothing is written.
 *
 * The courier table below answers `findFirst` by the `where` it is given, so a fix that asks with `courierScope` (and
 * `isActive`), or one that reads the row and judges it with `courierBelongsToStore`, both pass.
 *
 * Mocks copied from `src/app/api/ops/a-batch-ends-the-hold.test.ts`.
 */

const { db, requireContext, shipmentBlocks, resolveDeliveryFee, logAudit, couriers } = vi.hoisted(() => ({
  db: {
    store: { findFirst: vi.fn() },
    deliveryProvider: { findFirst: vi.fn() },
    order: { findMany: vi.fn(), update: vi.fn() },
    shippingBatch: { findFirst: vi.fn(), count: vi.fn(), create: vi.fn() },
    orderStatusLog: { create: vi.fn() },
    orderActivity: { create: vi.fn() },
    $transaction: vi.fn(),
  },
  requireContext: vi.fn(),
  shipmentBlocks: vi.fn(),
  resolveDeliveryFee: vi.fn(),
  logAudit: vi.fn(),
  couriers: { rows: [] as { id: string; companyId: string; storeId: string | null; isActive: boolean; apiEnabled: boolean; name: string }[] },
}));

vi.mock('@/lib/db', () => ({ db }));
vi.mock('@/lib/geo-context', () => ({ requireContext: (...a: unknown[]) => requireContext(...a) }));
vi.mock('@/lib/authorization', () => ({ requirePermission: vi.fn(), can: () => true }));
vi.mock('@/lib/audit', () => ({ logAudit: (...a: unknown[]) => logAudit(...a) }));
vi.mock('@/lib/operations', () => ({ shipmentBlocks: (...a: unknown[]) => shipmentBlocks(...a) }));
vi.mock('@/lib/delivery-fees', async (orig) => ({
  ...(await orig<typeof import('@/lib/delivery-fees')>()),
  resolveDeliveryFee: (...a: unknown[]) => resolveDeliveryFee(...a),
}));

import { POST as createShipment } from '@/app/api/ops/shipments/route';

const OURS = '11111111-1111-4111-8111-111111111101';
const OTHER_STORE = '11111111-1111-4111-8111-111111111102';
const NOT_PLACED = '11111111-1111-4111-8111-111111111103';
const SWITCHED_OFF = '11111111-1111-4111-8111-111111111104';
const ORDER_ID = '22222222-2222-4222-8222-222222222222';
const BATCH_ID = '33333333-3333-4333-8333-333333333333';

const order = () => ({
  id: ORDER_ID, orderNumber: 'JO-2026-0606', companyId: 'c1', storeId: 's1', customerId: 'cu1', regionId: 'r1',
  confirmationStatus: 'CONFIRMED', shippingStatus: 'NOT_READY', shippedAt: null, labelPrintedAt: null,
  shippingBatchId: null, priceIncludesDelivery: false, deliveryProviderId: null, version: 4,
  shipHoldUntil: null, shipHoldReason: null,
  items: [{ quantity: 1, freeQuantity: 0, reservedQty: 1, unitPrice: 20, discountShare: 0, lineTotal: 20 }],
  addOns: [],
});

const ship = async (courier: string) => {
  const res = await createShipment(
    new Request('http://localhost/api/ops/shipments', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ deliveryProviderId: courier, orderIds: [ORDER_ID] }),
    })
  );
  return {
    made: res.status === 201,
    batchOpenedFor: (db.shippingBatch.create.mock.calls[0]?.[0] as { data: { deliveryProviderId: string } } | undefined)?.data.deliveryProviderId ?? null,
    ordersStamped: db.order.update.mock.calls.length,
  };
};

/** Prisma's `findFirst` over the little table: every plain key of the `where` must equal the row's. */
function findCourier(where: Record<string, unknown>) {
  return (
    couriers.rows.find((r) =>
      Object.entries(where).every(([k, v]) => {
        if (v === null || ['string', 'boolean', 'number'].includes(typeof v)) return (r as Record<string, unknown>)[k] === v;
        if (k === 'id' && v && typeof v === 'object' && 'in' in (v as object)) return ((v as { in: string[] }).in ?? []).includes(r.id);
        return true; // relation filters and the like are not what this file is about
      })
    ) ?? null
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  couriers.rows = [
    { id: OURS, companyId: 'c1', storeId: 's1', isActive: true, apiEnabled: false, name: 'شركة هذا المتجر' },
    { id: OTHER_STORE, companyId: 'c1', storeId: 's2', isActive: true, apiEnabled: false, name: 'شركة متجر آخر' },
    { id: NOT_PLACED, companyId: 'c1', storeId: null, isActive: true, apiEnabled: false, name: 'شركة غير مُسنَدة' },
    { id: SWITCHED_OFF, companyId: 'c1', storeId: 's1', isActive: false, apiEnabled: false, name: 'شركة موقوفة' },
  ];
  requireContext.mockResolvedValue({
    user: { id: 'u1', role: 'WAREHOUSE', name: 'موظف تجريبي' },
    companyId: 'c1', storeId: 's1',
    country: { minorUnit: 2, allowNegativeStock: false },
  });
  db.deliveryProvider.findFirst.mockImplementation(async ({ where }: { where: Record<string, unknown> }) => findCourier(where));
  db.order.findMany.mockResolvedValue([order()]);
  shipmentBlocks.mockResolvedValue([]);
  resolveDeliveryFee.mockResolvedValue({ fee: 3, lateThresholdDays: 5, returnFee: 0, source: 'TABLE' });
  db.shippingBatch.findFirst.mockResolvedValue(null);
  db.shippingBatch.count.mockResolvedValue(0);
  db.shippingBatch.create.mockResolvedValue({ id: BATCH_ID, batchNumber: 'BATCH-1' });
  db.$transaction.mockImplementation(async (fn: (tx: unknown) => unknown) => fn(db));
  db.order.update.mockResolvedValue({});
  db.orderStatusLog.create.mockResolvedValue({});
  db.orderActivity.create.mockResolvedValue({});
  logAudit.mockResolvedValue(undefined);
});

describe('«إنشاء شحنة» in store s1', () => {
  it('control — with the store\'s own active courier the shipment is made', async () => {
    expect(await ship(OURS)).toEqual({ made: true, batchOpenedFor: OURS, ordersStamped: 1 });
  });

  it.each([
    ['a courier that belongs to ANOTHER store of the company', OTHER_STORE],
    ['a courier not placed in any store («غير مُسنَدة لأي متجر — لا يمكن استعمالها حتى تُسنَد»)', NOT_PLACED],
    ['a courier switched off («موقوفة») after the screen loaded its list', SWITCHED_OFF],
  ])('refuses %s — no batch, no order stamped', async (_name, courier) => {
    expect(await ship(courier)).toEqual({ made: false, batchOpenedFor: null, ordersStamped: 0 });
  });
});
```
