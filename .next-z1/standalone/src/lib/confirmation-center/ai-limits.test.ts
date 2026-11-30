import { describe, expect, it } from 'vitest';
import {
  checkProposal,
  discountRefusal,
  judgeProposals,
  type AiAgentState,
  type AiLimitState,
  type AiOrderState,
  type AiProposal,
} from './ai-limits';

/**
 * «The AI can never break»: one agent on New · the no-answer plan and its minimum gap · forced and work hours · the hand limit · the discount ceiling. One negative
 * test per limit, each beside the same decision passing when the limit does not bite — so a refusal is not green only because everything is refused.
 */

const agent = (id: string, over: Partial<AiAgentState> = {}): AiAgentState => ({
  id,
  name: id === 'a' ? 'ألف' : id === 'b' ? 'باء' : 'جيم',
  workFrom: 9 * 60,
  workTo: 21 * 60,
  takesWinback: true,
  noAnswerHour: null,
  winbackHour: null,
  mayWork: true,
  load: 0,
  withoutAttempt: 0,
  handLimit: 3,
  givenOtherThanNew: false,
  ...over,
});

const order = (orderId: string, over: Partial<AiOrderState> = {}): AiOrderState => ({
  orderId,
  bucket: 'NEW',
  noAnswerCount: 0,
  firstNoAnswerBy: null,
  daysSinceFirstNoAnswer: null,
  minutesSinceLastNoAnswer: null,
  blockedFor: new Map(),
  winbackOffers: null,
  customerKey: `customer-of-${orderId}`,
  ...over,
});

const NOON = 12 * 60;
const state = (over: Partial<AiLimitState> = {}): AiLimitState => ({
  settings: { pullOrder: null, forced: { noAnswer: null, winback: null }, noAnswerPlan: null },
  agents: [agent('a'), agent('b')],
  orders: [order('n1'), order('n2'), order('r1', { bucket: 'NO_ANSWER_DUE', noAnswerCount: 1, firstNoAnswerBy: 'a', daysSinceFirstNoAnswer: 0, minutesSinceLastNoAnswer: 200 })],
  minute: NOON,
  caps: { withoutAttempt: 40, total: 500 },
  ...over,
});

const give = (orderId: string, agentId: string, over: Partial<AiProposal> = {}): AiProposal => ({ orderId, agentId, atMinute: null, discount: null, ...over });
const codeOf = (s: AiLimitState, p: AiProposal) => {
  const v = checkProposal(s, p);
  return v.ok ? 'OK' : v.code;
};

describe('what was never put in front of it', () => {
  it('refuses an order and an agent the ask did not show', () => {
    expect(codeOf(state(), give('zz', 'a'))).toBe('UNKNOWN_ORDER');
    expect(codeOf(state(), give('n1', 'zz'))).toBe('UNKNOWN_AGENT');
    expect(codeOf(state(), give('n1', 'a'))).toBe('OK');
  });

  it('refuses the same order twice in one answer', () => {
    const judged = judgeProposals(state(), [give('n1', 'a'), give('n1', 'b')]);
    expect(judged.accepted).toHaveLength(1);
    expect(judged.discarded.map((d) => d.code)).toEqual(['DUPLICATE_ORDER']);
  });

  it('refuses somebody who may not be handed an order', () => {
    expect(codeOf(state({ agents: [agent('a', { mayWork: false }), agent('b')] }), give('n1', 'a'))).toBe('CANNOT_WORK_IT');
  });

  it('refuses what the server knows about the person: routed, held for another, a customer a colleague has', () => {
    for (const why of ['ROUTED', 'HELD_FOR_OTHER', 'CUSTOMER_WITH_COLLEAGUE'] as const) {
      const s = state({ orders: [order('n1', { blockedFor: new Map([['a', why]]) })] });
      expect(codeOf(s, give('n1', 'a'))).toBe(why);
      expect(codeOf(s, give('n1', 'b'))).toBe('OK');
    }
  });

  it('keeps two orders of one customer with one agent inside a single answer', () => {
    const s = state({ orders: [order('n1', { customerKey: 'same' }), order('n2', { customerKey: 'same' })] });
    expect(judgeProposals(s, [give('n1', 'a'), give('n2', 'b')]).discarded.map((d) => d.code)).toEqual(['CUSTOMER_WITH_COLLEAGUE']);
    expect(judgeProposals(s, [give('n1', 'a'), give('n2', 'a')]).discarded).toEqual([]);
  });
});

