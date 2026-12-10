# the-inspector-edits-a-rule-that-pulls-nothing.test.ts

A failing vitest test: it fails on `7af334d` and must pass after the fix. Kept here as text; to run it see [../README.md](../README.md).

Proves:

- **A-038** — a rule that pulls nothing cannot be edited in «الخصائص»; the list policy's two numbers have no screen

```ts
import { describe, expect, it } from 'vitest';
import { defaultRules } from '@/lib/confirmation-center/rules-engine/defaults';
import type { EngineDocument, Rule } from '@/lib/confirmation-center/rules-engine/model';
import { createHistory, edit, presentOf } from '@/components/confirmation/rules-editor/pro/history';
import { formChange } from '@/components/confirmation/rules-editor/pro/panels/model';
import { clientContext } from '@/components/confirmation/rules-editor/simple/state/context';
import { formOfRule, validateForm } from '@/components/confirmation/rules-editor/simple/model';

/**
 * AUDIT PROOF (rules-10) — a rule that is not a pull rule, opened in the editor's own forms.
 *
 * The ready rules («القواعد الجاهزة») are ten rules that pull nothing: nine «لما يدخل طلب» rules of the duplicates and «سياسة قوايم الاسترجاع» (`defaults.ts`). Both forms that edit a rule —
 * the simple builder and the pro inspector «الخصائص» — go through `ruleOfForm`, which was written for pull rules: a rule with no PULL action gets one put in FRONT of its actions, with no basket
 * (`rule-form.ts`: `at < 0 ? [pull({ action: 'PULL' }), ...keep.then]`). `formChange` then finds `then` «changed» and sends it with whatever she really edited. The guard refuses the whole
 * edit with «السلال» قائمة سلال من السجل بلا تكرار — about baskets the rule never had — so in «الخصائص» the name, the hours, the days and «عابرة» of such a rule cannot be changed at all,
 * and nothing on any screen writes the list policy's two numbers (the duplicates rules have their own card; this rule has none).
 *
 * The real `formChange`, the real history `edit` (→ `applyChange`) the dock's `act` runs.
 */
const doc: EngineDocument = { version: 1, enabled: false, rules: defaultRules(), plans: [], assignments: [] };
const history = () => createHistory({ document: doc, context: clientContext(new Date('2026-12-10T09:00:00Z')) });
const ruleWith = (action: string): Rule => doc.rules.find((r) => r.then.some((a) => a.action === action))!;
/** What the dock does with one press in «الخصائص»: `act(formChange(rule, action))`. */
function press(rule: Rule, action: Parameters<typeof formChange>[1]): { ok: boolean; sentence: string | null; rule: Rule | undefined } {
  const h = history();
  const change = formChange(rule, action);
  if (!change) return { ok: true, sentence: null, rule };
  const out = edit(h, change, { at: 1 });
  return { ok: out.ok, sentence: out.ok ? null : (out.conflicts[0]?.messageAr ?? ''), rule: out.ok ? presentOf(out.history).document.rules.find((r) => r.id === rule.id) : undefined };
}

describe('rules-10 — «الخصائص» on a rule that pulls nothing', () => {
  it('the premise: the ready rules are saved as they are (the guard has nothing against them)', () => {
    expect(doc.rules.every((r) => !r.then.some((a) => a.action === 'PULL'))).toBe(true);
    expect(edit(history(), { kind: 'EDIT_RULE', ruleId: ruleWith('LIST_POLICY').id, patch: { nameAr: 'سياسة القوائم' } }, { at: 1 }).ok).toBe(true);
  });

  it('«اسم القاعدة» of «سياسة قوايم الاسترجاع» can be changed, and the rule still pulls nothing', () => {
    const out = press(ruleWith('LIST_POLICY'), { type: 'NAME', nameAr: 'سياسة القوائم: 3 أيام' });
    expect({ ok: out.ok, sentence: out.sentence, actions: out.rule?.then.map((a) => a.action) }).toEqual({ ok: true, sentence: null, actions: ['LIST_POLICY'] });
  });

  it('a day chip on a duplicates rule («الجمعة») is taken, and the rule is still a duplicates rule only', () => {
    const out = press(ruleWith('DUPLICATE'), { type: 'DAY', day: 5 });
    expect({ ok: out.ok, sentence: out.sentence, actions: out.rule?.then.map((a) => a.action) }).toEqual({ ok: true, sentence: null, actions: ['DUPLICATE'] });
  });

  it('the simple builder, handed the same rule from the library, does not call it broken before she touched anything', () => {
    const checked = validateForm(formOfRule(ruleWith('LIST_POLICY')));
    expect(checked.ok ? null : checked.errorAr).toBeNull();
  });
});
```
