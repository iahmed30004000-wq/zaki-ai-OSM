import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * A COMMISSION RULE'S OWN CURRENCY (ج١ of the commission plan, docs/agents/commission/PLAN.md): «٥٠٠ ليرة سورية للطلب» while the store runs in USD. The entry is written in the rule's currency,
 * rounded by THAT currency's decimals, never converted; a rule with no currency is exactly what it was.
 */
const { db } = vi.hoisted(() => ({
  db: {
    order: { findFirst: vi.fn(), findMany: vi.fn(), count: vi.fn() },
    commissionRule: { findMany: vi.fn() },
    commissionEntry: { findFirst: vi.fn(), create: vi.fn() },
    user: { findMany: vi.fn(), findFirst: vi.fn() },
    orderItem: { findMany: vi.fn() },
  },
}));
vi.mock('./db', () => ({ db }));

import { accrueForOrder } from './commission';
import { accrueForPeriod } from './commission-period';
import { entryCurrencyOf, minorUnitOfEntry, ruleCurrencyProblem } from './commission-rules';

describe('the helpers', () => {
  it('the entry currency is the rule’s, else the person’s, else the fallback — the old order with the rule put first', () => {
    expect(entryCurrencyOf('SYP', 'JOD', 'USD')).toBe('SYP');
    expect(entryCurrencyOf(null, 'JOD', 'USD')).toBe('JOD');
    expect(entryCurrencyOf(undefined, null, 'USD')).toBe('USD');
    expect(entryCurrencyOf('  ', '', 'USD')).toBe('USD');
  });

  it('rounds by the entry currency’s own decimals, the store’s only for a code the list does not know', () => {
    expect(minorUnitOfEntry('JOD', 2)).toBe(3);
    expect(minorUnitOfEntry('USD', 3)).toBe(2);
    // the fallback currency keeps the store's own (owner-edited) decimals — a rule with no currency rounds as it always did
    expect(minorUnitOfEntry('USD', 3, 'USD')).toBe(3);
    expect(minorUnitOfEntry('JOD', 2, 'JOD')).toBe(2);
    expect(minorUnitOfEntry('JOD', 2, 'USD')).toBe(3);
    expect(minorUnitOfEntry('XYZ', 2)).toBe(2);
  });

  it('a currency of its own is refused where a conversion would hide: a percentage, per-order bands on the sale, a code the list does not know', () => {
    expect(ruleCurrencyProblem({ currency: null, type: 'PERCENT' })).toBeNull();
    expect(ruleCurrencyProblem({ currency: 'SYP', type: 'PER_ORDER' })).toBeNull();
    expect(ruleCurrencyProblem({ currency: 'SYP', type: 'FIXED', metric: 'CONFIRMED_COUNT', period: 'DAILY', tiers: [{ from: 1, to: null, value: 5 }] })).toBeNull();
    expect(ruleCurrencyProblem({ currency: 'SYP', type: 'PERCENT' })).toMatch(/النسبة/);
    expect(ruleCurrencyProblem({ currency: 'SYP', type: 'PER_ORDER', tiers: [{ from: 0, to: 100, value: 1 }] })).toMatch(/شرائح/);
    expect(ruleCurrencyProblem({ currency: 'XYZ', type: 'FIXED' })).toMatch(/غير معروفة/);
  });
});

