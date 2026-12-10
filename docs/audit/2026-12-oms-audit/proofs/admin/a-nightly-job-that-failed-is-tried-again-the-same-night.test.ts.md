# a-nightly-job-that-failed-is-tried-again-the-same-night.test.ts

A failing vitest test: it fails on `7af334d` and must pass after the fix. Kept here as text; to run it see [../README.md](../README.md).

Proves:

- **A-117** — A job with a clock time that fails, or is killed mid-run by a deploy, is not tried again until the same hour tomorrow

```ts
import { describe, expect, it, vi } from 'vitest';

/**
 * admin-09 — A CLOCK-TIME JOB THAT FAILED IS TRIED AGAIN AFTER ITS BACKOFF, THE SAME DAY.
 *
 * `tick` (src/lib/jobs/tick.ts:104-106) asks `lastRun` — the newest run of ANY
 * status (src/lib/jobs/runner.ts:59-61) — and hands its start to `isDue`. For a
 * job with a clock time, `isDue` (src/lib/jobs/schedule.ts) says «already run
 * today» for any start at or after the target hour, FAILED or killed mid-run
 * included. So the runner's backoff ends and nothing happens until tomorrow's
 * hour: one bad minute at 03:00 is a day with no backup, one at 23:00 a day
 * with no commission, one at 07:00 a day whose penalties are never proposed
 * (that job reads exactly «yesterday»).
 *
 * An interval job is already tried again («a failing job waits out its backoff
 * and then tries again», tick.test.ts:181). This is the same sentence for a job
 * with a clock time, on the same harness.
 */

const { db } = vi.hoisted(() => ({ db: { jobRun: { findFirst: vi.fn(), findMany: vi.fn() } } }));
vi.mock('@/lib/db', () => ({ db, default: db }));

import { newTickState, tick, type JobLike } from '@/lib/jobs/tick';

// 23:00 in Damascus (UTC+3) on 10/12.
const T0 = new Date('2026-12-10T20:00:00.000Z').getTime();

function world() {
  const log = new Map<string, { startedAt: Date; status: string }[]>();
  const ran: number[] = [];
  let clock = T0;
  let failuresLeft = 0;
  const deps = {
    now: () => clock,
    isParked: async () => false,
    // What runner.lastRun returns: the newest run, whatever its status.
    lastRun: async (name: string) => (log.get(name) ?? []).at(-1) ?? null,
    attempt: async (job: JobLike) => {
      ran.push((clock - T0) / 1000);
      const failed = failuresLeft > 0;
      if (failed) failuresLeft--;
      log.set(job.name, [...(log.get(job.name) ?? []), { startedAt: new Date(clock), status: failed ? 'FAILED' : 'SUCCEEDED' }]);
      return failed ? 30 : 0; // runner.backoffSeconds(1) is 30 s
    },
  };
  return { deps, ran, log, failNext: (n: number) => (failuresLeft = n), advance: (ms: number) => (clock += ms) };
}

describe('a job with a clock time', () => {
  it('fails once at its hour, waits its backoff, and runs again the same night', async () => {
    const w = world();
    const job: JobLike = { name: 'nightly', everySeconds: 86_400, at: '23:00', timezone: 'Asia/Damascus' };
    w.failNext(1);
    const state = newTickState();

    // Fifty minutes of the real loop: a pass, then a second of rest. Still 10/12 in Damascus.
    for (let s = 0; s < 50 * 60; s++) {
      await tick([job], state, w.deps);
      w.advance(1000);
    }

    expect(w.ran[0]).toBe(0);
    expect(
      w.ran.length,
      'المهمة فشلت عند ساعتها ولم تُجرَّب ثانيةً في اليوم نفسه — المحاولة التالية غداً'
    ).toBeGreaterThanOrEqual(2);
    expect(w.log.get('nightly')!.at(-1)!.status).toBe('SUCCEEDED');
  });

  it('NEGATIVE: one that SUCCEEDED at its hour is not run again that day (today’s behaviour, kept)', async () => {
    const w = world();
    const job: JobLike = { name: 'nightly', everySeconds: 86_400, at: '23:00', timezone: 'Asia/Damascus' };
    const state = newTickState();
    for (let s = 0; s < 50 * 60; s++) {
      await tick([job], state, w.deps);
      w.advance(1000);
    }
    expect(w.ran).toEqual([0]);
  });
});
```