describe('work hours', () => {
  it('refuses an agent outside her hours now', () => {
    expect(codeOf(state({ agents: [agent('a', { workFrom: 13 * 60 }), agent('b')] }), give('n1', 'a'))).toBe('OUTSIDE_WORK_HOURS');
  });

  it('refuses a time outside her hours, a time that has passed, and a time that is not one', () => {
    expect(codeOf(state(), give('n1', 'a', { atMinute: 22 * 60 }))).toBe('OUTSIDE_WORK_HOURS');
    expect(codeOf(state(), give('n1', 'a', { atMinute: NOON - 1 }))).toBe('BAD_TIME');
    for (const bad of [-1, 24 * 60, 12.5 * 60 + 0.5]) expect(codeOf(state(), give('n1', 'a', { atMinute: bad }))).toBe('BAD_TIME');
    expect(codeOf(state(), give('n1', 'a', { atMinute: NOON + 60 }))).toBe('OK');
  });
});

describe('the hand limit and the pull’s caps', () => {
  it('refuses a full hand', () => {
    expect(codeOf(state({ agents: [agent('a', { load: 3 }), agent('b')] }), give('n1', 'a'))).toBe('HAND_FULL');
    expect(codeOf(state({ agents: [agent('a', { load: 2 }), agent('b')] }), give('n1', 'a'))).toBe('OK');
  });

  it('counts what the same answer already gave her', () => {
    const s = state({ agents: [agent('a', { load: 2 }), agent('b')] });
    const judged = judgeProposals(s, [give('n1', 'a'), give('n2', 'a')]);
    expect(judged.accepted.map((p) => p.orderId)).toEqual(['n1']);
    expect(judged.discarded.map((d) => d.code)).toEqual(['HAND_FULL']);
  });

  it('refuses a new order past the cap of orders with no call yet', () => {
    expect(codeOf(state({ agents: [agent('a', { withoutAttempt: 40 }), agent('b')] }), give('n1', 'a'))).toBe('CAP_NO_ATTEMPT');
  });

  it('leaves a winback order outside the hand limit', () => {
    const s = state({ agents: [agent('a', { load: 3 }), agent('b')], orders: [order('w', { bucket: 'WINBACK', winbackOffers: [] })] });
    expect(codeOf(s, give('w', 'a'))).toBe('OK');
  });
});

describe('one on «الجديد», at every moment', () => {
  const two = () => state({ orders: [order('r1', { bucket: 'NO_ANSWER_DUE' }), order('r2', { bucket: 'DEFERRED_DUE' })] });

  it('never gives every one of two something other than a new order', () => {
    const judged = judgeProposals(two(), [give('r1', 'a'), give('r2', 'b')]);
    expect(judged.accepted.map((p) => p.agentId)).toEqual(['a']);
    expect(judged.discarded.map((d) => d.code)).toEqual(['NOBODY_ON_NEW']);
  });

  it('may give both to the same one: the other stays on new', () => {
    expect(judgeProposals(two(), [give('r1', 'a'), give('r2', 'a')]).discarded).toEqual([]);
  });

  it('counts the one an applied suggestion already took off new', () => {
    const s = { ...two(), agents: [agent('a'), agent('b', { givenOtherThanNew: true })] };
    expect(codeOf(s, give('r1', 'a'))).toBe('NOBODY_ON_NEW');
    expect(codeOf(s, give('r1', 'b'))).toBe('OK');
  });

  it('counts the one whose forced hour has her away from new', () => {
    // 12:00: the first turn of the «لا رد» rotation is hers; the other may not be taken off new too.
    const s = {
      ...two(),
      settings: { pullOrder: null, noAnswerPlan: null, forced: { noAnswer: { start: '12:00', slotMinutes: 60, agentsAtOnce: 1, newInterrupts: false }, winback: null } },
      orders: [order('r1', { bucket: 'NO_ANSWER_DUE' as const }), order('d1', { bucket: 'DEFERRED_DUE' as const })],
    };
    expect(codeOf(s, give('r1', 'a'))).toBe('OK');
    expect(codeOf(s, give('d1', 'b'))).toBe('NOBODY_ON_NEW');
  });

  it('with one agent on duty nothing blocks', () => {
    const s = { ...two(), agents: [agent('a')] };
    expect(judgeProposals(s, [give('r1', 'a'), give('r2', 'a')]).discarded).toEqual([]);
  });
});

