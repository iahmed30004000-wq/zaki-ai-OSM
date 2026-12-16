import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Prisma } from '@prisma/client';

/**
 * AUDIT (shipping) — the returns desk's door (`POST /api/ops/returns` → `receiveReturn`, `src/lib/return-receipt.ts`).
 *
 * The returns screen offers four states only (`RETURN_STATUSES`: RETURN_REQUESTED · RETURNED · FAILED_DELIVERY ·
 * PARTIALLY_DELIVERED). The door itself reads the order by id and refuses ONE combination (DELIVERED + SETTLED,
 * `return-receipt.ts:177`). Every other order of the store — one that never left the warehouse, one on the road
 * again after a second attempt — is written RETURNED, its reservation zeroed, its commission reversed and its
 * settlement taken out of the chase («NOT_APPLICABLE»), with nothing asking what the screen had shown.
 *
 * The CORRECT behaviour asserted here: a return is received only for a parcel that is in one of the states the
 * desk works on; anything else is refused (409) and nothing is written.
 *
 * Mocks copied from `src/app/api/ops/returns-and-holds-refuse-what-is-not-theirs.test.ts`.
 */

const { db, requireContext, requirePermission, logAudit, reverseForOrder, reserveOrderLines, releaseOrderLines } = vi.hoisted(() => ({
  reverseForOrder: vi.fn(async (..._a: unknown[]) => 1),
  reserveOrderLines: vi.fn(async (..._a: unknown[]) => undefined),
  releaseOrderLines: vi.fn(async (..._a: unknown[]) => undefined),
  db: {
    order: { findFirst: vi.fn(), findMany: vi.fn(), update: vi.fn(), count: vi.fn(async () => 0), groupBy: vi.fn(async () => []) },
    deliveryProvider: { findMany: vi.fn(async () => []) },
    user: { findMany: vi.fn(async () => []) },
    returnReceipt: { create: vi.fn() },
    inventoryMovement: { findFirst: vi.fn(), create: vi.fn() },
    productionBatch: { findFirst: vi.fn(), create: vi.fn(), aggregate: vi.fn() },
    orderItem: { updateMany: vi.fn() },
    orderAddOn: { updateMany: vi.fn() },
    orderNote: { create: vi.fn() },
    orderActivity: { create: vi.fn() },
    deliveryFee: { findFirst: vi.fn() },
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    $transaction: vi.fn(async (fn: any) => fn(db)),
  },
  requireContext: vi.fn(),
  requirePermission: vi.fn(),
  logAudit: vi.fn(),
}));

vi.mock('@/lib/db', () => ({ db }));
vi.mock('@/lib/geo-context', () => ({ requireContext: (...a: unknown[]) => requireContext(...a) }));
vi.mock('@/lib/authorization', () => ({ can: () => true, requirePermission: (...a: unknown[]) => requirePermission(...a) }));
vi.mock('@/lib/audit', () => ({ logAudit: (...a: unknown[]) => logAudit(...a) }));
vi.mock('@/lib/commission', () => ({ reverseForOrder }));
vi.mock('@/lib/reservation', () => ({ reserveOrderLines, releaseOrderLines }));

import { POST as receiveReturn } from '@/app/api/ops/returns/route';

const ORDER_ID = '77777777-7777-4777-8777-777777777777';

const stored = (over: Record<string, unknown> = {}) => ({
  id: ORDER_ID, orderNumber: 'ORD-1', shippingStatus: 'RETURN_REQUESTED', settlementStatus: 'PENDING_COLLECTION',
  regionId: 'r1', deliveryProviderId: 'dp1', returnReceipt: null,
  items: [{ id: 'i1', productId: 'p1', productName: 'منتج تجريبي', quantity: 3, freeQuantity: 0 }],
  ...over,
});

const receive = async () => {
  const res = await receiveReturn(
    new Request('http://localhost/x', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ orderId: ORDER_ID, receivedQty: 3, countedAndInspected: true }),
    })
  );
  return { status: res.status, body: (await res.json()) as Record<string, unknown> };
};

