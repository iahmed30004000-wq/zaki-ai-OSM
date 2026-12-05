import { World, minutesBefore, piece, pullFrom, rule, stackOf, where } from './pull-proof-world';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { validateEngineDocument } from './model';
import { ACTIONS, BUCKETS, EVENTS, FIELDS, OPERATORS, SORT_PIECES, WIRED_PROOFS, wiredOnly } from './registry';
import { WIRED as SIMPLE_WIRED } from '@/components/confirmation/rules-editor/simple/model/stack';

/**
 * RE5b-2 PROOF — «نقل بين السلال». The real `POST /api/confirmation/pull` over the replay's strict database in memory, the clock injected. A rule that moves
 * `from` → `to` makes the orders of `from` dealt to HER in `to`'s slot (its filter, its ordering); `from` is not walked on its own. No order is written by the move; the
 * history line keeps the order's REAL bucket. With the rule off, or the engine off, the pull is today's.
 */

let route: () => Promise<Response>;
beforeAll(async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  route = (await import('@/app/api/confirmation/pull/route')).POST;
});
afterAll(() => vi.useRealTimers());

const MOVE = { action: 'MOVE', from: 'NO_ANSWER_DUE', to: 'NEW' };
const noAnswer = (w: World, id: string, minutes: number, extra: { source?: string } = {}) => w.order({ id, createdAt: minutesBefore(w.now, minutes), confirmationStatus: 'NO_ANSWER', attempts: 1, ...extra });
const drain = async (w: World, agent: string): Promise<string[]> => {
  const out: string[] = [];
  for (let i = 0; i < 6; i++) {
    const { id } = await w.pull(route, agent);
    if (!id) break;
    out.push(id);
  }
  return out;
};

describe('MOVE no-answer → new: the agent with the rule is dealt a no-answer order in «new»\'s slot, the other agent is unchanged', () => {
  const seed = (w: World) => {
    noAnswer(w, 'na-old', 700);
    w.order({ id: 'new-1', createdAt: minutesBefore(w.now, 600) });
    w.order({ id: 'new-2', createdAt: minutesBefore(w.now, 300) });
    noAnswer(w, 'na-new', 100);
  };

  it('a1 (rule) is dealt the oldest across new + moved no-answer; a2 (no rule) gets today\'s order', async () => {
    const w = new World(['a1', 'a2']);
    seed(w);
    w.setEngine([rule('mv', { then: [MOVE] })], ['a1']);
    expect((await w.pull(route, 'a1')).id).toBe('na-old'); // in «new»'s slot: the oldest of new + the moved ones
    expect((await w.pull(route, 'a2')).id).toBe('new-1'); // today's first: «new»
  });

  it('from is not walked on its own: a1 meets every order through the «new» slot, oldest first, then nothing', async () => {
    const w = new World(['a1']);
    seed(w);
    w.setEngine([rule('mv', { then: [MOVE] })]);
    expect(await drain(w, 'a1')).toEqual(['na-old', 'new-1', 'new-2', 'na-new']);
  });

  it('(iii) «new»\'s ordering decides: the newest first puts the newest no-answer ahead', async () => {
    const w = new World(['a1']);
    seed(w);
    w.setEngine([rule('mv', { then: [pullFrom(['NEW'], stackOf(piece('NEWEST'))), pullFrom(['NO_ANSWER_DUE']), MOVE] })]);
    expect(await drain(w, 'a1')).toEqual(['na-new', 'new-2', 'new-1', 'na-old']);
  });

  it('the history line says the order\'s real bucket, and the move writes nothing the plain pull does not write', async () => {
    const moved = new World(['a1']);
    noAnswer(moved, 'only', 300);
    const before = { ...moved.mem.rows('order').find((o) => o.id === 'only') };
    moved.setEngine([rule('mv', { then: [MOVE] })]);
    expect((await moved.pull(route, 'a1')).id).toBe('only');
    const today = new World(['a1']);
    noAnswer(today, 'only', 300);
    const todayBefore = { ...today.mem.rows('order').find((o) => o.id === 'only') };
    today.setEngine([rule('mv', { then: [MOVE] })]);
    today.switchEngine(false);
    expect((await today.pull(route, 'a1')).id).toBe('only');
    const changed = (w: World, was: Record<string, unknown>) => Object.keys(was).filter((k) => k !== 'companyId' && k !== 'storeId' && JSON.stringify(w.mem.rows('order').find((o) => o.id === 'only')?.[k]) !== JSON.stringify(was[k])).sort();
    expect(changed(moved, before)).toEqual(changed(today, todayBefore));
    expect(moved.line('only')?.why).toBe(today.line('only')?.why);
    expect(moved.line('only')?.why).not.toBe('NEW');
    expect(Object.keys(moved.line('only') ?? {}).sort()).toEqual(Object.keys(today.line('only') ?? {}).concat('engine').sort());
    expect(moved.faults).toEqual([]);
  });
});

