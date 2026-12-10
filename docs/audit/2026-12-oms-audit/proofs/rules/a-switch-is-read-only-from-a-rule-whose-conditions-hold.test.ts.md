# a-switch-is-read-only-from-a-rule-whose-conditions-hold.test.ts

A failing vitest test: it fails on `7af334d` and must pass after the fix. Kept here as text; to run it see [../README.md](../README.md).

Proves:

- **A-039** — «شغّل/طفّي قاعدة» and «بدّل الخطة» are read from a rule whose own conditions are false

```ts
import { describe, expect, it } from 'vitest';
import { validateRule, type Assignment, type EngineDocument, type Plan, type Rule, type Selection } from '@/lib/confirmation-center/rules-engine/model';
import { BUCKET_KEYS, type BucketKey, type QueueFacts } from '@/lib/confirmation-center/rules-engine/registry';
import { momentOf, resolve, type AgentContext, type BaseState } from '@/lib/confirmation-center/rules-engine/resolve';

/**
 * AUDIT PROOF (rules) — «شغّل/طفّي قاعدة» and «بدّل الخطة» must be read only from a rule that IS a layer for her now.
 *
 * AGENTS.md («Which layers apply»): a rule is a layer when … «its conditions about the agent, the queue and the time hold … Anything else is the identity — it
 * changes nothing», and «SWITCH_RULE is read once from the layers that fit». Guaranteed property (1): a layer outside its mask is the identity.
 *
 * Today the resolver reads the switches in a first pass that checks the schedule/assignment (`fits`) but NOT the rule's own «إذا» (`residual`), so a rule whose
 * condition is false still switches another rule off (or another plan on) while it applies nothing itself.
 *
 * The fixtures are the ones of `resolve.test.ts`, copied.
 */

const ZEROS = Object.fromEntries(BUCKET_KEYS.map((b) => [b, 0])) as Record<BucketKey, number>;
const NULLS = Object.fromEntries(BUCKET_KEYS.map((b) => [b, null])) as Record<BucketKey, null>;
const queue = (over: Partial<Record<BucketKey, number>> = {}): QueueFacts => ({ count: { ...ZEROS, NEW: 5, ...over }, oldestAgeMinutes: { ...ZEROS } });
const TUESDAY_10 = momentOf(new Date('2026-12-01T10:00:00Z'), 'UTC');

const agent = (over: Partial<AgentContext> = {}): AgentContext => ({
  id: 'a1',
  roleIds: ['role-x'],
  workFrom: 540,
  workTo: 1020,
  facts: { role: 'role-x', inShift: true, inHand: 0, doneToday: { ...ZEROS }, quotaLeft: { ...NULLS } },
  counters: {},
  ...over,
});

const rule = (id: string, over: Partial<Rule> = {}): Rule => {
  const r: Rule = {
    id,
    nameAr: `قاعدة ${id}`,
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
  };
  const checked = validateRule(r);
  if (!checked.ok) throw new Error(`fixture is invalid: ${checked.errorAr}`);
  return r;
};
const give = (rules: Rule[]): Assignment[] => rules.map((r) => ({ id: `as-${r.id}`, ruleId: r.id, userIds: ['a1'], roleIds: [] }));
const docOf = (rules: Rule[], extra: Partial<EngineDocument> = {}): EngineDocument => ({ version: 1, enabled: true, rules, plans: [], assignments: give(rules), ...extra });

const BASE: BaseState = { buckets: ['NEW', 'NO_ANSWER_DUE'], filters: {}, caps: {}, stack: {} };
const ask = (rules: Rule[], q: QueueFacts, a = agent(), extra: Partial<EngineDocument> = {}) => resolve({ document: docOf(rules, extra), base: BASE, queue: q }, a, TUESDAY_10);

const QUEUE_OVER_100: Selection = { op: 'AND', items: [{ field: 'queue.count.NEW', operator: 'gt', value: 100 }] };
const OUT_OF_SHIFT: Selection = { op: 'AND', items: [{ field: 'agent.inShift', operator: 'is', value: false }] };

describe('rules-03 — a switch counts only when the rule that carries it is a layer now', () => {
  const returns = rule('returns', { then: [{ action: 'PULL', buckets: ['RETURNS'] }] });

  it('premise: when the condition HOLDS the switcher turns the other rule off (today, and correct)', () => {
    const off = rule('off', { filters: QUEUE_OVER_100, then: [{ action: 'SWITCH_RULE', ruleId: 'returns', on: false }] });
    const r = ask([returns, off], queue({ NEW: 500 }));
    expect(r.buckets).toEqual(BASE.buckets);
  });

  it('«إذا الجديد أكثر من 100: طفّي قاعدة المرتجعات» — with 5 new orders the returns rule is still hers', () => {
    const off = rule('off', { filters: QUEUE_OVER_100, then: [{ action: 'SWITCH_RULE', ruleId: 'returns', on: false }] });
    const r = ask([returns, off], queue({ NEW: 5 }));
    // The switcher is not a layer (its «إذا» is false: 5 is not > 100) — so nothing it says may count.
    expect(r.why.filter((w) => w.ruleId === 'off' && w.code === 'APPLIED')).toEqual([]);
    expect(r.why.map((w) => w.code)).not.toContain('SWITCHED_OFF');
    expect(r.buckets).toEqual(['RETURNS']);
  });

  it('an agent condition that is false: «إذا هي خارج دوامها: شغّلي قاعدة الطوارئ» does not switch it on for a girl inside her shift', () => {
    const dormant = rule('dormant', { enabled: false, then: [{ action: 'PULL', buckets: ['ISSUES'] }] });
    const on = rule('on', { filters: OUT_OF_SHIFT, then: [{ action: 'SWITCH_RULE', ruleId: 'dormant', on: true }] });
    const r = ask([dormant, on], queue());
    expect(r.why.map((w) => w.code)).not.toContain('SWITCHED_ON');
    expect(r.buckets).toEqual(BASE.buckets);
  });

  it('«بدّل الخطة» from a rule whose condition is false does not switch the plan', () => {
    const inA = rule('in-a', { then: [{ action: 'PULL', buckets: ['NEW'] }] });
    const inB = rule('in-b', { then: [{ action: 'PULL', buckets: ['RETURNS'] }] });
    const plans: Plan[] = [
      { id: 'plan-a', nameAr: 'خطة أ', enabled: true, ruleIds: ['in-a'] },
      { id: 'plan-b', nameAr: 'خطة ب', enabled: false, ruleIds: ['in-b'] },
    ];
    const sw = rule('sw', { filters: QUEUE_OVER_100, then: [{ action: 'SWITCH_PLAN', planId: 'plan-b' }] });
    const r = ask([inA, inB, sw], queue({ NEW: 5 }), agent(), { plans });
    expect(r.why.map((w) => w.code)).not.toContain('PLAN_SWITCHED');
    expect(r.buckets).toEqual(['NEW']);
  });
});
```
