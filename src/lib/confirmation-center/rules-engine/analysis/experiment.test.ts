import { describe, expect, it } from 'vitest';
import { EMPTY_ENGINE_DOCUMENT, validateEngineDocument, type EngineDocument, type Rule } from '../model';
import { applyChange, applyExperimentChange, type GuardState } from '../guard';
import { NOT_ENOUGH_AR, judgeExperiment, lastDayOf, planExperiment } from './experiment';
import type { HeatOrder } from './heatmap';
import { pullFrom, rule } from '../pull-proof-world';

import type { ConflictAgent } from '../segments';
const agent = (id: string): ConflictAgent => ({ id, nameAr: `موظفة ${id}`, workFrom: 540, workTo: 1020, restDays: [5], restToday: false, disabled: false, jobRoleIds: [], shiftsToday: [], attendance: { checkedIn: false, checkedOut: false, firstInAtMs: null, lastOutAtMs: null } });
const desk = { timezone: 'UTC', agents: [agent('a1'), agent('a2')] };
const base = { buckets: ['NEW' as const, 'NO_ANSWER_DUE' as const], filters: {}, caps: {}, stack: {}, pullsPerHour: 12 };

const A = rule('src-a', { then: [pullFrom(['NO_ANSWER_DUE'])], enabled: false, when: { kind: 'SCHEDULE', schedule: { kind: 'RECURRING', weekdays: [], window: { from: '10:00', to: '14:00' } } } });
const B = rule('src-b', { then: [pullFrom(['NEW'])], enabled: false, when: { kind: 'SCHEDULE', schedule: { kind: 'RECURRING', weekdays: [], window: { from: '10:00', to: '14:00' } } } });
const doc = (over: Partial<EngineDocument> = {}, rules: Rule[] = [A, B], who = ['a1']): EngineDocument => ({
  ...EMPTY_ENGINE_DOCUMENT, enabled: true, rules, assignments: rules.map((r) => ({ id: `as-${r.id}`, ruleId: r.id, userIds: who, roleIds: [] })), ...over,
});
const ask = { id: 't1', nameAr: 'تجربة', ruleAId: 'src-a', ruleBId: 'src-b', startDate: '2026-12-01', days: 6 };
const today = '2026-12-01';

