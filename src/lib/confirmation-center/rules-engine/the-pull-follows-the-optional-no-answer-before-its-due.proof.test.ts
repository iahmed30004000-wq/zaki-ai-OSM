import { World, minutesBefore, pullFrom, rule, where } from './pull-proof-world';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { whyOf } from '@/app/api/confirmation/distribution/journey/read';
import { validateCenterSettings } from '../settings-model';
import { CENTER_SETTINGS_TODAY, PULL_BUCKETS, type PullBucket } from '../settings-model';

/**
 * «لا رد قبل موعده» PROOF — an OPTIONAL item of the pull order («ترتيب السحب», `settings.pullOrder`), the real `POST /api/confirmation/pull` over the replay's strict database, the clock injected.
 *
 * DEFINITION OF DONE: the item is NOT in today's order, and a store that never puts it there pulls exactly as before (nothing waiting is ever dealt). The owner puts it where he wants in the order, and the position is
 * what decides: two positions, two different pulls. It is a «لا رد» whose next due has not come, the nearest due first, and it never overrides: an order held for a colleague / the routing filter, a customer's promise
 * or a postponed date, the hand limit and the pace, the saved no-answer plan (whose turn, its count of attempts), nor a basket the rules filter or whose quota is spent.
 */

let route: () => Promise<Response>;
beforeAll(async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  route = (await import('@/app/api/confirmation/pull/route')).POST;
});
afterAll(() => vi.useRealTimers());

const FOUR: PullBucket[] = [...PULL_BUCKETS];
const WITH_EARLY_LAST: PullBucket[] = [...PULL_BUCKETS, 'NO_ANSWER_EARLY'];
const WITH_EARLY_SECOND: PullBucket[] = ['NEW', 'NO_ANSWER_EARLY', 'DEFERRED_DUE', 'NO_ANSWER_DUE', 'WINBACK'];

/** A «لا رد» order in the cadence mode: its last press was `agoMinutes` back and the plan wrote a due `due` minutes ahead — so it is NOT ready. `attempts` presses in all, by `by`. */
function waiting(w: World, id: string, agoMinutes: number, opts: { attempts?: number; due?: number; by?: string; source?: string } = {}): void {
  w.order({ id, createdAt: minutesBefore(w.now, 900), confirmationStatus: 'NO_ANSWER', ...(opts.source ? { source: opts.source } : {}) });
  const n = opts.attempts ?? 1;
  for (let i = 0; i < n; i++) {
    const last = i === n - 1;
    const when = minutesBefore(w.now, agoMinutes + (n - 1 - i) * 50);
    w.mem.insert('orderContactAttempt', {
      companyId: w.ids.companyId, orderId: id, employeeId: opts.by ?? 'someone', employeeRole: 'CONFIRMATION_AGENT', attemptNumber: i + 1, contactMethod: 'PHONE', result: 'NO_ANSWER', createdAt: when,
      nextFollowUpAt: last ? new Date(w.now.getTime() + (opts.due ?? 80) * 60_000) : when,
    });
  }
}

function world(order: PullBucket[] | null = WITH_EARLY_LAST): World {
  const w = new World(['a1']);
  w.setHand(500); // «نظام الجولات» on: the mode in which an order waits for its due
  if (order) w.setCenter({ pullOrder: order });
  return w;
}
const pulled = async (w: World): Promise<string | null> => (await w.pull(route, 'a1', { work: false })).id;

describe('the item is optional: not in the order, nothing waiting is ever dealt (today\'s pull)', () => {
  it('no saved order, the four baskets, or a stopped engine: the waiting «لا رد» is not pulled; with the item in the order it is', async () => {
    for (const order of [null, FOUR]) {
      const w = world(order);
      waiting(w, 'na-40', 40);
      expect(await pulled(w)).toBeNull();
    }
    const w = world(WITH_EARLY_LAST);
    waiting(w, 'na-40', 40);
    expect(await pulled(w)).toBe('na-40');
  });

  it('a saved order of the four validates exactly as before; the item is accepted once, anywhere after «الجديد»; a missing basket or a repeat is refused', () => {
    const ok = (pullOrder: unknown) => validateCenterSettings({ ...CENTER_SETTINGS_TODAY, pullOrder } as never).ok;
    expect(ok(FOUR)).toBe(true);
    expect(ok(WITH_EARLY_LAST)).toBe(true);
    expect(ok(WITH_EARLY_SECOND)).toBe(true);
    expect(ok(['NEW', 'NO_ANSWER_EARLY', 'DEFERRED_DUE', 'NO_ANSWER_EARLY', 'WINBACK'])).toBe(false);
    expect(ok(['NEW', 'DEFERRED_DUE', 'NO_ANSWER_EARLY', 'NO_ANSWER_DUE'])).toBe(false); // «الاسترجاع» missing
    expect(ok(['NO_ANSWER_EARLY', 'NEW', 'DEFERRED_DUE', 'NO_ANSWER_DUE', 'WINBACK'])).toBe(false); // «الجديد» stays first
  });
});

