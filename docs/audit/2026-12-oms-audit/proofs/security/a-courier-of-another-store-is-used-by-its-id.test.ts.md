# a-courier-of-another-store-is-used-by-its-id.test.ts

A failing vitest test: it fails on `7af334d` and must pass after the fix. Kept here as text; to run it see [../README.md](../README.md).

Proves:

- **A-126** — A courier of another store — or one switched off — is accepted by its id on eight doors: its fees are changed, and this store's orders, batches and statements are tied to it

```ts
import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * security-03 — A COURIER OF ANOTHER STORE IS ACCEPTED BY ITS ID.
 *
 * `src/lib/couriers/scope.ts` states the rule: «a courier belongs to ONE store … One function, used by every listing
 * and every guard … the one that drifts here creates a parcel under another store's account, with the money coming
 * back to the wrong books». The listings use it (`courierScope`), and so do the courier's own doors. These doors that
 * TAKE a courier id from the request do not — they look it up by `{ id, companyId }`:
 *
 *   · PUT  /api/settings/delivery-fees      (src/app/api/settings/delivery-fees/route.ts:99)  — writes the fee row OF that courier
 *   · POST /api/shipping-batches            (src/app/api/shipping-batches/route.ts:104)       — opens a trolley on it
 *
 * (the same lookup: orders/[id]/shipping:372 · shipping-batches/[id]:263 · ops/shipments:370 · ops/tracking/transfer:74 ·
 * orders/[id]/delivery-attempts:73 · finance/statements:172.)
 *
 * The person below stands in one Jordanian store; the other courier belongs to a second store of the same country.
 * Fake values only.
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
    shippingBatch: { findFirst: vi.fn(), count: vi.fn(), create: vi.fn() },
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

import { PUT as putFee } from '@/app/api/settings/delivery-fees/route';
import { POST as openBatch } from '@/app/api/shipping-batches/route';

const MINE = '11111111-1111-4111-8111-111111111111';
const NEXT_DOOR = '22222222-2222-4222-8222-222222222222';
const AMMAN = '33333333-3333-4333-8333-333333333333';

beforeEach(() => {
  vi.clearAllMocks();
  seed.couriers = [
    { id: MINE, companyId: 'c1', storeId: 'store-jo-1', name: 'شركة شحن المتجر الأول', code: 'ONE', isActive: true },
    { id: NEXT_DOOR, companyId: 'c1', storeId: 'store-jo-2', name: 'شركة شحن المتجر الثاني', code: 'TWO', isActive: true },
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

describe('standing in the first Jordanian store', () => {
  it('the second store’s courier is not found for a delivery fee — and no fee row is written for it', async () => {
    const res = await fee(NEXT_DOOR);
    expect(res.status).toBe(404);
    expect(seed.fees).toEqual([]);
  });

  it('the second store’s courier is not found for a shipping batch — and no trolley is opened on it', async () => {
    const res = await batch(NEXT_DOOR);
    expect(res.status).toBe(404);
    expect(seed.batches).toEqual([]);
  });
});

describe('the control: her own store’s courier', () => {
  it('takes a delivery fee', async () => {
    const res = await fee(MINE);
    expect(res.status).toBe(200);
    expect(seed.fees.map((f) => f.deliveryProviderId)).toEqual([MINE]);
  });

  it('opens a shipping batch', async () => {
    const res = await batch(MINE);
    expect(res.status).toBe(200);
    expect(seed.batches.map((b) => b.deliveryProviderId)).toEqual([MINE]);
  });
});
```
