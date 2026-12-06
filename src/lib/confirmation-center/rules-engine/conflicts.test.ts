import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { ENGINE_ERROR_CODES, ENGINE_WARN_CODES, findEngineConflicts, selectionEmpty, type CheckState, type EngineConflict, type EngineConflictCode, type EngineFacts } from './conflicts';
import { validateRule, type Assignment, type EngineDocument, type Plan, type Rule, type Selection } from './model';
import type { OrderFacts } from './registry';
import type { ConflictAgent, ConflictBase, ConflictDesk } from './segments';

/**
 * RE1c — the engine's «في تعارض»: for each ERROR code a minimal failing example AND its minimal passing neighbour; each WARN code the same; pending + saved judged
 * together; names from the desk; the budget.
 */

const INSTANT = new Date('2026-12-01T09:00:00Z'); // a Tuesday (2)
const agent = (id: string, nameAr: string, over: Partial<ConflictAgent> = {}): ConflictAgent => ({
  id,
  nameAr,
  workFrom: 540,
  workTo: 1020,
  restDays: [5],
  restToday: false,
  disabled: false,
  jobRoleIds: ['r1'],
  shiftsToday: [],
  attendance: { checkedIn: false, checkedOut: false, firstInAtMs: null, lastOutAtMs: null },
  ...over,
});
const A1 = agent('a1', 'موظفة X');
const A2 = agent('a2', 'موظفة Y');
const desk = (...agents: ConflictAgent[]): ConflictDesk => ({ timezone: 'UTC', agents });
const BASE: ConflictBase = { buckets: ['NEW', 'NO_ANSWER_DUE'], filters: {}, caps: { NEW: { DAY: 40 } }, stack: {}, pullsPerHour: 12 };

const rule = (id: string, over: Partial<Rule> = {}): Rule => {
  const r: Rule = {
    id,
    nameAr: `قاعدة ${id}`,
    enabled: true,
    locked: false,
    blend: 'REPLACE',
    when: { kind: 'SCHEDULE', schedule: { kind: 'RECURRING', weekdays: [] } },
    filters: null,
    then: [{ action: 'PULL', buckets: ['NEW', 'NO_ANSWER_DUE'] }],
    limits: {},
    end: null,
    oneOff: false,
    ...over,
  };
  const ok = validateRule(r);
  if (!ok.ok) throw new Error(`fixture is invalid: ${ok.errorAr}`);
  return r;
};
const give = (rules: Rule[], users: string[] = ['a1']): Assignment[] => rules.map((r) => ({ id: `as-${r.id}`, ruleId: r.id, userIds: users, roleIds: [] }));
const doc = (rules: Rule[], extra: Partial<EngineDocument> = {}): EngineDocument => ({ version: 1, enabled: true, rules, plans: [], assignments: give(rules), ...extra });
const judge = (document: EngineDocument, d: ConflictDesk = desk(A1, A2), pending?: CheckState['pending'], facts?: EngineFacts, base: ConflictBase = BASE): EngineConflict[] =>
  findEngineConflicts({ document, pending }, d, base, facts, INSTANT);
const errors = (cs: EngineConflict[]): EngineConflictCode[] => cs.filter((c) => c.severity === 'ERROR').map((c) => c.code);
const warns = (cs: EngineConflict[]): EngineConflictCode[] => cs.filter((c) => c.severity === 'WARN').map((c) => c.code);
const sched = (window?: { from: string; to: string }, weekdays: number[] = []): Rule['when'] => ({ kind: 'SCHEDULE', schedule: { kind: 'RECURRING', weekdays, ...(window && { window }) } });
const onceOn = (date: string): Rule['when'] => ({ kind: 'SCHEDULE', schedule: { kind: 'ONCE', date } });
const pullNew = (limits: Rule['limits'] = {}, blend: Rule['blend'] = 'REPLACE') => ({ blend, limits, then: [{ action: 'PULL', buckets: ['NEW'] }] });

// ───────────────────────── ERRORs: failing example → passing neighbour ─────────────────────────

