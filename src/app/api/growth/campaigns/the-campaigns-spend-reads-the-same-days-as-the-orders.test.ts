import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * F-34 · A-110 — «الحملات»: «أُنفق» IS WHAT WAS SPENT IN THE DAYS WHOSE ORDERS ARE BESIDE IT.
 *
 *   • A linked campaign: the per-day rows the pulls keep (`ad_spend_days`), over the window's days — «اليوم» is today's spend only.
 *   • A typed campaign (D-28 «أ»): «—» on «اليوم», and so are the difference and the return; its total under «كل الوقت». The figure
 *     the edit form offers back is the stored total, whatever the period.
 *   • A window that begins before the first pulled day says «منذ …».
 *   • With «يوم التقارير بتوقيت المتجر» on, the spend's days are the days of the orders' window, cut at the store's midnight.
 *   • Two currencies are never one sum.
 *
 * The real GET; a fake database that answers `ad_spend_days` by the account, the campaign and the dates asked. The clock is fixed in
 * every test, at an hour that is the same calendar day from UTC−9 to UTC+14, so the server's own zone never moves the answer.
 */

const { state, DAY } = vi.hoisted(() => ({
  DAY: 86_400_000,
  state: {
    campaigns: [] as Record<string, unknown>[],
    days: [] as { adAccountId: string; campaignId: string; date: Date; spend: number; currency: string }[],
    settings: null as string | null,
    window: null as { start?: Date; end?: Date } | null,
    spendDates: [] as { gte?: Date; lte?: Date }[],
    performance: [] as Record<string, unknown>[],
  },
}));

type Where = {
  adAccountId?: { in?: string[] };
  campaignId?: { in?: string[] };
  date?: { gte?: Date; lte?: Date };
};

vi.mock('@/lib/db', () => {
  const match = (w: Where | undefined) =>
    state.days.filter((d) => {
      const r = w?.date ?? {};
      return (
        (!w?.adAccountId?.in || w.adAccountId.in.includes(d.adAccountId)) &&
        (!w?.campaignId?.in || w.campaignId.in.includes(d.campaignId)) &&
        (!r.gte || d.date >= r.gte) &&
        (!r.lte || d.date <= r.lte)
      );
    });
  const db = {
    campaign: { findMany: async () => state.campaigns },
    store: { findFirst: async () => ({ slug: 'shop' }) },
    adAccount: { findMany: async () => [] },
    company: { findUnique: async () => ({ settings: state.settings }) },
    adSpendDay: {
      groupBy: async (a: { by: string[]; where?: Where; _sum?: object; _min?: object }) => {
        if (a.where?.date) state.spendDates.push(a.where.date);
        const groups = new Map<string, typeof state.days>();
        for (const r of match(a.where)) {
          const key = a.by.map((k) => String((r as Record<string, unknown>)[k])).join('|');
          groups.set(key, [...(groups.get(key) ?? []), r]);
        }
        return [...groups.values()].map((rows) => ({
          ...Object.fromEntries(a.by.map((k) => [k, (rows[0] as Record<string, unknown>)[k]])),
          ...(a._sum ? { _sum: { spend: rows.reduce((n, r) => n + r.spend, 0) } } : {}),
          ...(a._min ? { _min: { date: rows.reduce((m, r) => (r.date < m ? r.date : m), rows[0].date) } } : {}),
        }));
      },
    },
  };
  return { db, default: db };
});
vi.mock('@/lib/geo-context', () => ({
  requireContext: vi.fn(async () => ({
    user: { id: 'u1', role: 'SUPER_ADMIN', status: 'ACTIVE', companyId: 'c1', effectiveGrants: { fullAccess: true, grants: {} } },
    companyId: 'c1', storeId: 's1', countryId: 'jo',
    country: { id: 'jo', code: 'JO', currencyCode: 'JOD', minorUnit: 3, timezone: 'Asia/Amman' },
  })),
}));
vi.mock('@/lib/authorization', async (orig) => ({
  ...(await orig<typeof import('@/lib/authorization')>()),
  requirePermission: vi.fn(async () => ({ id: 'u1' })),
}));
vi.mock('@/lib/insights-key', () => ({ mayReadInsights: () => true }));
vi.mock('@/lib/audit', () => ({ logAudit: vi.fn() }));
vi.mock('@/lib/passkey', () => ({ publicOrigin: () => 'https://shop.example' }));
vi.mock('@/lib/attribution-performance', () => ({
  campaignPerformance: vi.fn(async (a: { start?: Date; end?: Date }) => {
    state.window = { start: a.start, end: a.end };
    return state.performance;
  }),
}));

