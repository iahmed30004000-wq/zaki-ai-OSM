import { beforeEach, describe, expect, it, vi } from 'vitest';

const { findCompany, findMarks, readDeskAgents, flowOn } = vi.hoisted(() => ({ findCompany: vi.fn(), findMarks: vi.fn(), readDeskAgents: vi.fn(), flowOn: vi.fn() }));
vi.mock('./agent-flow', () => ({ agentFlowOn: flowOn }));
vi.mock('../db', () => ({ db: { company: { findUnique: findCompany }, attendanceMark: { findMany: findMarks } } }));
vi.mock('./desk-context', () => ({ readDeskAgents }));

import { zonedTimeToInstant } from '../business-calendar';
import { RETURNS_MODE, pickNextCandidate, type PullStep } from '../confirmation-queue';
import { workClock } from '../no-answer-rounds';
import { returnsMode } from '../no-answer-returns';
import { versionedAfterSave } from '../versioned-settings';
import { centerPickFor, pickByDecision } from './center-pull';
import type { CenterAgent } from './conflicts';
import { decidePull } from './pull-decision';
import { CENTER_SETTINGS_TODAY, PULL_BUCKETS, type CenterSettings, type PullBucket } from './settings-model';

/**
 * ═══════════════════════════════════════════════════════════════════════
 * THE PULL BY A STORE'S OWN ORDER (the centre, stage 2).
 *
 * The gate: with nothing saved the pull is today's — the door hands the engine nothing. And the migrated order — the four buckets as listed, no forced hour —
 * drains a pool in the SAME SEQUENCE as today's engine, in each of its three modes. Any saved order drains the same orders: none stranded, none invented.
 * ═══════════════════════════════════════════════════════════════════════
 */

const JO = { workHoursStart: '09:00', workHoursEnd: '17:00', weekendDays: [5, 6], timezone: 'Asia/Amman' };
const t = (day: number, h: number, m = 0) => zonedTimeToInstant(JO.timezone, 2026, 11, day, h, m);
const NOW = t(2, 12);
const hours = (h: number) => new Date(NOW.getTime() + h * 3_600_000);
const scope = { companyId: 'c1', storeId: 's1' };