beforeEach(() => {
  vi.clearAllMocks();
  requireContext.mockResolvedValue({
    user: { id: 'u1', name: 'موظف تجريبي', role: 'WAREHOUSE', status: 'ACTIVE' },
    companyId: 'c1', storeId: 's1',
    country: { minorUnit: 3, currencyCode: 'JOD', allowNegativeStock: false },
  });
  requirePermission.mockResolvedValue({});
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  db.returnReceipt.create.mockImplementation(async ({ data }: any) => ({ id: 'rr1', ...data }));
  // A parcel that never left has no SALE movement; one that was delivered has.
  db.inventoryMovement.findFirst.mockResolvedValue(null);
  db.productionBatch.findFirst.mockResolvedValue({ costPerUnit: 4 });
  db.productionBatch.create.mockResolvedValue({ id: 'b-ret' });
  db.productionBatch.aggregate.mockResolvedValue({ _sum: { quantityRemaining: 12 } });
  db.orderItem.updateMany.mockResolvedValue({ count: 1 });
  db.orderAddOn.updateMany.mockResolvedValue({ count: 0 });
  db.order.update.mockResolvedValue({});
  db.orderNote.create.mockResolvedValue({});
  db.deliveryFee.findFirst.mockResolvedValue({ fee: '2', lateThresholdDays: 3, returnFee: '1.5' });
});

describe('the returns desk receives only what is in its own states', () => {
  it('control — an ordinary return (RETURN_REQUESTED) is received', async () => {
    db.order.findFirst.mockResolvedValue(stored());
    const res = await receive();
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    expect(db.returnReceipt.create).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['a confirmed order still in the warehouse (NOT_READY — never batched, never shipped)', { shippingStatus: 'NOT_READY', settlementStatus: 'NOT_APPLICABLE', shippedAt: null }],
    ['a parcel waiting on the trolley (READY_FOR_PICKUP — not handed to the courier)', { shippingStatus: 'READY_FOR_PICKUP', settlementStatus: 'PENDING_COLLECTION', shippedAt: null }],
    ['a parcel sent out again after a failed attempt (SHIPPED — the stale returns list still showed «فشل التوصيل»)', { shippingStatus: 'SHIPPED', settlementStatus: 'PENDING_COLLECTION' }],
  ])('refuses %s, and writes nothing', async (_name, state) => {
    db.order.findFirst.mockResolvedValue(stored(state));

    const res = await receive();

    const wrote = db.order.update.mock.calls[0]?.[0]?.data ?? null;
    expect(
      { status: res.status, receipt: db.returnReceipt.create.mock.calls.length, orderWrite: wrote, commissionReversed: reverseForOrder.mock.calls.length },
      JSON.stringify(res.body)
    ).toEqual({ status: 409, receipt: 0, orderWrite: null, commissionReversed: 0 });
  });
});

/**
 * F-19 — added with the fix (the audit's proof above is unchanged). D-14 is not answered yet, so the step is built on its option
 * «أ», the plan's default: a parcel «تم التسليم» whose money is not settled is still received at the desk.
 */
describe('F-19 — the states the desk receives in, and the one D-14 decides', () => {
  it.each([['FAILED_DELIVERY'], ['RETURNED'], ['PARTIALLY_DELIVERED']])('receives a parcel at %s — one of the pending list’s own states', async (shippingStatus) => {
    db.order.findFirst.mockResolvedValue(stored({ shippingStatus }));
    const res = await receive();
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    expect(db.returnReceipt.create).toHaveBeenCalledTimes(1);
  });

  it('D-14 «أ» — a parcel «تم التسليم» not yet settled is still received', async () => {
    db.order.findFirst.mockResolvedValue(stored({ shippingStatus: 'DELIVERED', settlementStatus: 'PENDING_COLLECTION' }));
    const res = await receive();
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    expect(db.returnReceipt.create).toHaveBeenCalledTimes(1);
  });

  it('a delivered and settled parcel keeps its own refusal (DELIVERED_AND_SETTLED), not the new one', async () => {
    db.order.findFirst.mockResolvedValue(stored({ shippingStatus: 'DELIVERED', settlementStatus: 'SETTLED' }));
    const res = await receive();
    expect(res.status).toBe(409);
    expect(res.body.code).toBe('DELIVERED_AND_SETTLED');
  });

  it.each([['OUT_FOR_DELIVERY'], ['CANCELLED'], ['PACKING']])('refuses %s with NOT_A_RETURN and writes nothing', async (shippingStatus) => {
    db.order.findFirst.mockResolvedValue(stored({ shippingStatus }));
    const res = await receive();
    expect(res.status).toBe(409);
    expect(res.body.code).toBe('NOT_A_RETURN');
    expect(db.returnReceipt.create).not.toHaveBeenCalled();
    expect(db.order.update).not.toHaveBeenCalled();
    expect(reverseForOrder).not.toHaveBeenCalled();
  });
});