describe('a delivered order', () => {
  const delivered = (over: Record<string, unknown> = {}) => ({
    id: 'o1', storeId: 's1', shippingStatus: 'DELIVERED', deliveredAt: new Date('2026-12-10'), currency: 'USD',
    totalAmount: 100, deliveryFee: 0, priceIncludesDelivery: false,
    moderatorId: null, claimedById: 'u1', confirmedById: 'u1',
    moderator: null, confirmer: { id: 'u1', role: 'CONFIRMATION_AGENT', commissionCurrency: null }, ...over,
  });
  const rule = (over: Record<string, unknown> = {}) => ({
    id: 'r1', appliesToRole: 'CONFIRMATION_AGENT', appliesToUserId: null, type: 'PER_ORDER', value: 500, effectiveFrom: new Date('2026-01-01'), effectiveTo: null, isActive: true, metric: 'ORDER_DELIVERED', period: 'PER_ORDER', ...over,
  });
  beforeEach(() => {
    vi.resetAllMocks();
    db.commissionEntry.findFirst.mockResolvedValue(null);
    db.commissionEntry.create.mockImplementation(async ({ data }: { data: unknown }) => ({ id: 'e1', ...(data as object) }));
  });

  it('500 SYP per order in a USD store: the entry is 500 SYP — not 500 USD, not converted', async () => {
    db.order.findFirst.mockResolvedValue(delivered());
    db.commissionRule.findMany.mockResolvedValue([rule({ currency: 'SYP' })]);
    await accrueForOrder(db as never, { companyId: 'c1', orderId: 'o1', minorUnit: 2 });
    expect(db.commissionEntry.create.mock.calls[0][0].data).toMatchObject({ amount: 500, currencyCode: 'SYP' });
  });

  it('a rule with no currency is what it was: the order’s currency when the person has none, the person’s when they have one', async () => {
    db.order.findFirst.mockResolvedValue(delivered());
    db.commissionRule.findMany.mockResolvedValue([rule({ value: 2 })]);
    await accrueForOrder(db as never, { companyId: 'c1', orderId: 'o1', minorUnit: 2 });
    expect(db.commissionEntry.create.mock.calls[0][0].data).toMatchObject({ amount: 2, currencyCode: 'USD' });
    db.commissionEntry.create.mockClear();
    db.order.findFirst.mockResolvedValue(delivered({ confirmer: { id: 'u1', role: 'CONFIRMATION_AGENT', commissionCurrency: 'JOD' } }));
    await accrueForOrder(db as never, { companyId: 'c1', orderId: 'o1', minorUnit: 2 });
    expect(db.commissionEntry.create.mock.calls[0][0].data).toMatchObject({ currencyCode: 'JOD' });
  });

  it('the amount is rounded by the ENTRY currency: 3 decimals in JOD even in a 2-decimal store', async () => {
    db.order.findFirst.mockResolvedValue(delivered());
    db.commissionRule.findMany.mockResolvedValue([rule({ currency: 'JOD', type: 'FIXED', value: 1.2345 })]);
    await accrueForOrder(db as never, { companyId: 'c1', orderId: 'o1', minorUnit: 2 });
    expect(db.commissionEntry.create.mock.calls[0][0].data).toMatchObject({ amount: 1.235, currencyCode: 'JOD' });
  });
});

describe('a closed span', () => {
  const span = { start: new Date('2026-12-09T00:00:00'), end: new Date('2026-12-10T00:00:00') };
  beforeEach(() => {
    vi.resetAllMocks();
    db.user.findMany.mockResolvedValue([{ id: 'u1', role: 'CONFIRMATION_AGENT', commissionCurrency: null }]);
    db.commissionEntry.findFirst.mockResolvedValue(null);
    db.commissionEntry.create.mockResolvedValue({});
    db.order.findMany.mockResolvedValue(Array.from({ length: 20 }, (_, i) => ({ id: `o${i}`, totalAmount: 12, deliveryFee: 2 })));
    db.order.count.mockResolvedValue(20);
    db.orderItem.findMany.mockResolvedValue([]);
  });
  const rule = (over: Record<string, unknown> = {}) => ({
    id: 'r1', storeId: 's1', appliesToRole: 'CONFIRMATION_AGENT', appliesToUserId: null, type: 'PER_ORDER', value: 500, metric: 'CONFIRMED_COUNT', period: 'DAILY', tiers: null,
    minOrders: null, productId: null, effectiveFrom: new Date('2026-01-01'), effectiveTo: null, isActive: true, ...over,
  });

  it('the entry is written in the rule’s currency (20 × 500 SYP in a USD store), and in the store’s when the rule names none', async () => {
    db.commissionRule.findMany.mockResolvedValue([rule({ currency: 'SYP' })]);
    await accrueForPeriod(db as never, { companyId: 'c1', storeId: 's1', span: 'DAILY', ...span, minorUnit: 2, currencyCode: 'USD' });
    expect(db.commissionEntry.create.mock.calls[0][0].data).toMatchObject({ amount: 10000, currencyCode: 'SYP' });
    db.commissionEntry.create.mockClear();
    db.commissionRule.findMany.mockResolvedValue([rule()]);
    await accrueForPeriod(db as never, { companyId: 'c1', storeId: 's1', span: 'DAILY', ...span, minorUnit: 2, currencyCode: 'USD' });
    expect(db.commissionEntry.create.mock.calls[0][0].data).toMatchObject({ amount: 10000, currencyCode: 'USD' });
  });
});
