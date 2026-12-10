# the-handover-does-not-leave-a-trolley-member-behind-without-a-word.test.ts

A failing vitest test: it fails on `7af334d` and must pass after the fix. Kept here as text; to run it see [../README.md](../README.md).

Proves:

- **A-044** — «تحويل» after handover: the replacement lands on the new company's trolley «جاهز للشحن», unpriced, and the handover leaves it without a word

```ts
import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * AUDIT (shipping) — «إغلاق الشحنة — سُلّمت للشركة» on a trolley that holds a parcel which is not «جاهز للاستلام».
 *
 * One writer puts such a parcel there: the REPLACE move of «تحويل» raises the replacement at READY_FOR_SHIPPING and gives it
 * the new company's open trolley in the same statement (`src/app/api/ops/tracking/transfer/route.ts:241-255`,
 * `src/lib/couriers/transfer.ts:160`) — proven in `a-replacement-raised-by-a-transfer-is-not-put-on-a-trolley-unready.test.ts`.
 *
 * The press (`PATCH /api/shipping-batches/[id]`, `route.ts:320-323`) reads its members as
 * `{ shippingBatchId: id, shippingStatus: 'READY_FOR_PICKUP' }`, stamps exactly those, moves the batch to SHIPPED and answers
 * `{ success: true, batch }` (`:428`). The parcel that is on the same trolley in another status is neither stamped nor named:
 * it stays «جاهز للشحن» inside a batch that says «سُلّمت للشركة», where no door of the trolley will ever read it again
 * (the send refuses a batch that is not READY — `couriers/dispatch.ts:262`; «إنشاء شحنة» refuses an order that names a batch —
 * `batching-guard.ts:122`). And when it is the ONLY parcel, the press answers «الدفعة فاضية — ما في طرد يتسلّم للشركة.»
 * for a trolley whose card says «1 طلب» and which «احذف الدفعة» refuses because it holds an order.
 *
 * The CORRECT behaviour asserted here: the press never closes a trolley over a member it leaves behind without a word —
 * it refuses and says which parcel is not ready, or it hands over every member; and a trolley that holds a parcel is not
 * called empty.
 */

const { db, requireContext, logAudit, emitAppEvent, world } = vi.hoisted(() => ({
  db: {
    shippingBatch: { findFirst: vi.fn(), updateMany: vi.fn(), findUniqueOrThrow: vi.fn() },
    orderChangeRequest: { findMany: vi.fn() },
    order: { findMany: vi.fn(), count: vi.fn(), updateMany: vi.fn() },
    orderStatusLog: { createMany: vi.fn() },
    deliveryProvider: { findFirst: vi.fn() },
    $transaction: vi.fn(),
  },
  requireContext: vi.fn(),
  logAudit: vi.fn(),
  emitAppEvent: vi.fn(),
  world: {
    batch: { status: 'READY' as string },
    orders: [] as { id: string; orderNumber: string; shippingStatus: string; totalAmount: number; currency: string; trackingNumber: string | null }[],
  },
}));

vi.mock('@/lib/db', () => ({ db }));
vi.mock('@/lib/geo-context', () => ({ requireContext: (...a: unknown[]) => requireContext(...a) }));
vi.mock('@/lib/authorization', () => ({ requirePermission: vi.fn(), can: () => true, authorize: vi.fn(() => ({ allowed: true })) }));
vi.mock('@/lib/audit', () => ({ logAudit: (...a: unknown[]) => logAudit(...a) }));
vi.mock('@/lib/pii-alert', () => ({ noteCustomersHandedOut: vi.fn() }));
vi.mock('@/lib/apps/events', () => ({ emitAppEvent: (...a: unknown[]) => emitAppEvent(...a) }));

import { PATCH as batchDoor } from '@/app/api/shipping-batches/[id]/route';

const BATCH_ID = '33333333-3333-4333-8333-333333333309';
const COURIER_B = '11111111-1111-4111-8111-11111111111b';

const parcel = (n: string, shippingStatus: string) => ({
  id: `o-${n}`, orderNumber: `JO-2026-${n}`, shippingStatus, totalAmount: 23, currency: 'JOD', trackingNumber: null,
});

/** «إغلاق الشحنة — سُلّمت للشركة» — the body the screen sends (`ShippingBatchesScreen.tsx:258`). */
const press = async () => {
  const res = await batchDoor(
    new Request('http://localhost/x', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: 'SHIPPED' }),
    }),
    { params: Promise.resolve({ id: BATCH_ID }) }
  );
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const body = (await res.json()) as Record<string, any>;
  return {
    status: res.status,
    code: body.code ?? null,
    error: body.errorAr ?? body.error ?? null,
    batch: world.batch.status,
    onTheTrolley: world.orders.length,
    leftBehind: world.orders.filter((o) => o.shippingStatus !== 'SHIPPED').map((o) => `${o.orderNumber} (${o.shippingStatus})`),
  };
};

type Where = { shippingStatus?: string | { in: string[] }; id?: { in: string[] } };
const statusFits = (o: { shippingStatus: string }, w: Where) =>
  w.shippingStatus === undefined
    ? true
    : typeof w.shippingStatus === 'string'
      ? o.shippingStatus === w.shippingStatus
      : w.shippingStatus.in.includes(o.shippingStatus);

beforeEach(() => {
  vi.clearAllMocks();
  world.batch = { status: 'READY' };
  world.orders = [];

  requireContext.mockResolvedValue({ user: { id: 'u1', role: 'WAREHOUSE', name: 'موظف تجريبي' }, companyId: 'c1', storeId: 's1' });
  logAudit.mockResolvedValue(undefined);
  emitAppEvent.mockResolvedValue(undefined);

  db.shippingBatch.findFirst.mockImplementation(async () => ({
    id: BATCH_ID, companyId: 'c1', storeId: 's1', batchNumber: 'BATCH-2026-0009', status: world.batch.status, shippedAt: null,
    deliveryProviderId: COURIER_B,
  }));
  db.$transaction.mockImplementation(async (fn: (tx: unknown) => unknown) => {
    // A transaction that throws writes nothing: the little world is put back.
    const before = { batch: { ...world.batch }, orders: world.orders.map((o) => ({ ...o })) };
    try {
      return await fn(db);
    } catch (e) {
      world.batch = before.batch;
      world.orders = before.orders;
      throw e;
    }
  });
  db.shippingBatch.updateMany.mockImplementation(async ({ where, data }: { where: { status: string }; data: { status?: string } }) => {
    if (world.batch.status !== where.status) return { count: 0 };
    if (data.status) world.batch.status = data.status;
    return { count: 1 };
  });
  db.shippingBatch.findUniqueOrThrow.mockImplementation(async () => ({ id: BATCH_ID, status: world.batch.status }));
  db.orderChangeRequest.findMany.mockResolvedValue([]);
  db.order.findMany.mockImplementation(async ({ where }: { where: Where }) => world.orders.filter((o) => statusFits(o, where)));
  db.order.count.mockImplementation(async ({ where }: { where: Where }) => world.orders.filter((o) => statusFits(o, where)).length);
  db.order.updateMany.mockImplementation(async ({ where, data }: { where: Where; data: { shippingStatus?: string } }) => {
    const hit = world.orders.filter((o) => (where.id ? where.id.in.includes(o.id) : true) && statusFits(o, where));
    for (const o of hit) if (data.shippingStatus) o.shippingStatus = data.shippingStatus;
    return { count: hit.length };
  });
  db.orderStatusLog.createMany.mockResolvedValue({ count: 0 });
  // A courier worked by hand: no barcode to wait for, so the press asks nothing more.
  db.deliveryProvider.findFirst.mockResolvedValue({ id: COURIER_B, kind: 'COMPANY', code: 'MANUAL-B', adapterCode: null, apiEnabled: false });
});

describe('«إغلاق الشحنة — سُلّمت للشركة»', () => {
  it('control — an ordinary trolley (every parcel «جاهز للاستلام») is handed over whole', async () => {
    world.orders = [parcel('0501', 'READY_FOR_PICKUP'), parcel('0502', 'READY_FOR_PICKUP')];
    expect(await press()).toMatchObject({ status: 200, batch: 'SHIPPED', leftBehind: [] });
  });

  it('a trolley that also holds the replacement «تحويل» put on it («جاهز للشحن»): refused with its number, or handed over whole — never closed over it in silence', async () => {
    world.orders = [parcel('0501', 'READY_FOR_PICKUP'), parcel('0999', 'READY_FOR_SHIPPING')];

    const got = await press();
    if (got.status === 409) {
      // A correct answer: the press stops and says which parcel is not ready. Nothing was written.
      expect(got).toMatchObject({ batch: 'READY' });
      expect(String(got.error)).toContain('JO-2026-0999');
      return;
    }
    expect(got).toMatchObject({ status: 200, batch: 'SHIPPED', onTheTrolley: 2, leftBehind: [] });
  });

  it('a trolley whose only parcel is that replacement is not told «الدفعة فاضية»', async () => {
    world.orders = [parcel('0999', 'READY_FOR_SHIPPING')];

    const got = await press();
    expect({ onTheTrolley: got.onTheTrolley, toldItIsEmpty: got.code === 'EMPTY_BATCH' ? got.error : null }).toEqual({ onTheTrolley: 1, toldItIsEmpty: null });
  });
});
```
