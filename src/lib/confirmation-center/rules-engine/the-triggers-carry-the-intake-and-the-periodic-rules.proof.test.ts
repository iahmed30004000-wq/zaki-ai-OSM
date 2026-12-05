import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { findEngineConflicts } from './conflicts';
import { carryAlerts } from './effects';
import { validateEngineDocument, validateRule, type Assignment, type EngineDocument, type Rule } from './model';
import { BUCKET_KEYS, FIELDS, ACTIONS, TRIGGER_AR, TRIGGER_KEYS, type BucketKey, type Facts, type OrderFacts } from './registry';
import { momentOf, resolve, type AgentContext, type BaseState } from './resolve';
import { alertsOf, evaluateTrigger } from './triggers';

const created: { audience: { userIds: string[] }; message: string }[] = [];
vi.mock('../../notification', () => ({
  createNotification: vi.fn(async (a: { audience: { userIds: string[] }; message: string }) => {
    created.push({ audience: a.audience, message: a.message });
    return a.audience.userIds.length;
  }),
}));

/**
 * P1 — WHEN → IF → DO for the other triggers. Proof: a rule «لما يدخل طلب» and a rule «كل فترة» are read by `evaluateTrigger` from the same document, the same
 * conditions and the same registry as the pull; their ALERT is carried once per person per text per day; the PULL does not see them (a pull with them is byte-identical to a pull
 * without); the document door and the camera say what is wrong in Arabic. No lane name, number or door is in the code: the rules below are the owner's data.
 */

const NOON = momentOf(new Date('2026-12-01T12:00:00Z'), 'UTC');
const ZEROS = Object.fromEntries(BUCKET_KEYS.map((b) => [b, 0])) as Record<BucketKey, number>;
const NULLS = Object.fromEntries(BUCKET_KEYS.map((b) => [b, null])) as Record<BucketKey, null>;
const always: Rule['when'] = { kind: 'SCHEDULE', schedule: { kind: 'RECURRING', weekdays: [] } };

const rule = (id: string, over: Partial<Rule> = {}): Rule => {
  const r: Rule = { id, nameAr: `قاعدة ${id}`, enabled: true, locked: false, blend: 'REPLACE', when: always, filters: null, then: [{ action: 'PULL', buckets: ['NEW'] }], limits: {}, end: null, oneOff: false, ...over };
  const checked = validateRule(r);
  if (!checked.ok) throw new Error(`fixture is invalid: ${checked.errorAr}`);
  return r;
};
const intake = (id: string, over: Partial<Rule> = {}): Rule => rule(id, { trigger: 'INTAKE', blend: 'ADD', then: [{ action: 'ALERT', textAr: `نص ${id}` }], ...over });
const periodic = (id: string, every = 30, over: Partial<Rule> = {}): Rule => rule(id, { trigger: 'PERIODIC', everyMinutes: every, blend: 'ADD', then: [{ action: 'ALERT', textAr: `نص ${id}` }], ...over });
const give = (rules: Rule[], users = ['a1'], roles: string[] = []): Assignment[] => rules.map((r) => ({ id: `as-${r.id}`, ruleId: r.id, userIds: users, roleIds: roles }));
const docOf = (rules: Rule[], assignments = give(rules)): EngineDocument => ({ version: 1, enabled: true, rules, plans: [], assignments });

const order = (over: Partial<OrderFacts> = {}): OrderFacts => ({ bucket: 'NEW', confirmationStatus: 'NEW', ageMinutes: 0, source: 'Facebook Ads', channelKind: null, productId: 'p1', offerId: null, cancelReason: null, regionId: null, attempts: 0, lastOutcome: null, promisedInMinutes: null, value: 20, currency: 'JOD', ...over });
const facts = (door: string, o: Partial<OrderFacts> = {}): Facts => ({ intake: { door }, order: order(o) });
const SRC = (value: string) => ({ op: 'AND' as const, items: [{ field: 'order.source', operator: 'is', value }] });
const DOOR = (value: string) => ({ op: 'AND' as const, items: [{ field: 'intake.door', operator: 'is', value }] });

