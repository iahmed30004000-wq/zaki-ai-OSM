import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { filterPhrases } from '@/components/confirmation/rules-editor/simple/model/describe';
import { findEngineConflicts } from './conflicts';
import { validateRule, type Condition, type Rule, type Selection } from './model';
import { candidateOf, WINDOW_SELECT } from './pull';
import { relaxedWhere } from './pull-filter';
import { FIELDS, daysBefore, fieldByKey, isRelativeDay, resolveOperand, wiredOnly, type OrderFacts } from './registry';
import { matches } from './resolve';

/**
 * MAT-1 — the materials as units: the relative day («اليوم − N»), its validation, the creation day in the STORE's timezone, the facts of the window, the conflict checker's
 * word for a fact a basket does not carry, and the sentence. No number here is a default of the code: each one is the one the test hands the rule.
 */

const ORDER: OrderFacts = { bucket: 'NEW', confirmationStatus: 'NEW', ageMinutes: 10, source: null, channelKind: null, productId: null, offerId: null, cancelReason: null, regionId: null, attempts: 0, lastOutcome: null, promisedInMinutes: null, value: 10, currency: 'JOD' };
const cond = (field: string, operator: string, value: Condition['value']): Selection => ({ op: 'AND', items: [{ field, operator, value }] });
const rule = (filters: Selection | null, buckets: string[] = ['NEW']): Rule => ({
  id: 'r1', nameAr: 'قاعدة', enabled: true, locked: false, blend: 'REPLACE', when: { kind: 'SCHEDULE', schedule: { kind: 'RECURRING', weekdays: [] } }, filters, then: [{ action: 'PULL', buckets }], limits: {}, end: null, oneOff: false,
});

describe('the relative day', () => {
  it('«TODAY» and «TODAY-N» are relative days; nothing else is, and no real date can be mistaken for one', () => {
    for (const ok of ['TODAY', 'TODAY-0', 'TODAY-1', 'TODAY-30', 'TODAY-3650']) expect(isRelativeDay(ok)).toBe(true);
    for (const no of ['today', 'TODAY-', 'TODAY+1', 'TODAY-3651', 'TODAY-1.5', '2026-12-01', 'TOMORROW', 5, null]) expect(isRelativeDay(no)).toBe(false);
  });

  it('counts from the store’s day, by the calendar (month and year ends)', () => {
    expect(daysBefore('2026-12-01', 0)).toBe('2026-12-01');
    expect(daysBefore('2026-12-01', 1)).toBe('2026-11-30');
    expect(daysBefore('2026-01-01', 1)).toBe('2025-12-31');
    expect(daysBefore('2028-03-01', 1)).toBe('2028-02-29');
    expect(resolveOperand(['TODAY-2', '2026-11-01'], '2026-12-01')).toEqual(['2026-11-29', '2026-11-01']);
    expect(resolveOperand('TODAY', '2026-12-01')).toBe('2026-12-01');
  });

  it('a condition on a date reads it from the facts of the order, or of the time; with no day to count from it holds for nothing', () => {
    const withDay: OrderFacts = { ...ORDER, createdOn: '2026-11-30', today: '2026-12-01' };
    expect(matches(cond('order.createdOn', 'is', 'TODAY-1'), { order: withDay })).toBe(true);
    expect(matches(cond('order.createdOn', 'is', 'TODAY'), { order: withDay })).toBe(false);
    expect(matches(cond('order.createdOn', 'lt', 'TODAY'), { order: withDay })).toBe(true);
    expect(matches(cond('time.date', 'is', 'TODAY'), { time: { hour: 1, weekday: 2, date: '2026-12-01' } })).toBe(true);
    // No day: a string «TODAY» is never compared with a date.
    expect(matches(cond('order.createdOn', 'gt', 'TODAY-1'), { order: { ...ORDER, createdOn: '2026-11-30' } })).toBe(false);
    expect(matches(cond('order.createdOn', 'lt', 'TODAY'), { order: { ...ORDER, createdOn: '2026-11-30' } })).toBe(false);
  });

  it('a text field that holds the word «TODAY» is left alone (only a date field has relative days)', () => {
    expect(matches(cond('order.currency', 'is', 'TODAY'), { order: { ...ORDER, currency: 'TODAY', today: '2026-12-01' } })).toBe(true);
  });
});

