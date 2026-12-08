import { describe, expect, it } from 'vitest';
import { SCORECARD_RULES, decisionsWithoutCall, tallyScorecard, type ScoreInputs } from './agent-scorecard';
import { CUSTOMER_CALLBACK_RESULT } from './confirmation-workflow';

/**
 * ═══════════════════════════════════════════════════════════════════════
 * THE SCORECARD COUNTS THE CALLS — the owner's «call logging» decision, C2 (2026-12-08).
 *
 * DEFINITION OF DONE for this file (per agent, per day):
 *   · total call attempts · no answer · answered · answer rate (answered ÷ attempts, a base of zero is «—», never 0%);
 *   · «الزبون ع الخط» is counted in its OWN column and sits in NO rate, above or below (not an attempt, not an answer);
 *   · a press on «اتصل» and a WhatsApp message are not call attempts;
 *   · «قرّرت بدون مكالمة»: a confirm / reject with no counting line of hers since HER claim — a WhatsApp attempt or the customer on the line counts as a contact,
 *     the bare press, the decision's own line and a colleague's line do not; a bot's decision is not asked;
 *   · the bots are in a SEPARATE section (`kind: 'AUTOMATION'`) and never mixed into an agent's row;
 *   · every column has its formula in «قاعدة الاحتساب».
 * ═══════════════════════════════════════════════════════════════════════
 */

const CAL = { workHoursStart: '09:00', workHoursEnd: '21:00', weekendDays: [5], timezone: 'Asia/Damascus' };
const DAY = new Date('2026-11-16T07:00:00.000Z');
const at = (min: number) => new Date(DAY.getTime() + min * 60_000);
const NAMES = new Map([['u1', 'الموظفة أ'], ['u2', 'الموظفة ب']]);

const base = (over: Partial<ScoreInputs>): ScoreInputs => ({
  now: new Date('2026-11-18T09:00:00.000Z'),
  grain: 'day',
  calendar: CAL,
  names: NAMES,
  claims: [],
  releases: [],
  decisions: [],
  attempts: [],
  upsold: new Set(),
  confirmations: [],
  winbackOffers: [],
  ...over,
});
const line = (userId: string, orderId: string, result: string, min: number, automation?: string) => ({ userId, orderId, result, at: at(min), ...(automation ? { automation } : {}) });

describe('call attempts, answers, and the answer rate', () => {
  it('attempts = calls with a result; noAnswer + answered = attempts; rate = answered ÷ attempts', async () => {
    const rows = await tallyScorecard(
      base({
        attempts: [
          line('u1', 'o1', 'NO_ANSWER', 1),
          line('u1', 'o1', 'BUSY', 2),
          line('u1', 'o2', 'UNREACHABLE', 3),
          line('u1', 'o3', 'ANSWERED', 4),
          line('u1', 'o4', 'CALLBACK_REQUESTED', 5), // somebody picked up and asked to be called later: answered
        ],
      })
    );
    const u1 = rows.find((r) => r.userId === 'u1')!;
    expect(u1).toMatchObject({ attempts: 5, noAnswer: 3, answered: 2, kind: 'AGENT' });
    expect(u1.noAnswer + u1.answered).toBe(u1.attempts);
    expect(u1.answerRate).toEqual({ of: 2, base: 5, rate: 40 });
  });

  it('no attempts at all: the rate is a dash (null), never 0%', async () => {
    const rows = await tallyScorecard(base({ claims: [{ userId: 'u1', orderId: 'o1', at: at(0) }] }));
    expect(rows[0].answerRate).toEqual({ of: 0, base: 0, rate: null });
    expect(rows[0]).toMatchObject({ attempts: 0, noAnswer: 0, answered: 0, callbacks: 0, decidedWithoutCall: 0 });
  });

  it('the press on «اتصل» and the WhatsApp message are not attempts', async () => {
    const rows = await tallyScorecard(base({ attempts: [line('u1', 'o1', 'OPENED', 1), line('u1', 'o1', 'MESSAGE_SENT', 2), line('u1', 'o1', 'NO_ANSWER', 3)] }));
    expect(rows[0]).toMatchObject({ attempts: 1, noAnswer: 1, answered: 0 });
    expect(rows[0].answerRate).toEqual({ of: 0, base: 1, rate: 0 });
  });

  it('«الزبون ع الخط» has its own column and is in NO rate (neither as an attempt nor as an answer)', async () => {
    const rows = await tallyScorecard(
      base({ attempts: [line('u1', 'o1', CUSTOMER_CALLBACK_RESULT, 1), line('u1', 'o2', CUSTOMER_CALLBACK_RESULT, 2), line('u1', 'o3', 'NO_ANSWER', 3), line('u1', 'o3', 'ANSWERED', 4)] })
    );
    expect(rows[0]).toMatchObject({ callbacks: 2, attempts: 2, noAnswer: 1, answered: 1 });
    expect(rows[0].answerRate).toEqual({ of: 1, base: 2, rate: 50 });
  });

  it('days are separate cells: yesterday’s calls do not move today’s rate', async () => {
    const rows = await tallyScorecard(base({ attempts: [line('u1', 'o1', 'ANSWERED', 1), line('u1', 'o2', 'NO_ANSWER', 24 * 60 + 1)] }));
    expect(rows).toHaveLength(2);
    expect(rows.map((r) => r.answerRate.rate).sort()).toEqual([0, 100]);
  });
});

