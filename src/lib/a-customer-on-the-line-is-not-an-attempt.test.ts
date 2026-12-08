import { describe, expect, it } from 'vitest';
import { CUSTOMER_CALLBACK_RESULT, CONTACT_RESULTS, NO_ANSWER_RESULTS } from './confirmation-workflow';
import { CADENCE_START, cadenceCalOf, cadenceState, cadenceLineNumbers, type CadenceFact } from './no-answer-cadence';
import { NOT_A_CALL, isNoAnswer, isReaching } from './no-answer-rounds';
import { outcomeOf } from './no-answer-watch';
import { lineCountsForTheGate } from './call-gate-rules';

/**
 * ═══════════════════════════════════════════════════════════════════════
 * «الزبون ع الخط» IS ITS OWN TYPE — IT IS A CONTACT, NOT AN ATTEMPT (the owner's «call logging» decision, C3, 2026-12-08).
 *
 * DEFINITION OF DONE for this file:
 *   · it is `CUSTOMER_CALLBACK`, not one of the results a body may post to the contact-attempts door, and not a no-answer;
 *   · it is not a call that reached anybody, not a call that failed: the no-answer rounds, the watch and the cadence all treat it as «not a call»;
 *   · NEGATIVE: a callback line between two no-answers does not advance «جدول المحاولات» — the same state and the same «محاولة N من 5» numbers as without it;
 *   · it satisfies the call-before-decision gate.
 * ═══════════════════════════════════════════════════════════════════════
 */

const T0 = new Date('2026-11-16T10:00:00.000Z');
const at = (h: number) => new Date(T0.getTime() + h * 3_600_000);
const CAL = cadenceCalOf(new Date('2026-11-01T00:00:00.000Z'), { timezone: 'Asia/Amman', weekendDays: [5], workHoursStart: '09:00', workHoursEnd: '21:00' });

describe('its own type', () => {
  it('is not a result the contact-attempts door accepts from a body, and not a no-answer', () => {
    expect((CONTACT_RESULTS as readonly string[]).includes(CUSTOMER_CALLBACK_RESULT)).toBe(false);
    expect((NO_ANSWER_RESULTS as readonly string[]).includes(CUSTOMER_CALLBACK_RESULT)).toBe(false);
  });

  it('is «not a call» to the rounds and to the watch, and reached nobody', () => {
    expect(NOT_A_CALL).toContain(CUSTOMER_CALLBACK_RESULT);
    expect(isNoAnswer(CUSTOMER_CALLBACK_RESULT)).toBe(false);
    expect(isReaching(CUSTOMER_CALLBACK_RESULT)).toBe(false);
    expect(outcomeOf(CUSTOMER_CALLBACK_RESULT)).toBe('NOT_A_CALL');
  });

  it('satisfies the call-before-decision gate', () => {
    expect(lineCountsForTheGate({ contactMethod: 'PHONE', result: CUSTOMER_CALLBACK_RESULT })).toBe(true);
  });
});

describe('it does not consume the attempt quota or advance «جدول المحاولات»', () => {
  const noAnswer = (n: number, h: number): CadenceFact => ({ result: 'NO_ANSWER', createdAt: at(h), attemptNumber: n } as CadenceFact);
  const callback = (n: number, h: number): CadenceFact => ({ result: CUSTOMER_CALLBACK_RESULT, createdAt: at(h), attemptNumber: n } as CadenceFact);

  it('the plan\'s state is the same with a callback line between two no-answers as without it', () => {
    const without = cadenceState([noAnswer(1, 0), noAnswer(2, 30)], CAL);
    const withIt = cadenceState([noAnswer(1, 0), callback(2, 10), noAnswer(3, 30)], CAL);
    expect(withIt.counted.map((d) => d.getTime())).toEqual(without.counted.map((d) => d.getTime()));
    expect(withIt.days).toBe(without.days);
  });

  it('a callback alone leaves the plan where it started', () => {
    expect(cadenceState([callback(1, 0)], CAL)).toEqual(CADENCE_START);
  });

  it('the callback line has no number in the plan («محاولة N من 5» skips it)', () => {
    const facts = [noAnswer(1, 0), callback(2, 10), noAnswer(3, 30)];
    const numbers = cadenceLineNumbers(facts, CAL);
    expect(numbers.has(facts[1])).toBe(false);
  });
});
