import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { defaultRules } from './defaults';
import { World, minutesBefore } from './pull-proof-world';

/**
 * P5a — THE DEFAULT RULES GIVE TODAY'S PULL, BYTE FOR BYTE (a guard; the set wires no registry entry, so it is not a `.proof.test.ts`). Through the real pull route: the same orders, the same
 * girls, the same sequence of pulls — once with the engine OFF (today's code path) and once with the engine ON holding the default set. The ids dealt, every status code and every history line
 * (the `why`, the role and the absence of an `engine` trace) are equal. The set holds no rule that shapes the pull, which is why.
 */

let route: () => Promise<Response>;
beforeAll(async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  route = (await import('@/app/api/confirmation/pull/route')).POST;
});
afterAll(() => vi.useRealTimers());

const seed = (w: World): void => {
  w.order({ id: 'old', createdAt: minutesBefore(w.now, 600) });
  w.order({ id: 'mid', createdAt: minutesBefore(w.now, 200) });
  w.order({ id: 'young', createdAt: minutesBefore(w.now, 5) });
  w.order({ id: 'retry', createdAt: minutesBefore(w.now, 900), confirmationStatus: 'NO_ANSWER', attempts: 1 });
  w.order({ id: 'def', createdAt: minutesBefore(w.now, 800), confirmationStatus: 'POSTPONED', postponedUntil: minutesBefore(w.now, 5) });
};

async function day(w: World): Promise<unknown[]> {
  const out: unknown[] = [];
  for (const agent of ['a1', 'a2', 'a1', 'a2', 'a1', 'a2', 'a1']) {
    const got = await w.pull(route, agent);
    out.push({ agent, id: got.id, status: got.status, line: got.id ? w.line(got.id) : null });
  }
  return out;
}

describe('the default set, switched on, deals today’s pull', () => {
  it('same orders, same girls: the same ids, the same status codes and the same history lines as with the engine off', async () => {
    const today = new World(['a1', 'a2']);
    seed(today);
    const off = await day(today);

    const withDefaults = new World(['a1', 'a2']);
    seed(withDefaults);
    withDefaults.setEngine(defaultRules(), [], true);
    const on = await day(withDefaults);

    expect(on).toEqual(off);
    expect(off.filter((x) => (x as { id: string | null }).id !== null).length).toBeGreaterThanOrEqual(5);
    for (const entry of on) expect((entry as { line: Record<string, unknown> | null }).line?.engine).toBeUndefined();
  });

  it('assigned to the girls as well, the set still changes nothing (it holds no pull rule)', async () => {
    const today = new World(['a1', 'a2']);
    seed(today);
    const off = await day(today);
    const assigned = new World(['a1', 'a2']);
    seed(assigned);
    assigned.setEngine(defaultRules(), ['a1', 'a2'], true);
    expect(await day(assigned)).toEqual(off);
  });

  it('switched off, the set is not read at all: the same pull again', async () => {
    const today = new World(['a1', 'a2']);
    seed(today);
    const off = await day(today);
    const dormant = new World(['a1', 'a2']);
    seed(dormant);
    dormant.setEngine(defaultRules(), [], false);
    expect(await day(dormant)).toEqual(off);
  });
});
