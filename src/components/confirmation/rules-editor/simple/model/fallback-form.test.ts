import { describe, expect, it } from 'vitest';
import { emptyForm, formOfRule, previewOf, reduceForm, ruleOfForm, validateForm, type FormAction, type RuleForm } from './rule-form';

/** «لما يخلص الجاهز» in the builder's form: the owner builds the list and its order and fills the minutes (no default); the rule stands alone and round-trips. */
const run = (...actions: FormAction[]): RuleForm => actions.reduce(reduceForm, reduceForm(emptyForm('r1'), { type: 'NAME', nameAr: 'لما يخلص' }));
const on: FormAction = { type: 'FALLBACK_ON', on: true };

describe('the form of «لما يخلص الجاهز»', () => {
  it('switching it on gives an EMPTY list and no minutes — nothing is chosen for the owner — and the save is refused in Arabic', () => {
    const form = run(on);
    expect(form.fallback).toEqual({ list: [], minMinutes: null, maxAttempts: null });
    const checked = validateForm(form);
    expect(checked.ok).toBe(false);
    if (!checked.ok) expect(checked.errorAr).toContain('القائمة فاضية');
    const added = validateForm(run(on, { type: 'FALLBACK_ADD', source: 'NO_ANSWER_1' }));
    expect(added.ok).toBe(false);
    if (!added.ok) expect(added.errorAr).toContain('كم دقيقة');
  });

  it('he adds, orders and removes items and picks each inner order; the rule carries exactly that, and round-trips', () => {
    const form = run(on, { type: 'FALLBACK_ADD', source: 'NO_ANSWER_1' }, { type: 'FALLBACK_ADD', source: 'NO_ANSWER_2' }, { type: 'FALLBACK_ADD', source: 'WINBACK_NEW' }, { type: 'FALLBACK_MOVE', index: 1, direction: 'up' }, { type: 'FALLBACK_ORDER', index: 0, order: 'OLDEST' }, { type: 'FALLBACK_SET', minMinutes: 30, maxAttempts: 4 });
    const rule = ruleOfForm(form);
    expect(rule.blend).toBe('ADD');
    expect(rule.then).toEqual([{ action: 'FALLBACK_LIST', list: [{ source: 'NO_ANSWER_2', order: 'OLDEST' }, { source: 'NO_ANSWER_1', order: 'NEAREST_DUE' }, { source: 'WINBACK_NEW', order: 'NEAREST_DUE' }], minMinutes: 30, maxAttempts: 4 }]);
    expect(validateForm(form).ok).toBe(true);
    expect(ruleOfForm(formOfRule(rule))).toEqual(rule);
    expect(previewOf(form).sentenceAr).toContain('لا رد 2 (محاولتين) (الأقدم) ثم لا رد 1 (محاولة وحدة) (أقرب موعد)');
    const removed = reduceForm(form, { type: 'FALLBACK_REMOVE', index: 0 });
    expect(removed.fallback?.list.map((i) => i.source)).toEqual(['NO_ANSWER_1', 'WINBACK_NEW']);
    expect(reduceForm(form, { type: 'FALLBACK_ADD', source: 'NO_ANSWER_1' })).toBe(form); // no item twice
  });

  it('a list of pool items alone needs no minutes; out-of-range minutes, or a basket beside the list, are refused; switching off takes the action out', () => {
    expect(validateForm(run(on, { type: 'FALLBACK_ADD', source: 'WINBACK_OLD' })).ok).toBe(true);
    const base = [on, { type: 'FALLBACK_ADD', source: 'NO_ANSWER_ANY' }] as FormAction[];
    expect(validateForm(run(...base, { type: 'FALLBACK_SET', minMinutes: 5, maxAttempts: null })).ok).toBe(false);
    expect(validateForm(run(...base, { type: 'FALLBACK_SET', minMinutes: 200, maxAttempts: null })).ok).toBe(false);
    expect(validateForm(run(...base, { type: 'FALLBACK_SET', minMinutes: 30, maxAttempts: null }, { type: 'BUCKET', key: 'NEW' })).ok).toBe(false);
    const off = run(...base, { type: 'FALLBACK_SET', minMinutes: 30, maxAttempts: null }, { type: 'FALLBACK_ON', on: false });
    expect(off.fallback).toBeNull();
    expect(ruleOfForm(off).then.some((a) => a.action === 'FALLBACK_LIST')).toBe(false);
  });
});
