import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { CONTACT_RESULTS } from '../../confirmation-workflow';
import { issuesSummary } from '../../../components/confirmation/rules/words';
import { PROPOSAL_LABEL } from '../../../components/confirmation/rules/DeferredAndIssues';
import { CENTER_SETTINGS_TODAY } from '../settings-model';
import { FIELDS } from './registry';

/**
 * FIX-MISMATCH 1, 2, 3b, 4, 6 — the words and lists say exactly what the code does. Nothing here changes what is counted or read; it pins the honest label.
 */
const field = (key: string) => FIELDS.find((f) => f.key === key)!;
const source = (path: string) => readFileSync(join(process.cwd(), path), 'utf8');

describe('(1) agent.doneToday.* says «سحبت» — it counts pulls, not finished orders', () => {
  it('every bucket’s field is labelled as a pull and never as «خلّصت»', () => {
    const fields = FIELDS.filter((f) => f.key.startsWith('agent.doneToday.'));
    expect(fields.length).toBeGreaterThan(0);
    for (const f of fields) {
      expect(f.labelAr).toMatch(/^سحبت اليوم من «/);
      expect(f.labelAr).not.toMatch(/خلّصت|خلصت/);
    }
  });
});

describe('(2) NO_ANSWER_LIMIT is said to be the old path, the live default being the rule’s attempts', () => {
  it('the comment above the constant names the old path and the centre’s plan', () => {
    const text = source('src/lib/confirmation-workflow.ts');
    const at = text.indexOf('export const NO_ANSWER_LIMIT = 3;');
    const comment = text.slice(Math.max(0, at - 600), at);
    expect(comment).toContain('OLD path');
    expect(comment).toContain('attempts = 5');
    expect(comment).not.toContain('contract: 1/2/3');
  });
});

describe('(3b) issues.noAnswerToCadence is shown as not wired', () => {
  it('the checkbox label and the summary both say «غير مفعّل», and the summary never says it is active', () => {
    expect(PROPOSAL_LABEL).toContain('غير مفعّل');
    const on = issuesSummary({ ...CENTER_SETTINGS_TODAY, issues: { noAnswerToCadence: true } });
    expect(on).toContain('غير مفعّل');
    expect(on).not.toMatch(/(?<!غير )مفعّل/);
  });
});

describe('(4) order.lastOutcome has an option for every result the contact-attempts door writes', () => {
  it('each CONTACT_RESULTS code is an option, in Arabic', () => {
    const offered = new Map((field('order.lastOutcome').values ?? []).map((o) => [o.value, o.labelAr]));
    for (const code of CONTACT_RESULTS) {
      expect(offered.has(code), code).toBe(true);
      expect(offered.get(code), code).toMatch(/[؀-ۿ]/);
    }
  });
});

describe('(6) agent.inShift says it reads the working-hours schedule only', () => {
  it('the label names the schedule and says it is not the check-in', () => {
    expect(field('agent.inShift').labelAr).toBe('ضمن جدول دوامها هلق (مش تسجيل الدخول)');
  });
});
