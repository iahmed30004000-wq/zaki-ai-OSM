import { describe, expect, it, vi } from 'vitest';

vi.mock('./db', () => ({ db: {} }));

import { CONFIRMATION_RULE_DEFAULT, CONFIRMATION_RULE_RANGES, ruleAttempts, validateConfirmationRule } from './confirmation-rule-settings';
import { ruleSummaryLines, type RuleFacts } from './confirmation-rule-summary';
import { cadenceCloses, cadenceLimit, cadenceStep, CADENCE_START, type CadenceCal } from './no-answer-cadence';
import { QUEUE_PRIORITY_LIMITS } from './queue-priority';
import { QUEUE_MODES_DEFAULTS } from './queue-modes-settings';

/**
 * [FIX-10] DEFINITION OF DONE — the company «لا رد» rule accepts ONE step (= 2 attempts in all).
 *  · the validator accepts 1 step, refuses 0 and 7 with the sentence read from the range constants;
 *  · the summary says 2 attempts; the cadence closes at the 2nd counted «لا يرد» (needs the days: a one-step rule keeps minDays 1);
 *  · an older rule with 4 steps still validates; the default rule is unchanged.
 */
const after = (minutes: number) => ({ kind: 'after' as const, minutes });
const one = { ...structuredClone(CONFIRMATION_RULE_DEFAULT), steps: [after(30)], minDays: 1 };
const R = CONFIRMATION_RULE_RANGES.steps;

describe('the validator', () => {
  it('range is 1…6', () => expect(R).toEqual({ min: 1, max: 6 }));

  it('accepts one step = two attempts', () => {
    const r = validateConfirmationRule(one);
    expect(r.ok).toBe(true);
    if (r.ok) expect(ruleAttempts(r.rule)).toBe(2);
  });

  it('refuses 0 and 7 with the sentence built from the constants', () => {
    const sentence = `عدد الخطوات لازم يكون من ${R.min} لـ${R.max} (يعني من ${R.min + 1} لـ${R.max + 1} محاولات).`;
    expect(sentence).toContain('من 1 لـ6 (يعني من 2 لـ7 محاولات)');
    for (const steps of [[], Array.from({ length: 7 }, () => after(30))]) {
      expect(validateConfirmationRule({ ...one, steps })).toEqual({ ok: false, field: 'steps', error: sentence });
    }
  });

  it('a stored four-step rule still validates', () => expect(validateConfirmationRule(structuredClone(CONFIRMATION_RULE_DEFAULT)).ok).toBe(true));
});

describe('the summary and the cadence of a one-step rule', () => {
  const facts: RuleFacts = {
    proofOn: true, priorityOn: false, roundsOn: false, returnsOn: false,
    hand: QUEUE_PRIORITY_LIMITS.handLimit, idleMinutes: QUEUE_PRIORITY_LIMITS.idleBusinessMinutes,
    workStart: '10:00', workEnd: '22:00', modes: QUEUE_MODES_DEFAULTS, rule: one,
  };

  it('says two attempts and «محاولة 2 من 2»', () => {
    const text = ruleSummaryLines(facts).join('\n');
    expect(text).toContain('بعد المحاولة 2 على 1 أيام مختلفين');
    expect(text).toContain('محاولة 2 من 2');
  });

  it('the plan closes at the second counted press', () => {
    const cal: CadenceCal = { since: new Date('2026-11-01T00:00:00.000Z'), timeZone: 'Asia/Amman', workHoursStart: '00:00', workHoursEnd: '23:59', rule: one };
    expect(cadenceLimit(one)).toBe(2);
    const first = cadenceStep(CADENCE_START, new Date('2026-11-02T08:00:00.000Z'), cal);
    expect(first.counted).toBe(true);
    expect(first.next.dueAt).not.toBeNull();
    expect(cadenceCloses(first.next, one)).toBe(false);
    const second = cadenceStep(first.next, first.next.dueAt!, cal);
    expect(second.counted).toBe(true);
    expect(second.next.dueAt).toBeNull();
    expect(cadenceCloses(second.next, one)).toBe(true);
  });
});