const cycleNew = (when?: Rule['when']) => ({ ...(when ? { when } : {}), then: [{ action: 'CYCLE', slots: [{ nameAr: 'الجديد', bucket: 'NEW', take: 2 }] }] });

const listPolicy = (days: number, shifts = 1) => ({ trigger: 'PERIODIC' as const, everyMinutes: 60, blend: 'ADD' as const, section: 'WINBACK' as const, then: [{ action: 'LIST_POLICY', expireDays: days, idleShifts: shifts }] });

const dupWindow = (hours: number | undefined, over: Partial<Rule> = {}) => ({ trigger: 'INTAKE' as const, blend: 'ADD' as const, section: 'DUPLICATES' as const, then: [{ action: 'DUPLICATE_WINDOW', ...(hours === undefined ? {} : { hours }) }], ...over });
const dupVerdict = (verdict: string, over: Partial<Rule> = {}) => ({ trigger: 'INTAKE' as const, blend: 'ADD' as const, section: 'DUPLICATES' as const, then: [{ action: 'DUPLICATE', verdict }], ...over });
const TWIN_STAGE = (value: string) => ({ op: 'AND' as const, items: [{ field: 'intake.twin.stage', operator: 'is', value }] });

const EXAMPLES: Record<(typeof ENGINE_ERROR_CODES)[number], { fails: () => EngineConflict[]; passes: () => EngineConflict[] }> = {
  INVALID_DOCUMENT: {
    fails: () => judge(doc([rule('r1')], { plans: [{ id: 'p1', nameAr: 'خطة', enabled: true, ruleIds: ['ghost'] }] })),
    passes: () => judge(doc([rule('r1')], { plans: [{ id: 'p1', nameAr: 'خطة', enabled: true, ruleIds: ['r1'] }] })),
  },
  CAPS_CONTRADICT: {
    fails: () => judge(doc([rule('r1', pullNew({ perDay: 5 })), rule('r2', pullNew({ perDay: 8 }))])),
    passes: () => judge(doc([rule('r1', pullNew({ perDay: 5 })), rule('r2', pullNew({ perDay: 5 }))])),
  },
  WINDOW_OUTSIDE_SHIFT: {
    fails: () => judge(doc([rule('r1', { when: sched({ from: '18:00', to: '20:00' }) })])),
    passes: () => judge(doc([rule('r1', { when: sched({ from: '10:00', to: '12:00' }) })])),
  },
  WINDOW_ON_REST_DAY: {
    fails: () => judge(doc([rule('r1', { when: sched(undefined, [5]) })])),
    passes: () => judge(doc([rule('r1', { when: sched(undefined, [2]) })])),
  },
  ASSIGNEE_DISABLED: {
    fails: () => judge(doc([rule('r1')]), desk(agent('a1', 'موظفة X', { disabled: true }), A2)),
    passes: () => judge(doc([rule('r1')]), desk(A1, A2)),
  },
  SOURCE_RANKED_TWICE: {
    fails: () => judge(doc([rule('r1', { then: [{ action: 'PULL', buckets: ['NEW'], stack: { none: false, pieces: [{ piece: 'SOURCE_RANK', on: true, params: { ranking: ['web'], excluded: ['web'] } }] } }] })])),
    passes: () => judge(doc([rule('r1', { then: [{ action: 'PULL', buckets: ['NEW'], stack: { none: false, pieces: [{ piece: 'SOURCE_RANK', on: true, params: { ranking: ['web'], excluded: ['fb'] } }] } }] })])),
  },
  // both girls are reached by a rule that pulls only «الجديد» → nobody pulls «لا رد اللي إجا وقته» while they work; with only one of them, the other still does
  BUCKET_UNPULLED: {
    fails: () => judge({ ...doc([rule('r1', pullNew())]), assignments: give([rule('r1', pullNew())], ['a1', 'a2']) }),
    passes: () => judge(doc([rule('r1', pullNew())])),
  },
  COVERAGE_GAP: {
    fails: () => judge({ ...doc([rule('r1', pullNew({ perDay: 0 }))]), assignments: give([rule('r1')], ['a1', 'a2']) }),
    passes: () => judge(doc([rule('r1', pullNew({ perDay: 0 }))])),
  },
  ONE_OFFS_OVERLAP: {
    fails: () => judge(doc([rule('r1', { oneOff: true, when: onceOn('2026-12-02'), end: { at: '2026-12-02' } }), rule('r2', { oneOff: true, when: onceOn('2026-12-02'), end: { at: '2026-12-02' } })])),
    passes: () => judge(doc([rule('r1', { oneOff: true, when: onceOn('2026-12-02'), end: { at: '2026-12-02' } }), rule('r2', { oneOff: true, when: onceOn('2026-12-03'), end: { at: '2026-12-03' } })])),
  },
  SWITCH_SELF: {
    fails: () => judge(doc([rule('r1', { then: [{ action: 'PULL', buckets: ['NEW'] }, { action: 'SWITCH_RULE', ruleId: 'r1', on: false }] })])),
    passes: () => judge(doc([rule('r1', { then: [{ action: 'PULL', buckets: ['NEW'] }, { action: 'SWITCH_RULE', ruleId: 'r2', on: false }] }), rule('r2', { enabled: false })])),
  },
  SWITCH_LOCKED_TARGET: {
    fails: () => judge(doc([rule('r1', { then: [{ action: 'PULL', buckets: ['NEW'] }, { action: 'SWITCH_RULE', ruleId: 'r2', on: true }] }), rule('r2', { locked: true })])),
    passes: () => judge(doc([rule('r1', { then: [{ action: 'PULL', buckets: ['NEW'] }, { action: 'SWITCH_RULE', ruleId: 'r2', on: true }] }), rule('r2')])),
  },
  SWITCH_CONTRADICTION: {
    fails: () =>
      judge(doc([rule('r1', { then: [{ action: 'PULL', buckets: ['NEW'] }, { action: 'SWITCH_RULE', ruleId: 'r3', on: true }] }), rule('r2', { then: [{ action: 'PULL', buckets: ['NEW'] }, { action: 'SWITCH_RULE', ruleId: 'r3', on: false }] }), rule('r3')])),
    passes: () =>
      judge(doc([rule('r1', { then: [{ action: 'PULL', buckets: ['NEW'] }, { action: 'SWITCH_RULE', ruleId: 'r3', on: true }] }), rule('r2', { then: [{ action: 'PULL', buckets: ['NEW'] }, { action: 'SWITCH_RULE', ruleId: 'r3', on: true }] }), rule('r3')])),
  },
  PAST_DATE: {
    fails: () => judge(doc([]), desk(A1, A2), { rules: [rule('r1', { oneOff: true, when: onceOn('2026-11-30'), end: { at: '2026-11-30' } })], assignments: give([rule('r1')]) }),
    passes: () => judge(doc([]), desk(A1, A2), { rules: [rule('r1', { oneOff: true, when: onceOn('2026-12-02'), end: { at: '2026-12-02' } })], assignments: give([rule('r1')]) }),
  },
  // two cycles of the same strength reaching the same girl at the same time: only the id would choose; at different hours each deals alone
  CYCLE_TWO_AT_ONCE: {
    fails: () => judge(doc([rule('r1', cycleNew()), rule('r2', cycleNew())])),
    passes: () => judge(doc([rule('r1', cycleNew(sched({ from: '10:00', to: '11:00' }))), rule('r2', cycleNew(sched({ from: '12:00', to: '13:00' })))])),
  },
  // the list policy is one setting per store: two rules with different numbers cannot both be the owner's word
  LIST_POLICY_TWICE: {
    fails: () => judge(doc([rule('p1', listPolicy(3)), rule('p2', listPolicy(5))])),
    passes: () => judge(doc([rule('p1', listPolicy(3)), rule('p2', listPolicy(3))])),
  },
  // the duplicates window is one setting per store
  DUPLICATE_WINDOW_TWICE: {
    fails: () => judge(doc([rule('w1', dupWindow(24)), rule('w2', dupWindow(48))])),
    passes: () => judge(doc([rule('w1', dupWindow(24)), rule('w2', dupWindow(24))])),
  },
  // the window is read before the twins are found: a rule that sets it by the twins could never fire
  DUPLICATE_WINDOW_READS_TWIN: {
    fails: () => judge(doc([rule('w1', dupWindow(24, { filters: TWIN_STAGE('OPEN') }))])),
    passes: () => judge(doc([rule('w1', dupWindow(24))])),
  },
  // two rules with the same conditions and different verdicts: only the id would choose
  DUPLICATE_VERDICTS_CLASH: {
    fails: () => judge(doc([rule('d1', dupVerdict('CANCEL_NEW', { filters: TWIN_STAGE('OPEN') })), rule('d2', dupVerdict('KEEP_NEW', { filters: TWIN_STAGE('OPEN') }))])),
    passes: () => judge(doc([rule('d1', dupVerdict('CANCEL_NEW', { filters: TWIN_STAGE('OPEN') })), rule('d2', dupVerdict('KEEP_NEW', { filters: TWIN_STAGE('SHIPPED') }))])),
  },
  OPEN_ENDED_OVERLAP: {
    fails: () => judge(doc([rule('r1', { then: [{ action: 'PULL', buckets: ['NEW', 'NO_ANSWER_DUE'] }] })]), desk(A1, A2), { rules: [rule('r2', pullNew())], assignments: give([rule('r2')]) }),
    passes: () => judge(doc([rule('r1', { then: [{ action: 'PULL', buckets: ['NEW', 'NO_ANSWER_DUE'] }] })]), desk(A1, A2), { rules: [rule('r2', { ...pullNew(), end: { at: '2026-12-30' } })], assignments: give([rule('r2')]) }),
  },
};

