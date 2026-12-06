import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { defaultRules } from '@/lib/confirmation-center/rules-engine/defaults';
import { validateRule } from '@/lib/confirmation-center/rules-engine/model';
import { DUPLICATE_VERDICTS } from '@/lib/confirmation-center/rules-engine/registry';
import { describeRule } from '../model';
import { emptyDuplicatesForm, formOfDuplicates, isDuplicatesRule, isWindowRule, readHours, ruleOfDuplicates, togglePicked, twinOffers, validateDuplicates, verdictOffers, windowHours, windowRuleFor, WINDOW_RULE_ID } from './model';

/**
 * P4-8 — THE DUPLICATES FORM'S PURE PIECES. The twin facts, the verdicts and the window's limits are the registry's; the owner's own default table (a–i) goes through the form and comes back byte-equal;
 * a rule that does nothing is refused in one sentence; the window is ONE rule, never deleted (switched off); and no verdict, situation or number is written in the form's source.
 */
const duplicates = defaultRules().filter(isDuplicatesRule);

describe('what the form offers is the registry\'s', () => {
  it('the twin facts are the WIRED ones with a list of values — never the count', () => {
    const keys = twinOffers().map((o) => o.field.replace('intake.twin.', ''));
    expect(keys).toEqual(['stage', 'inHand', 'quantity', 'variant', 'offer', 'lines', 'identity']);
    expect(twinOffers().every((o) => o.values.length >= 2)).toBe(true);
  });

  it('the verdicts are exactly the registry\'s seven', () => {
    expect(verdictOffers().map((v) => v.value)).toEqual([...DUPLICATE_VERDICTS]);
  });

  it('NEGATIVE: the form\'s source names no verdict, no situation value and no hour', () => {
    const src = readFileSync(new URL('./model.ts', import.meta.url), 'utf8');
    for (const word of [...DUPLICATE_VERDICTS, 'NEW_LARGER', 'NEW_INSIDE', 'SHIPPED', 'CONFIRMED']) expect(src).not.toContain(word);
  });
});

describe('the owner\'s default table goes through the form and comes back as it was', () => {
  it('there are nine rules in it, and the list policy is not one of them', () => {
    expect(duplicates).toHaveLength(9);
    expect(defaultRules().some((r) => r.id === 'default-list-policy' && isDuplicatesRule(r))).toBe(false);
  });

  it.each(duplicates.map((r) => [r.id, r] as const))('%s: open → save changes nothing', (_id, rule) => {
    expect(ruleOfDuplicates(formOfDuplicates(rule))).toEqual(rule);
  });

  it.each(duplicates.map((r) => [r.id, r] as const))('%s: says a sentence that starts «لما يدخل طلب» and names its verdict', (_id, rule) => {
    const said = describeRule(rule);
    expect(said.startsWith('لما يدخل طلب: ')).toBe(true);
    expect(said).not.toContain('ترتيب');
  });
});

describe('building one', () => {
  const named = (patch: Partial<ReturnType<typeof emptyDuplicatesForm>>) => ({ ...emptyDuplicatesForm('dup-x'), nameAr: 'قاعدتي', ...patch });
  const stage = twinOffers()[0];

  it('a verdict and one picked value make an ordinary INTAKE rule the engine accepts', () => {
    const form = togglePicked(named({ verdict: 'CANCEL_NEW' }), stage.field, stage.values[0].value);
    const rule = ruleOfDuplicates(form);
    expect(rule).toMatchObject({ trigger: 'INTAKE', section: 'DUPLICATES', blend: 'ADD', then: [{ action: 'DUPLICATE', verdict: 'CANCEL_NEW' }], filters: { op: 'AND', items: [{ field: stage.field, operator: 'is', value: stage.values[0].value }] } });
    expect(validateDuplicates(form).ok).toBe(true);
    expect(validateRule(rule).ok).toBe(true);
  });

  it('two picked values of one fact are «من بين»; picking again takes one out; none left = the fact says nothing', () => {
    let form = named({ verdict: 'KEEP_NEW' });
    form = togglePicked(togglePicked(form, stage.field, stage.values[0].value), stage.field, stage.values[1].value);
    expect(ruleOfDuplicates(form).filters?.items[0]).toMatchObject({ operator: 'in', value: [stage.values[0].value, stage.values[1].value] });
    form = togglePicked(togglePicked(form, stage.field, stage.values[0].value), stage.field, stage.values[1].value);
    expect(ruleOfDuplicates(form).filters).toBeNull();
  });

  it('the alert always goes to the supervisors, so the rule needs nobody assigned', () => {
    const rule = ruleOfDuplicates(named({ alertAr: 'انتبهوا' }));
    expect(rule.then).toEqual([{ action: 'ALERT', textAr: 'انتبهوا', toSupervisors: true }]);
    expect(validateDuplicates(named({ alertAr: 'انتبهوا' })).ok).toBe(true);
  });

  it('NEGATIVE: no name, or nothing to do, is refused in one sentence', () => {
    const noName = validateDuplicates({ ...emptyDuplicatesForm('dup-x'), verdict: 'KEEP_NEW' });
    expect(!noName.ok && noName.errorAr).toMatch(/سمّي/);
    const nothing = validateDuplicates(named({}));
    expect(!nothing.ok && nothing.errorAr).toMatch(/قرار أو اكتبي تنبيه/);
  });

  it('what the form does not edit stays: a condition on the count, and a second action', () => {
    const rule = { ...duplicates[0], filters: { op: 'AND' as const, items: [...(duplicates[0].filters?.items ?? []), { field: 'intake.twin.count', operator: 'gte' as const, value: 2 }] } };
    expect(ruleOfDuplicates(formOfDuplicates(rule))).toEqual(rule);
  });
});

describe('the window', () => {
  const base = defaultRules();

  it('with no window rule the store says nothing (the same store-day)', () => {
    expect(windowHours(base)).toBeNull();
  });

  it('one number makes ONE window rule; changing it changes that rule, never a second', () => {
    const first = windowRuleFor(base, 48)!;
    expect(first).toMatchObject({ id: WINDOW_RULE_ID, trigger: 'INTAKE', then: [{ action: 'DUPLICATE_WINDOW', hours: 48 }] });
    expect(isWindowRule(first) && !isDuplicatesRule(first)).toBe(true);
    expect(validateRule(first).ok).toBe(true);
    const next = windowRuleFor([...base, first], 24)!;
    expect(next.id).toBe(first.id);
    expect(next.then).toEqual([{ action: 'DUPLICATE_WINDOW', hours: 24 }]);
    expect(windowHours([...base, next])).toBe(24);
  });

  it('empty = back to the store-day: the rule goes OFF, it is not deleted; with nothing to switch off, nothing is written', () => {
    const on = windowRuleFor(base, 72)!;
    const off = windowRuleFor([...base, on], null)!;
    expect(off).toMatchObject({ id: on.id, enabled: false });
    expect(windowHours([...base, off])).toBeNull();
    expect(windowRuleFor(base, null)).toBeNull();
  });

  it.each([['', null], ['36', 36], ['1', 1], ['168', 168]])('«%s» reads as %s', (text, hours) => {
    expect(readHours(text)).toEqual({ ok: true, hours });
  });

  it.each(['0', '169', '2.5', 'abc', '-3'])('NEGATIVE: «%s» is refused with the limits in the sentence', (text) => {
    const r = readHours(text);
    expect(!r.ok && r.errorAr).toMatch(/1.*168/);
  });
});
