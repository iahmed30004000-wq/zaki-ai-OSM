import { describe, expect, it } from 'vitest';
import { applyChange, choiceBlocked, wouldConflict, type GuardState } from './guard';
import { validateRule, type EngineDocument, type Rule } from './model';
import type { ConflictAgent, ConflictBase } from './segments';

const agent = (id: string, nameAr: string): ConflictAgent => ({ id, nameAr, workFrom: 540, workTo: 1020, restDays: [5], restToday: false, disabled: false, jobRoleIds: [], shiftsToday: [], attendance: { checkedIn: false, checkedOut: false, firstInAtMs: null, lastOutAtMs: null } });
const BASE: ConflictBase = { buckets: ['NEW', 'NO_ANSWER_DUE'], filters: {}, caps: {}, stack: {}, pullsPerHour: 12 };
const rule = (id: string, over: Partial<Rule> = {}): Rule => {
  const r: Rule = { id, nameAr: `قاعدة ${id}`, enabled: true, locked: false, blend: 'REPLACE', when: { kind: 'SCHEDULE', schedule: { kind: 'RECURRING', weekdays: [], window: { from: '10:00', to: '12:00' } } }, filters: null, then: [{ action: 'PULL', buckets: ['NEW', 'NO_ANSWER_DUE'] }], limits: {}, end: null, oneOff: false, ...over };
  const ok = validateRule(r);
  if (!ok.ok) throw new Error(ok.errorAr);
  return r;
};
const EMPTY: EngineDocument = { version: 1, enabled: true, rules: [], plans: [], assignments: [] };
const state = (document: EngineDocument = EMPTY, over: Partial<GuardState> = {}): GuardState => ({
  document,
  context: { desk: { timezone: 'UTC', agents: [agent('a1', 'موظفة X'), agent('a2', 'موظفة Y')] }, base: BASE, instant: new Date('2026-12-01T09:00:00Z') },
  ...over,
});
const WHO = { userIds: ['a1'], roleIds: [] };
const pullNew = (limits: Rule['limits'] = {}) => ({ limits, then: [{ action: 'PULL', buckets: ['NEW'] }] });

