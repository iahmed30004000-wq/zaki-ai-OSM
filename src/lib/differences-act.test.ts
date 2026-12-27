import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * «ما طلع مع الشركة» ← رجع للتجهيز، وما انحسب مرتجع بأي تقرير (item د, the board's own test) — and the two other small doors.
 */

const h = vi.hoisted(() => {
  const tx = {
    order: { updateMany: vi.fn() },
    orderActivity: { count: vi.fn(), create: vi.fn() },
    orderStatusLog: { create: vi.fn() },
    returnReceipt: { create: vi.fn() },
    statementLine: { findMany: vi.fn(async () => [] as unknown[]) },
    settlementMatch: { findMany: vi.fn(async () => [] as unknown[]) },
  };
  return {
    tx,
    db: {
      order: { findFirst: vi.fn() },
      orderActivity: { create: vi.fn() },
      $transaction: vi.fn(async (fn: (t: typeof tx) => unknown) => fn(tx)),
    },
    settings: { enabled: true, returnHandoverDays: 2, pickupHours: 48, missingStatementDays: 7 },
    reader: vi.fn(),
    notify: vi.fn(async () => 1),
    audit: vi.fn(async () => undefined),
    shelf: vi.fn(async () => undefined),
    cancel: vi.fn(),
  };
});
vi.mock('./couriers/remote-cancel', async (orig) => ({ ...((await orig()) as Record<string, unknown>), cancelAtCourier: h.cancel }));
vi.mock('./db', () => ({ db: h.db, default: h.db }));
vi.mock('./audit', () => ({ logAudit: h.audit }));
vi.mock('./notification', () => ({ createNotification: h.notify }));
vi.mock('./erp/shadow-shelf', () => ({ shadowShelf: h.shelf }));
vi.mock('./differences-box-settings', () => ({ differencesSettings: async () => h.settings }));
vi.mock('./differences-box', async (orig) => {
  const real = (await orig()) as Record<string, unknown>;
  return {
    ...real,
    ORDER_KIND_READERS: { RETURN_NOT_RECEIVED: h.reader, NOT_PICKED_UP: h.reader, MISSING_STATEMENT: h.reader },
    forgetDifferencesCount: vi.fn(),
  };
});

import { actOnDifference } from './differences-act';

const shippedAt = new Date('2026-12-24T08:00:00Z');
const user = { id: 'u1', role: 'OWNER' };
const row = (kind: string, waitingSince: string | null = null) => ({ rows: [{ kind, id: `${kind}:o1`, orderId: 'o1', orderNumber: 'ORD-7', amount: 30, statement: null, matchId: null, since: null, waitingSince }], truncated: false });

beforeEach(() => {
  vi.clearAllMocks();
  h.settings.enabled = true;
  h.db.order.findFirst.mockResolvedValue({
    id: 'o1', shippingStatus: 'SHIPPED', shippedAt, shippingBatchId: 'b1', version: 4,
    trackingNumber: 'BAR-1', labelPrintedAt: new Date('2026-12-24T07:00:00Z'), deliveryProviderId: 'p1', merchantRef: 'ZK-7',
    courierSendStartedAt: new Date('2026-12-23T07:00:00Z'), shippingBatch: { batchNumber: 'B-9' },
  });
  h.cancel.mockResolvedValue({ kind: 'CANCELLED', barcode: 'BAR-1', courier: 'الباشا' });
  h.tx.statementLine.findMany.mockResolvedValue([]);
  h.tx.settlementMatch.findMany.mockResolvedValue([]);
  h.tx.order.updateMany.mockResolvedValue({ count: 1 });
  h.tx.orderActivity.count.mockResolvedValue(0);
});

describe('«ما طلع مع الشركة»', () => {
  it('goes back to the packed shelf, off its trolley, held until today — and nothing about it is a return', async () => {
    h.reader.mockResolvedValue(row('NOT_PICKED_UP'));
    const now = new Date('2026-12-27T12:00:00Z');
    const done = await actOnDifference({ kind: 'NOT_PICKED_UP', orderId: 'o1', companyId: 'c1', storeId: 's1', user, now });
    expect(done).toEqual({ ok: true, orderNumber: 'ORD-7' });

    const [{ where, data }] = h.tx.order.updateMany.mock.calls[0] as unknown as [{ where: Record<string, unknown>; data: Record<string, unknown> }];
    // Only while it is exactly as read.
    expect(where).toMatchObject({ id: 'o1', companyId: 'c1', storeId: 's1', shippingStatus: 'SHIPPED', shippedAt, shippingBatchId: 'b1', version: 4, deliveredAt: null, returnedAt: null });
    expect(data).toMatchObject({ shippingStatus: 'READY_FOR_PICKUP', shippedAt: null, shippingBatchId: null, shipHoldUntil: now, shipHoldReason: 'ما طلع مع الشركة' });
    // The company cancelled its waybill FIRST: its barcode and the printed label go (the next send makes new ones).
    expect(h.cancel).toHaveBeenCalledWith({ companyId: 'c1', deliveryProviderId: 'p1', trackingNumber: 'BAR-1', courierSendStartedAt: expect.any(Date) });
    expect(data).toMatchObject({ trackingNumber: null, courierSendStartedAt: null, labelPrintedAt: null });
    // Not a return in any report: no return status, no return time, no receipt, no refusal.
    const written = JSON.stringify(data);
    expect(written).not.toMatch(/RETURN|returnedAt|rejection|REJECTED|CANCELLED/);
    expect(h.tx.returnReceipt.create).not.toHaveBeenCalled();
    expect(h.tx.orderStatusLog.create.mock.calls[0][0]).toMatchObject({ data: { previousValue: 'SHIPPED', newValue: 'READY_FOR_PICKUP' } });
    const activity = h.tx.orderActivity.create.mock.calls[0][0] as { data: { action: string; metadata: string } };
    expect(activity.data.action).toBe('TAKEN_OFF_BATCH');
    expect(JSON.parse(activity.data.metadata)).toMatchObject({ door: 'NOT_PICKED_UP', stock: 'KEPT', batch: 'B-9', barcode: 'BAR-1', courierCancelled: true });
    expect(h.shelf).toHaveBeenCalledWith(h.tx, 'o1');
  });

  it.each([
    [{ kind: 'REFUSED', said: 'الطرد مستلم', courier: 'الباشا' }, 'COURIER_REFUSED'],
    [{ kind: 'UNKNOWN', courier: 'الباشا' }, 'COURIER_UNSURE'],
    [{ kind: 'IN_FLIGHT' }, 'SEND_IN_FLIGHT'],
  ])('the company does not clearly cancel (%o) → it has the parcel, or nobody knows: nothing changes', async (remote, code) => {
    h.reader.mockResolvedValue(row('NOT_PICKED_UP'));
    h.cancel.mockResolvedValue(remote);
    expect(await actOnDifference({ kind: 'NOT_PICKED_UP', orderId: 'o1', companyId: 'c1', storeId: 's1', user })).toMatchObject({ ok: false, status: 409, code });
    expect(h.db.$transaction).not.toHaveBeenCalled();
    expect(h.audit).not.toHaveBeenCalled();
  });

  it('a statement came to name it meanwhile → undone inside the write; the company\'s cancel is said plainly and audited', async () => {
    h.reader.mockResolvedValue(row('NOT_PICKED_UP'));
    h.tx.statementLine.findMany.mockResolvedValue([{ id: 'l1', statementId: 'st1', barcode: 'BAR-1', merchantRef: null }]);
    h.tx.settlementMatch.findMany.mockResolvedValue([{ statementLineId: 'l1', result: 'MATCHED' }]);
    expect(await actOnDifference({ kind: 'NOT_PICKED_UP', orderId: 'o1', companyId: 'c1', storeId: 's1', user })).toMatchObject({ ok: false, code: 'COURIER_CANCELLED_ORDER_MOVED' });
    expect(h.tx.orderActivity.create).not.toHaveBeenCalled();
    expect((h.audit.mock.calls[0] as unknown as [{ action: string }])[0].action).toBe('DIFFERENCE_COURIER_CANCELLED_ORDER_MOVED');
  });

  it('the courier wrote about it meanwhile → nothing stays written (the transaction is undone) and the answer says so', async () => {
    h.reader.mockResolvedValue(row('NOT_PICKED_UP'));
    h.tx.orderActivity.count.mockResolvedValue(1);
    const done = await actOnDifference({ kind: 'NOT_PICKED_UP', orderId: 'o1', companyId: 'c1', storeId: 's1', user });
    // Their waybill was cancelled before the write: the answer says so, and the audit keeps it.
    expect(done).toMatchObject({ ok: false, status: 409, code: 'COURIER_CANCELLED_ORDER_MOVED' });
    expect(h.tx.orderActivity.create).not.toHaveBeenCalled();
  });

  it('the order moved before the write → refused, nothing written', async () => {
    h.reader.mockResolvedValue(row('NOT_PICKED_UP'));
    h.tx.order.updateMany.mockResolvedValue({ count: 0 });
    h.cancel.mockResolvedValue({ kind: 'NOT_NEEDED' });
    expect(await actOnDifference({ kind: 'NOT_PICKED_UP', orderId: 'o1', companyId: 'c1', storeId: 's1', user })).toMatchObject({ ok: false, code: 'ORDER_MOVED_ON' });
    expect(h.tx.orderStatusLog.create).not.toHaveBeenCalled();
  });

  it('no longer a difference of that kind (the box asked again) → refused before anything is read or written', async () => {
    h.reader.mockResolvedValue({ rows: [], truncated: false });
    expect(await actOnDifference({ kind: 'NOT_PICKED_UP', orderId: 'o1', companyId: 'c1', storeId: 's1', user })).toMatchObject({ ok: false, code: 'NOT_A_DIFFERENCE' });
    expect(h.db.$transaction).not.toHaveBeenCalled();
    expect(h.cancel).not.toHaveBeenCalled();
  });
});

describe('the box off → every door refuses', () => {
  it.each(['RETURN_NOT_RECEIVED', 'NOT_PICKED_UP', 'MISSING_STATEMENT'] as const)('%s', async (kind) => {
    h.settings.enabled = false;
    expect(await actOnDifference({ kind, orderId: 'o1', companyId: 'c1', storeId: 's1', user })).toMatchObject({ ok: false, code: 'DIFFERENCES_OFF' });
    expect(h.reader).not.toHaveBeenCalled();
  });
});

describe('«مهمة للمخزن» and «كشف ناقص؟»', () => {
  it('«مهمة للمخزن»: a notice to who receives returns with the order NUMBER only, and the mark that lets the row wait', async () => {
    h.reader.mockResolvedValue(row('RETURN_NOT_RECEIVED'));
    expect(await actOnDifference({ kind: 'RETURN_NOT_RECEIVED', orderId: 'o1', companyId: 'c1', storeId: 's1', user })).toMatchObject({ ok: true });
    expect(h.db.orderActivity.create.mock.calls[0][0]).toMatchObject({ data: { action: 'RETURN_WAREHOUSE_TASK', orderId: 'o1' } });
    const note = (h.notify.mock.calls[0] as unknown as [Record<string, unknown>])[0];
    expect(note).toMatchObject({ audience: { permission: 'ops.returns' }, type: 'RETURN_WAREHOUSE_TASK', storeId: 's1' });
    expect(String(note.message)).toContain('ORD-7');
    expect(h.db.$transaction).not.toHaveBeenCalled();
  });
  it('a row already handed on (waiting) → refused, nothing sent twice', async () => {
    h.reader.mockResolvedValue(row('RETURN_NOT_RECEIVED', '2026-12-26T10:00:00Z'));
    expect(await actOnDifference({ kind: 'RETURN_NOT_RECEIVED', orderId: 'o1', companyId: 'c1', storeId: 's1', user })).toMatchObject({ ok: false, code: 'ALREADY_HANDED_ON' });
    expect(h.notify).not.toHaveBeenCalled();
  });
  it('«كشف ناقص؟»: «طالِب الشركة به» on the order — the statement screen\'s own mark', async () => {
    h.reader.mockResolvedValue(row('MISSING_STATEMENT'));
    expect(await actOnDifference({ kind: 'MISSING_STATEMENT', orderId: 'o1', companyId: 'c1', storeId: 's1', user })).toMatchObject({ ok: true });
    expect(h.db.orderActivity.create.mock.calls[0][0]).toMatchObject({ data: { action: 'STATEMENT_CHASE_COURIER' } });
    expect(h.notify).not.toHaveBeenCalled();
  });
});