/* ── a database that answers the filters' own text over rows (as `the-waiting-number-follows-the-plan.test.ts` does) ── */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Row = Record<string, any>;
type Tri = true | false | null;
const all = (xs: Tri[]): Tri => (xs.includes(false) ? false : xs.includes(null) ? null : true);
const any = (xs: Tri[]): Tri => (xs.includes(true) ? true : xs.includes(null) ? null : false);
function tri(row: Row, where: Row): Tri {
  return all(
    Object.entries(where).map(([key, cond]): Tri => {
      if (key === 'AND') return all((cond as Row[]).map((w) => tri(row, w)));
      if (key === 'OR') return any((cond as Row[]).map((w) => tri(row, w)));
      if (key === 'NOT') {
        const inner = tri(row, cond as Row);
        return inner === null ? null : !inner;
      }
      const value = row[key] ?? null;
      if (cond === null) return value === null;
      if (cond instanceof Date) return value === null ? null : (value as Date).getTime() === cond.getTime();
      if (typeof cond !== 'object') return value === null ? null : value === cond;
      return all(
        Object.entries(cond as Row).map(([op, arg]): Tri => {
          switch (op) {
            case 'not': return arg === null ? value !== null : value === null ? null : value !== arg;
            case 'in': return value === null ? null : (arg as unknown[]).includes(value);
            case 'gt': return value === null ? null : (value as Date).getTime() > (arg as Date).getTime();
            case 'gte': return value === null ? null : (value as Date).getTime() >= (arg as Date).getTime();
            case 'lte': return value === null ? null : (value as Date).getTime() <= (arg as Date).getTime();
            case 'is': return arg === null ? value === null : value === null ? null : tri(value as Row, arg as Row);
            case 'none': return !(row[key] ?? []).some((c: Row) => tri(c, arg as Row) === true);
            case 'some': return (row[key] ?? []).some((c: Row) => tri(c, arg as Row) === true);
            default: throw new Error(`the evaluator does not know «${op}»`);
          }
        })
      );
    })
  );
}
const matches = (row: Row, where: Row) => tri(row, where) === true;
function dbOver(rows: Row[]) {
  const sorted = (xs: Row[], orderBy: Row | Row[] | undefined) =>
    [...xs].sort((a, b) => {
      for (const k of ([] as Row[]).concat(orderBy ?? [])) {
        const [field, dir] = Object.entries(k)[0] as [string, 'asc' | 'desc'];
        const x = a[field] ?? null;
        const y = b[field] ?? null;
        if (x === y) continue;
        if (x === null) return 1;
        if (y === null) return -1;
        const d = x instanceof Date ? x.getTime() - y.getTime() : x < y ? -1 : 1;
        if (d !== 0) return dir === 'desc' ? -d : d;
      }
      return 0;
    });
  const project = (row: Row, select: Row): Row =>
    Object.fromEntries(
      Object.entries(select).map(([key, spec]) => {
        if (spec === true) return [key, row[key]];
        const kids = sorted((row[key] ?? []).filter((c: Row) => matches(c, spec.where ?? {})), spec.orderBy);
        return [key, (spec.take ? kids.slice(0, spec.take) : kids).map((c: Row) => project(c, spec.select))];
      })
    );
  return {
    order: {
      findMany: async (args: { where: Row; orderBy?: Row[]; take?: number; select: Row }) => {
        const hits = sorted(rows.filter((r) => matches(r, args.where)), args.orderBy);
        return (args.take ? hits.slice(0, args.take) : hits).map((r) => project(r, args.select));
      },
      findFirst: async (args: { where: Row; orderBy?: Row | Row[]; select: Row }) => {
        const hit = sorted(rows.filter((r) => matches(r, args.where)), args.orderBy)[0];
        return hit ? project(hit, args.select) : null;
      },
    },
  } as never;
}

let born = 0;
const order = (id: string, confirmationStatus: string, attempts: Row[] = [], over: Row = {}): Row => ({
  id, ...scope, createdAt: new Date(t(1, 0).getTime() + ++born * 60_000), claimedById: null, shippingStatus: 'NOT_READY', confirmationStatus,
  postponedUntil: null, nextFollowUpAt: null, assignedToId: null, assignedAt: null, assignee: null, claimHistory: [{ action: 'RELEASED' }], contactAttempts: attempts, ...over,
});
const line = (result: string, createdAt: Date, nextFollowUpAt: Date | null = null) => ({ createdAt, result, nextFollowUpAt, employeeId: 'sara' });

/** Listed oldest first, with the kinds interleaved so no bucket is simply the oldest block. */
const POOL: Row[] = [
  order('rest-old', 'IN_PROGRESS', [line('OPENED', t(1, 11))]),
  order('retry-due', 'IN_PROGRESS', [line('NO_ANSWER', t(1, 10), t(1, 13))]),
  order('new-1', 'NEW'),
  order('promise-follow-up', 'FOLLOW_UP_REQUIRED', [line('ANSWERED', hours(-5))], { nextFollowUpAt: hours(-2) }),
  order('postponed-worked-after', 'POSTPONED', [line('OPENED', hours(-1))], { postponedUntil: hours(-3), nextFollowUpAt: hours(-3) }),
  order('new-with-a-date', 'NEW', [], { nextFollowUpAt: hours(-1) }),
  order('postponed-due', 'POSTPONED', [line('ANSWERED', t(1, 12))], { postponedUntil: hours(-1), nextFollowUpAt: hours(-1) }),
  order('retry-older-due', 'IN_PROGRESS', [line('NO_ANSWER', t(1, 9), t(1, 12))]),
  order('rest-before-the-floor', 'NO_ANSWER', [line('NO_ANSWER', t(1, 7), t(1, 7, 30))]),
  order('new-2', 'NEW'),
  order('held-by-its-due', 'NO_ANSWER', [line('NO_ANSWER', hours(-0.2), hours(2))]),
  order('postponed-far', 'POSTPONED', [line('ANSWERED', t(1, 12))], { postponedUntil: hours(24 * 9), nextFollowUpAt: hours(24 * 9) }),
  order('confirmed', 'CONFIRMED', [line('ANSWERED', t(1, 12))]),
  order('claimed', 'NEW', [], { claimedById: 'someone' }),
];