describe('applyChange — the only door', () => {
  it('a clean save produces the state (with the warnings it carries)', () => {
    const r = applyChange(state(), { kind: 'SAVE_RULE', rule: rule('r1', pullNew({ perDay: 500 })), assignment: WHO });
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.state.document.rules.map((x) => x.id)).toEqual(['r1']);
      expect(r.warnings.map((w) => w.code)).toContain('QUOTA_OVER_CAPACITY');
    }
  });
  it('an ERROR refuses it and says why, in one sentence naming both sides', () => {
    const s = applyChange(state(), { kind: 'SAVE_RULE', rule: rule('r1', pullNew({ perDay: 5 })), assignment: WHO });
    if (!s.ok) throw new Error('setup');
    const r = applyChange(s.state, { kind: 'SAVE_RULE', rule: rule('r2', pullNew({ perDay: 8 })), assignment: WHO });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.conflicts[0].messageAr).toMatch(/موظفة X.*قاعدة r1.*قاعدة r2|موظفة X.*قاعدة r2.*قاعدة r1/);
  });
  it('an invalid rule is refused with its own sentence', () => {
    const bad = { ...rule('r1'), then: [] } as Rule;
    const r = applyChange(state(), { kind: 'SAVE_RULE', rule: bad, assignment: WHO });
    expect(r.ok).toBe(false);
  });
  it('«عابرة» for the past is refused; scheduled goes to pending and is judged with the rest', () => {
    const past = rule('o1', { oneOff: true, when: { kind: 'SCHEDULE', schedule: { kind: 'ONCE', date: '2026-11-30' } }, end: { at: '2026-11-30' } });
    const r = applyChange(state(), { kind: 'SAVE_RULE', rule: past, assignment: WHO });
    expect(!r.ok && r.conflicts[0].code).toBe('PAST_DATE');
    const saved = applyChange(state(), { kind: 'SAVE_RULE', rule: rule('r1', pullNew({ perDay: 5 })), assignment: WHO });
    if (!saved.ok) throw new Error('setup');
    const sched = applyChange(saved.state, { kind: 'SAVE_RULE', rule: rule('r2', pullNew({ perDay: 8 })), assignment: WHO, scheduled: true });
    expect(sched.ok).toBe(false);
    const fine = applyChange(saved.state, { kind: 'SAVE_RULE', rule: rule('r2', { ...pullNew({ perDay: 5 }), when: { kind: 'SCHEDULE', schedule: { kind: 'ONCE', date: '2026-12-03' } } }), assignment: WHO, scheduled: true });
    expect(fine.ok && fine.state.pending?.rules.map((x) => x.id)).toEqual(['r2']);
  });
  it('a state that already has an old conflict can still be repaired, but nothing new can be added', () => {
    const broken: EngineDocument = { ...EMPTY, rules: [rule('r1', { when: { kind: 'SCHEDULE', schedule: { kind: 'RECURRING', weekdays: [], window: { from: '18:00', to: '20:00' } } } })], assignments: [{ id: 'x', ruleId: 'r1', userIds: ['a1'], roleIds: [] }] };
    const s = state(broken);
    expect(applyChange(s, { kind: 'SWITCH_RULE', ruleId: 'r1', enabled: false }).ok).toBe(true);
    expect(applyChange(s, { kind: 'REMOVE_RULE', ruleId: 'r1' }).ok).toBe(true);
    expect(applyChange(s, { kind: 'SAVE_RULE', rule: rule('r2', { when: { kind: 'SCHEDULE', schedule: { kind: 'RECURRING', weekdays: [], window: { from: '19:00', to: '20:00' } } } }), assignment: WHO }).ok).toBe(false);
  });
  it('undo / «رجّع» / a version restore must come back clean: a refused version is not restored', () => {
    const badDoc: EngineDocument = { ...EMPTY, rules: [rule('r1', { when: { kind: 'SCHEDULE', schedule: { kind: 'RECURRING', weekdays: [5] } } })], assignments: [{ id: 'x', ruleId: 'r1', userIds: ['a1'], roleIds: [] }] };
    const r = applyChange(state(), { kind: 'RESTORE', document: badDoc });
    expect(!r.ok && r.conflicts.map((c) => c.code)).toContain('WINDOW_ON_REST_DAY');
    expect(applyChange(state(badDoc), { kind: 'RESTORE', document: EMPTY }).ok).toBe(true);
  });
  it('a plan switch that would produce a conflict is refused; one that does not is allowed', () => {
    const closes = rule('r1', pullNew({ perDay: 0 }));
    const harmless = rule('r2', { limits: { perDay: 5 } });
    const doc: EngineDocument = {
      ...EMPTY,
      rules: [closes, harmless],
      assignments: [{ id: 'x', ruleId: 'r1', userIds: ['a1', 'a2'], roleIds: [] }, { id: 'y', ruleId: 'r2', userIds: ['a1', 'a2'], roleIds: [] }],
      plans: [{ id: 'p1', nameAr: 'خطة ١', enabled: false, ruleIds: ['r1'] }, { id: 'p2', nameAr: 'خطة ٢', enabled: false, ruleIds: ['r2'] }],
    };
    const bad = applyChange(state(doc), { kind: 'SWITCH_PLAN', planId: 'p1' });
    expect(!bad.ok && bad.conflicts.map((c) => c.code)).toContain('COVERAGE_GAP');
    const good = applyChange(state(doc), { kind: 'SWITCH_PLAN', planId: 'p2' });
    expect(good.ok && good.state.document.plans.map((p) => p.enabled)).toEqual([false, true]);
  });
});

describe('wouldConflict — a drop, asked before it is made', () => {
  const doc = (): GuardState => {
    const r = applyChange(state(), { kind: 'SAVE_RULE', rule: rule('r1', pullNew({ perDay: 5 })), assignment: WHO });
    if (!r.ok) throw new Error('setup');
    return r.state;
  };
  it('a window dragged out of her shift snaps back with the reason; one inside is allowed', () => {
    expect(wouldConflict(doc(), { kind: 'MOVE_WINDOW', ruleId: 'r1', window: { from: '18:00', to: '20:00' } })).toMatch(/دوامها/);
    expect(wouldConflict(doc(), { kind: 'MOVE_WINDOW', ruleId: 'r1', window: { from: '13:00', to: '15:00' } })).toBeNull();
  });
  it('a day dragged onto her rest day, a rule dropped on a girl whose rule clashes', () => {
    expect(wouldConflict(doc(), { kind: 'MOVE_DAYS', ruleId: 'r1', weekdays: [5] })).toMatch(/راحتها/);
    expect(wouldConflict(doc(), { kind: 'MOVE_DAYS', ruleId: 'r1', weekdays: [1] })).toBeNull();
    expect(wouldConflict(doc(), { kind: 'SET_QUOTA', ruleId: 'r1', limit: 7 })).toBeNull();
  });
  it('a drop that names nothing is not blocked', () => {
    expect(wouldConflict(doc(), { kind: 'MOVE_DAYS', ruleId: 'ghost', weekdays: [1] })).toBeNull();
  });
});

