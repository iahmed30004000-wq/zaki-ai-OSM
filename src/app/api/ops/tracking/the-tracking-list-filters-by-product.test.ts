import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * «المنتج» ON «متابعة الشحن» (the owner, 16/12) — THE DOOR.
 *
 *   GET /api/ops/tracking?products=id1,id2
 *
 * Only the parcels whose order holds one of the chosen products — as its head product or on ANY line — and the numbers at
 * the top (the total, the chips, the companies) are counted over those same parcels, because the filter is a clause of
 * the one question the list asks. It works WITH the other choices (a company, a state…), never in their place; a
 * malformed id is dropped (never a 400), and another store's product finds nothing because the store leads the question.
 */

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Any = any;

const { db, requireContext, requirePermission } = vi.hoisted(() => ({
  db: {
    order: { findMany: vi.fn() },
    orderStatusLog: { findMany: vi.fn() },
    orderChangeRequest: { findMany: vi.fn() },
    orderActivity: { findMany: vi.fn() },
    deliveryFee: { findMany: vi.fn() },
    deliveryProvider: { findMany: vi.fn() },
    region: { findMany: vi.fn() },
    settlementMatch: { findMany: vi.fn() },
    warehouse: { findMany: vi.fn() },
  },
  requireContext: vi.fn(),
  requirePermission: vi.fn(),
}));

vi.mock('@/lib/db', () => ({ db }));
vi.mock('@/lib/geo-context', () => ({ requireContext: (...a: unknown[]) => requireContext(...a) }));
vi.mock('@/lib/authorization', () => ({ requirePermission: (...a: unknown[]) => requirePermission(...a), can: () => true }));
vi.mock('@/lib/pii-alert', () => ({ noteCustomersHandedOut: vi.fn(async () => undefined) }));

import { GET } from './route';

/** A judge of the question: the lean read answers only the parcels its `where` keeps. */
function matches(where: Any, row: Any): boolean {
  if (!where) return true;
  return Object.entries(where).every(([k, c]: [string, Any]) => {
    if (k === 'AND') return (Array.isArray(c) ? c : [c]).every((w: Any) => matches(w, row));
    if (k === 'OR') return c.some((w: Any) => matches(w, row));
    const v = row[k];
    if (c && typeof c === 'object' && !Array.isArray(c)) {
      if ('some' in c) return Array.isArray(v) && v.some((x: Any) => matches(c.some, x));
      if ('in' in c && !c.in.includes(v)) return false;
      if ('not' in c && v === c.not) return false;
      return true;
    }
    return v === c;
  });
}

const A = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const B = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const C = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const ELSEWHERE = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
const K1 = '11111111-1111-4111-8111-111111111111';
const K2 = '22222222-2222-4222-8222-222222222222';
const R1 = '33333333-3333-4333-8333-333333333333';

const parcel = (id: string, head: string, lines: string[], over: Record<string, unknown> = {}) => ({
  id,
  companyId: 'c1',
  storeId: 's1',
  orderNumber: `ORD-${id}`,
  merchantRef: null,
  trackingNumber: `TRK-${id}`,
  confirmationStatus: 'CONFIRMED',
  updatedAt: new Date(),
  createdAt: new Date(),
  shippingStatus: 'SHIPPED',
  settlementStatus: 'NOT_APPLICABLE',
  shippedAt: new Date(),
  outForDeliveryAt: null,
  deliveryFailureReason: null,
  totalAmount: 20,
  deliveryFee: 3,
  priceIncludesDelivery: false,
  collectedAmount: null,
  productId: head,
  items: lines.map((productId) => ({ companyId: 'c1', productId, quantity: 1, freeQuantity: 0, unitPrice: 20, discountShare: 0, deliveredQty: null })),
  returnReceipt: null,
  currency: 'USD',
  regionId: R1,
  deliveryProviderId: K1,
  sourceWarehouseId: null,
  customer: { fullName: 'زبون', phone: '0912345678', city: 'دمشق' },
  region: { id: R1, name: 'دمشق' },
  deliveryProvider: { id: K1, name: 'أبو علي', kind: 'AGENT' },
  _count: { deliveryAttempts: 0, notes: 0 },
  ...over,
});