describe('planExperiment', () => {
  it('generates one dated copy per day, A on day 1, B on day 2…, keeping the source’s hours and people, ending by its own date', () => {
    const planned = planExperiment(doc(), ask, today);
    if (!planned.ok) throw new Error(planned.errorAr);
    const { experiment, change } = planned.value;
    expect(experiment).toMatchObject({ status: 'RUNNING', startDate: '2026-12-01', days: 6 });
    expect(lastDayOf(experiment)).toBe('2026-12-06');
    expect(experiment.armRuleIds).toEqual({ a: ['exp-t1-d1-a', 'exp-t1-d3-a', 'exp-t1-d5-a'], b: ['exp-t1-d2-b', 'exp-t1-d4-b', 'exp-t1-d6-b'] });
    const d2 = change.rules.find((r) => r.rule.id === 'exp-t1-d2-b')!;
    expect(d2.rule).toMatchObject({ enabled: true, oneOff: false, then: B.then, when: { kind: 'SCHEDULE', schedule: { kind: 'RANGE', from: '2026-12-02', to: '2026-12-02', window: { from: '10:00', to: '14:00' } } } });
    expect(d2.assignment).toEqual({ userIds: ['a1'], roleIds: [] });
    const asDoc = validateEngineDocument({ ...doc(), rules: [A, B, ...change.rules.map((r) => r.rule)], experiments: [experiment] });
    expect(asDoc.ok).toBe(true);
  });

  it('a source’s weekdays decide which days get a copy (the base works the others)', () => {
    const mondays = rule('src-a', { ...A, when: { kind: 'SCHEDULE', schedule: { kind: 'RECURRING', weekdays: [1, 2] } } } as never);
    const planned = planExperiment(doc({}, [mondays, B]), { ...ask, days: 7 }, today); // 1 Dec is a Tuesday; A's days: Tue (d1), Thu no, Sat no, Mon (d7)
    if (!planned.ok) throw new Error(planned.errorAr);
    expect(planned.value.experiment.armRuleIds.a).toEqual(['exp-t1-d1-a', 'exp-t1-d7-a']);
  });

  it('passes the guard as one judgement and is switched off by a cancel (never deleted)', () => {
    const planned = planExperiment(doc(), ask, today, [5]); // the girl rests on Fridays (5 Dec... 4 Dec 2026 is a Friday): no copy that day
    if (!planned.ok) throw new Error(planned.errorAr);
    expect(planned.value.change.rules).toHaveLength(5);
    const state: GuardState = { document: doc(), context: { desk, base, instant: new Date('2026-12-01T10:00:00Z') } };
    const started = applyExperimentChange(state, planned.value.change);
    expect(started.ok ? [] : started.conflicts.map((c) => c.messageAr)).toEqual([]);
    if (!started.ok) return;
    expect(started.state.document.experiments).toHaveLength(1);
    expect(started.state.document.rules).toHaveLength(2 + 5);
    const stopped = applyExperimentChange(started.state, { kind: 'STOP_EXPERIMENT', experimentId: 't1', status: 'CANCELLED', at: '2026-12-02T00:00:00Z' });
    expect(stopped.ok).toBe(true);
    if (!stopped.ok) return;
    expect(stopped.state.document.rules.filter((r) => r.id.startsWith('exp-') && r.enabled)).toEqual([]);
    expect(stopped.state.document.rules.filter((r) => r.id.startsWith('exp-'))).toHaveLength(5);
    // the guard's ordinary edits still see the generated rules as ordinary rules
    expect(applyChange(started.state, { kind: 'SWITCH_RULE', ruleId: 'exp-t1-d1-a', enabled: false }).ok).toBe(true);
  });

  it('refuses in Arabic: bad days / date, the same rule, unknown, one-off, event, other people, no people, taken id', () => {
    const arabic = /[؀-ۿ]/;
    const oneOff = rule('src-a', { ...A, oneOff: true, end: { durationMinutes: 60 } } as never);
    const event = rule('src-a', { ...A, when: { kind: 'EVENT', event: 'NEW_EMPTY' } } as never);
    const cases: [string, ReturnType<typeof planExperiment>][] = [
      ['days 1', planExperiment(doc(), { ...ask, days: 1 }, today)],
      ['days 29', planExperiment(doc(), { ...ask, days: 29 }, today)],
      ['past', planExperiment(doc(), { ...ask, startDate: '2026-11-30' }, today)],
      ['bad date', planExperiment(doc(), { ...ask, startDate: '2026-13-01' }, today)],
      ['same', planExperiment(doc(), { ...ask, ruleBId: 'src-a' }, today)],
      ['unknown', planExperiment(doc(), { ...ask, ruleBId: 'nope' }, today)],
      ['one-off', planExperiment(doc({}, [oneOff, B]), ask, today)],
      ['event', planExperiment(doc({}, [event, B]), ask, today)],
      ['other people', planExperiment(doc({ assignments: [{ id: 'x', ruleId: 'src-a', userIds: ['a1'], roleIds: [] }, { id: 'y', ruleId: 'src-b', userIds: ['a2'], roleIds: [] }] }), ask, today)],
      ['nobody', planExperiment(doc({ assignments: [] }), ask, today)],
      ['generated', planExperiment(doc({}, [rule('exp-q-d1-a', { ...A } as never), B]), { ...ask, ruleAId: 'exp-q-d1-a' }, today)],
      ['id', planExperiment(doc({ experiments: [{ id: 't1', nameAr: 'x', ruleAId: 'src-a', ruleBId: 'src-b', armRuleIds: { a: [], b: [] }, startDate: today, days: 2, status: 'RUNNING' }] }), ask, today)],
    ];
    for (const [name, result] of cases) {
      expect(result.ok, name).toBe(false);
      if (!result.ok) expect(result.errorAr, name).toMatch(arabic);
    }
  });
});

