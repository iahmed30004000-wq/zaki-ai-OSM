import { World, minutesBefore, pullFrom, rule } from './pull-proof-world';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { whyOf } from '@/app/api/confirmation/distribution/journey/read';

/**
 * «لما يخلص الجاهز» PROOF — the real `POST /api/confirmation/pull` over the replay's strict database, the clock injected.
 *
 * DEFINITION OF DONE: when nothing is ready for her, the pull walks THE OWNER'S LIST — his items in his order, each with its own inner order — and nothing else: two different lists give two
 * different pulls, and no list (absent, stopped, engine off) gives today's pull. It never takes an order past the attempts cap, a date that has not arrived, or one the routing filter keeps for
 * someone else, nor a basket that is filtered or whose quota is spent; the history line says it came by the rule (and `engine.rules` is what «اشتغلت كم مرة» counts).
 */

let route: () => Promise<Response>;
beforeAll(async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  route = (await import('@/app/api/confirmation/pull/route')).POST;
});
afterAll(() => vi.useRealTimers());

const ANY = [{ source: 'NO_ANSWER_ANY', order: 'NEAREST_DUE' }];
const fallback = (min: number, extra: Record<string, unknown> = {}) => rule('fb', { blend: 'ADD', then: [{ action: 'FALLBACK_LIST', list: ANY, minMinutes: min, ...extra }] });
const listed = (list: { source: string; order: string }[], extra: Record<string, unknown> = {}) => rule('fb', { blend: 'ADD', then: [{ action: 'FALLBACK_LIST', list, minMinutes: 30, ...extra }] });

/**
 * A «لا رد» order in the cadence mode: its last press was `agoMinutes` back and the plan wrote a due 80 minutes AHEAD of it — so it is not ready. `attempts` presses in all.
 * (`due` overrides the minutes ahead, to rank two orders by their due.)
 */
function waiting(w: World, id: string, agoMinutes: number, opts: { attempts?: number; due?: number; extra?: Record<string, unknown> } = {}): void {
  w.order({ id, createdAt: minutesBefore(w.now, 900), confirmationStatus: 'NO_ANSWER', ...opts.extra });
  const n = opts.attempts ?? 1;
  for (let i = 0; i < n; i++) {
    const last = i === n - 1;
    const when = minutesBefore(w.now, agoMinutes + (n - 1 - i) * 50);
    w.mem.insert('orderContactAttempt', {
      companyId: w.ids.companyId, orderId: id, employeeId: 'someone', employeeRole: 'CONFIRMATION_AGENT', attemptNumber: i + 1, contactMethod: 'PHONE', result: 'NO_ANSWER', createdAt: when,
      nextFollowUpAt: last ? new Date(w.now.getTime() + (opts.due ?? 80) * 60_000) : when,
    });
  }
}

function world(): World {
  const w = new World(['a1']);
  w.setHand(500); // «نظام الجولات» on: the mode in which an order waits for its due
  return w;
}

