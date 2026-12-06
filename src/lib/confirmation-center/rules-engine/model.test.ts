import { describe, expect, it } from 'vitest';
import { ACTIONS } from './registry';
import { EMPTY_ENGINE_DOCUMENT, validateAssignment, validateEngineDocument, validatePlan, validateRule, type Rule } from './model';

const HAS_ARABIC = /[؀-ۿ]/;

const base = (over: Record<string, unknown> = {}) => ({
  id: 'r1',
  nameAr: 'قاعدة',
  enabled: true,
  locked: false,
  blend: 'REPLACE',
  when: { kind: 'SCHEDULE', schedule: { kind: 'RECURRING', weekdays: [] } },
  filters: null,
  then: [{ action: 'PULL', buckets: ['NEW'] }],
  limits: {},
  end: null,
  oneOff: false,
  ...over,
});
const refused = (input: unknown) => {
  const r = validateRule(input);
  if (r.ok) throw new Error('should have been refused');
  expect(HAS_ARABIC.test(r.errorAr), r.errorAr).toBe(true);
  expect(r.errorAr.includes('\n')).toBe(false);
  return r;
};
const cond = (field: string, operator: string, value: unknown) => ({ op: 'AND', items: [{ field, operator, value }] });

describe('the three example rules from the program all validate', () => {
  it('«مرتجع · أقدم من 3 أيام · 20 طلب · بكرا الساعة 2 · الأقدم أول · مرة وحدة»', () => {
    const rule = base({
      id: 'returns-once',
      nameAr: 'مرتجع قديم مرة وحدة',
      when: { kind: 'SCHEDULE', schedule: { kind: 'RELATIVE', unit: 'DAY', offset: 1, at: '14:00' } },
      filters: cond('order.age', 'olderThan', 3 * 24 * 60),
      then: [
        { action: 'PULL', buckets: ['RETURNS'], stack: { none: false, pieces: [{ piece: 'OLDEST', on: true, params: {} }] } },
        { action: 'QUOTA', bucket: 'RETURNS', per: 'RUN', limit: 20 },
      ],
      end: { count: 20 },
      oneOff: true,
    });
    expect(validateRule(rule).ok).toBe(true);
    expect(validateAssignment({ id: 'a1', ruleId: 'returns-once', userIds: ['u-x'], roleIds: [] }).ok).toBe(true);
  });
  it('«كل يوم: 100 جديد و20 استرجاع، والباقي بلا حد»', () => {
    const rule = base({
      then: [{ action: 'PULL', buckets: ['NEW', 'WINBACK_NEW', 'RETURNS'] }],
      limits: { perBucket: { NEW: 100, WINBACK_NEW: 20, RETURNS: 'UNLIMITED' } },
    });
    expect(validateRule(rule).ok).toBe(true);
  });
  it('«الأسبوع الجاي من 4 لـ6: الاسترجاع القديم للدور X»', () => {
    const rule = base({
      when: { kind: 'SCHEDULE', schedule: { kind: 'RELATIVE', unit: 'WEEK', offset: 1, window: { from: '16:00', to: '18:00' } } },
      then: [{ action: 'PULL', buckets: ['WINBACK_OLD'] }],
    });
    expect(validateRule(rule).ok).toBe(true);
    expect(validateAssignment({ id: 'a2', ruleId: 'r1', userIds: [], roleIds: ['role-x'] }).ok).toBe(true);
  });
});

