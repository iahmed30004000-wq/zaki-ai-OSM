import { findEngineConflicts, type EngineConflict } from '@/lib/confirmation-center/rules-engine/conflicts';
import type { EngineDeskAgent } from '@/lib/confirmation-center/rules-engine/desk';
import type { Assignment, EngineDocument, Rule } from '@/lib/confirmation-center/rules-engine/model';
import type { BucketKey } from '@/lib/confirmation-center/rules-engine/registry';
import type { ConflictDesk } from '@/lib/confirmation-center/rules-engine/segments';
import type { CanvasWorld } from './world';

/**
 * TEST SUPPORT (nothing in production reads it): a small desk — four seats, opaque ids, «موظفة تجريبية N» — and a few rules, on a week that starts on a Sunday. No staff name, no customer field.
 */
export const START = '2026-11-29';
export const BASE = { buckets: ['NEW', 'NO_ANSWER_DUE', 'RETURNS'] as BucketKey[], filters: {}, caps: {}, stack: {} };

export const seat = (i: number, over: Partial<EngineDeskAgent> = {}): EngineDeskAgent => ({
  id: `u${i}`,
  workFrom: 540,
  workTo: 1020,
  restDays: [5],
  restToday: false,
  disabled: false,
  jobRoleIds: [i % 2 === 0 ? 'role-b' : 'role-a'],
  shiftsToday: [],
  attendance: { checkedIn: false, checkedOut: false, firstInAtMs: null, lastOutAtMs: null },
  ...over,
});
export const SEATS: EngineDeskAgent[] = [seat(1), seat(2), seat(3), seat(4)];

export const rule = (id: string, over: Partial<Rule> = {}, window: { from: string; to: string } | undefined = { from: '09:00', to: '17:00' }, buckets: BucketKey[] = ['NEW']): Rule => ({
  id,
  nameAr: `قاعدة ${id}`,
  enabled: true,
  locked: false,
  blend: 'REPLACE',
  when: { kind: 'SCHEDULE', schedule: { kind: 'RECURRING', weekdays: [], ...(window && { window }) } },
  filters: null,
  then: [{ action: 'PULL', buckets }],
  limits: {},
  end: null,
  oneOff: false,
  ...over,
});
export const assign = (ruleId: string, userIds: string[], roleIds: string[] = []): Assignment => ({ id: `as-${ruleId}`, ruleId, userIds, roleIds });
export const docOf = (rules: Rule[], assignments: Assignment[]): EngineDocument => ({ version: 1, enabled: true, rules, plans: [], assignments });

/** Three rules over four seats: a morning rule for two, a no-answer rule for two, and a one-off for one. */
export const THREE: EngineDocument = docOf(
  [rule('r1', {}, { from: '09:00', to: '13:00' }), rule('r2', { blend: 'ADD' }, { from: '12:00', to: '15:00' }, ['NO_ANSWER_DUE']), rule('r3', { oneOff: true, end: { count: 30 } }, { from: '10:00', to: '11:00' }, ['RETURNS'])],
  [assign('r1', ['u1', 'u2']), assign('r2', ['u2', 'u3']), assign('r3', ['u1'])],
);

export const WORLD: CanvasWorld = { seats: SEATS, base: BASE, startDate: START, timezone: 'UTC' };

export const DESK: ConflictDesk = { timezone: 'UTC', agents: SEATS.map((s) => ({ ...s, nameAr: `موظفة تجريبية ${s.id.slice(1)}` })) };
/** What the REAL checker says about a document on this desk — the oracle for the red regions. */
export const checkerSays = (document: EngineDocument): EngineConflict[] => findEngineConflicts({ document }, DESK, { ...BASE, pullsPerHour: 10 }, undefined, new Date('2026-11-29T09:00:00Z'));

/** Two one-offs that overlap on one seat: the checker refuses it (ONE_OFFS_OVERLAP). */
export const CLASH: EngineDocument = docOf(
  [rule('r1', {}, { from: '09:00', to: '13:00' }), rule('o1', { oneOff: true, end: { count: 30 }, nameAr: 'عابرة أ' }, { from: '10:00', to: '12:00' }, ['RETURNS']), rule('o2', { oneOff: true, end: { count: 30 }, nameAr: 'عابرة ب' }, { from: '11:00', to: '14:00' }, ['NEW'])],
  [assign('r1', ['u1', 'u2']), assign('o1', ['u2']), assign('o2', ['u2'])],
);
