import { World, at, minutesBefore, pullFrom, rule, where } from './pull-proof-world';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { Selection } from './model';

/**
 * MAT-1 PROOF — THE MATERIALS THE OWNER FILLS IN: «دقائق من آخر اتصال» · «دقائق من الإلغاء» · «يوم إنشاء الطلب» (with the relative day «اليوم − N») · «عملة الطلب» ·
 * «عدد مرات التأجيل» · «مدة آخر مكالمة». The real `POST /api/confirmation/pull` over the replay's strict database in memory, the clock injected. A rule's condition on one
 * of them filters the basket it pulls from; the facts hold only times, counts and codes. No number below is in the code: each is the one the test's rule was given. The rule
 * switched off, or the engine off, gives today's pull.
 */

let route: () => Promise<Response>;
beforeAll(async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  route = (await import('@/app/api/confirmation/pull/route')).POST;
});
afterAll(() => vi.useRealTimers());

const dealt = async (w: World, n = 6): Promise<string[]> => {
  const out: string[] = [];
  for (let i = 0; i < n; i++) {
    const got = await w.pull(route, 'a1');
    if (!got.id) break;
    out.push(got.id);
  }
  expect(w.faults).toEqual([]);
  return out;
};
const under = (id: string, filters: Selection, buckets: Parameters<typeof pullFrom>[0]) => rule(id, { filters, then: [pullFrom(buckets)] });

describe('«دقائق من آخر اتصال»: the time since the LAST call on the order', () => {
  /** Three rung orders, oldest first: the last call was 300, 600 and 1500 minutes ago (the first call of each is older still). */
  function rung(): World {
    const w = new World(['a1']);
    for (const [id, age, last] of [['a', 3000, 300], ['b', 2900, 600], ['c', 2800, 1500]] as const) {
      w.order({ id, createdAt: minutesBefore(w.now, age), confirmationStatus: 'NO_ANSWER' });
      w.call(id, 'someone', minutesBefore(w.now, last + 400));
      w.call(id, 'someone', minutesBefore(w.now, last));
    }
    return w;
  }

  it('gte / lt / between: counted from the last call, not the first', async () => {
    const w = rung();
    w.setEngine([under('f', where('order.sinceLastCall', 'gte', 500), ['NO_ANSWER_DUE'])]);
    expect(await dealt(w)).toEqual(['b', 'c']);
    const x = rung();
    x.setEngine([under('f', where('order.sinceLastCall', 'lt', 400), ['NO_ANSWER_DUE'])]);
    expect(await dealt(x)).toEqual(['a']);
    const y = rung();
    y.setEngine([under('f', where('order.sinceLastCall', 'between', [400, 1000]), ['NO_ANSWER_DUE'])]);
    expect(await dealt(y)).toEqual(['b']);
  });

  it('olderThan / newerThan read the same minutes', async () => {
    const w = rung();
    w.setEngine([under('f', where('order.sinceLastCall', 'olderThan', 1000), ['NO_ANSWER_DUE'])]);
    expect(await dealt(w)).toEqual(['c']);
    const x = rung();
    x.setEngine([under('f', where('order.sinceLastCall', 'newerThan', 700), ['NO_ANSWER_DUE'])]);
    expect(await dealt(x)).toEqual(['a', 'b']);
  });

  it('an order nobody called has no such time: nothing matches it', async () => {
    const w = new World(['a1']);
    w.order({ id: 'fresh', createdAt: minutesBefore(w.now, 300) });
    w.setEngine([under('f', where('order.sinceLastCall', 'gte', 0), ['NEW'])]);
    expect(await dealt(w)).toEqual([]);
  });

  it('the rule off, or the engine off: today’s order, the oldest first', async () => {
    const w = rung();
    w.setEngine([under('f', where('order.sinceLastCall', 'gte', 1000), ['NO_ANSWER_DUE'])]);
    expect((await w.pull(route, 'a1')).id).toBe('c');
    w.switchRule('f', false);
    expect((await w.pull(route, 'a1')).id).toBe('a');
    w.switchRule('f', true);
    w.switchEngine(false);
    expect((await w.pull(route, 'a1')).id).toBe('b');
  });
});

