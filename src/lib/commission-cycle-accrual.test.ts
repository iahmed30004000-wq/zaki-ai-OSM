import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * «كل طلب مسلَّم» PAID WHEN A «كل N يوم» SPAN CLOSES (ج٢): 120 delivered × 500 SYP = 60,000 SYP — once, after the span matured, never early, never twice, and
 * only by a rule that was in force for the whole span.
 */
const { db } = vi.hoisted(() => ({
  db: {
    order: { findMany: vi.fn(), count: vi.fn() },
    commissionRule: { findMany: vi.fn() },
    commissionEntry: { findFirst: vi.fn(), create: vi.fn() },
    user: { findMany: vi.fn(), findFirst: vi.fn() },
    orderItem: { findMany: vi.fn() },
  },
}));
vi.mock('./db', () => ({ db }));

import { accrueForCycles } from './commission-period';
import { isPerOrderRule } from './commission';

const rule = (over: Record<string, unknown> = {}) => ({
  id: 'r1', storeId: 's1', appliesToRole: 'CONFIRMATION_AGENT', appliesToUserId: null, type: 'PER_ORDER', value: 500, metric: 'ORDER_DELIVERED',
  period: 'EVERY_N_DAYS', periodDays: 14, periodAnchor: new Date('2026-12-12T00:00:00.000Z'), settleLagDays: 10, currency: 'SYP', tiers: null,
  minOrders: null, productId: null, effectiveFrom: new Date('2026-12-01T00:00:00.000Z'), effectiveTo: null, isActive: true, ...over,
});
const ask = (now: string) => accrueForCycles(db as never, { companyId: 'c1', storeId: 's1', timeZone: 'Asia/Damascus', now: new Date(now), minorUnit: 2, currencyCode: 'USD' });

beforeEach(() => {
  vi.resetAllMocks();
  db.user.findMany.mockResolvedValue([{ id: 'u1', role: 'CONFIRMATION_AGENT', commissionCurrency: null }]);
  db.commissionEntry.findFirst.mockResolvedValue(null);
  db.commissionEntry.create.mockResolvedValue({});
  db.order.findMany.mockResolvedValue(Array.from({ length: 120 }, (_, i) => ({ id: `o${i}`, totalAmount: 12, deliveryFee: 2 })));
  db.order.count.mockResolvedValue(120);
  db.orderItem.findMany.mockResolvedValue([]);
  db.commissionRule.findMany.mockResolvedValue([rule()]);
});

describe('a «كل N يوم» rule', () => {
  it('is not a per-order rule: nothing is paid at delivery for it', () => {
    expect(isPerOrderRule({ metric: 'ORDER_DELIVERED', period: 'EVERY_N_DAYS' })).toBe(false);
  });

  it('pays 120 delivered × 500 SYP once its span has matured, in the rule’s currency, carrying the span', async () => {
    const r = await ask('2027-01-05T12:00:00Z');
    expect(r.created).toBe(1);
    expect(db.commissionEntry.create.mock.calls[0][0].data).toMatchObject({
      amount: 60000, currencyCode: 'SYP', userId: 'u1', counted: 120, orderId: null,
      periodStart: new Date('2026-12-11T21:00:00.000Z'), periodEnd: new Date('2026-12-25T21:00:00.000Z'),
    });
  });

  it('pays nothing early — not while the span is running, not inside the wait', async () => {
    for (const now of ['2026-12-20T12:00:00Z', '2026-12-30T12:00:00Z', '2027-01-04T12:00:00Z']) {
      expect((await ask(now)).created, now).toBe(0);
    }
    expect(db.commissionEntry.create).not.toHaveBeenCalled();
  });

  it('never twice: the span already paid is skipped', async () => {
    db.commissionEntry.findFirst.mockResolvedValue({ id: 'e1' });
    const r = await ask('2027-01-05T12:00:00Z');
    expect(r.created).toBe(0);
    expect(r.skipped.ALREADY_ACCRUED).toBe(1);
    expect(db.commissionEntry.findFirst.mock.calls[0][0].where).toMatchObject({ ruleId: 'r1', periodStart: new Date('2026-12-11T21:00:00.000Z') });
  });

  it('a rule that began inside the span did not govern all of it, and is not applied to it', async () => {
    db.commissionRule.findMany.mockResolvedValue([rule({ effectiveFrom: new Date('2026-12-15T00:00:00.000Z') })]);
    const r = await ask('2027-01-05T12:00:00Z');
    expect(r.created).toBe(0);
    expect(r.skipped.RULE_NOT_IN_FORCE_ALL_SPAN).toBe(1);
  });

  it('a rule that starts on the span’s first day IS applied to it (the day, not the hour)', async () => {
    db.commissionRule.findMany.mockResolvedValue([rule({ effectiveFrom: new Date('2026-12-12T00:00:00.000Z') })]);
    expect((await ask('2027-01-05T12:00:00Z')).created).toBe(1);
  });

  it('an ENDED rule (switched off, with its last day) still gets the span it covered once that span matures', async () => {
    db.commissionRule.findMany.mockResolvedValue([rule({ isActive: false, effectiveTo: new Date('2026-12-25T00:00:00.000Z') })]);
    expect((await ask('2027-01-05T12:00:00Z')).created).toBe(1);
    expect(JSON.stringify(db.commissionRule.findMany.mock.calls[0][0].where)).toContain('effectiveTo');
  });

  it('a job that was down a few days still pays the span it missed, and the one after it', async () => {
    // On 19/1 span 1 (26/12–9/1) has matured on 19/1; span 0 matured on 5/1 and was never run.
    const r = await ask('2027-01-19T12:00:00Z');
    expect(r.created).toBe(2);
  });

  it('a rule that ended inside the span likewise', async () => {
    db.commissionRule.findMany.mockResolvedValue([rule({ effectiveTo: new Date('2026-12-20T00:00:00.000Z') })]);
    expect((await ask('2027-01-05T12:00:00Z')).created).toBe(0);
  });

  it('with its own days and wait: 7 days from the same anchor and no wait pays its first span on the day it ends', async () => {
    db.commissionRule.findMany.mockResolvedValue([rule({ periodDays: 7, settleLagDays: 0 })]);
    expect((await ask('2026-12-19T12:00:00Z')).created).toBe(1);
    expect(db.commissionEntry.create.mock.calls[0][0].data.periodEnd).toEqual(new Date('2026-12-18T21:00:00.000Z'));
  });

  it('only «كل N يوم» rules are read', async () => {
    await ask('2027-01-05T12:00:00Z');
    expect(db.commissionRule.findMany.mock.calls[0][0].where).toMatchObject({ period: 'EVERY_N_DAYS', storeId: 's1' });
  });
});
