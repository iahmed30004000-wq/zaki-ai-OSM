import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * ج٦ — WHERE THE DAY STANDS, read only. Day 12 of the plan: روضة 18 · سلوى 22 · رشا 20 → سلوى is first and would take the prize if the day closed now. The ranking is the
 * accrual's own (`awardRank`) over the accrual's own readers, so the screen and the money cannot say two things. A person is told her own figure and the leader's NUMBER.
 */
const { db, measureMock } = vi.hoisted(() => ({
  db: {
    commissionRule: { findMany: vi.fn(), findFirst: vi.fn() },
    commissionEntry: { groupBy: vi.fn(), findMany: vi.fn(), create: vi.fn() },
    commissionSupervision: { count: vi.fn() },
    user: { findMany: vi.fn() },
    order: { aggregate: vi.fn() },
  },
  measureMock: vi.fn(),
}));
vi.mock('./db', () => ({ db }));
vi.mock('./commission-metrics', async () => ({ measure: measureMock, reachedAt: vi.fn(async () => null) }));

import { myPrizeOf, prizeStandings, teamShareOf } from './commission-standing';
import { accrueForPeriod } from './commission-period';
import { prizeWords, type MyPrize } from './commission-standing-shared';

const NOW = new Date('2026-12-12T14:00:00Z');
const rule = (over: Record<string, unknown> = {}) => ({
  id: 'prize', name: 'جائزة أعلى مؤكِّدة', storeId: 's1', appliesToRole: 'CONFIRMATION_AGENT', appliesToUserId: null, type: 'FIXED', value: 50000, metric: 'RANK_PRIZE', period: 'DAILY',
  tiers: null, minOrders: 10, productId: null, currency: 'SYP', rankTop: 1, rankMeasure: 'CONFIRMED_COUNT', rankTie: 'SPLIT',
  effectiveFrom: new Date('2026-12-01T00:00:00Z'), effectiveTo: null, isActive: true, ...over,
});
const day = (counts: Record<string, number>) => {
  db.user.findMany.mockResolvedValue(Object.keys(counts).map((id) => ({ id, name: `n-${id}`, role: 'CONFIRMATION_AGENT', commissionCurrency: null })));
  measureMock.mockImplementation(async (_tx: unknown, _m: string, scope: { userId: string }) => ({ count: counts[scope.userId] ?? 0, amount: 0, orderIds: [] }));
};

beforeEach(() => {
  vi.resetAllMocks();
  db.commissionRule.findMany.mockResolvedValue([rule()]);
});

describe('the running ranking', () => {
  it('سلوى 22 leads روضة 18 and رشا 20 — and would take the whole prize', async () => {
    day({ rawda: 18, salwa: 22, rasha: 20 });
    const [s] = await prizeStandings(db as never, { companyId: 'c1', storeId: 's1', now: NOW });
    expect(s.rows.map((r) => [r.userId, r.count, r.place, r.prizes])).toEqual([['salwa', 22, 1, 1], ['rasha', 20, 2, 0], ['rawda', 18, 3, 0]]);
    expect(s).toMatchObject({ value: 50000, currency: 'SYP', top: 1, measure: 'CONFIRMED_COUNT', tie: 'SPLIT', minOrders: 10 });
  });

  it('under the minimum nobody is ranked (no place, no prize) but everybody still shows her figure', async () => {
    day({ rawda: 9, salwa: 4 });
    const [s] = await prizeStandings(db as never, { companyId: 'c1', storeId: 's1', now: NOW });
    expect(s.rows.map((r) => [r.userId, r.count, r.place, r.prizes])).toEqual([['rawda', 9, null, 0], ['salwa', 4, null, 0]]);
  });

  it('a tie shares the place, and SPLIT shows half a prize each', async () => {
    day({ rawda: 18, salwa: 22, rasha: 22 });
    const [s] = await prizeStandings(db as never, { companyId: 'c1', storeId: 's1', now: NOW });
    expect(s.rows.map((r) => [r.userId, r.place, r.prizes])).toEqual([['rasha', 1, 0.5], ['salwa', 1, 0.5], ['rawda', 3, 0]]);
  });

  it('reads the DAY being worked (the accrual\'s own boundaries) and every person of the role', async () => {
    day({ a: 1, b: 2 });
    await prizeStandings(db as never, { companyId: 'c1', storeId: 's1', now: NOW });
    const scopes = measureMock.mock.calls.map((c) => c[2] as { start: Date; end: Date; userId: string });
    expect(scopes.map((s) => s.userId).sort()).toEqual(['a', 'b']);
    expect(scopes[0].end).toEqual(NOW);
    expect(scopes[0].start.getTime()).toBeLessThanOrEqual(NOW.getTime());
    expect(NOW.getTime() - scopes[0].start.getTime()).toBeLessThan(24 * 3600_000);
  });

  it('no prize rule in force → nothing, and nobody is measured', async () => {
    db.commissionRule.findMany.mockResolvedValue([]);
    expect(await prizeStandings(db as never, { companyId: 'c1', storeId: 's1', now: NOW })).toEqual([]);
    expect(measureMock).not.toHaveBeenCalled();
  });

  it('is read only: no entry is ever written', async () => {
    day({ rawda: 18, salwa: 22 });
    await prizeStandings(db as never, { companyId: 'c1', storeId: 's1', now: NOW });
    expect(db.commissionEntry.create).not.toHaveBeenCalled();
  });
});