describe('the fallback: nothing ready → the nearest «لا رد»', () => {
  it('40 minutes since the last «لا رد»: minimum 30 → pulled; minimum 60 → QUEUE_EMPTY; no rule → QUEUE_EMPTY (today)', async () => {
    const pulled = async (setup: (w: World) => void): Promise<{ id: string | null; code: unknown }> => {
      const w = world();
      waiting(w, 'na-40', 40);
      setup(w);
      const r = await w.pull(route, 'a1', { work: false });
      return { id: r.id, code: (r.body as { refusal?: { code?: string } }).refusal?.code ?? (r.body as { code?: string }).code ?? null };
    };
    expect((await pulled((w) => w.setEngine([fallback(30)]))).id).toBe('na-40');
    const sixty = await pulled((w) => w.setEngine([fallback(60)]));
    expect(sixty.id).toBeNull();
    expect(JSON.stringify(sixty.code)).toContain('QUEUE_EMPTY');
    expect((await pulled(() => undefined)).id).toBeNull(); // no rule at all: today's pull refuses
  });

  it('the history line says it came by the rule, with the minutes since the last «لا رد», and `engine.rules` carries the rule (what «اشتغلت كم مرة» counts)', async () => {
    const w = world();
    waiting(w, 'na-40', 40);
    w.setEngine([fallback(30)]);
    expect((await w.pull(route, 'a1', { work: false })).id).toBe('na-40');
    const line = w.line('na-40') as { why: string; engine: { bucket: string; rules: string[]; fallback: { source: string; sinceMinutes: number } } };
    expect(line.engine.rules).toEqual(['fb']);
    expect(line.engine.fallback.sinceMinutes).toBe(40);
    expect(line.engine.fallback.source).toBe('NO_ANSWER_ANY');
    expect(line.engine.bucket).toBe('NO_ANSWER_DUE');
    expect(line.why).toBe('OLDEST');
    const history = w.mem.rows('orderClaimHistory').filter((r) => r.orderId === 'na-40' && r.action === 'CLAIMED');
    const journey = whyOf({ claimedById: 'a1', confirmationStatus: 'IN_PROGRESS' }, history.map((r) => ({ action: r.action as string, reason: r.reason as string, metadata: r.metadata as string, createdAt: new Date(r.createdAt as Date), userId: r.userId as string })), new Map());
    expect(journey.words).toContain('لما يخلص الجاهز');
    expect(journey.words).toContain('40 دقيقة');
    expect(journey.words).toContain('لا رد (أي عدد محاولات)');
    expect(JSON.stringify(line)).not.toMatch(/N-na-40|phone|name|address/i);
  });

  it('of two waiting orders, the one whose due is NEAREST is offered', async () => {
    const w = world();
    waiting(w, 'far', 100, { due: 120 });
    waiting(w, 'near', 100, { due: 20 });
    w.setEngine([fallback(30)]);
    expect((await w.pull(route, 'a1', { work: false })).id).toBe('near');
  });

  it('it never overrides a ready order: with one ready, the pull deals the ready one as always', async () => {
    const w = world();
    waiting(w, 'na-40', 40);
    w.order({ id: 'new-1', createdAt: minutesBefore(w.now, 30) });
    w.setEngine([fallback(30)]);
    expect((await w.pull(route, 'a1', { work: false })).id).toBe('new-1');
  });

  it('the attempts cap: an order at the owner\'s maximum is never offered, one below it is', async () => {
    const at = async (max: number): Promise<string | null> => {
      const w = world();
      waiting(w, 'na-3', 90, { attempts: 3 });
      w.setEngine([fallback(30, { maxAttempts: max })]);
      return (await w.pull(route, 'a1', { work: false })).id;
    };
    expect(await at(3)).toBeNull();
    expect(await at(2)).toBeNull();
    expect(await at(4)).toBe('na-3');
  });

  it('the saved plan\'s own count is a cap too: an order with every attempt of the plan made is never offered', async () => {
    const w = world();
    w.setCenter({ noAnswerPlan: { minGapMinutes: 0, attempts: [{ day: 1, when: { kind: 'AFTER', minutes: 60 }, who: { kind: 'SAME' } }] } as never });
    waiting(w, 'na-2', 90, { attempts: 2 }); // the plan allows 1 + 1 = 2 attempts: this one has made them
    w.setEngine([fallback(30)]);
    expect((await w.pull(route, 'a1', { work: false })).id).toBeNull();
  });

  it('a customer promise or a postponed date that has not arrived is never overridden', async () => {
    const w = world();
    waiting(w, 'promise', 90);
    w.mem.row('order', 'promise').nextFollowUpAt = new Date(w.now.getTime() + 3 * 3_600_000); // the date the customer asked to be called on
    waiting(w, 'later', 90, { extra: { postponedUntil: new Date(w.now.getTime() + 5 * 3_600_000) } });
    w.setEngine([fallback(30)]);
    expect((await w.pull(route, 'a1', { work: false })).id).toBeNull();
  });

  it('the hand limit and the pace stay the authority: refused with the fallback on, though a waiting order qualifies', async () => {
    const w = new World(['a1']);
    w.setHand(1);
    w.order({ id: 'new-1', createdAt: minutesBefore(w.now, 500) });
    waiting(w, 'na-40', 40);
    w.setEngine([fallback(30)]);
    expect((await w.pull(route, 'a1')).id).toBe('new-1'); // the hand is full now (1)
    const second = await w.pull(route, 'a1');
    expect(second.id).toBeNull();
    expect(second.status).toBe(409);
    expect(w.mem.rows('order').find((o) => o.id === 'na-40')?.claimedById ?? null).toBeNull();
  });

  it('the pace: past her hourly number the pull refuses, fallback or not', async () => {
    const w = world();
    waiting(w, 'na-40', 40);
    w.setEngine([fallback(30)]);
    for (let i = 0; i < 40; i++) {
      w.mem.insert('orderClaimHistory', { companyId: w.ids.companyId, orderId: `gone-${i}`, userId: 'a1', action: 'CLAIMED', reason: 'PULL_NEXT', metadata: '{}', createdAt: minutesBefore(w.now, 5) });
    }
    const refused = await w.pull(route, 'a1');
    expect(refused.id).toBeNull();
    expect(refused.status).toBe(409);
  });
});

