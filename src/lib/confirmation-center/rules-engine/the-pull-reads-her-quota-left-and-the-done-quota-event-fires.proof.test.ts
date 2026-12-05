import { World, minutesBefore, pullFrom, rule, where } from './pull-proof-world';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

/**
 * RE5a PROOF — WHAT IS LEFT OF HER QUOTA, AND «لما بنت تخلّص حصتها». The real `POST /api/confirmation/pull` over the replay's strict database in memory, the clock injected.
 * `agent.quotaLeft.<bucket>` is the figure the resolver itself computes (the same one that closes a bucket); a rule may condition on it, and the event fires when every
 * limited quota of hers is spent. Both are read from the SAME computation — taken without the rules that read it, so no rule reads a quota it shaped. The rule off, or the
 * engine off, gives today's pull.
 */

let route: () => Promise<Response>;
beforeAll(async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  route = (await import('@/app/api/confirmation/pull/route')).POST;
});
afterAll(() => vi.useRealTimers());

function desk(): World {
  const w = new World(['a1']);
  for (let i = 1; i <= 3; i++) w.order({ id: `new-${i}`, createdAt: minutesBefore(w.now, 900 - i) });
  w.order({ id: 'retry-1', createdAt: minutesBefore(w.now, 1200), confirmationStatus: 'NO_ANSWER', attempts: 1 });
  w.order({ id: 'def-1', createdAt: minutesBefore(w.now, 1000), confirmationStatus: 'POSTPONED', postponedUntil: minutesBefore(w.now, 5) });
  return w;
}
const dealtBy = async (w: World, n: number): Promise<(string | null)[]> => {
  const out: (string | null)[] = [];
  for (let i = 0; i < n; i++) out.push((await w.pull(route, 'a1')).id);
  expect(w.faults).toEqual([]);
  return out;
};
/** Her day: one new order, then no more «new». */
const cap = rule('z-cap', { then: [pullFrom(['NEW', 'NO_ANSWER_DUE'])], limits: { perBucket: { NEW: 1 } } });

describe('agent.quotaLeft.<bucket> as a condition', () => {
  const late = (value: number, operator = 'is') => rule('late', { filters: where('agent.quotaLeft.NEW', operator, value), then: [pullFrom(['DEFERRED_DUE'])] });

  it('«الباقي من حصتها بالجديد = 0»: the rule fits only once her quota of «new» is spent', async () => {
    const w = desk();
    w.setEngine([cap, late(0)]);
    expect(await dealtBy(w, 3)).toEqual(['new-1', 'def-1', null]); // one new (one left → the rule did not fit), then the rule's own bucket
  });

  it('«الباقي أكبر من 0»: it fits while she still has quota, and stops fitting when it is spent', async () => {
    const w = desk();
    w.setEngine([cap, late(0, 'gt')]);
    expect(await dealtBy(w, 3)).toEqual(['def-1', null, null]); // fits from the start (one left): she is dealt its bucket only
  });

  it('the rule off, or the engine off: today’s pull — her quota alone moves her on to her next bucket', async () => {
    const w = desk();
    w.setEngine([cap, late(0)]);
    w.switchRule('late', false);
    expect(await dealtBy(w, 3)).toEqual(['new-1', 'retry-1', null]);
    const x = desk();
    x.setEngine([cap, late(0)]);
    x.switchEngine(false);
    expect(await dealtBy(x, 2)).toEqual(['new-1', 'new-2']);
  });
});

describe('«لما بنت تخلّص حصتها» (AGENT_DONE_QUOTA)', () => {
  const done = rule('a-done', { when: { kind: 'EVENT', event: 'AGENT_DONE_QUOTA' }, then: [pullFrom(['DEFERRED_DUE'])] });
  const only = rule('z-cap', { then: [pullFrom(['NEW'])], limits: { perBucket: { NEW: 1 } } });

  it('fires when every limited quota of hers is spent, and not before', async () => {
    const w = desk();
    w.setEngine([only, done]);
    expect(await dealtBy(w, 3)).toEqual(['new-1', 'def-1', null]); // her one «new», then the event's bucket
  });

  it('no limited quota at all is not «finished»: it never fires', async () => {
    const w = desk();
    w.setEngine([rule('z-open', { then: [pullFrom(['NEW'])] }), done]);
    expect(await dealtBy(w, 2)).toEqual(['new-1', 'new-2']);
  });

  it('the rule off: her quota ends her pull as today; the engine off: today’s pull', async () => {
    const w = desk();
    w.setEngine([only, done]);
    w.switchRule('a-done', false);
    expect(await dealtBy(w, 2)).toEqual(['new-1', null]);
    const x = desk();
    x.setEngine([only, done]);
    x.switchEngine(false);
    expect(await dealtBy(x, 2)).toEqual(['new-1', 'new-2']);
  });
});
