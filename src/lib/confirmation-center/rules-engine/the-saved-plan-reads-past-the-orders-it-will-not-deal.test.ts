import { World, minutesBefore, pullFrom, rule } from './pull-proof-world';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

/**
 * THE PULL ANSWERED «NO ORDERS» WITH DUE ORDERS WAITING (production, 6/12).
 *
 * «جاهز للسحب الآن 663 = جديد 0 · إعادة حان موعدها 561», and every press of «اسحب» — the owner's, the six agents' — answered «لا توجد طلبات بانتظار التأكيد الآن».
 *
 * With a saved no-answer plan the plan is the authority on what is due and whose turn it is, and it read ONE window of the sixty oldest rung orders to find that out. When
 * those sixty were orders the plan will never deal again (all its attempts made — the plan CLOSES them), the pull stopped there: the due orders just behind the window were
 * never looked at, and the counter, which does not read the plan, kept counting them. The plan now reads on, a window at a time, until a window holds an order it deals.
 *
 * Through the REAL `POST /api/confirmation/pull`. Written first against the old code: it failed there with 404 and no order.
 */

let route: () => Promise<Response>;
beforeAll(async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  route = (await import('@/app/api/confirmation/pull/route')).POST;
});
afterAll(() => vi.useRealTimers());

/** Attempt 1 is the pull's; the second is due 60 minutes after it, by anybody; that is the plan's last — two attempts in all. */
const PLAN = { minGapMinutes: 0, attempts: [{ day: 1, when: { kind: 'AFTER' as const, minutes: 60 }, who: 'ANY' as const }] };

/** 70 old orders the plan is finished with (two attempts made), and a few younger ones rung once more than an hour ago: those are due. */
function queue(w: World): void {
  w.setCenter({ noAnswerPlan: PLAN });
  for (let i = 0; i < 70; i++) w.order({ id: `done-${i}`, createdAt: minutesBefore(w.now, 5000 - i), confirmationStatus: 'NO_ANSWER', attempts: 2 });
  for (let i = 0; i < 5; i++) w.order({ id: `due-${i}`, createdAt: minutesBefore(w.now, 900 - i), confirmationStatus: 'NO_ANSWER', attempts: 1 });
}

describe('a due order behind sixty the plan will not deal is still dealt', () => {
  it('the plan alone (the store has no rule in the editor)', async () => {
    const w = new World(['a1']);
    queue(w);
    const got = await w.pull(route, 'a1');
    expect({ status: got.status, id: got.id }).toEqual({ status: 201, id: 'due-0' });
    expect(w.faults).toEqual([]);
  });

  it('the rules engine on, with no rule at all', async () => {
    const w = new World(['a1']);
    queue(w);
    w.setEngine([]);
    expect((await w.pull(route, 'a1')).id).toBe('due-0');
  });

  it('the rules engine on, with a rule that deals «لا رد المستحق» — the plan still says what is due, past the first window', async () => {
    const w = new World(['a1']);
    queue(w);
    w.setEngine([rule('r', { then: [pullFrom(['NO_ANSWER_DUE'])] })]);
    expect((await w.pull(route, 'a1')).id).toBe('due-0');
  });

  it('and every due order comes, one press after another, and then «no orders» — the ones the plan finished are never dealt', async () => {
    const w = new World(['a1']);
    queue(w);
    const dealt: string[] = [];
    for (let i = 0; i < 8; i++) {
      const got = await w.pull(route, 'a1');
      if (!got.id) break;
      dealt.push(got.id);
    }
    expect(dealt).toEqual(['due-0', 'due-1', 'due-2', 'due-3', 'due-4']);
  });
});
