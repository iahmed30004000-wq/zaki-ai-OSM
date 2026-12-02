import { findEngineConflicts, type EngineConflict } from '@/lib/confirmation-center/rules-engine/conflicts';
import type { EngineChange, GuardState } from '@/lib/confirmation-center/rules-engine/guard';
import { validateRule, type EngineDocument, type Plan, type Rule } from '@/lib/confirmation-center/rules-engine/model';
import type { BucketKey } from '@/lib/confirmation-center/rules-engine/registry';
import type { ConflictAgent, ConflictBase, ConflictDesk } from '@/lib/confirmation-center/rules-engine/segments';

/**
 * THE WORLD THE PROPERTY TESTS OF THE EDITOR'S MODEL RUN IN — test support only (nothing in production reads it).
 * A seeded generator (mulberry32, the same one the conflict gate uses; the seed is printed on failure, so any failure replays), a small desk, and a random
 * ENGINE CHANGE: save, edit, remove, switch, assign, plan — the same moves the editor will make. Ids and engine nouns only: no customer field exists here.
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
}
export const rngOf = (seed: number): Rng => {
  const next = mulberry32(seed);
  const int = (n: number) => Math.floor(next() * n);
  return { next, int, chance: (p) => next() < p, pick: <T,>(xs: readonly T[]): T => xs[int(xs.length)] };
};

export const INSTANT = new Date('2026-12-01T09:00:00Z');
export const DATES = ['2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05'];
export const BASE: ConflictBase = { buckets: ['NEW', 'NO_ANSWER_DUE', 'RETURNS'], filters: {}, caps: { NEW: { DAY: 40 } }, stack: {}, pullsPerHour: 10 };
export const EMPTY_DOC: EngineDocument = { version: 1, enabled: true, rules: [], plans: [], assignments: [] };

const hhmm = (m: number): string => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
const agent = (id: string, workFrom: number, workTo: number, restDays: number[]): ConflictAgent => ({
  id,
  nameAr: `موظفة ${id}`,
  workFrom,
  workTo,
  restDays,
  restToday: false,
  disabled: false,
  jobRoleIds: [],
  shiftsToday: [],
  attendance: { checkedIn: false, checkedOut: false, firstInAtMs: null, lastOutAtMs: null },
});
export const DESK: ConflictDesk = { timezone: 'UTC', agents: [agent('a1', 540, 1020, [5]), agent('a2', 540, 1020, [5]), agent('a3', 600, 1080, [6])] };
export const AGENT_IDS = DESK.agents.map((a) => a.id);

export const guardOf = (document: EngineDocument = EMPTY_DOC, check?: typeof findEngineConflicts): GuardState => ({ document, context: { desk: DESK, base: BASE, instant: INSTANT, check } });

/** The REAL checker's ERRORs on a state — the oracle, not the thing under test. */
export const errorsOf = (s: Pick<GuardState, 'document' | 'pending'>): EngineConflict[] =>
  findEngineConflicts({ document: s.document, pending: s.pending }, DESK, BASE, undefined, INSTANT).filter((c) => c.severity === 'ERROR');

export function genRule(r: Rng, id: string): Rule {
  const blend = r.pick(['REPLACE', 'REPLACE', 'ADD', 'RESTRICT', 'ORDER'] as const);
  const from = 420 + 30 * r.int(16);
  const window = r.chance(0.7) ? { from: hhmm(from), to: hhmm(from + 60 + 30 * r.int(8)) } : undefined;
  const weekdays = r.chance(0.5) ? [r.int(7), r.int(7)].filter((d, i, all) => all.indexOf(d) === i) : [];
  const when: Rule['when'] = r.chance(0.8)
    ? { kind: 'SCHEDULE', schedule: { kind: 'RECURRING', weekdays, ...(window && { window }) } }
    : { kind: 'SCHEDULE', schedule: { kind: 'ONCE', date: r.pick(DATES.slice(1)), ...(r.chance(0.3) && { at: hhmm(600) }) } };
  const buckets = [r.pick(['NEW', 'NO_ANSWER_DUE', 'RETURNS'] as BucketKey[])];
  const limits: Rule['limits'] = blend !== 'ORDER' && r.chance(0.5) ? { perDay: r.chance(0.15) ? 0 : r.pick([5, 8, 20, 150]) } : {};
  return { id, nameAr: `قاعدة ${id}`, enabled: r.chance(0.9), locked: r.chance(0.05), blend, when, filters: null, then: [{ action: 'PULL', buckets }], limits, end: null, oneOff: false };
}

export const genWho = (r: Rng): { userIds: string[]; roleIds: string[] } => ({ userIds: [r.pick(AGENT_IDS), ...(r.chance(0.3) ? [r.pick(AGENT_IDS)] : [])].filter((x, i, a) => a.indexOf(x) === i), roleIds: [] });

/** One random change over a document: it may be refused by the guard, and that is part of the test. */
export function genChange(r: Rng, state: GuardState, serial: number): EngineChange {
  const { rules, plans } = state.document;
  const roll = r.int(100);
  const target = rules.length > 0 ? r.pick(rules) : undefined;
  if (!target || roll < 28) {
    const rule = genRule(r, `g${serial}`);
    if (!validateRule(rule).ok) return { kind: 'SWITCH_PLAN', planId: 'none' };
    return { kind: 'SAVE_RULE', rule, assignment: genWho(r) };
  }
  if (roll < 48) return { kind: 'EDIT_RULE', ruleId: target.id, patch: { nameAr: `${target.nameAr}.` } };
  if (roll < 60) return { kind: 'EDIT_RULE', ruleId: target.id, patch: { limits: { ...target.limits, perDay: r.pick([5, 8, 20, 150]) } } };
  if (roll < 70) return { kind: 'SWITCH_RULE', ruleId: target.id, enabled: r.chance(0.5) };
  if (roll < 78) return { kind: 'ASSIGN', ruleId: target.id, ...genWho(r) };
  if (roll < 84) return { kind: 'REMOVE_RULE', ruleId: target.id };
  if (roll < 92) {
    const plan: Plan = { id: `p${r.int(2)}`, nameAr: 'خطة', enabled: r.chance(0.5), ruleIds: rules.filter(() => r.chance(0.5)).map((x) => x.id) };
    return { kind: 'SET_PLAN', plan };
  }
  return plans.length > 0 ? { kind: 'SWITCH_PLAN', planId: r.pick(plans).id } : { kind: 'SWITCH_RULE', ruleId: target.id, enabled: true };
}