describe('OFF is today\'s pull', () => {
  it('(ii) rule off · engine off · rule that does not fit: new first as always', async () => {
    const run = async (setup: (w: World) => void): Promise<string[]> => {
      const w = new World(['a1']);
      noAnswer(w, 'na-old', 700);
      w.order({ id: 'new-1', createdAt: minutesBefore(w.now, 600) });
      setup(w);
      return drain(w, 'a1');
    };
    const today = await run(() => {});
    expect(today).toEqual(['new-1', 'na-old']);
    expect(await run((w) => { w.setEngine([rule('mv', { then: [MOVE] })]); w.switchRule('mv', false); })).toEqual(today);
    expect(await run((w) => { w.setEngine([rule('mv', { then: [MOVE] })]); w.switchEngine(false); })).toEqual(today);
    expect(await run((w) => w.setEngine([rule('mv', { then: [MOVE] })]))).toEqual(['na-old', 'new-1']);
  });
});

describe('(iii) the filters differ: «to»\'s filter decides what is dealt', () => {
  it('«new» takes TikTok only, «no answer» takes Facebook only: the moved no-answer orders are dealt under TikTok', async () => {
    const run = async (moveOn: boolean): Promise<string[]> => {
      const w = new World(['a1']);
      w.order({ id: 'new-tt', createdAt: minutesBefore(w.now, 400), source: 'TikTok' });
      w.order({ id: 'new-fb', createdAt: minutesBefore(w.now, 450), source: 'Facebook' });
      noAnswer(w, 'na-fb', 500, { source: 'Facebook' });
      noAnswer(w, 'na-tt', 600, { source: 'TikTok' });
      w.setEngine([
        rule('z-new', { then: [pullFrom(['NEW'])], filters: where('order.source', 'is', 'TikTok') }),
        rule('m-late', { blend: 'ADD', then: [pullFrom(['NO_ANSWER_DUE'])], filters: where('order.source', 'is', 'Facebook') }),
        rule('a-move', { then: [MOVE] }),
      ]);
      if (!moveOn) w.switchRule('a-move', false);
      return drain(w, 'a1');
    };
    expect(await run(false)).toEqual(['new-tt', 'na-fb']);
    expect(await run(true)).toEqual(['na-tt', 'new-tt']); // Facebook is no longer asked for in the moved bucket; TikTok is
  });
});

const DEF = { action: 'MOVE', from: 'DEFERRED_DUE', to: 'NEW' };
const NA_DEF = { action: 'MOVE', from: 'NO_ANSWER_DUE', to: 'DEFERRED_DUE' };
const deferred = (w: World, id: string, minutes: number, extra: { source?: string } = {}) => w.order({ id, createdAt: minutesBefore(w.now, minutes), confirmationStatus: 'POSTPONED', postponedUntil: minutesBefore(w.now, 5), ...extra });

