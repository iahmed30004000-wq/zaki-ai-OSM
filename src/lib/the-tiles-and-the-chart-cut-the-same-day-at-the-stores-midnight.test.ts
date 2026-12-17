import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * admin-07 (A-114) — «اليوم» AND A PICKED DAY BEGIN AT THE STORE'S MIDNIGHT, NOT THE SERVER'S. The audit's proof, copied into src/
 * with F-33; the first `describe` is its text unchanged.
 *
 * The dashboard draws two things from one range: the tiles (`/api/analytics` → `getDateRange`) and the chart under them
 * (`/api/analytics/daily` → `profitWindow(from, to, country.timezone)`). The chart cuts a day by the STORE's clock; the tiles cut it
 * with `new Date(y, m, d)` — the SERVER's clock, UTC in the image. A store in Amman or Damascus is three hours ahead.
 *
 * With F-33 the zone is handed over only when «يوم التقارير بتوقيت المتجر» is ON (`store-day-switch.ts › reportDayZone`; D-27 is
 * unanswered). The audit's proof hands it directly — which is exactly what an ON switch hands. The second `describe` gets it from the
 * switch itself (a fake company row: the only mock added), and the third pins that OFF hands nothing and the windows are main's.
 */

vi.mock('./db', () => ({ db: {} }));

const STORE_TZ = 'Asia/Amman'; // UTC+3 all year since 2022
let tzBefore: string | undefined;

beforeAll(() => {
  tzBefore = process.env.TZ;
  process.env.TZ = 'UTC'; // the server's clock in the image
});
afterAll(() => {
  if (tzBefore === undefined) delete process.env.TZ;
  else process.env.TZ = tzBefore;
});
afterEach(() => vi.useRealTimers());

async function tilesWindow(filter: Record<string, unknown>) {
  const { getDateRange } = await import('@/lib/analytics');
  const ask = getDateRange as unknown as (f: unknown, tz?: string) => { start?: Date; end?: Date };
  return ask({ ...filter, timeZone: STORE_TZ }, STORE_TZ);
}

describe('one dashboard, one day (the audit’s proof, unchanged)', () => {
  it('a picked day: the tiles’ window is the chart’s window for the same day of the store', async () => {
    const { profitWindow } = await import('@/lib/profit-to-date');
    const day = '2026-12-11';
    const chart = profitWindow(day, day, STORE_TZ)!;
    const tiles = await tilesWindow({ startDate: day, endDate: day });

    // 00:30 on 11/12 in Amman.
    const order = new Date('2026-12-10T21:30:00.000Z');
    expect(order.getTime() >= chart.start.getTime() && order.getTime() < chart.end.getTime(), 'the chart counts it on 11/12').toBe(true);
    expect(
      order.getTime() >= tiles.start!.getTime() && order.getTime() <= tiles.end!.getTime(),
      `طلب الساعة 00:30 بتوقيت المتجر يوم 11/12 خارج نافذة البطاقات (${tiles.start!.toISOString()} → ${tiles.end!.toISOString()}) وداخل نافذة الرسم (${chart.start.toISOString()})`
    ).toBe(true);
    expect(tiles.start!.toISOString()).toBe(chart.start.toISOString());
  });

  it('«اليوم» at 00:30 store time starts at the store’s midnight — it is not the whole of the store’s yesterday', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-10T21:30:00.000Z')); // 00:30 on 11/12 in Amman
    const tiles = await tilesWindow({ period: 'today' });
    // The store's 11/12 began at 21:00Z on the 10th.
    expect(tiles.start!.toISOString(), '«اليوم» يبدأ من منتصف ليل الخادم (UTC) لا منتصف ليل المتجر').toBe('2026-12-10T21:00:00.000Z');
  });
});

const company = { settings: '{}' };
const fakeDb = { company: { findUnique: async () => company } } as never;
const ON = JSON.stringify({ storeDayReports: { enabled: true, enabledAt: '2026-12-01T00:00:00.000Z' } });

