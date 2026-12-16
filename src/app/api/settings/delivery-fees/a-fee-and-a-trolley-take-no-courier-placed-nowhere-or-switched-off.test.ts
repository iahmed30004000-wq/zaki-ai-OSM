import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * F-12 · A-126 — THE TWO DOORS OF THE AUDIT'S PROOF, ASKED THE OTHER TWO QUESTIONS.
 *
 * `a-courier-of-another-store-is-used-by-its-id.test.ts` (the audit's proof, copied beside it) asks about a courier of
 * ANOTHER store. The rule of `src/lib/couriers/scope.ts` has two more refusals: a courier placed in NO store («غير مُسنَدة
 * لأي متجر — لا يمكن استعمالها حتى تُسنَد») and a courier switched off. Same harness, same person, same store.
 */

type Row = Record<string, unknown>;

function matches(row: Row, where: Row | undefined): boolean {
  if (!where) return true;
  return Object.entries(where).every(([key, want]) => {
    if (key === 'OR') return (want as Row[]).some((w) => matches(row, w));
    if (key === 'AND') return ([] as Row[]).concat(want as Row[] | Row).every((w) => matches(row, w));
    if (key === 'NOT') return !matches(row, want as Row);
    const have = row[key];
    if (want !== null && typeof want === 'object') {
      const w = want as Row;
      if ('in' in w) return (w.in as unknown[]).includes(have);
      if ('not' in w) return have !== w.not;
      return true;
    }
    return have === want;
  });
}

const { db, seed } = vi.hoisted(() => ({
  seed: {
    couriers: [] as Record<string, unknown>[],
    fees: [] as Record<string, unknown>[],
    batches: [] as Record<string, unknown>[],
  },
  db: {
    deliveryProvider: { findFirst: vi.fn() },
    region: { findFirst: vi.fn() },
    deliveryFee: { findFirst: vi.fn(), create: vi.fn(), update: vi.fn() },
    shippingBatch: { findFirst: vi.fn(), findMany: vi.fn(), count: vi.fn(), create: vi.fn() },
  } as Record<string, any>,
}));

const HER = { id: 'u-jo', name: 'مسؤولة شحن المتجر الأول', role: 'CUSTOM', status: 'ACTIVE', companyId: 'c1' };

vi.mock('@/lib/db', () => ({ db, default: db }));
vi.mock('@/lib/audit', () => ({ logAudit: vi.fn() }));
vi.mock('@/lib/couriers/city-gaps', () => ({ courierCityGaps: vi.fn(async () => []) }));
vi.mock('@/lib/shipment-warehouse', () => ({
  ShipmentPlaceRefused: class ShipmentPlaceRefused extends Error {},
  shipmentPlace: vi.fn(async () => null),
  shipmentPlaceBody: vi.fn(() => ({})),
  shipmentWarehouseChoices: vi.fn(async () => []),
}));
vi.mock('@/lib/warehouses', () => ({ reachesWarehouse: () => true, warehousesReachedBy: vi.fn(async () => []) }));
vi.mock('@/lib/geo-context', async (orig) => ({
  ...(await orig<typeof import('@/lib/geo-context')>()),
  requireContext: async () => ({
    user: HER,
    companyId: 'c1',
    storeId: 'store-jo-1',
    countryId: 'country-jo',
    country: { code: 'JO', minorUnit: 3, currencyCode: 'JOD', timezone: 'Asia/Amman' },
  }),
}));
vi.mock('@/lib/authorization', async (orig) => ({
  ...(await orig<typeof import('@/lib/authorization')>()),
  requirePermission: async () => HER,
  can: () => true,
}));

import { PUT as putFee } from './route';
import { POST as openBatch } from '@/app/api/shipping-batches/route';

const MINE = '11111111-1111-4111-8111-111111111111';
const NOT_PLACED = '22222222-2222-4222-8222-222222222223';
const SWITCHED_OFF = '22222222-2222-4222-8222-222222222224';
const AMMAN = '33333333-3333-4333-8333-333333333333';

beforeEach(() => {
  vi.clearAllMocks();
  seed.couriers = [
    { id: MINE, companyId: 'c1', storeId: 'store-jo-1', name: 'شركة شحن المتجر الأول', code: 'ONE', isActive: true },
    { id: NOT_PLACED, companyId: 'c1', storeId: null, name: 'شركة غير مُسنَدة', code: 'NUL', isActive: true },
    { id: SWITCHED_OFF, companyId: 'c1', storeId: 'store-jo-1', name: 'شركة موقوفة', code: 'OFF', isActive: false },
  ];
  seed.fees = [];
  seed.batches = [];
  db.deliveryProvider.findFirst.mockImplementation(async (a: { where?: Row }) => seed.couriers.find((c) => matches(c, a?.where)) ?? null);
  db.region.findFirst.mockImplementation(async (a: { where?: Row }) =>
    matches({ id: AMMAN, countryId: 'country-jo', name: 'عمّان' }, a?.where) ? { id: AMMAN, name: 'عمّان' } : null,
  );
  db.deliveryFee.findFirst.mockImplementation(async (a: { where?: Row }) => seed.fees.find((f) => matches(f, a?.where)) ?? null);
  db.deliveryFee.create.mockImplementation(async (a: { data: Row }) => {
    const row = { id: `fee-${seed.fees.length + 1}`, lateThresholdDays: 3, returnFee: 0, courierCityId: null, ...a.data };
    seed.fees.push(row);
    return row;
  });
  db.shippingBatch.findFirst.mockResolvedValue(null);
  db.shippingBatch.count.mockResolvedValue(0);
  db.shippingBatch.findMany.mockResolvedValue([]); // the batch number reads the highest one (F-16), after the audit's commit
  db.shippingBatch.create.mockImplementation(async (a: { data: Row }) => {
    const row = { id: `b-${seed.batches.length + 1}`, ...a.data, provider: null };
    seed.batches.push(row);
    return row;
  });
});

const fee = (deliveryProviderId: string) =>
  putFee(
    new Request('http://x/api/settings/delivery-fees', {
      method: 'PUT',
      body: JSON.stringify({ deliveryProviderId, regionId: AMMAN, fee: 2 }),
    }),
  );
const batch = (deliveryProviderId: string) =>
  openBatch(new Request('http://x/api/shipping-batches', { method: 'POST', body: JSON.stringify({ deliveryProviderId }) }));

describe.each([
  ['a courier placed in no store', NOT_PLACED],
  ['a courier switched off', SWITCHED_OFF],
])('standing in the first Jordanian store, %s', (_name, courier) => {
  it('is not found for a delivery fee — and no fee row is written for it', async () => {
    const res = await fee(courier);
    expect(res.status).toBe(404);
    expect(seed.fees).toEqual([]);
  });

  it('is not found for a shipping batch — and no trolley is opened on it', async () => {
    const res = await batch(courier);
    expect(res.status).toBe(404);
    expect(seed.batches).toEqual([]);
  });
});

describe('the control: her own store’s courier, switched on', () => {
  it('takes a delivery fee and opens a shipping batch', async () => {
    expect((await fee(MINE)).status).toBe(200);
    expect((await batch(MINE)).status).toBe(200);
    expect(seed.fees.map((f) => f.deliveryProviderId)).toEqual([MINE]);
    expect(seed.batches.map((b) => b.deliveryProviderId)).toEqual([MINE]);
  });
});
