import { describe, expect, it } from 'vitest';
import { applyChange, type EngineChange, type GuardState } from './guard';
import { validateEngineDocument, validateRule, type EngineDocument, type Rule } from './model';
import type { ConflictAgent, ConflictBase } from './segments';

/**
 * P1b — a PROTECTION is a rule the owner declared in the editor and keeps behind a lock + a confirmation. Any change that touches it is refused until the change carries
 * `confirmProtected`; the refusal says which protections and sets `confirm` so the screen asks and sends the same change again. The code names no protection: the rule is data.
 */

const agent: ConflictAgent = { id: 'a1', nameAr: 'موظفة X', workFrom: 540, workTo: 1020, restDays: [5], restToday: false, disabled: false, jobRoleIds: [], shiftsToday: [], attendance: { checkedIn: false, checkedOut: false, firstInAtMs: null, lastOutAtMs: null } };
const BASE: ConflictBase = { buckets: ['NEW'], filters: {}, caps: {}, stack: {}, pullsPerHour: 12 };
const always: Rule['when'] = { kind: 'SCHEDULE', schedule: { kind: 'RECURRING', weekdays: [] } };
const rule = (id: string, over: Partial<Rule> = {}): Rule => {
  const r: Rule = { id, nameAr: `حماية ${id}`, enabled: true, locked: false, blend: 'ADD', when: always, filters: null, then: [{ action: 'ALERT', textAr: 'نص' }], limits: {}, end: null, oneOff: false, trigger: 'INTAKE', protected: true, ...over };
  const ok = validateRule(r);
  if (!ok.ok) throw new Error(ok.errorAr);
  return r;
};
const doc = (rules: Rule[]): EngineDocument => ({ version: 1, enabled: true, rules, plans: [], assignments: rules.map((r) => ({ id: `as-${r.id}`, ruleId: r.id, userIds: ['a1'], roleIds: [] })) });
const state = (rules: Rule[]): GuardState => ({ document: doc(rules), context: { desk: { timezone: 'UTC', agents: [agent] }, base: BASE, instant: new Date('2026-12-01T09:00:00Z') } });

const TOUCHES: [string, (id: string) => EngineChange][] = [
  ['edit', (id) => ({ kind: 'EDIT_RULE', ruleId: id, patch: { nameAr: 'اسم جديد' } })],
  ['switch off', (id) => ({ kind: 'SWITCH_RULE', ruleId: id, enabled: false })],
  ['remove', (id) => ({ kind: 'REMOVE_RULE', ruleId: id })],
  ['assign', (id) => ({ kind: 'ASSIGN', ruleId: id, userIds: ['a1'], roleIds: ['r9'] })],
  ['overwrite by a save', (id) => ({ kind: 'SAVE_RULE', rule: rule(id, { nameAr: 'غيرتها' }) })],
  ['restore without it', () => ({ kind: 'RESTORE', document: { version: 1, enabled: true, rules: [], plans: [], assignments: [] } })],
];

describe('P1b: a change on a protection needs the owner’s confirmation', () => {
  for (const [name, make] of TOUCHES) {
    it(`${name}: refused without it, naming the protection and asking; done with it`, () => {
      const s = state([rule('p1')]);
      const refused = applyChange(s, make('p1'));
      expect(refused.ok).toBe(false);
      if (!refused.ok) {
        expect(refused.conflicts[0].messageAr).toContain('حماية p1');
        expect(refused.conflicts[0].confirm).toEqual({ ruleIds: ['p1'] });
      }
      const done = applyChange(s, { ...make('p1'), confirmProtected: true });
      expect(done.ok, name).toBe(true);
    });
  }
  it('creating a protection, and changing a rule that is not one, ask nothing', () => {
    expect(applyChange(state([]), { kind: 'SAVE_RULE', rule: rule('p1') }).ok).toBe(true);
    const plain = rule('x', { protected: false });
    expect(applyChange(state([rule('p1'), plain]), { kind: 'EDIT_RULE', ruleId: 'x', patch: { nameAr: 'غيرتها' } }).ok).toBe(true);
  });
  it('a restore that leaves every protection as it is asks nothing', () => {
    const s = state([rule('p1')]);
    expect(applyChange(s, { kind: 'RESTORE', document: s.document }).ok).toBe(true);
  });
});

describe('P1b: a protection cannot be got around through another door', () => {
  it('it is never a one-off, sits in no plan, and no other rule switches it', () => {
    expect(validateRule({ ...rule('p1'), oneOff: true, end: { at: '2026-12-30' } }).ok).toBe(false);
    expect(validateEngineDocument({ ...doc([rule('p1')]), plans: [{ id: 'pl', nameAr: 'خطة', enabled: true, ruleIds: ['p1'] }] }).ok).toBe(false);
    const switcher = rule('s1', { protected: false, blend: 'REPLACE', trigger: undefined, then: [{ action: 'SWITCH_RULE', ruleId: 'p1', on: false }] });
    expect(validateEngineDocument(doc([rule('p1'), switcher])).ok).toBe(false);
  });
});
