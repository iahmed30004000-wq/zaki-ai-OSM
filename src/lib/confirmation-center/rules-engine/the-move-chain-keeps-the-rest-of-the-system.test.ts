import { World, at, minutesBefore, pullFrom, rule, stackOf, piece } from './pull-proof-world';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { findEngineConflicts, type EngineConflict } from './conflicts';
import { moveChains, openMoves } from './move-chains';
import { validateEngineDocument, type EngineDocument, type Rule } from './model';

/**
 * RE5b-3 — THE 14 COMPATIBILITY CASES OF MOVE CHAINS (the owner's order of 03:47). Each describe is one case, named by what it proves; the table «case · result · test name» is in the PR.
 * The pull is the REAL `POST /api/confirmation/pull` over the replay's strict database in memory, the clock injected; the checker is the engine's own `findEngineConflicts`.
 */
let route: () => Promise<Response>;
beforeAll(async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  route = (await import('@/app/api/confirmation/pull/route')).POST;
});
afterAll(() => vi.useRealTimers());

/** Attempt 1 is the pull's; the second is due 60 minutes after it, by anybody. */
const NO_ANSWER_PLAN_FIXTURE = { minGapMinutes: 0, attempts: [{ day: 1, when: { kind: 'AFTER' as const, minutes: 60 }, who: 'ANY' as const }] };
const NA_DEF = { action: 'MOVE', from: 'NO_ANSWER_DUE', to: 'DEFERRED_DUE' };
const DEF_NEW = { action: 'MOVE', from: 'DEFERRED_DUE', to: 'NEW' };
const NA_NEW = { action: 'MOVE', from: 'NO_ANSWER_DUE', to: 'NEW' };
const ALL3 = pullFrom(['NEW', 'DEFERRED_DUE', 'NO_ANSWER_DUE']);
const CHAIN = (extra: Partial<Parameters<typeof rule>[1]> = {}) => rule('chain', { then: [ALL3, NA_DEF, DEF_NEW], ...extra });
const noAnswer = (w: World, id: string, minutes: number, extra: { source?: string } = {}) => w.order({ id, createdAt: minutesBefore(w.now, minutes), confirmationStatus: 'NO_ANSWER', attempts: 1, ...extra });
const deferred = (w: World, id: string, minutes: number) => w.order({ id, createdAt: minutesBefore(w.now, minutes), confirmationStatus: 'POSTPONED', postponedUntil: minutesBefore(w.now, 5) });
const fresh = (w: World, id: string, minutes: number, extra: { source?: string } = {}) => w.order({ id, createdAt: minutesBefore(w.now, minutes), ...extra });
const drain = async (w: World, agent = 'a1', work = true): Promise<string[]> => {
  const out: string[] = [];
  for (let i = 0; i < 8; i++) {
    const { id } = await w.pull(route, agent, { work });
    if (!id) break;
    out.push(id);
  }
  return out;
};

// ───────── the checker, for the cases that live there ─────────
const AGENT = { id: 'a1', nameAr: 'موظفة X', workFrom: 540, workTo: 1020, restDays: [5], restToday: false, disabled: false, jobRoleIds: ['r1'], shiftsToday: [], attendance: { checkedIn: false, checkedOut: false, firstInAtMs: null, lastOutAtMs: null } };
const BASE = { buckets: ['NEW', 'DEFERRED_DUE', 'NO_ANSWER_DUE'] as never, filters: {}, caps: {}, stack: {}, pullsPerHour: 12 };
const doc = (rules: Rule[], users = ['a1']): EngineDocument => ({ version: 1, enabled: true, rules, plans: [], assignments: rules.map((r) => ({ id: `as-${r.id}`, ruleId: r.id, userIds: users, roleIds: [] })) });
const judge = (d: EngineDocument): EngineConflict[] => findEngineConflicts({ document: d }, { timezone: 'UTC', agents: [AGENT] }, BASE, undefined, new Date('2026-12-01T09:00:00Z'));

