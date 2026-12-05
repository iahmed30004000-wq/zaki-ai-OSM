import { describe, expect, it } from 'vitest';
import { emptyForm, formOfRule, previewOf, reduceForm, ruleOfForm, validateForm } from './rule-form';

/** «لما يخلص الجاهز» in the builder's form: the owner fills the minutes (no default); the rule stands alone and round-trips. */
const on = () => reduceForm(reduceForm(emptyForm('r1'), { type: 'NAME', nameAr: 'لما يخلص' }), { type: 'FALLBACK_ON', on: true });

describe('the form of «لما يخلص الجاهز»', () => {
  it('switching it on leaves the minutes EMPTY — nothing is chosen for the owner — and the save is refused in Arabic until he fills them', () => {
    const form = on();
    expect(form.fallback).toEqual({ minMinutes: null, maxAttempts: null });
    const checked = validateForm(form);
    expect(checked.ok).toBe(false);
    if (!checked.ok) expect(checked.errorAr).toContain('كم دقيقة');
  });

  it('filled, it is one rule with the one action (blend «يضيف», no basket), and it round-trips through the form', () => {
    const form = reduceForm(on(), { type: 'FALLBACK_SET', minMinutes: 30, maxAttempts: 4 });
    const rule = ruleOfForm(form);
    expect(rule.blend).toBe('ADD');
    expect(rule.then).toEqual([{ action: 'FALLBACK_NO_ANSWER', minMinutes: 30, maxAttempts: 4 }]);
    expect(validateForm(form).ok).toBe(true);
    expect(ruleOfForm(formOfRule(rule))).toEqual(rule);
    expect(previewOf(form).sentenceAr).toContain('لما يخلص الجاهز');
  });

  it('out of range, or mixed with a basket, is refused; switching it off takes the action out', () => {
    expect(validateForm(reduceForm(on(), { type: 'FALLBACK_SET', minMinutes: 5, maxAttempts: null })).ok).toBe(false);
    expect(validateForm(reduceForm(on(), { type: 'FALLBACK_SET', minMinutes: 200, maxAttempts: null })).ok).toBe(false);
    const mixed = reduceForm(reduceForm(on(), { type: 'FALLBACK_SET', minMinutes: 30, maxAttempts: null }), { type: 'BUCKET', key: 'NEW' });
    const refused = validateForm(mixed);
    expect(refused.ok).toBe(false);
    const off = reduceForm(reduceForm(on(), { type: 'FALLBACK_SET', minMinutes: 30, maxAttempts: null }), { type: 'FALLBACK_ON', on: false });
    expect(off.fallback).toBeNull();
    expect(ruleOfForm(off).then.some((a) => a.action === 'FALLBACK_NO_ANSWER')).toBe(false);
  });
});
