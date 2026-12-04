import { describe, expect, it } from 'vitest';
import { applyChange } from '@/lib/confirmation-center/rules-engine/guard';
import { validateRule, type Rule } from '@/lib/confirmation-center/rules-engine/model';
import { BUCKETS, SORT_PIECES } from '@/lib/confirmation-center/rules-engine/registry';
import { RULE_TEMPLATES, templateRule } from '@/lib/confirmation-center/rules-engine/templates';
import { describeRule } from './describe';
import { ruleOfSentence, sentenceOfRule, templateOffers } from './sentence';
import { guardOf } from './world.fixture';

const template = (key: (typeof RULE_TEMPLATES)[number]['key'], input: Parameters<typeof templateRule>[1] = { id: 't' }): Rule => {
  const r = templateRule(key, input);
  if (!r.ok) throw new Error(r.errorAr);
  return r.value.rule;
};
const X = { users: ['X'] };

describe('describeRule — the three owner examples', () => {
  it('«موظفة X · مرتجع · أقدم من 3 أيام · 20 طلب · بكرا الساعة 2 · مرة وحدة»', () => {
    expect(describeRule(template('WINBACK_RETURNS_TOMORROW'), X)).toBe('بكرا الساعة 2: موظفة X تسحب مرتجع واسترجاع قديم · أقدم من 3 أيام · 20 طلب · مرة وحدة');
  });
  it('«كل يوم: موظفة X 100 جديد و20 استرجاع، والباقي بلا حد»', () => {
    expect(describeRule(template('DAILY_NUMBERS'), X)).toBe('كل يوم: موظفة X 100 جديد و20 استرجاع، والباقي بلا حد');
  });
  it('«الأسبوع الجاي من 4 لـ6: … للدور X»', () => {
    expect(describeRule(template('NEXT_WEEK_ROLE_WINBACK'), { roles: ['X'] })).toBe('الأسبوع الجاي من 4 لـ6: الدور X تسحب استرجاع قديم وجديد · مرة وحدة');
  });
});

describe('describeRule — the rest of the sentences', () => {
  const rule = (patch: Partial<Rule>): Rule => ({ ...template('NIGHT_FIRST'), ...patch });
  const pull = (buckets: string[], extra: Record<string, unknown> = {}): Rule['then'] => [{ action: 'PULL', buckets, ...extra }];
  const daily: Rule['when'] = { kind: 'SCHEDULE', schedule: { kind: 'RECURRING', weekdays: [] } };

  it('night first: the ordering piece alone, no person', () => {
    expect(describeRule(template('NIGHT_FIRST'))).toBe('كل يوم: طلبات من 10 لـ6 أول');
  });
  it('with a person, an ordering rule says «ترتّب»', () => {
    expect(describeRule(template('NIGHT_FIRST'), X)).toBe('كل يوم: موظفة X ترتّب · طلبات من 10 لـ6 أول');
  });
  it('source ranking then oldest', () => {
    expect(describeRule(template('SOURCE_THEN_OLDEST', { id: 't', sources: ['a'] }))).toBe('كل يوم: ترتيب المصادر ثم الأقدم أول');
  });
  it('the value range first is named, a piece that is off is left out', () => {
    expect(describeRule(template('VALUE_RANGE_FIRST'))).toBe('كل يوم: نطاق القيمة أول');
    const off = rule({ then: pull(['NEW'], { stack: { none: false, pieces: [{ piece: 'OLDEST', on: false, params: {} }] } }), blend: 'REPLACE' });
    expect(describeRule(off, X)).toBe('كل يوم: موظفة X تسحب جديد');
  });
  it('«بلا» is said', () => {
    expect(describeRule(rule({ blend: 'REPLACE', then: pull(['NEW'], { stack: { none: true, pieces: [] } }) }), X)).toBe('كل يوم: موظفة X تسحب جديد · بلا ترتيب');
  });
  it('days of the week and a window', () => {
    const when: Rule['when'] = { kind: 'SCHEDULE', schedule: { kind: 'RECURRING', weekdays: [0, 2], window: { from: '09:00', to: '14:30' } } };
    expect(describeRule(rule({ when, blend: 'REPLACE', then: pull(['NEW', 'NO_ANSWER_DUE']) }), X)).toBe('كل الأحد والثلاثاء من 9 لـ2:30: موظفة X تسحب جديد ولا رد');
  });
  it('two people, and a person plus a role, take the plural', () => {
    expect(describeRule(rule({ when: daily, blend: 'REPLACE', then: pull(['NEW']) }), { users: ['X', 'Y'], roles: ['Z'] })).toBe('كل يوم: موظفة X وموظفة Y والدور Z يسحبوا جديد');
  });
  it('one date, a range, an event', () => {
    expect(describeRule(rule({ when: { kind: 'SCHEDULE', schedule: { kind: 'ONCE', date: '2026-12-05', at: '13:00' } }, blend: 'REPLACE', then: pull(['NEW']) }))).toBe('2026-12-05 الساعة 1: تسحب جديد · مرة وحدة');
    expect(describeRule(rule({ when: { kind: 'SCHEDULE', schedule: { kind: 'RANGE', from: '2026-12-01', to: '2026-12-07', weekdays: [1] } }, blend: 'REPLACE', then: pull(['RETURNS']) }))).toBe('من 2026-12-01 لـ2026-12-07 كل الاثنين: تسحب مرتجع');
    expect(describeRule(rule({ when: { kind: 'EVENT', event: 'QUEUE_OVER', threshold: 50 }, blend: 'REPLACE', then: pull(['NEW']) }))).toBe('لما الطابور يزيد عن 50: تسحب جديد');
  });
  it('quotas and the other blends', () => {
    expect(describeRule(rule({ when: daily, blend: 'ADD', then: pull(['NEW']), limits: { perDay: 20, perHour: 'UNLIMITED' } }), X)).toBe('كل يوم: موظفة X تسحب كمان جديد · بلا حد بالساعة · 20 باليوم');
    expect(describeRule(rule({ when: daily, blend: 'RESTRICT', then: pull(['NEW']), filters: { op: 'AND', items: [{ field: 'order.age', operator: 'lt', value: 120 }] } }), X)).toBe('كل يوم: موظفة X تسحب بس جديد · أحدث من ساعتين');
  });
  it('a one-off says so', () => {
    expect(describeRule(rule({ when: daily, blend: 'REPLACE', then: pull(['NEW']), oneOff: true, end: { count: 5 } }))).toBe('كل يوم: تسحب جديد · عابرة');
  });
  it('a condition on a field with named values uses their Arabic labels', () => {
    const r = rule({ when: daily, blend: 'REPLACE', then: pull(['NEW']), filters: { op: 'AND', items: [{ field: 'order.channelKind', operator: 'is', value: 'WHATSAPP' }] } });
    expect(describeRule(r)).toMatch(/^كل يوم: تسحب جديد · نوع القناة هو /);
  });
  it('no real name exists in a sentence made without names, and no customer word ever', () => {
    for (const t of RULE_TEMPLATES) expect(describeRule(template(t.key, { id: 't', sources: ['a'] }))).not.toMatch(/زبون|هاتف|عنوان|undefined|NaN/);
  });
});