const WORLD = [
  parcel('head-a', A, [A]),
  // A on the second line only; carried by the other company.
  parcel('line-a', B, [B, A], { deliveryProviderId: K2, deliveryProvider: { id: K2, name: 'أمان', kind: 'AGENT' } }),
  parcel('only-c', C, [C]),
  parcel('only-b', B, [B]),
  // Another store's parcel of A: never this store's answer.
  parcel('other-store', A, [A], { storeId: 's2' }),
];

const get = async (qs: string) => {
  const res = await GET(new Request(`http://localhost/api/ops/tracking?${qs}`));
  return { status: res.status, body: (await res.json()) as Any };
};
const ids = (body: Any) => (body.orders as Any[]).map((o) => o.id).sort();

beforeEach(() => {
  vi.clearAllMocks();
  requireContext.mockResolvedValue({ user: { id: 'u1', name: 'موظف تتبّع' }, companyId: 'c1', storeId: 's1', country: { minorUnit: 2, currencyCode: 'USD', code: 'SY' } });
  requirePermission.mockResolvedValue({});
  db.order.findMany.mockImplementation(async (args: Any) => WORLD.filter((p) => matches(args.where, p)));
  db.orderStatusLog.findMany.mockResolvedValue([]);
  db.orderChangeRequest.findMany.mockResolvedValue([]);
  db.orderActivity.findMany.mockResolvedValue([]);
  db.deliveryFee.findMany.mockResolvedValue([]);
  db.deliveryProvider.findMany.mockResolvedValue([{ id: K1, name: 'أبو علي' }, { id: K2, name: 'أمان' }]);
  db.region.findMany.mockResolvedValue([{ id: R1, name: 'دمشق' }]);
  db.settlementMatch.findMany.mockResolvedValue([]);
  db.warehouse.findMany.mockResolvedValue([]);
});

describe('«المنتج» on the shipment follow-up', () => {
  it('narrows the list to the orders that hold the product — as the head OR on any line — and the numbers at the top follow', async () => {
    const all = await get('');
    expect(all.body.facts.total).toBe(4);

    const { status, body } = await get(`products=${A}`);
    expect(status).toBe(200);
    expect(ids(body)).toEqual(['head-a', 'line-a']);
    expect(body.pagination.total).toBe(2);
    expect(body.facts.total).toBe(2);
    expect(body.facts.couriers.map((c: Any) => [c.id, c.count]).sort()).toEqual([[K1, 1], [K2, 1]]);
    expect(body.applied.products).toEqual([A]);
  });

  it('several products are «any of them»', async () => {
    const { body } = await get(`products=${A},${C}`);
    expect(ids(body)).toEqual(['head-a', 'line-a', 'only-c']);
    expect(body.facts.total).toBe(3);
  });

  it('and it works WITH the other choices — a company AND the product, never one in the place of the other', async () => {
    const { body } = await get(`products=${A}&courier=${K2}`);
    expect(ids(body)).toEqual(['line-a']);
    expect(body.pagination.total).toBe(1);
  });

  it('NEGATIVE: malformed ids are dropped, not refused — and with none left there is no product clause at all', async () => {
    const bad = await get(`products=${encodeURIComponent('<b>,../x,' + 'z'.repeat(70))}`);
    expect(bad.status).toBe(200);
    expect(bad.body.facts.total).toBe(4);
    expect('products' in bad.body.applied).toBe(false);
    expect(JSON.stringify(db.order.findMany.mock.calls[0][0].where)).not.toContain('items');

    const mixed = await get(`products=${encodeURIComponent('<b>')},${C}`);
    expect(ids(mixed.body)).toEqual(['only-c']);
  });

  it('NEGATIVE: a product of ANOTHER store finds nothing here — the store leads the question', async () => {
    const { body } = await get(`products=${ELSEWHERE}`);
    expect(body.orders).toEqual([]);
    expect(body.facts.total).toBe(0);
    expect(db.order.findMany.mock.calls[0][0].where).toMatchObject({ companyId: 'c1', storeId: 's1' });
  });
});
