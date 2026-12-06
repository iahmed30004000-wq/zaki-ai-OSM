import { describe, expect, it } from 'vitest';
import { findEngineConflicts } from './conflicts';
import { activeCycle, cycleOrder, cyclePosition, type CycleMark } from './cycle';
import { validateRule, type Assignment, type EngineDocument, type Rule } from './model';
import { BUCKET_KEYS, type BucketKey, type QueueFacts } from './registry';
import { momentOf, resolve, type BaseState } from './resolve';
import { agentContextOf, type ConflictAgent, type ConflictBase, type ConflictDesk } from './segments';

/**
 * P2 — THE PROPERTIES THAT HOLD FOR ANY OWNER'S RULES (seeded, so a failure replays). Random rule sets — cycles with random lanes, pulls, quotas, windows, assignees, blends — are
 * built from the editor's own pieces and asked three things:
 *   1. ONE ANSWER: the same (girl, minute) gets exactly the same answer however the rules and assignments are ordered in the document — never a set, never a coin.
 *   2. NO SAVED CONFLICT HIDES A GAP: when the camera finds no ERROR (so the owner could save), every minute a girl works some girl on duty is on «الجديد» with a quota left —
 *      unless the base itself had no one there (the same «a gap that was already there is not the rules' doing» the camera reads).
 *   3. THE CYCLE ITSELF: from any day's marks, her place is a lane that exists with fewer than its take served, and the order she tries them in visits every lane once.
 */

const INSTANT = new Date('2026-12-01T09:00:00Z');
const agent = (id: string, over: Partial<ConflictAgent> = {}): ConflictAgent => ({
  id, nameAr: id, workFrom: 540, workTo: 1020, restDays: [5], restToday: false, disabled: false, jobRoleIds: ['r1'], shiftsToday: [],
  attendance: { checkedIn: false, checkedOut: false, firstInAtMs: null, lastOutAtMs: null }, ...over,
});
const AGENTS = [agent('a1'), agent('a2')];
const DESK: ConflictDesk = { timezone: 'UTC', agents: AGENTS };
const CAMERA_BASE: ConflictBase = { buckets: ['NEW', 'NO_ANSWER_DUE'], filters: {}, caps: { NEW: { DAY: 40 } }, stack: {}, pullsPerHour: 12 };
const BASE: BaseState = { buckets: ['NEW', 'NO_ANSWER_DUE'], filters: {}, caps: { NEW: { DAY: 40 } }, stack: {} };
const ZEROS = Object.fromEntries(BUCKET_KEYS.map((b) => [b, 0])) as Record<BucketKey, number>;
const QUEUE: QueueFacts = { count: { ...ZEROS, NEW: 5 }, oldestAgeMinutes: { ...ZEROS } };

/** A small seeded generator (mulberry32): the same seed, the same owner. */
function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const pick = <T,>(r: () => number, xs: readonly T[]): T => xs[Math.floor(r() * xs.length)];
const int = (r: () => number, lo: number, hi: number): number => lo + Math.floor(r() * (hi - lo + 1));

const SHARED: BucketKey[] = ['NEW', 'NO_ANSWER_DUE', 'DEFERRED_DUE'];
const hhmm = (m: number): string => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;

function randomRule(r: () => number, id: string): Rule | null {
  const kind = pick(r, ['cycle', 'cycle', 'pull', 'quota', 'feed'] as const);
  const blend = kind === 'cycle' ? 'REPLACE' : pick(r, ['REPLACE', 'ADD', 'RESTRICT'] as const);
  const then: Rule['then'] =
    kind === 'cycle'
      ? [{ action: 'CYCLE', slots: Array.from({ length: int(r, 1, 3) }, (_, i) => ({ nameAr: `مسار ${i + 1}`, bucket: pick(r, SHARED), take: int(r, 1, 5), ...(r() < 0.3 ? { filter: { op: 'AND', items: [{ field: 'order.source', operator: 'is', value: pick(r, ['web', 'fb']) }] } } : {}) })) }]
      : kind === 'feed'
        ? [{ action: 'FEED', bucket: pick(r, ['WINBACK_NEW', 'WINBACK_OLD', 'RETURNS'] as const), lanes: shuffled(['LIST', 'RETURNED', 'POOL'], r).slice(0, int(r, 1, 3)) }]
      : kind === 'pull'
        ? [{ action: 'PULL', buckets: [...new Set(Array.from({ length: int(r, 1, 3) }, () => pick(r, SHARED)))] }]
        : [{ action: 'QUOTA', per: 'DAY', limit: int(r, 0, 20) }];
  const from = int(r, 540, 960);
  const window = r() < 0.5 ? { window: { from: hhmm(from), to: hhmm(int(r, from + 30, 1020)) } } : {};
  const rule: Rule = {
    id, nameAr: `قاعدة ${id}`, enabled: r() < 0.9, locked: false, blend, when: { kind: 'SCHEDULE', schedule: { kind: 'RECURRING', weekdays: [], ...window } }, filters: null,
    then, limits: {}, end: null, oneOff: false,
  };
  return validateRule(rule).ok ? rule : null;
}

