import { hasClockTime, isDue, isUnparkRow, staleMinutesOf, type Schedule } from './schedule';

/**
 * ONE PASS OF THE WORKER'S LOOP — AND WHEN IT NEXT HAS TO LOOK.
 *
 * What stood in `scripts/worker.ts` asked the database two questions about
 * EVERY job on EVERY second: «is it parked?» and «when did it last run?».
 * Fourteen jobs, two questions, once a second: about 28 queries a second,
 * two and a half million a day, on the same container as the website — to
 * learn, almost every time, that nothing was due yet.
 *
 * A job's next moment is not a surprise. The run log says when it last
 * started, the schedule says how long it waits, and between the two there
 * is nothing to find out. So a job that was found NOT due is not asked
 * about again until the moment it could become due.
 *
 * WHAT IS DELIBERATELY NOT CHANGED
 *   - when a job runs: an interval job still starts the second its
 *     interval has passed (`deliver-app-events` stays one run a minute);
 *   - how a job fails, backs off, alerts or is parked: that is `attempt`,
 *     passed in, untouched;
 *   - the run log stays the truth: after every run the job is asked about
 *     again from the log, never from this pass's memory of it.
 */

/**
 * A PARKED job waits for a person to press «try again», and that press is
 * a row in the log — so a parked job is looked at on a short beat, and the
 * press is seen within this long. Not at its interval: a parked daily job
 * would otherwise ignore the press for a day.
 */
export const PARKED_RECHECK_MS = 10_000;

/**
 * A job with a time of day («16:45») is looked at on a beat, not computed.
 * Working out the exact second a clock time arrives means time zones and
 * daylight saving, and a mistake there is a daily job that never runs.
 * The schedule itself has a minute's resolution, and half a minute late on a
 * job that runs once a day is not late.
 */
export const CLOCK_RECHECK_MS = 30_000;

/** What the loop remembers between passes. Both maps are about THIS process only. */
export interface TickState {
  /** A failing job's patience: not before this moment (ms). */
  retryAfter: Map<string, number>;
  /** A job that was found not due: not asked about before this moment (ms). */
  lookAt: Map<string, number>;
}

export function newTickState(): TickState {
  return { retryAfter: new Map(), lookAt: new Map() };
}

export interface TickDeps<J extends JobLike = JobLike> {
  isParked: (jobName: string) => Promise<boolean>;
  /**
   * The newest run, whatever its outcome — `status` as the run log writes it (RUNNING · SUCCEEDED · FAILED · GAVE_UP),
   * and `processed`/`detail` so a person's «try again» row (`isUnparkRow`) is not read as a run.
   */
  lastRun: (jobName: string) => Promise<LastRunRow | null>;
  /**
   * The newest SUCCEEDED run (`runner.lastSuccess`). Asked only for a clock job
   * whose newest run failed or was cut off. Absent = no success is known, so
   * such a job is due again; the real worker always passes it.
   */
  lastSuccess?: (jobName: string) => Promise<{ startedAt: Date } | null>;
  /**
   * The newest FAILED runs (`runner.recentFailures`). Asked only for a clock
   * job with `sameDayRetries`, after a failure: its tries of today are counted
   * from them. Absent = not counted (the park limit is the only cap).
   */
  recentFailures?: (jobName: string, take: number) => Promise<{ startedAt: Date }[]>;
  /** Runs the job; returns the seconds to leave it alone after a failure (0 on success). */
  attempt: (job: J) => Promise<number>;
  /** The clock, in ms. */
  now: () => number;
}

export type JobLike = Schedule & { name: string };

/** What the loop reads of a job's newest run. */
export type LastRunRow = { startedAt: Date; status?: string; processed?: number | null; detail?: string | null };

/**
 * The moment (ms) a job that is NOT due now could first become due.
 *
 * Only called for a job `isDue` just said no to, so for an interval job the
 * answer is simply «last start + interval», which is in the future.
 */
export function lookAgainAt(job: Schedule, lastStartedAt: Date | null, now: number): number {
  if (job.at) return now + CLOCK_RECHECK_MS;
  if (!lastStartedAt) return now;
  return Math.max(lastStartedAt.getTime() + job.everySeconds * 1000, now);
}

/**
 * Walk the jobs once. `stopped` is asked between jobs, as the loop did, so a
 * shutdown signal waits for the current job and starts no further one.
 */
