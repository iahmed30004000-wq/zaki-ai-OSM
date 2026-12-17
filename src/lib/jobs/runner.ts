import type { Prisma } from '@prisma/client';
import { db } from '../db';
import { STALE_RUN_MINUTES, UNPARK_DETAIL_PREFIX, hasClockTime, isUnparkRow, overdueBy, staleMinutesOf, type Schedule } from './schedule';

/**
 * Running a scheduled job, once.
 *
 * Three things this has to get right, because a scheduler that gets them
 * wrong is worse than none at all:
 *
 *  - It must not run twice at once. Two workers, or a worker and a manual
 *    trigger, would double-process. A job already RUNNING is skipped, unless
 *    its row is old enough that the process holding it is plainly gone.
 *
 *  - Every attempt is recorded, successful or not. A job that silently stops
 *    firing looks exactly like a job with nothing to do; only the run log
 *    tells them apart.
 *
 *  - A failure is a failure. It is written down and re-thrown to the caller
 *    so the worker can back off, rather than being swallowed into a green
 *    dashboard.
 */

export type JobStatus = 'RUNNING' | 'SUCCEEDED' | 'FAILED' | 'GAVE_UP';

export interface JobResult {
  /** How many things were acted on. Zero is a perfectly good run. */
  processed: number;
  /** One line a human can read on the jobs screen. */
  detail?: string;
}

export interface JobContext {
  now: Date;
  db: typeof db;
}

export interface JobDefinition extends Schedule {
  name: string;
  /** What it does, in Arabic, for the jobs screen. */
  description: string;
  run: (ctx: JobContext) => Promise<JobResult>;
}

/** A RUNNING row older than this is abandoned — defined in `schedule.ts`, read here and by the loop's pass. */
export { STALE_RUN_MINUTES };

export class JobSkipped extends Error {
  constructor(readonly jobName: string) {
    super(`${jobName} يعمل بالفعل`);
  }
}

/** The most recent run of a job, whatever its outcome. */
export async function lastRun(jobName: string) {
  return db.jobRun.findFirst({ where: { jobName }, orderBy: { startedAt: 'desc' } });
}

/**
 * The most recent SUCCESSFUL run of a job (F-45).
 *
 * What a clock job's «already ran today» is read from when its newest run
 * failed or was cut off: «ran today» means «succeeded today». One indexed
 * row, asked only when the newest run is not a success.
 */
export async function lastSuccess(jobName: string): Promise<{ startedAt: Date } | null> {
  // The row a person's «try again» writes is SUCCEEDED with nothing processed, but it is not a run: skipped by its exact words
  // (`isUnparkRow`), never by «processed: 0» alone — a real run that had nothing to do is a success. A few rows, so a press or
  // two on top of the last real run still find it.
  const rows = await db.jobRun.findMany({
    where: { jobName, status: 'SUCCEEDED' },
    orderBy: { startedAt: 'desc' },
    take: 5,
    select: { startedAt: true, status: true, processed: true, detail: true },
  });
  const real = rows.find((r) => !isUnparkRow(r));
  return real ? { startedAt: real.startedAt } : null;
}

/**
 * The newest FAILED runs of a job (F-45) — what a clock job with `sameDayRetries`
 * counts its tries of today from. Asked only for such a job, after a failure.
 */
export async function recentFailures(jobName: string, take: number): Promise<{ startedAt: Date }[]> {
  return db.jobRun.findMany({
    where: { jobName, status: 'FAILED' },
    orderBy: { startedAt: 'desc' },
    take,
    select: { startedAt: true },
  });
}

/** How many times in a row it has failed since its last success. */
export async function consecutiveFailures(jobName: string): Promise<number> {
  const recent = await db.jobRun.findMany({
    where: { jobName, status: { in: ['SUCCEEDED', 'FAILED'] } },
    orderBy: { startedAt: 'desc' },
    take: 20,
    select: { status: true },
  });

  let count = 0;
  for (const run of recent) {
    if (run.status !== 'FAILED') break;
    count++;
  }
  return count;
}

