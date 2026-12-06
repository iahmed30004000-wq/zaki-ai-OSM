import { World, at, minutesBefore, pullFrom, rule, where } from './pull-proof-world';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

/**
 * P2 PROOF — THE CYCLE AND THE TWINS RULE. The real `POST /api/confirmation/pull` over the replay's strict database in memory, the clock injected, the store's rules written in
 * the format the engine's door keeps them in. A rule of the owner names lanes (a name, a basket, how many orders in its turn, the condition that makes an order belong to it) and the
 * cycle deals them round and round; where she stands is replayed from her day's history lines. Two owners with two different ways of working are built from DATA ALONE — the code below
 * the rules is the same for both — and the way back is the rule switched off (or the engine), which is today's pull.
 */

let route: () => Promise<Response>;
beforeAll(async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  route = (await import('@/app/api/confirmation/pull/route')).POST;
});
afterAll(() => vi.useRealTimers());

const lane = (nameAr: string, bucket: string, take: number, filter?: unknown) => ({ nameAr, bucket, take, ...(filter ? { filter } : {}) });
const cycle = (...slots: ReturnType<typeof lane>[]) => ({ action: 'CYCLE', slots });

const ids = async (w: World, agent: string, n: number): Promise<(string | null)[]> => {
  const out: (string | null)[] = [];
  for (let i = 0; i < n; i++) out.push((await w.pull(route, agent)).id);
  return out;
};

/** `n` new orders `new-1`…, the first the oldest; and no-answer / due-postponed ones likewise. */
function stock(w: World, counts: { n?: number; na?: number; d?: number }): void {
  for (let i = 1; i <= (counts.n ?? 0); i++) w.order({ id: `new-${i}`, createdAt: minutesBefore(w.now, 900 - i) });
  for (let i = 1; i <= (counts.na ?? 0); i++) w.order({ id: `na-${i}`, createdAt: minutesBefore(w.now, 800 - i), confirmationStatus: 'NO_ANSWER', attempts: 1 });
  for (let i = 1; i <= (counts.d ?? 0); i++) w.order({ id: `d-${i}`, createdAt: minutesBefore(w.now, 700 - i), confirmationStatus: 'POSTPONED', postponedUntil: minutesBefore(w.now, 200 - i) });
}

describe('the cycle: the owner’s lanes, in turn, round and round', () => {
  it('«٢ من الجديد، ١ من لا رد، ١ من المؤجّل»: the girl is dealt in that rhythm, and her place is the day’s own history', async () => {
    const w = new World(['a1']);
    stock(w, { n: 5, na: 3, d: 3 });
    w.setEngine([rule('cycle', { then: [cycle(lane('الجديد', 'NEW', 2), lane('لا رد', 'NO_ANSWER_DUE', 1), lane('المؤجّل', 'DEFERRED_DUE', 1))] })]);
    expect(await ids(w, 'a1', 8)).toEqual(['new-1', 'new-2', 'na-1', 'd-1', 'new-3', 'new-4', 'na-2', 'd-2']);
    expect(w.line('na-1')).toMatchObject({ engine: { bucket: 'NO_ANSWER_DUE', rules: ['cycle'], cycle: { rule: 'cycle', slot: 1 } } });
    expect(w.faults).toEqual([]);
  });

  it('a lane with nothing to give is passed over — she is never left idle while any lane has an order — and the loop goes on from what she was dealt', async () => {
    const w = new World(['a1']);
    stock(w, { n: 6, na: 1 });
    w.setEngine([rule('cycle', { then: [cycle(lane('الجديد', 'NEW', 2), lane('لا رد', 'NO_ANSWER_DUE', 1), lane('المؤجّل', 'DEFERRED_DUE', 1))] })]);
    // the deferred lane is empty: after the no-answer one the loop comes straight back to «new»
    expect(await ids(w, 'a1', 6)).toEqual(['new-1', 'new-2', 'na-1', 'new-3', 'new-4', 'new-5']);
    // «no-answer» is empty too now, so the new ones go on until a lane fills again
    w.order({ id: 'd-late', createdAt: minutesBefore(w.now, 100), confirmationStatus: 'POSTPONED', postponedUntil: minutesBefore(w.now, 1) });
    expect((await w.pull(route, 'a1')).id).toBe('new-6');
    expect((await w.pull(route, 'a1')).id).toBe('d-late');
  });

  it('the next day starts at the first lane (nothing is stored: today’s lines are all the cycle reads)', async () => {
    const w = new World(['a1']);
    stock(w, { n: 6, na: 2 });
    w.setEngine([rule('cycle', { then: [cycle(lane('الجديد', 'NEW', 2), lane('لا رد', 'NO_ANSWER_DUE', 1))] })]);
    expect(await ids(w, 'a1', 2)).toEqual(['new-1', 'new-2']); // the day ends with the no-answer lane's turn next
    w.goto(at(10, 0, 2));
    stock(w, {});
    expect((await w.pull(route, 'a1')).id).toBe('new-3'); // tomorrow: «new» again, not «no-answer»
  });

  it('a lane is a basket narrowed by the lane’s own condition: «٢ من الفيس، ١ من الباقي»', async () => {
    const w = new World(['a1']);
    for (let i = 1; i <= 4; i++) w.order({ id: `fb-${i}`, createdAt: minutesBefore(w.now, 900 - i * 2), source: 'Facebook Ads' });
    for (let i = 1; i <= 2; i++) w.order({ id: `other-${i}`, createdAt: minutesBefore(w.now, 900 - i * 2 - 1), source: 'Manual' });
    w.setEngine([rule('cycle', { then: [cycle(lane('الفيس', 'NEW', 2, where('order.source', 'is', 'Facebook Ads')), lane('الباقي', 'NEW', 1, where('order.source', 'isNot', 'Facebook Ads')))] })]);
    expect(await ids(w, 'a1', 6)).toEqual(['fb-1', 'fb-2', 'other-1', 'fb-3', 'fb-4', 'other-2']);
    expect(w.line('other-1')).toMatchObject({ engine: { cycle: { slot: 1 } } });
  });

  it('the rule is for the girls it is assigned to; the others get today’s pull, and her way back is the rule or the engine switched off', async () => {
    const w = new World(['a1', 'a2']);
    stock(w, { n: 3, na: 2 });
    w.setEngine([rule('cycle', { then: [cycle(lane('لا رد', 'NO_ANSWER_DUE', 1), lane('الجديد', 'NEW', 1))] })], ['a1']);
    expect((await w.pull(route, 'a2')).id).toBe('new-1'); // not assigned: today's oldest new
    expect(w.line('new-1')?.engine).toBeUndefined();
    expect((await w.pull(route, 'a1')).id).toBe('na-1');
    w.switchRule('cycle', false);
    expect((await w.pull(route, 'a1')).id).toBe('new-2'); // off: today's again
    w.switchRule('cycle', true);
    expect((await w.pull(route, 'a1')).id).toBe('new-3'); // the history lines kept her place: the lane after «no-answer» is «new»
    w.switchEngine(false);
    expect((await w.pull(route, 'a1')).id).toBe('na-2'); // engine off, rule saved: today's pull
    expect(w.line('na-2')?.engine).toBeUndefined();
  });

  it('a stronger rule has the last word: a one-off cycle sits above the standing one, and when it ends the standing one is back', async () => {
    const w = new World(['a1']);
    stock(w, { n: 4, na: 4 });
    w.setEngine([
      rule('standing', { then: [cycle(lane('الجديد', 'NEW', 1))] }),
      rule('today-only', { oneOff: true, end: { at: '2026-12-01' }, then: [cycle(lane('لا رد', 'NO_ANSWER_DUE', 1))] }),
    ]);
    expect((await w.pull(route, 'a1')).id).toBe('na-1');
    w.switchRule('today-only', false);
    expect((await w.pull(route, 'a1')).id).toBe('new-1');
  });
});

