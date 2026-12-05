import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  ACTIONS,
  ACTION_KEYS,
  BLEND_MODES,
  BUCKETS,
  BUCKET_KEYS,
  bucketOptions,
  EVENTS,
  FIELDS,
  FIELD_TYPES,
  OPERATORS,
  OPERATOR_KEYS,
  SORT_PIECES,
  SORT_PIECE_KEYS,
  TYPE_OPERATORS,
  fieldOptions,
  type Facts,
  type Operand,
  type OptionReaders,
  type Value,
  wiredOnly,
} from './registry';

const HAS_ARABIC = /[؀-ۿ]/;
const op = (key: string) => OPERATORS.find((o) => o.key === key)!;
const t = (key: string, v: Value, o: Operand) => op(key).test(v, o);

describe('every operator, by itself', () => {
  it('is / isNot', () => {
    expect(t('is', 'a', 'a')).toBe(true);
    expect(t('is', 'a', 'b')).toBe(false);
    expect(t('is', null, 'a')).toBe(false);
    expect(t('isNot', 'a', 'b')).toBe(true);
    expect(t('isNot', 'a', 'a')).toBe(false);
    expect(t('isNot', null, 'a')).toBe(true);
  });
  it('in / notIn', () => {
    expect(t('in', 'a', ['a', 'b'])).toBe(true);
    expect(t('in', 'c', ['a', 'b'])).toBe(false);
    expect(t('in', null, ['a'])).toBe(false);
    expect(t('notIn', 'c', ['a', 'b'])).toBe(true);
    expect(t('notIn', 'a', ['a', 'b'])).toBe(false);
  });
  it('gt / gte / lt / lte compare like with like, and a missing value never passes', () => {
    expect(t('gt', 5, 4)).toBe(true);
    expect(t('gt', 4, 4)).toBe(false);
    expect(t('gte', 4, 4)).toBe(true);
    expect(t('lt', 3, 4)).toBe(true);
    expect(t('lt', 4, 4)).toBe(false);
    expect(t('lte', 4, 4)).toBe(true);
    expect(t('gt', null, 4)).toBe(false);
    expect(t('gt', '5', 4)).toBe(false);
    expect(t('lt', '2026-01-01', '2026-02-01')).toBe(true);
  });
  it('between is inclusive and refuses a missing value', () => {
    expect(t('between', 5, [5, 9])).toBe(true);
    expect(t('between', 9, [5, 9])).toBe(true);
    expect(t('between', 10, [5, 9])).toBe(false);
    expect(t('between', null, [5, 9])).toBe(false);
    expect(t('between', 5, [5])).toBe(false);
  });
  it('olderThan / newerThan read minutes', () => {
    expect(t('olderThan', 4321, 4320)).toBe(true);
    expect(t('olderThan', 4320, 4320)).toBe(false);
    expect(t('newerThan', 10, 30)).toBe(true);
    expect(t('newerThan', 30, 30)).toBe(false);
    expect(t('olderThan', null, 5)).toBe(false);
  });
  it('the registry has exactly one definition per operator key, each labelled in Arabic', () => {
    expect(OPERATORS.map((o) => o.key).sort()).toEqual([...OPERATOR_KEYS].sort());
    for (const o of OPERATORS) expect(HAS_ARABIC.test(o.labelAr), o.key).toBe(true);
  });
});

