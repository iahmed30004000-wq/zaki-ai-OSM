import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * الجائزة اليومية (ج٥) ON THE REAL ACCRUAL: day 12 — روضة 18, سلوى 22, رشا 20 confirmed → سلوى takes 50,000. A tie of 22 / 22: SPLIT 25,000 each, ALL 50,000 each,
 * EARLIEST the one who reached 22 first. One entry per (person, rule, day); a day already ranked is not ranked again; below the minimum nobody is ranked.
 */
const { db } = vi.hoisted(() => ({
  db: {
    order: { findMany: vi.fn(), aggregate: vi.fn() },
    commissionRule: { findMany: vi.fn() },
    commissionEntry: { findMany: vi.fn(), findFirst: vi.fn(), create: vi.fn() },
    user: { findMany: vi.fn(), findFirst: vi.fn() },
  },
}));
vi.mock('./db', () => ({ db }));

import { accrueForPeriod } from './commission-period';

const DAY = { start: new Date('2026-12-12T00:00:00.000Z'), end: new Date('2026-12-13T00:00:00.000Z') };
const rule = (over: Record<string, unknown> = {}) => ({
  id: 'prize', storeId: 's1', appliesToRole: 'CONFIRMATION_AGENT', appliesToUserId: null, type: 'FIXED', value: 50000, metric: 'RANK_PRIZE', period: 'DAILY',
  tiers: null, minOrders: 10, productId: null, currency: 'SYP', rankTop: 1, rankMeasure: 'CONFIRMED_COUNT', rankTie: 'SPLIT',
  effectiveFrom: new Date('2026-12-01T00:00:00.000Z'), effectiveTo: null, isActive: true, ...over,
});
const ask = () => accrueForPeriod(db as never, { companyId: 'c1', storeId: 's1', span: 'DAILY', ...DAY, minorUnit: 2, currencyCode: 'USD' });

/** What each person confirmed that day (ids o<user>-<n>). */
function day(counts: Record<string, number>) {
  db.user.findMany.mockResolvedValue(Object.keys(counts).map((id) => ({ id, role: 'CONFIRMATION_AGENT', commissionCurrency: null })));
  db.order.findMany.mockImplementation(async (args: { where: { AND: Record<string, unknown>[] } }) => {
    const who = args.where.AND.map((w) => w.confirmedById).find(Boolean) as string;
    return Array.from({ length: counts[who] ?? 0 }, (_, i) => ({ id: `${who}-${i}`, totalAmount: 10, deliveryFee: 0 }));
  });
}
const paid = () => db.commissionEntry.create.mock.calls.map((c) => [c[0].data.userId, c[0].data.amount]);

beforeEach(() => {
  vi.resetAllMocks();
  db.commissionRule.findMany.mockResolvedValue([rule()]);
  db.commissionEntry.findMany.mockResolvedValue([]);
  db.commissionEntry.create.mockResolvedValue({});
});