describe('ERROR codes — each has a minimal failing example and a minimal passing neighbour', () => {
  for (const code of ENGINE_ERROR_CODES) {
    it(`${code}: the failing example is refused (and only for that), its neighbour is clean`, () => {
      const ex = EXAMPLES[code];
      const bad = ex.fails();
      expect(errors(bad), bad.map((c) => c.messageAr).join('\n')).toContain(code);
      expect(errors(ex.passes()), ex.passes().map((c) => c.messageAr).join('\n')).not.toContain(code);
      expect(errors(ex.passes())).toEqual([]);
    });
  }
  it('every conflict is one Arabic sentence with its scope, severity and a stable key; an ERROR says «ما انحفظ»', () => {
    for (const code of ENGINE_ERROR_CODES) {
      for (const c of EXAMPLES[code].fails().filter((x) => x.code === code)) {
        expect(c.severity).toBe('ERROR');
        expect(c.messageAr).toMatch(/^ما انحفظ: /);
        expect(c.messageAr).toMatch(/[؀-ۿ]/);
        expect(c.messageAr).not.toContain('\n');
        expect(c.scopeAr.length).toBeGreaterThan(0);
        expect(c.key.startsWith(code)).toBe(true);
      }
    }
  });
  it('a sentence names BOTH sides and the girl, from the desk input', () => {
    const [c] = EXAMPLES.CAPS_CONTRADICT.fails().filter((x) => x.code === 'CAPS_CONTRADICT');
    expect(c.messageAr).toContain('موظفة X');
    expect(c.messageAr).toContain('قاعدة r1');
    expect(c.messageAr).toContain('قاعدة r2');
    expect(c.scopeAr).toBe('خاصة: موظفة X');
    const [o] = EXAMPLES.ONE_OFFS_OVERLAP.fails().filter((x) => x.code === 'ONE_OFFS_OVERLAP');
    expect(o.messageAr).toContain('قاعدة r1');
    expect(o.messageAr).toContain('قاعدة r2');
  });
  it('a name is whatever the desk says — rename her and the sentence follows; the checker holds no staff name', () => {
    const renamed = judge(doc([rule('r1', { when: sched({ from: '18:00', to: '20:00' }) })]), desk(agent('a1', 'موظفة Z'), A2));
    expect(renamed.find((c) => c.code === 'WINDOW_OUTSIDE_SHIFT')?.messageAr).toContain('موظفة Z');
    for (const file of ['conflicts.ts', 'segments.ts', 'guard.ts']) expect(readFileSync(new URL(`./${file}`, import.meta.url), 'utf8')).not.toMatch(/(?:رنا|سارة|ليلى|هبة|نور|أحمد|محمد)\b/);
  });
  it('the COVERAGE guard says when and which rule closes «الجديد»', () => {
    const [c] = EXAMPLES.COVERAGE_GAP.fails().filter((x) => x.code === 'COVERAGE_GAP');
    expect(c.messageAr).toContain('الجديد');
    expect(c.messageAr).toMatch(/قاعدة r[12]/);
    expect(c.messageAr).toMatch(/\d+:\d\d/);
  });
});