describe('the validators refuse each bad shape, in one Arabic sentence', () => {
  it('a field that is not in the registry — and no customer field exists to reference', () => {
    for (const field of ['order.customerName', 'order.phone', 'order.address', 'order.total', 'nope']) {
      const r = refused(base({ filters: cond(field, 'is', 'x') }));
      expect(r.field).toContain('field');
    }
  });
  it('an operator the field does not accept, or that does not exist', () => {
    refused(base({ filters: cond('order.source', 'gt', 'x') }));
    refused(base({ filters: cond('order.age', 'matches', 3) }));
    refused(base({ filters: cond('agent.inShift', 'in', [true]) }));
  });
  it('a value of the wrong type, out of the field list, or badly shaped', () => {
    refused(base({ filters: cond('order.age', 'gt', 'soon') }));
    refused(base({ filters: cond('order.cancelReason', 'is', 'BECAUSE') }));
    refused(base({ filters: cond('order.age', 'between', [9, 1]) }));
    refused(base({ filters: cond('order.age', 'between', [1]) }));
    refused(base({ filters: cond('order.source', 'in', []) }));
    refused(base({ filters: cond('order.age', 'olderThan', -1) }));
    refused(base({ filters: cond('time.date', 'is', '2026-13-45') }));
  });
  it('a selection nested too deep, too wide, or with a stray key', () => {
    let deep: Record<string, unknown> = { op: 'AND', items: [{ field: 'order.age', operator: 'gt', value: 1 }] };
    for (let i = 0; i < 4; i++) deep = { op: 'OR', items: [deep] };
    refused(base({ filters: deep }));
    refused(base({ filters: { op: 'AND', items: Array.from({ length: 21 }, () => ({ field: 'order.age', operator: 'gt', value: 1 })) } }));
    refused(base({ filters: { op: 'XOR', items: [] } }));
    refused(base({ filters: { op: 'AND', items: [{ field: 'order.age', operator: 'gt', value: 1, extra: 1 }] } }));
  });
  it('a rule that carries a person, an unknown key, or a long or bad id/name', () => {
    expect(refused(base({ userIds: ['u1'] })).errorAr).toContain('أشخاص');
    expect(refused(base({ who: ['u1'] })).errorAr).toContain('أشخاص');
    refused(base({ mystery: 1 }));
    refused(base({ id: 'bad id!' }));
    refused(base({ id: 'x'.repeat(65) }));
    refused(base({ nameAr: '' }));
    refused(base({ nameAr: 'ا'.repeat(81) }));
    refused(base({ enabled: 'yes' }));
  });
  it('an action or a piece that is not in the registry, bad params, or a blend the action does not allow', () => {
    refused(base({ then: [{ action: 'DELETE_ORDER' }] }));
    refused(base({ then: [] }));
    refused(base({ then: [{ action: 'PULL', buckets: ['NOPE'] }] }));
    refused(base({ then: [{ action: 'PULL', buckets: ['NEW', 'NEW'] }] }));
    refused(base({ then: [{ action: 'PULL', buckets: ['NEW'], stack: { none: false, pieces: [{ piece: 'RANDOM', on: true, params: {} }] } }] }));
    refused(base({ then: [{ action: 'PULL', buckets: ['NEW'], stack: { none: true, pieces: [{ piece: 'OLDEST', on: true, params: {} }] } }] }));
    refused(base({ then: [{ action: 'PULL', buckets: ['RETURNS'], stack: { none: false, pieces: [{ piece: 'FRESH_UNDER', on: true, params: { minutes: 5 } }] } }] }));
    refused(base({ then: [{ action: 'PULL', buckets: ['NEW'], stack: { none: false, pieces: [{ piece: 'OLDEST', on: true, params: {} }, { piece: 'OLDEST', on: false, params: {} }] } }] }));
    refused(base({ then: [{ action: 'QUOTA', per: 'FOREVER', limit: 1 }] }));
    refused(base({ then: [{ action: 'PULL', buckets: ['NEW'], surprise: 1 }] }));
    refused(base({ blend: 'MIX' }));
  });
  it('a bad schedule, event, limit or end — and a one-off rule without an end', () => {
    refused(base({ when: { kind: 'SCHEDULE', schedule: { kind: 'ONCE', date: 'tomorrow' } } }));
    refused(base({ when: { kind: 'SCHEDULE', schedule: { kind: 'RANGE', from: '2026-12-10', to: '2026-12-01' } } }));
    refused(base({ when: { kind: 'SCHEDULE', schedule: { kind: 'RECURRING', weekdays: [7] } } }));
    refused(base({ when: { kind: 'SCHEDULE', schedule: { kind: 'RECURRING', weekdays: [], window: { from: '25:00', to: '26:00' } } } }));
    refused(base({ when: { kind: 'EVENT', event: 'FULL_MOON' } }));
    refused(base({ when: { kind: 'EVENT', event: 'QUEUE_OVER' } }));
    refused(base({ when: { kind: 'EVENT', event: 'NEW_EMPTY', threshold: 3 } }));
    refused(base({ limits: { perDay: -1 } }));
    refused(base({ limits: { perBucket: { NOPE: 1 } } }));
    refused(base({ limits: { forever: 1 } }));
    refused(base({ end: {} }));
    refused(base({ oneOff: true, end: null }));
  });
  it('the order value filters and orders: a decimal bound, ranges in order; bad ones are refused', () => {
    expect(validateRule(base({ filters: cond('order.value', 'between', [21, 35.5]) })).ok).toBe(true);
    refused(base({ filters: cond('order.value', 'is', 21) }));
    refused(base({ filters: cond('order.value', 'gt', -1) }));
    refused(base({ filters: cond('order.value', 'gt', 1.2345) }));
    const stack = (ranges: unknown) => ({ none: false, pieces: [{ piece: 'VALUE_RANGE_FIRST', on: false, params: { ranges } }] });
    expect(validateRule(base({ then: [{ action: 'PULL', buckets: ['NEW'], stack: stack([{ from: 21, to: 35 }, { from: 0, to: 20.5 }]) }] })).ok).toBe(true);
    refused(base({ then: [{ action: 'PULL', buckets: ['NEW'], stack: stack([]) }] }));
    refused(base({ then: [{ action: 'PULL', buckets: ['NEW'], stack: stack([{ from: 9, to: 1 }]) }] }));
    refused(base({ then: [{ action: 'PULL', buckets: ['NEW'], stack: stack([{ from: 1, to: 9, price: 3 }]) }] }));
  });
  it('accepts an event with its number, an explicit «بلا», and each of the thirteen actions', () => {
    expect(validateRule(base({ when: { kind: 'EVENT', event: 'QUEUE_OVER', threshold: 50 } })).ok).toBe(true);
    expect(validateRule(base({ then: [{ action: 'PULL', buckets: ['NEW'], stack: { none: true, pieces: [] } }] })).ok).toBe(true);
    const sample: Record<string, Record<string, unknown>> = {
      PULL: { buckets: ['NEW'], stack: { none: false, pieces: [{ piece: 'SOURCE_RANK', on: false, params: { ranking: ['Facebook Ads', 'Manual'] } }] } },
      QUOTA: { per: 'DAY', limit: 'UNLIMITED' },
      POSTPONE: { bucket: 'NEW', minutes: 30 },
      NOTIFY: { textAr: 'الطابور كبير' },
      ALERT: { textAr: 'طلب جديد من تيليجرام' },
      CYCLE: { slots: [{ nameAr: 'الجديد', bucket: 'NEW', take: 2 }, { nameAr: 'لا رد', bucket: 'NO_ANSWER_DUE', take: 1, filter: { op: 'AND', items: [{ field: 'order.attempts', operator: 'gte', value: 1 }] } }] },
      TWINS: { on: false },
      FEED: { bucket: 'WINBACK_NEW', lanes: ['LIST', 'POOL'] },
      LIST_POLICY: { expireDays: 3, idleShifts: 1 },
      DUPLICATE: { verdict: 'CANCEL_NEW' },
      DUPLICATE_WINDOW: { hours: 24 },
      SWITCH_RULE: { ruleId: 'r1', on: false },
      SWITCH_PLAN: { planId: 'p1' },
    };
    for (const def of ACTIONS) {
      const blend = def.blend[0];
      const trigger = def.triggers?.[0];
      expect(validateRule(base({ blend, ...(trigger && { trigger }), ...(trigger === 'PERIODIC' && { everyMinutes: 60 }), then: [{ action: def.key, ...sample[def.key] }] })).ok, def.key).toBe(true);
    }
  });
});