describe('the list is the owner\'s: his order and his inner orders decide, nothing in the code does', () => {
  /** Two waiting «لا رد» orders: one with a single attempt, one with two — both far from ready. */
  const two = (): World => {
    const w = world();
    waiting(w, 'one-try', 100, { attempts: 1, due: 30 });
    waiting(w, 'two-tries', 100, { attempts: 2, due: 30 });
    return w;
  };
  const pulled = async (list: { source: string; order: string }[]): Promise<string | null> => {
    const w = two();
    w.setEngine([listed(list)]);
    return (await w.pull(route, 'a1', { work: false })).id;
  };

  it('two different lists give two different pulls (the same orders, the same clock)', async () => {
    expect(await pulled([{ source: 'NO_ANSWER_2', order: 'NEAREST_DUE' }, { source: 'NO_ANSWER_1', order: 'NEAREST_DUE' }])).toBe('two-tries');
    expect(await pulled([{ source: 'NO_ANSWER_1', order: 'NEAREST_DUE' }, { source: 'NO_ANSWER_2', order: 'NEAREST_DUE' }])).toBe('one-try');
  });

  it('an item with nothing to give passes to the next; a list that names only what is not there deals nothing', async () => {
    expect(await pulled([{ source: 'NO_ANSWER_3', order: 'OLDEST' }, { source: 'NO_ANSWER_2', order: 'OLDEST' }])).toBe('two-tries');
    expect(await pulled([{ source: 'NO_ANSWER_3', order: 'OLDEST' }, { source: 'NO_ANSWER_4', order: 'OLDEST' }])).toBeNull();
  });

  it('each item has its own inner order: the oldest, the newest, or the nearest due', async () => {
    const run = async (order: string): Promise<string | null> => {
      const w = world();
      waiting(w, 'old', 100, { due: 90, extra: { } });
      w.mem.row('order', 'old').createdAt = minutesBefore(w.now, 2000);
      waiting(w, 'new', 100, { due: 20 });
      w.mem.row('order', 'new').createdAt = minutesBefore(w.now, 500);
      w.setEngine([listed([{ source: 'NO_ANSWER_ANY', order }])]);
      return (await w.pull(route, 'a1', { work: false })).id;
    };
    expect(await run('OLDEST')).toBe('old');
    expect(await run('NEWEST')).toBe('new');
    expect(await run('NEAREST_DUE')).toBe('new');
  });

  it('a status item brings the open follow-up orders that are not ready', async () => {
    const w = world();
    waiting(w, 'follow', 100, { extra: { confirmationStatus: 'FOLLOW_UP_REQUIRED' } });
    w.mem.row('order', 'follow').confirmationStatus = 'FOLLOW_UP_REQUIRED';
    w.setEngine([listed([{ source: 'NO_ANSWER_ANY', order: 'OLDEST' }])]);
    expect((await w.pull(route, 'a1', { work: false })).id).toBeNull(); // not on the list
    const w2 = world();
    waiting(w2, 'follow', 100);
    w2.mem.row('order', 'follow').confirmationStatus = 'FOLLOW_UP_REQUIRED';
    w2.setEngine([listed([{ source: 'STATUS_FOLLOW_UP_REQUIRED', order: 'OLDEST' }])]);
    expect((await w2.pull(route, 'a1', { work: false })).id).toBe('follow');
  });

  it('a pool item (the win-back) is dealt through the same list, only with the win-back pull on; a basket the rules filter is skipped', async () => {
    const run = async (setup: (w: World) => void): Promise<string | null> => {
      const w = world();
      w.winback({ id: 'w-1', lostDaysAgo: 30 });
      w.setEngine([listed([{ source: 'WINBACK_OLD', order: 'OLDEST' }])]);
      setup(w);
      return (await w.pull(route, 'a1', { work: false })).id;
    };
    expect(await run(() => undefined)).toBeNull(); // the win-back pull is off: nothing to deal
    expect(await run((w) => w.switchWinbackPull(true))).toBe('w-1');
  });

  it('a basket the rules filter, or whose quota is spent, is never reached through the list', async () => {
    const w = world();
    waiting(w, 'na-40', 40);
    w.setEngine([
      listed(ANY),
      rule('narrow', { then: [pullFrom(['NEW', 'NO_ANSWER_DUE'])], filters: { op: 'AND', items: [{ field: 'order.source', operator: 'is', value: 'TikTok' }] } }),
    ]);
    expect((await w.pull(route, 'a1', { work: false })).id).toBeNull();
    const q = world();
    waiting(q, 'na-40', 40);
    q.setEngine([listed(ANY), rule('quota', { blend: 'RESTRICT', then: [{ action: 'QUOTA', bucket: 'NO_ANSWER_DUE', per: 'DAY', limit: 0 }] })]);
    expect((await q.pull(route, 'a1', { work: false })).id).toBeNull();
  });

  it('an empty list does not even save, and an item twice is refused', () => {
    const base = { id: 'fb', nameAr: 'ق', enabled: true, locked: false, blend: 'ADD', when: { kind: 'SCHEDULE', schedule: { kind: 'RECURRING', weekdays: [] } }, filters: null, limits: {}, end: null, oneOff: false };
    expect(validateRule({ ...base, then: [{ action: 'FALLBACK_LIST', list: [], minMinutes: 30 }] }).ok).toBe(false);
    expect(validateRule({ ...base, then: [{ action: 'FALLBACK_LIST', minMinutes: 30 }] }).ok).toBe(false);
    expect(validateRule({ ...base, then: [{ action: 'FALLBACK_LIST', list: [...ANY, ...ANY], minMinutes: 30 }] }).ok).toBe(false);
    expect(validateRule({ ...base, then: [{ action: 'FALLBACK_LIST', list: [{ source: 'NOPE', order: 'OLDEST' }], minMinutes: 30 }] }).ok).toBe(false);
  });
});

