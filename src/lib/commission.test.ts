import { beforeEach, describe, expect, it, vi } from 'vitest';

/** Commission: rules as data with effective dates, accrual, reversal. */

const { db } = vi.hoisted(() => ({
  db: {
    order: { findFirst: vi.fn(), groupBy: vi.fn() },
    commissionRule: { findMany: vi.fn() },
    commissionEntry: {
      findFirst: vi.fn(), findMany: vi.fn(), findUnique: vi.fn(), create: vi.fn(),
      updateMany: vi.fn(), aggregate: vi.fn(), groupBy: vi.fn(),
    },
  },
}));
vi.mock('./db', () => ({ db }));

import {
  accrueForOrder,
  commissionAmount,
  commissionByUserForOrders,
  commissionCostForOrders,
  periodOf,
  reverseForOrder,
  ruleFor,
  type RuleLike,
} from './commission';

const rule = (over: Partial<RuleLike> = {}): RuleLike => ({
  id: 'r1',
  appliesToRole: 'MODERATOR',
  appliesToUserId: null,
  type: 'PERCENT',
  value: 5,
  effectiveFrom: new Date('2026-01-01'),
  effectiveTo: null,
  isActive: true,
  ...over,
});

beforeEach(() => {
  vi.clearAllMocks();
  db.commissionEntry.create.mockImplementation(async ({ data }: any) => ({ id: 'e1', ...data }));
  db.commissionEntry.findFirst.mockResolvedValue(null);
  db.commissionEntry.findUnique.mockResolvedValue(null);
});

describe('ruleFor', () => {
  const at = new Date('2026-06-01');

  it('picks the rule in force on that day, not today', () => {
    const old = rule({ id: 'old', value: 5, effectiveFrom: new Date('2026-01-01'), effectiveTo: new Date('2026-05-31') });
    const current = rule({ id: 'current', value: 8, effectiveFrom: new Date('2026-06-01') });
    expect(ruleFor([old, current], { userId: 'u1', role: 'MODERATOR', at })?.id).toBe('current');
    expect(ruleFor([old, current], { userId: 'u1', role: 'MODERATOR', at: new Date('2026-03-01') })?.id).toBe('old');
  });

  it('prefers a rule written for the person over their role', () => {
    const roleRule = rule({ id: 'role', value: 5 });
    const userRule = rule({ id: 'user', appliesToRole: null, appliesToUserId: 'u1', value: 9 });
    expect(ruleFor([roleRule, userRule], { userId: 'u1', role: 'MODERATOR', at })?.id).toBe('user');
    expect(ruleFor([roleRule, userRule], { userId: 'u2', role: 'MODERATOR', at })?.id).toBe('role');
  });

  it('ignores inactive and not-yet-effective rules', () => {
    expect(ruleFor([rule({ isActive: false })], { userId: 'u1', role: 'MODERATOR', at })).toBeNull();
    expect(ruleFor([rule({ effectiveFrom: new Date('2027-01-01') })], { userId: 'u1', role: 'MODERATOR', at })).toBeNull();
  });
});

describe('commissionAmount', () => {
  it('computes a percentage and a fixed amount at the currency precision', () => {
    expect(commissionAmount(rule({ type: 'PERCENT', value: 5 }), 120, 3)).toBe(6);
    expect(commissionAmount(rule({ type: 'FIXED', value: 2.5 }), 120, 3)).toBe(2.5);
  });
});

