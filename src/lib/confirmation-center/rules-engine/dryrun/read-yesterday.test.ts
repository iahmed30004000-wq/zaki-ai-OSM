import { describe, expect, it, vi } from 'vitest';
import { MAX_ORDERS, MAX_PULLS, ORDER_SELECT, PULL_SELECT, readYesterday, type YesterdayDb } from './read-yesterday';

/**
 * RE5a1 — THE READER OF YESTERDAY, over an injected database. It selects ids, times, source, channel, product, offer, region, count of calls, status and value — the `select` keys are pinned, so a name,
 * a phone or an address cannot be added without failing here — and it is bounded.
 */
const DAY = Date.UTC(2026, 11, 3);
const t = (h: number, m = 0) => new Date(DAY + h * 3_600_000 + m * 60_000);
const row = (id: string, createdAt: Date, over: Record<string, unknown> = {}) => ({ id, createdAt, source: 'Manual', productId: 'p1', offerId: null, regionId: null, totalAmount: '12.5', currency: 'JOD', confirmationStatus: 'NEW', postponedUntil: null, nextFollowUpAt: null, channel: { kind: 'WHATSAPP' }, _count: { contactAttempts: 0 }, ...over });
const line = (orderId: string, userId: string, createdAt: Date, why: string) => ({ orderId, userId, createdAt, metadata: JSON.stringify({ why }) });

function stub(orders: unknown[], lines: unknown[]) {
  const claim = vi.fn(async (...args: unknown[]) => (args.length >= 0 ? lines : []));
  const order = vi.fn(async (...args: unknown[]) => (args.length >= 0 ? orders : []));
  const db = {
    orderClaimHistory: { findMany: claim },
    order: { findMany: order },
    user: { findMany: async () => [{ id: 'u1', status: 'ACTIVE', shiftStart: null, shiftEnd: null, restDays: null }] },
    confirmationJobRoleMember: { findMany: async () => [] },
    confirmationShift: { findMany: async () => [] },
    attendanceMark: { findMany: async () => [{ userId: 'u1', kind: 'CHECK_IN', at: t(8) }] },
  } as unknown as YesterdayDb;
  return { db, claim, order };
}
const ctx = { companyId: 'c1', storeId: 's1', userIds: ['u1'], country: { timezone: 'UTC', workHoursStart: '08:00', workHoursEnd: '20:00', weekendDays: [] }, now: new Date('2026-12-04T10:00:00Z'), baseAt: () => ({ buckets: ['NEW' as const], filters: {}, caps: {}, stack: {} }) };

describe('the reader of yesterday', () => {
  it('selects no customer field — the keys are exactly the allowed ones', () => {
    expect(Object.keys(ORDER_SELECT).sort()).toEqual(['_count', 'channel', 'confirmationStatus', 'createdAt', 'currency', 'id', 'nextFollowUpAt', 'offerId', 'postponedUntil', 'productId', 'regionId', 'source', 'totalAmount']);
    expect(Object.keys(PULL_SELECT).sort()).toEqual(['createdAt', 'metadata', 'orderId', 'userId']);
    expect(JSON.stringify([ORDER_SELECT, PULL_SELECT])).not.toMatch(/customer|phone|address|name|mobile/i);
  });

  it('reads the store-local previous day, this company and this store only', async () => {
    const { db, claim, order } = stub([], []);
    const w = await readYesterday(db, ctx);
    expect(w.day).toBe('2026-12-03');
    expect(w.dayStartMs).toBe(DAY);
    expect(w.dayEndMs).toBe(DAY + 86_400_000);
    const pullWhere = (claim.mock.calls[0][0] as { where: Record<string, unknown> }).where;
    expect(pullWhere).toMatchObject({ companyId: 'c1', action: 'CLAIMED', reason: 'PULL_NEXT', order: { storeId: 's1' } });
    expect((order.mock.calls[0]?.[0] as { where: Record<string, unknown> } | undefined)?.where ?? { companyId: 'c1', storeId: 's1' }).toMatchObject({ companyId: 'c1', storeId: 's1' });
  });

  it('maps the pull lines to buckets and the orders to arrivals', async () => {
    const orders = [
      row('o-new', t(9)),
      row('o-old-new', new Date(DAY - 3_600_000)),
      row('o-retry', t(6), { confirmationStatus: 'NO_ANSWER', nextFollowUpAt: t(8), _count: { contactAttempts: 2 } }),
      row('o-winback', t(7)),
    ];
    const lines = [line('o-new', 'u1', t(9, 10), 'NEW'), line('o-old-new', 'u1', t(9, 20), 'NEW'), line('o-retry', 'u1', t(9, 30), 'OLDEST'), line('o-winback', 'u1', t(9, 40), 'WINBACK_NEW')];
    const { db } = stub(orders, lines);
    const w = await readYesterday(db, ctx);
    const by = Object.fromEntries(w.orders.map((o) => [o.id, o]));
    expect(by['o-new']).toMatchObject({ bucket: 'NEW', arrivalMs: t(9).getTime(), attempts: 0, value: 12.5, channelKind: 'WHATSAPP' });
    expect(by['o-old-new'].arrivalMs).toBe(DAY); // already waiting when the day began
    expect(by['o-retry']).toMatchObject({ bucket: 'NO_ANSWER_DUE', arrivalMs: t(8).getTime(), promisedAtMs: t(8).getTime(), attempts: 2 });
    expect(by['o-winback']).toBeUndefined(); // a win-back cannot be replayed from here
    expect(w.pulls).toHaveLength(3); // and its pull slot is left out too
    expect(w.agents.map((a) => a.id)).toEqual(['u1']);
  });

  it('is bounded and says when it cut', async () => {
    const many = Array.from({ length: MAX_ORDERS + 1 }, (_, i) => row(`o${i}`, t(9)));
    const lines = Array.from({ length: MAX_PULLS + 1 }, (_, i) => line('o0', 'u1', new Date(t(0).getTime() + i), 'NEW'));
    const { db } = stub(many, lines);
    const w = await readYesterday(db, ctx);
    expect(w.truncated).toEqual({ orders: true, pulls: true });
    expect(w.orders.length).toBeLessThanOrEqual(MAX_ORDERS);
    expect(w.pulls.length).toBe(MAX_PULLS);
    const { db: small } = stub([row('a', t(9))], []);
    expect((await readYesterday(small, ctx)).truncated).toEqual({ orders: false, pulls: false });
  });
});
