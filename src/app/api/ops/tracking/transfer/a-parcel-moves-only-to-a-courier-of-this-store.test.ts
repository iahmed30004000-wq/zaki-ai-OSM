import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * ═══════════════════════════════════════════════════════════════════════
 * F-12 · A-126 — «تحويل لشركة تانية» MOVES A PARCEL ONLY TO A COURIER OF THIS STORE.
 *
 * `POST /api/ops/tracking/transfer` read the new courier by `{ id, companyId, isActive: true }`: switched on, but any
 * store's. An agent-kind courier of another store needed no trolley at all, so this store's order was simply put on the
 * other store's courier. Now `courierScope(companyId, storeId)` decides, plus `isActive` as before.
 *
 * The courier table answers `findFirst` by the `where` it is given — the door's read of the new courier and the helper's
 * read of the old one both. Mocks from `src/app/api/ops/a-transfer-before-handover-keeps-the-order.test.ts`.
 * ═══════════════════════════════════════════════════════════════════════
 */

const { db, requireContext, createReplacement, couriers } = vi.hoisted(() => ({
  db: {
    order: { findFirst: vi.fn(), update: vi.fn(), updateMany: vi.fn() },
    deliveryProvider: { findFirst: vi.fn() },
    shippingBatch: { findFirst: vi.fn(), updateMany: vi.fn() },
    deliveryFee: { findFirst: vi.fn() },
    orderActivity: { create: vi.fn() },
    $transaction: vi.fn(),
  },
  requireContext: vi.fn(),
  createReplacement: vi.fn(),
  couriers: { rows: [] as Record<string, unknown>[] },
}));

vi.mock('@/lib/db', () => ({ db }));
vi.mock('@/lib/geo-context', () => ({ requireContext: (...a: unknown[]) => requireContext(...a) }));
vi.mock('@/lib/authorization', () => ({ requirePermission: vi.fn() }));
vi.mock('@/lib/audit', () => ({ logAudit: vi.fn() }));
vi.mock('@/lib/replacement-order', () => ({ createReplacement: (...a: unknown[]) => createReplacement(...a) }));
vi.mock('@/lib/reservation', () => ({ releaseOrderLines: vi.fn() }));
vi.mock('@/lib/apps/events', () => ({ emitAppEvent: vi.fn() }));
vi.mock('@/lib/erp/shadow-shelf', () => ({ shadowShelf: vi.fn() }));
vi.mock('@/lib/couriers', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  adapterFor: () => ({ automated: false, code: 'MANUAL', name: 'يدوي' }),
}));

import { POST } from './route';

const OLD = '11111111-1111-4111-8111-111111111100';
const OURS = '11111111-1111-4111-8111-111111111101';
const OTHER_STORE = '11111111-1111-4111-8111-111111111102';
const NOT_PLACED = '11111111-1111-4111-8111-111111111103';
const SWITCHED_OFF = '11111111-1111-4111-8111-111111111104';
const ORDER_ID = '66666666-6666-4666-8666-666666666666';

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

const stored = () => ({
  id: ORDER_ID, orderNumber: 'SY-1', version: 5, confirmationStatus: 'CONFIRMED',
  shippingStatus: 'READY_FOR_PICKUP', shippedAt: null, labelPrintedAt: null,
  shippingBatchId: 'old-batch', deliveryProviderId: OLD, trackingNumber: null, courierSendStartedAt: null,
  totalAmount: 25, currency: 'JOD', customerId: 'cu1', regionId: 'r1', deliveryFee: 3,
  deliveryProvider: { id: OLD, name: 'أرامكس', kind: 'COMPANY' },
  replacedBy: null,
  shippingBatch: { status: 'READY', batchNumber: 'B-1' },
});

const transfer = async (toProviderId: string) => {
  const res = await POST(
    new Request('http://localhost/x', { method: 'POST', body: JSON.stringify({ orderId: ORDER_ID, toProviderId }) })
  );
  return { status: res.status, body: (await res.json()) as Record<string, unknown> };
};

beforeEach(() => {
  vi.clearAllMocks();
  const row = (id: string, storeId: string | null, isActive = true) =>
    ({ id, companyId: 'c1', storeId, isActive, name: `شركة ${id.slice(-2)}`, kind: 'COMPANY', code: 'X', adapterCode: null, apiEnabled: false });
  couriers.rows = [row(OLD, 's1'), row(OURS, 's1'), row(OTHER_STORE, 's2'), row(NOT_PLACED, null), row(SWITCHED_OFF, 's1', false)];
  requireContext.mockResolvedValue({
    user: { id: 'u1', name: 'م', role: 'DELIVERY_MANAGER' },
    companyId: 'c1', storeId: 's1',
    country: { orderPrefix: 'SY', minorUnit: 2, allowNegativeStock: false },
  });
  db.deliveryProvider.findFirst.mockImplementation(async ({ where }: { where: Record<string, unknown> }) => findCourier(where));
  db.order.findFirst.mockResolvedValue(stored());
  db.shippingBatch.findFirst.mockResolvedValue({ id: 'open-batch', batchNumber: 'B-9', status: 'READY' });
  db.deliveryFee.findFirst.mockResolvedValue({ fee: 3, lateThresholdDays: 5, returnFee: 1 });
  db.shippingBatch.updateMany.mockResolvedValue({ count: 1 });
  db.$transaction.mockImplementation(async (fn: (tx: unknown) => unknown) => fn(db));
  db.order.update.mockResolvedValue({});
  db.order.updateMany.mockResolvedValue({ count: 1 });
  createReplacement.mockResolvedValue({ id: 'rep1', orderNumber: 'SY-2' });
  db.orderActivity.create.mockResolvedValue({});
});

describe('a parcel of store s1 moves to another courier', () => {
  it('control — a courier of this store, switched on: the order moves', async () => {
    const res = await transfer(OURS);
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(db.order.updateMany.mock.calls[0][0].data.deliveryProviderId).toBe(OURS);
  });

  it.each([
    ['a courier of ANOTHER store of the company', OTHER_STORE],
    ['a courier placed in no store', NOT_PLACED],
    ['a courier switched off', SWITCHED_OFF],
  ])('refuses %s — 404, nothing moves and nothing is raised', async (_name, courier) => {
    const res = await transfer(courier);
    expect(res.status).toBe(404);
    expect(db.order.updateMany).not.toHaveBeenCalled();
    expect(db.order.update).not.toHaveBeenCalled();
    expect(createReplacement).not.toHaveBeenCalled();
    expect(db.$transaction).not.toHaveBeenCalled();
  });
});
