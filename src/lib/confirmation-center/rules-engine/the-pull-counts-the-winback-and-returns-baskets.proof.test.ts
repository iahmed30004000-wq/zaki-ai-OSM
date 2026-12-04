import { World, pullFrom, rule, where } from './pull-proof-world';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { BUCKETS, FIELDS } from './registry';

/**
 * RE5a PROOF — «كم بقي بالسلة» FOR THE WIN-BACK AND RETURNS BASKETS. The real `POST /api/confirmation/pull` over the replay's strict database in memory, the clock injected,
 * the win-back pull ON. What she did today in a basket, what is left of her quota in it, how many wait in it and how old the oldest is are conditions a rule may read for
 * «استرجاع جديد», «استرجاع قديم» and «المرتجع», like the three shared baskets; the issues basket stays out. The rule off, or the engine off, gives today's pull.
 */

let route: () => Promise<Response>;
beforeAll(async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  route = (await import('@/app/api/confirmation/pull/route')).POST;
});
afterAll(() => vi.useRealTimers());

const policy = { afterDays: 14, reasons: [], discounts: [], returnsAfterDays: 3 };
function world(): World {
  const w = new World(['a1']);
  w.setCenter({ winback: policy });
  w.switchWinbackRules(true);
  w.switchWinbackPull(true);
  w.winback({ id: 'old-50', lostDaysAgo: 50, priced: true });
  w.winback({ id: 'old-40', lostDaysAgo: 40, priced: true });
  w.winback({ id: 'new-3', lostDaysAgo: 3, priced: true });
  w.returned({ id: 'ret-9', returnedDaysAgo: 9 });
  w.returned({ id: 'ret-5', returnedDaysAgo: 5 });
  return w;
}
const dealtBy = async (w: World, n: number): Promise<(string | null)[]> => {
  const out: (string | null)[] = [];
  for (let i = 0; i < n; i++) out.push((await w.pull(route, 'a1')).id);
  expect(w.faults).toEqual([]);
  return out;
};
const only = (id: string, filters: ReturnType<typeof where> | null, buckets: Parameters<typeof pullFrom>[0]) => rule(id, { filters, then: [pullFrom(buckets)] });

describe('how many wait in the basket, and how old the oldest is', () => {
  it.each([
    ['old: two wait', where('queue.count.WINBACK_OLD', 'is', 2), true],
    ['old: three do not', where('queue.count.WINBACK_OLD', 'gte', 3), false],
    ['new: one waits', where('queue.count.WINBACK_NEW', 'is', 1), true],
    ['returns: two wait', where('queue.count.RETURNS', 'is', 2), true],
    ['returns: not three', where('queue.count.RETURNS', 'gt', 2), false],
    ['old: the oldest was lost over 45 days ago', where('queue.oldest.WINBACK_OLD', 'gt', 45 * 1440), true],
    ['old: the oldest was not lost over 55 days ago', where('queue.oldest.WINBACK_OLD', 'gt', 55 * 1440), false],
    ['new: the oldest was lost under a week ago', where('queue.oldest.WINBACK_NEW', 'lt', 7 * 1440), true],
    ['returns: the oldest was received over 8 days ago', where('queue.oldest.RETURNS', 'gt', 8 * 1440), true],
    ['returns: not over 10 days ago', where('queue.oldest.RETURNS', 'gt', 10 * 1440), false],
  ])('%s', async (_name, filters, fits) => {
    const w = world();
    w.setEngine([only('c', filters, ['RETURNS'])]);
    // A rule that does not fit leaves today's pull, which has no returns basket: she is never handed a return then.
    const got = (await w.pull(route, 'a1')).id;
    if (fits) expect(got).toBe('ret-9');
    else expect(got).not.toBe('ret-9');
  });

  it('the numbers follow what is taken: she takes one return, one is left, and the rule no longer fits', async () => {
    const w = world();
    w.setEngine([only('c', where('queue.count.RETURNS', 'is', 2), ['RETURNS'])]);
    const [first, second] = await dealtBy(w, 2);
    expect(first).toBe('ret-9');
    expect(second).not.toBe('ret-5');
  });

  it('the rule off, or the engine off: today’s pull (no returns basket without the rule)', async () => {
    const w = world();
    w.setEngine([only('c', where('queue.count.RETURNS', 'is', 2), ['RETURNS'])]);
    w.switchRule('c', false);
    expect(String((await w.pull(route, 'a1')).id)).not.toMatch(/^ret-/);
    w.switchRule('c', true);
    w.switchEngine(false);
    expect(String((await w.pull(route, 'a1')).id)).not.toMatch(/^ret-/);
  });
});

describe('what she did today and what is left of her quota in the basket', () => {
  const old = rule('z-old', { then: [pullFrom(['WINBACK_OLD']), { action: 'QUOTA', bucket: 'WINBACK_OLD', per: 'DAY', limit: 1 }] });

  it('doneToday: after one «old» she is moved on to the «new» basket', async () => {
    const w = world();
    w.setEngine([old, rule('after', { filters: where('agent.doneToday.WINBACK_OLD', 'gte', 1), then: [pullFrom(['WINBACK_NEW'])] })]);
    expect(await dealtBy(w, 3)).toEqual(['old-50', 'new-3', null]);
  });

  it('quotaLeft: her one «old» spent, the rule that reads it fits', async () => {
    const w = world();
    w.setEngine([old, rule('next', { filters: where('agent.quotaLeft.WINBACK_OLD', 'is', 0), then: [pullFrom(['WINBACK_NEW'])] })]);
    expect(await dealtBy(w, 3)).toEqual(['old-50', 'new-3', null]);
  });

  it('doneToday of the returns basket', async () => {
    const w = world();
    w.setEngine([rule('z-ret', { then: [pullFrom(['RETURNS'])] }), rule('after', { filters: where('agent.doneToday.RETURNS', 'gte', 1), then: [pullFrom(['WINBACK_OLD'])] })]);
    expect(await dealtBy(w, 3)).toEqual(['ret-9', 'old-50', 'old-40']);
  });

  it('the rules off, or the engine off: today’s pull', async () => {
    const w = world();
    w.setEngine([old, rule('after', { filters: where('agent.doneToday.WINBACK_OLD', 'gte', 1), then: [pullFrom(['WINBACK_NEW'])] })]);
    w.switchRule('after', false);
    expect(await dealtBy(w, 2)).toEqual(['old-50', null]); // her quota of «old» alone
    w.switchEngine(false);
    expect((await w.pull(route, 'a1')).id).not.toBeNull();
  });
});

describe('the registry offers them, and the issues basket stays hidden', () => {
  it('every counter of the three win-back baskets is WIRED; the issues basket has none', () => {
    const keys = ['WINBACK_NEW', 'WINBACK_OLD', 'RETURNS'].flatMap((b) => [`agent.doneToday.${b}`, `agent.quotaLeft.${b}`, `queue.count.${b}`, `queue.oldest.${b}`]);
    for (const key of keys) expect(FIELDS.find((f) => f.key === key)?.status, key).toBe('WIRED');
    for (const f of FIELDS.filter((x) => x.key.endsWith('.ISSUES'))) expect(f.status, f.key).toBe('PLANNED');
    expect(BUCKETS.find((b) => b.key === 'ISSUES')?.status).toBe('PLANNED');
  });
});