/**
 * True when the job has not succeeded within its own interval — allowing a
 * grace period, because a job firing every 2 minutes is not "late" the
 * second it passes 2 minutes.
 */
export function isOverdue(job: Schedule, lastSuccessAt: Date | null, now = new Date()): boolean {
  // Answered by the schedule, which knows the difference between "an
  // interval elapsed" and "its hour passed and it did not run". Judging a
  // daily job by its interval made it look red every morning before it was
  // due, and a screen that is red when nothing is wrong is a screen nobody
  // reads when something is.
  return overdueBy(job, lastSuccessAt, now) > 0;
}

/**
 * Claims the job, runs it, and records the outcome either way.
 *
 * Throws JobSkipped when another run holds it, and re-throws whatever the
 * job threw after writing the failure down.
 */
export async function runJob(
  job: JobDefinition,
  opts: { now?: Date; force?: boolean } = {}
): Promise<JobResult & { runId: string }> {
  const now = opts.now ?? new Date();

  // Claim it. A RUNNING row that is merely old is not a live run.
  const held = await db.jobRun.findFirst({
    where: { jobName: job.name, status: 'RUNNING' },
    orderBy: { startedAt: 'desc' },
  });
  if (held && !opts.force) {
    const ageMinutes = (now.getTime() - held.startedAt.getTime()) / 60_000;
    // This job's own «abandoned after» (a backup legitimately runs past the shared 30): the loop reads the same number.
    const staleAfter = staleMinutesOf(job);
    if (ageMinutes < staleAfter) throw new JobSkipped(job.name);

    await db.jobRun.update({
      where: { id: held.id },
      data: {
        status: 'FAILED',
        finishedAt: now,
        error: `تُرك دون إنهاء لأكثر من ${staleAfter} دقيقة — يُفترض أن العملية توقفت`,
      },
    });
  }

  /*
   * ═══════════════════════════════════════════════════════════════════
   * THE CLAIM IS THE DATABASE'S, NOT THIS FUNCTION'S.
   *
   * What stood here was read-then-create: the `findFirst` above looks for
   * a RUNNING row, and this creates one. Two workers running the check a
   * millisecond apart BOTH see no RUNNING row and BOTH create one — and
   * the job runs twice. `job_runs` had no unique index to stop the second
   * insert, only two plain ones.
   *
   * It never mattered while one container ran the worker. It starts
   * mattering the moment two do, which is exactly what the rolling
   * update introduced: `docker-entrypoint.sh` starts the worker unless
   * `RUN_WORKER=false`, so during the overlap — the new container is up
   * and the old one has not stopped — there are two schedulers on one
   * database.
   *
   * And the jobs where twice is not harmless are the ones that matter:
   * `accrue-commission` and `accrue-period-commission` write money,
   * `propose-penalties` writes money, `deliver-conversions` reports a
   * conversion to Meta and TikTok, `deliver-app-events` delivers a signed
   * webhook. Twice is a double accrual and a double-counted conversion.
   *
   * So the claim is a partial unique index — UNIQUE (jobName) WHERE
   * status = 'RUNNING' — and the loser of the race is told by the
   * database, in the same word it would have been told before.
   * ═══════════════════════════════════════════════════════════════════
   */
  let run: { id: string };
  try {
    run = await db.jobRun.create({
      data: { jobName: job.name, status: 'RUNNING', startedAt: now },
    });
  } catch (e) {
    // P2002: the unique index refused it, so somebody else holds the job.
    if (typeof e === 'object' && e !== null && (e as { code?: string }).code === 'P2002') {
      throw new JobSkipped(job.name);
    }
    throw e;
  }

  try {
    const result = await job.run({ now, db });
    await db.jobRun.update({
      where: { id: run.id },
      data: {
        status: 'SUCCEEDED',
        finishedAt: new Date(),
        processed: result.processed,
        detail: result.detail ?? null,
      },
    });
    return { ...result, runId: run.id };
  } catch (error) {
    // Counted BEFORE this run is written down, then compared inclusive of
    // it: the twelfth consecutive failure is the one that parks it.
    const before = await consecutiveFailures(job.name);
    const parking = before + 1 >= PARK_AFTER_FAILURES;

    await db.jobRun.update({
      where: { id: run.id },
      data: {
        status: parking ? 'GAVE_UP' : 'FAILED',
        finishedAt: new Date(),
        error: (error instanceof Error ? error.message : String(error)).slice(0, 1000),
      },
    });
    throw error;
  }
}