describe('«مدة آخر مكالمة»: how long the last call lasted, when the store measures it', () => {
  function timed(): World {
    const w = new World(['a1']);
    for (const [id, age, seconds] of [['short', 3000, 20], ['long', 2900, 120], ['unmeasured', 2800, undefined]] as const) {
      w.order({ id, createdAt: minutesBefore(w.now, age), confirmationStatus: 'NO_ANSWER' });
      w.call(id, 'someone', minutesBefore(w.now, 500), 'NO_ANSWER', seconds);
    }
    return w;
  }

  it('gte / lt read the seconds; «not measured» is never zero', async () => {
    const w = timed();
    w.setEngine([under('f', where('order.lastCallSeconds', 'gte', 60), ['NO_ANSWER_DUE'])]);
    expect(await dealt(w)).toEqual(['long']);
    const x = timed();
    x.setEngine([under('f', where('order.lastCallSeconds', 'lt', 60), ['NO_ANSWER_DUE'])]);
    expect(await dealt(x)).toEqual(['short']);
  });

  it('the rule off: today’s order', async () => {
    const w = timed();
    w.setEngine([under('f', where('order.lastCallSeconds', 'gte', 60), ['NO_ANSWER_DUE'])]);
    w.switchRule('f', false);
    expect((await w.pull(route, 'a1')).id).toBe('short');
  });
});

describe('«دقائق من الإلغاء»: the time since the loss, in the baskets that have one', () => {
  const policy = { afterDays: 14, reasons: [], discounts: [], returnsAfterDays: 3 };
  function world(): World {
    const w = new World(['a1']);
    w.setCenter({ winback: policy });
    w.switchWinbackRules(true);
    w.switchWinbackPull(true);
    w.winback({ id: 'old-50', lostDaysAgo: 50, priced: true });
    w.winback({ id: 'old-40', lostDaysAgo: 40, priced: true });
    w.returned({ id: 'ret-9', returnedDaysAgo: 9 });
    w.returned({ id: 'ret-5', returnedDaysAgo: 5 });
    w.order({ id: 'live', createdAt: minutesBefore(w.now, 600) });
    return w;
  }
  const DAY = 1440;

  it('win-back old: counted from the loss', async () => {
    const w = world();
    w.setEngine([under('f', where('order.sinceCancel', 'lt', 45 * DAY), ['WINBACK_OLD'])]);
    expect((await w.pull(route, 'a1')).id).toBe('old-40');
    const x = world();
    x.setEngine([under('f', where('order.sinceCancel', 'gte', 45 * DAY), ['WINBACK_OLD'])]);
    expect((await x.pull(route, 'a1')).id).toBe('old-50');
  });

  it('returns: counted from the day the parcel was received', async () => {
    const w = world();
    w.setEngine([under('f', where('order.sinceCancel', 'gte', 7 * DAY), ['RETURNS'])]);
    expect(await dealt(w, 3)).toEqual(['ret-9']);
    const x = world();
    x.setEngine([under('f', where('order.sinceCancel', 'lt', 7 * DAY), ['RETURNS'])]);
    expect(await dealt(x, 3)).toEqual(['ret-5']);
  });

  it('a live order was never cancelled: the new basket has no such time, nothing matches', async () => {
    const w = world();
    w.setEngine([under('f', where('order.sinceCancel', 'gte', 0), ['NEW'])]);
    expect(await dealt(w)).toEqual([]);
  });

  it('the rule off: today’s pull', async () => {
    const w = world();
    w.setEngine([under('f', where('order.sinceCancel', 'lt', 45 * DAY), ['WINBACK_OLD'])]);
    w.switchRule('f', false);
    expect((await w.pull(route, 'a1')).id).toBe('live');
  });
});

