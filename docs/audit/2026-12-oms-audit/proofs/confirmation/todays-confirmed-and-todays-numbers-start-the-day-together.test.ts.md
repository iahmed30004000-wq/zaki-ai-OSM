# todays-confirmed-and-todays-numbers-start-the-day-together.test.ts

A failing vitest test: it fails on `7af334d` and must pass after the fix. Kept here as text; to run it see [../README.md](../README.md).

Proves:

- **A-114** — «اليوم», «أمس» and every picked day are cut at the server's midnight (UTC), three hours after the store's: the dashboard, the «تاريخ الطلب» filter with its counters and arrows, and «أكّدتها اليوم» on «شغلي»

```ts
import { describe, expect, it } from 'vitest';
import { endOfLocalDay, localDayKey, startOfLocalDay } from '@/lib/local-day';
import { storeDayOf } from '@/lib/shughli/my-day';

/**
 * AUDIT PROOF (area: confirmation) — two clocks for «اليوم» on the same screen («شغلي»).
 *
 *   · «أكّدتها اليوم» and «أُغلقت اليوم» — `GET /api/confirmation/mine` (`src/app/api/confirmation/mine/route.ts:293-297, 341`):
 *     `startOfLocalDay(localDayKey(now))`, i.e. the day of the SERVER PROCESS (`src/lib/local-day.ts`: `new Date(y, m - 1, d)`).
 *   · «أرقامي اليوم» — `GET /api/confirmation/shughli` (`src/lib/shughli/my-day.ts › storeDayOf`): the day of the STORE's country.
 *
 * The container sets no TZ (the process runs in UTC — this test asserts that precondition), the stores are in Asia/Amman / Asia/Damascus
 * (UTC+3). The rule: one screen, one «اليوم» — the store's. FAILS today.
 */

describe('«أكّدتها اليوم» and «أرقامي اليوم» are the same day', () => {
  it('precondition: the server process is not in the store’s timezone', () => {
    expect(Intl.DateTimeFormat().resolvedOptions().timeZone).not.toBe('Asia/Amman');
  });

  it('at 01:30 in Amman (a late shift after midnight) both read the same calendar day', () => {
    const now = new Date('2026-12-10T22:30:00.000Z'); // 2026-12-11 01:30 in Amman
    const store = storeDayOf(now, 'Asia/Amman');
    const desk = { from: startOfLocalDay(localDayKey(now))!, to: endOfLocalDay(localDayKey(now))! };
    // TODAY: the desk's day is 2026-12-10 (00:00Z → 23:59Z = 03:00 → 02:59 in Amman); the numbers' day is 2026-12-11 (from 21:00Z).
    expect(desk.from.toISOString()).toBe(store.from.toISOString());
  });

  it('an order confirmed at 02:00 in Amman belongs to the day it was confirmed on, on both', () => {
    const confirmedAt = new Date('2026-12-10T23:00:00.000Z'); // 2026-12-11 02:00 in Amman
    const store = storeDayOf(confirmedAt, 'Asia/Amman');
    // The desk asked for the store's day «2026-12-11» (`?day=`) reads [2026-12-11T00:00Z, 2026-12-11T23:59Z]:
    const from = startOfLocalDay('2026-12-11')!;
    const inDeskDay = confirmedAt.getTime() >= from.getTime();
    const inStoreDay = confirmedAt.getTime() >= store.from.getTime() && confirmedAt.getTime() < store.to.getTime();
    expect(inStoreDay).toBe(true);
    // TODAY: false — the desk files it under 2026-12-10.
    expect(inDeskDay).toBe(true);
  });
});
```
