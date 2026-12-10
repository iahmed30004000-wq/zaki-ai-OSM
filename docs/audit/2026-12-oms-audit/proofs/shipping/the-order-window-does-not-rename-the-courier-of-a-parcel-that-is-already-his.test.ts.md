# the-order-window-does-not-rename-the-courier-of-a-parcel-that-is-already-his.test.ts

A failing vitest test: it fails on `7af334d` and must pass after the fix. Kept here as text; to run it see [../README.md](../README.md).

Proves:

- **A-046** — The order window changes «شركة التوصيل» of a parcel that is on another courier's trolley, or already with him

```ts
import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * AUDIT (shipping) — «شركة التوصيل» in the order window («رقم التتبع» → «بيانات التتبع» → «حفظ»).
 *
 * The form (`src/components/orders/ShippingSection.tsx:544`) posts `{ action: 'assign_provider', deliveryProviderId }`
 * to `POST /api/orders/[id]/shipping`. That action (`route.ts:369-380`) checks that the courier is the company's and
 * writes `deliveryProviderId` — and nothing else is asked: not the parcel's state, not whether it rides another courier's
 * trolley, not whether that courier already holds it (dispatched by API, handed over, delivered and owed). The order
 * stays in the old courier's batch with the old courier's fee, COD, barcode and printed waybill.
 *
 * Every other door that changes a parcel's courier is strict: «تحويل» (`planTransfer`) refuses a finished journey
 * (`NOT_TRANSFERABLE`), raises a replacement when the company took it, and before handover goes through
 * `moveBeforeHandover` (fee compared, waybill attested, barcode cleared, courier asked to cancel).
 *
 * The CORRECT behaviour asserted here: the order window does not rename the courier of a parcel that is on a courier's
 * trolley or already with a courier — it refuses (and «تحويل» is the door). An order nobody has batched yet still takes a
 * courier, as before.
 *
 * Mocks copied from `src/app/api/ops/a-stale-list-cannot-rebatch.test.ts`.
 */

const { db, requireContext, can, authorize, assertOrderAccess, logAudit } = vi.hoisted(() => ({
  db: {
    store: { findFirst: vi.fn() },
    deliveryProvider: { findFirst: vi.fn() },
    order: { findMany: vi.fn(), findUnique: vi.fn(), update: vi.fn(), updateMany: vi.fn() },
    shippingBatch: { findFirst: vi.fn(), count: vi.fn(), create: vi.fn(), updateMany: vi.fn() },
    orderStatusLog: { create: vi.fn() },
    orderActivity: { create: vi.fn() },
    user: { findUnique: vi.fn() },
    $transaction: vi.fn(),
  },
  requireContext: vi.fn(),
  can: vi.fn(),
  authorize: vi.fn(),
  assertOrderAccess: vi.fn(),
  logAudit: vi.fn(),
}));

vi.mock('@/lib/db', () => ({ db }));
vi.mock('@/lib/geo-context', () => ({ requireContext: (...a: unknown[]) => requireContext(...a) }));
vi.mock('@/lib/authorization', () => ({
  requirePermission: vi.fn(),
  can: (...a: unknown[]) => can(...a),
  authorize: (...a: unknown[]) => authorize(...a),
}));
vi.mock('@/lib/rbac', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  assertOrderAccess: (...a: unknown[]) => assertOrderAccess(...a),
}));
vi.mock('@/lib/audit', () => ({ logAudit: (...a: unknown[]) => logAudit(...a) }));
vi.mock('@/lib/notify', () => ({ notify: vi.fn() }));
vi.mock('@/lib/apps/events', () => ({ emitAppEvent: vi.fn() }));
vi.mock('@/lib/conversions/emit', () => ({ queueConversions: vi.fn() }));

import { POST as shippingDoor } from '@/app/api/orders/[id]/shipping/route';

const COURIER_A = '11111111-1111-4111-8111-11111111111a';
const COURIER_B = '11111111-1111-4111-8111-11111111111b';
const ORDER_ID = '22222222-2222-4222-8222-222222222222';
const DAY = 86_400_000;

const stored = (over: Record<string, unknown> = {}) => ({
  id: ORDER_ID, companyId: 'c1', storeId: 's1', version: 4, orderNumber: 'JO-2026-0505',
  confirmationStatus: 'CONFIRMED', shippingStatus: 'NOT_READY', shippedAt: null, labelPrintedAt: null,
  shippingBatchId: null, lockedById: null, lockExpiresAt: null, deliveryProviderId: null,
  trackingNumber: null, courierSendStartedAt: null, deliveryFee: null, totalAmount: 20,
  ...over,
});

/** The order window's «حفظ» with another courier chosen in «شركة التوصيل». */
const rename = async (order: Record<string, unknown>) => {
  assertOrderAccess.mockResolvedValue({ allowed: true, order });
  const res = await shippingDoor(
    new Request('http://localhost/x', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'assign_provider', deliveryProviderId: COURIER_B, expectedVersion: 4 }),
    }),
    { params: Promise.resolve({ id: ORDER_ID }) }
  );
  const wrote = (db.order.updateMany.mock.calls[0]?.[0] as { data: Record<string, unknown> } | undefined)?.data ?? null;
  return { status: res.status, wroteCourier: wrote ? wrote.deliveryProviderId : null };
};

beforeEach(() => {
  vi.clearAllMocks();
  requireContext.mockResolvedValue({
    user: { id: 'u1', role: 'DELIVERY_MANAGER', name: 'موظف تجريبي' },
    companyId: 'c1', storeId: 's1',
    country: { minorUnit: 2, allowNegativeStock: false },
  });
  can.mockReturnValue(true);
  authorize.mockReturnValue({ allowed: true });
  db.deliveryProvider.findFirst.mockResolvedValue({ id: COURIER_B, name: 'شركة ب' });
  db.shippingBatch.findFirst.mockResolvedValue({ id: 'batch-a', batchNumber: 'BATCH-A', status: 'READY' });
  db.shippingBatch.updateMany.mockResolvedValue({ count: 1 });
  db.$transaction.mockImplementation(async (fn: (tx: unknown) => unknown) => fn(db));
  db.order.updateMany.mockResolvedValue({ count: 1 });
  db.order.findUnique.mockResolvedValue({ id: ORDER_ID, orderNumber: 'JO-2026-0505' });
  db.orderStatusLog.create.mockResolvedValue({});
  db.orderActivity.create.mockResolvedValue({});
});

describe('«شركة التوصيل» in the order window', () => {
  it('control — an order nobody has batched yet takes the courier chosen for it', async () => {
    const res = await rename(stored());
    expect(res).toEqual({ status: 200, wroteCourier: COURIER_B });
  });

  it.each([
    [
      'on courier A\'s open trolley, A\'s waybill printed and A\'s barcode on it (READY_FOR_PICKUP)',
      { shippingStatus: 'READY_FOR_PICKUP', shippingBatchId: 'batch-a', deliveryProviderId: COURIER_A, labelPrintedAt: new Date(Date.now() - DAY), trackingNumber: 'A-0001', deliveryFee: 3, totalAmount: 23 },
    ],
    [
      'handed to courier A and on the road (SHIPPED)',
      { shippingStatus: 'SHIPPED', shippedAt: new Date(Date.now() - DAY), shippingBatchId: 'batch-a', deliveryProviderId: COURIER_A, trackingNumber: 'A-0001', deliveryFee: 3, totalAmount: 23 },
    ],
    [
      'delivered by courier A, who still owes its money (DELIVERED · PENDING_COLLECTION)',
      { shippingStatus: 'DELIVERED', shippedAt: new Date(Date.now() - 2 * DAY), deliveredAt: new Date(Date.now() - DAY), settlementStatus: 'PENDING_COLLECTION', shippingBatchId: 'batch-a', deliveryProviderId: COURIER_A, trackingNumber: 'A-0001', deliveryFee: 3, totalAmount: 23 },
    ],
  ])('refuses a parcel %s — nothing is written', async (_name, state) => {
    const res = await rename(stored(state));
    expect(res).toEqual({ status: 409, wroteCourier: null });
  });
});
```
