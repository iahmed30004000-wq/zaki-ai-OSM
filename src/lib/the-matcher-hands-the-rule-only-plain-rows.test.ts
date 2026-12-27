import { beforeEach, describe, expect, it, vi } from 'vitest';
/**
 * THE MATCHER AND THE COURIER'S RULE (item ج) — what `runMatching` hands `answerByRule`, and what it rebuilds.
 *
 * Only a plain difference goes to the rule: a row with a second line, another statement, an open request or a settled order is a
 * person's, whatever the figure. A line with no order goes with its number, for the old shape. No rule → the rule is still asked
 * (it answers nothing, `answerByRule` returns at once) and the outcome says nothing new.
 */
const { db, answerByRule, rule } = vi.hoisted(() => ({
  db: {
    statementLine: { findMany: vi.fn() },
    courierStatement: { findFirst: vi.fn() },
    settlementMatch: { deleteMany: vi.fn(), create: vi.fn(), findMany: vi.fn() },
    orderChangeRequest: { findMany: vi.fn() },
    order: { findFirst: vi.fn(), findMany: vi.fn() },
  },
  answerByRule: vi.fn(),
  rule: { value: { allowUpTo: 2, ackUpTo: 5, returnFeeUpTo: 4, oldNumber: '#####' } as Record<string, unknown> },
}));
vi.mock('./db', () => ({ db }));
vi.mock('./statement-rules-apply', () => ({ answerByRule: (...a: unknown[]) => answerByRule(...a) }));
vi.mock('./statement-rules', async (orig) => ({ ...(await orig<typeof import('./statement-rules')>()), statementRuleFor: async () => rule.value }));

import { runMatching } from './settlement';

const scope = { companyId: 'c1', storeId: 's1', statementId: 'st1', minorUnit: 2 };
const orderRow = (over: Record<string, unknown> = {}) => ({
  id: 'o1', orderNumber: 'ORD-1', shippingStatus: 'DELIVERED', settlementStatus: 'PENDING', totalAmount: 20, priceIncludesDelivery: false,
  collectedAmount: null, deliveryFee: 0, returnReceipt: null, addOns: [],
  items: [{ quantity: 1, freeQuantity: 0, unitPrice: 20, discountShare: 0, lineTotal: 20, deliveredQty: null }],
  ...over,
});
const line = (over: Record<string, unknown> = {}) => ({ id: 'l1', merchantRef: 'REF-1', barcode: null, amount: 18, fee: null, status: 'تم التوصيل', ...over });
const handed = () => answerByRule.mock.calls[0]?.[1] as { rows: Array<Record<string, unknown>>; unlinked: Array<Record<string, unknown>> } | undefined;

beforeEach(() => {
  vi.clearAllMocks();
  rule.value = { allowUpTo: 2, ackUpTo: 5, returnFeeUpTo: 4, oldNumber: '#####' };
  let n = 0;
  db.settlementMatch.create.mockImplementation(async () => ({ id: `m${++n}` }));
  db.settlementMatch.deleteMany.mockResolvedValue({ count: 0 });
  db.settlementMatch.findMany.mockResolvedValue([]);
  db.orderChangeRequest.findMany.mockResolvedValue([]);
  db.order.findMany.mockResolvedValue([]);
  db.courierStatement.findFirst.mockResolvedValue({ id: 'st1', deliveryProviderId: 'dp1', periodFrom: null, periodTo: null, createdAt: new Date('2026-10-20T00:00:00Z') });
  answerByRule.mockResolvedValue({ allowed: 1, returnFees: 0, parked: 0, awaitingAck: 0 });
});

describe('what the rule is handed', () => {
  it('a plain shortfall of 2: its row, its order’s state, both figures and the company’s word — and the outcome says what it answered', async () => {
    db.statementLine.findMany.mockResolvedValue([line()]);
    db.order.findFirst.mockResolvedValue(orderRow());
    const outcome = await runMatching(db as never, scope);
    expect(handed()!.rows).toEqual([{ matchId: 'm1', orderId: 'o1', shippingStatus: 'DELIVERED', expected: 20, stated: 18, status: 'تم التوصيل' }]);
    expect(outcome.byRule).toEqual({ allowed: 1, returnFees: 0, parked: 0, awaitingAck: 0 });
  });

  it('an order settled by hand is NOT handed: a person decides it', async () => {
    db.statementLine.findMany.mockResolvedValue([line()]);
    db.order.findFirst.mockResolvedValue(orderRow({ settlementStatus: 'SETTLED' }));
    await runMatching(db as never, scope);
    expect(handed()?.rows ?? []).toEqual([]);
  });

  it('an order with an open cancel is NOT handed', async () => {
    db.statementLine.findMany.mockResolvedValue([line()]);
    db.order.findFirst.mockResolvedValue(orderRow());
    db.orderChangeRequest.findMany.mockResolvedValue([{ orderId: 'o1', intent: 'CANCEL' }]);
    await runMatching(db as never, scope);
    expect(handed()?.rows ?? []).toEqual([]);
  });

  it('a clean line is not a difference, and is not handed; nothing to hand → the rule is not called and the outcome says nothing new', async () => {
    db.statementLine.findMany.mockResolvedValue([line({ amount: 20 })]);
    db.order.findFirst.mockResolvedValue(orderRow());
    const outcome = await runMatching(db as never, scope);
    expect(answerByRule).not.toHaveBeenCalled();
    expect(outcome.byRule).toBeUndefined();
  });

  it('a line with no order goes with its number, for the old shape', async () => {
    db.statementLine.findMany.mockResolvedValue([line({ merchantRef: null, barcode: '12345' })]);
    db.order.findFirst.mockResolvedValue(null);
    await runMatching(db as never, scope);
    expect(handed()!.unlinked).toEqual([{ matchId: 'm1', number: '12345' }]);
  });
});