describe('the model reads old documents as none and refuses a bad record in Arabic', () => {
  it('no `experiments` field → none; a bad record is refused', () => {
    const plain = validateEngineDocument({ version: 1, enabled: false, rules: [], plans: [], assignments: [] });
    expect(plain.ok && plain.value.experiments).toBeUndefined();
    const bad = validateEngineDocument({ version: 1, enabled: false, rules: [], plans: [], assignments: [], experiments: [{ id: 'x', nameAr: 'a', ruleAId: 'a', ruleBId: 'a', armRuleIds: { a: [], b: [] }, startDate: '2026-12-01', days: 3, status: 'RUNNING' }] });
    expect(bad.ok).toBe(false);
    if (!bad.ok) expect(bad.errorAr).toMatch(/[؀-ۿ]/);
    const dangling = validateEngineDocument({ version: 1, enabled: false, rules: [], plans: [], assignments: [], experiments: [{ id: 'x', nameAr: 'a', ruleAId: 'a', ruleBId: 'b', armRuleIds: { a: ['zz'], b: [] }, startDate: '2026-12-01', days: 3, status: 'RUNNING' }] });
    expect(dangling.ok).toBe(false);
  });
});

describe('judgeExperiment', () => {
  const exp = { id: 't1', nameAr: 'تجربة', ruleAId: 'src-a', ruleBId: 'src-b', armRuleIds: { a: ['exp-t1-d1-a'], b: ['exp-t1-d2-b'] }, startDate: '2026-12-01', days: 2, status: 'RUNNING' as const };
  let seq = 0;
  const arm = (ruleId: string, n: number, ok: number): HeatOrder[] =>
    Array.from({ length: n }, (_, i) => ({ orderId: `o${seq++}`, agentId: 'A', pulledAtMs: 0, hour: 10, weekday: 2, dayKey: '2026-12-01', bucket: 'NEW' as const, source: 'WEB', productId: null, reached: i < ok, confirmed: i < ok, delivery: 'NONE' as const, firstCallMinutes: 3, rules: [ruleId] }));
  const name = (id: string) => `قاعدة ${id}`;

  it('names no one before the last day has passed, however big the sample', () => {
    const v = judgeExperiment(exp, [...arm('exp-t1-d1-a', 60, 40), ...arm('exp-t1-d2-b', 60, 20)], '2026-12-02', name);
    expect(v).toMatchObject({ state: 'WAITING', winner: null, daysLeft: 1 });
    expect(v.verdictAr).toContain(NOT_ENOUGH_AR);
  });
  it('names no one when an arm has under 30 orders, and says the sizes', () => {
    const v = judgeExperiment(exp, [...arm('exp-t1-d1-a', 60, 40), ...arm('exp-t1-d2-b', 29, 29)], '2026-12-03', name);
    expect(v).toMatchObject({ state: 'WAITING', winner: null, a: { orders: 60, enough: true }, b: { orders: 29, enough: false } });
    expect(v.verdictAr).toContain(NOT_ENOUGH_AR);
    expect(v.verdictAr).toContain('عيّنة صغيرة');
  });
  it('names the winner with its figure, formula and sample sizes once the days passed and both arms ≥ 30', () => {
    const v = judgeExperiment(exp, [...arm('exp-t1-d1-a', 40, 20), ...arm('exp-t1-d2-b', 40, 30)], '2026-12-03', name);
    expect(v).toMatchObject({ state: 'DONE', winner: 'B', daysLeft: 0 });
    expect(v.verdictAr).toBe('الفايزة: قاعدة src-b (75%) على قاعدة src-a (50%) — فرق 25 نقطة، على 40 و40 طلب.');
    expect(v.ruleAr).toContain('÷');
    expect(v.rows.find((r) => r.key === 'confirmed')?.a.ruleAr).toContain('÷');
  });
  it('equal arms name no winner; orders both arms dealt count for neither; a cancelled one never judges; the order of the orders does not matter', () => {
    const equal = [...arm('exp-t1-d1-a', 30, 15), ...arm('exp-t1-d2-b', 30, 15)];
    expect(judgeExperiment(exp, equal, '2026-12-03', name)).toMatchObject({ state: 'DONE', winner: 'TIE' });
    const shared = arm('x', 5, 5).map((o) => ({ ...o, rules: ['exp-t1-d1-a', 'exp-t1-d2-b'] }));
    expect(judgeExperiment(exp, [...equal, ...shared], '2026-12-03', name).a.orders).toBe(30);
    expect(judgeExperiment({ ...exp, status: 'CANCELLED' }, equal, '2026-12-03', name)).toMatchObject({ state: 'WAITING', winner: null });
    expect(judgeExperiment(exp, [...equal].reverse(), '2026-12-03', name)).toEqual(judgeExperiment(exp, equal, '2026-12-03', name));
  });
});
