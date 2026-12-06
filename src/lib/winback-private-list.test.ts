import { describe, expect, it, vi } from 'vitest';
import {
  autoMoveIdleLists,
  expireLists,
  handToList,
  lastFullShift,
  lastFullShifts,
  notAWinbackListOrder,
  notOnAPrivateList,
  offeredBeforeWhere,
  planMoves,
} from './winback-private-list';
import { WINBACK_NOT_NEVER } from './winback-filters';
import { heldWithoutAttemptWhere, idleHeldWhere, ownedCounts, readyToPullWhere, duePostponedWhere } from './confirmation-queue';

/**
 * THE PRIVATE WIN-BACK LIST (F12, the owner's ruling 25/11, «A»). Dates and counts written by hand.
 */

const SCOPE = { companyId: 'c1', storeId: 's1' };
// Damascus: Sun–Thu working (Fri 5, Sat 6 off), 09:00–17:00, UTC+3.
const CAL = { workHoursStart: '09:00', workHoursEnd: '17:00', weekendDays: [5, 6], timezone: 'Asia/Damascus' };

describe('the list is outside the pull and outside the hand', () => {
  it('a fresh NEW order is pullable; no win-back list order — on a list or let go — is ever in the pool the pull reads', () => {
    for (const where of [readyToPullWhere(SCOPE), readyToPullWhere(SCOPE, 'sara')]) {
      expect(where).toMatchObject(notAWinbackListOrder);
    }
    // a due postponement asks POSTPONED, never NEW — the mark speaks only for NEW orders, so it has nothing to keep out there
    expect(duePostponedWhere(SCOPE, new Date())).toMatchObject({ confirmationStatus: 'POSTPONED' });
    expect(notAWinbackListOrder).toEqual({ OR: [{ winbackListAt: null }, { confirmationStatus: { not: 'NEW' } }] });
  });

  it('the cap, the contact-first gate and the idle release never read a list row', () => {
    expect(heldWithoutAttemptWhere(SCOPE, 'sara')).toMatchObject(notOnAPrivateList);
    expect(heldWithoutAttemptWhere(SCOPE)).toMatchObject(notOnAPrivateList);
    expect(idleHeldWhere(SCOPE, { idleCut: new Date() })).toMatchObject(notOnAPrivateList);
    expect(notOnAPrivateList).toEqual({ winbackListUserId: null });
  });

  it('ownedCounts — her hand under the cap — asks every count without the list rows', async () => {
    const wheres: unknown[] = [];
    const tx = {
      order: {
        count: vi.fn(async ({ where }: { where: unknown }) => {
          wheres.push(where);
          return 0;
        }),
        findFirst: vi.fn(async ({ where }: { where: unknown }) => {
          wheres.push(where);
          return null;
        }),
      },
    };
    await ownedCounts(tx as never, SCOPE, 'sara');
    // the hand and the untouched count carry the list exclusion; the «held for her» count is the reservation's (assignedToId), which a list row never carries
    const hand = wheres.filter((w) => JSON.stringify(w).includes('"claimedById":"sara"'));
    expect(hand.length).toBeGreaterThanOrEqual(3);
    for (const w of hand) expect(w).toMatchObject(notOnAPrivateList);
  });
});