/** Exponential backoff for a worker that keeps hitting the same failure. */
export function backoffSeconds(failures: number, baseSeconds: number): number {
  if (failures <= 0) return baseSeconds;
  return Math.min(baseSeconds * 2 ** Math.min(failures, 6), 3600);
}

/**
 * THE BASE OF A CLOCK JOB'S BACKOFF (F-45, D-38 «أ»).
 *
 * An interval job backs off from its own interval. A clock job's interval is
 * a nominal day (86 400 s), so the same formula gave it the one-hour ceiling
 * from the first failure — and a job at 23:00 that failed was next tried at
 * 00:00, which is tomorrow, before its hour: no same-day retry at all.
 *
 * So a clock job backs off from the beat it is looked at on (30 s, the value
 * of `CLOCK_RECHECK_MS` in `tick.ts`): 1, 2, 4, 8, 16, then every 32 minutes,
 * and PARK_AFTER_FAILURES (12) parks it as it parks every other job — about
 * three and three-quarter hours of trying. A new named number, written here
 * beside the formula it feeds.
 */
export const CLOCK_RETRY_BASE_SECONDS = 30;

/** The base `backoffSeconds` is computed from: the interval, or for a clock job `CLOCK_RETRY_BASE_SECONDS`. */
export function retryBaseSeconds(job: Schedule): number {
  return hasClockTime(job) ? CLOCK_RETRY_BASE_SECONDS : job.everySeconds;
}

/** After this many consecutive failures the job is shouted about, not logged. */
export const ALERT_AFTER_FAILURES = 3;

/**
 * After this many, it stops trying.
 *
 * The dead letter, and the reason it exists: a job failing every minute for
 * three days writes four thousand identical failures, buries every other
 * job's history under them, and hammers a provider that is plainly not
 * coming back. Stopping is not giving up on the work — the record stays,
 * the screen says so in red, and a person presses "try again" when they
 * have fixed whatever it was.
 *
 * Deliberately well above ALERT_AFTER_FAILURES: the alert comes first and
 * has plenty of time to be acted on before anything is parked.
 */
export const PARK_AFTER_FAILURES = 12;

/**
 * Has this job been parked — and not been asked to try again since?
 *
 * Asked of the log rather than a flag, so it survives a restart the same
 * way the schedule does.
 */
export async function isParked(jobName: string): Promise<boolean> {
  const last = await db.jobRun.findFirst({
    where: { jobName, status: { in: ['SUCCEEDED', 'FAILED', 'GAVE_UP'] } },
    orderBy: { startedAt: 'desc' },
    select: { status: true },
  });
  return last?.status === 'GAVE_UP';
}

/**
 * Let a parked job run again.
 *
 * It writes a row rather than editing one: the parking happened, and a
 * record that can be erased is a record nobody can rely on. The new row is
 * SUCCEEDED with nothing processed — an honest "a person cleared this at
 * this time", and it is what `isParked` then reads.
 */
export async function unpark(jobName: string, byUserId: string): Promise<void> {
  await db.jobRun.create({
    data: {
      jobName,
      status: 'SUCCEEDED',
      startedAt: new Date(),
      finishedAt: new Date(),
      processed: 0,
      // `isUnparkRow` reads these exact words: «succeeded today» does not count a press as a run.
      detail: `${UNPARK_DETAIL_PREFIX}${byUserId})`,
    },
  });
}

export type Tx = Prisma.TransactionClient | typeof db;
