import { describe, expect, it, vi } from 'vitest';

/**
 * HER DAY, AND HERS ALONE. Every query is bound to the one person asking; the rate is counted over today's pulls (it cannot pass 100%); «ليش وصلني» names
 * nobody; and the third cap counts the very lines the pull's pace counts.
 */

vi.mock('../confirmation-center/store-settings', () => ({
  readStoreCenter: vi.fn(async () => ({ doc: null, unreadable: false })),
  centerAt: () => ({ rule: { mode: 'RULES', manualSubMode: 'SUPERVISOR_ASSIGNS', forced: { noAnswer: { slotMinutes: 60 }, winback: null } } }),
}));
vi.mock('../confirmation-center/turn-seats', () => ({
  readSeats: vi.fn(async () => [{ turn: 1, userId: 'me', takesWinback: true, noAnswerHour: '18:00', winbackHour: null }]),
}));
vi.mock('../employee-numbers', () => ({ pullPaceOf: vi.fn(async () => ({ value: 40 })) }));
vi.mock('../confirmation-rule-settings', async (original) => ({
  ...(await original<typeof import('../confirmation-rule-settings')>()),
  confirmationRuleOnce: () => async () => ({}),
}));

import { herHourOf, readMyDay, storeDayOf, whyWords } from './my-day';

type Args = { where?: Record<string, unknown> };

function fakeClient() {
  const asked: { table: string; where: Record<string, unknown> }[] = [];
  const note = (table: string, args: Args) => asked.push({ table, where: args.where ?? {} });
  const client = {
    attendanceMark: { findMany: async (a: Args) => (note('attendance', a), [{ kind: 'CHECK_IN', at: new Date('2026-11-30T07:05:00Z') }]) },
    user: { findFirst: async (a: Args) => (note('user', a), { shiftStart: '10:00', shiftEnd: '18:00', restDays: null }) },
    orderClaimHistory: {
      count: async (a: Args) => (note('pace', a), 7),
      findMany: async (a: Args & { distinct?: string[] }) => {
        if (a.distinct) {
          note('why', a);
          return [{ orderId: 'h1', action: 'CLAIMED', reason: 'PULL_NEXT', metadata: JSON.stringify({ why: 'RETRY_DUE', forced: true }) }];
        }
        note('pulls', a);
        // «p1» was pulled twice today: one order.
        return [{ orderId: 'p1' }, { orderId: 'p2' }, { orderId: 'p1' }, { orderId: 'p3' }, { orderId: 'p4' }];
      },
    },
    order: {
      findMany: async (a: Args & { select: Record<string, unknown> }) => {
        if (a.select.replaces) {
          note('held', a);
          return [
            { id: 'h1', winbackListAt: null, replaces: null },
            { id: 'h2', winbackListAt: null, replaces: { confirmationStatus: 'CANCELLED' } },
            { id: 'h3', winbackListAt: null, replaces: { confirmationStatus: 'CONFIRMED' } },
            { id: 'h4', winbackListAt: new Date(), replaces: null },
          ];
        }
        note('confirmed', a);
        // Three confirmations today, one of them («old») on an order she pulled on another day.
        return [{ id: 'p1' }, { id: 'p2' }, { id: 'old' }];
      },
      count: async (a: Args) => (note('list', a), 5),
    },
    orderContactAttempt: { findMany: async (a: Args) => (note('calls', a), [{ orderId: 'p3' }, { orderId: 'p3' }, { orderId: 'p4' }]) },
    orderStatusLog: {
      findMany: async (a: Args) => (
        note('moves', a),
        [
          { orderId: 'p3', newValue: 'POSTPONED' },
          { orderId: 'p4', newValue: 'FOLLOW_UP_REQUIRED' },
          { orderId: 'p4', newValue: 'REJECTED' },
        ]
      ),
    },
  };
  return { client: client as unknown as Parameters<typeof readMyDay>[0], asked };
}

const ASK = {
  companyId: 'co',
  storeId: 'st',
  userId: 'me',
  mayPull: true,
  country: { timezone: 'Asia/Damascus', workHoursStart: '09:00', workHoursEnd: '17:00', weekendDays: [5] },
  now: new Date('2026-11-30T12:00:00Z'),
};

