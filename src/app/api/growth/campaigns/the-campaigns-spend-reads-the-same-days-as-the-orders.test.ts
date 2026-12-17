import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * F-34 · A-110 — «الحملات»: «أُنفق» IS WHAT WAS SPENT IN THE DAYS WHOSE ORDERS ARE BESIDE IT.
 *
 *   • A linked campaign: the per-day rows the pulls keep (`ad_spend_days`), over the window's days — «اليوم» is today's spend only.
 *     The rows are as fresh as the account's last pull: a day after it is «—» (never a 0 that reads as a win), the day of the pull is
 *     the figure «حتى HH:MM», and a window that begins before the first pulled day says «منذ …».
 *   • A typed campaign (D-28 «أ»): «—» on «اليوم», and so are the difference and the return; its total under «كل الوقت» or a window
 *     holding its whole dated life. The figure the edit form offers back is the stored total, whatever the period.
 *   • With «يوم التقارير بتوقيت المتجر» on or off, the spend's days are the days of the orders' window.
 *   • Two currencies are never one sum, and a figure in another currency than the store's is never set against its revenue.
 *   • Only this store's rows: another store's or another company's, with the same account and campaign ids, count for nothing.
 *
 * The real GET; a fake database that answers `ad_spend_days` by the company, the store, the account, the campaign and the dates
 * asked. The server's zone is fixed (UTC) and the clock too; the one test about the server's own midnight sets another zone on purpose.
 */

const { state, DAY } = vi.hoisted(() => ({
  DAY: 86_400_000,
  state: {
    storeId: 's1' as string | null,
    campaigns: [] as Record<string, unknown>[],
    days: [] as Row[],
    settings: null as string | null,
    window: null as { start?: Date; end?: Date } | null,
    spendDates: [] as { gte?: Date; lte?: Date }[],
    performance: [] as Record<string, unknown>[],
  },
}));

interface Row {
  companyId: string;
  storeId: string;
  adAccountId: string;
  campaignId: string;
  date: Date;
  spend: number;
  currency: string;
  pulledAt: Date;
}
type Where = {
  companyId?: string;
  storeId?: string;
  id?: { in?: string[] };
  adAccountId?: string | { in?: string[] };
  campaignId?: { in?: string[] };
  date?: { gte?: Date; lte?: Date; lt?: Date };
};