describe('the rule STOPPED, or the engine off, is today\'s pull', () => {
  it('a stopped rule and the engine off both answer exactly as no rule at all, pull for pull', async () => {
    const run = async (setup: (w: World) => void): Promise<(string | null)[]> => {
      const w = world();
      w.order({ id: 'new-1', createdAt: minutesBefore(w.now, 700) });
      waiting(w, 'na-1', 70);
      waiting(w, 'na-2', 45);
      setup(w);
      const out: (string | null)[] = [];
      for (let i = 0; i < 3; i++) out.push((await w.pull(route, 'a1')).id);
      return out;
    };
    const none = await run(() => undefined);
    expect(none).toEqual(['new-1', null, null]);
    expect(await run((w) => { w.setEngine([fallback(30)]); w.switchRule('fb', false); })).toEqual(none);
    expect(await run((w) => { w.setEngine([fallback(30)]); w.switchEngine(false); })).toEqual(none);
    // …and ON it brings the two waiting orders forward, the nearest first, after the ready one.
    expect(await run((w) => w.setEngine([fallback(30)]))).toEqual(['new-1', 'na-1', 'na-2']);
  });
});

describe('the fallback keeps the routing filter', () => {
  it('an order the routing filter keeps for someone else is never offered (unit over the same strict database)', async () => {
    const { pickFallback } = await import('./fallback');
    const w = world();
    waiting(w, 'mine', 90, { due: 60, extra: { source: 'Facebook' } });
    waiting(w, 'theirs', 200, { due: 10, extra: { source: 'TikTok' } });
    const returns = { now: w.now, readyCut: new Date(0), idleCut: new Date(0), cadence: { since: new Date('2026-11-17T10:12:10.952Z') } };
    const pick = { scope: { companyId: w.ids.companyId, storeId: w.ids.storeId }, now: w.now, forUserId: 'a1', returns };
    const tx = w.mem.client as unknown as Parameters<typeof pickFallback>[0];
    // Without a routing filter the nearest due is nearest…
    expect((await pickFallback(tx, pick as never, { ruleId: 'fb', list: ANY as never, minMinutes: 30 }, ANY[0] as never))?.id).toBe('theirs');
    // …with the filter that keeps TikTok for a colleague, only hers is offered.
    expect((await pickFallback(tx, { ...pick, only: { source: 'Facebook' } } as never, { ruleId: 'fb', list: ANY as never, minMinutes: 30 }, ANY[0] as never))?.id).toBe('mine');
  });
});

