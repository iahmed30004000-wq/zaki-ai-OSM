import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * F-45 (A-117, D-38 «أ») — THE CLOCK JOBS THAT TELL PEOPLE THINGS ARE NOW TRIED AGAIN THE SAME DAY. NOBODY IS TOLD TWICE.
 *
 * `closing-reminder` (16:45), `stale-returns` (09:00) and `surface-postponed` (08:00) write bell notifications. A run that failed
 * half-way has already told some people; the retry must tell the rest and nobody twice. Each job keys «already told» on what it told
 * (the wallet and the day, the store and the day, the order and its date), and `createNotification` writes a message's rows in ONE
 * `createMany` — so a message is all told or not told at all, never half.
 *
 * The real `tick`, the real runner over an in-memory `job_runs`, the real jobs; the notification table is in memory and
 * `createNotification` writes one row per person into it, as the real one does.
 */

type Row = Record<string, unknown>;

const { db, world, fail } = vi.hoisted(() => {
  const world = {
    runs: [] as Row[],
    notifications: [] as Row[],
    now: 0,
  };
  /** Faults to throw once each, by name. */
  const fail = new Set<string>();
  const once = (name: string) => {
    if (fail.has(name)) {
      fail.delete(name);
      throw Object.assign(new Error("Can't reach database server"), { code: 'P1001' });
    }
  };
  const matches = (n: Row, where: Row) =>
    Object.entries(where).every(([k, c]) => {
      const v = n[k];
      if (c && typeof c === 'object' && !(c instanceof Date)) {
        const cc = c as Row;
        if ('not' in cc) return v !== cc.not;
        if ('gte' in cc) return +(v as Date) >= +(cc.gte as Date);
        throw new Error(`the fake does not know the condition on «${k}»`);
      }
      return v === c;
    });
  let seq = 0;
  const statusOk = (r: Row, s: unknown) =>
    s === undefined ? true : typeof s === 'string' ? r.status === s : ((s as { in: string[] }).in ?? []).includes(r.status as string);
  const newestFirst = (where: { jobName?: string; status?: unknown }) =>
    world.runs
      .filter((r) => (where.jobName === undefined || r.jobName === where.jobName) && statusOk(r, where.status))
      .sort((a, b) => +(b.startedAt as Date) - +(a.startedAt as Date));
  const db = {
    store: {
      findMany: vi.fn(async () => [
        { id: 'A', companyId: 'c1', countryId: 'jo', isTest: false, country: { timezone: 'Asia/Amman' } },
        { id: 'B', companyId: 'c1', countryId: 'jo', isTest: false, country: { timezone: 'Asia/Amman' } },
      ]),
    },
    wallet: {
      findMany: vi.fn(async () => [
        { id: 'w1', name: 'صندوق أ', companyId: 'c1', storeId: 'A' },
        { id: 'w2', name: 'صندوق ب', companyId: 'c1', storeId: 'B' },
      ]),
    },
    dailyClosing: { findUnique: vi.fn(async () => null) },
    order: {
      findMany: vi.fn(async ({ where }: { where: Row }) => {
        if (where.storeId === 'B') once('orders-of-B');
        if (where.confirmationStatus === 'POSTPONED') {
          return [{ id: `p-${where.storeId}`, orderNumber: `JO-${where.storeId}`, postponedUntil: new Date(world.now + 3600_000), claimedById: null }];
        }
        return [{ id: `r-${where.storeId}`, orderNumber: `JO-R${where.storeId}` }];
      }),
    },
    notification: {
      findFirst: vi.fn(async ({ where }: { where: Row }) => world.notifications.find((n) => matches(n, where)) ?? null),
    },
    jobRun: {
      findFirst: vi.fn(async ({ where }: { where: { jobName?: string; status?: unknown } }) => newestFirst(where)[0] ?? null),
      findMany: vi.fn(async ({ where, take }: { where: { jobName?: string; status?: unknown }; take?: number }) =>
        newestFirst(where).slice(0, take ?? Infinity)
      ),
      create: vi.fn(async ({ data }: { data: Row }) => {
        if (data.status === 'RUNNING' && world.runs.some((r) => r.jobName === data.jobName && r.status === 'RUNNING')) {
          throw Object.assign(new Error('Unique constraint failed'), { code: 'P2002' });
        }
        const row = { id: `run-${++seq}`, ...data };
        world.runs.push(row);
        return row;
      }),
      update: vi.fn(async ({ where, data }: { where: { id: string }; data: Row }) =>
        Object.assign(world.runs.find((r) => r.id === where.id)!, data)
      ),
    },
  };
  return { db, world, fail, once };
});

