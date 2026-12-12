import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * A RETURNED ORDER TAKES ITS SHARE OUT OF THE PERIOD ENTRY (CM-P1).
 *
 * The worked case (owner's numbers): a girl delivered 22 orders on the day, at 500 each — her period entry was written for 11,000. One of the 22 comes back.
 * Before: the entry stayed at 11,000, payable. After: 11,000 is reversed (a negative row — the original is never changed) and a replacement for 21 × 500 = 10,500 takes
 * its place. The only order counted comes back → the reversal alone. A PAID entry is never touched.
 */

const tx = {
  order: { findFirst: vi.fn(), findMany: vi.fn(), count: vi.fn() },
  commissionEntry: { findMany: vi.fn(), findUnique: vi.fn(), create: vi.fn() },
  store: { findUnique: vi.fn() },
  country: { findUnique: vi.fn() },
  user: { findMany: vi.fn() },
  orderItem: { findMany: vi.fn() },
};

import { correctPeriodEntriesForOrder } from './commission-period-correction';

const DAY = { start: new Date('2026-12-10T00:00:00'), end: new Date('2026-12-11T00:00:00') };

const rule = (over: Record<string, unknown> = {}) => ({
  id: 'r1', storeId: 's1', appliesToRole: 'CONFIRMATION_AGENT', appliesToUserId: null, type: 'PER_ORDER', value: 500, metric: 'ORDER_DELIVERED',
  period: 'DAILY', tiers: null, minOrders: null, productId: null, currency: null, gateMinRate: null, ...over,
});
const entry = (over: Record<string, unknown> = {}) => ({
  id: 'e1', companyId: 'c1', orderId: null, userId: 'u1', role: 'CONFIRMATION_AGENT', ruleId: 'r1', amount: 11000, currencyCode: 'SYP', status: 'ACCRUED', payoutId: null,
  periodStart: DAY.start, periodEnd: DAY.end, counted: 22, tierLabel: null, rule: rule(), ...over,
});
/** N delivered orders left in the span, each worth 1,000 (the amount is not what a PER_ORDER rule reads). */
const delivered = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `o${i}`, totalAmount: 1000, deliveryFee: 0 }));

const run = (over: Record<string, unknown> = {}) =>
  correctPeriodEntriesForOrder(tx as never, { companyId: 'c1', orderId: 'ret', reason: 'مرتجع مستلم', ...over });

beforeEach(() => {
  vi.resetAllMocks();
  tx.order.findFirst.mockResolvedValue({ storeId: 's1', confirmedById: 'u1', moderatorId: null, deliveredAt: new Date('2026-12-10T15:00:00'), confirmedAt: new Date('2026-12-09T12:00:00'), items: [] });
  tx.commissionEntry.findMany.mockResolvedValue([entry()]);
  tx.commissionEntry.findUnique.mockResolvedValue(null);
  tx.commissionEntry.create.mockResolvedValue({});
  tx.store.findUnique.mockResolvedValue({ countryId: 'sy' });
  tx.country.findUnique.mockResolvedValue({ minorUnit: 0, currencyCode: 'SYP' });
  tx.user.findMany.mockResolvedValue([{ id: 'u1', commissionCurrency: null }]);
  tx.order.findMany.mockResolvedValue(delivered(21));
  tx.order.count.mockResolvedValue(21);
  tx.orderItem.findMany.mockResolvedValue([]);
});

const written = () => tx.commissionEntry.create.mock.calls.map((c) => c[0].data);