const MODES = {
  'with the no-answer plan': returnsMode(NOW, workClock(JO), RETURNS_MODE.idleBusinessMinutes, t(1, 8)),
  'with returns and no plan': returnsMode(NOW, workClock(JO), RETURNS_MODE.idleBusinessMinutes),
  'with both off': null,
};

const agent = (id: string): CenterAgent => ({ id, name: id, workFrom: 0, workTo: 24 * 60, takesWinback: true, noAnswerHour: null, winbackHour: null });
const ordered = (pullOrder: PullBucket[]) =>
  pickByDecision(decidePull({ pullOrder, forced: { noAnswer: null, winback: null } }, { onDuty: [agent('sara')], puller: agent('sara'), minute: 12 * 60 })!);

async function drain(opts: Parameters<typeof pickNextCandidate>[4]) {
  const rows = POOL.map((r) => ({ ...r }));
  const db = dbOver(rows);
  const out: string[] = [];
  for (let i = 0; i < 40; i++) {
    const told: { step?: PullStep } = {};
    const id = await pickNextCandidate(db, scope, NOW, 'sara', { heldForHerAsked: true, ...opts, told });
    if (!id) return out;
    out.push(`${id}:${told.step}`);
    rows.find((r) => r.id === id)!.claimedById = 'taken';
  }
  throw new Error('the pool never drained');
}
const ids = (drained: string[]) => drained.map((x) => x.split(':')[0]).sort();

describe.each(Object.entries(MODES))('draining the pool %s', (_name, returns) => {
  it('the migrated order deals the same orders, in the same sequence, from the same steps as today’s engine', async () => {
    const today = await drain({ returns });
    expect(today.length).toBeGreaterThan(6);
    expect(await drain({ returns, center: ordered([...PULL_BUCKETS]) })).toEqual(today);
  });

  it('any other saved order deals exactly the same orders — none stranded, none invented', async () => {
    const today = ids(await drain({ returns }));
    for (const saved of [
      ['NEW', 'NO_ANSWER_DUE', 'DEFERRED_DUE', 'WINBACK'],
      ['NEW', 'WINBACK', 'NO_ANSWER_DUE', 'DEFERRED_DUE'],
    ] as PullBucket[][]) {
      expect(ids(await drain({ returns, center: ordered(saved) }))).toEqual(today);
    }
  });
});

/*
 * KNOWN, AND NOT THE LIVE STATE (found when the live settings were added to the gate: they run queue priority v2). The three-mode equality above is without it. A SAVED
 * order — the migrated one too — replaces v2, so v2's own jumps (the promise, the aged retry, the backlog's share) are gone for that store. The live site has no store
 * with anything saved here, so its pull is not this one (`the-pull-deals-the-same-under-the-live-rules.test.ts`).
 */
describe('a saved order beside queue priority v2', () => {
  it('even the migrated order deals another sequence — the same orders', async () => {
    const returns = MODES['with the no-answer plan'];
    const priority = { mode: 'NORMAL' as const, backlogTurn: true };
    const today = await drain({ returns, priority });
    const saved = await drain({ returns, priority, center: ordered([...PULL_BUCKETS]) });
    expect(ids(saved)).toEqual(ids(today));
    expect(saved).not.toEqual(today);
  });
});

describe('a saved order really reorders', () => {
  it('«لا رد» before «المؤجل» takes the retry whose due is oldest first, once nothing new waits', async () => {
    const out = await drain({ returns: MODES['with the no-answer plan'], center: ordered(['NEW', 'NO_ANSWER_DUE', 'DEFERRED_DUE', 'WINBACK']) });
    const firstRung = out.find((x) => !x.endsWith(':NEW'));
    expect(firstRung).toBe('retry-older-due:RETRY_DUE');
  });
});

