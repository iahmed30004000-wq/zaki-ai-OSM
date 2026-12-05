import { World, minutesBefore, pullFrom, rule, where } from './pull-proof-world';
import type { Rule } from './model';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

/**
 * MAT-2 PROOF — THE MATERIALS FOR THE TEAM, THE AGENT'S TIME AND HER ROLES. The real `POST /api/confirmation/pull` over the replay's strict database in memory, the clock
 * injected (every pull a minute after the last: a line has its own instant). Each material is a field / event / quota period the OWNER fills in a rule; the rules written
 * here are test data, none ships in code. Every group ends the same way: the rule off, or the engine off, gives today's pull.
 *
 *   M4  `agent.pulledSince.<bucket>` — orders she pulled since her last pull from the bucket.
 *   M5  `team.doneToday.<bucket>` · `team.inHand` · `peer.doneToday.<bucket>` · `peer.inHand` (colleagues chosen by id or by role) · the event PEER_DONE_QUOTA.
 *   M7  a quota «every N minutes» (`per: EVERY`, `everyMinutes`).
 *   M8  `agent.checkedIn` · `agent.minutesSinceCheckIn` · `agent.forcedHoursNow`.
 *   M10 `agent.role` matches ANY of her roles.
 */

let route: () => Promise<Response>;
beforeAll(async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  route = (await import('@/app/api/confirmation/pull/route')).POST;
});
afterAll(() => vi.useRealTimers());

function desk(agents: string[] = ['a1', 'a2']): World {
  const w = new World(agents);
  for (let i = 1; i <= 6; i++) w.order({ id: `new-${i}`, createdAt: minutesBefore(w.now, 900 - i) });
  w.order({ id: 'retry-1', createdAt: minutesBefore(w.now, 1200), confirmationStatus: 'NO_ANSWER', attempts: 1 });
  w.order({ id: 'retry-2', createdAt: minutesBefore(w.now, 1100), confirmationStatus: 'NO_ANSWER', attempts: 1 });
  w.order({ id: 'def-1', createdAt: minutesBefore(w.now, 1000), confirmationStatus: 'POSTPONED', postponedUntil: minutesBefore(w.now, 5) });
  return w;
}
/** Each agent in turn pulls; the clock moves a minute between pulls. */
async function pulls(w: World, ...agents: string[]): Promise<(string | null)[]> {
  const out: (string | null)[] = [];
  for (const a of agents) {
    out.push((await w.pull(route, a)).id);
    w.advance(1);
  }
  expect(w.faults).toEqual([]);
  return out;
}
const toRetry = (id: string, extra: Partial<Rule>): Rule => rule(id, { then: [pullFrom(['NO_ANSWER_DUE'])], ...extra });

describe('M4 — agent.pulledSince.<bucket>', () => {
  const alternate = toRetry('alt', { filters: where('agent.pulledSince.NO_ANSWER_DUE', 'gte', 2) });

  it('«سحبت N طلب منذ آخر سحبة من لا رد»: the rule fits once she has, and the count restarts when she pulls from that bucket', async () => {
    const w = desk();
    w.setEngine([alternate], ['a1']);
    expect(await pulls(w, 'a1', 'a1', 'a1', 'a1', 'a1', 'a1')).toEqual(['new-1', 'new-2', 'retry-1', 'new-3', 'new-4', 'retry-2']);
  });

  it('the rule off, or the engine off: today’s pull (the new orders first)', async () => {
    const w = desk();
    w.setEngine([alternate], ['a1']);
    w.switchRule('alt', false);
    expect(await pulls(w, 'a1', 'a1', 'a1')).toEqual(['new-1', 'new-2', 'new-3']);
    const x = desk();
    x.setEngine([alternate], ['a1']);
    x.switchEngine(false);
    expect(await pulls(x, 'a1', 'a1', 'a1')).toEqual(['new-1', 'new-2', 'new-3']);
  });
});

