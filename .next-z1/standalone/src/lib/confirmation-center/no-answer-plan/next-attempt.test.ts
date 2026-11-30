import { describe, expect, it } from 'vitest';
import { zonedTimeToInstant } from '../../business-calendar';
import type { CenterAgent } from '../conflicts';
import type { NoAnswerPlan } from '../settings-model';
import { agentFor, nextAttemptFor, planAttemptCount, type PlanWorld } from './next-attempt';
import { firstDueFor, planFactsOf, type PlanOrder } from './plan-pull';

const TZ = 'Asia/Amman';
const t = (day: number, h: number, m = 0) => zonedTimeToInstant(TZ, 2026, 11, day, h, m);
const agent = (id: string, over: Partial<CenterAgent> = {}): CenterAgent => ({ id, name: id, workFrom: 9 * 60, workTo: 17 * 60, takesWinback: true, noAnswerHour: null, winbackHour: null, ...over });
const A = agent('a', { noAnswerHour: 14 * 60 });
const B = agent('b', { noAnswerHour: 15 * 60 });
const C = agent('c');
const world = (onDuty: CenterAgent[], desk: CenterAgent[] = [A, B, C]): PlanWorld => ({ timezone: TZ, desk, onDuty });

// The owner's own example: 3 attempts over 2 days — #2 same day in her hour, #3 next day by the next agent.
const PLAN: NoAnswerPlan = {
  minGapMinutes: 60,
  attempts: [
    { day: 1, when: { kind: 'HANDLER_HOUR' }, who: 'SAME' },
    { day: 2, when: { kind: 'AT', time: '11:00' }, who: 'NEXT' },
  ],
};
const facts = (over: Partial<Parameters<typeof nextAttemptFor>[1]> = {}) => ({ attemptsMade: 1, firstAttemptAt: t(2, 10), lastAttemptAt: t(2, 10), pullerId: 'a', ...over });