// ───────── the checker, the model and the sentence ─────────
import { findEngineConflicts } from './conflicts';
import { validateRule, type EngineDocument } from './model';
import { describeRule } from '@/components/confirmation/rules-editor/simple/model/describe';

const AGENT = { id: 'a1', nameAr: 'موظفة X', workFrom: 540, workTo: 1020, restDays: [5], restToday: false, disabled: false, jobRoleIds: [], shiftsToday: [], attendance: { checkedIn: false, checkedOut: false, firstInAtMs: null, lastOutAtMs: null } };
const BASE = { buckets: ['NEW', 'DEFERRED_DUE', 'NO_ANSWER_DUE'] as never, filters: {}, caps: {}, stack: {} };
const judge = (min: number, planMinGapMinutes?: number) => {
  const r = fallback(min);
  const document: EngineDocument = { version: 1, enabled: true, rules: [r], plans: [], assignments: [{ id: 'as', ruleId: 'fb', userIds: ['a1'], roleIds: [] }] };
  return findEngineConflicts({ document }, { timezone: 'UTC', agents: [AGENT] }, { ...BASE, ...(planMinGapMinutes === undefined ? {} : { planMinGapMinutes }) }, undefined, new Date('2026-12-01T09:00:00Z'));
};

describe('the checker and the model', () => {
  it('a minimum shorter than the plan\'s least gap is a WARNING, never a block; equal or longer says nothing; no plan says nothing', () => {
    const short = judge(20, 45).find((c) => c.code === 'FALLBACK_BELOW_PLAN_GAP');
    expect(short?.severity).toBe('WARN');
    expect(short?.messageAr).toContain('20');
    expect(short?.messageAr).toContain('45');
    expect(judge(20, 45).filter((c) => c.severity === 'ERROR')).toEqual([]);
    expect(judge(45, 45).map((c) => c.code)).not.toContain('FALLBACK_BELOW_PLAN_GAP');
    expect(judge(20).map((c) => c.code)).not.toContain('FALLBACK_BELOW_PLAN_GAP');
  });

  it('the owner\'s minimum is required and bounded 10–180: no default is chosen for him', () => {
    const base = { id: 'fb', nameAr: 'ق', enabled: true, locked: false, blend: 'ADD', when: { kind: 'SCHEDULE', schedule: { kind: 'RECURRING', weekdays: [] } }, filters: null, limits: {}, end: null, oneOff: false };
    expect(validateRule({ ...base, then: [{ action: 'FALLBACK_LIST', list: ANY }] }).ok).toBe(false); // a «لا رد» item with no minutes
    for (const bad of [9, 181, 30.5, '30']) expect(validateRule({ ...base, then: [{ action: 'FALLBACK_LIST', list: ANY, minMinutes: bad }] }).ok).toBe(false);
    for (const good of [10, 30, 180]) expect(validateRule({ ...base, then: [{ action: 'FALLBACK_LIST', list: ANY, minMinutes: good }] }).ok).toBe(true);
    expect(validateRule({ ...base, then: [{ action: 'FALLBACK_LIST', list: ANY, minMinutes: 30, maxAttempts: 0 }] }).ok).toBe(false);
    expect(validateRule({ ...base, then: [{ action: 'FALLBACK_LIST', list: ANY, minMinutes: 30, maxAttempts: 4 }] }).ok).toBe(true);
    // A list of pool items alone needs no minutes.
    expect(validateRule({ ...base, then: [{ action: 'FALLBACK_LIST', list: [{ source: 'WINBACK_NEW', order: 'OLDEST' }] }] }).ok).toBe(true);
  });

  it('«اشرح لي»: the rule says itself in Arabic, with its numbers', () => {
    const said = describeRule(listed([{ source: 'NO_ANSWER_2', order: 'OLDEST' }, { source: 'WINBACK_NEW', order: 'NEAREST_DUE' }], { maxAttempts: 4 }), { users: ['س'] });
    expect(said).toContain('لما يخلص الجاهز');
    expect(said).toContain('لا رد 2 (محاولتين) (الأقدم) ثم استرجاع جديد (أقرب موعد)');
    expect(said).toContain('30 دقيقة');
    expect(said).toContain('4 محاولات');
  });
});