describe('the engine beside a store’s own order', () => {
  const scope1 = scope;
  it('what is held for her is still first, and the store’s order is not asked', async () => {
    const center = vi.fn();
    const tx = { order: { findFirst: vi.fn(async () => ({ id: 'held' })) } } as never;
    const told: { step?: PullStep } = {};
    expect(await pickNextCandidate(tx, scope1, NOW, 'sara', { center, told })).toBe('held');
    expect(told.step).toBe('HELD_FOR_HER');
    expect(center).not.toHaveBeenCalled();
  });

  it('it replaces the usual order — nothing falls through to it — and says when a forced hour dealt', async () => {
    const findFirst = vi.fn();
    const told: { step?: PullStep; forced?: boolean } = {};
    const nothing = vi.fn(async () => null);
    expect(await pickNextCandidate({ order: { findFirst } } as never, scope1, NOW, 'sara', { heldForHerAsked: true, center: nothing, told })).toBeNull();
    expect(findFirst).not.toHaveBeenCalled();
    const forced = vi.fn(async () => ({ id: 'o1', step: 'RETRY_DUE' as const, forced: true }));
    expect(await pickNextCandidate({ order: { findFirst } } as never, scope1, NOW, 'sara', { heldForHerAsked: true, center: forced, told })).toBe('o1');
    expect(told).toEqual({ step: 'RETRY_DUE', forced: true });
  });
});