describe('forced hours', () => {
  const forced = (over: Partial<AiLimitState> = {}) =>
    state({
      settings: { pullOrder: null, noAnswerPlan: null, forced: { noAnswer: { start: '12:00', slotMinutes: 60, agentsAtOnce: 1, newInterrupts: false }, winback: null } },
      ...over,
    });

  it('gives the one in her forced hour that bucket, and new to the others', () => {
    expect(codeOf(forced(), give('n1', 'a'))).toBe('FORCED_HOUR');
    expect(codeOf(forced(), give('r1', 'a'))).toBe('OK');
    expect(codeOf(forced(), give('n1', 'b'))).toBe('OK');
  });

  it('judges the hour of the CALL: a time inside her slot is judged by it, though now is before', () => {
    const early = forced({ minute: NOON - 60 });
    expect(codeOf(early, give('n1', 'a'))).toBe('OK');
    expect(codeOf(early, give('n1', 'a', { atMinute: NOON }))).toBe('FORCED_HOUR');
  });

  it('lets her take something else when her forced bucket has nothing for her', () => {
    expect(codeOf(forced({ orders: [order('n1')] }), give('n1', 'a'))).toBe('OK');
  });

  it('lets «الجديد» cut an hour the owner said it cuts', () => {
    const s = forced();
    const cuts = { ...s, settings: { ...s.settings, forced: { noAnswer: { ...s.settings.forced.noAnswer!, newInterrupts: true }, winback: null } } };
    expect(codeOf(cuts, give('n1', 'a'))).toBe('OK');
  });

  it('gives winback only to somebody who takes it', () => {
    const s = state({ agents: [agent('a', { takesWinback: false }), agent('b')], orders: [order('w', { bucket: 'WINBACK', winbackOffers: [] })] });
    expect(codeOf(s, give('w', 'a'))).toBe('NOT_TAKES_WINBACK');
  });
});

describe('the no-answer plan', () => {
  type Plan = NonNullable<AiLimitState['settings']['noAnswerPlan']>;
  const retry = (over: Partial<AiOrderState> = {}) =>
    order('r1', { bucket: 'NO_ANSWER_DUE', noAnswerCount: 1, firstNoAnswerBy: 'a', daysSinceFirstNoAnswer: 0, minutesSinceLastNoAnswer: 200, ...over });
  const planned = (plan: Plan, over: Partial<AiOrderState> = {}, forced: AiLimitState['settings']['forced'] = { noAnswer: null, winback: null }) =>
    state({ settings: { pullOrder: null, forced, noAnswerPlan: plan }, agents: [agent('a'), agent('b'), agent('c')], orders: [retry(over), order('n1')] });
  const plain: Plan = { minGapMinutes: 120, attempts: [{ day: 1, when: { kind: 'AFTER', minutes: 150 }, who: 'ANY' }] };

  it('never closer than the minimum gap', () => {
    expect(codeOf(planned(plain, { minutesSinceLastNoAnswer: 119 }), give('r1', 'a'))).toBe('MIN_GAP');
    expect(codeOf(planned(plain, { minutesSinceLastNoAnswer: 150 }), give('r1', 'a'))).toBe('OK');
    // A later time of the day has waited longer.
    expect(codeOf(planned(plain, { minutesSinceLastNoAnswer: 100 }), give('r1', 'a', { atMinute: NOON + 60 }))).toBe('OK');
  });

  it('not before the attempt’s own time on its day', () => {
    expect(codeOf(planned(plain, { minutesSinceLastNoAnswer: 130 }), give('r1', 'a'))).toBe('PLAN_TIME');
    const at: Plan = { minGapMinutes: 0, attempts: [{ day: 1, when: { kind: 'AT', time: '18:00' }, who: 'ANY' }] };
    expect(codeOf(planned(at), give('r1', 'a'))).toBe('PLAN_TIME');
    expect(codeOf(planned(at), give('r1', 'a', { atMinute: 18 * 60 }))).toBe('OK');
  });

  it('not before the attempt’s day', () => {
    const tomorrow: Plan = { minGapMinutes: 0, attempts: [{ day: 2, when: { kind: 'AT', time: '18:00' }, who: 'ANY' }] };
    expect(codeOf(planned(tomorrow), give('r1', 'a'))).toBe('PLAN_DAY');
    expect(codeOf(planned(tomorrow, { daysSinceFirstNoAnswer: 1 }), give('r1', 'a', { atMinute: 18 * 60 }))).toBe('OK');
    // A day late, it is simply overdue.
    expect(codeOf(planned(tomorrow, { daysSinceFirstNoAnswer: 2 }), give('r1', 'a'))).toBe('OK');
  });

  it('in her no-answer hour, from her own slot on', () => {
    const hers: Plan = { minGapMinutes: 0, attempts: [{ day: 1, when: { kind: 'HANDLER_HOUR' }, who: 'ANY' }] };
    const forced = { noAnswer: { start: '17:00', slotMinutes: 60, agentsAtOnce: 1, newInterrupts: true }, winback: null };
    expect(codeOf(planned(hers, {}, forced), give('r1', 'a'))).toBe('PLAN_TIME');
    expect(codeOf(planned(hers, {}, forced), give('r1', 'a', { atMinute: 17 * 60 }))).toBe('OK');
  });

  it('by whom the plan says, counted in turns from the first caller', () => {
    const next: Plan = { minGapMinutes: 0, attempts: [{ day: 1, when: { kind: 'AFTER', minutes: 5 }, who: 'NEXT' }] };
    expect(codeOf(planned(next), give('r1', 'a'))).toBe('PLAN_WHO');
    expect(codeOf(planned(next), give('r1', 'c'))).toBe('PLAN_WHO');
    expect(codeOf(planned(next), give('r1', 'b'))).toBe('OK');
    // The first caller is not on duty today: anybody.
    expect(codeOf(planned(next, { firstNoAnswerBy: 'gone' }), give('r1', 'c'))).toBe('OK');
  });

  it('nobody rings an order past its last attempt', () => {
    expect(codeOf(planned(plain, { noAnswerCount: 2 }), give('r1', 'a'))).toBe('PLAN_FINISHED');
  });

  it('says nothing about a new order', () => {
    expect(codeOf(planned(plain), give('n1', 'a'))).toBe('OK');
  });
});

