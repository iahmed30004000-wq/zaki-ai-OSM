import type { EngineDeskAgent } from '@/lib/confirmation-center/rules-engine/desk';
import { validateRule, type Assignment, type EngineDocument, type Plan, type Rule } from '@/lib/confirmation-center/rules-engine/model';
import type { BucketKey, QueueFacts } from '@/lib/confirmation-center/rules-engine/registry';
import type { BaseState, RuleRun } from '@/lib/confirmation-center/rules-engine/resolve';
import { NEUTRAL_QUEUE } from '@/lib/confirmation-center/rules-engine/segments';

/**
 * A SEEDED WORLD FOR THE PRO-EDITOR GEOMETRY TESTS (RE4b). Test support only — no screen reads it. The same seed gives the same world (mulberry32, as `gate.test.ts`), and a
 * failing property prints its seed, so any failure replays. Ids are opaque (`u0`, `role-a`, `r7`); there is no name in it.
 */

export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface Rng {
  next: () => number;
  int: (n: number) => number;
  chance: (p: number) => boolean;
  pick: <T>(xs: readonly T[]) => T;
  subset: <T>(xs: readonly T[], min?: number) => T[];
}
export function rngOf(seed: number): Rng {
  const next = mulberry32(seed);
  const int = (n: number) => Math.floor(next() * n);
  const pick = <T,>(xs: readonly T[]): T => xs[int(xs.length)];
  const subset = <T,>(xs: readonly T[], min = 0): T[] => {
    const out = xs.filter(() => next() < 0.5);
    return out.length >= min ? out : [pick(xs)];
  };
  return { next, int, chance: (p) => next() < p, pick, subset };
}

/** A Tuesday, in UTC: the day every seeded world is laid out for. */
export const WORLD_DATE = '2026-12-01';
export const WORLD_DAY_START_MS = Date.parse(`${WORLD_DATE}T00:00:00Z`);
const DATES = ['2026-11-30', WORLD_DATE, WORLD_DATE, '2026-12-02', '2026-12-03'];
const hhmm = (m: number): string => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
const BUCKETS: readonly BucketKey[] = ['NEW', 'DEFERRED_DUE', 'NO_ANSWER_DUE', 'WINBACK_NEW', 'RETURNS'];

export interface World {
  seed: number;
  document: EngineDocument;
  seats: EngineDeskAgent[];
  base: BaseState & { boundaries?: readonly number[] };
  queue: QueueFacts;
  runs: Record<string, RuleRun>;
  date: string;
  dayStartMs: number;
}

export function genSeat(r: Rng, i: number): EngineDeskAgent {
  const overnight = r.chance(0.12);
  const workFrom = overnight ? 1200 + 30 * r.int(4) : 360 + 30 * r.int(9);
  const workTo = overnight ? 60 + 30 * r.int(6) : Math.min(1380, workFrom + 360 + 30 * r.int(9));
  return {
    id: `u${i}`,
    workFrom,
    workTo,
    restDays: r.chance(0.7) ? r.subset([0, 1, 2, 3, 4, 5, 6]).slice(0, 2) : [],
    restToday: false,
    disabled: r.chance(0.08),
    jobRoleIds: [r.pick(['role-a', 'role-b', 'role-c'])],
    shiftsToday: [],
    attendance: { checkedIn: false, checkedOut: false, firstInAtMs: null, lastOutAtMs: null },
  };
}