import { GET } from './route';
import { forgetStoreDayReports } from '@/lib/store-day-switch';

const NOW = new Date('2026-12-10T09:00:00.000Z');
const utcDay = (y: number, m: number, d: number) => new Date(Date.UTC(y, m - 1, d));

function campaign(over: Record<string, unknown>) {
  return {
    id: 'camp', name: 'حملة', platform: 'META', code: 'AB12', status: 'ACTIVE',
    spend: 0, spendSource: 'MANUAL', externalId: null, adAccountId: null, lastSyncAt: null,
    startDate: new Date(NOW.getTime() - 60 * DAY), endDate: null, notes: null, sortOrder: 0, productId: null,
    landingPage: null, product: null, adAccount: null,
    ...over,
  };
}
const linked = (over: Record<string, unknown>) =>
  campaign({
    spendSource: 'SYNCED', externalId: 'ext1', adAccountId: 'acc1', lastSyncAt: NOW,
    adAccount: { id: 'acc1', accountName: 'حساب', accountId: 'act_1', status: 'CONNECTED' },
    ...over,
  });
/** `n` days ending on 2026-12-10, the newest first: spend 1, 2, 3, … so every window has its own sum. */
function spendDays(n: number, over: Partial<(typeof state.days)[number]> = {}) {
  return Array.from({ length: n }, (_, i) => ({
    adAccountId: 'acc1', campaignId: 'ext1', date: utcDay(2026, 12, 10 - i), spend: i + 1, currency: 'JOD', ...over,
  }));
}

interface Body {
  totals: { spend: number | null; net: number | null; roas: number | null; revenue: number; spendMissing: number; since: string | null; currencies: string[] | null };
  campaigns: {
    id: string;
    storedSpend: number;
    money: { spend: number | null; revenue: number; net: number | null; roas: number | null; costPerOrder: number | null; costPerDelivered: number | null };
    spendNote: { since: string | null; unknown: string | null; currency: string | null };
  }[];
}
async function read(query: string): Promise<Body> {
  const res = await GET(new Request(`http://x/api/growth/campaigns?${query}`));
  expect(res.status).toBe(200);
  return (await res.json()) as Body;
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
  forgetStoreDayReports();
  state.campaigns = [];
  state.days = [];
  state.settings = null;
  state.window = null;
  state.spendDates = [];
  state.performance = [];
});
afterEach(() => {
  vi.useRealTimers();
});

describe('a linked campaign', () => {
  it('spent over ten days: «اليوم» is today’s spend only, in the row and in the header', async () => {
    state.campaigns = [linked({ id: 'L', spend: 55 })]; // 1 + 2 + … + 10
    state.days = spendDays(10);
    state.performance = [{ id: 'L', brought: 2, confirmed: 1, rejected: 0, delivered: 1, returned: 0, confirmationRate: 50, deliveryRate: 100, revenue: 25 }];

    const body = await read('period=today');
    const row = body.campaigns[0];
    expect(row.money.spend, `«أُنفق» لليوم = ${row.money.spend} (المفروض إنفاق اليوم وحده: 1)`).toBe(1);
    expect(row.money.net).toBe(24);
    expect(row.money.roas).toBe(25);
    expect(row.spendNote).toEqual({ since: null, unknown: null, currency: 'JOD' });
    expect(body.totals.spend).toBe(1);
    expect(body.totals.net).toBe(24);
    // The stored figure is untouched, and it is what the edit form gets back.
    expect(row.storedSpend).toBe(55);
  });

  it('«7 أيام» is the eight days of the window (the day seven days back to today), «كل الوقت» the stored total', async () => {
    state.campaigns = [linked({ id: 'L', spend: 55 })];
    state.days = spendDays(10);
    expect((await read('period=7d')).campaigns[0].money.spend).toBe(36); // 1 … 8
    expect((await read('period=all')).campaigns[0].money.spend).toBe(55);
  });

  it('a window that begins before the first pulled day says «منذ …» — the figure reads low, and says so', async () => {
    // Running for sixty days; the pull holds only the last ten (its first day for the account is 2026-12-01).
    state.campaigns = [linked({ id: 'L', spend: 400 })];
    state.days = spendDays(10);
    const body = await read('period=30d');
    expect(body.campaigns[0].money.spend).toBe(55);
    expect(body.campaigns[0].spendNote.since, '«منذ …» لم تُقَل').toBe('2026-12-01');
    expect(body.totals.since).toBe('2026-12-01');
    // Inside the pulled days nothing is said.
    expect((await read('period=7d')).campaigns[0].spendNote.since).toBeNull();
  });

  it('a window entirely before the first pulled day is not known: «—», never 0', async () => {
    state.campaigns = [linked({ id: 'L', spend: 400 })];
    state.days = spendDays(10);
    const body = await read('startDate=2026-11-01&endDate=2026-11-05');
    expect(body.campaigns[0].money.spend).toBeNull();
    expect(body.campaigns[0].money.net).toBeNull();
    expect(body.campaigns[0].spendNote).toMatchObject({ unknown: 'NOT_PULLED', since: '2026-12-01' });
  });

  it('two campaigns whose days came in two currencies are never one sum', async () => {
    state.campaigns = [linked({ id: 'J', spend: 5 }), linked({ id: 'U', externalId: 'ext2', adAccountId: 'acc2', spend: 7 })];
    state.days = [...spendDays(1), ...spendDays(1, { adAccountId: 'acc2', campaignId: 'ext2', currency: 'USD', spend: 7 })];
    const body = await read('period=today');
    expect(body.campaigns.map((c) => c.money.spend)).toEqual([1, 7]);
    expect(body.totals.spend, 'JOD و USD انجمعوا').toBeNull();
    expect(body.totals.net).toBeNull();
    expect(body.totals.currencies).toEqual(['JOD', 'USD']);
  });
});