describe('the hand-out', () => {
  const client = () => {
    const calls: { where: Record<string, unknown>; data: Record<string, unknown> }[] = [];
    return {
      calls,
      order: { updateMany: vi.fn(async (a: { where: Record<string, unknown>; data: Record<string, unknown> }) => (calls.push(a), { count: 1 })) },
      orderActivity: { create: vi.fn() },
    };
  };
  const now = new Date('2026-11-25T10:00:00Z');

  it('claims the NEW order for her, marks her list and starts the clock — only an order nobody holds and no list holds', async () => {
    const c = client();
    expect(await handToList(c as never, { ...SCOPE, orderId: 'o1', agentId: 'sara', byUserId: 'mgr', now })).toBe(true);
    expect(c.calls[0].where).toMatchObject({ id: 'o1', ...SCOPE, claimedById: null, confirmationStatus: 'NEW', winbackListUserId: null, winbackListAt: { not: null }, issues: { none: { status: 'OPEN' } } });
    expect(c.calls[0].data).toMatchObject({ assignedToId: null, assignedAt: null });
    expect(c.calls[0].data).toMatchObject({ claimedById: 'sara', winbackListUserId: 'sara', winbackListAt: now, winbackListSince: now });
  });

  it('a re-hand takes only an order a list let go («انعرض من قبل»), and restarts the clock', async () => {
    const c = client();
    await handToList(c as never, { ...SCOPE, orderId: 'o1', agentId: 'huda', byUserId: 'mgr', now, rehand: true });
    expect(c.calls[0].where).toMatchObject({ winbackListUserId: null, winbackListAt: { not: null } });
    expect(c.calls[0].data).toMatchObject({ winbackListAt: now });
    expect(offeredBeforeWhere(SCOPE)).toMatchObject({ winbackListAt: { not: null }, winbackListUserId: null, claimedById: null, confirmationStatus: 'NEW' });
  });

  it('a customer closed for good («إلغاء نهائي») is in neither the let-go pool nor a hand-out or re-hand', async () => {
    const never = { customer: { is: { winbackNeverAt: null } } };
    // One clause, written twice (the module says why): the lists' own and the pool's must stay the same.
    expect(WINBACK_NOT_NEVER).toEqual(never);
    expect(offeredBeforeWhere(SCOPE)).toMatchObject(never);
    const c = client();
    await handToList(c as never, { ...SCOPE, orderId: 'o1', agentId: 'sara', byUserId: 'mgr', now });
    await handToList(c as never, { ...SCOPE, orderId: 'o2', agentId: 'huda', byUserId: 'mgr', now, rehand: true });
    expect(c.calls).toHaveLength(2);
    for (const call of c.calls) expect(call.where).toMatchObject(never);
  });
});

describe('the last N full shifts (the owner’s idle-shift number)', () => {
  it('N = 1 is the last full shift; N = 2 reaches back to the working day before it, skipping a weekend', () => {
    const now = new Date('2026-11-25T15:00:00Z'); // a Wednesday
    const one = lastFullShifts(CAL, now, 1)!;
    expect(one).toEqual(lastFullShift(CAL, now));
    const two = lastFullShifts(CAL, now, 2)!;
    expect(two.end.getTime()).toBe(one.end.getTime());
    expect(two.start.getTime()).toBeLessThan(one.start.getTime());
    const monday = new Date('2026-11-30T15:00:00Z');
    const back = lastFullShifts(CAL, monday, 2)!; // the weekend between is not counted: Sunday-Thursday week, so the two working days before Monday are Sun-less
    expect(back.end.getTime()).toBeGreaterThan(back.start.getTime());
  });
  it('it is null when there are not that many working days to look at', () => {
    expect(lastFullShifts({ ...CAL, weekendDays: [0, 1, 2, 3, 4, 5, 6] }, new Date('2026-11-25T15:00:00Z'), 1)).toBeNull();
  });
});

describe('three days: what is untouched goes back to the win-back pool, marked «انعرض من قبل»', () => {
  it('the cut is three days after the hand-out; only untouched rows; the mark is KEPT and the holder cleared', async () => {
    const updateMany = vi.fn(async () => ({ count: 4 }));
    const now = new Date('2026-11-28T10:00:00Z');
    expect(await expireLists({ order: { updateMany } } as never, SCOPE, now, 3)).toBe(4);
    const [{ where, data }] = updateMany.mock.calls[0] as unknown as [{ where: Record<string, any>; data: Record<string, unknown> }];
    expect(where).toMatchObject({ ...SCOPE, winbackListUserId: { not: null }, confirmationStatus: 'NEW', contactAttempts: { none: {} } });
    expect(where.winbackListAt.lte.toISOString()).toBe('2026-11-25T10:00:00.000Z');
    expect(data).toMatchObject({ claimedById: null, winbackListUserId: null });
    expect('winbackListAt' in data).toBe(false);
    // it never names an order without a list mark: the 165 handed out by hand carry none
    expect(where.winbackListUserId).toEqual({ not: null });
  });
});

