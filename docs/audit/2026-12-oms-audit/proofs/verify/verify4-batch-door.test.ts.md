# verify4-batch-door.test.ts

Written by the independent reader of the shipping and intake findings. Unlike the tests of the other folders this one **passes today**: it runs the real handler over a fake database and pins what the code does now (the behaviour the finding describes). After the fix its expectations are turned round.

Supports:

- **A-048** — «إغلاق الشحنة — سُلّمت للشركة» stamps what is on the trolley at the press, not what she counted
- **A-053** — The batch PATCH still rewrites the batch's courier, and answers every unnamed error «حدث خطأ داخلي»

```ts
import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * verify4 — the batch door (`PATCH /api/shipping-batches/[id]`), shipping-06 and shipping-12.
 * Written by the verifier. A PASS here means the finding's claim about TODAY's behaviour holds (these are not «correct
 * behaviour» tests). The database, the session and the event emitter are fakes; nothing real is touched.
 */

const { db, requireContext, logAudit, emitAppEvent, world, gate } = vi.hoisted(() => ({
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
    batch: { status: 'READY' as string, deliveryProviderId: 'courier-a' as string | null },
    orders: [] as { id: string; orderNumber: string; shippingStatus: string; totalAmount: number; currency: string; trackingNumber: string | null; deliveryProviderId: string }[],
  },
  gate: { can: true },
}));

vi.mock('@/lib/db', () => ({ db }));
vi.mock('@/lib/geo-context', () => ({ requireContext: (...a: unknown[]) => requireContext(...a) }));
vi.mock('@/lib/authorization', () => ({ requirePermission: vi.fn(), can: () => gate.can, authorize: vi.fn(() => ({ allowed: true })) }));
vi.mock('@/lib/audit', () => ({ logAudit: (...a: unknown[]) => logAudit(...a) }));
vi.mock('@/lib/pii-alert', () => ({ noteCustomersHandedOut: vi.fn() }));
vi.mock('@/lib/apps/events', () => ({ emitAppEvent: (...a: unknown[]) => emitAppEvent(...a) }));

import { PATCH as batchDoor } from '@/app/api/shipping-batches/[id]/route';

const BATCH_ID = '33333333-3333-4333-8333-333333333306';

const parcel = (n: number) => ({
  id: `o-${n}`, orderNumber: `JO-2026-${String(n).padStart(4, '0')}`, shippingStatus: 'READY_FOR_PICKUP', totalAmount: 20, currency: 'JOD',
  trackingNumber: null, deliveryProviderId: 'courier-a',
});

const call = async (body: Record<string, unknown>) => {
  const res = await batchDoor(
    new Request('http://localhost/x', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }),
    { params: Promise.resolve({ id: BATCH_ID }) }
  );
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return { status: res.status, body: (await res.json()) as Record<string, any> };
};

type Where = { shippingStatus?: string | { in: string[] }; id?: { in: string[] } };
const fits = (o: { shippingStatus: string }, w: Where) =>
  w.shippingStatus === undefined ? true : typeof w.shippingStatus === 'string' ? o.shippingStatus === w.shippingStatus : w.shippingStatus.in.includes(o.shippingStatus);

beforeEach(() => {
  vi.clearAllMocks();
  gate.can = true;
  world.batch = { status: 'READY', deliveryProviderId: 'courier-a' };
  world.orders = [];
  requireContext.mockResolvedValue({ user: { id: 'u1', role: 'WAREHOUSE', name: 'موظف تجريبي' }, companyId: 'c1', storeId: 's1' });
  logAudit.mockResolvedValue(undefined);
  emitAppEvent.mockResolvedValue(undefined);
  db.shippingBatch.findFirst.mockImplementation(async () => ({
    id: BATCH_ID, companyId: 'c1', storeId: 's1', batchNumber: 'BATCH-2026-0006', status: world.batch.status, shippedAt: null,
    deliveryProviderId: world.batch.deliveryProviderId,
  }));
  db.$transaction.mockImplementation(async (fn: (tx: unknown) => unknown) => fn(db));
  db.shippingBatch.updateMany.mockImplementation(async ({ where, data }: { where: { status: string }; data: { status?: string; deliveryProviderId?: string | null } }) => {
    if (world.batch.status !== where.status) return { count: 0 };
    if (data.status) world.batch.status = data.status;
    if ('deliveryProviderId' in data) world.batch.deliveryProviderId = data.deliveryProviderId ?? null;
    return { count: 1 };
  });
  db.shippingBatch.findUniqueOrThrow.mockImplementation(async () => ({ id: BATCH_ID, status: world.batch.status, deliveryProviderId: world.batch.deliveryProviderId }));
  db.orderChangeRequest.findMany.mockResolvedValue([]);
  db.order.findMany.mockImplementation(async ({ where }: { where: Where }) => world.orders.filter((o) => fits(o, where)));
  db.order.count.mockImplementation(async ({ where }: { where: Where }) => world.orders.filter((o) => fits(o, where)).length);
  db.order.updateMany.mockImplementation(async ({ where, data }: { where: Where; data: { shippingStatus?: string } }) => {
    const hit = world.orders.filter((o) => (where.id ? where.id.in.includes(o.id) : true) && fits(o, where));
    for (const o of hit) if (data.shippingStatus) o.shippingStatus = data.shippingStatus;
    return { count: hit.length };
  });
  db.orderStatusLog.createMany.mockResolvedValue({ count: 0 });
  // a courier worked by hand: no barcode is waited for
  db.deliveryProvider.findFirst.mockImplementation(async ({ where }: { where: { id: string } }) => ({ id: where.id, kind: 'COMPANY', code: 'MANUAL', adapterCode: null, apiEnabled: false }));
});

describe('shipping-06 — the press stamps what the trolley holds at the press', () => {
  it('she saw 40; 3 joined before her press; 43 are «مشحون», 43 events go out, and the answer carries no count', async () => {
    world.orders = Array.from({ length: 40 }, (_, i) => parcel(i + 1)); // what her card showed
    world.orders.push(parcel(41), parcel(42), parcel(43)); // B's «إنشاء شحنة» joined the same open batch
    // even a body that names what she counted is not read: the door destructures status/notes/deliveryProviderId/acknowledgeUnsent only
    const got = await call({ status: 'SHIPPED', expectedCount: 40 });
    expect(got.status).toBe(200);
    expect(world.orders.filter((o) => o.shippingStatus === 'SHIPPED').length).toBe(43);
    expect(emitAppEvent.mock.calls.filter((c) => c[1] === 'order.shipped').length).toBe(43);
    expect(Object.keys(got.body).sort()).toEqual(['batch', 'success']);
  });
});

describe('shipping-12 — the same PATCH', () => {
  it('rewrites the courier of a batch already «سُلّمت للشركة» that holds orders, and touches no order', async () => {
    world.batch = { status: 'SHIPPED', deliveryProviderId: 'courier-a' };
    world.orders = [parcel(1), parcel(2)].map((o) => ({ ...o, shippingStatus: 'SHIPPED' }));
    const got = await call({ deliveryProviderId: 'courier-b' });
    expect(got.status).toBe(200);
    expect(world.batch.deliveryProviderId).toBe('courier-b');
    expect(db.order.updateMany).not.toHaveBeenCalled();
    expect(world.orders.every((o) => o.deliveryProviderId === 'courier-a')).toBe(true);
  });

  it('an expired session is answered 400 «حدث خطأ داخلي», not 401', async () => {
    requireContext.mockRejectedValue(new Error('Unauthorized'));
    const got = await call({ status: 'SHIPPED' });
    expect(got).toEqual({ status: 400, body: { error: 'حدث خطأ داخلي' } });
  });

  it('the 403 sentence carries the slip «النطام»', async () => {
    gate.can = false;
    const got = await call({ status: 'SHIPPED' });
    expect(got.status).toBe(403);
    expect(String(got.body.errorAr)).toContain('مدير النطام');
  });
});
```