describe('the position in the order decides', () => {
  it('two positions, two different pulls: the same orders, the same clock', async () => {
    const run = async (order: PullBucket[]): Promise<string | null> => {
      const w = world(order);
      w.order({ id: 'def', createdAt: minutesBefore(w.now, 700), confirmationStatus: 'POSTPONED', postponedUntil: minutesBefore(w.now, 5) });
      waiting(w, 'wait', 40);
      return pulled(w);
    };
    expect(await run(WITH_EARLY_SECOND)).toBe('wait'); // before the deferred
    expect(await run(WITH_EARLY_LAST)).toBe('def'); // after everything
  });

  it('the nearest due first, whoever is older', async () => {
    const w = world();
    waiting(w, 'far', 100, { due: 120 });
    waiting(w, 'near', 100, { due: 20 });
    expect(await pulled(w)).toBe('near');
  });

  it('with the item LAST, a ready order always comes first (the item only speaks when nothing before it has an order)', async () => {
    const w = world();
    waiting(w, 'na-40', 40);
    w.order({ id: 'new-1', createdAt: minutesBefore(w.now, 30) });
    expect(await pulled(w)).toBe('new-1');
  });

  it('the history line says it came by it, and the journey says so in Arabic', async () => {
    const w = world();
    waiting(w, 'na-40', 40);
    expect(await pulled(w)).toBe('na-40');
    const line = w.line('na-40') as { why: string };
    expect(line.why).toBe('RETRY_EARLY');
    const history = w.mem.rows('orderClaimHistory').filter((r) => r.orderId === 'na-40' && r.action === 'CLAIMED');
    const journey = whyOf({ claimedById: 'a1', confirmationStatus: 'IN_PROGRESS' }, history.map((r) => ({ action: r.action as string, reason: r.reason as string, metadata: r.metadata as string, createdAt: new Date(r.createdAt as Date), userId: r.userId as string })), new Map());
    expect(journey.words).toContain('لا رد قبل موعده');
    expect(JSON.stringify(line)).not.toMatch(/N-na-40|phone|name|address/i);
  });
});

