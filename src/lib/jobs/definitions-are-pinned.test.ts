import { describe, expect, it, vi } from 'vitest';
import { readdirSync } from 'node:fs';
import { join } from 'node:path';

/**
 * THE SIXTEEN JOBS, PINNED BY NAME, INTERVAL, CLOCK TIME AND ORDER.
 *
 * `definitions.ts` was one file of 991 lines and is now one file per job. A
 * split that quietly dropped a job from the list, or retimed one, would run
 * green everywhere else: the run log is keyed by name (a renamed job looks
 * like a job that never ran), and the interval is what the watchdog judges
 * lateness by. So the whole table is written out here, in the order the
 * worker has always walked it, and a change to any cell fails by name.
 *
 * Changing one on purpose means changing this table in the same commit.
 */

const { db } = vi.hoisted(() => ({ db: { jobRun: { findFirst: vi.fn(), findMany: vi.fn() } } }));
vi.mock('../db', () => ({ db, default: db }));

import { JOBS, jobByName } from './definitions';

/** name · everySeconds · at — the order IS the order of `JOBS`. */
const PINNED: Array<[string, number, string | undefined]> = [
  ['watchdog', 300, undefined],
  ['daily-backup', 86_400, '03:00'],
  ['sync-courier-status', 120, undefined],
  ['release-stale-claims', 300, undefined],
  ['surface-postponed', 86_400, '08:00'],
  ['stale-returns', 86_400, '09:00'],
  ['closing-reminder', 86_400, '16:45'],
  ['accrue-commission', 86_400, '23:00'],
  ['accrue-period-commission', 3_600, undefined],
  ['deliver-app-events', 60, undefined],
  ['deliver-conversions', 60, undefined],
  ['propose-penalties', 86_400, '07:00'],
  ['escalate-change-requests', 60, undefined],
  ['pull-ad-spend', 86_400, '06:00'],
  ['reserve-returning-customers', 120, undefined],
  // Appended 15/11: «السلات المهجورة» — the finished carts go after the company's retention days (default 60).
  ['prune-abandoned-carts', 86_400, '04:00'],
  // Appended 16/11: «فلتر الاستقبال» (Confirmation Center v2, step C1) — flags a repeat and an oddly-shaped number; not 60 s (the heartbeat watches those).
  ['intake-filter', 120, undefined],
  // Appended 17/11: «صحة الطابور» (Confirmation Center v2, step D2) — alerts the supervisors and the company admin; behind the queue-priority key. Not 60 (the heartbeat's).
  ['queue-health', 300, undefined],
  // Appended 17/11: «السلات المهجورة» → «الطلبات» — the carts with a name and a phone that waited become orders (20 a run, behind the company's switch). Not 60 (the heartbeat's).
  ['convert-waiting-carts', 300, undefined],
  // Appended 17/11: «سحب الإنفاق بعد منتصف الليل» (media-buyer doors, PR-A) — the 06:00 pull again at 00:10 Asia/Amman, so yesterday is whole for the media buyer's 00:35 round.
  ['pull-ad-spend-night', 86_400, '00:10'],
  // Appended 19/11: «سجل الرفض» — the confirmation desk's refusal rows older than 90 days go, in bounded passes. No clock time: a daily job with one is asked about every 45 s (tick.test.ts holds that count).
  ['prune-desk-refusals', 86_400, undefined],
  // Appended 23/11 (F8): «سعر الصرف التلقائي» — the fiat rates and the USDT price once a day. No clock time (same reason as above).
  ['refresh-exchange-rates', 86_400, undefined],
  // Appended 25/11 (F12, the owner's ruling «A»): «قوايم الاسترجاع» — every 15 minutes, store by store: the 3-day return of untouched private-list rows, and the one-shift move to an active agent.
  ['winback-lists', 900, undefined],
  // Appended 1/12 (RE2f): «نهاية القواعد العابرة» — a one-off of the rules engine that ended is written down as ended (audit + notice); the pull needs none of it.
  ['rules-engine-ends', 300, undefined],
  // Appended 11/12 (S26c): «الإدارة العامة» — the staged stock events are numbered every 2 minutes; the counters are compared with the shelves hourly (countries in SHADOW only). No clock time.
  ['erp-sequence', 120, undefined],
  ['compare-counters', 3_600, undefined],
  // Appended 14/12: «سكور التأكيد اليومي» — every 15 minutes it looks; the hour (default 22:00 Asia/Amman) is the company's setting, so no clock time here.
  ['score-digest', 900, undefined],
  // Appended 16/12 (F-04 review): «مفاتيح الطلب» — the app doors' `app:` rows of the idempotency ledger older than 7 days go. No clock time (same reason as above).
  ['prune-app-keys', 86_400, undefined],
  // Appended 27/12 (item د): «الفروقات» — once a day the count still waiting for a person, to `settlement.review`; behind the owner's switch, silent at zero. No clock time (same reason as above).
  ['differences-digest', 86_400, undefined],
];

describe('the jobs table', () => {
  it('has exactly these jobs, in this order, with these intervals and clock times', () => {
    expect(JOBS.map((j) => [j.name, j.everySeconds, j.at])).toEqual(PINNED);
  });

  it('finds each one by its name, and finds nothing for a name that is not one', () => {
    for (const [name] of PINNED) expect(jobByName(name)?.name).toBe(name);
    expect(jobByName('no-such-job')).toBeUndefined();
  });

  it('gives every job a description and a run', () => {
    for (const job of JOBS) {
      expect(job.description, job.name).toMatch(/\S/);
      expect(typeof job.run, job.name).toBe('function');
    }
  });
});

describe('one file per job', () => {
  const folder = join(process.cwd(), 'src/lib/jobs/definitions');
  const files = readdirSync(folder)
    .filter((f) => f.endsWith('.ts') && !f.includes('.test.'))
    .map((f) => f.replace(/\.ts$/, ''))
    .sort();

  it('has a file named after each job, plus the gathering file and the shared helpers', () => {
    expect(files).toEqual([...PINNED.map(([name]) => name), 'index', 'shared'].sort());
  });
});
