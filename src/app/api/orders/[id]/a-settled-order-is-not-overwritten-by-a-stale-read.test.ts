import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * F-50 (A-082, review) — THE FINANCE DOOR DOES NOT OVERWRITE A SETTLEMENT IT DID NOT SEE.
 *
 * «استلمت منه» and a statement's approval settle an order by a conditional claim that does not raise `version`. So a
 * PATCH on `/api/orders/[id]/finance` that read the order PENDING, while the hand collection committed SETTLED a moment
 * later, matched `version` alone and wrote PARTIALLY_SETTLED or CANCELLED over it: the money already in a wallet, and
 * the order «not SETTLED» again — open to a second collection.
 *
 * The order row is held by a fake whose conditional update APPLIES the route's own WHERE to the stored row.
 */

const { db, requireContext, assertOrderAccess, can, logAudit, commissionCostForOrders, stored } = vi.hoisted(() => {
  const stored = { row: {} as Record<string, unknown> };
  return {
    stored,
    db: {
      order: {
        findFirst: vi.fn(),
        findUnique: vi.fn(async () => ({ ...stored.row })),
        updateMany: vi.fn(async ({ where, data }: { where: Record<string, unknown>; data: Record<string, unknown> }) => {
          const hit = Object.entries(where).every(([k, v]) => stored.row[k] === v);
          if (!hit) return { count: 0 };
          Object.assign(stored.row, data);
          return { count: 1 };
        }),
      },
      financialTransaction: { create: vi.fn() },
      orderStatusLog: { create: vi.fn() },
      orderActivity: { create: vi.fn() },
    },
    requireContext: vi.fn(),
    assertOrderAccess: vi.fn(),
    can: vi.fn(),
    logAudit: vi.fn(),
    commissionCostForOrders: vi.fn(),
  };
});

vi.mock('@/lib/db', () => ({ db }));
vi.mock('@/lib/geo-context', () => ({ requireContext: (...a: unknown[]) => requireContext(...a) }));
vi.mock('@/lib/rbac', () => ({
  ORDER_ACCESS_STATUS: { NOT_FOUND: 404, FORBIDDEN: 403 },
  assertOrderAccess: (...a: unknown[]) => assertOrderAccess(...a),
  assertOrderReadable: vi.fn(),
}));
vi.mock('@/lib/authorization', () => ({ can: (...a: unknown[]) => can(...a) }));
vi.mock('@/lib/audit', () => ({ logAudit: (...a: unknown[]) => logAudit(...a) }));
vi.mock('@/lib/commission', () => ({
  commissionCostForOrders: (...a: unknown[]) => commissionCostForOrders(...a),
}));

import { PATCH } from './finance/route';

const ORDER_ID = '11111111-2222-4333-8444-555555555555';

const ORDER = {
  id: ORDER_ID, companyId: 'c1', version: 7, currency: 'JOD', settlementStatus: 'PENDING',
  totalAmount: 26.5, sellingPrice: 26.5, quantity: 1, shippingCost: 0, discount: null, shippingRevenue: null,
  productCost: null, packagingCost: null, advertisingCost: null, otherCost: null, estimatedCostOfGoods: 0,
  refundAmount: null as number | null,
};

const patch = (body: unknown) =>
  PATCH(
    new Request(`http://localhost/api/orders/${ORDER_ID}/finance`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }),
    { params: Promise.resolve({ id: ORDER_ID }) }
  );

beforeEach(() => {
  vi.clearAllMocks();
  requireContext.mockResolvedValue({ user: { id: 'u1', name: 'هدى', role: 'FINANCE' }, companyId: 'c1', storeId: 's1' });
  can.mockReturnValue(true);
  commissionCostForOrders.mockResolvedValue(0);
  // The door READ the order PENDING …
  assertOrderAccess.mockResolvedValue({ allowed: true, order: { ...ORDER } });
  // … and «استلمت منه» committed SETTLED right after, without raising the version.
  stored.row = { ...ORDER, settlementStatus: 'SETTLED' };
});

describe('a PATCH that read PENDING while the row is now SETTLED', () => {
  it.each([
    ['PARTIALLY_SETTLED', { amount: 5 }],
    ['CANCELLED', {}],
  ] as const)('→ %s: writes nothing and answers the conflict', async (to, extra) => {
    const res = await patch({ expectedVersion: 7, settlementStatus: to, ...extra });
    expect(res.status).toBe(409);
    expect((await res.json()).code).toBe('VERSION_CONFLICT');

    expect(stored.row.settlementStatus, 'التسوية انكتب فوقها').toBe('SETTLED');
    expect(db.financialTransaction.create).not.toHaveBeenCalled();
    expect(db.orderStatusLog.create).not.toHaveBeenCalled();
    expect(db.orderActivity.create).not.toHaveBeenCalled();
    expect(logAudit).not.toHaveBeenCalled();
  });

  it('and the same PATCH on a row still PENDING is written as before', async () => {
    stored.row = { ...ORDER };
    const res = await patch({ expectedVersion: 7, settlementStatus: 'PARTIALLY_SETTLED', amount: 5 });
    expect(res.status).toBe(200);
    expect(stored.row.settlementStatus).toBe('PARTIALLY_SETTLED');
    expect(db.financialTransaction.create).toHaveBeenCalledTimes(1);
  });
});