describe('what is not a conflict', () => {
  it('an empty engine and a plain rule give nothing to refuse', () => {
    expect(errors(judge(doc([])))).toEqual([]);
    expect(errors(judge(doc([rule('r1')])))).toEqual([]);
  });
  it('a SAVED rule whose date has passed is finished, not a conflict (only a pending one is refused for it)', () => {
    const old = rule('r1', { oneOff: true, when: onceOn('2026-11-01'), end: { at: '2026-11-01' } });
    expect(errors(judge(doc([old])))).toEqual([]);
  });
  it('two ADDs (a sum) or two RESTRICTs (a minimum) cannot contradict: either order gives one answer', () => {
    expect(errors(judge(doc([rule('r1', pullNew({ perDay: 5 }, 'ADD')), rule('r2', pullNew({ perDay: 8 }, 'ADD'))])))).toEqual([]);
    expect(errors(judge(doc([rule('r1', pullNew({ perDay: 5 }, 'RESTRICT')), rule('r2', pullNew({ perDay: 8 }, 'RESTRICT'))])))).toEqual([]);
  });
  it('a plan that ranks one rule above the other settles who wins, so there is no contradiction', () => {
    const plan: Plan = { id: 'p1', nameAr: 'خطة', enabled: true, ruleIds: ['r1', 'r2'] };
    expect(errors(judge(doc([rule('r1', pullNew({ perDay: 5 })), rule('r2', pullNew({ perDay: 8 }))], { plans: [plan] })))).toEqual([]);
  });
  it('a rule that is off or locked is not judged', () => {
    expect(errors(judge(doc([rule('r1', { enabled: false, when: sched({ from: '18:00', to: '20:00' }) })])))).toEqual([]);
    expect(errors(judge(doc([rule('r1', { locked: true, when: sched({ from: '18:00', to: '20:00' }) })])))).toEqual([]);
  });
  it('a window that is only partly outside her shift is fine', () => {
    expect(errors(judge(doc([rule('r1', { when: sched({ from: '16:00', to: '20:00' }) })])))).toEqual([]);
  });
  it('a gap the BASE already has is not the engine’s doing', () => {
    const closed: ConflictBase = { ...BASE, caps: { NEW: { DAY: 0 } } };
    expect(errors(judge(doc([rule('r1')]), desk(A1, A2), undefined, undefined, closed))).toEqual([]);
  });
});

