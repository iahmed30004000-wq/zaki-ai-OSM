import { beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { stripComments } from '../guard-source';

/**
 * F-45 (A-117, D-38 «أ») — A CLOCK JOB THAT FAILED IS TRIED AGAIN THE SAME DAY, AND PARKS AFTER TWELVE.
 *
 * The audit's proof (`a-nightly-job-that-failed-is-tried-again-the-same-night.test.ts`) drives `tick` with a backoff of its own. This
 * file drives the REAL pieces end to end: `tick`, the runner (`runJob` · `lastRun` · `lastSuccess` · `isParked` ·
 * `consecutiveFailures`) over an in-memory `job_runs` table that keeps the database's own claim (one RUNNING row per job), and the
 * worker's `attempt` as `scripts/worker.ts` writes it (the backoff from `retryBaseSeconds`, the alert from `shouldAlertOnFailure`).
 *
 * Before F-45: a FAILED run at the hour counted as «already ran today» — one attempt a day, the alert of «three failures» on the third
 * DAY, parking on the twelfth day, and a run a deploy cut off waited for tomorrow. A clock job's backoff was computed from its nominal
 * day (86 400 s), so it hit the one-hour ceiling at once.
 */

type RunRow = { id: string; jobName: string; status: string; startedAt: Date; finishedAt?: Date | null; error?: string | null };

const { db, runs, alerts } = vi.hoisted(() => {
  const runs: RunRow[] = [];
  const alerts: { jobName: string; kind: string; failures?: number }[] = [];
  let seq = 0;
  const statusOk = (row: RunRow, s: unknown) =>
    s === undefined ? true : typeof s === 'string' ? row.status === s : ((s as { in: string[] }).in ?? []).includes(row.status);
  const newestFirst = (where: { jobName?: string; status?: unknown }) =>
    runs
      .filter((r) => (where.jobName === undefined || r.jobName === where.jobName) && statusOk(r, where.status))
      .sort((a, b) => +b.startedAt - +a.startedAt);
  const db = {
    jobRun: {
      findFirst: vi.fn(async ({ where }: { where: { jobName?: string; status?: unknown } }) => newestFirst(where)[0] ?? null),
      findMany: vi.fn(async ({ where, take }: { where: { jobName?: string; status?: unknown }; take?: number }) =>
        newestFirst(where).slice(0, take ?? Infinity)
      ),
      create: vi.fn(async ({ data }: { data: Omit<RunRow, 'id'> }) => {
        // The database's claim: UNIQUE (jobName) WHERE status = 'RUNNING'.
        if (data.status === 'RUNNING' && runs.some((r) => r.jobName === data.jobName && r.status === 'RUNNING')) {
          throw Object.assign(new Error('Unique constraint failed'), { code: 'P2002' });
        }
        const row = { id: `run-${++seq}`, ...data };
        runs.push(row);
        return row;
      }),
      update: vi.fn(async ({ where, data }: { where: { id: string }; data: Partial<RunRow> }) => {
        const row = runs.find((r) => r.id === where.id)!;
        Object.assign(row, data);
        return row;
      }),
    },
  };
  return { db, runs, alerts };
});
vi.mock('@/lib/db', () => ({ db, default: db }));
vi.mock('@/lib/jobs/alerts', async (orig) => ({
  ...(await orig<typeof import('@/lib/jobs/alerts')>()),
  alertAboutJob: vi.fn(async (subject: { jobName: string; kind: string; failures?: number }) => {
    alerts.push(subject);
    return { sent: true };
  }),
}));

import {
  ALERT_AFTER_FAILURES,
  JobSkipped,
  PARK_AFTER_FAILURES,
  STALE_RUN_MINUTES,
  backoffSeconds,
  consecutiveFailures,
  isParked,
  lastRun,
  lastSuccess,
  retryBaseSeconds,
  runJob,
  type JobDefinition,
} from '@/lib/jobs/runner';
import { alertAboutJob, shouldAlertOnFailure } from '@/lib/jobs/alerts';
import { newTickState, tick } from '@/lib/jobs/tick';
import { dailyBackup } from '@/lib/jobs/definitions/daily-backup';
import { JOBS, watchdog } from '@/lib/jobs/definitions';

// 03:00 in Damascus (UTC+3) on 10/12 — the backup's hour.
const T0 = new Date('2026-12-10T00:00:00.000Z').getTime();
let clock = T0;
const attempts: number[] = [];

/** `attempt` as scripts/worker.ts writes it, on the simulated clock. */
async function attempt(job: JobDefinition): Promise<number> {
  attempts.push((clock - T0) / 1000);
  try {
    await runJob(job, { now: new Date(clock) });
    return 0;
  } catch (error) {
    if (error instanceof JobSkipped) return 0;
    const failures = await consecutiveFailures(job.name);
    const wait = backoffSeconds(failures, retryBaseSeconds(job));
    if (failures >= ALERT_AFTER_FAILURES && shouldAlertOnFailure(failures)) {
      await alertAboutJob({ jobName: job.name, kind: 'failing', failures, error: String(error) });
    }
    return wait;
  }
}

const deps = { isParked, lastRun, lastSuccess, attempt, now: () => clock };

/** The real loop: a pass, then a second of rest. */
async function live(seconds: number, jobs: JobDefinition[], state = newTickState()) {
  for (let s = 0; s < seconds; s++) {
    await tick(jobs, state, deps);
    clock += 1000;
  }
  return state;
}

let failing = 0;
const backup: JobDefinition = {
  ...dailyBackup,
  timezone: 'Asia/Damascus',
  run: async () => {
    if (failing > 0) {
      failing--;
      throw new Error('pg_dump فشل: لا اتصال');
    }
    return { processed: 1, detail: 'نسخة' };
  },
};

beforeEach(() => {
  runs.length = 0;
  alerts.length = 0;
  attempts.length = 0;
  clock = T0;
  failing = 0;
});

describe('a clock job that failed at its hour', () => {
  it('is due again the same day, once its backoff has passed — and not before', async () => {
    failing = 1;
    const firstWait = backoffSeconds(1, retryBaseSeconds(backup));
    expect(firstWait, 'مهلة المهمة اليومية صارت ساعة من أول فشلة').toBe(60);

    const state = await live(firstWait - 1, [backup]);
    expect(attempts, 'أُعيدت قبل مهلتها').toEqual([0]);

    await live(10 * 60, [backup], state);
    expect(attempts.length, 'المهمة اليومية فشلت ولم تُعَد في اليوم نفسه').toBe(2);
    expect(attempts[1]).toBeGreaterThanOrEqual(firstWait);
    expect(attempts[1]).toBeLessThanOrEqual(firstWait + 30);
    expect(runs.map((r) => r.status)).toEqual(['FAILED', 'SUCCEEDED']);
  });

  it('fails all day: twelve attempts the same day, the alert at the third, then it parks and the watchdog says so', async () => {
    failing = 1_000;
    await live(5 * 3600, [backup]);

    expect(attempts.length, 'لم تُجرَّب اثنتي عشرة مرة').toBe(PARK_AFTER_FAILURES);
    // All twelve on the same local day as the hour (03:00 → before 07:00 in Damascus).
    expect(Math.max(...attempts)).toBeLessThan(4 * 3600);
    expect(runs.at(-1)!.status).toBe('GAVE_UP');
    expect(await isParked(backup.name)).toBe(true);
    // The worker's alert at the third failure — the same morning, not the third day.
    expect(alerts.filter((a) => a.kind === 'failing').map((a) => a.failures)).toEqual([ALERT_AFTER_FAILURES]);

    // And the watchdog's «parked» alert, as for any parked job.
    alerts.length = 0;
    await watchdog.run({ now: new Date(clock), db } as never);
    expect(alerts.find((a) => a.jobName === backup.name)?.kind).toBe('parked');
  });

  it('NEGATIVE: one that succeeded at its hour is not run again that day — not even after a later failed «run now»', async () => {
    const state = await live(60, [backup]);
    expect(attempts).toEqual([0]);
    // 10:00: a person presses «run now» and it fails.
    clock = T0 + 7 * 3600;
    failing = 1;
    await runJob(backup, { now: new Date(clock) }).catch(() => undefined);
    await live(30 * 60, [backup], state);
    expect(attempts, 'اشتغلت مرتين باليوم بعد ما نجحت').toEqual([0]);
    // …and a restarted worker (a fresh loop) reads the same log and runs nothing either.
    await live(60, [backup]);
    expect(attempts).toEqual([0]);
  });
});

describe('a clock job a deploy cut off mid-run', () => {
  it('is held while its RUNNING row is young, then taken over and run the same day', async () => {
    // 03:00: the old container started it and was killed — its row stays RUNNING.
    runs.push({ id: 'cut', jobName: backup.name, status: 'RUNNING', startedAt: new Date(T0) });
    clock = T0 + 5 * 60_000; // the new worker comes up at 03:05

    const state = await live((STALE_RUN_MINUTES - 5) * 60 - 1, [backup]);
    expect(attempts, 'دخلت على تشغيلة ما زالت قيد العمل').toEqual([]);

    await live(5 * 60, [backup], state);
    expect(attempts.length, 'التشغيلة المقطوعة لم تُعَد في اليوم نفسه').toBe(1);
    expect(runs.find((r) => r.id === 'cut')!.status).toBe('FAILED');
    expect(runs.at(-1)!.status).toBe('SUCCEEDED');
  });

  it('NEGATIVE: a run another worker is holding right now is left alone — no knock every second', async () => {
    runs.push({ id: 'held', jobName: backup.name, status: 'RUNNING', startedAt: new Date(T0) });
    clock = T0 + 60_000;
    await live(10 * 60, [backup]);
    expect(attempts).toEqual([]);
  });
});

describe('a clock job that is not safe to run twice in a day', () => {
  it('names its reason and keeps the old rule: a failed run waits for tomorrow', async () => {
    const proposer: JobDefinition = { ...backup, name: 'propose-like', noSameDayRetry: 'reason' };
    failing = 1;
    await live(30 * 60, [proposer]);
    expect(attempts).toEqual([0]);
  });
});

describe('which clock jobs are tried again the same day', () => {
  it('all of them but propose-penalties, which says why (a waived deduction would be proposed again)', () => {
    const clock = JOBS.filter((j) => j.at);
    expect(clock.filter((j) => !j.noSameDayRetry).map((j) => j.name).sort()).toEqual([
      'accrue-commission', 'closing-reminder', 'daily-backup', 'prune-abandoned-carts',
      'pull-ad-spend', 'pull-ad-spend-night', 'stale-returns', 'surface-postponed',
    ]);
    expect(clock.filter((j) => j.noSameDayRetry).map((j) => j.name)).toEqual(['propose-penalties']);
    expect(JOBS.find((j) => j.name === 'propose-penalties')!.noSameDayRetry).toMatch(/WAIVED/);
  });
});

describe('the real worker', () => {
  const worker = stripComments(readFileSync(join(process.cwd(), 'scripts', 'worker.ts'), 'utf8'));
  it('hands the loop the last SUCCESS, and backs a clock job off from the beat, not from its day', () => {
    expect(worker, 'العامل لا يمرّر آخر نجاح للمهام اليومية').toMatch(/tick\([^)]*\blastSuccess\b/);
    expect(worker, 'مهلة المهمة اليومية ما زالت من فاصلها (يوم)').toMatch(/backoffSeconds\(failures, retryBaseSeconds\(job\)\)/);
  });
});
