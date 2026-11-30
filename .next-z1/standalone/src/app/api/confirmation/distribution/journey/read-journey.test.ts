import { beforeEach, describe, expect, it, vi } from 'vitest';

/** The reader joins what already exists — the order timeline, the claim history, the helper readings — and writes nothing. */
const { db, orderTimeline } = vi.hoisted(() => ({
  db: {
    order: { findUnique: vi.fn() },
    orderClaimHistory: { findMany: vi.fn() },
    callHelperReading: { findMany: vi.fn() },
    orderIssue: { findFirst: vi.fn() },
    orderContactAttempt: { findMany: vi.fn() },
    user: { findMany: vi.fn() },
  },
  orderTimeline: vi.fn(),
}));
vi.mock('@/lib/db', () => ({ db }));
vi.mock('@/lib/order-timeline', () => ({ orderTimeline }));

import { attemptsOf, readJourney } from './read';

const order = { id: 'o1', companyId: 'c1', orderNumber: 'N-1', confirmationStatus: 'NO_ANSWER', claimedById: 'u1', nextFollowUpAt: new Date('2026-12-01T09:00:00Z'), postponedUntil: null };

beforeEach(() => {
  vi.resetAllMocks();
  db.order.findUnique.mockResolvedValue({ country: { timezone: 'UTC', weekendDays: '', workHoursStart: '10:00', workHoursEnd: '22:00' } });
  orderTimeline.mockResolvedValue([{ id: 'st_1', kind: 'STATUS', at: new Date('2026-11-30T09:00:00Z'), title: 'x', detail: null, actorName: 'Agent A' }]);
  db.orderClaimHistory.findMany.mockResolvedValue([{ action: 'CLAIMED', reason: 'PULL_NEXT', userId: 'u1', createdAt: new Date('2026-11-30T09:00:00Z'), metadata: JSON.stringify({ why: 'NEW' }) }]);
  db.callHelperReading.findMany.mockResolvedValue([{ userId: 'u1', startedAt: new Date('2026-11-30T09:05:00Z'), answered: false, ringSeconds: 25, talkSeconds: 0 }]);
  db.orderIssue.findFirst.mockResolvedValue(null);
  db.orderContactAttempt.findMany.mockResolvedValue([{ result: 'NO_ANSWER' }, { result: 'CONFIRMED' }]);
  db.user.findMany.mockResolvedValue([{ id: 'u1', name: 'Agent A' }]);
});

describe('readJourney', () => {
  it('reads every part of the order’s own journey, by this order id only', async () => {
    const j = await readJourney(order);
    expect(orderTimeline).toHaveBeenCalledWith(db, 'o1');
    for (const read of [db.orderClaimHistory.findMany, db.callHelperReading.findMany, db.orderIssue.findFirst, db.orderContactAttempt.findMany]) {
      expect(read.mock.calls[0][0].where.orderId).toBe('o1');
    }
    expect(j.events).toHaveLength(1);
    expect(j.holder).toEqual({ id: 'u1', name: 'Agent A' });
    expect(j.why).toMatchObject({ kind: 'RULE' });
  });
  it('shows each helper reading with its ring and talk seconds', async () => {
    const j = await readJourney(order);
    expect(j.readings).toEqual([{ startedAt: '2026-11-30T09:05:00.000Z', answered: false, ringSeconds: 25, talkSeconds: 0, words: 'ما رد — رنّ 25 ث', by: 'Agent A' }]);
  });
  it('counts the no-answer lines for the next attempt (plan off: the base limit)', async () => {
    const j = await readJourney(order);
    expect(j.upcoming).toMatchObject({ attempt: { n: 2, of: 3 }, words: expect.stringContaining('عند Agent A') });
  });
  it('writes nothing: the reader has no write on any model it touches', async () => {
    await readJourney(order);
    for (const model of Object.values(db)) for (const fn of Object.keys(model)) expect(fn).toMatch(/^find/);
  });
});

describe('attemptsOf — the timeline’s own count', () => {
  it('reads «محاولة N من L» back from the counted lines (the plan’s limit for this order)', () => {
    const ev = [
      { kind: 'CONTACT', title: 'محاولة 1 من 5 عبر هاتف — لم يرد' },
      { kind: 'CONTACT', title: 'ضغطة ما انحسبت محاولة عبر هاتف — لم يرد' },
      { kind: 'CONTACT', title: 'محاولة 2 من 5 عبر هاتف — لم يرد' },
      { kind: 'NOTE', title: 'محاولة 4 من 9' },
    ];
    expect(attemptsOf(ev, 3)).toEqual({ counted: 2, limit: 5 });
  });
  it('with no numbered line (plan off) it is the plain count under the base limit', () => {
    expect(attemptsOf([{ kind: 'CONTACT', title: 'محاولة اتصال 1 عبر هاتف — لم يرد' }], 1)).toEqual({ counted: 1, limit: 3 });
  });
});