describe('the discount ceiling: the rule’s or less, never more', () => {
  const offers = [
    { offerId: 'f-pct', ceiling: { kind: 'PERCENT' as const, value: 10 } },
    { offerId: 'f-none', ceiling: null },
  ];

  it.each([
    ['the rule’s own', { offerId: 'f-pct', kind: 'PERCENT' as const, value: 10 }, null],
    ['less than it', { offerId: 'f-pct', kind: 'PERCENT' as const, value: 4 }, null],
    ['a hair more', { offerId: 'f-pct', kind: 'PERCENT' as const, value: 10.01 }, 'DISCOUNT_ABOVE_CEILING'],
    ['an amount where the rule is a percent', { offerId: 'f-pct', kind: 'AMOUNT' as const, value: 1 }, 'DISCOUNT_NOT_ALLOWED'],
    ['a negative one', { offerId: 'f-pct', kind: 'PERCENT' as const, value: -1 }, 'DISCOUNT_NOT_ALLOWED'],
    ['not a number', { offerId: 'f-pct', kind: 'PERCENT' as const, value: Number.NaN }, 'DISCOUNT_NOT_ALLOWED'],
    ['an offer the rule gives none on', { offerId: 'f-none', kind: 'PERCENT' as const, value: 1 }, 'DISCOUNT_NOT_ALLOWED'],
    ['an offer it does not know', { offerId: 'f-else', kind: 'PERCENT' as const, value: 1 }, 'DISCOUNT_NOT_ALLOWED'],
  ])('%s', (_name, discount, code) => {
    expect(discountRefusal(offers, discount)).toBe(code);
  });

  it('no discount at all is always allowed, and none on an order that is not winback', () => {
    expect(discountRefusal(offers, null)).toBeNull();
    expect(codeOf(state(), give('n1', 'a', { discount: { offerId: 'f-pct', kind: 'PERCENT', value: 1 } }))).toBe('DISCOUNT_NOT_WINBACK');
  });

  it('and the judge asks it of every decision', () => {
    const s = state({ orders: [order('w', { bucket: 'WINBACK', winbackOffers: offers })] });
    expect(codeOf(s, give('w', 'a', { discount: { offerId: 'f-pct', kind: 'PERCENT', value: 11 } }))).toBe('DISCOUNT_ABOVE_CEILING');
    expect(codeOf(s, give('w', 'a', { discount: { offerId: 'f-pct', kind: 'PERCENT', value: 9 } }))).toBe('OK');
  });
});
