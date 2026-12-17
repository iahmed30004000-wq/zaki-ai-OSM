import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * F-45 (A-117, D-38 «أ») — THE COMMISSION ACCRUAL IS NOW TRIED AGAIN THE SAME NIGHT. IT MUST WRITE NOTHING TWICE.
 *
 * `accrue-commission` (23:00) writes money. Before F-45 a run that failed at 23:00 was not tried again before 23:00 the next day; now
 * the scheduler tries it again after its backoff. A run that failed HALF-WAY has already accrued the orders before the failure, so the
 * retry is safe only because `accrueForOrder` is idempotent per order and person: it reads the standing entry first (LIVE_ORDER_ENTRY),
 * and the per-order key (`commission_entries_order_live_key`, A-081) refuses a second one, which the job reads as ALREADY_ACCRUED.
 *
 * The real `tick`, the real runner over an in-memory `job_runs`, the real job and the real `accrueForOrder`; the fake tables are the
 * nightly-accrual harness (`the-nightly-accrual-reaches-every-delivered-order.test.ts`), and the fake entry table KEEPS the per-order key:
 * a second standing entry for the same order and person is refused with P2002, so a double write cannot hide as two rows nobody counts.
 */

type Row = Record<string, unknown>;

const { db, world } = vi.hoisted(() => {
  const world = {
    orders: [] as Row[],
    entries: [] as Row[],
    rules: [] as Row[],
    runs: [] as Row[],
    /** Throw on the Nth transaction of the night (a database that drops mid-run); 0 = never. */
    dropOnTransaction: 0,
    transactions: 0,
    /** The read of the standing entry misses this many times (another writer between our read and our write). */
    missedReads: 0,
    /** An order the candidates' read still sees as waiting (read before the other writer's entry landed). */
    staleCandidate: '' as string,
  };
  const entriesOf = (orderId: unknown) => world.entries.filter((e) => e.orderId === orderId);
  const takes = (o: Row, where: Row): boolean =>
    Object.entries(where).every(([key, cond]) => {
      if (key === 'OR') return (cond as Row[]).some((branch) => takes(o, branch));
      if (key === 'AND') return (cond as Row[]).every((part) => takes(o, part));
      if (key === 'commissions') return entriesOf(o.id).length === 0 || o.id === world.staleCandidate;
      const value = o[key];
      if (cond instanceof Date) return value instanceof Date && +value === +cond;
      if (cond && typeof cond === 'object') {
        const c = cond as Row;
        if ('not' in c) return value !== c.not;
        if ('in' in c) return (c.in as unknown[]).includes(value);
        if ('notIn' in c) return !(c.notIn as unknown[]).includes(value);
        if ('gte' in c) return +(value as Date) >= +(c.gte as Date);
        if ('gt' in c) return (value as string | number) > (c.gt as string | number);
        if ('lt' in c) return value instanceof Date && +value < +(c.lt as Date);
        throw new Error(`the fake does not know the condition on «${key}»`);
      }
      return value === cond;
    });
  const tx = {
    order: {
      findMany: vi.fn(async ({ where, take, orderBy }: { where: Row; take?: number; orderBy?: Row | Row[] }) => {
        let rows = world.orders.filter((o) => takes(o, where));
        const keys = (Array.isArray(orderBy) ? orderBy : orderBy ? [orderBy] : []).map((by) => Object.entries(by)[0] as [string, string]);
        const cmp = (x: unknown, y: unknown) => (typeof x === 'string' ? (x < (y as string) ? -1 : x > (y as string) ? 1 : 0) : +(x as Date) - +(y as Date));
        if (keys.length) {
          rows = [...rows].sort((a, b) => {
            for (const [col, dir] of keys) {
              const d = (dir === 'desc' ? -1 : 1) * cmp(a[col], b[col]);
              if (d) return d;
            }
            return 0;
          });
        }
        return typeof take === 'number' ? rows.slice(0, take) : rows;
      }),
      findFirst: vi.fn(async ({ where }: { where: Row }) => world.orders.find((o) => o.id === where.id) ?? null),
      count: vi.fn(async ({ where }: { where: Row }) => world.orders.filter((o) => takes(o, where)).length),
    },
    commissionRule: { findMany: vi.fn(async () => world.rules) },
    commissionEntry: {
      findFirst: vi.fn(async ({ where }: { where: Row }) => {
        const found = entriesOf(where.orderId).find((e) => e.userId === where.userId) ?? null;
        if (found && world.missedReads > 0) {
          world.missedReads--;
          return null;
        }
        return found;
      }),
      create: vi.fn(async ({ data }: { data: Row }) => {
        // commission_entries_order_live_key: one standing entry per (order, person).
        if (world.entries.some((e) => e.orderId === data.orderId && e.userId === data.userId && !data.replacesEntryId)) {
          throw Object.assign(new Error('Unique constraint failed on commission_entries_order_live_key'), { code: 'P2002' });
        }
        world.entries.push(data);
        return data;
      }),
    },
  };
  let seq = 0;
  const statusOk = (r: Row, s: unknown) =>
    s === undefined ? true : typeof s === 'string' ? r.status === s : ((s as { in: string[] }).in ?? []).includes(r.status as string);
  const newestFirst = (where: { jobName?: string; status?: unknown }) =>
    world.runs
      .filter((r) => (where.jobName === undefined || r.jobName === where.jobName) && statusOk(r, where.status))
      .sort((a, b) => +(b.startedAt as Date) - +(a.startedAt as Date));
  const db = {
    ...tx,
    store: {
      findMany: vi.fn(async () => [
        { id: 's1', companyId: 'c1', countryId: 'jo', isTest: false, country: { minorUnit: 3, currencyCode: 'JOD', timezone: 'Asia/Amman' } },
      ]),
    },
    $transaction: vi.fn(async (fn: (t: typeof tx) => unknown) => {
      world.transactions++;
      if (world.dropOnTransaction && world.transactions === world.dropOnTransaction) {
        throw Object.assign(new Error("Can't reach database server"), { code: 'P1001' });
      }
      return fn(tx);
    }),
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
  return { db, world };
});

vi.mock('@/lib/db', () => ({ db }));

import { accrueCommission } from '@/lib/jobs/definitions/accrue-commission';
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

// 23:00 in Damascus (UTC+3) on 10/12.
const T0 = new Date('2026-12-10T20:00:00.000Z').getTime();
let clock = T0;
const attempts: number[] = [];

const job: JobDefinition = { ...accrueCommission, timezone: 'Asia/Damascus' };

/** `attempt` as scripts/worker.ts writes it, on the simulated clock. */
async function attempt(j: JobDefinition): Promise<number> {
  attempts.push((clock - T0) / 1000);
  try {
    await runJob(j, { now: new Date(clock) });
    return 0;
  } catch (error) {
    if (error instanceof JobSkipped) return 0;
    return backoffSeconds(await consecutiveFailures(j.name), retryBaseSeconds(j));
  }
}

async function night(seconds: number) {
  const state = newTickState();
  for (let s = 0; s < seconds; s++) {
    await tick([job], state, { isParked, lastRun, lastSuccess, attempt, now: () => clock });
    clock += 1000;
  }
}

const SARA = { id: 'sara', role: 'MODERATOR', commissionCurrency: null };
const delivered = (id: string): Row => ({
  id, companyId: 'c1', storeId: 's1', shippingStatus: 'DELIVERED', source: 'Landing page', deliveredAt: new Date(`2026-12-10T1${id.slice(-1)}:00:00Z`),
  currency: 'JOD', totalAmount: 26.5, deliveryFee: 2.5, priceIncludesDelivery: false,
  moderatorId: 'sara', claimedById: null, confirmedById: null, moderator: SARA, confirmer: null,
});

/** Entries per order: the money the night wrote, one number per order. */
const perOrder = () => Object.fromEntries(world.orders.map((o) => [o.id as string, world.entries.filter((e) => e.orderId === o.id).length]));

beforeEach(() => {
  world.orders.length = 0;
  world.entries.length = 0;
  world.runs.length = 0;
  world.rules.length = 0;
  world.dropOnTransaction = 0;
  world.transactions = 0;
  world.missedReads = 0;
  world.staleCandidate = '';
  attempts.length = 0;
  clock = T0;
  world.rules.push({
    id: 'r1', companyId: 'c1', storeId: 's1', isActive: true, appliesToRole: 'MODERATOR', appliesToUserId: null,
    type: 'FIXED', value: 1, effectiveFrom: new Date('2026-12-01T00:00:00Z'), effectiveTo: null,
    metric: 'ORDER_DELIVERED', period: 'PER_ORDER', tiers: null, minOrders: null, productId: null,
  });
  for (const id of ['o1', 'o2', 'o3']) world.orders.push(delivered(id));
});

describe('the commission accrual, tried again the same night', () => {
  it('a run that failed half-way is tried again after its backoff, and every order ends with exactly one entry', async () => {
    // The database drops on the second order's transaction: o1 is accrued, o2 and o3 are not, the run is FAILED.
    world.dropOnTransaction = 2;
    await night(10 * 60);

    expect(attempts.length, 'العمولة فشلت عند 23:00 ولم تُجرَّب ثانيةً الليلة نفسها').toBe(2);
    expect(world.runs.map((r) => r.status)).toEqual(['FAILED', 'SUCCEEDED']);
    expect(perOrder(), 'عمولة انكتبت مرتين أو ما انكتبت').toEqual({ o1: 1, o2: 1, o3: 1 });
    expect(world.entries.reduce((sum, e) => sum + Number(e.amount), 0)).toBe(3);
  });

  it('a second full run the same night (a person’s «run now») writes nothing', async () => {
    await night(60);
    expect(perOrder()).toEqual({ o1: 1, o2: 1, o3: 1 });
    clock = T0 + 30 * 60_000;
    const again = await runJob(job, { now: new Date(clock) });
    expect(again.processed).toBe(0);
    expect(perOrder()).toEqual({ o1: 1, o2: 1, o3: 1 });
  });

  it('the race the read cannot see (another writer between read and write): the per-order key refuses it, the run goes on', async () => {
    await night(60);
    // The retry's read of o1's entry misses (as if the button wrote it a moment before); the key is what stops the second entry.
    world.staleCandidate = 'o1';
    world.missedReads = 1;
    clock = T0 + 30 * 60_000;
    const again = await runJob(job, { now: new Date(clock) });
    expect(world.missedReads, 'the race was not reached').toBe(0);
    expect(again.processed).toBe(0);
    expect(again.detail).toContain('محتسَبة مسبقاً');
    expect(world.runs.at(-1)!.status).toBe('SUCCEEDED');
    expect(perOrder()).toEqual({ o1: 1, o2: 1, o3: 1 });
  });
});
