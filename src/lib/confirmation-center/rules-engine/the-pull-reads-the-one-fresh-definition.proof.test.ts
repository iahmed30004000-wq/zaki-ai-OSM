import { World, minutesBefore, pullFrom, rule, stackOf, piece, where } from './pull-proof-world';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { Selection } from './model';

/**
 * M13 PROOF — «طازج» AS A CONDITION, READ FROM THE ONE DEFINITION. The real `POST /api/confirmation/pull` over the replay's strict database in memory, the clock injected.
 * Fresh = a NEW order, never pulled, at or under the owner's ONE setting (`confirmationRule.freshMinutes`, 120 by default). `order.isFresh`, `bucket.NEW.freshCount` and
 * `bucket.NEW.newestAgeMinutes` read it, and so does the «الطازج أول» ordering piece: changing the setting changes what the pull deals. No rule using them, or the rule off,
 * is today's pull.
 */

let route: () => Promise<Response>;
beforeAll(async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  route = (await import('@/app/api/confirmation/pull/route')).POST;
});
afterAll(() => vi.useRealTimers());

const dealt = async (w: World, n = 8): Promise<string[]> => {
  const out: string[] = [];
  for (let i = 0; i < n; i++) {
    const got = await w.pull(route, 'a1');
    if (!got.id) break;
    out.push(got.id);
  }
  expect(w.faults).toEqual([]);
  return out;
};

/** Four new orders, oldest first: 900, 150, 100 and 30 minutes old. With the default of 120: the last two are fresh. */
function desk(): World {
  const w = new World(['a1']);
  w.order({ id: 'ancient', createdAt: minutesBefore(w.now, 900) });
  w.order({ id: 'old', createdAt: minutesBefore(w.now, 150) });
  w.order({ id: 'recent', createdAt: minutesBefore(w.now, 100) });
  w.order({ id: 'just', createdAt: minutesBefore(w.now, 30) });
  return w;
}
const fresh = (value: boolean) => rule('f', { filters: where('order.isFresh', 'is', value), then: [pullFrom(['NEW'])] });

describe('«طلب طازج» (order.isFresh) reads the owner’s one setting', () => {
  it('with nothing saved the default of 120 minutes decides: only the new orders at or under it', async () => {
    const w = desk();
    w.setEngine([fresh(true)]);
    expect(await dealt(w)).toEqual(['recent', 'just']);
  });

  it('is false: the orders that are NOT fresh', async () => {
    const w = desk();
    w.setEngine([fresh(false)]);
    expect(await dealt(w)).toEqual(['ancient', 'old']);
  });

  it('CHANGING THE SETTING CHANGES THE RESULT: 60 minutes keeps one, 200 takes three', async () => {
    const tight = desk();
    tight.setEngine([fresh(true)]);
    tight.setFresh(60);
    expect(await dealt(tight)).toEqual(['just']);
    const loose = desk();
    loose.setEngine([fresh(true)]);
    loose.setFresh(200);
    expect(await dealt(loose)).toEqual(['old', 'recent', 'just']);
  });

  it('an order already rung is never fresh, however young', async () => {
    const w = new World(['a1']);
    w.order({ id: 'rung', createdAt: minutesBefore(w.now, 10), confirmationStatus: 'NO_ANSWER', attempts: 1 });
    w.order({ id: 'new', createdAt: minutesBefore(w.now, 20) });
    w.setEngine([rule('f', { filters: where('order.isFresh', 'is', true), then: [pullFrom(['NEW', 'NO_ANSWER_DUE'])] })]);
    expect(await dealt(w)).toEqual(['new']);
  });

  it('the rule off, or the engine off: today’s pull, the oldest first', async () => {
    const w = desk();
    w.setEngine([fresh(true)]);
    expect((await w.pull(route, 'a1')).id).toBe('recent');
    w.switchRule('f', false);
    expect((await w.pull(route, 'a1')).id).toBe('ancient');
    w.switchRule('f', true);
    w.switchEngine(false);
    expect((await w.pull(route, 'a1')).id).toBe('old');
  });
});