describe('the engine door’s validation', () => {
  it('accepts the relative day and the real date on a date field; a document with only real dates reads exactly as before', () => {
    expect(validateRule(rule(cond('order.createdOn', 'is', 'TODAY'))).ok).toBe(true);
    expect(validateRule(rule(cond('order.createdOn', 'between', ['TODAY-5', 'TODAY-1']))).ok).toBe(true);
    expect(validateRule(rule(cond('order.createdOn', 'between', ['2026-11-01', 'TODAY']))).ok).toBe(true);
    expect(validateRule(rule(cond('time.date', 'gte', '2026-11-01'))).ok).toBe(true);
    expect(validateRule(rule(cond('order.age', 'gt', 60))).ok).toBe(true);
  });

  it.each([
    ['a wrong word', cond('order.createdOn', 'is', 'TODAYX')],
    ['a forward day', cond('order.createdOn', 'is', 'TODAY+1')],
    ['too far back', cond('order.createdOn', 'is', 'TODAY-9999')],
    ['a number', cond('order.createdOn', 'is', 3)],
    ['«between» backwards', cond('order.createdOn', 'between', ['TODAY-1', 'TODAY-5'])],
  ])('refuses %s with one Arabic sentence', (_name, filters) => {
    const checked = validateRule(rule(filters));
    expect(checked.ok).toBe(false);
    if (!checked.ok) expect(checked.errorAr).toMatch(/[؀-ۿ]/);
  });

  it('a relative day on a field that is not a date is refused as any wrong value is', () => {
    expect(validateRule(rule(cond('order.age', 'gt', 'TODAY'))).ok).toBe(false);
  });
});

describe('the creation day is the STORE’s day, never the server’s', () => {
  const row = (createdAt: string) => ({ id: 'o', createdAt: new Date(createdAt), source: 'Manual', productId: 'p1', offerId: null, regionId: null, rejectionReason: null, totalAmount: 10, currency: 'JOD', confirmationStatus: 'NEW', postponedUntil: null, nextFollowUpAt: null, postponeCount: 0, channel: null, _count: { contactAttempts: 0 }, contactAttempts: [] });
  const NOW = new Date('2026-11-30T21:30:00Z');

  it('21:00 UTC is already the next day at UTC+4, and the same day at UTC', () => {
    const dubai = candidateOf(row('2026-11-30T21:00:00Z'), 'NEW', NOW, 'Asia/Dubai').order;
    expect([dubai.createdOn, dubai.today]).toEqual(['2026-12-01', '2026-12-01']);
    const utc = candidateOf(row('2026-11-30T21:00:00Z'), 'NEW', NOW, 'UTC').order;
    expect([utc.createdOn, utc.today]).toEqual(['2026-11-30', '2026-11-30']);
  });

  it('the days since the last call is minutes since its createdAt; never called = empty; the seconds are as measured or empty', () => {
    const called = { ...row('2026-11-30T10:00:00Z'), _count: { contactAttempts: 2 }, contactAttempts: [{ result: 'NO_ANSWER', createdAt: new Date('2026-11-30T19:30:00Z'), durationSeconds: 45, nextFollowUpAt: null }] };
    const o = candidateOf(called, 'NO_ANSWER_DUE', NOW, 'UTC').order;
    expect([o.sinceLastCallMinutes, o.lastCallSeconds, o.sinceCancelMinutes, o.postponements]).toEqual([120, 45, null, 0]);
    const never = candidateOf(row('2026-11-30T10:00:00Z'), 'NEW', NOW, 'UTC').order;
    expect([never.sinceLastCallMinutes, never.lastCallSeconds]).toEqual([null, null]);
  });

  it('the database narrowing of the creation day is a superset in the store’s timezone', () => {
    const now = new Date('2026-12-01T10:00:00Z');
    expect(relaxedWhere(cond('order.createdOn', 'is', 'TODAY'), now, 'UTC')).toEqual({ createdAt: { gte: new Date('2026-12-01T00:00:00Z'), lt: new Date('2026-12-02T00:00:00Z') } });
    expect(relaxedWhere(cond('order.createdOn', 'is', 'TODAY'), now, 'Asia/Dubai')).toEqual({ createdAt: { gte: new Date('2026-11-30T20:00:00Z'), lt: new Date('2026-12-01T20:00:00Z') } });
    expect(relaxedWhere(cond('order.createdOn', 'lt', 'TODAY-1'), now, 'UTC')).toEqual({ createdAt: { lt: new Date('2026-11-30T00:00:00Z') } });
    expect(relaxedWhere(cond('order.createdOn', 'between', ['TODAY-3', 'TODAY-1']), now, 'UTC')).toEqual({ createdAt: { gte: new Date('2026-11-28T00:00:00Z'), lt: new Date('2026-12-01T00:00:00Z') } });
    // Without the store's timezone it narrows nothing (the registry's own operators judge it).
    expect(relaxedWhere(cond('order.createdOn', 'is', 'TODAY'), now)).toBeNull();
    expect(relaxedWhere(cond('order.createdOn', 'in', ['2026-12-01']), now, 'UTC')).toBeNull();
  });
});

