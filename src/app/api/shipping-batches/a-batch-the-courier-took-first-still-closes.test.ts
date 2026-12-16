import { beforeEach, describe, expect, it, vi } from 'vitest';
import { WITH_THE_COURIER } from '@/lib/batch-steps';

/**
 * ═══════════════════════════════════════════════════════════════════════
 * DEFINITION OF DONE
 *
 * 07/12: BATCH-2026-0046 could not be closed. The courier's feed (`apply-event.ts`) had already moved every parcel from
 * «جاهز للاستلام» to «قيد التوصيل» when the driver scanned it, so «إغلاق الشحنة — سُلّمت للشركة» found no parcel waiting for
 * pickup and refused the batch as empty — forever. The owner: «إي، صلّحه».
 *
 *  1. No parcel waiting for pickup, but parcels the courier already has (shipped, on the road, delivered, returned): the
 *     batch closes (200), and NO order is stamped, logged or announced — each already holds its later status.
 *  2. The audit row says how many were already with the courier.
 *  3. A batch with none waiting and none with the courier is still empty: 409 EMPTY_BATCH, as before.
 *  4. The count is read inside the session's company and store, on this batch, over the courier's statuses only.
 *  5. A mixed batch (some waiting, some already out) is unchanged: the waiting ones are stamped, the rest left alone.
 *
 * Blockers: no money arithmetic, no order status written by this path, the batch still moves one step forward only.
 * ═══════════════════════════════════════════════════════════════════════
 */

const { db, requireContext, can, logAudit, emitAppEvent } = vi.hoisted(() => ({
  db: {
    shippingBatch: { findFirst: vi.fn(), updateMany: vi.fn(), findUniqueOrThrow: vi.fn() },
    order: { updateMany: vi.fn(), findMany: vi.fn(), count: vi.fn() },
    orderStatusLog: { createMany: vi.fn() },
    orderChangeRequest: { findMany: vi.fn() },
    deliveryProvider: { findFirst: vi.fn() },
    $transaction: vi.fn(),
    // F-19 · A-048 (round 1): the handover locks its batch row first (`SELECT … FOR UPDATE`) — a mock for the lock, no behaviour.
    $queryRaw: vi.fn(async () => [] as unknown[]),
  },
  requireContext: vi.fn(),
  can: vi.fn(),
  logAudit: vi.fn(),
  emitAppEvent: vi.fn(async (..._a: unknown[]) => 1),
}));

vi.mock('@/lib/db', () => ({ db }));
vi.mock('@/lib/geo-context', () => ({ requireContext: (...a: unknown[]) => requireContext(...a) }));
vi.mock('@/lib/authorization', () => ({ can: (...a: unknown[]) => can(...a), requirePermission: vi.fn() }));
vi.mock('@/lib/audit', () => ({ logAudit: (...a: unknown[]) => logAudit(...a) }));
vi.mock('@/lib/pii-alert', () => ({ noteCustomersHandedOut: vi.fn() }));
vi.mock('@/lib/apps/events', () => ({ emitAppEvent: (...a: unknown[]) => emitAppEvent(...a) }));

import { PATCH } from './[id]/route';

const BATCH = (over: Record<string, unknown> = {}) => ({
  id: 'b1', companyId: 'c1', storeId: 's1', status: 'READY', shippedAt: null, batchNumber: 'BATCH-2026-0046', deliveryProviderId: null, ...over,
});

const patch = async (body: Record<string, unknown>) => {
  const res = await PATCH(
    new Request('http://localhost/api/shipping-batches/b1', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }),
    { params: Promise.resolve({ id: 'b1' }) }
  );
  return { status: res.status, body: (await res.json()) as Record<string, unknown> };
};

beforeEach(() => {
  vi.clearAllMocks();
  requireContext.mockResolvedValue({ user: { id: 'u1', name: 'م', role: 'WAREHOUSE' }, companyId: 'c1', storeId: 's1' });
  can.mockReturnValue(true);
  db.shippingBatch.findFirst.mockResolvedValue(BATCH());
  db.shippingBatch.updateMany.mockResolvedValue({ count: 1 });
  db.shippingBatch.findUniqueOrThrow.mockResolvedValue(BATCH({ status: 'SHIPPED' }));
  db.order.findMany.mockResolvedValue([]); // nothing left «waiting for pickup»
  db.order.count.mockResolvedValue(25); // the driver scanned them all
  db.orderChangeRequest.findMany.mockResolvedValue([]);
  db.$transaction.mockImplementation(async (fn: (tx: unknown) => unknown) => fn(db));
});

