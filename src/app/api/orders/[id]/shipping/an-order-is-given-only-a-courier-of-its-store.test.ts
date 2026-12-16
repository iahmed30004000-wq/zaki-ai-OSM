import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * ═══════════════════════════════════════════════════════════════════════
 * F-12 · A-126 — «assign_provider» GIVES AN ORDER ONLY A COURIER OF THIS STORE, SWITCHED ON.
 *
 * `POST /api/orders/[id]/shipping` `{ action: 'assign_provider' }` looked the courier up by `{ id, companyId }` («Tenant-
 * validate the provider»): an order of this store was tied to a courier of another store — whose statements and money
 * are another set of books — or to one placed nowhere, or to one switched off. Now `courierScope(companyId, storeId)` and
 * `isActive` decide (`src/lib/couriers/scope.ts`).
 *
 * The courier table answers `findFirst` by the `where` it is given. Mocks from
 * `a-shipping-cancel-on-an-open-trolley-is-refused.test.ts`.
 * ═══════════════════════════════════════════════════════════════════════
 */

const { db, requireContext, assertOrderAccess, couriers } = vi.hoisted(() => ({
  db: {
    order: { findUnique: vi.fn(), updateMany: vi.fn() },
    orderChangeRequest: { findFirst: vi.fn() },
    shippingBatch: { findFirst: vi.fn() },
    deliveryProvider: { findFirst: vi.fn() },
    orderStatusLog: { create: vi.fn() },
    orderActivity: { create: vi.fn() },
    user: { findUnique: vi.fn() },
    $transaction: vi.fn(),
  },
  requireContext: vi.fn(),
  assertOrderAccess: vi.fn(),
  couriers: { rows: [] as Record<string, unknown>[] },
}));

vi.mock('@/lib/db', () => ({ db }));
vi.mock('@/lib/geo-context', () => ({ requireContext: (...a: unknown[]) => requireContext(...a) }));
vi.mock('@/lib/rbac', () => ({
  assertOrderAccess: (...a: unknown[]) => assertOrderAccess(...a),
  ORDER_ACCESS_STATUS: { NOT_FOUND: 404, WRONG_COMPANY: 404, NOT_ASSIGNED: 404 },
}));
vi.mock('@/lib/audit', () => ({ logAudit: vi.fn() }));
vi.mock('@/lib/notify', () => ({ notify: vi.fn() }));
vi.mock('@/lib/apps/events', () => ({ emitAppEvent: vi.fn(async () => 1) }));
vi.mock('@/lib/conversions/emit', () => ({ queueConversions: vi.fn() }));
vi.mock('@/lib/erp/shadow-shelf', () => ({ shadowShelf: vi.fn() }));
vi.mock('@/lib/authorization', () => ({ can: () => true, authorize: () => ({ allowed: true }) }));

import { POST } from './route';

const OURS = '11111111-1111-4111-8111-111111111101';
const OTHER_STORE = '11111111-1111-4111-8111-111111111102';
const NOT_PLACED = '11111111-1111-4111-8111-111111111103';
const SWITCHED_OFF = '11111111-1111-4111-8111-111111111104';

function findCourier(where: Record<string, unknown>) {
  return (
    couriers.rows.find((r) =>
      Object.entries(where).every(([k, v]) => {
        if (v === null || ['string', 'boolean', 'number'].includes(typeof v)) return r[k] === v;
        if (v && typeof v === 'object' && 'in' in (v as object)) return ((v as { in: unknown[] }).in ?? []).includes(r[k]);
        return true;
      })
    ) ?? null
  );
}

const ORDER = {
  id: 'o1', companyId: 'c1', storeId: 's1', version: 1, orderNumber: 'ORD-1',
  confirmationStatus: 'CONFIRMED', shippingStatus: 'PACKING', shippedAt: null, labelPrintedAt: null,
  shippingBatchId: null, trackingNumber: null, lockedById: null, lockExpiresAt: null,
  totalAmount: 10, currency: 'JOD', deliveryProviderId: null,
};

const assign = async (deliveryProviderId: string) => {
  const res = await POST(
    new Request('http://localhost/x', {
      method: 'POST',
      body: JSON.stringify({ action: 'assign_provider', deliveryProviderId, expectedVersion: 1 }),
    }),
    { params: Promise.resolve({ id: 'o1' }) }
  );
  return { status: res.status, written: db.order.updateMany.mock.calls[0]?.[0]?.data as Record<string, unknown> | undefined };
};

beforeEach(() => {
  vi.clearAllMocks();
  couriers.rows = [
    { id: OURS, companyId: 'c1', storeId: 's1', isActive: true },
    { id: OTHER_STORE, companyId: 'c1', storeId: 's2', isActive: true },
    { id: NOT_PLACED, companyId: 'c1', storeId: null, isActive: true },
    { id: SWITCHED_OFF, companyId: 'c1', storeId: 's1', isActive: false },
  ];
  requireContext.mockResolvedValue({
    user: { id: 'u1', name: 'م', role: 'WAREHOUSE' }, companyId: 'c1', storeId: 's1', country: { allowNegativeStock: false },
  });
  assertOrderAccess.mockResolvedValue({ allowed: true, order: ORDER });
  db.deliveryProvider.findFirst.mockImplementation(async ({ where }: { where: Record<string, unknown> }) => findCourier(where));
  db.orderChangeRequest.findFirst.mockResolvedValue(null);
  db.shippingBatch.findFirst.mockResolvedValue(null);
  db.order.findUnique.mockResolvedValue(ORDER);
  db.order.updateMany.mockResolvedValue({ count: 1 });
  db.orderActivity.create.mockResolvedValue({});
  db.$transaction.mockImplementation(async (fn: (tx: unknown) => unknown) => fn(db));
});

describe('an order of store s1 is given a courier', () => {
  it('control — this store’s courier, switched on: the order carries it', async () => {
    const res = await assign(OURS);
    expect(res.written?.deliveryProviderId).toBe(OURS);
  });

  it.each([
    ['a courier of ANOTHER store of the company', OTHER_STORE],
    ['a courier placed in no store', NOT_PLACED],
    ['a courier switched off', SWITCHED_OFF],
  ])('refuses %s — 404, the order is not written', async (_name, courier) => {
    const res = await assign(courier);
    expect(res.status).toBe(404);
    expect(db.order.updateMany).not.toHaveBeenCalled();
    expect(db.$transaction).not.toHaveBeenCalled();
  });

  it('refuses with the sentence the trolley and attempt doors say — never «غير موجودة»', async () => {
    const res = await POST(
      new Request('http://localhost/x', { method: 'POST', body: JSON.stringify({ action: 'assign_provider', deliveryProviderId: OTHER_STORE, expectedVersion: 1 }) }),
      { params: Promise.resolve({ id: 'o1' }) }
    );
    const body = (await res.json()) as { error: string; errorAr: string };
    expect(body.errorAr).toBe('شركة الشحن هاي مش من شركات هالمتجر، أو موقوفة.');
    expect(body.error).not.toContain('غير موجودة');
  });

  it.each([
    ['housed in another store (an imported order)', OTHER_STORE],
    ['switched off since it took the order', SWITCHED_OFF],
  ])('the order’s OWN courier, %s, sent back is a no-op: not looked up, not refused', async (_name, courier) => {
    assertOrderAccess.mockResolvedValue({ allowed: true, order: { ...ORDER, deliveryProviderId: courier } });
    const res = await assign(courier);
    expect(db.deliveryProvider.findFirst).not.toHaveBeenCalled();
    expect(res.status).not.toBe(404);
    expect(res.written?.deliveryProviderId).toBe(courier);
  });
});