describe('accrueForOrder', () => {
  const delivered = {
    id: 'o1', storeId: 's1', shippingStatus: 'DELIVERED', deliveredAt: new Date('2026-06-10'), currency: 'JOD',
    totalAmount: 100, deliveryFee: 0, priceIncludesDelivery: false,
    moderatorId: 'u1', claimedById: 'u1', confirmedById: null,
    moderator: { id: 'u1', role: 'MODERATOR' }, confirmer: null,
  };

  it('accrues on delivery, in the delivery month', async () => {
    db.order.findFirst.mockResolvedValue(delivered);
    db.commissionRule.findMany.mockResolvedValue([rule()]);

    const result = await accrueForOrder(db as never, { companyId: 'c1', orderId: 'o1', minorUnit: 3 });
    expect(result).toMatchObject({ created: 1, amount: 5 });
    expect(db.commissionEntry.create.mock.calls[0][0].data).toMatchObject({
      status: 'ACCRUED', periodMonth: '2026-06', userId: 'u1',
    });
  });

  it('earns on the sale and not on the courier fee, under both pricing modes', async () => {
    db.commissionRule.findMany.mockResolvedValue([rule({ type: 'PERCENT', value: 10 })]);

    // totalAmount holds the COD figure. Fee added on top: COD 110 = net 100 + 10.
    db.order.findFirst.mockResolvedValue({ ...delivered, totalAmount: 110, deliveryFee: 10, priceIncludesDelivery: false });
    expect((await accrueForOrder(db as never, { companyId: 'c1', orderId: 'o1', minorUnit: 3 })).amount).toBe(10);

    // Fee included: COD 110 is the net, so the sale itself is 100.
    vi.clearAllMocks();
    db.commissionEntry.create.mockImplementation(async ({ data }: any) => ({ id: 'e1', ...data }));
    db.commissionEntry.findFirst.mockResolvedValue(null);
    db.commissionRule.findMany.mockResolvedValue([rule({ type: 'PERCENT', value: 10 })]);
    db.order.findFirst.mockResolvedValue({ ...delivered, totalAmount: 110, deliveryFee: 10, priceIncludesDelivery: true });
    expect((await accrueForOrder(db as never, { companyId: 'c1', orderId: 'o1', minorUnit: 3 })).amount).toBe(10);
  });

  it('pays nothing on a returned order', async () => {
    db.order.findFirst.mockResolvedValue({ ...delivered, shippingStatus: 'RETURNED' });
    db.commissionRule.findMany.mockResolvedValue([rule()]);

    expect(await accrueForOrder(db as never, { companyId: 'c1', orderId: 'o1', minorUnit: 3 })).toEqual({
      created: 0, skipped: 'RETURNED',
    });
    expect(db.commissionEntry.create).not.toHaveBeenCalled();
  });

  it('pays nothing before delivery', async () => {
    db.order.findFirst.mockResolvedValue({ ...delivered, shippingStatus: 'SHIPPED' });
    db.commissionRule.findMany.mockResolvedValue([rule()]);
    expect((await accrueForOrder(db as never, { companyId: 'c1', orderId: 'o1', minorUnit: 3 })).skipped).toBe('NOT_DELIVERED');
  });

  it('pays nothing on a PARTIAL delivery — decided, not incidental', async () => {
    // Everything else about a partial was deliberately widened to include it
    // this way round: stock consumes the whole parcel, settlement chases the
    // money, the returns desk counts the refused units back in. Commission
    // is the one that does NOT, and the rule holds only because the check
    // spells DELIVERED exactly. This test is what keeps it that way.
    db.order.findFirst.mockResolvedValue({ ...delivered, shippingStatus: 'PARTIALLY_DELIVERED' });
    db.commissionRule.findMany.mockResolvedValue([rule()]);
    const result = await accrueForOrder(db as never, { companyId: 'c1', orderId: 'o1', minorUnit: 3 });
    expect(result.skipped).toBe('NOT_DELIVERED');
    expect(result.created).toBe(0);
    expect(db.commissionEntry.create).not.toHaveBeenCalled();
  });

  it('never pays twice for the same order and person', async () => {
    db.order.findFirst.mockResolvedValue(delivered);
    db.commissionRule.findMany.mockResolvedValue([rule()]);
    db.commissionEntry.findFirst.mockResolvedValue({ id: 'existing' });

    const result = await accrueForOrder(db as never, { companyId: 'c1', orderId: 'o1', minorUnit: 3 });
    expect(result.created).toBe(0);
    expect(db.commissionEntry.create).not.toHaveBeenCalled();
  });

  it('does not invent a commission when no rule covers the person', async () => {
    db.order.findFirst.mockResolvedValue(delivered);
    db.commissionRule.findMany.mockResolvedValue([rule({ appliesToRole: 'ACCOUNTANT' })]);
    expect((await accrueForOrder(db as never, { companyId: 'c1', orderId: 'o1', minorUnit: 3 })).skipped).toBe('NO_RULE');
  });
});

describe('reverseForOrder', () => {
  it('writes a negative entry in the CURRENT period, leaving the closed one alone', async () => {
    db.commissionEntry.findMany.mockResolvedValue([
      { id: 'e1', companyId: 'c1', orderId: 'o1', userId: 'u1', role: 'MODERATOR', ruleId: 'r1', amount: 5, currencyCode: 'JOD', periodMonth: '2026-06' },
    ]);

    const reversed = await reverseForOrder(db as never, { companyId: 'c1', orderId: 'o1', reason: 'مرتجع بعد التسليم' });
    expect(reversed).toBe(1);
    const data = db.commissionEntry.create.mock.calls[0][0].data;
    expect(data).toMatchObject({ amount: -5, status: 'REVERSED', reversalOfId: 'e1' });
    expect(data.periodMonth).toBe(periodOf(new Date()));
  });

  it('does not reverse the same entry twice', async () => {
    db.commissionEntry.findMany.mockResolvedValue([{ id: 'e1', companyId: 'c1', orderId: 'o1', userId: 'u1', role: 'M', ruleId: null, amount: 5, currencyCode: 'JOD', periodMonth: '2026-06' }]);
    db.commissionEntry.findUnique.mockResolvedValue({ id: 'already' });
    expect(await reverseForOrder(db as never, { companyId: 'c1', orderId: 'o1', reason: 'x' })).toBe(0);
  });
});