describe('the door’s question: does this store deal by its own order?', () => {
  let company = 0;
  const stored = (settings: Partial<CenterSettings> | string) => {
    const doc = typeof settings === 'string'
      ? settings
      : JSON.stringify({ confirmationCenter: { v: 1, stores: { s1: versionedAfterSave(null, { rule: { ...CENTER_SETTINGS_TODAY, ...settings }, effectiveAt: t(1, 0), byUserId: null }, t(1, 0).getTime(), CENTER_SETTINGS_TODAY) } } });
    findCompany.mockResolvedValue({ settings: doc });
  };
  // A new company each time: the settings are cached by company and store.
  const ask = (over: { userId?: string; now?: Date } = {}) => centerPickFor({ companyId: `co${++company}`, storeId: 's1', userId: 'a', country: JO, now: NOW, ...over });
  const mark = (userId: string, kind: 'CHECK_IN' | 'CHECK_OUT', at: Date) => ({ userId, kind, at });
  const noAnswerAtNoon = { forced: { noAnswer: { start: '12:00', slotMinutes: 60, agentsAtOnce: 1, newInterrupts: false }, winback: null } };

  /** What the pick asks first: the bucket the decision put ahead. */
  const asksFirst = async (pick: NonNullable<Awaited<ReturnType<typeof centerPickFor>>>) => {
    const asked: string[] = [];
    await pick({ order: { findFirst: async ({ where }: { where: unknown }) => (asked.push(JSON.stringify(where)), { id: 'x' }) } } as never, { scope, now: NOW });
    return asked[0].includes('"contactAttempts":{"some"') ? 'NO_ANSWER_DUE' : asked[0].includes('"contactAttempts":{"none"') ? 'NEW' : 'OTHER';
  };

  beforeEach(() => {
    findCompany.mockReset();
    findMarks.mockReset().mockResolvedValue([mark('a', 'CHECK_IN', t(2, 9)), mark('b', 'CHECK_IN', t(2, 9))]);
    readDeskAgents.mockReset().mockResolvedValue([agent('a'), agent('b')]);
    flowOn.mockReset().mockResolvedValue(true);
  });

  it('FLOW OFF = today: a saved pull order, forced hour, plan and the AI mode have no effect; failure of the flow question is today too', async () => {
    const saved = { mode: 'AI' as const, pullOrder: [...PULL_BUCKETS], noAnswerPlan: { minGapMinutes: 30, attempts: [{ day: 1, when: { kind: 'HANDLER_HOUR' as const }, who: 'SAME' as const }] }, ...noAnswerAtNoon };
    stored(saved);
    flowOn.mockResolvedValue(false);
    expect(await ask()).toBeNull();
    flowOn.mockRejectedValue(new Error('down'));
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    expect(await ask()).toBeNull();
    expect(readDeskAgents).not.toHaveBeenCalled();
  });

  it('flow ON: MANUAL is today’s pull; RULES and AI both deal by the saved rules', async () => {
    stored({ mode: 'MANUAL', ...noAnswerAtNoon });
    expect(await ask()).toBeNull();
    for (const mode of ['RULES', 'AI'] as const) {
      stored({ mode, ...noAnswerAtNoon });
      expect(await asksFirst((await ask())!)).toBe('NO_ANSWER_DUE');
    }
  });

  it('nothing saved, an empty centre, another mode, or a value it cannot read: today’s pull, and neither the desk nor the attendance is read', async () => {
    findCompany.mockResolvedValue({ settings: null });
    expect(await ask()).toBeNull();
    stored({});
    expect(await ask()).toBeNull();
    stored({ mode: 'MANUAL', pullOrder: [...PULL_BUCKETS] });
    expect(await ask()).toBeNull();
    stored('{"confirmationCenter":{"v":99}}');
    expect(await ask()).toBeNull();
    expect(readDeskAgents).not.toHaveBeenCalled();
    expect(findMarks).not.toHaveBeenCalled();
  });

  it('the live site’s state — the company’s other settings saved, nothing of the centre — hands the pull nothing', async () => {
    findCompany.mockResolvedValue({ settings: JSON.stringify({ queueModes: { nightFrom: 10, nightTo: 12, peakFrom: 12, peakTo: 16 }, queuePriority: { enabled: true } }) });
    expect(await ask()).toBeNull();
    expect(readDeskAgents).not.toHaveBeenCalled();
    expect(findMarks).not.toHaveBeenCalled();
  });

  it('the settings are re-used for half a minute, then read again', async () => {
    stored({});
    const base = { companyId: 'cached', storeId: 's1', userId: 'a', country: JO };
    await centerPickFor({ ...base, now: NOW });
    await centerPickFor({ ...base, now: new Date(NOW.getTime() + 29_000) });
    expect(findCompany).toHaveBeenCalledTimes(1);
    await centerPickFor({ ...base, now: new Date(NOW.getTime() + 31_000) });
    expect(findCompany).toHaveBeenCalledTimes(2);
  });

  it('her forced hour puts her bucket first when somebody else on duty is free for «الجديد»', async () => {
    stored(noAnswerAtNoon);
    expect(await asksFirst((await ask())!)).toBe('NO_ANSWER_DUE');
  });

  it('on duty is today’s check-in not ended since: alone, «الجديد» is first', async () => {
    stored(noAnswerAtNoon);
    for (const marks of [
      [mark('a', 'CHECK_IN', t(2, 9))],
      [mark('a', 'CHECK_IN', t(2, 9)), mark('b', 'CHECK_IN', t(2, 9)), mark('b', 'CHECK_OUT', t(2, 11))],
      [mark('a', 'CHECK_IN', t(2, 9)), mark('b', 'CHECK_IN', t(1, 9))],
    ]) {
      findMarks.mockResolvedValue(marks);
      expect(await asksFirst((await ask())!)).toBe('NEW');
    }
  });

  it('somebody not of the desk has no turn: «الجديد» first', async () => {
    stored(noAnswerAtNoon);
    expect(await asksFirst((await ask({ userId: 'owner' }))!)).toBe('NEW');
  });

  it('a failed read is today’s pull, and only the kind of failure is logged', async () => {
    stored(noAnswerAtNoon);
    readDeskAgents.mockRejectedValue(new TypeError('secret detail'));
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    expect(await ask()).toBeNull();
    expect(JSON.stringify(warn.mock.calls)).toContain('TypeError');
    expect(JSON.stringify(warn.mock.calls)).not.toContain('secret detail');
    warn.mockRestore();
  });
});