vi.mock('@/lib/db', () => {
  const match = (w: Where | undefined) =>
    state.days.filter((d) => {
      if (!w) return true;
      const r = w.date ?? {};
      const acc = w.adAccountId;
      return (
        // `inStore` with no store is `id: { in: [] }`: nothing.
        !(w.id?.in && w.id.in.length === 0) &&
        (w.companyId === undefined || d.companyId === w.companyId) &&
        (w.storeId === undefined || d.storeId === w.storeId) &&
        (acc === undefined || (typeof acc === 'string' ? d.adAccountId === acc : !acc.in || acc.in.includes(d.adAccountId))) &&
        (!w.campaignId?.in || w.campaignId.in.includes(d.campaignId)) &&
        (!r.gte || d.date >= r.gte) &&
        (!r.lte || d.date <= r.lte) &&
        (!r.lt || d.date < r.lt)
      );
    });
  const pick = (rows: Row[], k: 'date' | 'pulledAt', most: boolean) =>
    rows.reduce((m, r) => ((most ? r[k] > m : r[k] < m) ? r[k] : m), rows[0][k]);
  const db = {
    campaign: { findMany: async () => state.campaigns },
    store: { findFirst: async () => ({ slug: 'shop' }) },
    adAccount: { findMany: async () => [] },
    company: { findUnique: async () => ({ settings: state.settings }) },
    adSpendDay: {
      groupBy: async (a: { by: (keyof Row)[]; where?: Where; _sum?: object; _min?: object; _max?: { date?: boolean; pulledAt?: boolean } }) => {
        if (a.where?.date && a._sum) state.spendDates.push(a.where.date);
        const groups = new Map<string, Row[]>();
        for (const r of match(a.where)) {
          const key = a.by.map((k) => String(r[k])).join('|');
          groups.set(key, [...(groups.get(key) ?? []), r]);
        }
        return [...groups.values()].map((rows) => ({
          ...Object.fromEntries(a.by.map((k) => [k, rows[0][k]])),
          ...(a._sum ? { _sum: { spend: rows.reduce((n, r) => n + r.spend, 0) } } : {}),
          ...(a._min ? { _min: { date: pick(rows, 'date', false) } } : {}),
          ...(a._max ? { _max: { date: pick(rows, 'date', true), pulledAt: pick(rows, 'pulledAt', true) } } : {}),
        }));
      },
      findFirst: async (a: { where?: Where }) => {
        const rows = match(a.where).sort((x, y) => y.date.getTime() - x.date.getTime());
        return rows[0] ? { adAccountId: rows[0].adAccountId, pulledAt: rows[0].pulledAt } : null;
      },
    },
  };
  return { db, default: db };
});
vi.mock('@/lib/geo-context', () => ({
  requireContext: vi.fn(async () => ({
    user: { id: 'u1', role: 'SUPER_ADMIN', status: 'ACTIVE', companyId: 'c1', effectiveGrants: { fullAccess: true, grants: {} } },
    companyId: 'c1', storeId: state.storeId, countryId: 'jo',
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
/** The morning pull of the 10th: today is pulled up to 06:00. */
const PULLED = new Date('2026-12-10T06:00:00.000Z');
const utcDay = (y: number, m: number, d: number) => new Date(Date.UTC(y, m - 1, d));
const serverZone = process.env.TZ;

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
/** `n` days ending on `last` (2026-12-10 by default), the newest first: spend 1, 2, 3, … so every window has its own sum. */
function spendDays(n: number, over: Partial<Row> = {}, last = 10): Row[] {
  return Array.from({ length: n }, (_, i) => ({
    companyId: 'c1', storeId: 's1', adAccountId: 'acc1', campaignId: 'ext1',
    date: utcDay(2026, 12, last - i), spend: i + 1, currency: 'JOD', pulledAt: PULLED, ...over,
  }));
}
const today = (brought = 2, revenue = 25, id = 'L') => [
  { id, brought, confirmed: 1, rejected: 0, delivered: 1, returned: 0, confirmationRate: 50, deliveryRate: 100, revenue },
];

interface Body {
  totals: {
    spend: number | null; net: number | null; roas: number | null; revenue: number;
    spendMissing: number; since: string | null; until: string | null; currencies: string[] | null;
  };
  insights: { best: unknown; worst: unknown; spentNoOrders: number };
  campaigns: {
    id: string;
    storedSpend: number;
    money: { spend: number | null; revenue: number; net: number | null; roas: number | null; costPerOrder: number | null; costPerDelivered: number | null };
    spendNote: { since: string | null; until: string | null; pulledTo: string | null; unknown: string | null; currency: string | null };
  }[];
}
async function read(query: string): Promise<Body> {
  const res = await GET(new Request(`http://x/api/growth/campaigns?${query}`));
  expect(res.status).toBe(200);
  return (await res.json()) as Body;
}

beforeAll(() => {
  process.env.TZ = 'UTC';
});
afterAll(() => {
  process.env.TZ = serverZone;
});
beforeEach(() => {
  process.env.TZ = 'UTC';
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
  forgetStoreDayReports();
  state.storeId = 's1';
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
  it('spent over ten days: «اليوم» is today’s spend only — pulled up to 06:00, and says so', async () => {
    state.campaigns = [linked({ id: 'L', spend: 55 })]; // 1 + 2 + … + 10
    state.days = spendDays(10);
    state.performance = today();

    const body = await read('period=today');
    const row = body.campaigns[0];
    expect(row.money.spend, `«أُنفق» لليوم = ${row.money.spend} (المفروض إنفاق اليوم وحده: 1)`).toBe(1);
    expect(row.money.net).toBe(24);
    expect(row.money.roas).toBe(25);
    expect(row.spendNote).toEqual({ since: null, until: '06:00', pulledTo: null, unknown: null, currency: 'JOD' });
    expect(body.totals).toMatchObject({ spend: 1, net: 24, until: '06:00', spendMissing: 0 });
    // The stored figure is untouched, and it is what the edit form gets back.
    expect(row.storedSpend).toBe(55);
  });

  it('«7 أيام» is the eight days of the window (the day seven days back to today), «كل الوقت» the stored total', async () => {
    state.campaigns = [linked({ id: 'L', spend: 55 })];
    state.days = spendDays(10);
    expect((await read('period=7d')).campaigns[0].money.spend).toBe(36); // 1 … 8
    expect((await read('period=all')).campaigns[0].money.spend).toBe(55);
  });

  it('a day after the last pull is «—», never a 0 that reads as a win: today has no row yet', async () => {
    // The last pull ran yesterday morning; nothing of today is known.
    state.campaigns = [linked({ id: 'L', spend: 55 })];
    state.days = spendDays(9, { pulledAt: new Date('2026-12-09T06:00:00.000Z') }, 9);
    state.performance = today();
    const body = await read('period=today');
    const row = body.campaigns[0];
    expect(row.money.spend, `«أُنفق» لليوم = ${row.money.spend} قبل ما ينسحب اليوم`).toBeNull();
    expect(row.money).toMatchObject({ net: null, roas: null, revenue: 25 });
    expect(row.spendNote).toMatchObject({ unknown: 'NOT_PULLED', pulledTo: '2026-12-09' });
    // Not crowned, not counted a loss, the header works out no difference.
    expect(body.insights.best).toBeNull();
    expect(body.insights.worst).toBeNull();
    expect(body.totals).toMatchObject({ net: null, spendMissing: 1 });
  });

  it('a pull that stopped three days ago: every window past that day is «—»', async () => {
    state.campaigns = [linked({ id: 'L', spend: 55 })];
    state.days = spendDays(7, { pulledAt: new Date('2026-12-07T06:00:00.000Z') }, 7);
    for (const period of ['today', 'yesterday', '7d']) {
      const row = (await read(`period=${period}`)).campaigns[0];
      expect(row.money.spend, period).toBeNull();
      expect(row.spendNote.pulledTo, period).toBe('2026-12-07');
    }
    // A window the pull covered whole is the figure, with nothing to say.
    const covered = (await read('startDate=2026-12-02&endDate=2026-12-05')).campaigns[0];
    expect(covered.money.spend).toBe(3 + 4 + 5 + 6);
    expect(covered.spendNote).toMatchObject({ until: null, pulledTo: null, unknown: null });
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

  it('a window with nothing pulled in it or before it is not known: «—», never 0', async () => {
    state.campaigns = [linked({ id: 'L', spend: 400 })];
    state.days = spendDays(10);
    const body = await read('startDate=2026-11-01&endDate=2026-11-05');
    expect(body.campaigns[0].money.spend).toBeNull();
    expect(body.campaigns[0].money.net).toBeNull();
    expect(body.campaigns[0].spendNote).toMatchObject({ unknown: 'NOT_PULLED' });
  });

  it('an account with no pulled day at all: «—», NOT_PULLED, and no «منذ»', async () => {
    state.campaigns = [linked({ id: 'L', spend: 400 })];
    const row = (await read('period=today')).campaigns[0];
    expect(row.money.spend).toBeNull();
    expect(row.spendNote).toEqual({ since: null, until: null, pulledTo: null, unknown: 'NOT_PULLED', currency: null });
  });

  it('one campaign whose days came in two currencies: «—», MIXED_CURRENCY', async () => {
    state.campaigns = [linked({ id: 'L', spend: 9 })];
    state.days = [...spendDays(1), ...spendDays(1, { currency: 'USD', spend: 8 }).map((r) => ({ ...r, date: utcDay(2026, 12, 9) }))];
    const row = (await read('period=7d')).campaigns[0];
    expect(row.money.spend).toBeNull();
    expect(row.spendNote.unknown).toBe('MIXED_CURRENCY');
  });

  it('two campaigns in two currencies are never one sum, and the USD one is never set against JOD revenue', async () => {
    state.campaigns = [linked({ id: 'J', spend: 5 }), linked({ id: 'U', externalId: 'ext2', adAccountId: 'acc2', spend: 7 })];
    state.days = [...spendDays(1), ...spendDays(1, { adAccountId: 'acc2', campaignId: 'ext2', currency: 'USD', spend: 7 })];
    state.performance = [...today(2, 25, 'J'), ...today(2, 30, 'U')];
    const body = await read('period=today');
    const [jod, usd] = body.campaigns;
    expect(jod.money).toMatchObject({ spend: 1, net: 24 });
    expect(usd.money, 'USD انطرحت من دنانير').toMatchObject({ spend: 7, net: null, roas: null, costPerOrder: null, costPerDelivered: null });
    expect(usd.spendNote).toMatchObject({ unknown: 'MIXED_CURRENCY', currency: 'USD' });
    expect(body.totals.spend, 'JOD و USD انجمعوا').toBeNull();
    expect(body.totals.net).toBeNull();
    expect(body.totals.currencies).toEqual(['JOD', 'USD']);
  });

  it('only this store’s rows: another store’s and another company’s, with the same ids, count for nothing', async () => {
    state.campaigns = [linked({ id: 'L', spend: 400 })];
    state.days = [
      ...spendDays(10),
      // Same account and campaign ids, a fortune spent, and days that would hide «منذ …» and stretch «حتى …».
      ...spendDays(40, { storeId: 's2', spend: 1000, pulledAt: NOW }),
      ...spendDays(40, { companyId: 'c2', spend: 1000, pulledAt: NOW }),
    ];
    const body = await read('period=30d');
    expect(body.campaigns[0].money.spend).toBe(55);
    expect(body.campaigns[0].spendNote).toMatchObject({ since: '2026-12-01', until: '06:00' });
  });

  it('with no store chosen nothing is read: «—», never another store’s days', async () => {
    state.storeId = null;
    state.campaigns = [linked({ id: 'L', spend: 400 })];
    state.days = spendDays(10);
    expect((await read('period=today')).campaigns[0].money.spend).toBeNull();
  });
});

describe('a typed campaign (D-28 «أ»)', () => {
  const typed = () => campaign({ id: 'T', spend: 300, startDate: new Date(NOW.getTime() - 29 * DAY) });

  it('«اليوم»: «—», and the difference, the return and the costs worked out from it are «—» too', async () => {
    state.campaigns = [typed()];
    state.performance = today(2, 25, 'T');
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

  it('a window holding its whole dated life: the total — and it adds to a linked JOD figure as the store’s currency', async () => {
    state.campaigns = [
      campaign({ id: 'T', spend: 300, startDate: utcDay(2026, 12, 1), endDate: utcDay(2026, 12, 5) }),
      linked({ id: 'L', spend: 55 }),
    ];
    state.days = spendDays(10);
    const body = await read('period=month');
    expect(body.campaigns[0].money.spend).toBe(300);
    expect(body.campaigns[1].money.spend).toBe(55);
    expect(body.totals).toMatchObject({ spend: 355, currencies: null, spendMissing: 0 });
    // A window that holds only part of its life is «—».
    expect((await read('startDate=2026-12-03&endDate=2026-12-10')).campaigns[0].money.spend).toBeNull();
  });

  it('a period its own dates say it was not running in is 0 — known, not «—»', async () => {
    state.campaigns = [campaign({ id: 'T', spend: 300, startDate: utcDay(2026, 10, 1), endDate: utcDay(2026, 10, 20) })];
    const body = await read('period=today');
    expect(body.campaigns[0].money.spend).toBe(0);
    expect(body.totals.spendMissing).toBe(0);
  });
});

describe('the spend’s days are the orders’ days', () => {
  const twoDays = () => [
    ...spendDays(1, { spend: 4, pulledAt: new Date('2026-12-11T01:00:00.000Z') }, 11),
    ...spendDays(1, { spend: 9, pulledAt: new Date('2026-12-11T01:00:00.000Z') }, 10),
  ];

  it('the store-day switch ON: cut at the store’s midnight', async () => {
    // 22:30 UTC on the 10th is 01:30 on the 11th in Amman: the store's «اليوم» is the 11th.
    vi.setSystemTime(new Date('2026-12-10T22:30:00.000Z'));
    state.settings = JSON.stringify({ storeDayReports: { enabled: true, enabledAt: '2026-12-01T00:00:00.000Z' } });
    state.campaigns = [linked({ id: 'L', spend: 100 })];
    state.days = twoDays();

    const body = await read('period=today');
    expect(state.window?.start?.toISOString()).toBe('2026-12-10T21:00:00.000Z');
    expect(state.window?.end?.toISOString()).toBe('2026-12-11T20:59:59.999Z');
    expect(state.spendDates.at(-1)).toEqual({ gte: utcDay(2026, 12, 11), lte: utcDay(2026, 12, 11) });
    expect(body.campaigns[0].money.spend).toBe(4);
  });

  it('the switch OFF: cut at the SERVER’s midnight, as the orders are — not the UTC date', async () => {
    // A server in New York at 21:00 on the 10th: UTC and Amman are already on the 11th; the orders' «اليوم» is the 10th.
    process.env.TZ = 'America/New_York';
    vi.setSystemTime(new Date('2026-12-11T02:00:00.000Z'));
    state.campaigns = [linked({ id: 'L', spend: 100 })];
    state.days = twoDays();

    const body = await read('period=today');
    expect(state.window?.start?.toISOString()).toBe('2026-12-10T05:00:00.000Z');
    expect(state.spendDates.at(-1)).toEqual({ gte: utcDay(2026, 12, 10), lte: utcDay(2026, 12, 10) });
    expect(body.campaigns[0].money.spend).toBe(9);
  });
});