describe('saved + pending + the unsaved form are judged against all the rest', () => {
  it('a pending rule clashes with a saved one', () => {
    const saved = doc([rule('r1', pullNew({ perDay: 5 }))]);
    expect(errors(judge(saved, desk(A1, A2), { rules: [rule('r2', pullNew({ perDay: 8 }))], assignments: give([rule('r2')]) }))).toContain('CAPS_CONTRADICT');
  });
  it('a pending item with a saved item’s id replaces it', () => {
    const saved = doc([rule('r1', { when: sched({ from: '18:00', to: '20:00' }) })]);
    const fixed = rule('r1', { when: sched({ from: '10:00', to: '12:00' }) });
    expect(errors(judge(saved))).toContain('WINDOW_OUTSIDE_SHIFT');
    expect(errors(judge(saved, desk(A1, A2), { rules: [fixed], assignments: [] }))).toEqual([]);
  });
  it('a role assignment reaches every girl holding the role', () => {
    const r = rule('r1', pullNew({ perDay: 5 }));
    const r2 = rule('r2', pullNew({ perDay: 8 }));
    const document = { ...doc([r, r2]), assignments: [{ id: 'x', ruleId: 'r1', userIds: [], roleIds: ['r1'] }, { id: 'y', ruleId: 'r2', userIds: ['a2'], roleIds: [] }] };
    expect(errors(judge(document)).filter((c) => c === 'CAPS_CONTRADICT')).toHaveLength(1);
  });
});