describe('«يوم إنشاء الطلب»: the creation DAY, and the relative day «اليوم − N»', () => {
  /** Tuesday 1 December, 10:00 (the store's timezone here is UTC). One order each: today at 09:00, yesterday at 23:30, two days ago, eleven days ago. */
  function week(): World {
    const w = new World(['a1'], at(10));
    w.order({ id: 'old', createdAt: new Date(Date.UTC(2026, 10, 20, 12)) });
    w.order({ id: 'two-days', createdAt: new Date(Date.UTC(2026, 10, 29, 12)) });
    w.order({ id: 'yesterday', createdAt: new Date(Date.UTC(2026, 10, 30, 23, 30)) });
    w.order({ id: 'today', createdAt: at(9) });
    return w;
  }
  const on = (operator: string, value: string | string[]) => under('f', where('order.createdOn', operator, value), ['NEW']);

  it('is «اليوم»: a calendar day, not the last twelve hours (yesterday at 23:30 is NOT today)', async () => {
    const w = week();
    w.setEngine([on('is', 'TODAY')]);
    expect(await dealt(w)).toEqual(['today']);
  });

  it('after / before / between with «اليوم − N»', async () => {
    const w = week();
    w.setEngine([on('gte', 'TODAY-2')]);
    expect(await dealt(w)).toEqual(['two-days', 'yesterday', 'today']);
    const x = week();
    x.setEngine([on('lt', 'TODAY-1')]);
    expect(await dealt(x)).toEqual(['old', 'two-days']);
    const y = week();
    y.setEngine([on('between', ['TODAY-3', 'TODAY-1'])]);
    expect(await dealt(y)).toEqual(['two-days', 'yesterday']);
    const z = week();
    z.setEngine([on('gt', 'TODAY-1')]);
    expect(await dealt(z)).toEqual(['today']);
  });

  it('a real date works the same way, and mixes with a relative one', async () => {
    const w = week();
    w.setEngine([on('is', '2026-11-29')]);
    expect(await dealt(w)).toEqual(['two-days']);
    const x = week();
    x.setEngine([on('between', ['2026-11-25', 'TODAY-1'])]);
    expect(await dealt(x)).toEqual(['two-days', 'yesterday']);
  });

  it('it is resolved from the instant: the next morning «اليوم − 1» is the day before it', async () => {
    const w = week();
    w.setEngine([on('is', 'TODAY-1')]);
    expect(await dealt(w)).toEqual(['yesterday']);
    const x = week();
    x.setEngine([on('is', 'TODAY-1')]);
    x.goto(at(10, 0, 2));
    expect(await dealt(x)).toEqual(['today']);
  });

  it('the rule off, or the engine off: today’s order, the oldest first', async () => {
    const w = week();
    w.setEngine([on('is', 'TODAY')]);
    expect((await w.pull(route, 'a1')).id).toBe('today');
    w.switchRule('f', false);
    expect((await w.pull(route, 'a1')).id).toBe('old');
    w.switchRule('f', true);
    w.switchEngine(false);
    expect((await w.pull(route, 'a1')).id).toBe('two-days');
  });
});

describe('«عدد مرات التأجيل» and «عملة الطلب»: a count and a code', () => {
  function desk(): World {
    const w = new World(['a1']);
    w.order({ id: 'p0', createdAt: minutesBefore(w.now, 900) });
    w.order({ id: 'p1', createdAt: minutesBefore(w.now, 800), postponeCount: 1, currency: 'USD' });
    w.order({ id: 'p3', createdAt: minutesBefore(w.now, 700), postponeCount: 3, currency: 'SAR' });
    return w;
  }

  it('the postponements: is / gte read the count', async () => {
    const w = desk();
    w.setEngine([under('f', where('order.postponements', 'is', 0), ['NEW'])]);
    expect(await dealt(w)).toEqual(['p0']);
    const x = desk();
    x.setEngine([under('f', where('order.postponements', 'gte', 1), ['NEW'])]);
    expect(await dealt(x)).toEqual(['p1', 'p3']);
  });

  it('the currency: is / in / isNot read the code', async () => {
    const w = desk();
    w.setEngine([under('f', where('order.currency', 'is', 'USD'), ['NEW'])]);
    expect(await dealt(w)).toEqual(['p1']);
    const x = desk();
    x.setEngine([under('f', where('order.currency', 'in', ['USD', 'SAR']), ['NEW'])]);
    expect(await dealt(x)).toEqual(['p1', 'p3']);
    const y = desk();
    y.setEngine([under('f', where('order.currency', 'isNot', 'JOD'), ['NEW'])]);
    expect(await dealt(y)).toEqual(['p1', 'p3']);
  });

  it('the rule off, or the engine off: today’s order', async () => {
    const w = desk();
    w.setEngine([under('f', where('order.currency', 'is', 'SAR'), ['NEW'])]);
    expect((await w.pull(route, 'a1')).id).toBe('p3');
    w.switchRule('f', false);
    expect((await w.pull(route, 'a1')).id).toBe('p0');
    w.switchRule('f', true);
    w.switchEngine(false);
    expect((await w.pull(route, 'a1')).id).toBe('p1');
  });
});