describe('case 1 · someone always stays on «الجديد»', () => {
  it('a rule that moves «الجديد» out is BLOCKED (MOVE_NEW_OUT) and the pull ignores it anyway: new orders are dealt in their own basket', async () => {
    const bad = rule('bad', { then: [pullFrom(['NEW', 'NO_ANSWER_DUE']), { action: 'MOVE', from: 'NEW', to: 'NO_ANSWER_DUE' }] });
    const found = judge(doc([bad]));
    expect(found.filter((c) => c.severity === 'ERROR').map((c) => c.code)).toContain('MOVE_NEW_OUT');
    expect(found.find((c) => c.code === 'MOVE_NEW_OUT')?.messageAr).toContain('الجديد');
    const w = new World(['a1']);
    noAnswer(w, 'na', 700);
    fresh(w, 'new-1', 100);
    w.setEngine([bad]);
    expect(await drain(w)).toEqual(['new-1', 'na']); // the new order first, from its own basket — as with no move at all
  });
  it('a chain that ENDS at «الجديد» leaves «الجديد» pulled: no coverage gap, no error', () => {
    expect(judge(doc([CHAIN()])).filter((c) => c.severity === 'ERROR')).toEqual([]);
  });
});

describe('case 2 · «new orders first»: a chain into «الجديد» is WARNED and the pull really puts it ahead', () => {
  it('the checker says «لا رد المستحق بيتقدّم على الجديد الطازج» (WARN, not a block)', () => {
    const found = judge(doc([rule('m', { then: [ALL3, NA_NEW] })]));
    const warn = found.find((c) => c.code === 'MOVE_AHEAD_OF_FRESH');
    expect(warn?.severity).toBe('WARN');
    expect(warn?.messageAr).toContain('لا رد المستحق بيتقدّم على الجديد الطازج');
    expect(found.filter((c) => c.severity === 'ERROR')).toEqual([]);
  });
  it('and a chain that does not end at «الجديد» says nothing', () => {
    expect(judge(doc([rule('m', { then: [ALL3, NA_DEF] })])).map((c) => c.code)).not.toContain('MOVE_AHEAD_OF_FRESH');
  });
  it('the pull: the older due no-answer is dealt before the fresh new order', async () => {
    const w = new World(['a1']);
    noAnswer(w, 'na', 700);
    fresh(w, 'new-fresh', 5);
    w.setEngine([rule('m', { then: [pullFrom(['NEW', 'NO_ANSWER_DUE']), NA_NEW] })]);
    expect(await drain(w)).toEqual(['na', 'new-fresh']);
  });
});

describe('case 3 · win-back and returns never enter a chain', () => {
  const door = (from: string, to: string) => validateEngineDocument({ version: 1, enabled: true, rules: [{ ...rule('x', { then: [ALL3] }), then: [{ action: 'MOVE', from, to }] }], plans: [], assignments: [] });
  it('the door refuses a hop that touches a win-back / returns / issues basket, on either side — so no final hop can reach them', () => {
    for (const b of ['WINBACK_NEW', 'WINBACK_OLD', 'RETURNS', 'ISSUES']) {
      expect((door(b, 'NEW') as { ok: boolean }).ok).toBe(false);
      expect((door('NO_ANSWER_DUE', b) as { ok: boolean }).ok).toBe(false);
    }
  });
  it('and the one chain function ignores such a hop if it ever arrived (a document saved elsewhere)', () => {
    expect(moveChains([{ from: 'NO_ANSWER_DUE', to: 'WINBACK_NEW' }, { from: 'WINBACK_OLD', to: 'NEW' }]).finalOf).toEqual({});
  });
  it('the pull: with a chain on, a win-back order is dealt only by the win-back path, after the chain and the new queue — never through the new slot', async () => {
    const w = new World(['a1']);
    noAnswer(w, 'na', 700);
    fresh(w, 'new-1', 300);
    w.winback({ id: 'w-1', lostDaysAgo: 10, createdAt: minutesBefore(w.now, 5000) });
    w.switchWinbackPull(true);
    w.setEngine([rule('m', { then: [pullFrom(['NEW', 'NO_ANSWER_DUE']), NA_NEW] })]);
    const got = await drain(w);
    expect(got.slice(0, 2)).toEqual(['na', 'new-1']);
    expect(got.indexOf('w-1')).not.toBe(0);
    expect(w.faults).toEqual([]);
  });
});