describe('RE5b-3 chains: «لا رد ← المؤجّل ← الجديد» is dealt in the FINAL basket\'s slot', () => {
  const chainRules = (order: 'ab' | 'ba') => {
    const rules = [rule('c1', { then: [NA_DEF] }), rule('c2', { then: [DEF] })];
    return order === 'ab' ? rules : rules.reverse();
  };

  it('2 hops through the real pull: all three baskets are dealt through «new» slot, oldest first, and the array order is irrelevant', async () => {
    const run = async (order: 'ab' | 'ba'): Promise<string[]> => {
      const w = new World(['a1']);
      noAnswer(w, 'na', 800);
      deferred(w, 'def', 700);
      w.order({ id: 'new-1', createdAt: minutesBefore(w.now, 600) });
      w.setEngine(chainRules(order));
      return drain(w, 'a1');
    };
    expect(await run('ab')).toEqual(['na', 'def', 'new-1']);
    expect(await run('ba')).toEqual(['na', 'def', 'new-1']);
  });

  it('the FINAL basket decides filter and order: «new» takes TikTok only, newest first', async () => {
    const w = new World(['a1']);
    noAnswer(w, 'na-tt', 800, { source: 'TikTok' });
    noAnswer(w, 'na-fb', 790, { source: 'Facebook' });
    deferred(w, 'def-tt', 700, { source: 'TikTok' });
    w.order({ id: 'new-tt', createdAt: minutesBefore(w.now, 100), source: 'TikTok' });
    w.setEngine([
      rule('z-new', { then: [pullFrom(['NEW', 'DEFERRED_DUE', 'NO_ANSWER_DUE'], stackOf(piece('NEWEST')))], filters: where('order.source', 'is', 'TikTok') }),
      ...chainRules('ab'),
    ]);
    expect(await drain(w, 'a1')).toEqual(['new-tt', 'def-tt', 'na-tt']);
  });

  it('the move writes no order: the history lines keep the real basket', async () => {
    const w = new World(['a1']);
    noAnswer(w, 'na', 800);
    w.setEngine(chainRules('ab'));
    expect((await w.pull(route, 'a1')).id).toBe('na');
    expect(w.line('na')?.why).not.toBe('NEW');
    expect(w.faults).toEqual([]);
  });

  it('a chain with a basket outside HER baskets breaks there: the part before it still moves, nothing is opened', async () => {
    // «deferred» is not hers: no-answer → deferred is cut, so no-answer walks on its own (after «new»); the deferred order is never dealt.
    const cut = new World(['a1']);
    noAnswer(cut, 'na', 800);
    deferred(cut, 'def', 700);
    cut.order({ id: 'new-1', createdAt: minutesBefore(cut.now, 600) });
    cut.setEngine([rule('x', { then: [pullFrom(['NEW']), pullFrom(['NO_ANSWER_DUE']), NA_DEF, DEF] })]);
    expect(await drain(cut, 'a1')).toEqual(['new-1', 'na']);
    // «new» is not hers: no-answer → deferred is the whole chain; deferred is the final basket.
    const part = new World(['a1']);
    noAnswer(part, 'na', 800);
    deferred(part, 'def', 700);
    part.order({ id: 'new-1', createdAt: minutesBefore(part.now, 600) });
    part.setEngine([rule('x', { then: [pullFrom(['DEFERRED_DUE']), pullFrom(['NO_ANSWER_DUE']), NA_DEF, DEF] })]);
    expect(await drain(part, 'a1')).toEqual(['na', 'def']);
  });

  it('OFF: a chain rule off, or the engine off, is today\'s pull', async () => {
    const run = async (setup: (w: World) => void): Promise<string[]> => {
      const w = new World(['a1']);
      noAnswer(w, 'na', 800);
      deferred(w, 'def', 700);
      w.order({ id: 'new-1', createdAt: minutesBefore(w.now, 600) });
      setup(w);
      return drain(w, 'a1');
    };
    const today = await run(() => {});
    expect(await run((w) => { w.setEngine(chainRules('ab')); w.switchRule('c1', false); w.switchRule('c2', false); })).toEqual(today);
    expect(await run((w) => { w.setEngine(chainRules('ab')); w.switchEngine(false); })).toEqual(today);
  });
});

describe('a move opens nothing her layers did not give her', () => {
  it('«no answer» is not among her buckets: the move is no move', async () => {
    const w = new World(['a1']);
    noAnswer(w, 'na-old', 700);
    w.order({ id: 'new-1', createdAt: minutesBefore(w.now, 600) });
    w.setEngine([rule('mv', { then: [pullFrom(['NEW']), MOVE] })]);
    expect(await drain(w, 'a1')).toEqual(['new-1']);
  });

  it('per `from` the strongest layer has the last word, and the order of the rule arrays changes nothing', async () => {
    const run = async (flip: boolean): Promise<string[]> => {
      const w = new World(['a1']);
      noAnswer(w, 'na-old', 700);
      w.order({ id: 'new-1', createdAt: minutesBefore(w.now, 600) });
      w.order({ id: 'def-1', createdAt: minutesBefore(w.now, 650), confirmationStatus: 'POSTPONED', postponedUntil: minutesBefore(w.now, 5) });
      const rules = [rule('b-weak', { then: [MOVE] }), rule('a-strong', { filters: where('order.value', 'gte', 0), then: [{ action: 'MOVE', from: 'DEFERRED_DUE', to: 'NEW' }] })];
      w.setEngine(flip ? rules.reverse() : rules);
      return drain(w, 'a1');
    };
    const got = await run(false);
    expect(got).toEqual(['na-old', 'def-1', 'new-1']); // both froms are dealt in «new»'s slot, oldest first
    expect(await run(true)).toEqual(got);
  });
});

