# a-held-parcel-rebatched-does-not-keep-a-waybill-that-says-something-else.test.ts

A failing vitest test: it fails on `7af334d` and must pass after the fix. Kept here as text; to run it see [../README.md](../README.md).

Proves:

- **A-045** — «إنشاء شحنة» writes a new courier, fee and COD and keeps the old waybill seal and the hand-typed barcode

```ts
import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * AUDIT (shipping) — the waybill that stays on a postponed packed parcel.
 *
 * «أجّل الشحن» on an open trolley (`holdFromTrolley`, `src/lib/order-cancel.ts:552-561`) keeps, for a courier nobody
 * calls, the printed waybill stamp (`labelPrintedAt`), the hand-typed barcode (`trackingNumber`) and the courier
 * (`deliveryProviderId`) — `leavesTheTrolley()` clears none of them (`src/lib/shipment-cancel.ts:147-156`).
 * The parcel then shows in «مؤجَّلة الشحن», and «إنشاء شحنة» (`POST /api/ops/shipments`) may put it on ANOTHER courier's
 * batch, or on the same courier's batch at a NEW fee. The batch write (`route.ts:495-520`) overwrites the courier, the fee
 * and the COD and touches neither the stamp nor the number: the box keeps a waybill that names the old courier and the old
 * amount, the system says «مطبوعة», and the labels list («لم تُطبع») never offers it again.
 *
 * The system's own rule elsewhere: a move to another courier clears the stamp, the number and the send claim
 * (`moveBeforeHandover`, order-cancel.ts:815-826) and asks for the waybill attestation; an in-place edit that changes what
 * the driver reads clears the stamp (`orders/[id]/route.ts` «The waybill on the box says the old order: it is cleared»).
 *
 * The CORRECT behaviour asserted here (either fix passes): the press is refused, OR the same write clears the old stamp
 * and the old number.
 *
 * Mocks copied from `src/app/api/ops/a-batch-ends-the-hold.test.ts`.
 */

const { db, requireContext, shipmentBlocks, resolveDeliveryFee, logAudit } = vi.hoisted(() => ({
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

const OLD_COURIER = '11111111-1111-4111-8111-11111111111a';
const NEW_COURIER = '11111111-1111-4111-8111-11111111111b';
const ORDER_ID = '22222222-2222-4222-8222-222222222222';
const BATCH_ID = '33333333-3333-4333-8333-333333333333';
const DAY = 86_400_000;

/**
 * A packed parcel «أجّل الشحن» took off courier A's open trolley: label printed for A (COD 23 = 20 + fee 3), A's barcode
 * typed by hand, postponed to next week. Exactly what `holdFromTrolley` leaves for a courier with no API.
 */
const heldPackedParcel = (over: Record<string, unknown> = {}) => ({
  id: ORDER_ID, orderNumber: 'JO-2026-0202', companyId: 'c1', storeId: 's1', customerId: 'cu1', regionId: 'r1',
  confirmationStatus: 'CONFIRMED', shippingStatus: 'READY_FOR_PICKUP', shippedAt: null,
  labelPrintedAt: new Date(Date.now() - DAY), trackingNumber: 'A-HAND-0001', courierSendStartedAt: null,
  shippingBatchId: null, priceIncludesDelivery: false, deliveryProviderId: OLD_COURIER, version: 6,
  deliveryFee: 3, totalAmount: 23,
  shipHoldUntil: new Date(Date.now() + 7 * DAY), shipHoldReason: 'الزبون مسافر',
  items: [{ quantity: 1, freeQuantity: 0, reservedQty: 1, unitPrice: 20, discountShare: 0, lineTotal: 20 }],
  addOns: [],
  ...over,
});

const ship = (courier: string) =>
  createShipment(
    new Request('http://localhost/api/ops/shipments', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ deliveryProviderId: courier, orderIds: [ORDER_ID] }),
    })
  );

/** What the press did about the old waybill: refused, or what it left on the order. */
async function outcome(res: Response) {
  if (res.status >= 400) return 'REFUSED';
  const call = db.order.update.mock.calls[0]?.[0] as { data: Record<string, unknown> } | undefined;
  if (!call) return 'NOT_BATCHED';
  const d = call.data;
  return {
    courier: d.deliveryProviderId,
    cod: d.totalAmount,
    // `undefined` = the write did not touch it = the old value stays on the order.
    oldStampStays: d.labelPrintedAt === undefined,
    oldBarcodeStays: d.trackingNumber === undefined,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  requireContext.mockResolvedValue({
    user: { id: 'u1', role: 'WAREHOUSE', name: 'موظف تجريبي' },
    companyId: 'c1', storeId: 's1',
    country: { minorUnit: 2, allowNegativeStock: false },
  });
  db.deliveryProvider.findFirst.mockImplementation(async ({ where }: { where: { id: string } }) => ({ id: where.id, apiEnabled: false }));
  shipmentBlocks.mockResolvedValue([]);
  db.shippingBatch.findFirst.mockResolvedValue(null);
  db.shippingBatch.count.mockResolvedValue(0);
  db.shippingBatch.create.mockResolvedValue({ id: BATCH_ID, batchNumber: 'BATCH-1' });
  db.$transaction.mockImplementation(async (fn: (tx: unknown) => unknown) => fn(db));
  db.order.update.mockResolvedValue({});
  db.orderStatusLog.create.mockResolvedValue({});
  db.orderActivity.create.mockResolvedValue({});
  logAudit.mockResolvedValue(undefined);
});

describe('a postponed packed parcel whose waybill was printed for courier A', () => {
  it('put on courier B\'s batch: A\'s waybill stamp and A\'s barcode do not stay on the order', async () => {
    db.order.findMany.mockResolvedValue([heldPackedParcel()]);
    resolveDeliveryFee.mockResolvedValue({ fee: 5, lateThresholdDays: 5, returnFee: 0, source: 'TABLE' }); // courier B's price

    const res = await ship(NEW_COURIER);
    const got = await outcome(res);

    if (got === 'REFUSED') return; // refusing (and asking for the attestation, as the transfer does) is a correct answer too
    expect(got).toEqual({ courier: NEW_COURIER, cod: 25, oldStampStays: false, oldBarcodeStays: false });
  });

  it('put back on courier A\'s batch after A\'s fee changed (3 → 5): the waybill that says 23 does not stay «مطبوعة» on an order of 25', async () => {
    db.order.findMany.mockResolvedValue([heldPackedParcel()]);
    resolveDeliveryFee.mockResolvedValue({ fee: 5, lateThresholdDays: 5, returnFee: 0, source: 'TABLE' });

    const res = await ship(OLD_COURIER);
    const got = await outcome(res);

    if (got === 'REFUSED') return;
    expect(got).toMatchObject({ courier: OLD_COURIER, cod: 25, oldStampStays: false });
  });

  it('never held at all — waybill printed at «التجهيز» for the order\'s own courier A, then «إنشاء شحنة» with courier B: A\'s stamp does not stay', async () => {
    // `PreparationScreen` prints one order's waybill before any batch (`openWaybills({ orderIds: [id] })`); the stamp is
    // written by `POST /api/ops/labels/printed`. The order is still NOT_READY, with the courier chosen at confirmation.
    db.order.findMany.mockResolvedValue([
      heldPackedParcel({ shippingStatus: 'NOT_READY', shipHoldUntil: null, shipHoldReason: null, trackingNumber: null }),
    ]);
    resolveDeliveryFee.mockResolvedValue({ fee: 5, lateThresholdDays: 5, returnFee: 0, source: 'TABLE' });

    const res = await ship(NEW_COURIER);
    const got = await outcome(res);

    if (got === 'REFUSED') return;
    expect(got).toMatchObject({ courier: NEW_COURIER, cod: 25, oldStampStays: false });
  });

  it('control — the same courier at the same fee keeps its waybill and its number (nothing on the box changed)', async () => {
    db.order.findMany.mockResolvedValue([heldPackedParcel()]);
    resolveDeliveryFee.mockResolvedValue({ fee: 3, lateThresholdDays: 5, returnFee: 0, source: 'TABLE' });

    const res = await ship(OLD_COURIER);

    expect(res.status, await res.clone().text()).toBe(201);
    const d = (db.order.update.mock.calls[0][0] as { data: Record<string, unknown> }).data;
    expect(d.totalAmount).toBe(23);
    expect(d.labelPrintedAt === undefined || d.labelPrintedAt !== null).toBe(true);
  });
});
```