describe('every field of the registry', () => {
  it('has a unique key, an Arabic label, and operators valid for its type', () => {
    expect(new Set(FIELDS.map((f) => f.key)).size).toBe(FIELDS.length);
    for (const f of FIELDS) {
      expect(HAS_ARABIC.test(f.labelAr), f.key).toBe(true);
      expect(FIELD_TYPES).toContain(f.type);
      expect(f.operators.length, f.key).toBeGreaterThan(0);
      for (const o of f.operators) expect(TYPE_OPERATORS[f.type], `${f.key}: ${o}`).toContain(o);
    }
  });
  it('covers the four nouns and the order fields the program names', () => {
    expect(new Set(FIELDS.map((f) => f.noun))).toEqual(new Set(['ORDER', 'AGENT', 'QUEUE', 'TIME']));
    for (const key of ['order.bucket', 'order.status', 'order.age', 'order.source', 'order.channelKind', 'order.product', 'order.offer', 'order.cancelReason', 'order.region', 'order.attempts', 'order.lastOutcome', 'order.promisedIn', 'order.value', 'agent.role', 'agent.inShift', 'agent.inHand', 'time.hour', 'time.weekday', 'time.date']) {
      expect(FIELDS.some((f) => f.key === key), key).toBe(true);
    }
    for (const b of BUCKET_KEYS) for (const key of [`agent.doneToday.${b}`, `agent.quotaLeft.${b}`, `queue.count.${b}`, `queue.oldest.${b}`]) expect(FIELDS.some((f) => f.key === key), key).toBe(true);
  });
  it('reads its value from the facts, and a missing noun reads as null', () => {
    const zero = Object.fromEntries(BUCKET_KEYS.map((b) => [b, 0])) as Record<(typeof BUCKET_KEYS)[number], number>;
    const facts: Facts = {
      order: { bucket: 'NEW', confirmationStatus: 'NEW', ageMinutes: 90, source: 'Facebook Ads', channelKind: 'FACEBOOK', productId: 'p1', offerId: null, cancelReason: null, regionId: 'r1', attempts: 2, lastOutcome: 'NO_ANSWER', promisedInMinutes: -5, value: 27.5, currency: 'JOD' },
      agent: { role: 'confirmer', inShift: true, inHand: 3, doneToday: { ...zero, NEW: 7 }, quotaLeft: { ...zero, NEW: 93, RETURNS: null } },
      queue: { count: { ...zero, NEW: 12 }, oldestAgeMinutes: { ...zero, NEW: 300 } },
      time: { hour: 14, weekday: 2, date: '2026-12-01' },
    };
    const by = (k: string) => FIELDS.find((f) => f.key === k)!;
    expect(by('order.age').read(facts)).toBe(90);
    expect(by('order.source').read(facts)).toBe('Facebook Ads');
    expect(by('order.offer').read(facts)).toBeNull();
    expect(by('order.value').read(facts)).toBe(27.5);
    expect(by('agent.doneToday.NEW').read(facts)).toBe(7);
    expect(by('agent.quotaLeft.RETURNS').read(facts)).toBeNull();
    expect(by('queue.count.NEW').read(facts)).toBe(12);
    expect(by('time.hour').read(facts)).toBe(14);
    for (const f of FIELDS) expect(f.read({}), f.key).toBeNull();
  });
  it('reads live lists only through the injected readers', async () => {
    const readers: OptionReaders = {
      sources: async () => [{ value: 'Tiktok', labelAr: 'تيكتوك' }],
      products: async () => [],
      offers: async () => [],
      regions: async () => [],
      roles: async () => [],
    };
    expect(await fieldOptions(FIELDS.find((f) => f.key === 'order.source')!, readers)).toEqual([{ value: 'Tiktok', labelAr: 'تيكتوك' }]);
    const fixed = await fieldOptions(FIELDS.find((f) => f.key === 'order.cancelReason')!, readers);
    expect(fixed.length).toBeGreaterThan(3);
    for (const o of fixed) expect(HAS_ARABIC.test(o.labelAr)).toBe(true);
    expect(await fieldOptions(FIELDS.find((f) => f.key === 'order.age')!, readers)).toEqual([]);
  });
});

describe('guard: no registry field reaches a customer, a price or an order value', () => {
  const FORBIDDEN = /customer|phone|mobile|address|email|price|amount|total|revenue|\bcod\b|fee|discount|cash|name/i;
  it('no field key, label-key or fact key is one of those', () => {
    for (const f of FIELDS) expect(f.key, f.key).not.toMatch(FORBIDDEN);
  });
  it('the registry source mentions none of them outside comments', () => {
    const src = readFileSync(join(__dirname, 'registry.ts'), 'utf8');
    const code = src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
    // case-sensitive on purpose: the cancel-reason CODES (CUSTOMER_CHANGED_MIND…) are values, not customer fields
    expect(code).not.toMatch(/customer|phone|address|sellingPrice|totalAmount|deliveryFee|discountAmount|collectedAmount/);
  });
});

describe('the order value is read-only, and nothing in the registry can write money', () => {
  it('order.value takes the numeric comparisons only, and its piece starts OFF', () => {
    const f = FIELDS.find((x) => x.key === 'order.value')!;
    expect(f.type).toBe('decimal');
    expect([...f.operators].sort()).toEqual(['between', 'gt', 'gte', 'lt', 'lte']);
    expect(SORT_PIECES.find((p) => p.key === 'VALUE_RANGE_FIRST')!.defaultOn).toBe(false);
  });
  it('no action parameter or ordering parameter is a money field, and no entry carries a writer', () => {
    const MONEY = /price|total|value|money|cod|fee|discount|currency|cash|refund|commission/i;
    for (const a of ACTIONS) for (const p of a.params) expect(p.key, `${a.key}.${p.key}`).not.toMatch(MONEY);
    for (const piece of SORT_PIECES) for (const p of piece.params) expect(p.key, `${piece.key}.${p.key}`).toMatch(/^(ranking|excluded|from|to|minutes|percent|ranges)$/);
    for (const entry of [...FIELDS, ...ACTIONS, ...SORT_PIECES, ...BUCKETS, ...OPERATORS, ...EVENTS]) {
      for (const k of Object.keys(entry)) expect(k, `${entry.key}.${k}`).not.toMatch(/^(write|set|update|apply|save)/i);
    }
  });
});