describe('the lanes of a cycle (P2)', () => {
  const cycle = (slots: unknown) => base({ then: [{ action: 'CYCLE', slots }] });
  const lane = (over: Record<string, unknown> = {}) => ({ nameAr: 'الجديد', bucket: 'NEW', take: 2, ...over });
  it('are refused in one Arabic sentence: none, too many, a repeated name, an unknown basket, a take out of range, a condition that is not about the order', () => {
    refused(cycle([]));
    refused(cycle(Array.from({ length: 9 }, (_, i) => lane({ nameAr: `م${i}` }))));
    refused(cycle([lane(), lane()]));
    refused(cycle([lane({ bucket: 'NOPE' })]));
    refused(cycle([lane({ take: 0 })]));
    refused(cycle([lane({ take: 101 })]));
    refused(cycle([lane({ nameAr: '  ' })]));
    refused(cycle([lane({ extra: 1 })]));
    refused(cycle([lane({ filter: { op: 'AND', items: [{ field: 'agent.role', operator: 'is', value: 'x' }] } })]));
    expect(validateRule(cycle([lane(), lane({ nameAr: 'لا رد', bucket: 'NO_ANSWER_DUE', take: 1 })])).ok).toBe(true);
  });
  it('a cycle is a «يستبدل» and a TWINS word too; neither is for the other triggers', () => {
    expect(validateRule(base({ blend: 'ADD', then: [{ action: 'CYCLE', slots: [lane()] }] })).ok).toBe(false);
    expect(validateRule(base({ blend: 'ADD', then: [{ action: 'TWINS', on: true }] })).ok).toBe(false);
    expect(validateRule(base({ trigger: 'INTAKE', blend: 'ADD', then: [{ action: 'TWINS', on: true }] })).ok).toBe(false);
  });
});

