import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * A-082 (F-50) — A HAND-COLLECTED ORDER MOVED OUT OF SETTLED BY THE SCREENLESS DOOR IS NOT COLLECTED TWICE.
 *
 * `PATCH /api/orders/[id]/finance` has no screen and may move a SETTLED order to REFUNDED or PARTIALLY_REFUNDED with no
 * wallet movement: the 26.500 that «استلمت منه» put in the wallet stays there. The two doors that take money in asked only
 * «not SETTLED», so the order then looked uncollected and «استلمت منه» put its money in a wallet a SECOND time.
 *
 * The orders are held by a fake whose conditional update APPLIES the route's own WHERE to the stored state, so the refusals
 * below come from the route's filters, not from a mock that was told the answer.
 */

const { db, requireContext, requirePermission, logAudit, recordMovement, markPayableForOrders, world } = vi.hoisted(() => {
  const world = { status: new Map<string, string>(), stale: null as string | null };
  type Where = { id: { in: string[] }; settlementStatus?: { not?: string }; NOT?: { settlementStatus?: { in?: string[] } } };
  const db = {
    wallet: { findFirst: vi.fn() },
    order: {
      findMany: vi.fn(),
      // A conditional update over the stored state: only the rows the WHERE takes are claimed, and claiming settles them.
      updateMany: vi.fn(async ({ where }: { where: Where; data: unknown }) => {
        const free = where.id.in.filter((id) => {
          const s = world.status.get(id) ?? '';
          if (where.settlementStatus?.not !== undefined && s === where.settlementStatus.not) return false;
          if (where.NOT?.settlementStatus?.in?.includes(s)) return false;
          return true;
        });
        free.forEach((id) => world.status.set(id, 'SETTLED'));
        return { count: free.length };
      }),
    },
    orderActivity: { create: vi.fn() },
    statementLine: { findMany: vi.fn(async () => []) },
    settlementMatch: { findMany: vi.fn(async () => []) },
    $transaction: vi.fn(async (fn: (tx: unknown) => unknown) => fn(db)),
  };
  return {
    db, world,
    requireContext: vi.fn(), requirePermission: vi.fn(), logAudit: vi.fn(),
    recordMovement: vi.fn(), markPayableForOrders: vi.fn(),
  };
});

vi.mock('@/lib/db', () => ({ db }));
vi.mock('@/lib/geo-context', () => ({ requireContext: (...a: unknown[]) => requireContext(...a) }));
vi.mock('@/lib/authorization', () => ({ requirePermission: (...a: unknown[]) => requirePermission(...a), can: () => true }));
vi.mock('@/lib/audit', () => ({ logAudit: (...a: unknown[]) => logAudit(...a) }));
vi.mock('@/lib/wallets', async (orig) => ({
  ...(await orig<typeof import('@/lib/wallets')>()),
  recordMovement: (...a: unknown[]) => recordMovement(...a),
}));
vi.mock('@/lib/commission', async (orig) => ({
  ...(await orig<typeof import('@/lib/commission')>()),
  markPayableForOrders: (...a: unknown[]) => markPayableForOrders(...a),
}));

import { POST } from './route';
import { isValidSettlementTransition } from '@/lib/finance-workflow';
import { stillSettlableWhere } from '@/lib/settlement-decisions';

const ORDER_A = '11111111-1111-4111-8111-111111111111';
const WALLET = '33333333-3333-4333-8333-333333333333';

const press = () =>
  POST(
    new Request('http://localhost/x', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ orderIds: [ORDER_A], walletId: WALLET, note: 'استلمت منه نقداً' }),
    })
  );

/** A delivered order nobody carried — the hand door's own case — of 26.500 JOD. */
const order = () => ({
  id: ORDER_A, orderNumber: 'JO-2026-0001', merchantRef: 'JO-2026-0001', trackingNumber: null, deliveryProviderId: null,
  currency: 'JOD', shippingStatus: 'DELIVERED',
  // What the door reads: the stored state, or a stale read taken before another door wrote.
  settlementStatus: world.stale ?? world.status.get(ORDER_A),
  totalAmount: 26.5, deliveryFee: 0, collectedAmount: null, priceIncludesDelivery: true, returnReceipt: null,
  items: [{ quantity: 1, freeQuantity: 0, unitPrice: 26.5, lineTotal: 26.5, discountShare: 0, deliveredQty: null }],
  deliveryProvider: null,
});