vi.mock('@/lib/db', () => ({ db }));
vi.mock('@/lib/wallets', () => ({
  blockingClosing: vi.fn(async (_db: unknown, walletId: string) => {
    if (walletId === 'w2' && fail.has('closing-of-w2')) {
      fail.delete('closing-of-w2');
      throw Object.assign(new Error("Can't reach database server"), { code: 'P1001' });
    }
    return null;
  }),
}));
vi.mock('@/lib/notification-audience', () => ({
  resolveAudience: vi.fn(async ({ storeId }: { storeId: string }) => {
    if (storeId === 'B' && fail.has('audience-of-B')) {
      fail.delete('audience-of-B');
      throw Object.assign(new Error("Can't reach database server"), { code: 'P1001' });
    }
    return [{ id: `sup-${storeId}` }];
  }),
}));
// One row per person, in one write — what the real createNotification does with `createMany`.
vi.mock('@/lib/notification', () => ({
  createNotification: vi.fn(async (n: Row & { recipients?: { id: string }[] }) => {
    const people = n.recipients ?? [{ id: `holder-${n.storeId}` }];
    for (const p of people) {
      world.notifications.push({
        companyId: n.companyId, storeId: n.storeId, userId: p.id, type: n.type, message: n.message,
        link: Array.isArray(n.link) ? n.link[0] : n.link, createdAt: new Date(world.now),
      });
    }
    return people.length;
  }),
}));

import { closingReminder, staleReturns, surfacePostponed } from '@/lib/jobs/definitions';
import {
  JobSkipped,
  backoffSeconds,
  consecutiveFailures,
  isParked,
  lastRun,
  lastSuccess,
  retryBaseSeconds,
  runJob,
  type JobDefinition,
} from '@/lib/jobs/runner';
import { newTickState, tick } from '@/lib/jobs/tick';

const attempts: number[] = [];
let T0 = 0;

/** `attempt` as scripts/worker.ts writes it, on the simulated clock. */
async function attempt(j: JobDefinition): Promise<number> {
  attempts.push((world.now - T0) / 1000);
  try {
    await runJob(j, { now: new Date(world.now) });
    return 0;
  } catch (error) {
    if (error instanceof JobSkipped) return 0;
    return backoffSeconds(await consecutiveFailures(j.name), retryBaseSeconds(j));
  }
}

/** From the job's hour, ten minutes of the real loop. */
async function from(at: string, job: JobDefinition) {
  T0 = new Date(at).getTime();
  world.now = T0;
  const state = newTickState();
  const j = { ...job, timezone: 'Asia/Damascus' };
  for (let s = 0; s < 10 * 60; s++) {
    await tick([j], state, { isParked, lastRun, lastSuccess, attempt, now: () => world.now });
    world.now += 1000;
  }
}

/** How many rows each message became — one per person told. */
const told = (type: string) => {
  const out: Record<string, number> = {};
  for (const n of world.notifications.filter((x) => x.type === type)) {
    const key = `${n.userId}·${n.message}`;
    out[key] = (out[key] ?? 0) + 1;
  }
  return out;
};

beforeEach(() => {
  world.runs.length = 0;
  world.notifications.length = 0;
  attempts.length = 0;
  fail.clear();
});

describe('a reminder job that failed half-way is tried again the same day, and tells nobody twice', () => {
  it('closing-reminder (16:45): the first wallet was told, the second broke the run — the retry tells the second, not the first again', async () => {
    fail.add('closing-of-w2');
    await from('2026-12-10T13:45:00.000Z', closingReminder);

    expect(attempts.length, 'تذكير الإغلاق فشل ولم يُعَد اليوم نفسه').toBe(2);
    expect(world.runs.map((r) => r.status)).toEqual(['FAILED', 'SUCCEEDED']);
    const rows = told('CLOSING_DUE');
    expect(Object.keys(rows).length, 'محفظة لم يُذكَّر بها أحد').toBe(2);
    expect(Object.values(rows), 'تذكير وصل مرتين').toEqual([1, 1]);
  });

  it('stale-returns (09:00): store A was told, store B broke the run — the retry tells B, not A again', async () => {
    fail.add('orders-of-B');
    await from('2026-12-10T06:00:00.000Z', staleReturns);

    expect(attempts.length, 'تنبيه المرتجعات فشل ولم يُعَد اليوم نفسه').toBe(2);
    const rows = told('RETURNS_NOT_RECEIVED');
    expect(Object.keys(rows).map((k) => k.split('·')[0]).sort()).toEqual(['holder-A', 'holder-B']);
    expect(Object.values(rows), 'تنبيه وصل مرتين').toEqual([1, 1]);
  });

  it('surface-postponed (08:00): store A’s order was announced, store B broke the run — the retry announces B’s, not A’s again', async () => {
    fail.add('audience-of-B');
    await from('2026-12-10T05:00:00.000Z', surfacePostponed);

    expect(attempts.length, 'تذكير المؤجَّلات فشل ولم يُعَد اليوم نفسه').toBe(2);
    const rows = told('POSTPONED_DUE');
    expect(Object.keys(rows).map((k) => k.split('·')[0]).sort()).toEqual(['sup-A', 'sup-B']);
    expect(Object.values(rows), 'إعلان وصل مرتين').toEqual([1, 1]);
  });

  it('NEGATIVE: a run that went through is not run again that day — each is told once', async () => {
    await from('2026-12-10T05:00:00.000Z', surfacePostponed);
    expect(attempts).toEqual([0]);
    expect(Object.values(told('POSTPONED_DUE'))).toEqual([1, 1]);
  });
});