describe('M5 — the team, a colleague, a role of colleagues', () => {
  it('team.doneToday.<bucket>: what ALL the girls pulled today, counted for the girl the rule is assigned to', async () => {
    const w = desk();
    w.setEngine([toRetry('team', { filters: where('team.doneToday.NEW', 'gte', 3) })], ['a2']);
    expect(await pulls(w, 'a1', 'a1', 'a2', 'a2')).toEqual(['new-1', 'new-2', 'new-3', 'retry-1']);
  });

  it('team.inHand: what is in all the girls’ hands now', async () => {
    const w = desk();
    w.order({ id: 'held-1', createdAt: minutesBefore(w.now, 10), claimedById: 'a1' });
    w.order({ id: 'held-2', createdAt: minutesBefore(w.now, 11), claimedById: 'a1' });
    w.setEngine([toRetry('hands', { filters: where('team.inHand', 'gte', 2) })], ['a2']);
    expect(await pulls(w, 'a2')).toEqual(['retry-1']);
    const x = desk();
    x.order({ id: 'held-1', createdAt: minutesBefore(x.now, 10), claimedById: 'a1' });
    x.setEngine([toRetry('hands', { filters: where('team.inHand', 'gte', 2) })], ['a2']);
    expect(await pulls(x, 'a2')).toEqual(['new-1']); // one in hand: the rule does not fit
  });

  it('peer.doneToday.<bucket>: the colleague the rule names — and only her', async () => {
    const w = desk(['a1', 'a2', 'a3']);
    const watch = (id: string, userId: string) =>
      toRetry(id, { filters: { op: 'AND', items: [{ field: 'peer.doneToday.NEW', operator: 'gte', value: 2, of: { userIds: [userId], roleIds: [] } }] } });
    w.setEngine([watch('peer', 'a1')], ['a2']);
    // a3's pulls do not count; a2's own do not; a1's second does.
    expect(await pulls(w, 'a1', 'a3', 'a2', 'a1', 'a2')).toEqual(['new-1', 'new-2', 'new-3', 'new-4', 'retry-1']);
  });

  it('peer.* by ROLE: every girl who holds the named role counts, together', async () => {
    const w = desk(['a1', 'a2', 'a3']);
    w.role('role-x', ['a1', 'a3']);
    w.setEngine([toRetry('byrole', { filters: { op: 'AND', items: [{ field: 'peer.doneToday.NEW', operator: 'gte', value: 2, of: { userIds: [], roleIds: ['role-x'] } }] } })], ['a2']);
    expect(await pulls(w, 'a1', 'a3', 'a2')).toEqual(['new-1', 'new-2', 'retry-1']);
  });

  it('the event «لما وحدة من الزميلات المحدّدات تخلّص حصتها»: fires for the watcher once the colleague’s quota is spent', async () => {
    const w = desk();
    const quota = rule('q', { then: [pullFrom(['NEW'])], limits: { perBucket: { NEW: 1 } } });
    const event = rule('e', { when: { kind: 'EVENT', event: 'PEER_DONE_QUOTA', watch: { userIds: ['a1'], roleIds: [] } }, then: [pullFrom(['NO_ANSWER_DUE'])] });
    w.setEngine([quota, event], ['a1']);
    w.assignOnly('e', ['a2']);
    // a2 first: a1 still has her quota → the event does not fire; then a1 spends it; then the event fires for a2.
    expect(await pulls(w, 'a2', 'a1', 'a2')).toEqual(['new-1', 'new-2', 'retry-1']);
  });

  it('the colleague rules off, or the engine off: today’s pull', async () => {
    const make = (): World => {
      const w = desk();
      w.setEngine([toRetry('team', { filters: where('team.doneToday.NEW', 'gte', 1) })], ['a2']);
      return w;
    };
    const off = make();
    off.switchRule('team', false);
    expect(await pulls(off, 'a1', 'a2')).toEqual(['new-1', 'new-2']);
    const x = make();
    x.switchEngine(false);
    expect(await pulls(x, 'a1', 'a2')).toEqual(['new-1', 'new-2']);
    const live = make();
    expect(await pulls(live, 'a1', 'a2')).toEqual(['new-1', 'retry-1']);
  });
});

describe('M7 — a quota «every N minutes»', () => {
  const window = rule('win', { then: [pullFrom(['NEW', 'NO_ANSWER_DUE']), { action: 'QUOTA', bucket: 'NEW', per: 'EVERY', everyMinutes: 30, limit: 2 }] });

  it('counts the pulls of the last N minutes: it closes the bucket, and reopens as the old pulls leave the window', async () => {
    const w = desk();
    w.setEngine([window], ['a1']);
    expect(await pulls(w, 'a1', 'a1', 'a1')).toEqual(['new-1', 'new-2', 'retry-1']); // the third «new» is held back: two in the last 30 minutes
    w.advance(30);
    expect(await pulls(w, 'a1')).toEqual(['new-3']); // the first has left the window
  });

  it('the rule off, or the engine off: today’s pull — no quota', async () => {
    const w = desk();
    w.setEngine([window], ['a1']);
    w.switchRule('win', false);
    expect(await pulls(w, 'a1', 'a1', 'a1')).toEqual(['new-1', 'new-2', 'new-3']);
    const x = desk();
    x.setEngine([window], ['a1']);
    x.switchEngine(false);
    expect(await pulls(x, 'a1', 'a1', 'a1')).toEqual(['new-1', 'new-2', 'new-3']);
  });
});