// ───────────────────────── WARNs ─────────────────────────

const order = (over: Partial<OrderFacts> = {}): OrderFacts => ({ bucket: 'NEW', confirmationStatus: 'NEW', ageMinutes: 5, source: 'web', channelKind: null, productId: null, offerId: null, cancelReason: null, regionId: null, attempts: 0, lastOutcome: null, promisedInMinutes: null, value: 10, currency: 'USD', ...over });
const AGE = (op: string, value: number) => ({ field: 'order.age', operator: op, value });
const AND = (...items: Selection['items']): Selection => ({ op: 'AND', items });

describe('WARN codes — say it, do not refuse (each with its neighbour)', () => {
  it('QUOTA_OVER_CAPACITY: the number says her capacity (shift hours × the store’s pace)', () => {
    const w = judge(doc([rule('r1', pullNew({ perDay: 200 }))])).find((c) => c.code === 'QUOTA_OVER_CAPACITY');
    expect(w?.severity).toBe('WARN');
    expect(w?.messageAr).toContain('96'); // 8 hours × 12
    expect(w?.messageAr).toContain('200');
    expect(w?.messageAr).toMatch(/^تنبيه: /);
    expect(warns(judge(doc([rule('r1', pullNew({ perDay: 50 }))])))).not.toContain('QUOTA_OVER_CAPACITY');
  });
  it('QUOTA_NEVER_MET: an hourly quota over the pace, and a quota bigger than what the rule’s own hours inside her shift can give', () => {
    expect(warns(judge(doc([rule('r1', pullNew({ perHour: 20 }))])))).toContain('QUOTA_NEVER_MET');
    expect(warns(judge(doc([rule('r1', pullNew({ perHour: 10 }))])))).not.toContain('QUOTA_NEVER_MET');
    const narrow = judge(doc([rule('r1', { ...pullNew({ perDay: 20 }), when: sched({ from: '10:00', to: '10:30' }) })])).find((c) => c.code === 'QUOTA_NEVER_MET');
    expect(narrow?.messageAr).toContain('6'); // half an hour × 12
    expect(warns(judge(doc([rule('r1', { ...pullNew({ perDay: 5 }), when: sched({ from: '10:00', to: '10:30' }) })])))).not.toContain('QUOTA_NEVER_MET');
  });
  it('no pace in the base, no capacity warning', () => {
    expect(warns(judge(doc([rule('r1', pullNew({ perDay: 5000 }))]), desk(A1, A2), undefined, undefined, { ...BASE, pullsPerHour: undefined }))).toEqual([]);
  });
  it('COUNT_EXCEEDS_MATCHING: needs facts, says how many match now', () => {
    const r = rule('r1', { ...pullNew({ count: 10 }) });
    const facts: EngineFacts = { orders: [order(), order(), order(), order({ bucket: 'RETURNS' })] };
    const w = judge(doc([r]), desk(A1, A2), undefined, facts).find((c) => c.code === 'COUNT_EXCEEDS_MATCHING');
    expect(w?.messageAr).toContain('3');
    expect(warns(judge(doc([r])))).not.toContain('COUNT_EXCEEDS_MATCHING');
    expect(warns(judge(doc([rule('r1', pullNew({ count: 2 }))]), desk(A1, A2), undefined, facts))).not.toContain('COUNT_EXCEEDS_MATCHING');
  });
  it('FILTER_EMPTY says it in Arabic when a rule insists on a fresh order where none can be (M13)', () => {
    const pulls = (buckets: string[]) => [{ action: 'PULL', buckets }];
    const isFresh = AND({ field: 'order.isFresh', operator: 'is', value: true });
    const stuck = judge(doc([rule('r1', { filters: isFresh, then: pulls(['NO_ANSWER_DUE']) })])).filter((c) => c.code === 'FILTER_EMPTY');
    expect(stuck).toHaveLength(1);
    expect(stuck[0].messageAr).toContain('الطازج ما بيكون إلا بسلة «الجديد»');
    expect(warns(judge(doc([rule('r1', { filters: isFresh, then: pulls(['NEW', 'NO_ANSWER_DUE']) })])))).not.toContain('FILTER_EMPTY');
    expect(warns(judge(doc([rule('r1', { filters: AND({ field: 'order.isFresh', operator: 'is', value: false }), then: pulls(['NO_ANSWER_DUE']) })])))).not.toContain('FILTER_EMPTY');
    const count = (bucket: string, operator: string, value: number) => rule('r1', { filters: AND({ field: `bucket.${bucket}.freshCount`, operator, value }) });
    const never = judge(doc([count('NO_ANSWER_DUE', 'gte', 1)])).filter((c) => c.code === 'FILTER_EMPTY');
    expect(never).toHaveLength(1);
    expect(never[0].messageAr).toContain('ما فيها طازج أبداً');
    expect(warns(judge(doc([count('NO_ANSWER_DUE', 'is', 0)])))).not.toContain('FILTER_EMPTY');
    expect(warns(judge(doc([count('NEW', 'gte', 1)])))).not.toContain('FILTER_EMPTY');
  });
  it('FILTER_EMPTY: a range outside the registry’s domain, or two ranges that never meet, selects nothing', () => {
    expect(warns(judge(doc([rule('r1', { filters: AND(AGE('gt', 100), AGE('lt', 50)) })])))).toContain('FILTER_EMPTY');
    expect(warns(judge(doc([rule('r1', { filters: AND({ field: 'order.attempts', operator: 'gt', value: 500 }) })])))).toContain('FILTER_EMPTY');
    expect(warns(judge(doc([rule('r1', { filters: AND(AGE('gt', 50), AGE('lt', 100)) })])))).not.toContain('FILTER_EMPTY');
    expect(selectionEmpty({ op: 'OR', items: [AGE('gt', 100), AGE('lt', 50)] })).toBe(false);
    expect(selectionEmpty(AND({ field: 'order.source', operator: 'is', value: 'a' }, { field: 'order.source', operator: 'is', value: 'b' }))).toBe(true);
  });
  it('TRIGGER_NO_AUDIENCE: a rule of «لما يدخل طلب» assigned to nobody who works tells no one', () => {
    const alert = (id: string) => rule(id, { trigger: 'INTAKE', blend: 'ADD', then: [{ action: 'ALERT', textAr: 'نص' }] });
    expect(warns(judge({ ...doc([alert('r1')]), assignments: [] }))).toContain('TRIGGER_NO_AUDIENCE');
    expect(warns(judge(doc([alert('r1')])))).not.toContain('TRIGGER_NO_AUDIENCE');
    expect(warns(judge({ ...doc([alert('r1')]), assignments: [] }))).not.toContain('RULE_BINDS_NOBODY');
  });
  it('CYCLE_LANE_EMPTY: a lane whose condition never holds, or asks what its basket does not carry, is passed over every time — said by lane name', () => {
    const lane = (filter: unknown, bucket = 'NEW') => rule('r1', { then: [{ action: 'CYCLE', slots: [{ nameAr: 'المسار الفاضي', bucket, take: 1, filter }, { nameAr: 'الثاني', bucket: 'NO_ANSWER_DUE', take: 1 }] }] });
    const never = judge(doc([lane(AND(AGE('gt', 100), AGE('lt', 50)))])).filter((c) => c.code === 'CYCLE_LANE_EMPTY');
    expect(never).toHaveLength(1);
    expect(never[0].messageAr).toContain('المسار الفاضي');
    expect(warns(judge(doc([lane(AND(AGE('gt', 50), AGE('lt', 100)))])))).not.toContain('CYCLE_LANE_EMPTY');
    expect(warns(judge(doc([lane(AND({ field: 'order.sinceCancel', operator: 'gt', value: 60 }))])))).toContain('CYCLE_LANE_EMPTY');
  });
  it('a list policy is a store-wide setting: it needs nobody assigned, so it is never «TRIGGER_NO_AUDIENCE»', () => {
    expect(warns(judge({ ...doc([rule('p1', listPolicy(3))]), assignments: [] }))).not.toContain('TRIGGER_NO_AUDIENCE');
  });
  it('RULE_BINDS_NOBODY: no assignment, or only disabled girls', () => {
    expect(warns(judge({ ...doc([rule('r1')]), assignments: [] }))).toContain('RULE_BINDS_NOBODY');
    expect(warns(judge(doc([rule('r1')]), desk(agent('a1', 'موظفة X', { disabled: true }), A2)))).toContain('RULE_BINDS_NOBODY');
    expect(warns(judge(doc([rule('r1')])))).not.toContain('RULE_BINDS_NOBODY');
  });
  it('every WARN code is exercised above and none of them is an ERROR', () => {
    expect([...ENGINE_WARN_CODES].sort()).toEqual(['COUNT_EXCEEDS_MATCHING', 'CYCLE_LANE_EMPTY', 'FILTER_EMPTY', 'QUOTA_NEVER_MET', 'QUOTA_OVER_CAPACITY', 'RULE_BINDS_NOBODY', 'TRIGGER_NO_AUDIENCE']);
    expect(ENGINE_ERROR_CODES.filter((c) => (ENGINE_WARN_CODES as readonly string[]).includes(c))).toEqual([]);
  });
  it('a warning never makes the document unsavable: ERRORs come first and a WARN-only state has none', () => {
    const cs = judge(doc([rule('r1', pullNew({ perDay: 200 }))]));
    expect(errors(cs)).toEqual([]);
    expect(cs.length).toBeGreaterThan(0);
  });
});