describe('every parcel already with the courier', () => {
  it('the batch closes, and no order is stamped, logged or announced', async () => {
    const res = await patch({ status: 'SHIPPED' });

    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(db.shippingBatch.updateMany.mock.calls[0][0]).toMatchObject({
      where: { id: 'b1', companyId: 'c1', storeId: 's1', status: 'READY' },
      data: { status: 'SHIPPED' },
    });
    expect(db.order.updateMany, 'انكتبت حالة طلب').not.toHaveBeenCalled();
    expect(db.orderStatusLog.createMany).not.toHaveBeenCalled();
    expect(emitAppEvent, 'أُعلن شحن مرّة تانية').not.toHaveBeenCalled();
  });

  it('the audit row says how many were already with the courier', async () => {
    await patch({ status: 'SHIPPED' });
    expect(logAudit.mock.calls[0][0].newData).toMatchObject({ status: 'SHIPPED', alreadyWithCourier: 25 });
  });

  it('the count is this batch, this company and store, the courier statuses only', async () => {
    await patch({ status: 'SHIPPED' });
    const where = db.order.count.mock.calls[0][0].where;
    expect(where).toMatchObject({ shippingBatchId: 'b1', companyId: 'c1', storeId: 's1' });
    expect([...where.shippingStatus.in].sort()).toEqual([...WITH_THE_COURIER].sort());
    expect(where.shippingStatus.in).not.toContain('READY_FOR_PICKUP');
    expect(where.shippingStatus.in).not.toContain('CANCELLED');
    expect(where.shippingStatus.in).not.toContain('NOT_READY');
  });

  it('a press still waits for pending cancel/postpone answers first', async () => {
    db.orderChangeRequest.findMany.mockResolvedValue([{ order: { orderNumber: 'JO-1' } }]);
    const res = await patch({ status: 'SHIPPED' });
    expect(res.status).toBe(409);
    expect(res.body.code).toBe('PENDING_CHANGES');
  });
});

describe('a truly empty batch', () => {
  it('is still refused: 409 EMPTY_BATCH, nothing written, nothing in the audit', async () => {
    db.order.count.mockResolvedValue(0);
    const res = await patch({ status: 'SHIPPED' });
    expect(res.status).toBe(409);
    expect(res.body.code).toBe('EMPTY_BATCH');
    expect(db.order.updateMany).not.toHaveBeenCalled();
    expect(logAudit).not.toHaveBeenCalled();
  });
});

describe('a mixed batch', () => {
  it('stamps only the parcels waiting for pickup and does not count the rest', async () => {
    // F-19 · A-048 (round 1): the handover reads the whole trolley once — the row carries its status, and the one the courier took is in the read.
    const waiting = [{ id: 'o1', orderNumber: 'JO-1', totalAmount: 20, currency: 'JOD', trackingNumber: 'BC-1', shippingStatus: 'READY_FOR_PICKUP' },
      { id: 'o2', orderNumber: 'JO-2', totalAmount: 20, currency: 'JOD', trackingNumber: 'BC-2', shippingStatus: 'OUT_FOR_DELIVERY' }];
    db.order.findMany.mockResolvedValue(waiting);
    db.order.updateMany.mockResolvedValue({ count: 1 });
    db.orderStatusLog.createMany.mockResolvedValue({ count: 1 });

    const res = await patch({ status: 'SHIPPED' });

    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(db.order.updateMany.mock.calls[0][0].where.id).toEqual({ in: ['o1'] });
    expect(db.order.count).not.toHaveBeenCalled();
    expect(emitAppEvent).toHaveBeenCalledTimes(1);
    expect(logAudit.mock.calls[0][0].newData).not.toHaveProperty('alreadyWithCourier');
  });
});
