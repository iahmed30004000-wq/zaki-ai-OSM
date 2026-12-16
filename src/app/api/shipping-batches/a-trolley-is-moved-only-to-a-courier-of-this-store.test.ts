import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * ═══════════════════════════════════════════════════════════════════════
 * F-12 · A-126 — `PATCH /api/shipping-batches/[id]` MOVES A TROLLEY ONLY TO A COURIER OF THIS STORE, SWITCHED ON.
 *
 * The door looked the new courier up by `{ id, companyId }`: a courier of another store of the company, one placed in no
 * store, or one switched off was accepted and this store's trolley was put on its books. Now it asks
 * `{ id, ...courierScope(companyId, storeId), isActive: true }` (`src/lib/couriers/scope.ts`).
 *
 * The old trolley keeps its courier: the courier it was opened on, sent back with a note, is no new choice — it is not
 * looked up and not refused, whatever store it was placed in since.
 *
 * The courier table answers `findFirst` by the `where` it is given (plain keys must equal the row's), so a door that asks
 * by company only finds the other store's courier and the test fails. Mocks from `the-trolley-goes-one-way.test.ts`.
 *
 * F-19 · A-053 (named in its PR as pinning the old behaviour): the batch door no longer moves a trolley to ANY other courier —
 * the transfer door is the way. A new courier, of this store or not, is refused by name (400 BATCH_COURIER_NOT_HERE) and the
 * trolley is not touched; the trolley's own courier sent back with a note is still saved and still not looked up.
 * ═══════════════════════════════════════════════════════════════════════
 */

const { db, requireContext, couriers } = vi.hoisted(() => ({
  db: {
    shippingBatch: { findFirst: vi.fn(), updateMany: vi.fn(), findUniqueOrThrow: vi.fn() },
    order: { updateMany: vi.fn(), findMany: vi.fn(), count: vi.fn() },
    orderStatusLog: { createMany: vi.fn() },
    orderChangeRequest: { findMany: vi.fn() },
    deliveryProvider: { findFirst: vi.fn() },
    $transaction: vi.fn(),
  },
  requireContext: vi.fn(),
  couriers: { rows: [] as Record<string, unknown>[] },
}));

vi.mock('@/lib/db', () => ({ db }));
vi.mock('@/lib/geo-context', () => ({ requireContext: (...a: unknown[]) => requireContext(...a) }));
vi.mock('@/lib/authorization', () => ({ can: () => true, authorize: () => ({ allowed: true }), requirePermission: vi.fn() }));
vi.mock('@/lib/audit', () => ({ logAudit: vi.fn() }));
vi.mock('@/lib/pii-alert', () => ({ noteCustomersHandedOut: vi.fn() }));
vi.mock('@/lib/apps/events', () => ({ emitAppEvent: vi.fn(async () => 1) }));

import { PATCH } from './[id]/route';

const OURS = '11111111-1111-4111-8111-111111111101';
const OTHER_STORE = '11111111-1111-4111-8111-111111111102';
const NOT_PLACED = '11111111-1111-4111-8111-111111111103';
const SWITCHED_OFF = '11111111-1111-4111-8111-111111111104';

/** Prisma's `findFirst` over the little table: every plain key of the `where` must equal the row's. */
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

const BATCH = (over: Record<string, unknown> = {}) => ({
  id: 'b1', companyId: 'c1', storeId: 's1', status: 'READY', shippedAt: null, batchNumber: 'BATCH-1', deliveryProviderId: OURS, ...over,
});

const patch = async (body: Record<string, unknown>) => {
  const res = await PATCH(
    new Request('http://localhost/api/shipping-batches/b1', { method: 'PATCH', body: JSON.stringify(body) }),
    { params: Promise.resolve({ id: 'b1' }) }
  );
  const said = (await res.json()) as { code?: string };
  return { status: res.status, code: said.code, written: db.shippingBatch.updateMany.mock.calls[0]?.[0]?.data as Record<string, unknown> | undefined };
};

beforeEach(() => {
  vi.clearAllMocks();
  couriers.rows = [
    { id: OURS, companyId: 'c1', storeId: 's1', isActive: true, name: 'شركة هذا المتجر' },
    { id: OTHER_STORE, companyId: 'c1', storeId: 's2', isActive: true, name: 'شركة متجر آخر' },
    { id: NOT_PLACED, companyId: 'c1', storeId: null, isActive: true, name: 'شركة غير مُسنَدة' },
    { id: SWITCHED_OFF, companyId: 'c1', storeId: 's1', isActive: false, name: 'شركة موقوفة' },
  ];
  requireContext.mockResolvedValue({ user: { id: 'u1', name: 'م', role: 'WAREHOUSE' }, companyId: 'c1', storeId: 's1' });
  db.deliveryProvider.findFirst.mockImplementation(async ({ where }: { where: Record<string, unknown> }) => findCourier(where));
  db.shippingBatch.findFirst.mockResolvedValue(BATCH());
  db.shippingBatch.updateMany.mockResolvedValue({ count: 1 });
  db.shippingBatch.findUniqueOrThrow.mockResolvedValue(BATCH());
  db.order.findMany.mockResolvedValue([]);
  db.order.count.mockResolvedValue(0);
  db.orderChangeRequest.findMany.mockResolvedValue([]);
  db.$transaction.mockImplementation(async (fn: (tx: unknown) => unknown) => fn(db));
});

describe('a trolley of store s1 is asked to change courier', () => {
  it('F-19 · A-053 — even to a courier of this store, switched on: refused by name, the trolley is not touched', async () => {
    db.shippingBatch.findFirst.mockResolvedValue(BATCH({ deliveryProviderId: null }));
    const res = await patch({ deliveryProviderId: OURS });
    expect(res.status).toBe(400);
    expect(res.code).toBe('BATCH_COURIER_NOT_HERE');
    expect(db.shippingBatch.updateMany).not.toHaveBeenCalled();
  });

  it.each([
    ['a courier of ANOTHER store of the company', OTHER_STORE],
    ['a courier placed in no store', NOT_PLACED],
    ['a courier switched off', SWITCHED_OFF],
  ])('refuses %s — the trolley is not touched', async (_name, courier) => {
    const res = await patch({ deliveryProviderId: courier });
    expect(res.status).toBe(400);
    expect(res.code).toBe('BATCH_COURIER_NOT_HERE');
    expect(db.shippingBatch.updateMany).not.toHaveBeenCalled();
  });

  it('an old trolley keeps its courier: the same courier sent back with a note is saved, not refused, and not looked up', async () => {
    db.shippingBatch.findFirst.mockResolvedValue(BATCH({ deliveryProviderId: OTHER_STORE }));
    const res = await patch({ deliveryProviderId: OTHER_STORE, notes: 'ملاحظة' });
    expect(res.status).toBe(200);
    expect(db.deliveryProvider.findFirst).not.toHaveBeenCalled();
    expect(res.written).toEqual({ notes: 'ملاحظة' });
  });
});