describe('case 4 · attempts, the minimum gap and the auto-close stay on the REAL basket', () => {
  it('a move writes no order field the plain pull does not write; the attempts are exactly what they were', async () => {
    const run = async (moved: boolean) => {
      const w = new World(['a1']);
      noAnswer(w, 'na', 700);
      const before = { ...w.mem.rows('order').find((o) => o.id === 'na') };
      w.setEngine([rule('m', { then: [pullFrom(['NEW', 'NO_ANSWER_DUE']), NA_NEW] })]);
      if (!moved) w.switchRule('m', false);
      expect((await w.pull(route, 'a1', { work: false })).id).toBe('na');
      const after = w.mem.rows('order').find((o) => o.id === 'na') ?? {};
      return { changed: Object.keys(before).filter((k) => JSON.stringify((after as Record<string, unknown>)[k]) !== JSON.stringify((before as Record<string, unknown>)[k])).sort(), attempts: w.mem.rows('orderContactAttempt').filter((r) => r.orderId === 'na').length };
    };
    const moved = await run(true);
    expect(moved).toEqual(await run(false));
    expect(moved.attempts).toBe(1);
  });
  it('the saved plan\'s minimum gap still holds on a moved no-answer order: one that is not due is never dealt', async () => {
    const w = new World(['a1']);
    w.setCenter({ noAnswerPlan: NO_ANSWER_PLAN_FIXTURE });
    w.order({ id: 'due', createdAt: minutesBefore(w.now, 700), confirmationStatus: 'NO_ANSWER', attempts: 1 });
    w.order({ id: 'not-due', createdAt: minutesBefore(w.now, 20), confirmationStatus: 'NO_ANSWER', attempts: 1 });
    w.setEngine([rule('m', { then: [pullFrom(['NEW', 'NO_ANSWER_DUE']), NA_NEW] })]);
    expect(await drain(w)).toEqual(['due']);
  });
  it('the move code touches no attempt, no status, no close: the move files hold no write', () => {
    for (const file of ['move-chains.ts', 'effects.ts']) expect(readFileSync(`src/lib/confirmation-center/rules-engine/${file}`, 'utf8').split('\n').filter((l) => !/^\s*(\/\*\*|\*|\/\/)/.test(l)).join('\n')).not.toMatch(/\.(update|updateMany|create|delete)\(\{[^}]*(attempt|confirmationStatus|postponedUntil)/);
  });
});

describe('case 5 · a postponed order keeps its date, and a move never postpones', () => {
  it('the chain deals the same postponed orders as today\'s pull (in the final basket\'s order) and writes no date on any of them', async () => {
    const run = async (chain: boolean) => {
      const w = new World(['a1']);
      deferred(w, 'def', 700);
      w.order({ id: 'def-later', createdAt: minutesBefore(w.now, 800), confirmationStatus: 'POSTPONED', postponedUntil: new Date(w.now.getTime() + 3 * 3_600_000) });
      const dates = { def: w.mem.row('order', 'def').postponedUntil, later: w.mem.row('order', 'def-later').postponedUntil };
      w.setEngine([CHAIN()]);
      if (!chain) w.switchRule('chain', false);
      const got = await drain(w);
      expect(w.mem.row('order', 'def').postponedUntil).toEqual(dates.def);
      expect(w.mem.row('order', 'def-later').postponedUntil).toEqual(dates.later);
      return got;
    };
    expect((await run(true)).sort()).toEqual((await run(false)).sort()); // the same orders; the ORDER is the final basket's (oldest first) — that is the move
  });
});

describe('case 6 · her forced hour still WINS over a chain in that hour', () => {
  // The replay world does not run forced hours (no seats / turn rotation), so the guarantee is proven where it is carried out: `openMoves`, the one filter the pull applies.
  it('a basket that is her forced hour is not moved (it is dealt first, on its own); the rest of the chain still moves', () => {
    const finalOf = moveChains([{ from: 'NO_ANSWER_DUE', to: 'DEFERRED_DUE' }, { from: 'DEFERRED_DUE', to: 'NEW' }]).finalOf;
    const state = { quotaLeft: {}, held: new Set<never>() };
    expect(openMoves(finalOf, { ...state, forced: new Set() })).toEqual({ NO_ANSWER_DUE: 'NEW', DEFERRED_DUE: 'NEW' });
    expect(openMoves(finalOf, { ...state, forced: new Set(['NO_ANSWER_DUE']) })).toEqual({ DEFERRED_DUE: 'NEW' });
  });
  it('and the pull reads exactly this filter, with the forced hours of `decidePull`', () => {
    const code = readFileSync('src/lib/confirmation-center/rules-engine/pull.ts', 'utf8');
    expect(code).toMatch(/openMoves\(movesOf\(resolved\.effects, resolved\.buckets\)\.finalOf, \{ forced: forcedHours/);
    expect(code).toMatch(/forcedHours = new Set\(decidePull\(/);
  });
});

describe('case 7 · per-girl quotas count by the REAL basket', () => {
  it('a daily quota of 1 on «لا رد» is spent by the first moved no-answer order; the second is not dealt through «الجديد»', async () => {
    const w = new World(['a1']);
    noAnswer(w, 'na-1', 800);
    noAnswer(w, 'na-2', 700);
    fresh(w, 'new-1', 300);
    w.setEngine([rule('m', { then: [pullFrom(['NEW', 'NO_ANSWER_DUE']), NA_NEW], limits: { perBucket: { NO_ANSWER_DUE: 1 } } })]);
    const got = await drain(w);
    expect(got).toEqual(['na-1', 'new-1']); // the counter of NO_ANSWER_DUE (the real basket) closed it after one; «new» was not charged for it
    expect(w.line('na-1')?.engine).toMatchObject({ bucket: 'NO_ANSWER_DUE' });
  });
});

describe('case 8 · source priority and oldest-first inside «الجديد» still apply to moved orders', () => {
  it('the new slot\'s source ranking decides among new and moved orders alike', async () => {
    const w = new World(['a1']);
    noAnswer(w, 'na-fb', 900, { source: 'Facebook' });
    noAnswer(w, 'na-tt', 800, { source: 'TikTok' });
    fresh(w, 'new-tt', 700, { source: 'TikTok' });
    w.setEngine([rule('m', { then: [pullFrom(['NEW', 'NO_ANSWER_DUE'], stackOf(piece('SOURCE_RANK', { ranking: ['TikTok', 'Facebook'] }))), NA_NEW] })]);
    expect(await drain(w)).toEqual(['na-tt', 'new-tt', 'na-fb']);
  });
});

describe('case 9 · the pulled card keeps the REAL type', () => {
  it('the history line and the order keep the real basket (no-answer), whatever slot dealt it', async () => {
    const w = new World(['a1']);
    noAnswer(w, 'na', 700);
    w.setEngine([rule('m', { then: [pullFrom(['NEW', 'NO_ANSWER_DUE']), NA_NEW] })]);
    expect((await w.pull(route, 'a1', { work: false })).id).toBe('na');
    expect(w.line('na')?.engine).toMatchObject({ bucket: 'NO_ANSWER_DUE' });
    expect(w.mem.rows('orderContactAttempt').filter((r) => r.orderId === 'na')).toHaveLength(1); // the card derives «لا رد» from its own attempts
  });
});

describe('case 10 · max-in-hand and the return send the order back to its REAL basket', () => {
  it('the hand limit binds a moved pull like any other; an order released goes back to «لا رد», still moved only while it is hers to be dealt', async () => {
    const w = new World(['a1']);
    w.setHand(1);
    noAnswer(w, 'na-1', 800);
    noAnswer(w, 'na-2', 700);
    w.setEngine([rule('m', { then: [pullFrom(['NEW', 'NO_ANSWER_DUE']), NA_NEW] })]);
    expect((await w.pull(route, 'a1', { work: false })).id).toBe('na-1');
    const second = await w.pull(route, 'a1', { work: false });
    expect(second.id).toBeNull();
    expect(second.status).toBe(409);
    // she hands it back: its own status is untouched by the move, so it is a no-answer order again for the next pull
    w.mem.row('order', 'na-1').claimedById = null;
    w.mem.row('order', 'na-1').currentOwnerId = null;
    w.mem.row('order', 'na-1').confirmationStatus = 'NO_ANSWER';
    expect((await w.pull(route, 'a1', { work: false })).id).toBe('na-1');
  });
});

describe('case 11 · a one-off that ends in the middle of a chain: the chain re-resolves without it', () => {
  it('while the one-off runs the chain moves; the day after its end the pull is today\'s again', async () => {
    const w = new World(['a1']);
    noAnswer(w, 'na', 700);
    fresh(w, 'new-1', 100);
    w.setEngine([rule('once', { oneOff: true, end: { at: '2026-12-01' }, then: [pullFrom(['NEW', 'NO_ANSWER_DUE']), NA_NEW] })]);
    expect(await drain(w)).toEqual(['na', 'new-1']);
    const next = new World(['a1'], at(10, 0, 3));
    noAnswer(next, 'na', 700);
    fresh(next, 'new-1', 100);
    next.setEngine([rule('once', { oneOff: true, end: { at: '2026-12-01' }, then: [pullFrom(['NEW', 'NO_ANSWER_DUE']), NA_NEW] })]);
    expect(await drain(next)).toEqual(['new-1', 'na']); // ended: new first, as the base deals
  });
});

describe('case 12 · a chain stays inside ONE store', () => {
  it('another store\'s orders are never dealt by this store\'s chain, and an assignee who is not on this store\'s desk is said (RULE_BINDS_NOBODY)', async () => {
    const w = new World(['a1']);
    noAnswer(w, 'na', 700);
    w.mem.insert('order', { id: 'other-na', companyId: w.ids.companyId, storeId: 'another-store', orderNumber: 'N-o', createdAt: minutesBefore(w.now, 900), confirmationStatus: 'NO_ANSWER', totalAmount: 10, currency: 'JOD', productId: 'p1', source: 'Manual' });
    w.setEngine([rule('m', { then: [pullFrom(['NEW', 'NO_ANSWER_DUE']), NA_NEW] })]);
    expect(await drain(w)).toEqual(['na']);
    const found = judge(doc([rule('m', { then: [pullFrom(['NEW', 'NO_ANSWER_DUE']), NA_NEW] })], ['someone-from-another-store']));
    expect(found.map((c) => c.code)).toContain('RULE_BINDS_NOBODY');
  });
});

describe('case 13 · chains act in RULES and AI mode, never MANUAL', () => {
  const run = async (mode: 'RULES' | 'AI' | 'MANUAL') => {
    const w = new World(['a1']);
    w.setCenter({ mode });
    noAnswer(w, 'na', 700);
    fresh(w, 'new-1', 100);
    w.setEngine([rule('m', { then: [pullFrom(['NEW', 'NO_ANSWER_DUE']), NA_NEW] })]);
    return drain(w);
  };
  it('RULES: the chain acts · AI: it acts too (the AI mode pulls by the same engine, the judge only proposes) · MANUAL: today\'s pull, no chain', async () => {
    expect(await run('RULES')).toEqual(['na', 'new-1']);
    expect(await run('AI')).toEqual(['na', 'new-1']);
    expect(await run('MANUAL')).toEqual(['new-1', 'na']);
  });
});

describe('case 14 · the emergency «return no-answer» button is untouched', () => {
  it('its door and its helper do not import the rules engine at all, so no chain can reach them', () => {
    const code = (f: string) => readFileSync(f, 'utf8').split('\n').filter((l) => /^\s*import /.test(l)).join('\n');
    for (const f of ['src/app/api/confirmation/desks/[agentId]/return-no-answer/route.ts', 'src/lib/return-no-answer-pile.ts', 'src/lib/no-answer-returns.ts']) expect(code(f)).not.toMatch(/rules-engine/);
  });
});