describe('wired or planned: the editor lists only what really works', () => {
  const all = { fields: FIELDS, buckets: BUCKETS, operators: OPERATORS, sortPieces: SORT_PIECES, actions: ACTIONS, events: EVENTS };
  const entries = [...FIELDS, ...BUCKETS, ...OPERATORS, ...SORT_PIECES, ...ACTIONS, ...EVENTS];
  it('every entry has a status; WIRED needs a proof that is an existing test file; PLANNED has none', () => {
    for (const e of entries) {
      expect(['PLANNED', 'WIRED'], e.key).toContain(e.status);
      if (e.status === 'WIRED') {
        expect(e.proof, `${e.key}: WIRED without proof`).toBeTruthy();
        expect(existsSync(join(__dirname, '../../../..', e.proof!)), `${e.key}: proof is not a file`).toBe(true);
        expect(e.proof).toMatch(/\.test\.tsx?$/);
      } else {
        expect(e.proof).toBeUndefined();
      }
    }
  });
  it('the editor lists exactly the entries that have a proof; what no proof covers stays PLANNED', () => {
    const out = wiredOnly(all);
    expect(Object.values(out).flat().length).toBe(entries.filter((e) => e.status === 'WIRED').length);
    for (const list of Object.values(out)) for (const e of list) expect(e.status).toBe('WIRED');
    // Not proven yet (win-back is RE2b's, returns is RET's, the facts and the event RE5a's): the issues basket and its counters, and the effects somebody else carries out.
    const planned = new Set(entries.filter((e) => e.status === 'PLANNED').map((e) => e.key));
    for (const key of ['ISSUES', 'LIST', 'MOVE', 'queue.count.ISSUES', 'queue.oldest.ISSUES', 'agent.doneToday.ISSUES', 'agent.quotaLeft.ISSUES']) {
      expect(planned.has(key), key).toBe(true);
    }
    // RE5a: what the orders and her quota say are wired, with the event that reads her quota.
    for (const key of ['AGENT_DONE_QUOTA', 'order.cancelReason', 'order.lastOutcome', 'POSTPONE', 'NOTIFY', 'SWITCH_PLAN', 'agent.quotaLeft.NEW', 'agent.quotaLeft.RETURNS', 'queue.count.WINBACK_NEW', 'queue.oldest.RETURNS', 'agent.doneToday.WINBACK_OLD']) {
      expect(planned.has(key), key).toBe(false);
    }
  });
  it('the values of order.bucket come from the WIRED buckets: a planned one is absent, flipping it to WIRED (with proof) makes it appear (ISSUES stays hidden)', () => {
    const keys = (list: typeof BUCKETS) => bucketOptions(list).map((o) => o.value);
    expect(keys(BUCKETS)).toContain('RETURNS');
    expect(keys(BUCKETS)).not.toContain('ISSUES');
    expect(keys(BUCKETS)).toEqual(BUCKETS.filter((b) => b.status === 'WIRED').map((b) => b.key));
    expect(FIELDS.find((f) => f.key === 'order.bucket')?.values?.map((o) => o.value)).toEqual(keys(BUCKETS));
    const flipped = BUCKETS.map((b) => (b.key === 'ISSUES' ? { ...b, status: 'WIRED' as const, proof: 'x.test.ts' } : b));
    expect(keys(flipped)).toContain('ISSUES');
  });
  it('wiredOnly keeps a wired entry and drops the planned ones', () => {
    const one = { ...FIELDS[0], status: 'WIRED' as const, proof: 'x.test.ts' };
    const planned = { ...FIELDS[1], status: 'PLANNED' as const, proof: undefined };
    const out = wiredOnly({ ...all, fields: [one, planned], buckets: [], operators: [], sortPieces: [], actions: [], events: [] });
    expect(out.fields).toEqual([one]);
    expect(out.actions).toEqual([]);
  });
});

describe('every bucket, piece and action', () => {
  it('has all seven buckets, with sort keys from the pieces', () => {
    expect(BUCKETS.map((b) => b.key)).toEqual([...BUCKET_KEYS]);
    for (const b of BUCKETS) {
      expect(HAS_ARABIC.test(b.labelAr)).toBe(true);
      expect(b.sortKeys.length).toBeGreaterThan(0);
      for (const k of b.sortKeys) expect(SORT_PIECE_KEYS).toContain(k);
    }
  });
  it('has all eight ordering pieces, labelled, with params that carry a label', () => {
    expect(SORT_PIECES.map((p) => p.key).sort()).toEqual([...SORT_PIECE_KEYS].sort());
    for (const p of SORT_PIECES) {
      expect(HAS_ARABIC.test(p.labelAr)).toBe(true);
      for (const prm of p.params) expect(HAS_ARABIC.test(prm.labelAr)).toBe(true);
    }
  });
  for (const key of ACTION_KEYS) {
    it(`action ${key} is labelled, allows known blend modes, and its params are labelled`, () => {
      const def = ACTIONS.find((a) => a.key === key)!;
      expect(def).toBeDefined();
      expect(HAS_ARABIC.test(def.labelAr)).toBe(true);
      expect(def.blend.length).toBeGreaterThan(0);
      for (const m of def.blend) expect(BLEND_MODES).toContain(m);
      for (const prm of def.params) expect(HAS_ARABIC.test(prm.labelAr)).toBe(true);
    });
  }
  it('has the eight actions, and the events carry an Arabic label', () => {
    expect(ACTIONS.length).toBe(8);
    for (const e of EVENTS) expect(HAS_ARABIC.test(e.labelAr)).toBe(true);
  });
});