describe('the «الطازج أول» piece reads the same setting (its old own minutes are gone)', () => {
  const ordered = () => rule('o', { then: [pullFrom(['NEW'], stackOf(piece('FRESH_UNDER'), piece('OLDEST')))] });

  it('the fresh ones go first, the oldest first inside each group', async () => {
    const w = desk();
    w.setEngine([ordered()]);
    expect(await dealt(w)).toEqual(['recent', 'just', 'ancient', 'old']);
  });

  it('a wider setting widens the fresh group', async () => {
    const w = desk();
    w.setEngine([ordered()]);
    w.setFresh(200);
    expect(await dealt(w)).toEqual(['old', 'recent', 'just', 'ancient']);
  });
});

describe('the basket’s fresh figures (bucket.NEW.freshCount, bucket.NEW.newestAgeMinutes)', () => {
  /** A rule that, when it fits, pulls ONLY «no-answer»; the base pulls «new» first. */
  const fitting = (filters: Selection) => rule('c', { filters, then: [pullFrom(['NO_ANSWER_DUE'])] });
  const seeded = (): World => {
    const w = desk();
    w.order({ id: 'retry', createdAt: minutesBefore(w.now, 1000), confirmationStatus: 'NO_ANSWER', attempts: 1 });
    return w;
  };
  const fits = async (w: World): Promise<boolean> => (await w.pull(route, 'a1')).id === 'retry';

  it.each<[string, Selection, boolean]>([
    ['two fresh orders wait (default 120)', where('bucket.NEW.freshCount', 'is', 2), true],
    ['three or more fresh orders wait', where('bucket.NEW.freshCount', 'gte', 3), false],
    ['no fresh order waits', where('bucket.NEW.freshCount', 'is', 0), false],
    ['the newest new order is about 30 minutes old', where('bucket.NEW.newestAgeMinutes', 'lt', 45), true],
    ['the newest new order is over an hour old', where('bucket.NEW.newestAgeMinutes', 'gt', 60), false],
    ['no fresh order waits in «no-answer» (always 0)', where('bucket.NO_ANSWER_DUE.freshCount', 'is', 0), true],
  ])('%s', async (_name, filters, shouldFit) => {
    const w = seeded();
    w.setEngine([fitting(filters)]);
    expect(await fits(w)).toBe(shouldFit);
    expect(w.faults).toEqual([]);
  });

  it('CHANGING THE SETTING CHANGES THE COUNT: with 60 minutes only one is fresh, so «two or more» stops fitting', async () => {
    const w = seeded();
    w.setEngine([fitting(where('bucket.NEW.freshCount', 'gte', 2))]);
    expect(await fits(w)).toBe(true);
    const x = seeded();
    x.setEngine([fitting(where('bucket.NEW.freshCount', 'gte', 2))]);
    x.setFresh(60);
    expect(await fits(x)).toBe(false);
  });

  it('an empty basket has no newest age: the condition is not met', async () => {
    const w = new World(['a1']);
    w.order({ id: 'retry', createdAt: minutesBefore(w.now, 1000), confirmationStatus: 'NO_ANSWER', attempts: 1 });
    w.setEngine([fitting(where('bucket.NEW.newestAgeMinutes', 'gte', 0))]);
    expect((await w.pull(route, 'a1')).id).toBe('retry'); // the rule did not fit: «no-answer» is also all the base has
    const x = new World(['a1']);
    x.order({ id: 'retry', createdAt: minutesBefore(x.now, 1000), confirmationStatus: 'NO_ANSWER', attempts: 1 });
    x.order({ id: 'n', createdAt: minutesBefore(x.now, 30) });
    x.setEngine([fitting(where('bucket.NEW.newestAgeMinutes', 'gte', 0))]);
    expect((await x.pull(route, 'a1')).id).toBe('retry'); // a new order waits, so the rule fits and pulls only «no-answer»
  });

  it('the rule off: today’s pull deals the new first', async () => {
    const w = seeded();
    w.setEngine([fitting(where('bucket.NEW.freshCount', 'is', 2))]);
    w.switchRule('c', false);
    expect((await w.pull(route, 'a1')).id).toBe('ancient');
  });
});