/**
 * F-19 round 1 — the state is read BEFORE the transaction, so the check alone is not the guard: a parcel sent out again between the
 * read and the write (the courier's poll, «تحويل», a second attempt) was still written «مرتجع». The order's own write is now
 * conditional on the receivable states, and when it matches nothing the whole receipt rolls back.
 *
 * The transaction here keeps what the callback wrote aside and commits it only when the callback returns — a throw is a rollback,
 * as in the database. The «database» holds one live status; the order's write matches only what its `where` asks.
 */
describe('F-19 — the order sent out again between the read and the write is not received', () => {
  it('answers 409 NOT_A_RETURN, and no receipt, no stock and no order write is committed', async () => {
    let live = 'FAILED_DELIVERY';
    const committed: string[] = [];
    const written: string[] = [];
    db.order.findFirst.mockImplementation(async () => {
      const read = stored({ shippingStatus: live });
      live = 'SHIPPED'; // the re-ship commits right after the desk read the order
      return read;
    });
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    db.order.update.mockImplementation(async ({ where }: any) => {
      const states: string[] | undefined = where?.shippingStatus?.in;
      if (states && !states.includes(live)) {
        throw new Prisma.PrismaClientKnownRequestError('No record was found for an update.', { code: 'P2025', clientVersion: 'test' });
      }
      return {};
    });
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    db.$transaction.mockImplementationOnce(async (fn: any) => {
      const pending: string[] = [];
      const WRITE = /^(create|createMany|update|updateMany|upsert|delete|deleteMany)$/;
      const tx = new Proxy(db, {
        get(target, model) {
          const m = (target as Record<string | symbol, unknown>)[model];
          if (!m || typeof m !== 'object') return m;
          return new Proxy(m as Record<string, unknown>, {
            get(mt, op) {
              const f = mt[op as string];
              if (typeof f !== 'function' || !WRITE.test(String(op))) return f;
              return async (...a: unknown[]) => {
                const r = await (f as (...x: unknown[]) => unknown)(...a);
                pending.push(`${String(model)}.${String(op)}`);
                written.push(`${String(model)}.${String(op)}`);
                return r;
              };
            },
          });
        },
      });
      const out = await fn(tx);
      committed.push(...pending);
      return out;
    });

    const res = await receive();

    expect({ status: res.status, code: res.body.code, committed }, JSON.stringify(res.body)).toEqual({ status: 409, code: 'NOT_A_RETURN', committed: [] });
    // The receipt WAS written inside the transaction before the order's own write refused — the rollback is what keeps it out.
    expect(written).toContain('returnReceipt.create');
    expect(reverseForOrder).not.toHaveBeenCalled();
  });

  it('the order write asks for the receivable states in every receipt', async () => {
    db.order.findFirst.mockResolvedValue(stored({ shippingStatus: 'RETURNED' }));
    const res = await receive();
    expect(res.status).toBe(201);
    const where = db.order.update.mock.calls[0]?.[0]?.where as { id: string; shippingStatus?: { in: string[] } };
    expect(where.id).toBe(ORDER_ID);
    expect([...(where.shippingStatus?.in ?? [])].sort()).toEqual(['DELIVERED', 'FAILED_DELIVERY', 'PARTIALLY_DELIVERED', 'RETURNED', 'RETURN_REQUESTED']);
  });
});