describe('the sentence builder ⇄ rule + assignment', () => {
  const s = { userIds: ['a1'], roleIds: [], buckets: ['NEW' as const], from: '09:00', to: '12:00', weekdays: [1, 2] };

  it('builds a checked rule with its assignment, named by its own sentence', () => {
    const r = ruleOfSentence(s, 'r1');
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value.assignment).toEqual({ userIds: ['a1'], roleIds: [] });
    expect(r.value.rule.nameAr).toBe('كل الاثنين والثلاثاء من 9 لـ12: تسحب جديد');
    expect(validateRule(r.value.rule).ok).toBe(true);
    expect(applyChange(guardOf(), { kind: 'SAVE_RULE', ...r.value }).ok).toBe(true);
  });

  it('round-trips: sentence → rule → sentence', () => {
    const r = ruleOfSentence({ ...s, nameAr: 'اسمي' }, 'r1');
    expect(r.ok && sentenceOfRule(r.value.rule, r.value.assignment)).toEqual({ ...s, nameAr: 'اسمي' });
  });

  it('nobody named = a rule with no assignment (it stays in the library)', () => {
    const r = ruleOfSentence({ ...s, userIds: [] }, 'r1');
    expect(r.ok && r.value.assignment).toBeUndefined();
  });

  it('refuses with the engine’s Arabic: no bucket, half a window, a name that is too long', () => {
    for (const bad of [{ ...s, buckets: [] }, { ...s, to: '' }, { ...s, nameAr: 'ا'.repeat(90) }]) {
      const r = ruleOfSentence(bad, 'r1');
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.errorAr).toMatch(/[؀-ۿ]/);
    }
  });

  it('a rule the sentence cannot say (tomorrow at 2, a quota, an ordering) opens in the form instead', () => {
    expect(sentenceOfRule(template('WINBACK_RETURNS_TOMORROW'))).toBeNull();
    expect(sentenceOfRule(template('DAILY_NUMBERS'))).toBeNull();
    expect(sentenceOfRule(template('NIGHT_FIRST'))).toBeNull();
  });
});

describe('the templates the empty state offers', () => {
  it('only the ones that reach for nothing the registry has not wired', () => {
    const offers = templateOffers({ id: 'fresh', sources: ['a'] });
    const plannedBuckets = BUCKETS.filter((b) => b.status !== 'WIRED').map((b) => b.key as string);
    const plannedPieces = SORT_PIECES.filter((p) => p.status !== 'WIRED').map((p) => p.key as string);
    expect(offers.length).toBeGreaterThan(0);
    for (const o of offers) {
      const pull = o.rule.then.find((a) => a.action === 'PULL') as unknown as { buckets: string[]; stack?: { pieces: { piece: string }[] } };
      expect(pull.buckets.some((b) => plannedBuckets.includes(b)), o.key).toBe(false);
      expect((pull.stack?.pieces ?? []).some((p) => plannedPieces.includes(p.piece)), o.key).toBe(false);
      expect(validateRule(o.rule).ok, o.key).toBe(true);
      expect(applyChange(guardOf(), { kind: 'SAVE_RULE', rule: o.rule }).ok, o.key).toBe(true);
    }
    // the returns bucket is WIRED (RET), so the template that names it is offered; the one that names a PLANNED thing is not
    expect(offers.map((o) => o.key)).toContain('WINBACK_RETURNS_TOMORROW');
    expect(offers.map((o) => o.key)).toContain('DAILY_NUMBERS');
    expect(offers.map((o) => o.key)).toContain('NEXT_WEEK_ROLE_WINBACK');
  });
});
