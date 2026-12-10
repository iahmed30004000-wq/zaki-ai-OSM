# the-tiles-and-the-chart-cut-the-same-day-at-the-stores-midnight.test.ts

A failing vitest test: it fails on `7af334d` and must pass after the fix. Kept here as text; to run it see [../README.md](../README.md).

Proves:

- **A-114** — «اليوم», «أمس» and every picked day are cut at the server's midnight (UTC), three hours after the store's: the dashboard, the «تاريخ الطلب» filter with its counters and arrows, and «أكّدتها اليوم» on «شغلي»

```ts
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

/**
 * admin-07 — «اليوم» AND A PICKED DAY BEGIN AT THE STORE'S MIDNIGHT, NOT THE SERVER'S.
 *
 * The dashboard draws two things from one range: the tiles (`/api/analytics` →
 * `getDateRange`, src/lib/analytics.ts:113) and the chart under them
 * (`/api/analytics/daily` → `profitWindow(from, to, country.timezone)`,
 * src/lib/daily-series.ts:65). The chart cuts a day by the STORE's clock. The
 * tiles cut it with `new Date(y, m, d)` (src/lib/local-day.ts:17) — the
 * SERVER's clock, which is UTC in the image (no TZ in Dockerfile, compose or
 * entrypoint). A store in Amman or Damascus is three hours ahead, so an order
 * taken at 00:30 store time is in «أمس» on the tiles and in «اليوم» on the
 * chart beneath them.
 *
 * `getDateRange` has no way to be told the store's clock today. A fix has to
 * hand it over; these tests hand it over in the two shapes that can take (a
 * field of the filter and a second argument), so either one passes.
 */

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

describe('one dashboard, one day', () => {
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
```