describe('two different owners, the same code — only the rules differ', () => {
  it('owner A (rhythm by basket, by the clock) and owner B (rhythm by product and by value) are both served from the editor’s data alone', async () => {
    const a = new World(['x1']);
    stock(a, { n: 4, na: 2 });
    a.setEngine([rule('a-cycle', { then: [cycle(lane('جديد', 'NEW', 3), lane('لا رد', 'NO_ANSWER_DUE', 1))] })]);
    expect(await ids(a, 'x1', 5)).toEqual(['new-1', 'new-2', 'new-3', 'na-1', 'new-4']);

    const b = new World(['y1', 'y2']);
    for (let i = 1; i <= 3; i++) b.order({ id: `big-${i}`, createdAt: minutesBefore(b.now, 900 - i * 2), totalAmount: 500 });
    for (let i = 1; i <= 3; i++) b.order({ id: `small-${i}`, createdAt: minutesBefore(b.now, 900 - i * 2 - 1), totalAmount: 20 });
    b.setEngine([rule('b-cycle', { then: [cycle(lane('كبيرة', 'NEW', 1, where('order.value', 'gte', 100)), lane('صغيرة', 'NEW', 2, where('order.value', 'lt', 100)))] })], ['y1']);
    expect(await ids(b, 'y1', 6)).toEqual(['big-1', 'small-1', 'small-2', 'big-2', 'small-3', 'big-3']);
    expect(a.faults).toEqual([]);
    expect(b.faults).toEqual([]);
  });
});

describe('«توأم الطلب يلحق السحب» is a rule of the editor: on by default, switched off by the owner’s rule', () => {
  const twins = (w: World) => {
    w.order({ id: 'o1', createdAt: minutesBefore(w.now, 500), customerId: 'c1' });
    w.order({ id: 'o2', createdAt: minutesBefore(w.now, 400), customerId: 'c1' });
    w.order({ id: 'o3', createdAt: minutesBefore(w.now, 300), customerId: 'c2' });
  };
  const heldFor = (w: World, id: string): unknown => w.mem.rows('order').find((r) => r.id === id)?.assignedToId ?? null;

  it('with no rule that speaks of it the twin of what she pulled is held for her, as it has always been', async () => {
    const w = new World(['a1']);
    twins(w);
    w.setEngine([rule('r1', { then: [pullFrom(['NEW'])] })]);
    expect((await w.pull(route, 'a1')).id).toBe('o1');
    expect(heldFor(w, 'o2')).toBe('a1');
    expect(heldFor(w, 'o3')).toBeNull();
  });

  it('a rule that says «لا» leaves the twin in the shared queue', async () => {
    const w = new World(['a1']);
    twins(w);
    w.setEngine([rule('r1', { then: [pullFrom(['NEW'])] }), rule('no-twins', { then: [{ action: 'TWINS', on: false }] })]);
    expect((await w.pull(route, 'a1')).id).toBe('o1');
    expect(heldFor(w, 'o2')).toBeNull();
    expect(w.line('o1')).toMatchObject({ engine: { twins: false } });
  });

  it('switching that rule off brings the hold back at the next pull', async () => {
    const w = new World(['a1']);
    twins(w);
    w.setEngine([rule('r1', { then: [pullFrom(['NEW'])] }), rule('no-twins', { then: [{ action: 'TWINS', on: false }] })]);
    w.switchRule('no-twins', false);
    expect((await w.pull(route, 'a1')).id).toBe('o1');
    expect(heldFor(w, 'o2')).toBe('a1');
    expect(w.line('o1')?.engine).not.toHaveProperty('twins');
  });
});