describe('one full shift untouched → the active agent with the fewest open rows', () => {
  // 25/11 (the coordinator's «شيك»): old — the configured work hours (09:00–17:00); new — the WHOLE last working day, local midnight to
  // local midnight: agents work past the hours, and the list is worked in idle time.
  it('the last full shift is the last working day, WHOLE (local 00:00 → next 00:00), a weekend skipped', () => {
    // Sunday 2026-11-29 08:00 Damascus (UTC+3) = 05:00Z → the last working day is Thursday 26/11 (Fri, Sat off).
    const s = lastFullShift(CAL, new Date('2026-11-29T05:00:00Z'))!;
    expect(s.start.toISOString()).toBe('2026-11-25T21:00:00.000Z');
    expect(s.end.toISOString()).toBe('2026-11-26T21:00:00.000Z');
    // Wednesday 18:00 local: today is not over, so the last full day is Tuesday.
    const w = lastFullShift(CAL, new Date('2026-11-25T15:00:00Z'))!;
    expect(w.start.toISOString()).toBe('2026-11-23T21:00:00.000Z');
    expect(w.end.toISOString()).toBe('2026-11-24T21:00:00.000Z');
  });

  it('a DST edge: the day the clocks move is still local midnight to local midnight (23 or 25 hours)', () => {
    const NY = { workHoursStart: '09:00', workHoursEnd: '17:00', weekendDays: [0, 6], timezone: 'America/New_York' };
    // Monday 2026-11-02 10:00 local (EST, UTC-5) → the last working day is Friday 30/10 (EDT, UTC-4): 04:00Z → 31/10 04:00Z.
    const fri = lastFullShift(NY, new Date('2026-11-02T15:00:00Z'))!;
    expect(fri.start.toISOString()).toBe('2026-10-30T04:00:00.000Z');
    expect(fri.end.toISOString()).toBe('2026-10-31T04:00:00.000Z');
    // Monday 2026-03-09 (EDT) → Friday 06/03 (EST): 05:00Z → 07/03 05:00Z; and a day that holds the change itself — Sunday 08/03 is a
    // weekend there, so a calendar with no weekend shows it: 23 hours, local midnight to local midnight.
    const noWeekend = { ...NY, weekendDays: [] };
    const sun = lastFullShift(noWeekend, new Date('2026-03-09T15:00:00Z'))!;
    expect(sun.start.toISOString()).toBe('2026-03-08T05:00:00.000Z');
    expect(sun.end.toISOString()).toBe('2026-03-09T04:00:00.000Z');
    expect((sun.end.getTime() - sun.start.getTime()) / 3_600_000).toBe(23);
  });

  it('rows go one by one to the active agent with the fewest open rows; never back to the idle holder; nobody active, nothing moves', () => {
    const moves = planMoves(
      [{ userId: 'abeer', rows: ['a', 'b', 'c'] }],
      [
        { userId: 'salwa', open: 2 },
        { userId: 'mona', open: 0 },
        { userId: 'abeer', open: 0 },
      ]
    );
    expect(moves.map((m) => [m.orderId, m.to])).toEqual([
      ['a', 'mona'],
      ['b', 'mona'],
      ['c', 'salwa'],
    ]);
    expect(planMoves([{ userId: 'abeer', rows: ['a'] }], [])).toEqual([]);
    expect(planMoves([{ userId: 'abeer', rows: ['a'] }], [{ userId: 'abeer', open: 0 }])).toEqual([]);
  });

  it('end to end: an idle holder’s untouched rows move; a holder who touched her list keeps hers; the clock is not reset', async () => {
    const now = new Date('2026-11-29T05:00:00Z'); // shift = Thu 26/11, local 00:00–24:00 = 25/11 21:00Z → 26/11 21:00Z
    const before = new Date('2026-11-25T10:00:00Z');
    const writes: { where: Record<string, unknown>; data: Record<string, unknown> }[] = [];
    const client = {
      order: {
        findMany: vi.fn(async () => [
          { id: 'a1', winbackListUserId: 'abeer' },
          { id: 'a2', winbackListUserId: 'abeer' },
          { id: 's1', winbackListUserId: 'salwa' },
        ]),
        groupBy: vi.fn(async () => [{ winbackListUserId: 'salwa', _count: { _all: 5 } }]),
        updateMany: vi.fn(async (a: { where: Record<string, unknown>; data: Record<string, unknown> }) => (writes.push(a), { count: 1 })),
      },
      orderContactAttempt: {
        findMany: vi.fn(async () => [
          // salwa worked her list in the shift; mona worked the pool; abeer did nothing
          { employeeId: 'salwa', order: { winbackListUserId: 'salwa' } },
          { employeeId: 'mona', order: { winbackListUserId: null } },
        ]),
      },
      orderStatusLog: { findMany: vi.fn(async () => []) },
      orderActivity: { create: vi.fn() },
    };
    const moved = await autoMoveIdleLists(client as never, SCOPE, CAL, now, ['abeer', 'salwa', 'mona'], 1);
    expect(moved).toBe(2);
    expect(writes.map((w) => [w.where.id, w.data.winbackListUserId])).toEqual([
      ['a1', 'mona'],
      ['a2', 'mona'],
    ]);
    for (const w of writes) {
      expect(w.where).toMatchObject({ winbackListUserId: 'abeer', claimedById: 'abeer', confirmationStatus: 'NEW', contactAttempts: { none: {} } });
      expect('winbackListAt' in w.data).toBe(false);
      expect(w.data.winbackListSince).toEqual(now);
    }
    // the rows read were handed out before the shift began, and only untouched ones, in this store
    const where = (client.order.findMany.mock.calls[0] as unknown as [{ where: Record<string, any> }])[0].where;
    expect(where).toMatchObject({ ...SCOPE, winbackListSince: { lt: new Date('2026-11-25T21:00:00.000Z') }, contactAttempts: { none: {} } });
    expect(before.getTime()).toBeLessThan(where.winbackListSince.lt.getTime());
  });

  const moveClient = (worked: unknown[], decided: unknown[]) => ({
    order: {
      findMany: vi.fn(async () => [{ id: 'a1', winbackListUserId: 'abeer' }]),
      groupBy: vi.fn(async () => []),
      updateMany: vi.fn(async () => ({ count: 1 })),
    },
    orderContactAttempt: { findMany: vi.fn(async () => worked) },
    orderStatusLog: { findMany: vi.fn(async () => decided) },
    orderActivity: { create: vi.fn() },
  });

  it('B21 — an agent who worked the shift but may not be handed an order (not in eligible) never receives one', async () => {
    const c = moveClient([{ employeeId: 'wael', order: { winbackListUserId: null } }, { employeeId: 'mona', order: { winbackListUserId: null } }], []);
    await autoMoveIdleLists(c as never, SCOPE, CAL, new Date('2026-11-29T05:00:00Z'), ['abeer', 'mona'], 1);
    expect((c.order.updateMany.mock.calls as any[]).map((x) => x[0].data.winbackListUserId)).toEqual(['mona']);
    const c2 = moveClient([{ employeeId: 'wael', order: { winbackListUserId: null } }], []);
    expect(await autoMoveIdleLists(c2 as never, SCOPE, CAL, new Date('2026-11-29T05:00:00Z'), ['abeer', 'mona'], 1)).toBe(0);
  });

  it('B22 — a DECISION she made on her list in the shift (a status line by her) counts as touching it: nothing moves', async () => {
    const c = moveClient([{ employeeId: 'mona', order: { winbackListUserId: null } }], [{ changedById: 'abeer', order: { winbackListUserId: 'abeer' } }]);
    expect(await autoMoveIdleLists(c as never, SCOPE, CAL, new Date('2026-11-29T05:00:00Z'), ['abeer', 'mona'], 1)).toBe(0);
    expect(c.order.updateMany).not.toHaveBeenCalled();
    // and a status line by her on ANOTHER list's order is not touching hers
    const c2 = moveClient([{ employeeId: 'mona', order: { winbackListUserId: null } }], [{ changedById: 'abeer', order: { winbackListUserId: 'mona' } }]);
    expect(await autoMoveIdleLists(c2 as never, SCOPE, CAL, new Date('2026-11-29T05:00:00Z'), ['abeer', 'mona'], 1)).toBe(1);
  });

  /** A client whose attempts and decisions are filtered by the window the code asks — so the hour of an attempt matters. */
  const timed = (attempts: Array<{ employeeId: string; list: string | null; at: string }>, decisions: Array<{ by: string; list: string; at: string }> = []) => {
    const inWin = (at: string, w: { gte: Date; lt: Date }) => new Date(at) >= w.gte && new Date(at) < w.lt;
    return {
      order: {
        findMany: vi.fn(async () => [{ id: 'a1', winbackListUserId: 'abeer' }]),
        groupBy: vi.fn(async () => []),
        updateMany: vi.fn(async () => ({ count: 1 })),
      },
      orderContactAttempt: {
        findMany: vi.fn(async ({ where }: any) =>
          attempts.filter((a) => inWin(a.at, where.createdAt)).map((a) => ({ employeeId: a.employeeId, order: { winbackListUserId: a.list } }))
        ),
      },
      orderStatusLog: {
        findMany: vi.fn(async ({ where }: any) =>
          decisions.filter((d) => inWin(d.at, where.createdAt)).map((d) => ({ changedById: d.by, order: { winbackListUserId: d.list } }))
        ),
      },
      orderActivity: { create: vi.fn() },
    };
  };
  // Sunday 29/11 08:00 Damascus → the shift is Thursday 26/11, local 00:00–24:00 (25/11 21:00Z → 26/11 21:00Z).
  const SUN = new Date('2026-11-29T05:00:00Z');
  const ELIGIBLE = ['abeer', 'mona'];

  it('an attempt on HER list at 19:00 local (after the configured hours) is working her list: nothing moves', async () => {
    const c = timed([{ employeeId: 'abeer', list: 'abeer', at: '2026-11-26T16:00:00Z' }, { employeeId: 'mona', list: null, at: '2026-11-26T10:00:00Z' }]);
    expect(await autoMoveIdleLists(c as never, SCOPE, CAL, SUN, ELIGIBLE, 1)).toBe(0);
  });

  it('an attempt at 08:00 local (before the configured hours) is working her list too: nothing moves', async () => {
    const c = timed([{ employeeId: 'abeer', list: 'abeer', at: '2026-11-26T05:00:00Z' }, { employeeId: 'mona', list: null, at: '2026-11-26T10:00:00Z' }]);
    expect(await autoMoveIdleLists(c as never, SCOPE, CAL, SUN, ELIGIBLE, 1)).toBe(0);
  });

  it('a colleague who worked only at 21:00 local counts as active and receives the rows', async () => {
    const c = timed([{ employeeId: 'mona', list: null, at: '2026-11-26T18:00:00Z' }]);
    expect(await autoMoveIdleLists(c as never, SCOPE, CAL, SUN, ELIGIBLE, 1)).toBe(1);
    expect((c.order.updateMany.mock.calls[0] as any[])[0].data.winbackListUserId).toBe('mona');
  });

  it('today’s work does not count for the last day: an attempt this morning (Sunday) leaves Thursday untouched', async () => {
    const c = timed([
      { employeeId: 'abeer', list: 'abeer', at: '2026-11-29T04:30:00Z' },
      { employeeId: 'mona', list: null, at: '2026-11-26T10:00:00Z' },
    ]);
    expect(await autoMoveIdleLists(c as never, SCOPE, CAL, SUN, ELIGIBLE, 1)).toBe(1);
  });

  it('a weekend day is skipped: Friday and Saturday work is not the shift (Thursday is)', async () => {
    const c = timed([
      { employeeId: 'abeer', list: 'abeer', at: '2026-11-27T12:00:00Z' },
      { employeeId: 'mona', list: null, at: '2026-11-28T12:00:00Z' },
    ]);
    // nobody worked Thursday → nobody is active → nothing moves; and her Friday work did not count either way
    expect(await autoMoveIdleLists(c as never, SCOPE, CAL, SUN, ELIGIBLE, 1)).toBe(0);
    const windows = (c.orderContactAttempt.findMany.mock.calls as any[]).map((x) => x[0].where.createdAt);
    expect(windows[0].gte.toISOString()).toBe('2026-11-25T21:00:00.000Z');
    expect(windows[0].lt.toISOString()).toBe('2026-11-26T21:00:00.000Z');
  });

  it('nobody active in the shift: nothing moves', async () => {
    const client = {
      order: { findMany: vi.fn(async () => [{ id: 'a1', winbackListUserId: 'abeer' }]), groupBy: vi.fn(), updateMany: vi.fn() },
      orderContactAttempt: { findMany: vi.fn(async () => []) },
      orderStatusLog: { findMany: vi.fn(async () => []) },
      orderActivity: { create: vi.fn() },
    };
    expect(await autoMoveIdleLists(client as never, SCOPE, CAL, new Date('2026-11-29T05:00:00Z'), ['abeer', 'salwa'], 1)).toBe(0);
    expect(client.order.updateMany).not.toHaveBeenCalled();
  });
});
