/**
 * Test support for the dry run (RE5a1) — a small seeded world and the documents that move one bucket. Nothing here is a person: «موظفة تجريبية N», opaque order ids.
 */
import type { EngineDeskAgent } from '../desk';
import { validateRule, type EngineDocument, type Rule } from '../model';
import { DRY_BUCKETS, type DryOrder, type DryPull, type DryWorld } from './world';

export const DAY_START = Date.UTC(2026, 11, 3);
export const HOUR = 3_600_000;
export const at = (hour: number, minute = 0): number => DAY_START + hour * HOUR + minute * 60_000;

export const agent = (id: string, over: Partial<EngineDeskAgent> = {}): EngineDeskAgent => ({
  id, workFrom: 0, workTo: 1439, restDays: [], restToday: false, disabled: false, jobRoleIds: [], shiftsToday: [], attendance: { checkedIn: true, checkedOut: false, firstInAtMs: DAY_START, lastOutAtMs: null }, ...over,
});

export const order = (id: string, over: Partial<DryOrder> = {}): DryOrder => ({
  id, arrivalMs: at(9), promisedAtMs: null, createdAtMs: at(9), bucket: 'NEW', confirmationStatus: 'NEW', source: 'Manual', channelKind: null, productId: 'p1', offerId: null, regionId: null, attempts: 0, value: 10, currency: 'JOD', ...over,
});

export const BASE = { buckets: ['NEW', 'DEFERRED_DUE', 'NO_ANSWER_DUE'], filters: {}, caps: {}, stack: {} } as const;

export function world(over: Partial<DryWorld> & Pick<DryWorld, 'agents' | 'orders' | 'pulls'>): DryWorld {
  return { day: '2026-12-03', timezone: 'UTC', dayStartMs: DAY_START, dayEndMs: DAY_START + 24 * HOUR, baseAt: () => ({ ...BASE, buckets: [...BASE.buckets] }), truncated: { orders: false, pulls: false }, ...over };
}

export function rule(id: string, over: Partial<Rule> & Pick<Rule, 'then'>): Rule {
  const r: Rule = { id, nameAr: `قاعدة ${id}`, enabled: true, locked: false, blend: 'REPLACE', when: { kind: 'SCHEDULE', schedule: { kind: 'RECURRING', weekdays: [] } }, filters: null, limits: {}, end: null, oneOff: false, ...over };
  const checked = validateRule(r);
  if (!checked.ok) throw new Error(`${id}: ${checked.errorAr}`);
  return r;
}

export const document = (rules: Rule[], assigned: string[], enabled = true): EngineDocument => ({
  version: 1, enabled, rules, plans: [], assignments: rules.map((r) => ({ id: `as-${r.id}`, ruleId: r.id, userIds: assigned, roleIds: [] })),
});

export const NOTHING: EngineDocument = { version: 1, enabled: false, rules: [], plans: [], assignments: [] };

export const pull = (agentId: string, hour: number, minute = 0): DryPull => ({ agentId, atMs: at(hour, minute) });

/** A mulberry32 generator: the same seed, the same world. */
export function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const ZERO_BUCKETS = Object.fromEntries(DRY_BUCKETS.map((b) => [b, 0]));