describe('«قرّرت بدون مكالمة» — decided with no contact of hers since her claim', () => {
  const claim = { userId: 'u1', orderId: 'o1', at: at(0) };
  const decision = { userId: 'u1', orderId: 'o1', at: at(30) };
  const withLines = (lines: { result: string; contactMethod: string; min: number; userId?: string }[]) =>
    decisionsWithoutCall([decision], [claim], lines.map((l) => ({ userId: l.userId ?? 'u1', orderId: 'o1', at: at(l.min), contactMethod: l.contactMethod, result: l.result })));

  it('no line at all ⇒ counted', () => expect(withLines([])).toHaveLength(1));
  it('a call, a WhatsApp attempt or the customer on the line ⇒ not counted', () => {
    expect(withLines([{ contactMethod: 'PHONE', result: 'NO_ANSWER', min: 5 }])).toHaveLength(0);
    expect(withLines([{ contactMethod: 'WHATSAPP', result: 'MESSAGE_SENT', min: 5 }])).toHaveLength(0);
    expect(withLines([{ contactMethod: 'PHONE', result: CUSTOMER_CALLBACK_RESULT, min: 5 }])).toHaveLength(0);
  });
  it('her own «اتصال» press since the claim ⇒ not counted (the same definition as the gate)', () => {
    expect(withLines([{ contactMethod: 'PHONE', result: 'OPENED', min: 5 }])).toHaveLength(0);
    expect(withLines([{ contactMethod: 'PHONE', result: 'OPENED', min: 5, userId: 'u2' }])).toHaveLength(1);
    expect(withLines([{ contactMethod: 'PHONE', result: 'OPENED', min: -60 }])).toHaveLength(1);
  });
  it('the decision’s own line, a colleague’s line, or a line from before her claim ⇒ still counted', () => {
    expect(withLines([{ contactMethod: 'PHONE', result: 'CONFIRMED', min: 29 }])).toHaveLength(1);
    expect(withLines([{ contactMethod: 'PHONE', result: 'ANSWERED', min: 5, userId: 'u2' }])).toHaveLength(1);
    expect(withLines([{ contactMethod: 'PHONE', result: 'ANSWERED', min: -60 }])).toHaveLength(1);
  });
  it('a bot’s decision is not asked', () => {
    expect(decisionsWithoutCall([{ ...decision, automation: 'مساعد' }], [claim], [])).toHaveLength(0);
  });

  it('the column counts distinct orders per agent per day, and only those that stand decided', async () => {
    const rows = await tallyScorecard(
      base({
        decisions: [
          { userId: 'u1', orderId: 'o1', value: 'CONFIRMED', at: at(30) },
          { userId: 'u1', orderId: 'o2', value: 'REJECTED', at: at(31) },
        ],
        withoutCall: [
          { userId: 'u1', orderId: 'o1', at: at(30) },
          { userId: 'u1', orderId: 'o1', at: at(30) },
        ],
      })
    );
    expect(rows.find((r) => r.userId === 'u1')).toMatchObject({ confirmed: 1, rejected: 1, decidedWithoutCall: 1 });
  });
});

describe('the bots have a section of their own', () => {
  it('a bot’s decision is in its own row (kind AUTOMATION, named by what it signed), never in the bookkeeping account’s or an agent’s', async () => {
    const rows = await tallyScorecard(
      base({
        decisions: [
          { userId: 'books', orderId: 'o1', value: 'CONFIRMED', at: at(10), automation: 'مساعد واتساب' },
          { userId: 'u1', orderId: 'o2', value: 'CONFIRMED', at: at(11) },
        ],
        attempts: [line('books', 'o1', 'ANSWERED', 9, 'مساعد واتساب')],
      })
    );
    const bots = rows.filter((r) => r.kind === 'AUTOMATION');
    const people = rows.filter((r) => r.kind === 'AGENT');
    expect(bots).toHaveLength(1);
    expect(bots[0]).toMatchObject({ name: 'مساعد واتساب', confirmed: 1, attempts: 0, answered: 0 });
    expect(people.map((r) => r.userId)).toEqual(['u1']);
    expect(people[0]).toMatchObject({ confirmed: 1, attempts: 0 });
  });
});

describe('«قاعدة الاحتساب» says every column', () => {
  it.each(['attempts', 'noAnswer', 'answered', 'answerRate', 'callbacks', 'decidedWithoutCall', 'automation'])('has the formula of «%s»', (key) => {
    expect(typeof SCORECARD_RULES[key]).toBe('string');
    expect(SCORECARD_RULES[key].length).toBeGreaterThan(20);
  });
});