describe('«يوم التقارير بتوقيت المتجر» ON — the zone comes from the switch, every door cuts the store’s day', () => {
  beforeEach(async () => {
    (await import('./store-day-switch')).forgetStoreDayReports();
    company.settings = ON;
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-10T21:30:00.000Z')); // 00:30 on 11/12 in Amman
  });

  it('the tiles: «اليوم», «أمس», 7 and 30 days, the month and last month at 00:30 store time', async () => {
    const { reportDayZone } = await import('./store-day-switch');
    const { getDateRange } = await import('./analytics');
    const zone = await reportDayZone(fakeDb, 'c1', STORE_TZ);
    expect(zone).toBe(STORE_TZ);
    const w = (period: string) => {
      const r = getDateRange({ period: period as never }, zone);
      return [r.start!.toISOString(), r.end!.toISOString()];
    };
    expect(w('today')).toEqual(['2026-12-10T21:00:00.000Z', '2026-12-11T20:59:59.999Z']);
    expect(w('yesterday')).toEqual(['2026-12-09T21:00:00.000Z', '2026-12-10T20:59:59.999Z']);
    // the same number of days back as the server's cut (8 and 31 calendar days — D-27 lists it, not changed here)
    expect(w('7d')[0]).toBe('2026-12-03T21:00:00.000Z');
    expect(w('30d')[0]).toBe('2026-11-10T21:00:00.000Z');
    expect(w('month')[0]).toBe('2026-11-30T21:00:00.000Z');
    expect(w('last_month')).toEqual(['2026-10-31T21:00:00.000Z', '2026-11-30T20:59:59.999Z']);
    expect(w('all')[0]).toBe('2026-09-11T21:00:00.000Z');
  });

  it('the month edge: at 00:30 on the 1st the store’s month has turned, and «أمس» before it is November’s last day', async () => {
    vi.setSystemTime(new Date('2026-11-30T21:30:00.000Z')); // 00:30 on 1/12 in Amman
    const { getDateRange, previousRange } = await import('./analytics');
    const month = getDateRange({ period: 'month' }, STORE_TZ);
    expect(month.start!.toISOString()).toBe('2026-11-30T21:00:00.000Z');
    const before = previousRange({ period: 'today' }, STORE_TZ)!;
    expect(before.end.toISOString()).toBe('2026-11-30T20:59:59.999Z');
  });

  it('the campaigns’ window: a picked day and «اليوم»', async () => {
    const { campaignWindow } = await import('./campaign-window');
    const picked = campaignWindow(new URLSearchParams('startDate=2026-12-11&endDate=2026-12-11'), STORE_TZ);
    expect(picked.start!.toISOString()).toBe('2026-12-10T21:00:00.000Z');
    expect(picked.end!.toISOString()).toBe('2026-12-11T20:59:59.999Z');
    expect(campaignWindow(new URLSearchParams('period=today'), STORE_TZ).start!.toISOString()).toBe('2026-12-10T21:00:00.000Z');
  });

  it('the orders list’s «تاريخ الطلب», the summary and the arrows: an order at 00:30 is listed under its own day', async () => {
    const { createdBetween } = await import('./store-day');
    const b = createdBetween('2026-12-11', '2026-12-11', STORE_TZ);
    const order = new Date('2026-12-10T21:30:00.000Z');
    expect(order >= b.gte! && order <= b.lte!).toBe(true);
    // the last day of a month
    const last = createdBetween('2026-11-30', '2026-11-30', STORE_TZ);
    expect([last.gte!.toISOString(), last.lte!.toISOString()]).toEqual(['2026-11-29T21:00:00.000Z', '2026-11-30T20:59:59.999Z']);
  });

  it('the year edge: at 00:30 on 1/1 the store’s month and «الشهر الماضي» have turned with the year', async () => {
    vi.setSystemTime(new Date('2026-12-31T21:30:00.000Z')); // 00:30 on 1/1/2027 in Amman — the server still says 31/12/2026
    const { getDateRange } = await import('./analytics');
    const month = getDateRange({ period: 'month' }, STORE_TZ);
    expect([month.start!.toISOString(), month.end!.toISOString()]).toEqual(['2026-12-31T21:00:00.000Z', '2027-01-01T20:59:59.999Z']);
    const last = getDateRange({ period: 'last_month' }, STORE_TZ);
    expect([last.start!.toISOString(), last.end!.toISOString()]).toEqual(['2026-11-30T21:00:00.000Z', '2026-12-31T20:59:59.999Z']);
  });

  it('a zone with a clock change: Berlin’s 23-hour and 25-hour days are whole days of the store', async () => {
    const { getDateRange } = await import('./analytics');
    const { createdBetween } = await import('./store-day');
    const spring = getDateRange({ startDate: '2026-03-29', endDate: '2026-03-29' }, 'Europe/Berlin');
    expect([spring.start!.toISOString(), spring.end!.toISOString()]).toEqual(['2026-03-28T23:00:00.000Z', '2026-03-29T21:59:59.999Z']);
    const autumn = createdBetween('2026-10-25', '2026-10-25', 'Europe/Berlin');
    expect([autumn.gte!.toISOString(), autumn.lte!.toISOString()]).toEqual(['2026-10-24T22:00:00.000Z', '2026-10-25T22:59:59.999Z']);
    vi.setSystemTime(new Date('2026-03-29T10:00:00.000Z'));
    const today = getDateRange({ period: 'today' }, 'Europe/Berlin');
    expect(today.end!.getTime() - today.start!.getTime() + 1).toBe(23 * 3_600_000);
  });

  it('a well-shaped day that is not a real one gives no bound with the zone — never a server-clock day beside the store’s', async () => {
    const { getDateRange } = await import('./analytics');
    const { campaignWindow } = await import('./campaign-window');
    const { createdBetween } = await import('./store-day');
    expect(createdBetween('2026-02-30', '2026-02-30', STORE_TZ)).toEqual({});
    expect(createdBetween('2026-02-30', '2026-12-11', STORE_TZ)).toEqual({ lte: new Date('2026-12-11T20:59:59.999Z') });
    // the picked days are dropped and the period answers, in the store's day
    expect(getDateRange({ period: 'today', startDate: '2026-02-30', endDate: '2026-02-30' }, STORE_TZ).start!.toISOString()).toBe('2026-12-10T21:00:00.000Z');
    expect(campaignWindow(new URLSearchParams('startDate=2026-02-30&endDate=2026-02-30&period=today'), STORE_TZ).start!.toISOString()).toBe('2026-12-10T21:00:00.000Z');
  });

  it('the scorecard’s and the no-answer report’s default window: the last seven days of the store', async () => {
    const { lastStoreDays } = await import('./store-day');
    const w = lastStoreDays(new Date(), 7, STORE_TZ)!;
    expect([w.start.toISOString(), w.end.toISOString()]).toEqual(['2026-12-04T21:00:00.000Z', '2026-12-11T20:59:59.999Z']);
  });
});