describe('M8 — her time: check-in, minutes since it, a forced hour running', () => {
  it('agent.minutesSinceCheckIn: fits after N minutes from her first check-in today, not before', async () => {
    const w = desk();
    w.checkIn('a1', minutesBefore(w.now, 60));
    w.setEngine([toRetry('since', { filters: where('agent.minutesSinceCheckIn', 'gte', 90) })], ['a1']);
    expect(await pulls(w, 'a1')).toEqual(['new-1']);
    w.advance(40);
    expect(await pulls(w, 'a1')).toEqual(['retry-1']);
  });

  it('agent.checkedIn: the girl who checked in, not the one who did not', async () => {
    const w = desk();
    w.checkIn('a1');
    w.setEngine([toRetry('in', { filters: where('agent.checkedIn', 'is', true) })], ['a1', 'a2']);
    expect(await pulls(w, 'a1', 'a2')).toEqual(['retry-1', 'new-1']);
  });

  it('agent.forcedHoursNow: read-only, from the centre’s own forced hours', async () => {
    const w = desk(['a1']);
    w.checkIn('a1');
    w.setCenter({ forced: { noAnswer: { start: '10:00', slotMinutes: 60, agentsAtOnce: 1, newInterrupts: false }, winback: null } });
    w.setEngine([rule('forced', { filters: where('agent.forcedHoursNow', 'is', true), then: [pullFrom(['DEFERRED_DUE'])] })], ['a1']);
    expect(await pulls(w, 'a1')).toEqual(['def-1']); // inside her forced hour the rule fits
    w.goto(new Date(w.now.getTime() + 3 * 3_600_000));
    expect(await pulls(w, 'a1')).toEqual(['new-1']); // outside it, it does not
  });

  it('the rule off, or the engine off: today’s pull', async () => {
    const w = desk();
    w.checkIn('a1');
    w.setEngine([toRetry('in', { filters: where('agent.checkedIn', 'is', true) })], ['a1']);
    w.switchRule('in', false);
    expect(await pulls(w, 'a1')).toEqual(['new-1']);
    const x = desk();
    x.checkIn('a1');
    x.setEngine([toRetry('in', { filters: where('agent.checkedIn', 'is', true) })], ['a1']);
    x.switchEngine(false);
    expect(await pulls(x, 'a1')).toEqual(['new-1']);
  });
});

describe('M10 — agent.role matches ANY of her roles', () => {
  const second = toRetry('role', { filters: where('agent.role', 'is', 'role-b') });

  it('a girl with two roles fits a rule about her SECOND role; a girl with only the first does not', async () => {
    const w = desk();
    w.role('role-a', ['a1', 'a2']);
    w.role('role-b', ['a1']);
    w.setEngine([second], ['a1', 'a2']);
    expect(await pulls(w, 'a1', 'a2')).toEqual(['retry-1', 'new-1']);
  });

  it('«مش» means none of her roles: the girl who holds the role does not fit it', async () => {
    const w = desk();
    w.role('role-a', ['a1', 'a2']);
    w.role('role-b', ['a1']);
    w.setEngine([toRetry('not-b', { filters: where('agent.role', 'isNot', 'role-b') })], ['a1', 'a2']);
    expect(await pulls(w, 'a1', 'a2')).toEqual(['new-1', 'retry-1']);
  });

  it('the rule off, or the engine off: today’s pull', async () => {
    const w = desk();
    w.role('role-b', ['a1']);
    w.setEngine([second], ['a1']);
    w.switchRule('role', false);
    expect(await pulls(w, 'a1')).toEqual(['new-1']);
    const x = desk();
    x.role('role-b', ['a1']);
    x.setEngine([second], ['a1']);
    x.switchEngine(false);
    expect(await pulls(x, 'a1')).toEqual(['new-1']);
  });
});