describe('a returned order and the period entry that counted it', () => {
  it('22 orders × 500 = 11,000 → one comes back → 21 × 500 = 10,500: the 11,000 is reversed, a replacement for 10,500 takes its place', async () => {
    const r = await run();
    expect(r).toMatchObject({ reversed: 1, replaced: 1, kept: 0 });
    const [reversal, replacement] = written();
    expect(reversal).toMatchObject({ amount: -11000, status: 'REVERSED', reversalOfId: 'e1', ruleId: 'r1', userId: 'u1', currencyCode: 'SYP', periodStart: DAY.start, periodEnd: DAY.end });
    expect(replacement).toMatchObject({ amount: 10500, status: 'ACCRUED', replacesEntryId: 'e1', counted: 21, periodStart: DAY.start, periodEnd: DAY.end, orderId: null, currencyCode: 'SYP' });
    // the original is never modified — only rows are added
    expect(tx.commissionEntry.create).toHaveBeenCalledTimes(2);
  });

  it('the only order counted comes back → the whole entry is reversed and nothing replaces it', async () => {
    tx.commissionEntry.findMany.mockResolvedValue([entry({ amount: 500, counted: 1 })]);
    tx.order.findMany.mockResolvedValue([]);
    tx.order.count.mockResolvedValue(0);
    const r = await run();
    expect(r).toMatchObject({ reversed: 1, replaced: 0 });
    expect(written()).toHaveLength(1);
    expect(written()[0]).toMatchObject({ amount: -500, status: 'REVERSED', reversalOfId: 'e1' });
  });

  it('an entry already PAID — or attached to a payment — is not touched, and is counted as such', async () => {
    tx.commissionEntry.findMany.mockResolvedValue([entry({ status: 'PAID' }), entry({ id: 'e2', payoutId: 'p1' })]);
    const r = await run();
    expect(r.skipped).toEqual({ PAID_NOT_TOUCHED: 2 });
    expect(tx.commissionEntry.create).not.toHaveBeenCalled();
    expect(tx.order.findMany).not.toHaveBeenCalled();
  });

  it('an entry the order was not in is worth the same → left exactly as it is', async () => {
    tx.order.findMany.mockResolvedValue(delivered(22));
    const r = await run();
    expect(r).toMatchObject({ reversed: 0, replaced: 0, kept: 1 });
    expect(tx.commissionEntry.create).not.toHaveBeenCalled();
  });

  it('a span that is worth MORE now is never raised by a return', async () => {
    tx.order.findMany.mockResolvedValue(delivered(30));
    const r = await run();
    expect(r.skipped).toEqual({ WORTH_MORE: 1 });
    expect(tx.commissionEntry.create).not.toHaveBeenCalled();
  });

  it('a second return corrects the replacement the same way (21 → 20: 10,500 → 10,000), each time naming the one it replaces', async () => {
    tx.commissionEntry.findMany.mockResolvedValue([entry({ id: 'e1b', amount: 10500, counted: 21, replacesEntryId: 'e1' })]);
    tx.order.findMany.mockResolvedValue(delivered(20));
    await run();
    const [reversal, replacement] = written();
    expect(reversal).toMatchObject({ amount: -10500, reversalOfId: 'e1b' });
    expect(replacement).toMatchObject({ amount: 10000, replacesEntryId: 'e1b', counted: 20 });
  });

  it('twice for the same entry (a retry) writes nothing the second time', async () => {
    tx.commissionEntry.findUnique.mockResolvedValue({ id: 'already' });
    const r = await run();
    expect(r.reversed).toBe(0);
    expect(tx.commissionEntry.create).not.toHaveBeenCalled();
  });

  it('asks only for the metrics a return changes — a confirmed or sourced count, the prize and a supervisor share are not read', async () => {
    await run();
    const where = tx.commissionEntry.findMany.mock.calls[0][0].where;
    expect(where.rule.is.metric.in).toEqual(['ORDER_DELIVERED', 'DELIVERY_RATE', 'CROSS_SELL_UNITS', 'MULTI_UNIT_ORDERS']);
    expect(where.rule.is.type).toEqual({ not: 'TEAM_PERCENT' });
    expect(where.sourceEntryId).toBeNull();
    expect(where.orderId).toBeNull();
    expect(where.reversedBy).toEqual({ is: null });
    expect(where.amount).toEqual({ gt: 0 });
  });

  it('finds the span by the day it was delivered, even when the caller has just cleared it from the order', async () => {
    tx.order.findFirst.mockResolvedValue({ storeId: 's1', confirmedById: 'u1', moderatorId: null, deliveredAt: null, confirmedAt: null, items: [] });
    await run({ deliveredAt: new Date('2026-12-10T15:00:00') });
    const where = tx.commissionEntry.findMany.mock.calls[0][0].where;
    expect(where.OR).toEqual([{ periodStart: { lte: new Date('2026-12-10T15:00:00') }, periodEnd: { gt: new Date('2026-12-10T15:00:00') } }]);
  });

  it('an order nobody confirmed, or with no date at all, reads nothing', async () => {
    tx.order.findFirst.mockResolvedValue({ storeId: 's1', confirmedById: null, moderatorId: null, deliveredAt: null, confirmedAt: null, items: [] });
    expect(await run()).toMatchObject({ reversed: 0, replaced: 0, kept: 0 });
    expect(tx.commissionEntry.findMany).not.toHaveBeenCalled();
  });

  it('a different currency now is a change the return does not make — skipped and said', async () => {
    tx.commissionEntry.findMany.mockResolvedValue([entry({ currencyCode: 'USD' })]);
    const r = await run();
    expect(r.skipped).toEqual({ CURRENCY_CHANGED: 1 });
    expect(tx.commissionEntry.create).not.toHaveBeenCalled();
  });
});

describe('the sources', () => {
  const read = (f: string) => readFileSync(f, 'utf8');
  it('both doors that take a delivery back call it, inside their own transaction, after the order-level reversal', () => {
    for (const f of ['src/lib/return-receipt.ts', 'src/lib/delivery-undo.ts']) {
      const src = read(f);
      expect(src, f).toMatch(/correctPeriodEntriesForOrder\(tx,/);
      expect(src.indexOf('reverseForOrder('), f).toBeLessThan(src.indexOf('correctPeriodEntriesForOrder(tx,'));
    }
  });
  it('it writes only commission rows — no wallet, no order, no stock — and modifies none (create only)', () => {
    const src = read('src/lib/commission-period-correction.ts');
    expect(src).not.toMatch(/\.(update|updateMany|delete|deleteMany|upsert)\(/);
    expect(src).not.toMatch(/wallet|inventory|financialTransaction|recordMovement/i);
    expect(src).toMatch(/periodEarning\(/); // the arithmetic is the accrual's own, not a copy
  });
});
