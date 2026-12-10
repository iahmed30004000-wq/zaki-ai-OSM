# the-owners-list-policy-is-not-swapped-for-the-old-numbers-outside-its-hours.test.ts

A failing vitest test: it fails on `7af334d` and must pass after the fix. Kept here as text; to run it see [../README.md](../README.md).

Proves:

- **A-042** — outside the hours of the owner's list-policy rule the job runs the old 3 days / one shift

```ts
import { describe, expect, it } from 'vitest';
import { listPolicyOf, policyDue } from '@/lib/confirmation-center/rules-engine/list-policy';
import { validateRule, type EngineDocument, type Rule } from '@/lib/confirmation-center/rules-engine/model';

/**
 * AUDIT PROOF (rules-09) — «سياسة قوايم الاسترجاع» with its own hours.
 *
 * The owner's rule: «اللي ما انلمس بيرجع للبنك بعد 7 أيام، والقايمة بتنتقل بعد 3 شفتات» — looked at in work hours only (a window 09:00–17:00, or named weekdays: both are ordinary fields of
 * a rule and `validateRule` accepts them). `listPolicyOf` honours the window by dropping the rule when the moment is outside it, and then answers with `LIST_POLICY_DEFAULT` (3 days, one shift)
 * and `everyMinutes: null` — which `policyDue` reads as «every tick». So every evening the job (`jobs/definitions/winback-lists.ts`: `if (due) expired += await expireLists(…, policy.expireDays)`)
 * runs the OLD numbers: a row untouched for four days leaves her list for the bank at 17:00 although the owner said seven, and a list idle for one shift is moved although she said three.
 * What an age rule says cannot depend on the hour it is asked: outside its hours the job should not look (or should look with the owner's numbers), never with other numbers.
 */
const policy = (over: Partial<Rule> = {}): Rule => {
  const checked = validateRule({
    id: 'owner-list-policy', nameAr: 'سياسة القوائم: أسبوع', enabled: true, locked: false, blend: 'ADD', filters: null, limits: {}, end: null, oneOff: false,
    trigger: 'PERIODIC', everyMinutes: 60, section: 'WINBACK',
    when: { kind: 'SCHEDULE', schedule: { kind: 'RECURRING', weekdays: [], window: { from: '09:00', to: '17:00' } } },
    then: [{ action: 'LIST_POLICY', expireDays: 7, idleShifts: 3 }],
    ...over,
  });
  if (!checked.ok) throw new Error(`the rule of the test is not a valid rule: ${checked.errorAr}`);
  return checked.value;
};
const doc = (rule: Rule): EngineDocument => ({ version: 1, enabled: true, rules: [rule], plans: [], assignments: [] });
const TICK = 900_000; // the job's own interval
const TZ = 'Asia/Amman';
const at = (local: string) => new Date(`${local}:00+03:00`);

describe('rules-09 — the list policy outside the hours of the owner\'s rule', () => {
  it('the premise: inside its hours the rule is the policy — 7 days, 3 shifts', () => {
    expect(listPolicyOf(doc(policy()), at('2026-12-10T10:00'), TZ)).toMatchObject({ expireDays: 7, idleShifts: 3, ruleId: 'owner-list-policy' });
  });

  it('at 20:00 the job does not run the old 3 days / one shift in its place', () => {
    const evening = at('2026-12-10T20:00');
    const read = listPolicyOf(doc(policy()), evening, TZ);
    const acts = policyDue(read, evening, TICK);
    // Either the job does not look now, or it looks with the owner's numbers.
    expect({ acts, expireDays: acts ? read.expireDays : null, idleShifts: acts ? read.idleShifts : null }).not.toEqual({ acts: true, expireDays: 3, idleShifts: 1 });
  });

  it('the same for a rule of named days («الأحد … الخميس»): on Friday the old numbers are not run', () => {
    const friday = at('2026-12-11T10:00');
    const read = listPolicyOf(doc(policy({ when: { kind: 'SCHEDULE', schedule: { kind: 'RECURRING', weekdays: [0, 1, 2, 3, 4] } } })), friday, TZ);
    const acts = policyDue(read, friday, TICK);
    expect({ acts, expireDays: acts ? read.expireDays : null }).not.toEqual({ acts: true, expireDays: 3 });
  });
});
```