describe('a typed campaign (D-28 «أ»)', () => {
  const typed = () => campaign({ id: 'T', spend: 300, startDate: new Date(NOW.getTime() - 29 * DAY) });

  it('«اليوم»: «—», and the difference, the return and the costs worked out from it are «—» too', async () => {
    state.campaigns = [typed()];
    state.performance = [{ id: 'T', brought: 2, confirmed: 1, rejected: 0, delivered: 1, returned: 0, confirmationRate: 50, deliveryRate: 100, revenue: 25 }];
    const body = await read('period=today');
    const row = body.campaigns[0];
    expect(row.money.spend, `«أُنفق» لليوم = ${row.money.spend}: مجموع الحملة المكتوب باليد مطروح من طلبات يوم`).toBeNull();
    expect(row.money).toMatchObject({ net: null, roas: null, costPerOrder: null, costPerDelivered: null, revenue: 25 });
    expect(row.spendNote.unknown).toBe('TYPED');
    expect(row.storedSpend).toBe(300);
    // The header leaves it out and says so; with a spend it cannot know, it works out no difference.
    expect(body.totals).toMatchObject({ spend: 0, net: null, roas: null, spendMissing: 1, revenue: 25 });
  });

  it('«كل الوقت»: the total', async () => {
    state.campaigns = [typed()];
    const body = await read('period=all');
    expect(body.campaigns[0].money.spend).toBe(300);
    expect(body.campaigns[0].spendNote.unknown).toBeNull();
    expect(body.totals.spend).toBe(300);
  });

  it('a period its own dates say it was not running in is 0 — known, not «—»', async () => {
    state.campaigns = [campaign({ id: 'T', spend: 300, startDate: utcDay(2026, 10, 1), endDate: utcDay(2026, 10, 20) })];
    const body = await read('period=today');
    expect(body.campaigns[0].money.spend).toBe(0);
    expect(body.totals.spendMissing).toBe(0);
  });
});

describe('with «يوم التقارير بتوقيت المتجر» on', () => {
  it('the spend’s days are the days of the orders’ window, cut at the store’s midnight', async () => {
    // 22:30 UTC on the 10th is 01:30 on the 11th in Amman: the store's «اليوم» is the 11th.
    vi.setSystemTime(new Date('2026-12-10T22:30:00.000Z'));
    state.settings = JSON.stringify({ storeDayReports: { enabled: true, enabledAt: '2026-12-01T00:00:00.000Z' } });
    state.campaigns = [linked({ id: 'L', spend: 100 })];
    state.days = [
      { adAccountId: 'acc1', campaignId: 'ext1', date: utcDay(2026, 12, 11), spend: 4, currency: 'JOD' },
      { adAccountId: 'acc1', campaignId: 'ext1', date: utcDay(2026, 12, 10), spend: 9, currency: 'JOD' },
    ];

    const body = await read('period=today');
    expect(state.window?.start?.toISOString()).toBe('2026-12-10T21:00:00.000Z');
    expect(state.window?.end?.toISOString()).toBe('2026-12-11T20:59:59.999Z');
    expect(state.spendDates.at(-1)).toEqual({ gte: utcDay(2026, 12, 11), lte: utcDay(2026, 12, 11) });
    expect(body.campaigns[0].money.spend).toBe(4);
  });
});
