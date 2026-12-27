import { beforeEach, describe, expect, it, vi } from 'vitest';
/**
 * «فوق ٥$: ما بينقبل إلا بتفسير مكتوب من شخص، سطر سطر» (item ج) — the BULK door refuses «اعتُمد رقم الشركة» for a shortfall above the
 * courier's «أقرّ» tier, and only then: no rule (or no shortfall numbers) is exactly as before, and the other answers are untouched.
 */
const { db, tx, requireContext, requirePermission, rule } = vi.hoisted(() => {
  const tx = {
    $queryRaw: vi.fn(async () => []),
    courierStatement: { findFirst: vi.fn() },
    settlementMatch: { findMany: vi.fn(), updateMany: vi.fn(async () => ({ count: 1 })) },
    order: { findMany: vi.fn() },
    orderChangeRequest: { findMany: vi.fn(async () => []) },
    orderNote: { create: vi.fn(async () => ({})) },
  };
  return {
    tx,
    db: { $transaction: vi.fn(async (fn: (t: typeof tx) => unknown) => fn(tx)) },
    requireContext: vi.fn(),
    requirePermission: vi.fn(),
    rule: { value: { allowUpTo: 2, ackUpTo: 5, returnFeeUpTo: null, oldNumber: null } as Record<string, unknown> },
  };
});
vi.mock('@/lib/db', () => ({ db }));
vi.mock('@/lib/geo-context', () => ({ requireContext: (...a: unknown[]) => requireContext(...a) }));
vi.mock('@/lib/authorization', () => ({ requirePermission: (...a: unknown[]) => requirePermission(...a) }));
vi.mock('@/lib/audit', () => ({ logAudit: vi.fn() }));
vi.mock('@/lib/statement-erp', () => ({ announceStatementMoney: vi.fn() }));
vi.mock('@/lib/statement-rules', async (orig) => ({
  ...(await orig<typeof import('@/lib/statement-rules')>()),
  statementRuleFor: async () => rule.value,
}));

import { POST } from './route';

const ID = '88888888-8888-4888-8888-888888888888';
const A = '11111111-1111-4111-8111-111111111111';
const press = (resolution: string) =>
  POST(new Request('http://x', { method: 'POST', body: JSON.stringify({ matchIds: [A], resolution, note: 'الزبون دفع أقل والمندوب وافق' }) }), {
    params: Promise.resolve({ id: ID }),
  });

let line = { status: 'تم التوصيل', shipping: 'DELIVERED', expected: 20, stated: 14.99 };

beforeEach(() => {
  vi.clearAllMocks();
  rule.value = { allowUpTo: 2, ackUpTo: 5, returnFeeUpTo: null, oldNumber: null };
  requireContext.mockResolvedValue({ user: { id: 'u1' }, companyId: 'c1', storeId: 's1', country: { id: 'sy', minorUnit: 2 } });
  requirePermission.mockResolvedValue({});
  tx.courierStatement.findFirst.mockResolvedValue({ reference: 'ST-1', status: 'MATCHED', approvedAt: null, matchingClosedAt: null, deliveryProviderId: 'p1' });
  tx.order.findMany.mockResolvedValue([{ id: 'o1', shippingStatus: 'DELIVERED', settlementStatus: 'PENDING_COLLECTION' }]);
  line = { status: 'تم التوصيل', shipping: 'DELIVERED', expected: 20, stated: 14.99 };
  tx.settlementMatch.findMany.mockImplementation(async (a: { where: { id?: { in?: unknown } } }) =>
    a.where.id?.in
      ? [{
          id: A, result: 'MISMATCHED', orderId: 'o1', expectedAmount: line.expected, statementAmount: line.stated, difference: line.stated - line.expected, appliedAt: null,
          statementLine: { status: line.status }, order: { orderNumber: 'ORD-o1', shippingStatus: line.shipping },
        }]
      : []
  );
});

describe('the bulk door and the «أقرّ» tier', () => {
  it('short by 5.01: «اعتُمد رقم الشركة» in bulk is refused — line by line', async () => {
    const res = await press('ACCEPTED_COURIER');
    expect(res.status).toBe(409);
    expect((await res.json()).refused[0].why).toBe('النقص فوق حد الإقرار — بتفسير مكتوب سطر سطر');
    expect(tx.settlementMatch.updateMany).not.toHaveBeenCalled();
  });

  it('the numbers empty → as before: taken', async () => {
    rule.value = { allowUpTo: null, ackUpTo: null, returnFeeUpTo: null, oldNumber: null };
    expect((await press('ACCEPTED_COURIER')).status).toBe(200);
  });

  it('a «راجع» line of −6 is no shortfall on a delivered line: its bulk answer is taken as before', async () => {
    line = { status: 'تم ارجاعها', shipping: 'RETURNED', expected: 0, stated: -6 };
    tx.order.findMany.mockResolvedValue([{ id: 'o1', shippingStatus: 'RETURNED', settlementStatus: 'PENDING_COLLECTION' }]);
    expect((await press('ACCEPTED_COURIER')).status).toBe(200);
  });

  it('«قيد المراجعة» for the same line is taken — the tier speaks only of accepting their figure', async () => {
    expect((await press('UNDER_REVIEW')).status).toBe(200);
  });
});