describe('the document door: a trigger carries only what is for it', () => {
  it('a rule saved before the triggers is a PULL rule, valid as it was', () => {
    expect(validateRule(rule('old')).ok).toBe(true);
    expect(validateEngineDocument(docOf([rule('old')])).ok).toBe(true);
  });
  it('an intake rule: ALERT and order facts and the door are fine', () => {
    expect(validateRule(intake('i1', { filters: DOOR('TELEGRAM') })).ok).toBe(true);
    expect(validateRule(intake('i2', { filters: SRC('web') })).ok).toBe(true);
  });
  it('ALERT is not a PULL action, and the door is not asked by a PULL rule', () => {
    expect(validateRule({ ...rule('p'), then: [{ action: 'ALERT', textAr: 'x' }] }).ok).toBe(false);
    expect(validateRule({ ...rule('p'), filters: DOOR('TELEGRAM') }).ok).toBe(false);
  });
  it('an intake rule cannot shape the pull, read her quota or an event, or use a pull action', () => {
    expect(validateRule({ ...intake('i'), blend: 'REPLACE' }).ok).toBe(false);
    expect(validateRule({ ...intake('i'), then: [{ action: 'PULL', buckets: ['NEW'] }] }).ok).toBe(false);
    expect(validateRule({ ...intake('i'), filters: { op: 'AND', items: [{ field: 'agent.inHand', operator: 'gt', value: 1 }] } }).ok).toBe(false);
    expect(validateRule({ ...intake('i'), when: { kind: 'EVENT', event: 'NEW_EMPTY' } }).ok).toBe(false);
  });
  it('«كل فترة» needs its minutes, within bounds, and only it takes them', () => {
    const raw = (every: number | undefined): Rule => ({ id: 'p', nameAr: 'p', enabled: true, locked: false, blend: 'ADD', when: always, filters: null, then: [{ action: 'ALERT', textAr: 'x' }], limits: {}, end: null, oneOff: false, trigger: 'PERIODIC', everyMinutes: every });
    expect(validateRule(raw(undefined)).ok).toBe(false);
    expect(validateRule(raw(1)).ok).toBe(false);
    expect(validateRule(raw(60)).ok).toBe(true);
    expect(validateRule({ ...intake('i'), everyMinutes: 30 }).ok).toBe(false);
    expect(validateRule({ ...intake('i'), trigger: 'WHENEVER' as never }).ok).toBe(false);
    expect(validateRule({ ...intake('i'), section: 'NOPE' as never }).ok).toBe(false);
    expect(validateRule(intake('i', { section: 'DUPLICATES' })).ok).toBe(true);
  });
  it('the registry marks the new entries WIRED, each with this proof', () => {
    for (const e of [ACTIONS.find((a) => a.key === 'ALERT'), FIELDS.find((f) => f.key === 'intake.door')]) {
      expect(e?.status).toBe('WIRED');
      expect(e?.proof).toContain('the-triggers-carry-the-intake-and-the-periodic-rules.proof.test.ts');
    }
    expect(TRIGGER_KEYS.map((k) => TRIGGER_AR[k])).toEqual(['لما تضغط اسحب', 'لما يدخل طلب', 'كل فترة']);
  });
});

describe('«لما يدخل طلب» — the order that came in', () => {
  const doc = docOf([intake('web', { filters: SRC('web') }), intake('tg', { filters: DOOR('TELEGRAM') }), intake('all')]);
  it('a rule fires only when its conditions hold for the order and the door', () => {
    const r = evaluateTrigger(doc, 'INTAKE', { facts: facts('PUBLIC_ORDER', { source: 'web' }), moment: NOON });
    expect(r.outcomes.map((o) => o.ruleId).sort()).toEqual(['all', 'web']);
    const t = evaluateTrigger(doc, 'INTAKE', { facts: facts('TELEGRAM', { source: 'x' }), moment: NOON });
    expect(t.outcomes.map((o) => o.ruleId).sort()).toEqual(['all', 'tg']);
  });
  it('a rule that is off, locked, outside its window, or of another trigger says nothing', () => {
    const d = docOf([intake('off', { enabled: false }), intake('lock', { locked: true }), intake('night', { when: { kind: 'SCHEDULE', schedule: { kind: 'RECURRING', weekdays: [], window: { from: '22:00', to: '23:00' } } } }), periodic('per'), intake('ok')]);
    expect(evaluateTrigger(d, 'INTAKE', { facts: facts('API_V1'), moment: NOON }).outcomes.map((o) => o.ruleId)).toEqual(['ok']);
  });
  it('the answer is the same whatever order the rules lie in, and the audience is the rule’s own', () => {
    const rules = [intake('a'), intake('b'), intake('c', { filters: SRC('Facebook Ads') })];
    const assignments = [{ id: '1', ruleId: 'a', userIds: ['u2', 'u1'], roleIds: ['r1'] }, { id: '2', ruleId: 'b', userIds: [], roleIds: ['r2'] }, { id: '3', ruleId: 'c', userIds: ['u9'], roleIds: [] }];
    const first = evaluateTrigger(docOf(rules, assignments), 'INTAKE', { facts: facts('MANUAL_FORM'), moment: NOON });
    for (const shuffled of [[2, 0, 1], [1, 2, 0], [2, 1, 0]]) {
      expect(evaluateTrigger(docOf(shuffled.map((i) => rules[i]), assignments), 'INTAKE', { facts: facts('MANUAL_FORM'), moment: NOON })).toEqual(first);
    }
    expect(first.outcomes.find((o) => o.ruleId === 'a')?.audience).toEqual({ userIds: ['u1', 'u2'], roleIds: ['r1'] });
  });
});