describe('the registry offers the materials, and only as WIRED', () => {
  const KEYS = ['order.sinceLastCall', 'order.sinceCancel', 'order.createdOn', 'order.currency', 'order.postponements', 'order.lastCallSeconds'];
  it('each is WIRED with its proof and offered by the editor’s lists', () => {
    const offered = wiredOnly({ fields: FIELDS, buckets: [], operators: [], sortPieces: [], actions: [], events: [] }).fields.map((f) => f.key);
    for (const key of KEYS) {
      expect(fieldByKey(key)?.status).toBe('WIRED');
      expect(fieldByKey(key)?.proof).toMatch(/\.proof\.test\.ts$/);
      expect(offered).toContain(key);
    }
  });

  it('what is NOT wired is not offered: the shipping state and the open issues are held at one value by the pull’s own readiness, the replacement link by the basket', () => {
    for (const key of ['order.shippingStatus', 'order.openIssues', 'order.isReplacement', 'order.city', 'order.heldFor']) expect(fieldByKey(key)).toBeUndefined();
  });

  it('the ranges are only limits: no field or operand carries a default that behaves like a rule', () => {
    for (const key of KEYS) expect(fieldByKey(key)?.reason).not.toHaveProperty('default');
  });
});

describe('the checker says when a fact is not there', () => {
  const judge = (r: Rule) =>
    findEngineConflicts({ document: { version: 1, enabled: true, rules: [r], plans: [], assignments: [{ id: 'as', ruleId: r.id, userIds: ['a1'], roleIds: [] }] } },
      { timezone: 'UTC', agents: [{ id: 'a1', nameAr: 'موظفة', workFrom: 0, workTo: 1439, restDays: [], restToday: false, disabled: false, jobRoleIds: [], shiftsToday: [], attendance: { checkedIn: false, checkedOut: false, firstInAtMs: null, lastOutAtMs: null } }] },
      { buckets: ['NEW'], filters: {}, caps: {}, stack: {} }, undefined, new Date('2026-12-01T09:00:00Z')).filter((c) => c.code === 'FILTER_EMPTY');

  it('the time since the loss on the new basket, and the time since the last call on it, select nothing — and it says so', () => {
    const lost = judge(rule(cond('order.sinceCancel', 'gte', 100), ['NEW', 'NO_ANSWER_DUE']));
    expect(lost).toHaveLength(1);
    expect(lost[0].messageAr).toContain('دقائق من الإلغاء');
    expect(lost[0].messageAr).toContain('غير متاحة');
    expect(judge(rule(cond('order.lastCallSeconds', 'gte', 10), ['NEW']))).toHaveLength(1);
  });

  it('a basket that carries it, a rule that pulls from one of them, or an «or» that is not required, says nothing', () => {
    expect(judge(rule(cond('order.sinceCancel', 'gte', 100), ['WINBACK_OLD']))).toHaveLength(0);
    expect(judge(rule(cond('order.sinceCancel', 'gte', 100), ['NEW', 'RETURNS']))).toHaveLength(0);
    expect(judge(rule({ op: 'OR', items: [{ field: 'order.sinceCancel', operator: 'gte', value: 100 }, { field: 'order.age', operator: 'gt', value: 5 }] }, ['NEW']))).toHaveLength(0);
    expect(judge(rule(cond('order.createdOn', 'is', 'TODAY'), ['NEW']))).toHaveLength(0);
  });
});

describe('the sentence', () => {
  it('says the relative day and the time since in words', () => {
    expect(filterPhrases(cond('order.createdOn', 'is', 'TODAY'))).toEqual(['يوم إنشاء الطلب هو اليوم']);
    expect(filterPhrases(cond('order.createdOn', 'gte', 'TODAY-3'))[0]).toContain('اليوم − 3 يوم');
    expect(filterPhrases(cond('order.createdOn', 'between', ['TODAY-5', 'TODAY-1']))[0]).toContain('اليوم − 5 يوم و');
    expect(filterPhrases(cond('order.createdOn', 'is', '2026-11-29'))[0]).toContain('2026-11-29');
    expect(filterPhrases(cond('order.sinceLastCall', 'gte', 120))).toEqual(['من آخر اتصال أكتر من ساعتين']);
    expect(filterPhrases(cond('order.sinceCancel', 'lt', 2880))).toEqual(['من الإلغاء أقل من يومين']);
  });
});

describe('the facts hold no customer', () => {
  const code = (file: string): string => readFileSync(join(__dirname, file), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');
  it('the window reads codes, counts and times of the order and of its last call — never a note or a customer', () => {
    const names = [...(/const WINDOW_SELECT = \{([\s\S]*?)\} satisfies/.exec(code('pull.ts'))?.[1] ?? '').matchAll(/\b([a-zA-Z_]+):/g)].map((m) => m[1]);
    for (const forbidden of ['note', 'customer', 'customerId', 'phone', 'name', 'address', 'city', 'assignedToId', 'claimedById']) expect(names).not.toContain(forbidden);
    expect(Object.keys(WINDOW_SELECT)).toContain('postponeCount');
  });
  it('the order facts in the registry name no customer field', () => {
    expect(code('registry.ts')).not.toMatch(/fullName|rawPhone|customerName|\bphone\b|[aA]ddress|\bcity\b|email/);
  });
});
