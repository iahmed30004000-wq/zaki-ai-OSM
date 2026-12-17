import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * F-33 · A-114 — THE DASHBOARD'S TILES (`GET /api/analytics`), THROUGH THE REAL DOOR, WITH «يوم التقارير بتوقيت المتجر» OFF AND ON.
 *
 * OFF (the default, D-27 unanswered): the window handed to the profit engine, the comparison window before it, and the key the answer
 * is shared under are main's, byte for byte — «اليوم» at 00:30 in Amman is still the server's (UTC) day. ON: the store's midnight,
 * the same window the chart under the tiles cuts (`profitWindow`), and the zone is part of the shared answer's key.
 *
 * Mocks: the database (only `company.findUnique` matters — the switch; the vitals' counts answer 0), the context (a store in
 * Asia/Amman), the keys, the profit engine (`getCompanyAnalytics`, recording the window it is asked for), the outcomes, and the lane
 * (`heavyOnce`, recording the key and computing at once).
 */

const { db, world, analytics, keys } = vi.hoisted(() => {
  const world = { storeDay: false };
  const db = {
    company: {
      findUnique: vi.fn(async () => ({
        settings: JSON.stringify(world.storeDay ? { storeDayReports: { enabled: true, enabledAt: '2026-12-01T00:00:00.000Z' } } : {}),
      })),
    },
    order: { count: vi.fn(async () => 0), aggregate: vi.fn(async () => ({ _sum: { collectedAmount: 0, totalAmount: 0 }, _count: { _all: 0 } })) },
    orderItem: { groupBy: vi.fn(async () => []) },
    expense: { count: vi.fn(async () => 0) },
  };
  return { db, world, analytics: vi.fn(), keys: [] as string[] };
});

vi.mock('@/lib/db', () => ({ db }));
vi.mock('@/lib/geo-context', () => ({
  requireContext: async () => ({
    user: { id: 'u1', role: 'MANAGER', permissions: [] },
    companyId: 'c1',
    storeId: 's1',
    country: { timezone: 'Asia/Amman' },
  }),
}));
vi.mock('@/lib/authorization', () => ({ requirePermission: async () => undefined, can: () => true }));
vi.mock('@/lib/analytics', async (orig) => ({
  ...(await orig<typeof import('@/lib/analytics')>()),
  getCompanyAnalytics: (...a: unknown[]) => analytics(...a),
}));
vi.mock('@/lib/order-outcome', () => ({ countOutcomes: async () => ({ total: 0 }) }));
vi.mock('@/lib/heavy-lane', () => ({
  REPORT_TTL_MS: 0,
  heavyOnce: async (key: string, _ttl: number, compute: () => Promise<unknown>) => {
    keys.push(key);
    return compute();
  },
}));

import { GET } from './route';
import { forgetStoreDayReports } from '@/lib/store-day-switch';
import { profitWindow } from '@/lib/profit-to-date';

const ANALYTICS = {
  ordersCount: { total: 0 },
  rates: { confirmationRate: 0, deliveryRate: 0 },
  financials: { netProfit: 0, deliveredRevenue: 0 },
  productStats: [],
  rankings: {},
  moderatorLeaderboard: [],
  orders: [],
};

const iso = (d: Date | undefined) => d?.toISOString();
async function tiles(qs: string) {
  keys.length = 0;
  analytics.mockClear();
  const res = await GET(new Request(`http://localhost/api/analytics?${qs}`));
  expect(res.status).toBe(200);
  const [current, previous] = analytics.mock.calls.map((c) => c[2] as { start?: Date; end?: Date });
  return { window: current, previous, key: keys[0] };
}

// The OFF assertions are the server's midnight in the image, which is UTC: pinned here, so a machine in another zone reads the same.
let tzBefore: string | undefined;
beforeAll(() => {
  tzBefore = process.env.TZ;
  process.env.TZ = 'UTC';
});
afterAll(() => {
  if (tzBefore === undefined) delete process.env.TZ;
  else process.env.TZ = tzBefore;
});

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-10T21:30:00.000Z')); // 00:30 on 11/12 in Amman
  forgetStoreDayReports();
  analytics.mockResolvedValue(ANALYTICS);
});
afterEach(() => vi.useRealTimers());

describe('the switch OFF — the tiles are main’s, byte for byte', () => {
  beforeEach(() => {
    world.storeDay = false;
  });

  it('«اليوم» at 00:30 store time is still the server’s day, and the key is main’s', async () => {
    const t = await tiles('period=today');
    expect(iso(t.window.start)).toBe('2026-12-10T00:00:00.000Z');
    expect(iso(t.window.end)).toBe('2026-12-10T23:59:59.999Z');
    expect(iso(t.previous.start)).toBe('2026-12-09T00:00:00.000Z');
    expect(t.key).toBe('analytics|c1|s1|today|||2026-12-10T00:00:00.000Z|2026-12-10T23:59:59.999Z');
  });

  it('a picked day and the month are main’s too', async () => {
    const day = await tiles('period=all&startDate=2026-12-11&endDate=2026-12-11');
    expect(iso(day.window.start)).toBe('2026-12-11T00:00:00.000Z');
    expect(iso(day.window.end)).toBe('2026-12-11T23:59:59.999Z');
    expect(day.key).toBe('analytics|c1|s1|all|2026-12-11|2026-12-11|2026-12-11T00:00:00.000Z|2026-12-11T23:59:59.999Z');
    const month = await tiles('period=month');
    expect(iso(month.window.start)).toBe('2026-12-01T00:00:00.000Z');
  });
});

describe('the switch ON — the tiles cut the store’s day, the chart’s day', () => {
  beforeEach(() => {
    world.storeDay = true;
  });

  it('«اليوم» at 00:30 store time starts at the store’s midnight, and the zone is in the key', async () => {
    const t = await tiles('period=today');
    expect(iso(t.window.start)).toBe('2026-12-10T21:00:00.000Z');
    expect(iso(t.window.end)).toBe('2026-12-11T20:59:59.999Z');
    // «أمس» is the store's 10/12, compared against it
    expect(iso(t.previous.start)).toBe('2026-12-09T21:00:00.000Z');
    expect(t.key).toBe('analytics|c1|s1|today|||2026-12-10T21:00:00.000Z|2026-12-11T20:59:59.999Z|tz:Asia/Amman');
  });

  it('a picked day is the chart’s window for the same day of the store', async () => {
    const chart = profitWindow('2026-12-11', '2026-12-11', 'Asia/Amman')!;
    const t = await tiles('period=all&startDate=2026-12-11&endDate=2026-12-11');
    expect(iso(t.window.start)).toBe(chart.start.toISOString());
    expect(t.window.end!.getTime()).toBe(chart.end.getTime() - 1);
  });

  it('the month starts on the store’s first, at the store’s midnight', async () => {
    vi.setSystemTime(new Date('2026-11-30T21:30:00.000Z')); // 00:30 on 1/12 in Amman — the server still says November
    const t = await tiles('period=month');
    expect(iso(t.window.start)).toBe('2026-11-30T21:00:00.000Z');
    const last = await tiles('period=last_month');
    expect(iso(last.window.start)).toBe('2026-10-31T21:00:00.000Z');
    expect(iso(last.window.end)).toBe('2026-11-30T20:59:59.999Z');
  });
});
