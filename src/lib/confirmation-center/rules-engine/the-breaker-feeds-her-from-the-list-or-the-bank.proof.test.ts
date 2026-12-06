import { World, rule, where } from './pull-proof-world';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { expireLists } from '../../winback-private-list';
import { LIST_POLICY_DEFAULT, listPolicyFor, listPolicyOf, policyDue } from './list-policy';

/**
 * P3 PROOF — THE BREAKER BETWEEN HER LIST AND THE BANK, AND THE LIST POLICY. The real `POST /api/confirmation/pull` over the replay's strict database in memory, the clock injected, the
 * win-back pull ON. A win-back basket is fed by three sources — her own list, what came back, the bank; a rule (FEED) says which of them feed a girl now and in which order, and a stronger
 * rule with a condition on her list is the breaker that flips her. The two numbers the private list used to hold as constants (3 days, one shift) are the owner's rule «سياسة قوايم الاسترجاع»,
 * default the old numbers. Everything below is rule DATA: the code is the same for every owner, and the way back is the rule switched off.
 */

let route: () => Promise<Response>;
beforeAll(async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  route = (await import('@/app/api/confirmation/pull/route')).POST;
});
afterAll(() => vi.useRealTimers());

/** One feed word for each win-back basket a girl may be dealt from («جديد» and «قديم» are told apart by the loss date; the owner feeds both the same way). */
const feeds = (...lanes: string[]) => ['WINBACK_NEW', 'WINBACK_OLD'].map((bucket) => ({ action: 'FEED', bucket, lanes }));
const DAY = 86_400_000;

/** A win-back order on her list, handed `daysAgo` days ago; `tried` = she already rang it without an answer (the button never takes it again). */
const listRow = (w: World, id: string, over: { daysAgo?: number; tried?: true; untouched?: true } = {}) =>
  w.winback({ id, lostDaysAgo: 10, createdAt: new Date(w.now.getTime() - (over.daysAgo ?? 1) * DAY), state: 'private-list', listOf: 'a1', ...(over.tried ? { tried: true as const } : {}), ...(over.untouched ? { untouched: true as const } : {}) });

describe('with no rule the pull feeds her as it always did: her list first, then the bank', () => {
  it('her list row is dealt before an older bank row', async () => {
    const w = new World(['a1']);
    w.switchWinbackPull(true);
    w.winback({ id: 'bank-1', lostDaysAgo: 30 });
    listRow(w, 'list-1');
    expect((await w.pull(route, 'a1')).id).toBe('list-1');
    expect((await w.pull(route, 'a1')).id).toBe('bank-1');
    expect(w.faults).toEqual([]);
  });
});

describe('the breaker: «while she has a list, her win-back slot is fed only from it»', () => {
  it('a rule on `agent.list.open` closes the bank to her while a list row is open — even one she cannot be dealt — and switching it off opens it', async () => {
    const w = new World(['a1']);
    w.switchWinbackPull(true);
    w.winback({ id: 'bank-1', lostDaysAgo: 30 });
    listRow(w, 'list-tried', { tried: true }); // hers, open, but already rung: the button does not deal it again
    w.setEngine([rule('only-list', { filters: where('agent.list.open', 'gte', 1), then: feeds('LIST') }), rule('pull', { blend: 'ADD', then: [{ action: 'PULL', buckets: ['WINBACK_NEW', 'WINBACK_OLD'] }] })]);
    const shut = await w.pull(route, 'a1');
    expect(shut.id).toBeNull(); // the bank is shut to her while her list is open
    w.switchRule('only-list', false);
    expect((await w.pull(route, 'a1')).id).toBe('bank-1'); // the breaker is off: today's feed
  });

  it('it flips to the bank when the list is done: with no open row the same rule says nothing', async () => {
    const w = new World(['a1']);
    w.switchWinbackPull(true);
    w.winback({ id: 'bank-1', lostDaysAgo: 30 });
    w.setEngine([rule('only-list', { filters: where('agent.list.open', 'gte', 1), then: feeds('LIST') }), rule('pull', { blend: 'ADD', then: [{ action: 'PULL', buckets: ['WINBACK_NEW', 'WINBACK_OLD'] }] })]);
    expect((await w.pull(route, 'a1')).id).toBe('bank-1');
  });

  it('it flips on the list’s AGE: older than the owner’s days, the bank is tried first and her list after', async () => {
    const w = new World(['a1']);
    w.switchWinbackPull(true);
    w.winback({ id: 'bank-1', lostDaysAgo: 12 });
    listRow(w, 'list-old', { daysAgo: 5 });
    w.setEngine([rule('stale-list-to-bank', { filters: where('agent.list.ageMinutes', 'gte', 4 * 1440), then: feeds('POOL', 'LIST') }), rule('pull', { blend: 'ADD', then: [{ action: 'PULL', buckets: ['WINBACK_NEW', 'WINBACK_OLD'] }] })]);
    expect((await w.pull(route, 'a1')).id).toBe('bank-1');
    expect((await w.pull(route, 'a1')).id).toBe('list-old');
    // a younger list is not stale: today's order (list first)
    const y = new World(['a1']);
    y.switchWinbackPull(true);
    y.winback({ id: 'bank-1', lostDaysAgo: 12 });
    listRow(y, 'list-young', { daysAgo: 1 });
    y.setEngine([rule('stale-list-to-bank', { filters: where('agent.list.ageMinutes', 'gte', 4 * 1440), then: feeds('POOL', 'LIST') }), rule('pull', { blend: 'ADD', then: [{ action: 'PULL', buckets: ['WINBACK_NEW', 'WINBACK_OLD'] }] })]);
    expect((await y.pull(route, 'a1')).id).toBe('list-young');
  });

  it('the breaker is per girl: a rule assigned to a1 leaves a2 with today’s feed', async () => {
    const w = new World(['a1', 'a2']);
    w.switchWinbackPull(true);
    w.winback({ id: 'bank-1', lostDaysAgo: 30 });
    w.winback({ id: 'bank-2', lostDaysAgo: 29 });
    w.setEngine([rule('no-bank', { then: [...feeds('LIST'), { action: 'PULL', buckets: ['WINBACK_NEW', 'WINBACK_OLD'] }] })], ['a1']);
    expect((await w.pull(route, 'a1')).id).toBeNull();
    expect((await w.pull(route, 'a2')).id).toBe('bank-1');
  });
});