describe('choiceBlocked — a greyed option with its reason', () => {
  it('an option that would clash is blocked with the sentence; a harmless one is not', () => {
    const saved = applyChange(state(), { kind: 'SAVE_RULE', rule: rule('r1', pullNew({ perDay: 5 })), assignment: WHO });
    if (!saved.ok) throw new Error('setup');
    const draft = { rule: rule('r2', pullNew({ perDay: 5 })), assignment: WHO };
    expect(choiceBlocked(saved.state, draft, 'limits.perDay', 8)).toMatch(/قاعدة r1/);
    expect(choiceBlocked(saved.state, draft, 'limits.perDay', 5)).toBeNull();
    expect(choiceBlocked(saved.state, draft, 'blend', 'ADD')).toBeNull();
  });
  it('a value the registry refuses is blocked with the validator’s own sentence', () => {
    expect(choiceBlocked(state(), { rule: rule('r2'), assignment: WHO }, 'limits.perDay', -1)).toMatch(/[؀-ۿ]/);
  });
});

describe('REMOVE_PLAN — a plan goes only when nothing silently changes', () => {
  const plan = (id: string, over: Partial<{ enabled: boolean; ruleIds: string[] }> = {}) => ({ id, nameAr: `خطة ${id}`, enabled: false, ruleIds: [] as string[], ...over });
  const docWith = (plans: EngineDocument['plans'], rules: Rule[] = []): EngineDocument => ({ ...EMPTY, plans, rules });
  it('an empty plan that is off is removed; the other plans and the rules are untouched', () => {
    const r = applyChange(state(docWith([plan('p1'), plan('p2', { enabled: true })], [rule('r1')])), { kind: 'REMOVE_PLAN', planId: 'p1' });
    expect(r.ok && r.state.document.plans.map((p) => p.id)).toEqual(['p2']);
    expect(r.ok && r.state.document.rules.map((x) => x.id)).toEqual(['r1']);
  });
  it('the enabled plan is refused with an Arabic sentence and nothing changes', () => {
    const r = applyChange(state(docWith([plan('p1', { enabled: true })])), { kind: 'REMOVE_PLAN', planId: 'p1' });
    expect(!r.ok && r.conflicts[0].messageAr).toMatch(/الشغّالة/);
  });
  it('a plan that still lists rules is refused (they would turn on by themselves), and the rules stay', () => {
    const doc = docWith([plan('p1', { ruleIds: ['r1'] })], [rule('r1')]);
    const r = applyChange(state(doc), { kind: 'REMOVE_PLAN', planId: 'p1' });
    expect(!r.ok && r.conflicts[0].messageAr).toMatch(/فيها 1 قاعدة/);
  });
  it('a rule whose switch-plan action points at it (in force or pending) blocks it', () => {
    const switcher = rule('r1', { then: [{ action: 'SWITCH_PLAN', planId: 'p1' }] });
    const inForce = applyChange(state(docWith([plan('p1')], [switcher])), { kind: 'REMOVE_PLAN', planId: 'p1' });
    expect(!inForce.ok && inForce.conflicts[0].messageAr).toMatch(/بتبدّل لخطة/);
    const pending = applyChange(state(docWith([plan('p1')]), { pending: { rules: [switcher], assignments: [] } }), { kind: 'REMOVE_PLAN', planId: 'p1' });
    expect(pending.ok).toBe(false);
  });
  it('a plan that does not exist changes nothing', () => {
    const doc = docWith([plan('p1')]);
    const r = applyChange(state(doc), { kind: 'REMOVE_PLAN', planId: 'ghost' });
    expect(r.ok && r.state.document.plans).toEqual(doc.plans);
  });
});
