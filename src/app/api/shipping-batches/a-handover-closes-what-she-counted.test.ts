import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * ═══════════════════════════════════════════════════════════════════════
 * F-19 · A-048 · A-053 — `PATCH /api/shipping-batches/[id]`: «إغلاق الشحنة — سُلّمت للشركة» CLOSES WHAT SHE COUNTED.
 *
 * The audit's characterisation (`proofs/verify/verify4-batch-door.test.ts`) pinned the old door: she saw 40, three more joined
 * the same open trolley before her press, and 43 were stamped «مشحون» and announced, with no count in the answer; the PATCH
 * rewrote the courier of a handed-over trolley; an expired session read «حدث خطأ داخلي» (400); the 403 said «النطام».
 * Its expectations are turned round here:
 *
 *   · a press that carries the count she saw (`expectedCount`) and finds another number on the trolley is refused (409
 *     BATCH_COUNT_CHANGED, both numbers) and writes NOTHING — no stamp, no event, the trolley still «قيد التجميع»;
 *   · the right count goes through and the answer says how many were handed over;
 *   · a press WITHOUT `expectedCount` (scripts, the phone app) is the press it always was;
 *   · another courier in the body is refused by name (BATCH_COURIER_NOT_HERE) and the trolley keeps its courier;
 *   · an expired session is a 401; the 403 says «مدير النظام».
 *
 * The database, the session and the event emitter are fakes; the transaction rolls back its writes when it throws, as
 * PostgreSQL does.
 * ═══════════════════════════════════════════════════════════════════════
 */

type Parcel = { id: string; orderNumber: string; shippingStatus: string; totalAmount: number; currency: string; trackingNumber: string | null; deliveryProviderId: string };

const { db, requireContext, logAudit, emitAppEvent, world, gate } = vi.hoisted(() => ({
  db: {
    shippingBatch: { findFirst: vi.fn(), updateMany: vi.fn(), findUniqueOrThrow: vi.fn() },
    orderChangeRequest: { findMany: vi.fn() },
    order: { findMany: vi.fn(), count: vi.fn(), updateMany: vi.fn() },
    orderStatusLog: { createMany: vi.fn() },
    deliveryProvider: { findFirst: vi.fn() },
    $transaction: vi.fn(),
    // F-19 · A-048 (round 1): the handover locks its batch row first (`SELECT … FOR UPDATE`) — a mock for the lock, no behaviour.
    $queryRaw: vi.fn(async () => [] as unknown[]),
  },
  requireContext: vi.fn(),
  logAudit: vi.fn(),
  emitAppEvent: vi.fn(),
  world: {
    batch: { status: 'READY' as string, deliveryProviderId: 'courier-a' as string | null },
    orders: [] as Parcel[],
  },
  gate: { can: true },
}));

vi.mock('@/lib/db', () => ({ db }));
vi.mock('@/lib/geo-context', () => ({ requireContext: (...a: unknown[]) => requireContext(...a) }));
vi.mock('@/lib/authorization', () => ({ requirePermission: vi.fn(), can: () => gate.can, authorize: vi.fn(() => ({ allowed: true })) }));
vi.mock('@/lib/audit', () => ({ logAudit: (...a: unknown[]) => logAudit(...a) }));
vi.mock('@/lib/pii-alert', () => ({ noteCustomersHandedOut: vi.fn() }));
vi.mock('@/lib/apps/events', () => ({ emitAppEvent: (...a: unknown[]) => emitAppEvent(...a) }));

import { PATCH as batchDoor } from './[id]/route';

const BATCH_ID = '33333333-3333-4333-8333-333333333306';