// ───────────────────────── budget ─────────────────────────

describe('the budget: 50 rules, 20 agents, a median under 200 ms', () => {
  it('findEngineConflicts', () => {
    const agents = Array.from({ length: 20 }, (_, i) => agent(`u${i}`, `موظفة ${i}`, { workFrom: 480 + (i % 4) * 30, workTo: 1020 + (i % 3) * 30, restDays: [i % 7] }));
    const rules = Array.from({ length: 50 }, (_, i) =>
      rule(`r${i}`, {
        blend: (['REPLACE', 'ADD', 'RESTRICT', 'ORDER'] as const)[i % 4],
        when: sched({ from: `${String(9 + (i % 6)).padStart(2, '0')}:00`, to: `${String(12 + (i % 5)).padStart(2, '0')}:30` }, i % 3 === 0 ? [] : [(i % 7)]),
        then: [{ action: 'PULL', buckets: i % 2 ? ['NEW', 'NO_ANSWER_DUE'] : ['NEW'] }],
        limits: { perDay: 10 + i },
      })
    );
    const assignments = rules.map((r, i) => ({ id: `as${i}`, ruleId: r.id, userIds: [`u${i % 20}`, `u${(i + 7) % 20}`], roleIds: [] }));
    const document = doc(rules, { assignments });
    const times: number[] = [];
    for (let n = 0; n < 7; n++) {
      const t = performance.now();
      judge(document, desk(...agents));
      times.push(performance.now() - t);
    }
    times.sort((a, b) => a - b);
    expect(times[3], `median ${times[3].toFixed(1)}ms`).toBeLessThan(200);
  });
});