describe('the protections stay above it', () => {
  it('a customer promise or a postponed date that has not arrived is never overridden', async () => {
    const w = world();
    waiting(w, 'promise', 90);
    w.mem.row('order', 'promise').nextFollowUpAt = new Date(w.now.getTime() + 3 * 3_600_000);
    waiting(w, 'later', 90);
    w.mem.row('order', 'later').postponedUntil = new Date(w.now.getTime() + 5 * 3_600_000);
    expect(await pulled(w)).toBeNull();
  });

  it('the hand limit and the pace refuse, with the item in the order', async () => {
    const hand = new World(['a1']);
    hand.setHand(1);
    hand.setCenter({ pullOrder: WITH_EARLY_SECOND });
    hand.order({ id: 'new-1', createdAt: minutesBefore(hand.now, 500) });
    waiting(hand, 'na-40', 40);
    expect((await hand.pull(route, 'a1')).id).toBe('new-1');
    const second = await hand.pull(route, 'a1');
    expect([second.id, second.status]).toEqual([null, 409]);
    const pace = world();
    waiting(pace, 'na-40', 40);
    for (let i = 0; i < 40; i++) pace.mem.insert('orderClaimHistory', { companyId: pace.ids.companyId, orderId: `gone-${i}`, userId: 'a1', action: 'CLAIMED', reason: 'PULL_NEXT', metadata: '{}', createdAt: minutesBefore(pace.now, 5) });
    const refused = await pace.pull(route, 'a1');
    expect([refused.id, refused.status]).toEqual([null, 409]);
  });

  it('the saved no-answer plan stays the authority: its turn and its count of attempts', async () => {
    const plan = (who: 'ANY' | 'SAME') => ({ minGapMinutes: 0, attempts: [{ day: 1, when: { kind: 'AFTER' as const, minutes: 60 }, who }] });
    const run = async (who: 'ANY' | 'SAME', attempts: number): Promise<string | null> => {
      const w = world();
      w.setCenter({ pullOrder: WITH_EARLY_LAST, noAnswerPlan: plan(who) as never });
      waiting(w, 'na', 40, { attempts, by: 'colleague' });
      return pulled(w);
    };
    expect(await run('ANY', 1)).toBe('na'); // its second attempt is anyone's and not due yet: offered early
    expect(await run('SAME', 1)).toBeNull(); // it is the colleague's turn: never taken from her
    expect(await run('ANY', 2)).toBeNull(); // the plan has made both its attempts: the door's to close, never dealt
  });

  it('the routing filter keeps what it keeps (unit over the same strict database)', async () => {
    const { pickEarlyNoAnswer } = await import('@/lib/confirmation-queue');
    const w = world();
    waiting(w, 'mine', 90, { due: 60, source: 'Facebook' });
    waiting(w, 'theirs', 200, { due: 10, source: 'TikTok' });
    const returns = { now: w.now, readyCut: new Date(0), idleCut: new Date(0), cadence: { since: new Date('2026-11-17T10:12:10.952Z') } };
    const tx = w.mem.client as unknown as Parameters<typeof pickEarlyNoAnswer>[0];
    const scope = { companyId: w.ids.companyId, storeId: w.ids.storeId };
    expect(await pickEarlyNoAnswer(tx, scope, w.now, 'a1', returns)).toBe('theirs');
    expect(await pickEarlyNoAnswer(tx, scope, w.now, 'a1', returns, { source: 'Facebook' })).toBe('mine');
  });
});

describe('the engine treats it like every other item: filters and quotas', () => {
  const idle = (w: World) => w.setEngine([rule('r', { then: [pullFrom(['NEW', 'DEFERRED_DUE', 'NO_ANSWER_DUE', 'NO_ANSWER_EARLY'])] })]);

  it('an engine rule that keeps the item among her baskets deals it by the same position; the item is reachable only while the order carries it', async () => {
    const w = world();
    waiting(w, 'na-40', 40);
    w.setEngine([rule('r', { blend: 'ADD', then: [{ action: 'NOTIFY', textAr: 'تنبيه' }] })]);
    expect(await pulled(w)).toBe('na-40');
    const off = world(FOUR);
    waiting(off, 'na-40', 40);
    off.setEngine([rule('r', { blend: 'ADD', then: [{ action: 'NOTIFY', textAr: 'تنبيه' }] })]);
    expect(await pulled(off)).toBeNull();
  });

  it('a rule\'s filter on the item\'s basket narrows it (the same filter every basket has)', async () => {
    const run = async (source: string): Promise<string | null> => {
      const w = world();
      waiting(w, 'na', 40, { source });
      w.setEngine([rule('narrow', { then: [pullFrom(['NEW', 'DEFERRED_DUE', 'NO_ANSWER_DUE', 'NO_ANSWER_EARLY'])], filters: where('order.source', 'is', 'TikTok') })]);
      return pulled(w);
    };
    expect(await run('Facebook')).toBeNull();
    expect(await run('TikTok')).toBe('na');
  });

  it('a spent quota on the item\'s basket stops it, and a stopped rule or the engine off is the order as saved', async () => {
    const w = world();
    waiting(w, 'na-40', 40);
    w.setEngine([rule('q', { blend: 'RESTRICT', then: [{ action: 'QUOTA', bucket: 'NO_ANSWER_EARLY', per: 'DAY', limit: 0 }] })]);
    expect(await pulled(w)).toBeNull();
    w.switchRule('q', false);
    expect(await pulled(w)).toBe('na-40');
    const e = world();
    waiting(e, 'na-40', 40);
    idle(e);
    e.switchEngine(false);
    expect(await pulled(e)).toBe('na-40'); // the engine off: today's pull by the saved order, the item included
  });
});