describe('the screen and the money agree', () => {
  /** The same day through the accrual itself (day 12 closing now): whoever the standing says takes the prize is exactly whom the entry is written for, for the same amount. */
  it.each([
    ['one leader', { rawda: 18, salwa: 22, rasha: 20 }, 'SPLIT'],
    ['a tie, split', { rawda: 18, salwa: 22, rasha: 22 }, 'SPLIT'],
    ['a tie, all', { rawda: 18, salwa: 22, rasha: 22 }, 'ALL'],
    ['under the minimum', { rawda: 9, salwa: 4 }, 'SPLIT'],
  ])('%s', async (_why, counts, tie) => {
    day(counts);
    db.commissionRule.findMany.mockResolvedValue([rule({ rankTie: tie })]);
    const [s] = await prizeStandings(db as never, { companyId: 'c1', storeId: 's1', now: NOW });
    const shown = s.rows.filter((r) => r.prizes > 0).map((r) => [r.userId, Math.round(r.prizes * 50000 * 100) / 100]).sort();

    db.commissionEntry.findMany.mockResolvedValue([]);
    db.commissionEntry.create.mockResolvedValue({});
    const start = new Date('2026-12-12T00:00:00Z');
    await accrueForPeriod(db as never, { companyId: 'c1', storeId: 's1', span: 'DAILY', start, end: new Date('2026-12-13T00:00:00Z'), minorUnit: 2, currencyCode: 'USD' });
    const paid = db.commissionEntry.create.mock.calls.map((c) => [c[0].data.userId, c[0].data.amount]).sort();
    expect(paid).toEqual(shown);
  });
});

describe('what a person is told', () => {
  it('her own figure and the leader\'s number — never a colleague\'s name', async () => {
    day({ rawda: 18, salwa: 22, rasha: 20 });
    const [s] = await prizeStandings(db as never, { companyId: 'c1', storeId: 's1', now: NOW });
    const mine = myPrizeOf(s, 'rawda')!;
    expect(mine).toMatchObject({ count: 18, place: 3, prizes: 0, leaderCount: 22, ranked: 3 });
    expect(JSON.stringify(mine)).not.toMatch(/n-salwa|n-rasha|salwa|rasha/);
    expect(myPrizeOf(s, 'somebody-else')).toBeNull();
  });

  const base: MyPrize = { ruleId: 'r', ruleName: 'x', value: 50000, currency: null, top: 1, measure: 'CONFIRMED_COUNT', tie: 'SPLIT', minOrders: 10, count: 18, place: 3, prizes: 0, leaderCount: 22, ranked: 3 };
  it('says it in her own words', () => {
    expect(prizeWords({ ...base, count: 4, place: null })).toBe('عندك 4 — بتدخلي الترتيب من 10');
    expect(prizeWords(base)).toBe('مرتبتك 3 بـ 18 — المتصدّرة عندها 22');
    expect(prizeWords({ ...base, count: 22, place: 1, prizes: 1 })).toContain('الجائزة إلك لو انتهى اليوم هلّق');
    expect(prizeWords({ ...base, count: 22, place: 1, prizes: 0.5 })).toContain('بتقتسميها');
    expect(prizeWords({ ...base, count: 0, place: null, minOrders: null })).toBe('لسا ما في شي محسوب اليوم');
  });
});

describe('the supervisor\'s share', () => {
  it('is nothing for somebody who supervises nobody and has no percent', async () => {
    db.commissionSupervision.count.mockResolvedValue(0);
    db.commissionRule.findFirst.mockResolvedValue(null);
    expect(await teamShareOf(db as never, { companyId: 'c1', storeId: 's1', userId: 'u', now: NOW })).toBeNull();
    expect(db.commissionEntry.groupBy).not.toHaveBeenCalled();
  });

  it('adds her shares of the month per currency, never across them', async () => {
    db.commissionSupervision.count.mockResolvedValue(2);
    db.commissionRule.findFirst.mockResolvedValue({ value: 20 });
    db.commissionEntry.groupBy.mockResolvedValue([{ currencyCode: 'SYP', _sum: { amount: 21000 } }, { currencyCode: 'USD', _sum: { amount: 3.5 } }]);
    const t = await teamShareOf(db as never, { companyId: 'c1', storeId: 's1', userId: 'abeer', now: NOW });
    expect(t).toEqual({ percent: 20, members: 2, month: '2026-12', byCurrency: [{ currencyCode: 'SYP', amount: 21000 }, { currencyCode: 'USD', amount: 3.5 }] });
    const where = db.commissionEntry.groupBy.mock.calls[0][0].where;
    // Only her SHARES (they carry a source) of a supervisor's rule, never a reversed one — her own member entries are not «her share».
    expect(where).toMatchObject({ userId: 'abeer', periodMonth: '2026-12', sourceEntryId: { not: null }, rule: { is: { type: 'TEAM_PERCENT', storeId: 's1' } }, status: { in: ['ACCRUED', 'PAYABLE', 'PAID'] } });
  });
});