/**
 * A commission rule is a store's agreement with its own people.
 *
 * The rules were company-wide, so one store's arrangement paid out on
 * another store's deliveries — money leaving the wrong books, and nobody
 * notices until the month closes.
 */
describe("a rule pays only on its own store's deliveries", () => {
  const delivered = {
    id: 'o1', storeId: 's1', shippingStatus: 'DELIVERED', deliveredAt: new Date('2026-06-10'),
    currency: 'JOD', totalAmount: 100, deliveryFee: 0, priceIncludesDelivery: false,
    moderatorId: 'u1', claimedById: 'u1', confirmedById: null,
    moderator: { id: 'u1', role: 'MODERATOR' }, confirmer: null,
  };

  it("asks only for the order's store", async () => {
    db.order.findFirst.mockResolvedValue(delivered);
    db.commissionRule.findMany.mockResolvedValue([]);
    await accrueForOrder(db as never, { companyId: 'c1', orderId: 'o1', minorUnit: 3 });
    expect(db.commissionRule.findMany).toHaveBeenCalledWith({
      where: { companyId: 'c1', storeId: 's1', isActive: true },
    });
  });

  it('accrues nothing when this store has no rule of its own', async () => {
    db.order.findFirst.mockResolvedValue(delivered);
    db.commissionRule.findMany.mockResolvedValue([]); // another store's rules do not reach here
    const result = await accrueForOrder(db as never, { companyId: 'c1', orderId: 'o1', minorUnit: 3 });
    expect(result.created).toBe(0);
    expect(db.commissionEntry.create).not.toHaveBeenCalled();
  });
});

/**
 * WHAT THE PROFIT LINE IS ALLOWED TO SUBTRACT.
 *
 * These two are the only doors between the ledger and the rest of the app.
 * Both are scoped by the ORDERS asked about rather than by the entry's
 * period, because profit is asked about a window of orders and an entry
 * belongs to the order that generated it — an order delivered on the 31st
 * and reversed on the 2nd belongs to the same question both times.
 */
/** The ledger asked once per currency the orders are written in: the mock answers by the `currency` the where names. */
function ledger(byOrderCurrency: Record<string, unknown[]>) {
  db.order.groupBy.mockResolvedValue(Object.keys(byOrderCurrency).map((currency) => ({ currency })));
  db.commissionEntry.groupBy.mockImplementation(async (a: { where: { order: { AND: Array<{ currency?: string }> } } }) => {
    const cur = a.where.order.AND[1].currency as string;
    return byOrderCurrency[cur] ?? [];
  });
}