export function genRule(r: Rng, i: number, runs: Record<string, RuleRun>): Rule {
  const blend = r.pick(['REPLACE', 'REPLACE', 'ADD', 'RESTRICT', 'ORDER'] as const);
  const window = r.chance(0.6) ? { from: hhmm(5 * r.int(150)), to: hhmm(5 * r.int(288)) } : undefined;
  const weekdays = r.chance(0.5) ? r.subset([0, 1, 2, 3, 4, 5, 6]) : [];
  const kind = r.int(12);
  const date = r.pick(DATES);
  const oneOff = r.chance(0.18) && kind < 6;
  const when: Rule['when'] =
    kind < 3 ? { kind: 'SCHEDULE', schedule: { kind: 'RECURRING', weekdays, ...(window && { window }) } }
    : kind < 6 ? { kind: 'SCHEDULE', schedule: { kind: 'ONCE', date, ...(r.chance(0.4) && { at: hhmm(10 * r.int(100)) }) } }
    : kind < 8 ? { kind: 'SCHEDULE', schedule: { kind: 'RANGE', from: '2026-11-29', to: r.pick(['2026-12-01', '2026-12-04']), ...(window && { window }) } }
    : kind < 9 ? { kind: 'SCHEDULE', schedule: { kind: 'RELATIVE', unit: 'DAY', offset: r.pick([0, 1]), ...(r.chance(0.5) && { at: hhmm(15 * r.int(90)) }) } }
    : kind < 11 ? { kind: 'EVENT', event: r.pick(['SHIFT_START', 'SHIFT_END', 'NEW_EMPTY', 'QUEUE_OVER']), ...(r.chance(0.3) && { threshold: 2 }) }
    : { kind: 'SCHEDULE', schedule: { kind: 'RECURRING', weekdays: [] } };
  if (when.kind === 'EVENT' && when.event === 'QUEUE_OVER' && when.threshold === undefined) when.threshold = 1;
  if (when.kind === 'SCHEDULE' && when.schedule.kind === 'RELATIVE') runs[`r${i}`] = { ...runs[`r${i}`], anchorDate: WORLD_DATE };
  const buckets = r.subset(BUCKETS, 1);
  const then: Rule['then'] = [{ action: 'PULL', buckets, ...(r.chance(0.3) && { stack: { none: false, pieces: [{ piece: 'SOURCE_RANK', on: true, params: { ranking: ['web', 'fb'] } }] } }) }];
  if (blend !== 'ORDER' && r.chance(0.25)) then.push({ action: 'QUOTA', ...(r.chance(0.5) && { bucket: r.pick(buckets) }), per: r.pick(['DAY', 'HOUR', 'RUN'] as const), limit: r.pick([0, 3, 10, 60]) });
  const limits: Rule['limits'] = {};
  if (blend !== 'ORDER' && r.chance(0.5)) limits.perDay = r.chance(0.2) ? 0 : r.pick([5, 8, 20, 150]);
  // a rule that reads the clock (hour) moves at the whole hour; one that reads only the order never moves the layer
  const filters = r.chance(0.2) ? { op: 'AND' as const, items: [{ field: 'time.hour', operator: 'gte', value: 6 + r.int(14) }] } : r.chance(0.15) ? { op: 'AND' as const, items: [{ field: 'order.source', operator: 'is', value: 'web' }] } : null;
  let end: Rule['end'] = null;
  if (oneOff) end = r.chance(0.5) ? { at: when.kind === 'SCHEDULE' && when.schedule.kind === 'ONCE' ? when.schedule.date : date } : r.chance(0.5) ? { durationMinutes: 30 * (1 + r.int(30)) } : { until: { op: 'AND', items: [{ field: 'time.hour', operator: 'gte', value: 12 + r.int(8) }] } };
  if (end?.durationMinutes !== undefined) runs[`r${i}`] = { ...runs[`r${i}`], startedAtMs: WORLD_DAY_START_MS + 5 * r.int(240) * 60_000 };
  return {
    id: `r${i}`,
    nameAr: `قاعدة ${i}`,
    enabled: r.chance(0.92),
    locked: r.chance(0.05),
    blend,
    when,
    filters,
    then,
    limits,
    end,
    oneOff,
  };
}

/** `size` pins the counts (the benchmark's 50 rules and 20 seats); without it the world is small and random. */
export function seededWorld(seed: number, size?: { rules: number; seats: number }): World {
  const r = rngOf(seed);
  const seats = Array.from({ length: size?.seats ?? 2 + r.int(6) }, (_, i) => genSeat(r, i));
  const runs: Record<string, RuleRun> = {};
  const total = size?.rules ?? 2 + r.int(9);
  const rules = Array.from({ length: total }, (_, i) => genRule(r, i, runs)).filter((x) => validateRule(x).ok);
  const roleOf = () => r.pick(['role-a', 'role-b', 'role-c']);
  const assignments = rules.map((x): Assignment =>
    r.chance(0.65)
      ? { id: `as-${x.id}`, ruleId: x.id, userIds: r.subset(seats.map((a) => a.id), 1).slice(0, 3), roleIds: [] }
      : r.chance(0.9)
        ? { id: `as-${x.id}`, ruleId: x.id, userIds: [], roleIds: [roleOf()] }
        : { id: `as-${x.id}`, ruleId: x.id, userIds: [], roleIds: ['role-nobody'] }
  );
  const plans: Plan[] = Array.from({ length: r.int(3) }, (_, i) => ({ id: `p${i}`, nameAr: `خطة ${i}`, enabled: r.chance(0.7), ruleIds: r.subset(rules.map((x) => x.id)) }));
  const queue: QueueFacts = r.chance(0.8) ? NEUTRAL_QUEUE : { count: { ...NEUTRAL_QUEUE.count, NEW: 0 }, oldestAgeMinutes: NEUTRAL_QUEUE.oldestAgeMinutes };
  return {
    seed,
    document: { version: 1, enabled: r.chance(0.95), rules, plans, assignments },
    seats,
    base: { buckets: ['NEW', 'DEFERRED_DUE', 'NO_ANSWER_DUE'], filters: {}, caps: { NEW: { DAY: 40 } }, stack: {}, boundaries: r.chance(0.3) ? [600, 780] : [] },
    queue,
    runs,
    date: WORLD_DATE,
    dayStartMs: WORLD_DAY_START_MS,
  };
}

/** The same world with every array of the document in the opposite order — a layout must not care. */
export function reversed(w: World): World {
  const d = w.document;
  return { ...w, document: { ...d, rules: [...d.rules].reverse(), assignments: [...d.assignments].reverse(), plans: [...d.plans].reverse().map((p) => ({ ...p, ruleIds: [...p.ruleIds] })) } };
}
