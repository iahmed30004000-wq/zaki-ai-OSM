import { describe, expect, it } from 'vitest';
import { validateRule, type Action, type CycleSlot, type Rule } from '@/lib/confirmation-center/rules-engine/model';
import { ACTIONS, BUCKETS } from '@/lib/confirmation-center/rules-engine/registry';
import { emptyForm, formOfRule, ruleOfForm } from '../model';
import { blankEffect, effectFits, effectOf, effectOffers, moveValue, reduceBuilder, setEffect, setParam, setSlot, toggleValue } from './model';

/**
 * P6b-3 — THE EFFECTS ROW'S PURE PIECES. What it offers is the registry's WIRED actions with no trigger of their own and drawable parameters (never a list written here); a switched-on effect starts as
 * a rule the engine can read (but for what the owner must name); the form keeps effects it does not edit; the lanes of a cycle keep their own condition when edited.
 */
const BUCKET_KEYS = BUCKETS.filter((b) => b.status === 'WIRED').map((b) => b.key as string);
const withEffect = (id: string, action: Action, blend: Rule['blend'] = 'REPLACE'): Rule => ({ ...ruleOfForm({ ...emptyForm(id), nameAr: 'قاعدة', buckets: ['NEW'] }), blend, then: [{ action: 'PULL', buckets: ['NEW'] }, action] });
const offer = (key: string) => ACTIONS.find((a) => a.key === key)!;

describe('what is offered', () => {
  it('is read from the registry: WIRED · no trigger of its own · every parameter drawable — and never the pull, the quota, a duplicates piece or a switch', () => {
    const keys = effectOffers().map((a) => a.key);
    expect(keys.sort()).toEqual(['CYCLE', 'FEED', 'NOTIFY', 'POSTPONE', 'TWINS']);
    for (const never of ['PULL', 'QUOTA', 'ALERT', 'LIST_POLICY', 'DUPLICATE', 'DUPLICATE_WINDOW', 'SWITCH_RULE', 'SWITCH_PLAN']) expect(keys).not.toContain(never);
  });

  it('NEGATIVE: an action the registry flips to PLANNED stops being offered', () => {
    const wired = { actions: ACTIONS.map((a) => (a.key === 'POSTPONE' ? { ...a, status: 'PLANNED' as const, proof: undefined } : a)).filter((a) => a.status === 'WIRED') };
    expect(effectOffers(wired as never).map((a) => a.key)).not.toContain('POSTPONE');
    expect(effectOffers(wired as never).map((a) => a.key)).toContain('CYCLE');
  });

  it('an effect fits only the blends the registry names', () => {
    expect(effectFits(offer('CYCLE'), 'REPLACE')).toBe(true);
    expect(effectFits(offer('CYCLE'), 'ADD')).toBe(false);
    expect(effectFits(offer('NOTIFY'), 'ADD')).toBe(true);
    expect(effectFits(offer('NOTIFY'), 'REPLACE')).toBe(false);
  });
});

describe('a switched-on effect starts readable', () => {
  it.each(['FEED', 'TWINS', 'POSTPONE'])('%s: the engine accepts the blank one as it is', (key) => {
    const rule = withEffect('r', blankEffect(offer(key), BUCKET_KEYS));
    expect(validateRule(rule).ok).toBe(true);
  });

  it('CYCLE: the engine asks for the lane\'s name — one sentence — and nothing else', () => {
    const blank = blankEffect(offer('CYCLE'), BUCKET_KEYS);
    const bad = validateRule(withEffect('r', blank));
    expect(bad.ok).toBe(false);
    expect(!bad.ok && bad.errorAr).toMatch(/اسم المسار/);
    const named = setParam(blank, 'slots', [{ ...(blank.slots as CycleSlot[])[0], nameAr: 'الأولى' }]);
    expect(validateRule(withEffect('r', named)).ok).toBe(true);
  });

  it('FEED starts from the registry\'s own lanes and its own baskets, not a list written here', () => {
    const feed = blankEffect(offer('FEED'), BUCKET_KEYS);
    expect(feed.lanes).toEqual(['LIST', 'RETURNED', 'POOL']);
    expect(['WINBACK_NEW', 'WINBACK_OLD', 'RETURNS']).toContain(feed.bucket);
  });
});

describe('putting effects into the rule', () => {
  const then: Action[] = [{ action: 'PULL', buckets: ['NEW'] }, { action: 'TWINS', on: true }];

  it('setEffect replaces the same action, adds a new one after the rest, and takes one out with null — a second never appears', () => {
    expect(setEffect(then, 'TWINS', { action: 'TWINS', on: false })).toEqual([then[0], { action: 'TWINS', on: false }]);
    expect(setEffect(then, 'POSTPONE', { action: 'POSTPONE', bucket: 'NEW', minutes: 5 })).toHaveLength(3);
    expect(setEffect(then, 'TWINS', null)).toEqual([then[0]]);
    expect(effectOf(then, 'TWINS')).toEqual(then[1]);
  });

  it('the form keeps the effects it does not edit: open → save changes nothing, and the pull is still the pull', () => {
    const rule = withEffect('r', { action: 'TWINS', on: false });
    expect(ruleOfForm(formOfRule(rule))).toEqual(rule);
  });

  it('the reducer\'s EFFECT puts the action into `keep.then`, and null takes it out', () => {
    const form = reduceBuilder({ ...emptyForm('r'), nameAr: 'ق', buckets: ['NEW'] }, { type: 'EFFECT', key: 'TWINS', action: { action: 'TWINS', on: true } });
    expect(ruleOfForm(form).then.map((a) => a.action)).toEqual(['PULL', 'TWINS']);
    expect(ruleOfForm(reduceBuilder(form, { type: 'EFFECT', key: 'TWINS', action: null })).then.map((a) => a.action)).toEqual(['PULL']);
  });
});

describe('small edits', () => {
  it('moveValue swaps neighbours and does nothing off either end', () => {
    expect(moveValue(['a', 'b', 'c'], 2, -1)).toEqual(['a', 'c', 'b']);
    expect(moveValue(['a', 'b', 'c'], 0, -1)).toEqual(['a', 'b', 'c']);
    expect(moveValue(['a', 'b', 'c'], 2, 1)).toEqual(['a', 'b', 'c']);
  });

  it('toggleValue adds at the end or removes', () => {
    expect(toggleValue(['a'], 'b')).toEqual(['a', 'b']);
    expect(toggleValue(['a', 'b'], 'a')).toEqual(['b']);
  });

  it('a lane edited keeps its own condition; removing one keeps the rest in order', () => {
    const filter = { op: 'AND' as const, items: [{ field: 'order.source', operator: 'in' as const, value: ['facebook'] }] };
    const slots: CycleSlot[] = [{ nameAr: 'أ', bucket: 'NEW', take: 2, filter }, { nameAr: 'ب', bucket: 'NEW', take: 1 }];
    const edited = setSlot(slots, 0, { ...slots[0], take: 5 });
    expect(edited[0]).toEqual({ nameAr: 'أ', bucket: 'NEW', take: 5, filter });
    expect(setSlot(slots, 0, null)).toEqual([slots[1]]);
  });
});
