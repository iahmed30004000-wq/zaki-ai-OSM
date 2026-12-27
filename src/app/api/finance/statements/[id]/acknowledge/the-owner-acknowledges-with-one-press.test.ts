import { beforeEach, describe, expect, it, vi } from 'vitest';
/**
 * «أقرّ» (item ج) — «فوق ٢$ ولحد ٥$: بيستنى إقراره بكبسة وحدة. ممكن يقرّ على كذا سطر سوا.»
 *
 * One press for several rows, all or none; each row must be, now, a shortfall in the courier's middle tier; the key is the
 * approval's; the answer is «اعتُمد رقم الشركة» with the owner's name and the qualifier `ACKNOWLEDGED`; nothing moves money.
 */
const { db, tx, requireContext, requirePermission, logAudit, announce, rule } = vi.hoisted(() => {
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
    logAudit: vi.fn(),
    announce: vi.fn(),
    rule: { value: { allowUpTo: 2, ackUpTo: 5, returnFeeUpTo: null, oldNumber: null } as Record<string, unknown> },
  };
});
vi.mock('@/lib/db', () => ({ db }));
vi.mock('@/lib/geo-context', () => ({ requireContext: (...a: unknown[]) => requireContext(...a) }));
vi.mock('@/lib/authorization', () => ({ requirePermission: (...a: unknown[]) => requirePermission(...a) }));
vi.mock('@/lib/audit', () => ({ logAudit: (...a: unknown[]) => logAudit(...a) }));
vi.mock('@/lib/statement-erp', () => ({ announceStatementMoney: (...a: unknown[]) => announce(...a) }));
vi.mock('@/lib/statement-rules', async (orig) => ({
  ...(await orig<typeof import('@/lib/statement-rules')>()),
  statementRuleFor: async () => rule.value,
}));

import { POST } from './route';

const ID = '88888888-8888-4888-8888-888888888888';
const A = '11111111-1111-4111-8111-111111111111';
const B = '22222222-2222-4222-8222-222222222222';
const press = (matchIds: string[]) =>
  POST(new Request('http://x', { method: 'POST', body: JSON.stringify({ matchIds }) }), { params: Promise.resolve({ id: ID }) });

const row = (id: string, orderId: string, stated: number, over: Record<string, unknown> = {}) => ({
  id, result: 'MISMATCHED', orderId, expectedAmount: 20, statementAmount: stated, difference: stated - 20, resolution: null, appliedAt: null,
  statementLine: { status: 'تم التوصيل' }, order: { orderNumber: `ORD-${orderId}`, shippingStatus: 'DELIVERED' }, ...over,
});

beforeEach(() => {
  vi.clearAllMocks();
  rule.value = { allowUpTo: 2, ackUpTo: 5, returnFeeUpTo: null, oldNumber: null };
  requireContext.mockResolvedValue({ user: { id: 'u-owner' }, companyId: 'c1', storeId: 's1', country: { id: 'sy', minorUnit: 2 } });
  requirePermission.mockResolvedValue({});
  tx.courierStatement.findFirst.mockResolvedValue({ reference: 'ST-1', status: 'MATCHED', approvedAt: null, matchingClosedAt: null, deliveryProviderId: 'p1' });
  tx.order.findMany.mockResolvedValue([
    { id: 'o1', shippingStatus: 'DELIVERED', settlementStatus: 'PENDING_COLLECTION' },
    { id: 'o2', shippingStatus: 'DELIVERED', settlementStatus: 'PENDING_COLLECTION' },
  ]);
  tx.settlementMatch.updateMany.mockResolvedValue({ count: 1 });
});

describe('«أقرّ»', () => {
  it('short by 2.5 and by 5: both acknowledged at once — «اعتُمد رقم الشركة» in the owner’s name, nothing else moved', async () => {
    tx.settlementMatch.findMany.mockImplementation(async (a: { where: { id?: { in?: unknown } } }) =>
      a.where.id?.in ? [row(A, 'o1', 17.5), row(B, 'o2', 15)] : []
    );
    const res = await press([A, B]);
    expect(res.status).toBe(200);
    expect(requirePermission).toHaveBeenCalledWith('settlement.approve');
    expect(tx.settlementMatch.updateMany).toHaveBeenCalledTimes(2);
    const data = (tx.settlementMatch.updateMany.mock.calls as unknown as Array<[{ data: Record<string, unknown> }]>)[0][0].data;
    expect(data).toMatchObject({ resolution: 'ACCEPTED_COURIER', resolutionKind: 'ACKNOWLEDGED', resolvedById: 'u-owner' });
    expect(logAudit.mock.calls[0][0]).toMatchObject({ action: 'SETTLEMENT_SHORTFALLS_ACKNOWLEDGED', newData: { rows: 2 } });
  });

  it('short by 5.01 is refused — a written explanation, line by line — and NOTHING of the press is saved', async () => {
    tx.settlementMatch.findMany.mockImplementation(async (a: { where: { id?: { in?: unknown } } }) =>
      a.where.id?.in ? [row(A, 'o1', 17.5), row(B, 'o2', 14.99)] : []
    );
    const res = await press([A, B]);
    expect(res.status).toBe(409);
    const body = await res.json();
    expect(body.code).toBe('ACK_NOT_ALLOWED');
    expect(body.refused).toEqual([{ matchId: B, order: 'ORD-o2', why: 'ليس نقصاً ضمن حد الإقرار في قاعدة هذه الشركة' }]);
    expect(tx.settlementMatch.updateMany).not.toHaveBeenCalled();
  });

  it('short by 2 is the rule’s own (already answered by itself) — not a press; and the numbers empty refuse every row', async () => {
    tx.settlementMatch.findMany.mockImplementation(async (a: { where: { id?: { in?: unknown } } }) => (a.where.id?.in ? [row(A, 'o1', 18)] : []));
    expect((await press([A])).status).toBe(409);
    rule.value = { allowUpTo: null, ackUpTo: null, returnFeeUpTo: null, oldNumber: null };
    tx.settlementMatch.findMany.mockImplementation(async (a: { where: { id?: { in?: unknown } } }) => (a.where.id?.in ? [row(A, 'o1', 17.5)] : []));
    expect((await press([A])).status).toBe(409);
    expect(tx.settlementMatch.updateMany).not.toHaveBeenCalled();
  });

  it('the matrix still decides: an open cancel on the order refuses it', async () => {
    tx.orderChangeRequest.findMany.mockResolvedValueOnce([{ orderId: 'o1', intent: 'CANCEL' }] as never);
    tx.settlementMatch.findMany.mockImplementation(async (a: { where: { id?: { in?: unknown } } }) => (a.where.id?.in ? [row(A, 'o1', 17.5)] : []));
    expect((await press([A])).status).toBe(409);
  });

  it('a closed statement takes no press', async () => {
    tx.courierStatement.findFirst.mockResolvedValue({ reference: 'ST-1', status: 'APPROVED', approvedAt: new Date(), matchingClosedAt: new Date(), deliveryProviderId: 'p1' });
    expect((await press([A])).status).toBe(409);
    expect(tx.settlementMatch.updateMany).not.toHaveBeenCalled();
  });
});