describe('the daily prize', () => {
  it('سلوى 22 beats رشا 20 and روضة 18: she takes 50,000, as a period entry of that day', async () => {
    day({ rawda: 18, salwa: 22, rasha: 20 });
    const r = await ask();
    expect(r.created).toBe(1);
    expect(paid()).toEqual([['salwa', 50000]]);
    expect(db.commissionEntry.create.mock.calls[0][0].data).toMatchObject({
      orderId: null, ruleId: 'prize', status: 'ACCRUED', currencyCode: 'SYP', periodStart: DAY.start, periodEnd: DAY.end, counted: 22, tierLabel: 'المرتبة 1',
    });
    // A period entry: it carries no source (it is nobody's share), so the ledger treats it as any other period entry.
    expect(db.commissionEntry.create.mock.calls[0][0].data.sourceEntryId).toBeUndefined();
  });

  it('a tie of 22 / 22: SPLIT 25,000 each', async () => {
    day({ rawda: 18, salwa: 22, rasha: 22 });
    await ask();
    expect(paid().sort()).toEqual([['rasha', 25000], ['salwa', 25000]]);
  });

  it('a tie of 22 / 22: ALL pays 50,000 to both', async () => {
    db.commissionRule.findMany.mockResolvedValue([rule({ rankTie: 'ALL' })]);
    day({ rawda: 18, salwa: 22, rasha: 22 });
    await ask();
    expect(paid().sort()).toEqual([['rasha', 50000], ['salwa', 50000]]);
  });

  it('a tie of 22 / 22: EARLIEST pays whoever reached 22 first', async () => {
    db.commissionRule.findMany.mockResolvedValue([rule({ rankTie: 'EARLIEST' })]);
    day({ rawda: 18, salwa: 22, rasha: 22 });
    db.order.aggregate.mockImplementation(async (args: { where: { id: { in: string[] } } }) => ({
      _max: { confirmedAt: new Date(args.where.id.in[0].startsWith('rasha') ? '2026-12-12T15:00:00Z' : '2026-12-12T17:00:00Z') },
    }));
    await ask();
    expect(paid()).toEqual([['rasha', 50000]]);
    // The time is read only for the people a tie must separate.
    expect(db.order.aggregate).toHaveBeenCalledTimes(2);
  });

  it('nobody reached the minimum of 10: nobody is paid, and the day says so', async () => {
    day({ rawda: 9, salwa: 4 });
    const r = await ask();
    expect(r.created).toBe(0);
    expect(r.skipped.NO_ONE_RANKED).toBe(1);
  });

  it('the minimum is the rule\'s own number', async () => {
    db.commissionRule.findMany.mockResolvedValue([rule({ minOrders: 5 })]);
    day({ rawda: 9, salwa: 4 });
    await ask();
    expect(paid()).toEqual([['rawda', 50000]]);
  });

  it('three places pay three girls, each the whole prize', async () => {
    db.commissionRule.findMany.mockResolvedValue([rule({ rankTop: 3, minOrders: 0 })]);
    day({ a: 30, b: 20, c: 10, d: 5 });
    await ask();
    expect(paid()).toEqual([['a', 50000], ['b', 50000], ['c', 50000]]);
    expect(db.commissionEntry.create.mock.calls.map((c) => c[0].data.tierLabel)).toEqual(['المرتبة 1', 'المرتبة 2', 'المرتبة 3']);
  });

  it('the day already ranked is not ranked again (the job runs every hour)', async () => {
    db.commissionEntry.findMany.mockResolvedValue([{ userId: 'salwa' }]);
    day({ rawda: 18, salwa: 22 });
    const r = await ask();
    expect(r.created).toBe(0);
    expect(r.skipped.ALREADY_ACCRUED).toBe(1);
    // A day already paid costs one read, not a recount of the whole team.
    expect(db.order.findMany).not.toHaveBeenCalled();
  });

  it('SPLIT shares the pool in whole minor units of the entry\'s currency (3 tied for a prize of 100 in a 2-decimal currency)', async () => {
    db.commissionRule.findMany.mockResolvedValue([rule({ value: 100, currency: 'USD', minOrders: 0 })]);
    day({ a: 5, b: 5, c: 5 });
    await ask();
    // Exactly the prize: the extra minor unit goes to the first by id, never 3 × 33.33 = 99.99.
    expect(paid()).toEqual([['a', 33.34], ['b', 33.33], ['c', 33.33]]);
    expect(paid().reduce((s, [, n]) => s + (n as number), 0)).toBeCloseTo(100, 10);
  });

  it('a prize row with no places (not writable at the door) pays nothing', async () => {
    db.commissionRule.findMany.mockResolvedValue([rule({ rankTop: null })]);
    day({ salwa: 22 });
    const r = await ask();
    expect(r.created).toBe(0);
    expect(r.skipped.PRIZE_WITHOUT_PLACES).toBe(1);
  });

  it('a rule without prize fields is counted as before (no ranking)', async () => {
    db.commissionRule.findMany.mockResolvedValue([rule({ rankTop: null, metric: 'CONFIRMED_COUNT', type: 'PER_ORDER', value: 100, minOrders: null })]);
    day({ salwa: 3 });
    db.commissionEntry.findFirst.mockResolvedValue(null);
    await ask();
    expect(db.commissionEntry.findMany).not.toHaveBeenCalled();
    expect(paid()).toEqual([['salwa', 300]]);
  });
});
