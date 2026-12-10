# a-transfer-from-an-agent-does-not-keep-his-fee-and-his-waybill.test.ts

A failing vitest test: it fails on `7af334d` and must pass after the fix. Kept here as text; to run it see [../README.md](../README.md).

Proves:

- **A-047** — «تحويل» away from a مندوب is one unconditional write that keeps his fee and his waybill

```ts
import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * AUDIT (shipping) — «تحويل» away from a مندوب (the DIRECT move of `POST /api/ops/tracking/transfer`).
 *
 * The move before handover (REBATCH → `moveBeforeHandover`, `src/lib/order-cancel.ts`) is careful: it REFUSES when the new
 * company's fee is not the order's (`FEE_DIFFERS` / `NO_FEE_ROW`, :768-784), asks for the waybill attestation when a label
 * was printed (:747-756), clears `labelPrintedAt` / `trackingNumber` / `courierSendStartedAt` (:815-826), writes only if the
 * order is still as it was read, and locks the target trolley.
 *
 * The DIRECT move (`src/app/api/ops/tracking/transfer/route.ts:196-206`) does none of it: one unconditional
 * `tx.order.update({ where: { id } })` that sets the new courier, the new trolley, READY_FOR_PICKUP, no barcode, no
 * shippedAt — and leaves `deliveryFee`, `totalAmount` and `labelPrintedAt` as the agent's.
 *
 * The CORRECT behaviour asserted here is the rule the same file already applies one branch above: a parcel that changes
 * courier is either refused when the fee differs, or re-priced; and the waybill printed for the old courier does not stay
 * «مطبوعة».
 *
 * Mocks copied from `src/app/api/ops/a-transfer-before-handover-keeps-the-order.test.ts`.
 */

const { db, requireContext, requirePermission, createReplacement, logAudit, releaseOrderLines, adapterFor, emitAppEvent } = vi.hoisted(() => ({
  db: {
    order: { findFirst: vi.fn(), update: vi.fn(), updateMany: vi.fn() },
    deliveryProvider: { findFirst: vi.fn() },
    shippingBatch: { findFirst: vi.fn(), updateMany: vi.fn() },
    deliveryFee: { findFirst: vi.fn() },
    orderActivity: { create: vi.fn() },
    $transaction: vi.fn(),
  },
  requireContext: vi.fn(),
  requirePermission: vi.fn(),
  createReplacement: vi.fn(),
  logAudit: vi.fn(),
  releaseOrderLines: vi.fn(),
  adapterFor: vi.fn(),
  emitAppEvent: vi.fn(),
}));

vi.mock('@/lib/db', () => ({ db }));
vi.mock('@/lib/geo-context', () => ({ requireContext: (...a: unknown[]) => requireContext(...a) }));
vi.mock('@/lib/authorization', () => ({ requirePermission: (...a: unknown[]) => requirePermission(...a) }));
vi.mock('@/lib/audit', () => ({ logAudit: (...a: unknown[]) => logAudit(...a) }));
vi.mock('@/lib/replacement-order', () => ({ createReplacement: (...a: unknown[]) => createReplacement(...a) }));
vi.mock('@/lib/reservation', () => ({ releaseOrderLines: (...a: unknown[]) => releaseOrderLines(...a) }));
vi.mock('@/lib/apps/events', () => ({ emitAppEvent: (...a: unknown[]) => emitAppEvent(...a) }));
vi.mock('@/lib/couriers', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  adapterFor: (...a: unknown[]) => adapterFor(...a),
}));

const TO = '55555555-5555-4555-8555-555555555555';
const ORDER_ID = '66666666-6666-4666-8666-666666666666';
const DAY = 86_400_000;

/** With the agent since yesterday: his waybill printed, his fee (2) in the order's money (20 + 2 = 22). */
const withTheAgent = (over: Record<string, unknown> = {}) => ({
  id: ORDER_ID, orderNumber: 'JO-2026-0404', version: 5, confirmationStatus: 'CONFIRMED',
  shippingStatus: 'OUT_FOR_DELIVERY', shippedAt: new Date(Date.now() - DAY), labelPrintedAt: new Date(Date.now() - DAY),
  shippingBatchId: 'agent-batch', deliveryProviderId: 'ag1', trackingNumber: null, courierSendStartedAt: null,
  totalAmount: 22, currency: 'JOD', customerId: 'cu1', regionId: 'r1', deliveryFee: 2, sourceWarehouseId: null,
  deliveryProvider: { id: 'ag1', name: 'مندوب تجريبي', kind: 'AGENT' },
  replacedBy: null,
  shippingBatch: { status: 'SHIPPED', batchNumber: 'B-1' },
  ...over,
});

const transfer = async () => {
  const { POST } = await import('@/app/api/ops/tracking/transfer/route');
  const res = await POST(
    new Request('http://localhost/x', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ orderId: ORDER_ID, toProviderId: TO }),
    })
  );
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return { status: res.status, body: (await res.json()) as Record<string, any> };
};

/** The one write on the order, whichever of the two calls a fix uses. */
const orderWrite = () =>
  (db.order.update.mock.calls[0]?.[0] ?? db.order.updateMany.mock.calls[0]?.[0] ?? null) as
    | { where: Record<string, unknown>; data: Record<string, unknown> }
    | null;

beforeEach(() => {
  vi.clearAllMocks();
  requireContext.mockResolvedValue({
    user: { id: 'u1', name: 'موظف تجريبي', role: 'DELIVERY_MANAGER' },
    companyId: 'c1', storeId: 's1',
    country: { orderPrefix: 'JO', minorUnit: 2, allowNegativeStock: false },
  });
  requirePermission.mockResolvedValue(undefined);
  // The target is a manual COMPANY whose price for this region is 5 — not the agent's 2.
  db.deliveryProvider.findFirst.mockResolvedValue({ id: TO, name: 'شركة تجريبية', kind: 'COMPANY', code: 'X', adapterCode: null, apiEnabled: false });
  adapterFor.mockReturnValue({ automated: false, code: 'MANUAL', name: 'يدوي' });
  db.deliveryFee.findFirst.mockResolvedValue({ fee: 5, lateThresholdDays: 5, returnFee: 1 });
  db.shippingBatch.findFirst.mockResolvedValue({ id: 'open-batch', batchNumber: 'B-9', status: 'READY', warehouseId: null });
  db.shippingBatch.updateMany.mockResolvedValue({ count: 1 });
  db.$transaction.mockImplementation(async (fn: (tx: unknown) => unknown) => fn(db));
  db.order.update.mockImplementation(async ({ data }: { data: Record<string, unknown> }) => ({ ...withTheAgent(), ...data }));
  db.order.updateMany.mockResolvedValue({ count: 1 });
  db.orderActivity.create.mockResolvedValue({});
  db.order.findFirst.mockResolvedValue(withTheAgent());
});

describe('«تحويل» from a مندوب to a company whose fee is not his', () => {
  it('is the DIRECT move (control: the plan is the one this file is about)', async () => {
    const res = await transfer();
    if (res.status === 200) expect(res.body.mode).toBe('DIRECT');
  });

  it('is refused like the move before handover (FEE_DIFFERS), or the order takes the new company\'s fee', async () => {
    const res = await transfer();
    if (res.status === 409) return; // refused, as `moveBeforeHandover` refuses — a correct answer

    const w = orderWrite();
    expect({ status: res.status, feeWritten: w?.data.deliveryFee ?? 'UNTOUCHED (stays the agent\'s 2)' }).toEqual({ status: 200, feeWritten: 5 });
  });

  it('does not leave the agent\'s waybill «مطبوعة» on a parcel that now rides the company\'s trolley', async () => {
    const res = await transfer();
    if (res.status === 409) return; // refused until somebody says the old waybill is destroyed — a correct answer

    const w = orderWrite();
    expect({ labelPrintedAt: w?.data.labelPrintedAt === undefined ? 'UNTOUCHED (the old stamp stays)' : w?.data.labelPrintedAt }).toEqual({ labelPrintedAt: null });
  });

  it('writes only if the order is still as it was read (the version it read is in the condition)', async () => {
    const res = await transfer();
    if (res.status === 409) return;

    expect(orderWrite()?.where).toMatchObject({ id: ORDER_ID, version: 5 });
  });
});
```