describe('«كل فترة» — read every N minutes', () => {
  const doc = docOf([periodic('p', 30)]);
  it('is read when its interval passed or it never ran; not before', () => {
    expect(evaluateTrigger(doc, 'PERIODIC', { facts: {}, moment: NOON }).outcomes).toHaveLength(1);
    expect(evaluateTrigger(doc, 'PERIODIC', { facts: {}, moment: NOON, sinceLastRunMinutes: () => 45 }).outcomes).toHaveLength(1);
    const early = evaluateTrigger(doc, 'PERIODIC', { facts: {}, moment: NOON, sinceLastRunMinutes: () => 10 });
    expect(early.outcomes).toHaveLength(0);
    expect(early.why).toEqual([{ ruleId: 'p', code: 'NOT_YET' }]);
  });
});

describe('«نبّه» is carried once per person per text per day', () => {
  beforeEach(() => (created.length = 0));
  const tx = (already: { userId: string; message: string }[]) => ({ notification: { findMany: vi.fn(async () => already) } });
  const ask = { companyId: 'c', storeId: 's', dayStart: new Date('2026-12-01T00:00:00Z') };
  it('tells each person who has not been told this text today, and the roles are people by the caller’s reader', async () => {
    const out = evaluateTrigger(docOf([intake('a')], [{ id: '1', ruleId: 'a', userIds: ['u1'], roleIds: ['r1'] }]), 'INTAKE', { facts: facts('AI_INTAKE'), moment: NOON }).outcomes;
    const alerts = alertsOf(out, (roles) => (roles.includes('r1') ? ['u2', 'u1'] : []));
    expect(alerts).toEqual([{ text: 'نص a', userIds: ['u1', 'u2'] }]);
    expect(await carryAlerts(tx([{ userId: 'u1', message: 'نص a' }]), ask, alerts)).toBe(1);
    expect(created).toEqual([{ audience: { userIds: ['u2'] }, message: 'نص a' }]);
    created.length = 0;
    expect(await carryAlerts(tx([{ userId: 'u1', message: 'نص a' }, { userId: 'u2', message: 'نص a' }]), ask, alerts)).toBe(0);
    expect(created).toEqual([]);
  });
});

describe('the pull does not see them', () => {
  const base: BaseState = { buckets: ['NEW', 'NO_ANSWER_DUE'], filters: {}, caps: { NEW: { DAY: 10 } }, stack: {} };
  const agent: AgentContext = { id: 'a1', roleIds: [], workFrom: 540, workTo: 1020, facts: { role: 'x', inShift: true, inHand: 0, doneToday: { ...ZEROS }, quotaLeft: { ...NULLS } }, counters: {} };
  const queue = { count: { ...ZEROS, NEW: 3 }, oldestAgeMinutes: { ...ZEROS } };
  it('with intake and periodic rules assigned to her, her pull answers exactly as without them', () => {
    const pulls = [rule('p1', { blend: 'RESTRICT', then: [{ action: 'PULL', buckets: ['NEW'] }], limits: { perDay: 3 } })];
    const without = resolve({ document: docOf(pulls), base, queue }, agent, NOON);
    for (const extra of [[intake('i')], [periodic('q')], [intake('i'), periodic('q'), intake('j', { filters: SRC('web') })]]) {
      const withThem = resolve({ document: docOf([...pulls, ...extra]), base, queue }, agent, NOON);
      expect(withThem).toEqual(without);
    }
  });
});

describe('the camera covers them', () => {
  const desk = { timezone: 'UTC', agents: [{ id: 'a1', nameAr: 'موظفة X', workFrom: 540, workTo: 1020, restDays: [5], restToday: false, disabled: false, jobRoleIds: ['r1'], shiftsToday: [], attendance: { checkedIn: false, checkedOut: false, firstInAtMs: null, lastOutAtMs: null } }] };
  const baseC = { buckets: ['NEW'] as BucketKey[], filters: {}, caps: {}, stack: {}, pullsPerHour: 12 };
  const judge = (document: EngineDocument) => findEngineConflicts({ document }, desk, baseC, undefined, new Date('2026-12-01T09:00:00Z'));
  it('a rule that tells nobody is warned (and an intake rule never shows as a pull layer)', () => {
    const lonely = judge(docOf([intake('i')], []));
    expect(lonely.map((c) => c.code)).toContain('TRIGGER_NO_AUDIENCE');
    expect(lonely.every((c) => c.code !== 'RULE_BINDS_NOBODY')).toBe(true);
    expect(judge(docOf([intake('i')])).map((c) => c.code)).not.toContain('TRIGGER_NO_AUDIENCE');
    expect(judge(docOf([intake('i')], [{ id: '1', ruleId: 'i', userIds: [], roleIds: ['r1'] }])).map((c) => c.code)).not.toContain('TRIGGER_NO_AUDIENCE');
  });
});

describe('no case is hard-coded', () => {
  it('triggers.ts names no lane, door, product or number', () => {
    const src = readFileSync(new URL('./triggers.ts', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    expect(src).not.toMatch(/TELEGRAM|PUBLIC_ORDER|DUPLICATE|WINBACK|NO_ANSWER|customer|phone|address/);
  });
});