/** What the screenless door writes on the order: the state only — no wallet movement (route.ts of `orders/[id]/finance`). */
function theDoorMovesItOutOfSettled(to: 'REFUNDED' | 'PARTIALLY_REFUNDED') {
  const from = world.status.get(ORDER_A) as string;
  expect(isValidSettlementTransition(from, to), `الباب لسّا بيقبل ${from} → ${to}`).toBe(true);
  world.status.set(ORDER_A, to);
}

beforeEach(() => {
  vi.clearAllMocks();
  world.status = new Map([[ORDER_A, 'PENDING_COLLECTION']]);
  world.stale = null;
  requireContext.mockResolvedValue({ user: { id: 'u1' }, companyId: 'c1', storeId: 's1', country: { minorUnit: 3, currencyCode: 'JOD' } });
  requirePermission.mockResolvedValue({});
  db.wallet.findFirst.mockResolvedValue({ id: WALLET, name: 'صندوق الأردن', currencyCode: 'JOD' });
  db.order.findMany.mockImplementation(async () => [order()]);
  db.orderActivity.create.mockResolvedValue({});
  recordMovement.mockResolvedValue({ id: 'm1' });
  markPayableForOrders.mockResolvedValue(0);
});

describe('a hand-collected order moved out of SETTLED by the door is not collected twice', () => {
  it.each(['PARTIALLY_REFUNDED', 'REFUNDED'] as const)('→ %s: «استلمت منه» refuses it, and the money is in the wallet once', async (to) => {
    const first = await press();
    expect(first.status).toBe(200);
    expect(world.status.get(ORDER_A)).toBe('SETTLED');
    expect(recordMovement).toHaveBeenCalledTimes(1);

    theDoorMovesItOutOfSettled(to);

    const second = await press();
    const body = await second.json();
    expect(second.status).toBe(409);
    expect(body.code).toBe('ALREADY_SETTLED');
    expect(body.error).toContain('JO-2026-0001');
    // Still the one movement of the first press: 26.500 in the wallet, not 53.000.
    expect(recordMovement).toHaveBeenCalledTimes(1);
    expect(world.status.get(ORDER_A)).toBe(to);
  });

  it('and the conditional claim refuses it too, when the door wrote between the read and the claim', async () => {
    await press();
    theDoorMovesItOutOfSettled('PARTIALLY_REFUNDED');
    // The pre-check read the order before the door wrote: only the claim inside the transaction can stop it now.
    world.stale = 'PENDING_COLLECTION';

    const second = await press();
    expect(second.status).toBe(409);
    expect((await second.json()).code).toBe('ALREADY_SETTLED');
    expect(recordMovement).toHaveBeenCalledTimes(1);
    expect(world.status.get(ORDER_A)).toBe('PARTIALLY_REFUNDED');
  });
});

describe('and a statement approval does not settle it again either', () => {
  /** The settlement part of the approval's claim, read against one stored state. */
  const takes = (status: string) => {
    const w = stillSettlableWhere('c1', [ORDER_A]) as { settlementStatus?: { not?: string; notIn?: string[] } };
    if (w.settlementStatus?.not === status) return false;
    if (w.settlementStatus?.notIn?.includes(status)) return false;
    return true;
  };

  it('a refund state counts as settled; an order still owed is taken as before', () => {
    expect(takes('SETTLED')).toBe(false);
    expect(takes('REFUNDED')).toBe(false);
    expect(takes('PARTIALLY_REFUNDED')).toBe(false);
    for (const owed of ['PENDING', 'PENDING_COLLECTION', 'COLLECTED', 'UNSETTLED', 'PARTIALLY_SETTLED']) expect(takes(owed), owed).toBe(true);
  });
});