describe('commissionCostForOrders', () => {
  beforeEach(() => {
    db.commissionEntry.groupBy.mockReset();
    db.order.groupBy.mockReset();
    ledger({ USD: [] });
  });

  it('sums the ledger for the orders asked about, not for a period', async () => {
    ledger({ USD: [{ currencyCode: 'USD', _sum: { amount: 42.5 } }] });
    expect(await commissionCostForOrders({ companyId: 'c1', status: 'DELIVERED' })).toBe(42.5);
    // The caller's order filter — country, store, date window — carries through untouched, narrowed to one order currency.
    expect(db.commissionEntry.groupBy.mock.calls[0][0].where).toEqual({
      order: { AND: [{ companyId: 'c1', status: 'DELIVERED' }, { currency: 'USD' }] },
    });
    expect(db.commissionEntry.groupBy.mock.calls[0][0].by).toEqual(['currencyCode']);
  });

  it('counts REVERSED entries too, because a reversal is a NEGATIVE entry', async () => {
    // Filtering them out is the bug this guards: the profit line would carry commission on an order whose goods are back on the shelf.
    await commissionCostForOrders({ companyId: 'c1' });
    const where = db.commissionEntry.groupBy.mock.calls[0][0].where;
    expect(JSON.stringify(where)).not.toContain('status');
  });

  it('no entries is zero, not null — the profit line subtracts a number', async () => {
    expect(await commissionCostForOrders({ companyId: 'c1' })).toBe(0);
  });

  it('no orders at all is zero and reads no ledger', async () => {
    ledger({});
    expect(await commissionCostForOrders({ companyId: 'c1' })).toBe(0);
    expect(db.commissionEntry.groupBy).not.toHaveBeenCalled();
  });

  it('turns a Prisma Decimal into a number', async () => {
    ledger({ USD: [{ currencyCode: 'USD', _sum: { amount: { toString: () => '7.25' } } }] });
    expect(await commissionCostForOrders({ companyId: 'c1' })).toBe(7.25);
  });

  it('subtracts only what is written in the orders’ own currency — 500 SYP is not 500 USD', async () => {
    ledger({ USD: [
      { currencyCode: 'USD', _sum: { amount: 10 } },
      { currencyCode: 'SYP', _sum: { amount: 500 } },
    ] });
    expect(await commissionCostForOrders({ companyId: 'c1' })).toBe(10);
  });

  it('a window of two order currencies is compared order currency by order currency', async () => {
    // A SYP entry on a USD order must not count just because ANOTHER order in the window is SYP.
    ledger({
      USD: [{ currencyCode: 'USD', _sum: { amount: 10 } }, { currencyCode: 'SYP', _sum: { amount: 500 } }],
      SYP: [{ currencyCode: 'SYP', _sum: { amount: 300 } }],
    });
    expect(await commissionCostForOrders({ companyId: 'c1' })).toBe(310);
  });

  it('a reversal in the other currency stays out with its accrual', async () => {
    ledger({ USD: [{ currencyCode: 'SYP', _sum: { amount: 0 } }] });
    expect(await commissionCostForOrders({ companyId: 'c1' })).toBe(0);
  });
});

describe('commissionByUserForOrders', () => {
  beforeEach(() => {
    db.commissionEntry.groupBy.mockReset();
    db.order.groupBy.mockReset();
    ledger({ USD: [] });
  });

  it('keys on the ENTRY’s userId, not on the order’s moderator', async () => {
    // An order can earn commission for somebody who is not its moderator of record. The money belongs to whoever the RULE named.
    ledger({ USD: [
      { userId: 'u1', currencyCode: 'USD', _sum: { amount: 10 } },
      { userId: 'u2', currencyCode: 'USD', _sum: { amount: 4 } },
    ] });
    const { own } = await commissionByUserForOrders({ companyId: 'c1' });
    expect(own.get('u1')).toBe(10);
    expect(own.get('u2')).toBe(4);
    expect(db.commissionEntry.groupBy.mock.calls[0][0].by).toEqual(['userId', 'currencyCode']);
  });

  it('a person with no entries is absent, so the caller decides what zero looks like', async () => {
    expect((await commissionByUserForOrders({ companyId: 'c1' })).own.get('nobody')).toBeUndefined();
  });

  it('is one grouped read of the ledger per order currency, not a query per person', async () => {
    await commissionByUserForOrders({ companyId: 'c1' });
    expect(db.commissionEntry.groupBy).toHaveBeenCalledTimes(1);
  });

  it('another currency is listed beside, per person, and never added into the own figure', async () => {
    ledger({ USD: [
      { userId: 'u1', currencyCode: 'USD', _sum: { amount: 10 } },
      { userId: 'u1', currencyCode: 'SYP', _sum: { amount: 500 } },
      { userId: 'u2', currencyCode: 'SYP', _sum: { amount: { toString: () => '250' } } },
    ] });
    const { own, other } = await commissionByUserForOrders({ companyId: 'c1' });
    expect(own.get('u1')).toBe(10);
    expect(own.get('u2')).toBeUndefined();
    expect(other.get('u1')).toEqual([{ currency: 'SYP', amount: 500 }]);
    expect(other.get('u2')).toEqual([{ currency: 'SYP', amount: 250 }]);
  });

  it('two order currencies: each person’s own figure adds only entries in their order’s currency', async () => {
    ledger({
      USD: [{ userId: 'u1', currencyCode: 'USD', _sum: { amount: 10 } }, { userId: 'u1', currencyCode: 'SYP', _sum: { amount: 500 } }],
      SYP: [{ userId: 'u1', currencyCode: 'SYP', _sum: { amount: 300 } }],
    });
    const { own, other } = await commissionByUserForOrders({ companyId: 'c1' });
    expect(own.get('u1')).toBe(310);
    expect(other.get('u1')).toEqual([{ currency: 'SYP', amount: 500 }]);
  });
});