describe('the list policy: the old 3 days and one shift are the default rule’s numbers, and the owner’s rule changes them', () => {
  const policyRule = (id: string, days: number, shifts: number, over: Record<string, unknown> = {}) =>
    rule(id, { trigger: 'PERIODIC', everyMinutes: 60, blend: 'ADD', section: 'WINBACK', then: [{ action: 'LIST_POLICY', expireDays: days, idleShifts: shifts }], ...over });
  const doc = (rules: ReturnType<typeof rule>[], enabled = true) => ({ version: 1 as const, enabled, rules, plans: [], assignments: [] });
  const NOW = new Date('2026-12-01T10:00:00Z');

  it('no rule (or the engine off, or an unreadable document): the old numbers — 3 days, one shift', () => {
    expect(listPolicyOf(null, NOW, 'UTC')).toMatchObject({ expireDays: 3, idleShifts: 1, ruleId: null });
    expect(listPolicyOf(doc([]), NOW, 'UTC')).toMatchObject({ ...LIST_POLICY_DEFAULT, ruleId: null });
    expect(listPolicyOf(doc([policyRule('p', 7, 2)], false), NOW, 'UTC')).toMatchObject({ expireDays: 3, idleShifts: 1 });
  });

  it('the owner’s rule carries her numbers; switched off or locked, the default is back', () => {
    expect(listPolicyOf(doc([policyRule('p', 7, 2)]), NOW, 'UTC')).toMatchObject({ expireDays: 7, idleShifts: 2, ruleId: 'p', everyMinutes: 60 });
    expect(listPolicyOf(doc([policyRule('p', 7, 2, { enabled: false })]), NOW, 'UTC')).toMatchObject({ expireDays: 3, idleShifts: 1, ruleId: null });
    expect(listPolicyOf(doc([policyRule('p', 7, 2, { locked: true })]), NOW, 'UTC')).toMatchObject({ expireDays: 3, ruleId: null });
  });

  it('the rule’s own cadence: a job that wakes every 15 minutes looks once per period', () => {
    const tick = 15 * 60_000;
    expect(policyDue({ everyMinutes: null }, NOW, tick)).toBe(true);
    const due = Array.from({ length: 8 }, (_, i) => policyDue({ everyMinutes: 60 }, new Date(Date.UTC(2026, 11, 1, 10, i * 15)), tick));
    expect(due.filter(Boolean)).toHaveLength(2);
  });

  it('through the door: the policy a store saved is the one the job reads, and what leaves a list follows it', async () => {
    const w = new World(['a1']);
    listRow(w, 'list-4d', { daysAgo: 4, untouched: true });
    listRow(w, 'list-2d', { daysAgo: 2, untouched: true });
    const scope = w.ids;
    const days = (await listPolicyFor(scope.companyId, scope.storeId, w.now, 'UTC')).expireDays;
    expect(days).toBe(3); // nothing saved: the old three days
    expect(await expireLists(w.mem.client as never, scope, w.now, days)).toBe(1);
    expect(w.mem.row('order', 'list-4d')).toMatchObject({ winbackListUserId: null, claimedById: null });
    expect(w.mem.row('order', 'list-2d').winbackListUserId).toBe('a1');
    w.setEngine([policyRule('p', 1, 1)], ['a1']);
    const owner = (await listPolicyFor(scope.companyId, scope.storeId, w.now, 'UTC')).expireDays;
    expect(owner).toBe(1);
    expect(await expireLists(w.mem.client as never, scope, w.now, owner)).toBe(1);
    expect(w.mem.row('order', 'list-2d').winbackListUserId).toBeNull();
    w.switchRule('p', false);
    expect((await listPolicyFor(scope.companyId, scope.storeId, w.now, 'UTC')).expireDays).toBe(3);
    w.switchEngine(false);
  });
});

