import { World, minutesBefore, pullFrom, rule } from './pull-proof-world';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { EMPTY_ENGINE_DOCUMENT, validateEngineDocument } from './model';
import { engineAt } from './storage';

/**
 * WB-CUSTOM PROOF — WINBACK, AS DATA THE OWNER FILLS. The real `POST /api/confirmation/pull` over the replay's strict database in memory.
 *
 *  (3) a quota written on a win-back basket (per day) stops the pull at that count — the basket is a field of the generic QUOTA action, no special case;
 *  (4) «win-back only when new is empty» is a rule over the PULL buckets: the order of the buckets in the rule decides who comes first, and a basket left out is never dealt;
 *  (6) every win-back switch stays OFF by default and after every document the editor's doors accept — the proofs that turn the pull on do it in memory only.
 */

let route: () => Promise<Response>;
beforeAll(async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  route = (await import('@/app/api/confirmation/pull/route')).POST;
});
afterAll(() => vi.useRealTimers());

const dealt = async (w: World, agent: string, n: number): Promise<(string | null)[]> => {
  const out: (string | null)[] = [];
  for (let i = 0; i < n; i++) out.push((await w.pull(route, agent)).id);
  return out;
};

describe('(3) a quota on a win-back basket', () => {
  it('per day: one old win-back order, then her pull is over for that basket', async () => {
    const w = new World(['a1']);
    w.winback({ id: 'old-50', lostDaysAgo: 50 });
    w.winback({ id: 'old-40', lostDaysAgo: 40 });
    w.switchWinbackPull(true);
    w.setEngine([rule('old-quota', { then: [pullFrom(['WINBACK_OLD'])], limits: { perBucket: { WINBACK_OLD: 1 } } })]);
    expect(await dealt(w, 'a1', 3)).toEqual(['old-50', null, null]);
    expect(w.faults).toEqual([]);
  });

  it('a quota of the new basket moves her on to the old one; zero closes a basket', async () => {
    const w = new World(['a1']);
    w.winback({ id: 'new-3', lostDaysAgo: 3 });
    w.winback({ id: 'new-5', lostDaysAgo: 5 });
    w.winback({ id: 'old-50', lostDaysAgo: 50 });
    w.switchWinbackPull(true);
    w.setEngine([rule('new-one', { then: [pullFrom(['WINBACK_NEW', 'WINBACK_OLD'])], limits: { perBucket: { WINBACK_NEW: 1 } } })]);
    expect(await dealt(w, 'a1', 3)).toEqual(['new-5', 'old-50', null]);
    const z = new World(['a1']);
    z.winback({ id: 'old-50', lostDaysAgo: 50 });
    z.switchWinbackPull(true);
    z.setEngine([rule('closed', { then: [pullFrom(['WINBACK_OLD'])], limits: { perBucket: { WINBACK_OLD: 0 } } })]);
    expect((await z.pull(route, 'a1')).id).toBeNull();
  });

  it('the returns basket takes a quota like any other', async () => {
    const w = new World(['a1']);
    w.setCenter({ winback: { afterDays: 14, reasons: [], discounts: [], returnsAfterDays: 3 } });
    w.switchWinbackRules(true);
    w.returned({ id: 'ret-1', returnedDaysAgo: 5 });
    w.returned({ id: 'ret-2', returnedDaysAgo: 4 });
    w.switchWinbackPull(true);
    w.setEngine([rule('ret-one', { then: [pullFrom(['RETURNS'])], limits: { perBucket: { RETURNS: 1 } } })]);
    const [first, second] = await dealt(w, 'a1', 2);
    expect(first).not.toBeNull(); // the replacement raised from the oldest return
    expect(second).toBeNull();
  });
});

describe('(4) «win-back only after new is empty» is data', () => {
  const seed = (w: World): void => {
    w.order({ id: 'n-1', createdAt: minutesBefore(w.now, 300) });
    w.order({ id: 'n-2', createdAt: minutesBefore(w.now, 200) });
    w.winback({ id: 'old-50', lostDaysAgo: 50 });
    w.winback({ id: 'new-3', lostDaysAgo: 3 });
    w.switchWinbackPull(true);
  };

  it('[NEW, WINBACK_NEW]: new first, then the new win-back; the old basket is left out, so it is never dealt', async () => {
    const w = new World(['a1']);
    seed(w);
    w.setEngine([rule('after-new', { then: [pullFrom(['NEW', 'WINBACK_NEW'])] })]);
    expect(await dealt(w, 'a1', 4)).toEqual(['n-1', 'n-2', 'new-3', null]);
  });

  it('[WINBACK_NEW, NEW]: the same data written the other way puts win-back first', async () => {
    const w = new World(['a1']);
    seed(w);
    w.setEngine([rule('before-new', { then: [pullFrom(['WINBACK_NEW', 'NEW'])] })]);
    expect((await w.pull(route, 'a1')).id).toBe('new-3');
  });
});

describe('(6) every win-back switch is OFF by default and after every accepted document', () => {
  const four = (doc: Parameters<typeof engineAt>[0]) => {
    const w = engineAt(doc, Date.now()).inForce.winback;
    return [w?.pull, w?.rulesOn, w?.sharedPool, w?.release?.enabled].map((v) => v === true);
  };

  it('nothing stored: all four are off', () => {
    expect(four(null)).toEqual([false, false, false, false]);
  });

  it('a document with rules and no winback key keeps them off', () => {
    const doc = validateEngineDocument({ ...EMPTY_ENGINE_DOCUMENT, rules: [rule('r', { then: [pullFrom(['WINBACK_OLD', 'RETURNS'])], limits: { perBucket: { WINBACK_OLD: 3 } } })] });
    expect(doc.ok).toBe(true);
    if (doc.ok) expect(doc.value.winback).toBeUndefined();
  });

  it('a World that never switched anything deals no win-back order, whatever a rule says', async () => {
    const w = new World(['a1']);
    w.winback({ id: 'old-50', lostDaysAgo: 50 });
    w.setEngine([rule('r', { then: [pullFrom(['WINBACK_OLD'])] })]);
    expect((await w.pull(route, 'a1')).status).toBe(404);
  });
});