export async function tick<J extends JobLike>(
  jobs: readonly J[],
  state: TickState,
  deps: TickDeps<J>,
  stopped: () => boolean = () => false
): Promise<void> {
  const now = deps.now();
  for (const job of jobs) {
    if (stopped()) break;
    if ((state.retryAfter.get(job.name) ?? 0) > now) continue;
    // Found not due a moment ago, and nothing has happened that could change that yet.
    if ((state.lookAt.get(job.name) ?? 0) > now) continue;

    // Parked after too many consecutive failures. It stays parked until
    // a person presses "try again" on the jobs screen — retrying for ever
    // hammers a provider that is plainly not coming back, and buries every
    // other job's history under four thousand identical errors.
    if (await deps.isParked(job.name)) {
      state.lookAt.set(job.name, now + PARKED_RECHECK_MS);
      continue;
    }

    const last = await deps.lastRun(job.name);
    const startedAt = await countedStart(job, last, deps);
    if (!isDue(job, startedAt, new Date(deps.now()))) {
      state.lookAt.set(job.name, lookAgainAt(job, startedAt, deps.now()));
      continue;
    }

    // It runs; whatever it leaves in the log is read afresh on the next pass.
    state.lookAt.delete(job.name);
    const wait = await deps.attempt(job);
    // Only a failure parks it; a success leaves the schedule to decide.
    if (wait > 0) state.retryAfter.set(job.name, deps.now() + wait * 1000);
  }
}

/**
 * THE START `isDue` IS ASKED ABOUT — «RAN TODAY» MEANS «SUCCEEDED TODAY» (F-45, A-117, D-38 «أ»).
 *
 * An interval job: its newest start, whatever happened — a job that fails
 * every time must still wait its interval rather than spin (`isDue`).
 *
 * A clock job: its newest start only when that run SUCCEEDED (or is being
 * held right now). Before, a run that failed at 23:00, or that a «Redeploy»
 * cut off, counted as «already ran today»: the backoff ended and nothing
 * happened until 23:00 the next day — a night with no commission, a day with
 * no backup, three failing days before the alert of «three failures».
 *
 *   - FAILED, or RUNNING older than its `staleAfterMinutes` (default STALE_RUN_MINUTES — a run a deploy cut off;
 *     `runJob` writes it down as failed when it claims the job): the newest
 *     SUCCESS is what counts, so the job is due again today. The brakes are the
 *     ones every job has: the backoff the worker hands back (`retryAfter`), the
 *     alert after ALERT_AFTER_FAILURES, and parking after PARK_AFTER_FAILURES.
 *   - RUNNING and younger than that: somebody holds it now (another worker in
 *     a rolling deploy, a person's «run now»). Counted as today's run, so this
 *     loop does not knock on a held job every second; it looks again on the beat.
 *   - A person's «try again» (`unpark`, a SUCCEEDED row that is not a run): the
 *     newest real success counts, so a job unparked after its hour runs today.
 *   - A job with `sameDayRetries` whose tries of today (failed, at or after its
 *     hour) already number 1 + that: counted as today's run — it waits for tomorrow.
 *   - A job with `noSameDayRetry` keeps the old rule, and says why.
 *   - A row with no status (a caller that does not say): the old rule.
 *   - «A clock job» is one whose clock time `isDue` can read (`hasClockTime`).
 */
async function countedStart<J extends JobLike>(
  job: J,
  last: LastRunRow | null,
  deps: TickDeps<J>
): Promise<Date | null> {
  const startedAt = last?.startedAt ?? null;
  if (!hasClockTime(job) || job.noSameDayRetry || !last?.status) return startedAt;
  const pressed = isUnparkRow(last);
  if (last.status === 'SUCCEEDED' && !pressed) return startedAt;
  if (last.status === 'RUNNING' && deps.now() - last.startedAt.getTime() < staleMinutesOf(job) * 60_000) return startedAt;
  if (!pressed && job.sameDayRetries !== undefined && deps.recentFailures) {
    const now = new Date(deps.now());
    const failed = await deps.recentFailures(job.name, job.sameDayRetries + 1);
    // A failure «of today» is one `isDue` counts as today's run: this local day, at or after the hour.
    const today = failed.filter((f) => !isDue(job, f.startedAt, now)).length;
    if (today >= job.sameDayRetries + 1) return startedAt;
  }
  return deps.lastSuccess ? ((await deps.lastSuccess(job.name))?.startedAt ?? null) : null;
}