describe('«أرقامي اليوم»', () => {
  it('counts orders once, and the rate over today’s pulls only', async () => {
    const day = await readMyDay(fakeClient().client, ASK);
    expect(day.today).toEqual({ pulled: 4, confirmed: 3, confirmedOfPulled: 2, noAnswer: 2, postponed: 2, cancelled: 1, rate: 50 });
  });

  it('EVERY QUERY IS HERS: each one names her, or the orders in her hands — never a colleague, never the whole store', async () => {
    const { client, asked } = fakeClient();
    await readMyDay(client, ASK);
    const text = (w: unknown) => JSON.stringify(w);
    for (const q of asked) {
      const bound = q.table === 'why' ? text(q.where).includes('"in":["h1","h2","h3","h4"]') : text(q.where).includes('"me"');
      expect(bound, q.table).toBe(true);
    }
    expect(asked.map((q) => q.table).sort()).toEqual(['attendance', 'calls', 'confirmed', 'held', 'list', 'moves', 'pace', 'pulls', 'user', 'why']);
  });

  it('the third cap: her pulls of the rolling hour against her pace — the pull’s own history lines', async () => {
    const { client, asked } = fakeClient();
    const day = await readMyDay(client, ASK);
    expect(day.pace).toEqual({ used: 7, perHour: 40, windowMinutes: 60 });
    const pace = asked.find((q) => q.table === 'pace')!.where as { userId: string; action: string; reason: string; createdAt: { gt: Date } };
    expect(pace).toMatchObject({ userId: 'me', action: 'CLAIMED', reason: 'PULL_NEXT' });
    expect(ASK.now.getTime() - pace.createdAt.gt.getTime()).toBe(60 * 60_000);
  });

  it('somebody who does not pull is told no pace, and none is read', async () => {
    const { client, asked } = fakeClient();
    const day = await readMyDay(client, { ...ASK, mayPull: false });
    expect(day.pace).toBeNull();
    expect(asked.some((q) => q.table === 'pace')).toBe(false);
  });
});

describe('her header and her hand', () => {
  it('attendance, her own work hours, her seat’s own no-answer hour, and no win-back rotation', async () => {
    const day = await readMyDay(fakeClient().client, ASK);
    expect(day.attendance).toEqual({ state: 'IN', since: '2026-11-30T07:05:00.000Z' });
    expect(day.workHours).toEqual({ from: '10:00', to: '18:00', restToday: false });
    expect(day.noAnswerHour).toEqual({ kind: 'OWN', from: '18:00', to: '19:00' });
    expect(day.winbackHour).toEqual({ kind: 'NONE' });
  });

  it('a win-back is the bulk run’s order or an offer on a cancelled one — never the replacement of a confirmed parcel', async () => {
    const day = await readMyDay(fakeClient().client, ASK);
    expect(day.winbackOrderIds).toEqual(['h2', 'h4']);
    expect(day.winbackListCount).toBe(5);
    expect(day.why).toEqual({ h1: 'سحبتيه: محاولة «لا رد» حان موعدها — بساعتك الإجبارية' });
  });

  it('a rotation with no hour of her own is «حسب الدور», never a time the screen made up', () => {
    expect(herHourOf({ slotMinutes: 60 }, null)).toEqual({ kind: 'BY_TURN' });
    expect(herHourOf(null, '18:00')).toEqual({ kind: 'NONE' });
  });

  it('«ليش وصلني» says how, never who', () => {
    expect(whyWords({ action: 'TRANSFERRED', reason: 'x', metadata: JSON.stringify({ performedBy: 'زميلة' }) })).toBe('انحوّل إلك');
    expect(whyWords({ action: 'CLAIMED', reason: 'MANUAL_CLAIM', metadata: null })).toBe('استلمتيه بإيدك');
    expect(whyWords({ action: 'CLAIMED', reason: 'PULL_NEXT', metadata: '{"why":"SOMETHING_NEW"}' })).toBe('سحبتيه من الطابور');
    expect(whyWords({ action: 'CLAIMED', reason: 'PULL_NEXT', metadata: 'not json' })).toBe('سحبتيه من الطابور');
    expect(whyWords({ action: 'RELEASED', reason: null, metadata: null })).toBeNull();
  });

  it('«today» is the store’s day', () => {
    const day = storeDayOf(new Date('2026-11-29T22:30:00Z'), 'Asia/Damascus');
    expect(day.from.toISOString()).toBe('2026-11-29T21:00:00.000Z');
    expect(day.to.toISOString()).toBe('2026-11-30T21:00:00.000Z');
    expect(day.weekday).toBe(1);
  });
});