const parcel = (n: number): Parcel => ({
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

const shipped = () => world.orders.filter((o) => o.shippingStatus === 'SHIPPED').length;
const announced = () => emitAppEvent.mock.calls.filter((c) => c[1] === 'order.shipped').length;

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
  // One transaction: what it wrote is undone when it throws.
  db.$transaction.mockImplementation(async (fn: (tx: unknown) => unknown) => {
    const before = JSON.stringify(world);
    try {
      return await fn(db);
    } catch (e) {
      Object.assign(world, JSON.parse(before));
      throw e;
    }
  });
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

describe('A-048 — the press carries what she counted', () => {
  const herFortyAndThreeMore = () => {
    world.orders = Array.from({ length: 40 }, (_, i) => parcel(i + 1)); // what her card showed
    world.orders.push(parcel(41), parcel(42), parcel(43)); // B's «إنشاء شحنة» joined the same open batch since
  };

  it('a handover with a stale count is refused and writes nothing — 409 with both numbers, nothing stamped or announced', async () => {
    herFortyAndThreeMore();
    const got = await call({ status: 'SHIPPED', expectedCount: 40 });
    expect(got.status).toBe(409);
    expect(got.body).toMatchObject({ code: 'BATCH_COUNT_CHANGED', expected: 40, found: 43 });
    expect(String(got.body.errorAr)).toContain('40');
    expect(String(got.body.errorAr)).toContain('43');
    expect(shipped()).toBe(0);
    expect(announced()).toBe(0);
    expect(world.batch.status).toBe('READY');
    expect(logAudit).not.toHaveBeenCalled();
  });

  it('the count she saw is the trolley: 43 handed over, 43 announced, and the answer says 43', async () => {
    herFortyAndThreeMore();
    const got = await call({ status: 'SHIPPED', expectedCount: 43 });
    expect(got.status).toBe(200);
    expect(shipped()).toBe(43);
    expect(announced()).toBe(43);
    expect(got.body.handedOver).toBe(43);
  });

  it('the count is of the whole trolley, the way the card counts it — a parcel the courier already took is on it', async () => {
    world.orders = [parcel(1), parcel(2), { ...parcel(3), shippingStatus: 'OUT_FOR_DELIVERY' }];
    const got = await call({ status: 'SHIPPED', expectedCount: 3 });
    expect(got.status).toBe(200);
    expect(got.body.handedOver).toBe(2);
  });

  it('an absent expectedCount keeps today’s press (scripts, the phone app): every parcel on the trolley is handed over', async () => {
    herFortyAndThreeMore();
    const got = await call({ status: 'SHIPPED' });
    expect(got.status).toBe(200);
    expect(shipped()).toBe(43);
    expect(announced()).toBe(43);
  });

  it('a count that is not a whole number is refused before anything is read or written', async () => {
    herFortyAndThreeMore();
    const got = await call({ status: 'SHIPPED', expectedCount: '40' });
    expect(got.status).toBe(400);
    expect(got.body.code).toBe('BAD_EXPECTED_COUNT');
    expect(db.$transaction).not.toHaveBeenCalled();
  });
});

describe('A-053 — the same PATCH', () => {
  it('another courier is refused by name; the trolley keeps its courier and no order is touched', async () => {
    world.batch = { status: 'SHIPPED', deliveryProviderId: 'courier-a' };
    world.orders = [parcel(1), parcel(2)].map((o) => ({ ...o, shippingStatus: 'SHIPPED' }));
    const got = await call({ deliveryProviderId: 'courier-b' });
    expect(got.status).toBe(400);
    expect(got.body.code).toBe('BATCH_COURIER_NOT_HERE');
    expect(String(got.body.errorAr)).toContain('تحويل');
    expect(world.batch.deliveryProviderId).toBe('courier-a');
    expect(db.shippingBatch.updateMany).not.toHaveBeenCalled();
    expect(db.order.updateMany).not.toHaveBeenCalled();
  });

  it('an expired session is answered 401, not 400 «حدث خطأ داخلي»', async () => {
    requireContext.mockRejectedValue(new Error('Unauthorized'));
    const got = await call({ status: 'SHIPPED' });
    expect(got.status).toBe(401);
    expect(got.body.error).not.toBe('حدث خطأ داخلي');
  });

  it('the 403 sentence says «مدير النظام»', async () => {
    gate.can = false;
    const got = await call({ status: 'SHIPPED' });
    expect(got.status).toBe(403);
    expect(String(got.body.errorAr)).toContain('مدير النظام');
    expect(String(got.body.errorAr)).not.toContain('النطام');
  });
});

/**
 * F-19 round 1 — the count and the stamp are ONE read, under the batch's own lock. A parcel joining the trolley after the trolley
 * was read is not stamped (in the database the lock makes that join wait for the commit; here it lands right after the read), and
 * the batch row is the transaction's first lock — `FOR UPDATE` on this batch of this company — before any order is read.
 */
describe('A-048 round 1 — the stamp uses the counted set, under the batch lock', () => {
  it('a parcel that joins after the count is not stamped: 43 counted, 43 handed over, the 44th untouched', async () => {
    world.orders = Array.from({ length: 43 }, (_, i) => parcel(i + 1));
    let joined = false;
    const join = () => {
      if (!joined) {
        joined = true;
        world.orders.push(parcel(44)); // another person's «إنشاء شحنة» joins the open trolley right after it was read
      }
    };
    db.order.findMany.mockImplementation(async ({ where }: { where: Where }) => {
      const read = world.orders.filter((o) => fits(o, where)).map((o) => ({ ...o }));
      join();
      return read;
    });
    db.order.count.mockImplementation(async ({ where }: { where: Where }) => {
      const n = world.orders.filter((o) => fits(o, where)).length;
      join();
      return n;
    });

    const got = await call({ status: 'SHIPPED', expectedCount: 43 });

    expect(got.status, JSON.stringify(got.body)).toBe(200);
    expect(got.body.handedOver).toBe(43);
    expect(shipped()).toBe(43);
    expect(world.orders.find((o) => o.id === 'o-44')?.shippingStatus).toBe('READY_FOR_PICKUP');
    expect(announced()).toBe(43);
  });

  it('the batch row is locked first — FOR UPDATE, this batch, this company — before the batch is won or any order is read', async () => {
    world.orders = [parcel(1), parcel(2)];
    const got = await call({ status: 'SHIPPED', expectedCount: 2 });
    expect(got.status).toBe(200);
    expect(db.$queryRaw).toHaveBeenCalledTimes(1);
    const [sql, ...values] = db.$queryRaw.mock.calls[0] as unknown as [TemplateStringsArray, ...unknown[]];
    const text = sql.join('?');
    expect(text).toContain('FROM "shipping_batches"');
    expect(text).toContain('"companyId"');
    expect(text).toMatch(/FOR UPDATE$/);
    expect(text).not.toContain('NO KEY');
    expect(values).toEqual([BATCH_ID, 'c1']);
    const lockAt = db.$queryRaw.mock.invocationCallOrder[0];
    expect(lockAt).toBeLessThan(db.shippingBatch.updateMany.mock.invocationCallOrder[0]);
    expect(lockAt).toBeLessThan(db.order.findMany.mock.invocationCallOrder[0]);
  });

  it('closing a handed-over trolley takes no lock — only the handover does', async () => {
    world.batch = { status: 'SHIPPED', deliveryProviderId: 'courier-a' };
    const got = await call({ status: 'CLOSED' });
    expect(got.status, JSON.stringify(got.body)).toBe(200);
    expect(db.$queryRaw).not.toHaveBeenCalled();
  });
});