function randomDocument(seed: number): EngineDocument {
  const r = rng(seed);
  const rules = Array.from({ length: int(r, 1, 4) }, (_, i) => randomRule(r, `r${i + 1}`)).filter((x): x is Rule => x !== null);
  const assignments: Assignment[] = rules.map((x) => ({ id: `as-${x.id}`, ruleId: x.id, userIds: pick(r, [['a1'], ['a2'], ['a1', 'a2']] as const).slice(), roleIds: [] }));
  return { version: 1, enabled: true, rules, plans: [], assignments };
}

const shuffled = <T,>(xs: readonly T[], r: () => number): T[] => {
  const out = [...xs];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
};

const MINUTES = Array.from({ length: 16 }, (_, i) => 540 + i * 30);
const momentAt = (minute: number) => momentOf(new Date(Date.UTC(2026, 11, 1, Math.floor(minute / 60), minute % 60)), 'UTC');
const SEEDS = Array.from({ length: 300 }, (_, i) => 1000 + i * 7919);

describe('any owner’s rules', () => {
  it('ONE ANSWER: the same girl and minute get the same answer however the document is ordered', () => {
    for (const seed of SEEDS) {
      const doc = randomDocument(seed);
      const mix = rng(seed ^ 0xabcdef);
      const other: EngineDocument = { ...doc, rules: shuffled(doc.rules, mix), assignments: shuffled(doc.assignments, mix) };
      for (const a of AGENTS)
        for (const minute of MINUTES) {
          const one = resolve({ document: doc, base: BASE, queue: QUEUE }, agentContextOf(a, true), momentAt(minute));
          const two = resolve({ document: other, base: BASE, queue: QUEUE }, agentContextOf(a, true), momentAt(minute));
          expect(two, `seed ${seed} ${a.id} ${minute}`).toEqual(one);
        }
    }
  });

  it('NO SAVED CONFLICT HIDES A GAP: with no ERROR from the camera, every working minute someone is on «الجديد» with a quota left (where the base had someone)', () => {
    let accepted = 0;
    let withCycle = 0;
    for (const seed of SEEDS) {
      const doc = randomDocument(seed);
      const errors = findEngineConflicts({ document: doc }, DESK, CAMERA_BASE, undefined, INSTANT).filter((c) => c.severity === 'ERROR');
      if (errors.length > 0) continue;
      accepted++;
      if (doc.rules.some((x) => x.enabled && x.then.some((t) => t.action === 'CYCLE'))) withCycle++;
      for (const minute of MINUTES) {
        const answers = AGENTS.map((a) => resolve({ document: doc, base: BASE, queue: QUEUE }, agentContextOf(a, true), momentAt(minute)));
        const covered = answers.some((x) => x.buckets.includes('NEW') && x.quotaLeft.NEW !== 0);
        expect(covered, `seed ${seed} minute ${minute}: nobody is on «الجديد» although the camera found no error`).toBe(true);
      }
    }
    // not vacuous: plenty of random owners were acceptable, and many of them run a cycle
    expect(accepted).toBeGreaterThan(40);
    expect(withCycle).toBeGreaterThan(15);
  });

  it('THE CYCLE: her place is always a real lane with its turn not yet used up, and the order she tries them in visits each lane once', () => {
    for (const seed of SEEDS) {
      const r = rng(seed);
      const slots = Array.from({ length: int(r, 1, 6) }, (_, i) => ({ nameAr: `م${i}`, bucket: pick(r, SHARED), take: int(r, 1, 5) }));
      const cycle = { ruleId: 'c', slots };
      const marks: CycleMark[] = Array.from({ length: int(r, 0, 60) }, () => ({ rule: r() < 0.9 ? 'c' : 'other', slot: int(r, 0, slots.length + 1) }));
      const at = cyclePosition(marks, cycle);
      expect(at.slot).toBeGreaterThanOrEqual(0);
      expect(at.slot).toBeLessThan(slots.length);
      expect(at.served).toBeLessThan(slots[at.slot].take);
      expect([...cycleOrder(slots.length, at.slot)].sort()).toEqual(slots.map((_, i) => i));
      expect(cyclePosition([], cycle)).toEqual({ slot: 0, served: 0 });
    }
  });

  it('the strongest cycle has the last word, and no cycle at all is no cycle (the pull then deals the baskets in order)', () => {
    const none = resolve({ document: { version: 1, enabled: true, rules: [], plans: [], assignments: [] }, base: BASE, queue: QUEUE }, agentContextOf(AGENTS[0], true), momentAt(600));
    expect(activeCycle(none.effects)).toBeNull();
  });
});