describe('«يوم التقارير بتوقيت المتجر» OFF — no zone is handed, and every window is main’s', () => {
  beforeEach(async () => {
    (await import('./store-day-switch')).forgetStoreDayReports();
    company.settings = '{}';
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-10T21:30:00.000Z'));
  });

  it('the switch hands null, and the tiles keep the server’s midnight', async () => {
    const { reportDayZone } = await import('./store-day-switch');
    const { getDateRange } = await import('./analytics');
    const zone = await reportDayZone(fakeDb, 'c1', STORE_TZ);
    expect(zone).toBeNull();
    const today = getDateRange({ period: 'today' }, zone);
    expect([today.start!.toISOString(), today.end!.toISOString()]).toEqual(['2026-12-10T00:00:00.000Z', '2026-12-10T23:59:59.999Z']);
    const day = getDateRange({ startDate: '2026-12-11', endDate: '2026-12-11' }, zone);
    expect(day.start!.toISOString()).toBe('2026-12-11T00:00:00.000Z');
    expect(getDateRange({ period: 'month' }, zone).start!.toISOString()).toBe('2026-12-01T00:00:00.000Z');
  });

  it('the campaigns’ window and the orders list’s bounds are main’s expressions', async () => {
    const { campaignWindow } = await import('./campaign-window');
    const { createdBetween } = await import('./store-day');
    const picked = campaignWindow(new URLSearchParams('startDate=2026-12-11&endDate=2026-12-11'), null);
    expect(picked.start!.getTime()).toBe(new Date('2026-12-11T00:00:00').getTime());
    expect(picked.end!.getTime()).toBe(new Date('2026-12-11T23:59:59.999').getTime());
    expect(createdBetween('2026-12-11', '2026-12-12', null)).toEqual({
      gte: new Date('2026-12-11T00:00:00.000Z'),
      lte: new Date('2026-12-12T23:59:59.999Z'),
    });
    expect(createdBetween(undefined, undefined, null)).toEqual({});
    // an impossible day off the switch is main's expression, whatever it parses to
    const odd = createdBetween('2026-02-30', '2026-02-30', null);
    expect(String(odd.gte)).toBe(String(new Date('2026-02-30T00:00:00.000Z')));
    expect(String(odd.lte)).toBe(String(new Date('2026-02-30T23:59:59.999Z')));
  });
});