describe('the feeds and the list policy (P3)', () => {
  const feed = (over: Record<string, unknown> = {}) => base({ then: [{ action: 'FEED', bucket: 'WINBACK_NEW', lanes: ['LIST'], ...over }] });
  it('a feed names a win-back basket and at least one real source, without repeating it', () => {
    expect(validateRule(feed({ lanes: ['POOL', 'LIST', 'RETURNED'] })).ok).toBe(true);
    refused(feed({ bucket: 'NEW' }));
    refused(feed({ lanes: [] }));
    refused(feed({ lanes: ['BANK'] }));
    refused(feed({ lanes: ['LIST', 'LIST'] }));
    refused(feed({ bucket: undefined }));
  });
  const policy = (over: Record<string, unknown> = {}, rule: Record<string, unknown> = {}) =>
    base({ trigger: 'PERIODIC', everyMinutes: 60, blend: 'ADD', then: [{ action: 'LIST_POLICY', expireDays: 3, idleShifts: 1, ...over }], ...rule });
  it('the list policy is a «كل فترة» rule with days 1..90 and shifts 1..14', () => {
    expect(validateRule(policy()).ok).toBe(true);
    refused(policy({ expireDays: 0 }));
    refused(policy({ expireDays: 91 }));
    refused(policy({ idleShifts: 0 }));
    refused(policy({ idleShifts: 15 }));
    refused(base({ then: [{ action: 'LIST_POLICY', expireDays: 3, idleShifts: 1 }] })); // not for «لما تضغط اسحب»
  });
});

describe('assignments, plans and the whole document', () => {
  it('an assignment names somebody; a plan is only names and ids', () => {
    expect(validateAssignment({ id: 'a', ruleId: 'r1', userIds: [], roleIds: [] }).ok).toBe(false);
    expect(validateAssignment({ id: 'a', ruleId: 'r1', userIds: ['u'], roleIds: [], x: 1 }).ok).toBe(false);
    expect(validatePlan({ id: 'p1', nameAr: 'خطة', enabled: true, ruleIds: ['r1'] }).ok).toBe(true);
    expect(validatePlan({ id: 'p1', nameAr: 'خطة', enabled: true, ruleIds: ['r1'], users: ['u'] }).ok).toBe(false);
  });
  it('the empty document is valid, and a full one cross-checks its references', () => {
    expect(validateEngineDocument(EMPTY_ENGINE_DOCUMENT).ok).toBe(true);
    const doc = {
      version: 1,
      enabled: true,
      rules: [base(), base({ id: 'r2', then: [{ action: 'SWITCH_RULE', ruleId: 'r1', on: true }] })],
      plans: [{ id: 'p1', nameAr: 'خطة', enabled: true, ruleIds: ['r1', 'r2'] }],
      assignments: [{ id: 'a1', ruleId: 'r1', userIds: ['u1'], roleIds: [] }],
    };
    const ok = validateEngineDocument(doc);
    expect(ok.ok).toBe(true);
    const bad = (patch: Record<string, unknown>) => {
      const r = validateEngineDocument({ ...doc, ...patch });
      expect(r.ok).toBe(false);
      if (!r.ok) expect(HAS_ARABIC.test(r.errorAr)).toBe(true);
    };
    bad({ rules: [base(), base()] });
    bad({ plans: [{ id: 'p1', nameAr: 'خطة', enabled: true, ruleIds: ['ghost'] }] });
    bad({ assignments: [{ id: 'a1', ruleId: 'ghost', userIds: ['u1'], roleIds: [] }] });
    bad({ rules: [base({ then: [{ action: 'SWITCH_PLAN', planId: 'ghost' }] })] });
    bad({ version: 2 });
    bad({ extra: true });
    expect(validateEngineDocument('nope').ok).toBe(false);
    expect(validateEngineDocument(null).ok).toBe(false);
  });
  it('a refusal names the field it is about', () => {
    const r = validateEngineDocument({ ...EMPTY_ENGINE_DOCUMENT, rules: [base({ filters: cond('order.age', 'gt', 'x') })] });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.field).toBe('rules.0.filters.items.0.value');
  });
  it('a valid rule comes back as the typed value', () => {
    const r = validateRule(base());
    expect(r.ok && (r.value satisfies Rule).id).toBe('r1');
  });
});
