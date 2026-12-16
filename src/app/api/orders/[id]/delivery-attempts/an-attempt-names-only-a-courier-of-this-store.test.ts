import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * ═══════════════════════════════════════════════════════════════════════
 * F-12 · A-126 — A DELIVERY ATTEMPT NAMES ONLY A COURIER OF THIS STORE — OR THE ORDER'S OWN.
 *
 * `POST /api/orders/[id]/delivery-attempts` took any courier of the company by its id and wrote it on the attempt row.
 * Now a courier OTHER than the order's own is found by `courierScope(companyId, storeId)` and must be switched on.
 *
 * The order's own courier is the one carrying the parcel: an old or imported order whose courier is not housed in this
 * store — or was switched off after it took the parcel — still has its attempts recorded against it.
 * ═══════════════════════════════════════════════════════════════════════
 */

const { db, requireContext, assertOrderAccess, appendDeliveryAttempt, couriers } = vi.hoisted(() => ({
  db: {
    deliveryProvider: { findFirst: vi.fn() },
    deliveryAttempt: { findUniqueOrThrow: vi.fn() },
    orderActivity: { create: vi.fn() },
  },
  requireContext: vi.fn(),
  assertOrderAccess: vi.fn(),
  appendDeliveryAttempt: vi.fn(),
  couriers: { rows: [] as Record<string, unknown>[] },
}));

vi.mock('@/lib/db', () => ({ db }));
vi.mock('@/lib/geo-context', () => ({ requireContext: (...a: unknown[]) => requireContext(...a) }));
vi.mock('@/lib/rbac', () => ({
  assertOrderAccess: (...a: unknown[]) => assertOrderAccess(...a),
  assertOrderReadable: vi.fn(),
  ORDER_ACCESS_STATUS: { NOT_FOUND: 404, WRONG_COMPANY: 404, NOT_ASSIGNED: 404 },
}));
vi.mock('@/lib/audit', () => ({ logAudit: vi.fn() }));
vi.mock('@/lib/authorization', () => ({ can: () => true, authorize: () => ({ allowed: true }) }));
vi.mock('@/lib/delivery-attempts', () => ({ appendDeliveryAttempt: (...a: unknown[]) => appendDeliveryAttempt(...a) }));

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

const orderWith = (deliveryProviderId: string | null) => ({ id: 'o1', companyId: 'c1', storeId: 's1', deliveryProviderId });

const record = async (deliveryProviderId: string) => {
  const res = await POST(
    new Request('http://localhost/x', { method: 'POST', body: JSON.stringify({ result: 'RESCHEDULED', deliveryProviderId }) }),
    { params: Promise.resolve({ id: 'o1' }) }
  );
  return {
    status: res.status,
    recordedFor: (appendDeliveryAttempt.mock.calls[0]?.[1] as { deliveryProviderId: string | null } | undefined)?.deliveryProviderId,
  };
};

beforeEach(() => {
  vi.clearAllMocks();
  couriers.rows = [
    { id: OURS, companyId: 'c1', storeId: 's1', isActive: true },
    { id: OTHER_STORE, companyId: 'c1', storeId: 's2', isActive: true },
    { id: NOT_PLACED, companyId: 'c1', storeId: null, isActive: true },
    { id: SWITCHED_OFF, companyId: 'c1', storeId: 's1', isActive: false },
  ];
  requireContext.mockResolvedValue({ user: { id: 'u1', name: 'م', role: 'WAREHOUSE' }, companyId: 'c1', storeId: 's1' });
  assertOrderAccess.mockResolvedValue({ allowed: true, order: orderWith(null) });
  db.deliveryProvider.findFirst.mockImplementation(async ({ where }: { where: Record<string, unknown> }) => findCourier(where));
  appendDeliveryAttempt.mockResolvedValue({ id: 'a1', attemptNumber: 1 });
  db.deliveryAttempt.findUniqueOrThrow.mockResolvedValue({ id: 'a1', attemptNumber: 1, provider: null });
  db.orderActivity.create.mockResolvedValue({});
});

describe('an attempt on an order of store s1', () => {
  it('control — a courier of this store, switched on, is recorded', async () => {
    const res = await record(OURS);
    expect(res.status).toBe(200);
    expect(res.recordedFor).toBe(OURS);
  });

  it.each([
    ['a courier of ANOTHER store of the company', OTHER_STORE],
    ['a courier placed in no store', NOT_PLACED],
    ['a courier switched off', SWITCHED_OFF],
  ])('refuses %s — 404, no attempt is written', async (_name, courier) => {
    const res = await record(courier);
    expect(res.status).toBe(404);
    expect(appendDeliveryAttempt).not.toHaveBeenCalled();
  });

  it.each([
    ['housed in another store (an imported order)', OTHER_STORE],
    ['switched off after it took the parcel', SWITCHED_OFF],
  ])('the order’s OWN courier, %s, is still recorded — an old order keeps its courier', async (_name, courier) => {
    assertOrderAccess.mockResolvedValue({ allowed: true, order: orderWith(courier) });
    const res = await record(courier);
    expect(res.status).toBe(200);
    expect(res.recordedFor).toBe(courier);
  });
});