describe('the next attempt of the saved no-answer plan', () => {
  it('#2: the same day, in the puller’s own no-answer hour, by her — with its why', () => {
    const n = nextAttemptFor(PLAN, facts(), world([A, B, C]), A);
    expect(n).toMatchObject({ kind: 'ATTEMPT', number: 2, agent: { id: 'a' }, movedByGap: false });
    expect(n.kind === 'ATTEMPT' && n.dueAt).toEqual(t(2, 14));
    expect(n.kind === 'ATTEMPT' && n.why).toContain('المحاولة 2');
  });

  it('#3: the next local day at the fixed hour, by the next on duty in turn', () => {
    const n = nextAttemptFor(PLAN, facts({ attemptsMade: 2, lastAttemptAt: t(2, 14) }), world([A, B, C]), A);
    expect(n).toMatchObject({ kind: 'ATTEMPT', number: 3, agent: { id: 'b' } });
    expect(n.kind === 'ATTEMPT' && n.dueAt).toEqual(t(3, 11));
  });

  it('after the last attempt the order closes into «ملغاة سابقاً»', () => {
    expect(planAttemptCount(PLAN)).toBe(3);
    expect(nextAttemptFor(PLAN, facts({ attemptsMade: 3 }), world([A, B, C]), A)).toMatchObject({ kind: 'CLOSE', to: 'PREVIOUSLY_CANCELLED' });
  });

  it('GAP: an attempt closer than the minimum gap moves to the first valid time after the previous one', () => {
    // Her hour is 14:00 but the previous attempt was at 13:30, with a 60-minute gap → 14:30, and the why says it moved.
    const n = nextAttemptFor(PLAN, facts({ lastAttemptAt: t(2, 13, 30) }), world([A, B, C]), A);
    expect(n.kind === 'ATTEMPT' && n.dueAt).toEqual(t(2, 14, 30));
    expect(n).toMatchObject({ movedByGap: true });
    expect(n.kind === 'ATTEMPT' && n.why).toContain('الفاصل الأدنى');
    // Exactly at the gap is not moved.
    expect(nextAttemptFor(PLAN, facts({ lastAttemptAt: t(2, 13) }), world([A, B, C]), A)).toMatchObject({ movedByGap: false });
  });

  it('AFTER N minutes counts from the previous attempt, and the gap still wins over a shorter N', () => {
    const plan: NoAnswerPlan = { minGapMinutes: 90, attempts: [{ day: 1, when: { kind: 'AFTER', minutes: 30 }, who: 'ANY' }] };
    const n = nextAttemptFor(plan, facts(), world([A]), A);
    expect(n.kind === 'ATTEMPT' && n.dueAt).toEqual(t(2, 11, 30));
    expect(n).toMatchObject({ anyAgent: true, agent: null });
  });

  it('SAME AGENT OFFSET: with two on duty «two after her» is herself, and the why says so; with one alone NEXT is herself', () => {
    expect(agentFor('SECOND_NEXT', 'a', world([A, B])).agent?.id).toBe('a');
    expect(agentFor('SECOND_NEXT', 'a', world([A, B])).why).toContain('رجعت لنفس اللي سحبت');
    expect(agentFor('NEXT', 'a', world([A])).agent?.id).toBe('a');
    expect(agentFor('SECOND_NEXT', 'a', world([A, B, C])).agent?.id).toBe('c');
  });

  it('the rotation counts only agents ON DUTY: an off-duty next agent is skipped', () => {
    expect(agentFor('NEXT', 'a', world([A, C])).agent?.id).toBe('c');
    // The puller went off duty: SAME falls to the first on duty after her.
    expect(agentFor('SAME', 'a', world([B, C])).agent?.id).toBe('b');
  });

  it('NO ON-DUTY AGENT: nobody is named, the attempt waits, the why says why — and nobody is dealt it', () => {
    const w = world([]);
    expect(agentFor('NEXT', 'a', w)).toMatchObject({ agent: null });
    const n = nextAttemptFor(PLAN, facts({ attemptsMade: 2, lastAttemptAt: t(2, 14) }), w, A);
    expect(n).toMatchObject({ kind: 'ATTEMPT', agent: null, anyAgent: false });
    expect(n.kind === 'ATTEMPT' && n.why).toContain('ما في موظفة على الدوام');
    const order: PlanOrder = { id: 'o', lines: [{ createdAt: t(2, 10), result: 'NO_ANSWER', employeeId: 'a' }, { createdAt: t(2, 14), result: 'NO_ANSWER', employeeId: 'a' }] };
    expect(firstDueFor([order], PLAN, w, 'b', t(5, 12), (id) => agent(id))).toBeNull();
  });

  it('her hour falls back to the start of her work when she has no special one', () => {
    const plan: NoAnswerPlan = { minGapMinutes: 0, attempts: [{ day: 1, when: { kind: 'HANDLER_HOUR' }, who: 'SAME' }] };
    expect(nextAttemptFor(plan, facts({ pullerId: 'c', firstAttemptAt: t(2, 8), lastAttemptAt: t(2, 8) }), world([C]), C)).toMatchObject({ dueAt: t(2, 9) });
  });
});

describe('the plan read at the pull', () => {
  const line = (h: number, m = 0, result = 'NO_ANSWER', employeeId = 'a') => ({ createdAt: t(2, h, m), result, employeeId });

  it('counts a no-answer line as an attempt only when it is a gap after the last counted one', () => {
    expect(planFactsOf([line(10), line(10, 20), line(11)], PLAN)).toMatchObject({ attemptsMade: 2, lastAttemptAt: t(2, 11) });
    expect(planFactsOf([line(10, 0, 'ANSWERED')], PLAN)).toBeNull();
  });

  it('deals an order only to the agent the plan names, only once it is due', () => {
    const order: PlanOrder = { id: 'o1', lines: [line(10)] };
    const w = world([A, B, C]);
    const deskOf = (id: string) => agent(id);
    expect(firstDueFor([order], PLAN, w, 'a', t(2, 13, 59), deskOf)).toBeNull(); // not due
    expect(firstDueFor([order], PLAN, w, 'b', t(2, 14), deskOf)).toBeNull(); // hers, not b's
    expect(firstDueFor([order], PLAN, w, 'a', t(2, 14), deskOf)?.id).toBe('o1');
  });

  it('an order whose plan is finished is never dealt (the door closes it)', () => {
    const order: PlanOrder = { id: 'o2', lines: [line(10), line(14), { createdAt: t(3, 11), result: 'NO_ANSWER', employeeId: 'b' }] };
    expect(firstDueFor([order], PLAN, world([A, B, C]), 'a', t(9, 12), (id) => agent(id))).toBeNull();
  });
});
