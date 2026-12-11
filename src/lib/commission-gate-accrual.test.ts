import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * الحاجز (ج٣) ON THE REAL ACCRUAL: «٥٠٠ ل.س للطلب المسلَّم، بشرط نسبة تسليم أكثر من ٧٠٪» over a «كل N يوم» span. روضة 160 confirmed / 120 delivered = 75%
 * → 120 × 500 = 60,000. رشا 150 / 100 = 66.7% → nothing, and the reason is counted. Read BEFORE the span is counted, and only when the span has no entry yet.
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

const rule = (over: Record<string, unknown> = {}) => ({
  id: 'r1', storeId: 's1', appliesToRole: 'CONFIRMATION_AGENT', appliesToUserId: null, type: 'PER_ORDER', value: 500, metric: 'ORDER_DELIVERED',
  period: 'EVERY_N_DAYS', periodDays: 14, periodAnchor: new Date('2026-12-12T00:00:00.000Z'), settleLagDays: 10, currency: 'SYP', tiers: null,
  minOrders: null, productId: null, effectiveFrom: new Date('2026-12-01T00:00:00.000Z'), effectiveTo: null, isActive: true,
  gateMinRate: 70, gateInclusive: false, gateMinSample: null, gateBelowSample: 'HOLD', ...over,
});
const ask = () => accrueForCycles(db as never, { companyId: 'c1', storeId: 's1', timeZone: 'Asia/Damascus', now: new Date('2027-01-05T12:00:00Z'), minorUnit: 2, currencyCode: 'USD' });

/** The two counts the gate reads: orders she confirmed, and of those the delivered ones (the where of the second names the delivered statuses). */
function counts(confirmed: number, delivered: number) {
  // The delivered count is the confirmed population AND a delivered shipping status — its second clause names the statuses.
  db.order.count.mockImplementation(async ({ where }: { where: { AND?: Array<{ shippingStatus?: { in?: unknown } }> } }) => (where.AND?.[1]?.shippingStatus?.in ? delivered : confirmed));
  db.order.findMany.mockResolvedValue(Array.from({ length: delivered }, (_, i) => ({ id: `o${i}`, totalAmount: 12, deliveryFee: 2 })));
}

beforeEach(() => {
  vi.resetAllMocks();
  db.user.findMany.mockResolvedValue([{ id: 'u1', role: 'CONFIRMATION_AGENT', commissionCurrency: null }]);
  db.commissionEntry.findFirst.mockResolvedValue(null);
  db.commissionEntry.create.mockResolvedValue({});
  db.orderItem.findMany.mockResolvedValue([]);
  db.commissionRule.findMany.mockResolvedValue([rule()]);
});

describe('a rule with a delivery-rate gate', () => {
  it('75%: pays 120 × 500 SYP = 60,000', async () => {
    counts(160, 120);
    const r = await ask();
    expect(r.created).toBe(1);
    expect(db.commissionEntry.create.mock.calls[0][0].data).toMatchObject({ amount: 60000, currencyCode: 'SYP' });
  });

  it('66.7%: pays nothing, and says why', async () => {
    counts(150, 100);
    const r = await ask();
    expect(r.created).toBe(0);
    expect(r.skipped.GATE_BELOW).toBe(1);
    expect(db.commissionEntry.create).not.toHaveBeenCalled();
  });

  it('exactly 70%: nothing (strictly more) — unless the rule says «or equal»', async () => {
    counts(100, 70);
    expect((await ask()).created).toBe(0);
    db.commissionRule.findMany.mockResolvedValue([rule({ gateInclusive: true })]);
    expect((await ask()).created).toBe(1);
  });

  it('a small sample is held by default and ignored by «PAY»', async () => {
    db.commissionRule.findMany.mockResolvedValue([rule({ gateMinSample: 30 })]);
    counts(10, 3);
    expect((await ask()).skipped.GATE_SAMPLE_SMALL).toBe(1);
    db.commissionRule.findMany.mockResolvedValue([rule({ gateMinSample: 30, gateBelowSample: 'PAY' })]);
    expect((await ask()).created).toBe(1);
  });

  it('a Decimal line from the database works the same (70.00)', async () => {
    db.commissionRule.findMany.mockResolvedValue([rule({ gateMinRate: { toString: () => '70.00', valueOf: () => 70 } })]);
    counts(160, 120);
    expect((await ask()).created).toBe(1);
  });

  it('a span already paid is not even read for the gate', async () => {
    db.commissionEntry.findFirst.mockResolvedValue({ id: 'e1' });
    counts(160, 120);
    const r = await ask();
    expect(r.skipped.ALREADY_ACCRUED).toBe(1);
    expect(db.order.count).not.toHaveBeenCalled();
  });

  it('a rule with no gate never reads the counts', async () => {
    db.commissionRule.findMany.mockResolvedValue([rule({ gateMinRate: null })]);
    counts(150, 100);
    expect((await ask()).created).toBe(1);
    expect(db.order.count).not.toHaveBeenCalled();
  });
});
