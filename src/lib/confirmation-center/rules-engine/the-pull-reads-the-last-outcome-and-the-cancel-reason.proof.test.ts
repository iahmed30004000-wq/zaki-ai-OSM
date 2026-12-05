import { World, at, minutesBefore, pullFrom, rule } from './pull-proof-world';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { Selection } from './model';

/**
 * RE5a PROOF — «سبب الإلغاء» and «آخر نتيجة» AS CONDITIONS. The real `POST /api/confirmation/pull` over the replay's strict database in memory, the clock injected. A rule's
 * condition on the order's cancel reason or on the outcome of the LAST call on it filters the bucket it pulls from; the facts hold only the codes (never a note, a name or a
 * number). The rule switched off, or the engine off, gives today's pull.
 */

let route: () => Promise<Response>;
beforeAll(async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  route = (await import('@/app/api/confirmation/pull/route')).POST;
});
afterAll(() => vi.useRealTimers());

const cond = (field: string, operator: string, value: string | string[]): Selection => ({ op: 'AND', items: [{ field, operator, value }] });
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

describe('«آخر نتيجة»: the outcome of the last call on the order', () => {
  /** Three rung orders, oldest first: the last call said BUSY, said NO_ANSWER, and said CALLBACK_REQUESTED after two no-answers. */
  function rung(): World {
    const w = new World(['a1']);
    for (const [id, age] of [['busy', 900], ['silent', 800], ['callback', 700]] as const) w.order({ id, createdAt: minutesBefore(w.now, age), confirmationStatus: 'NO_ANSWER' });
    w.call('busy', 'someone', minutesBefore(w.now, 500), 'NO_ANSWER');
    w.call('busy', 'someone', minutesBefore(w.now, 400), 'BUSY');
    w.call('silent', 'someone', minutesBefore(w.now, 400), 'NO_ANSWER');
    w.call('callback', 'someone', minutesBefore(w.now, 500), 'NO_ANSWER');
    w.call('callback', 'someone', minutesBefore(w.now, 450), 'NO_ANSWER');
    w.call('callback', 'someone', minutesBefore(w.now, 300), 'CALLBACK_REQUESTED');
    return w;
  }
  const under = (filters: Selection) => rule('f', { filters, then: [pullFrom(['NO_ANSWER_DUE'])] });

  it('is: only the orders whose LAST call had that outcome (an earlier one does not count)', async () => {
    const w = rung();
    w.setEngine([under(cond('order.lastOutcome', 'is', 'BUSY'))]);
    expect(await dealt(w)).toEqual(['busy']);
  });

  it('isNot and in / notIn read the same code', async () => {
    const w = rung();
    w.setEngine([under(cond('order.lastOutcome', 'isNot', 'NO_ANSWER'))]);
    expect(await dealt(w)).toEqual(['busy', 'callback']);
    const x = rung();
    x.setEngine([under(cond('order.lastOutcome', 'in', ['NO_ANSWER', 'CALLBACK_REQUESTED']))]);
    expect(await dealt(x)).toEqual(['silent', 'callback']);
    const y = rung();
    y.setEngine([under(cond('order.lastOutcome', 'notIn', ['BUSY', 'CALLBACK_REQUESTED']))]);
    expect(await dealt(y)).toEqual(['silent']);
  });

  it('an order nobody called has no outcome: «is» never matches it', async () => {
    const w = new World(['a1']);
    w.order({ id: 'fresh', createdAt: minutesBefore(w.now, 300) });
    w.setEngine([rule('f', { filters: cond('order.lastOutcome', 'is', 'NO_ANSWER'), then: [pullFrom(['NEW'])] })]);
    expect(await dealt(w)).toEqual([]);
  });

  it('the rule off, or the engine off: today’s order, the oldest first', async () => {
    const w = rung();
    w.setEngine([under(cond('order.lastOutcome', 'is', 'CALLBACK_REQUESTED'))]);
    expect((await w.pull(route, 'a1')).id).toBe('callback');
    w.switchRule('f', false);
    expect((await w.pull(route, 'a1')).id).toBe('busy');
    w.switchRule('f', true);
    w.switchEngine(false);
    expect((await w.pull(route, 'a1')).id).toBe('silent');
  });
});

describe('«سبب الإلغاء»: the order’s cancel / rejection reason code', () => {
  function desk(): World {
    const w = new World(['a1'], at(10));
    w.order({ id: 'plain', createdAt: minutesBefore(w.now, 900) });
    w.order({ id: 'price', createdAt: minutesBefore(w.now, 800), cancelReason: 'PRICE_TOO_HIGH' });
    w.order({ id: 'mind', createdAt: minutesBefore(w.now, 700), cancelReason: 'CUSTOMER_CHANGED_MIND' });
    w.order({ id: 'other', createdAt: minutesBefore(w.now, 600), cancelReason: 'OTHER' });
    return w;
  }
  const under = (filters: Selection) => rule('f', { filters, then: [pullFrom(['NEW'])] });

  it('is / in: only the orders that carry that reason', async () => {
    const w = desk();
    w.setEngine([under(cond('order.cancelReason', 'is', 'PRICE_TOO_HIGH'))]);
    expect(await dealt(w)).toEqual(['price']);
    const x = desk();
    x.setEngine([under(cond('order.cancelReason', 'in', ['CUSTOMER_CHANGED_MIND', 'OTHER']))]);
    expect(await dealt(x)).toEqual(['mind', 'other']);
  });

  it('isNot / notIn: an order with no reason is «not that reason»', async () => {
    const w = desk();
    w.setEngine([under(cond('order.cancelReason', 'isNot', 'PRICE_TOO_HIGH'))]);
    expect(await dealt(w)).toEqual(['plain', 'mind', 'other']);
    const x = desk();
    x.setEngine([under(cond('order.cancelReason', 'notIn', ['PRICE_TOO_HIGH', 'OTHER']))]);
    expect(await dealt(x)).toEqual(['plain', 'mind']);
  });

  it('the rule off, or the engine off: today’s order', async () => {
    const w = desk();
    w.setEngine([under(cond('order.cancelReason', 'is', 'OTHER'))]);
    expect((await w.pull(route, 'a1')).id).toBe('other');
    w.switchRule('f', false);
    expect((await w.pull(route, 'a1')).id).toBe('plain');
    w.switchRule('f', true);
    w.switchEngine(false);
    expect((await w.pull(route, 'a1')).id).toBe('price');
  });
});
