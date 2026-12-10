# a-replacement-raised-by-a-transfer-is-not-put-on-a-trolley-unready.test.ts

A failing vitest test: it fails on `7af334d` and must pass after the fix. Kept here as text; to run it see [../README.md](../README.md).

Proves:

- **A-044** — «تحويل» after handover: the replacement lands on the new company's trolley «جاهز للشحن», unpriced, and the handover leaves it without a word

```ts
import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * AUDIT (shipping) — «تحويل» of a parcel the company already TOOK (the REPLACE move of `POST /api/ops/tracking/transfer`).
 *
 * `planTransfer` (`src/lib/couriers/transfer.ts:156-162`) starts the replacement at READY_FOR_SHIPPING — its own test says
 * «starts the replacement in preparation, to be assigned from scratch» (`transfer.test.ts:50-52`). The route then puts that
 * same replacement STRAIGHT ONTO the new company's open trolley (`route.ts:241-255`: `shippingStatus: plan.nextStatus`,
 * `shippingBatchId: openBatch?.id`). The result is a state no other writer makes: on a trolley, and not «جاهز للاستلام».
 *
 * Every door of the trolley reads its members as READY_FOR_PICKUP:
 *   · the handover press stamps only those (`shipping-batches/[id]/route.ts:320-323`);
 *   · the courier send claims only those (`couriers/dispatch.ts:113`);
 *   · «إنشاء شحنة» — the only writer of the fee, the COD and PENDING_COLLECTION (`ops/shipments/route.ts:511-514`) — refuses
 *     an order that names a batch (`batching-guard.ts:122`), while `createReplacement` leaves the fee out on purpose:
 *     «this one is priced when it joins a shipment» (`replacement-order.ts:493-495`).
 *
 * The CORRECT behaviour asserted here holds for either fix: a replacement is EITHER on a trolley as «جاهز للاستلام», like
 * every parcel on a trolley, OR not on a trolley at all and waiting for «إنشاء شحنة» — never on a trolley and not ready.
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

/** With company A since yesterday: its trolley was handed over («سُلّمت للشركة»), the parcel is on the road. */
const withTheCompany = () => ({
  id: ORDER_ID, orderNumber: 'JO-2026-0404', version: 5, confirmationStatus: 'CONFIRMED',
  shippingStatus: 'SHIPPED', shippedAt: new Date(Date.now() - DAY), labelPrintedAt: new Date(Date.now() - DAY),
  shippingBatchId: 'a-batch', deliveryProviderId: 'coA', trackingNumber: 'A-0001', courierSendStartedAt: null,
  totalAmount: 23, currency: 'JOD', customerId: 'cu1', regionId: 'r1', deliveryFee: 3, sourceWarehouseId: null,
  deliveryProvider: { id: 'coA', name: 'شركة أ التجريبية', kind: 'COMPANY' },
  replacedBy: null,
  shippingBatch: { status: 'SHIPPED', batchNumber: 'B-1' },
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

beforeEach(() => {
  vi.clearAllMocks();
  requireContext.mockResolvedValue({
    user: { id: 'u1', name: 'موظف تجريبي', role: 'DELIVERY_MANAGER' },
    companyId: 'c1', storeId: 's1',
    country: { orderPrefix: 'JO', minorUnit: 2, allowNegativeStock: false },
  });
  requirePermission.mockResolvedValue(undefined);
  // The target is another COMPANY, and its trolley is open (the door refuses the transfer otherwise: NO_OPEN_BATCH).
  db.deliveryProvider.findFirst.mockResolvedValue({ id: TO, name: 'شركة ب التجريبية', kind: 'COMPANY' });
  adapterFor.mockReturnValue({ automated: false, code: 'MANUAL', name: 'يدوي' });
  db.deliveryFee.findFirst.mockResolvedValue({ fee: 5, lateThresholdDays: 5, returnFee: 1 });
  db.shippingBatch.findFirst.mockResolvedValue({ id: 'open-batch', batchNumber: 'B-9', status: 'READY', warehouseId: null });
  db.shippingBatch.updateMany.mockResolvedValue({ count: 1 });
  db.$transaction.mockImplementation(async (fn: (tx: unknown) => unknown) => fn(db));
  db.order.update.mockImplementation(async ({ data }: { data: Record<string, unknown> }) => ({ ...withTheCompany(), ...data }));
  db.order.updateMany.mockResolvedValue({ count: 1 });
  db.orderActivity.create.mockResolvedValue({});
  db.order.findFirst.mockResolvedValue(withTheCompany());
  createReplacement.mockResolvedValue({ id: 'rep1', orderNumber: 'JO-2026-0999' });
});

describe('«تحويل» of a parcel company A already took, to company B whose trolley is open', () => {
  it('control — it is the replacement road, and one replacement is raised for company B', async () => {
    const res = await transfer();
    expect({ status: res.status, mode: res.body.mode, raised: createReplacement.mock.calls.length }).toEqual({ status: 200, mode: 'REPLACE', raised: 1 });
    expect((createReplacement.mock.calls[0]?.[1] as { deliveryProviderId?: string }).deliveryProviderId).toBe(TO);
  });

  it('the replacement is on the trolley as «جاهز للاستلام», or not on a trolley at all — never on a trolley and not ready', async () => {
    await transfer();

    const plan = createReplacement.mock.calls[0]?.[1] as { shippingStatus: string; shippingBatchId?: string | null };
    const born = { onTrolley: plan.shippingBatchId ?? null, status: plan.shippingStatus };
    const consistent = born.onTrolley === null || born.status === 'READY_FOR_PICKUP';

    expect({ ...born, consistent }).toEqual({ ...born, consistent: true });
  });
});
```