describe('(v) refusals: one Arabic sentence', () => {
  const doc = (...rules: ReturnType<typeof rule>[]) => validateEngineDocument({ version: 1, enabled: true, rules, plans: [], assignments: [] });
  const refusal = (r: unknown): string => (typeof r === 'object' && r !== null && 'errorAr' in r ? String((r as { errorAr: string }).errorAr) : '');

  it('from == to', () => {
    expect(() => rule('x', { then: [{ action: 'MOVE', from: 'NEW', to: 'NEW' }] })).toThrow('النقل: السلتين لازم يختلفوا');
  });

  it('a bucket that is not shared (win-back, returns, issues)', () => {
    for (const bucket of ['WINBACK_NEW', 'WINBACK_OLD', 'RETURNS', 'ISSUES']) {
      expect(() => rule('x', { then: [{ action: 'MOVE', from: bucket, to: 'NEW' }] })).toThrow('النقل بين السلال المشتركة بس');
      expect(() => rule('x', { then: [{ action: 'MOVE', from: 'NEW', to: bucket }] })).toThrow('النقل بين السلال المشتركة بس');
    }
  });

  it('a real loop is refused with its path in Arabic: 2-cycle and 3-cycle, in one rule or several', () => {
    const mv = (from: string, to: string) => ({ action: 'MOVE', from, to });
    expect(refusal(doc(rule('a', { then: [mv('NO_ANSWER_DUE', 'NEW')] }), rule('b', { then: [mv('NEW', 'NO_ANSWER_DUE')] })))).toContain('النقل بيلف: لا رد ← الجديد ← لا رد');
    expect(refusal(doc(rule('a', { then: [mv('NO_ANSWER_DUE', 'NEW'), mv('NEW', 'NO_ANSWER_DUE')] })))).toContain('النقل بيلف');
    expect(refusal(doc(rule('a', { then: [mv('NO_ANSWER_DUE', 'DEFERRED_DUE')] }), rule('b', { then: [mv('DEFERRED_DUE', 'NEW')] }), rule('c', { then: [mv('NEW', 'NO_ANSWER_DUE')] })))).toContain('النقل بيلف: لا رد ← المؤجّل ← الجديد ← لا رد');
  });

  it('a chain (the old «chain refused» test): A→B + B→C is accepted, in one rule or two, in any order', () => {
    const ab = { action: 'MOVE', from: 'NO_ANSWER_DUE', to: 'DEFERRED_DUE' };
    const bc = { action: 'MOVE', from: 'DEFERRED_DUE', to: 'NEW' };
    expect(doc(rule('a', { then: [ab] }), rule('b', { then: [bc] })).ok).toBe(true);
    expect(doc(rule('b', { then: [bc] }), rule('a', { then: [ab] })).ok).toBe(true);
    expect(doc(rule('a', { then: [ab, bc] })).ok).toBe(true);
  });
});

describe('(vi) no customer; (vii) the editor offers MOVE', () => {
  it('the move reads no name, phone or address: the line, the effect reader and the window select hold none', async () => {
    const w = new World(['a1']);
    noAnswer(w, 'na', 300);
    w.setEngine([rule('mv', { then: [MOVE] })]);
    await w.pull(route, 'a1');
    expect(JSON.stringify(w.line('na'))).not.toMatch(/name|phone|address|customer/i);
    const code = (file: string) => readFileSync(`src/lib/confirmation-center/rules-engine/${file}`, 'utf8').split('\n').filter((l) => !/^\s*(\/\*\*|\*|\/\/)/.test(l)).join('\n');
    expect(code('effects.ts').match(/\b(phone|address|customerName)\b/i)).toBeNull();
  });

  it('MOVE is WIRED with this proof, and every editor list that reads `wiredOnly` offers it', () => {
    expect(WIRED_PROOFS['action:MOVE']).toContain('the-pull-moves-orders-between-the-shared-buckets.proof.test.ts');
    const all = { fields: FIELDS, buckets: BUCKETS, operators: OPERATORS, sortPieces: SORT_PIECES, actions: ACTIONS, events: EVENTS };
    expect(wiredOnly(all).actions.map((a) => a.key)).toContain('MOVE');
    expect(SIMPLE_WIRED.actions.map((a) => a.key)).toContain('MOVE');
  });
});
