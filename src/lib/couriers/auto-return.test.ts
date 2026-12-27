import { beforeEach, describe, expect, it, vi } from 'vitest';
/**
 * «مرتجع تلقائي» FOR ONE PARCEL (item أ — `auto-deliver.ts` with `wanted: 'RETURNED'`).
 *
 * The company's «راجع» — its CODE — records «لم يستلم شيئاً» through the same door the person's «رفض / ملغى» uses: every unit refused,
 * signed by the bookkeeping account with the sweep's return note and its structured mark. Nothing here moves stock: the door's
 * «nothing taken» consumes nothing, and the shelf waits for the returns desk. A return a person once took back stays a person's.
 */
const { db, deliverMany, bookkeepingActor, deskAnnounceMode, announceDeskMoves } = vi.hoisted(() => ({
  db: {
    orderActivity: { findFirst: vi.fn() },
    order: { findFirst: vi.fn() },
    orderChangeRequest: { findFirst: vi.fn() },
    store: { findFirst: vi.fn() },
    country: { findUnique: vi.fn() },
  },
  deliverMany: vi.fn(),
  bookkeepingActor: vi.fn(),
  deskAnnounceMode: vi.fn(async () => 'OFF'),
  announceDeskMoves: vi.fn(async () => undefined),
}));
vi.mock('../db', () => ({ db }));
vi.mock('../parcel-tracking/deliver-many', async (orig) => ({ ...(await orig<typeof import('../parcel-tracking/deliver-many')>()), deliverMany }));
vi.mock('../cart-order-stand-down', () => ({ bookkeepingActor }));
vi.mock('../apps/desk-announce', () => ({ deskAnnounceMode, announceDeskMoves }));

import { autoDeliverParcel } from './auto-deliver';
import { AUTO_DELIVERY_DEFAULTS, AUTO_HOLD_AR, AUTO_RETURN_NOTE_AR, judgeAuto } from '../auto-delivery';
import { COURIER_SAID } from './courier-said';
import { RETURN_UNDO_ACTION } from '../return-undo-words';
import { DELIVERY_UNDO_ACTION } from '../delivery-undo-words';

const now = new Date('2026-12-27T12:00:00Z');
const said = (status = 'RETURNED', minutesAgo = 5) => ({
  newStatus: status,
  metadata: JSON.stringify({ rawStatus: 'RETURNED_BY_RECIPIENT', courierSaid: 'راجع' }),
  createdAt: new Date(now.getTime() - minutesAgo * 60_000),
});
const ctx = { actorId: 'u-books', minorUnitOf: vi.fn(async () => 2) };
const call = (over: Record<string, unknown> = {}) =>
  autoDeliverParcel({
    companyId: 'c1',
    storeId: 's1',
    order: { id: 'o1', shippingStatus: 'FAILED_DELIVERY' },
    liveStatus: 'RETURNED',
    mode: 'ON',
    settings: AUTO_DELIVERY_DEFAULTS,
    ctx,
    now,
    wanted: 'RETURNED',
    ...over,
  });

/** The newest word; and which «taken back» rows exist (a return undone, a delivery undone). */
const lines = (newest: ReturnType<typeof said> | null, undo: { ret?: boolean; del?: boolean } = {}) =>
  db.orderActivity.findFirst.mockImplementation(async (q: { where: { action: string } }) => {
    if (q.where.action === COURIER_SAID) return newest;
    if (q.where.action === RETURN_UNDO_ACTION && undo.ret) return { id: 'r1' };
    if (q.where.action === DELIVERY_UNDO_ACTION && undo.del) return { id: 'd1' };
    return null;
  });

beforeEach(() => {
  vi.clearAllMocks();
  lines(said());
  db.order.findFirst.mockResolvedValue({ shippingStatus: 'FAILED_DELIVERY', deliveredAt: null, returnedAt: null, _count: { items: 2 } });
  db.orderChangeRequest.findFirst.mockResolvedValue(null);
  deliverMany.mockResolvedValue({ delivered: 1, refused: 0, results: [{ orderId: 'o1', orderNumber: 'X-1', ok: true }] });
  deskAnnounceMode.mockResolvedValue('OFF');
});

describe('ON — the company said «راجع»', () => {
  it('records the return once through the door: nothing taken, the books sign, the return note and mark, no amount', async () => {
    expect(await call()).toEqual({ kind: 'RETURNED' });
    expect(deliverMany).toHaveBeenCalledTimes(1);
    const input = deliverMany.mock.calls[0][1];
    expect(input).toMatchObject({ userId: 'u-books', orderIds: ['o1'], outcome: 'NONE', note: AUTO_RETURN_NOTE_AR, automatedBy: 'AUTO_RETURN' });
    expect(JSON.stringify(input)).not.toMatch(/amount|collected/i);
  });

  it('a return a person once took back is left for a person — a delivery undone is not that', async () => {
    lines(said(), { ret: true });
    expect(await call()).toEqual({ kind: 'HELD', reason: AUTO_HOLD_AR.UNDONE });
    lines(said(), { del: true });
    expect(await call()).toEqual({ kind: 'RETURNED' });
  });

  it('the live answer and the newest saved line must both be «راجع»', async () => {
    expect(await call({ liveStatus: 'DELIVERED' })).toEqual({ kind: 'HELD', reason: AUTO_HOLD_AR.NOT_NOW_RETURN });
    lines(said('POSTPONED'));
    expect(await call()).toEqual({ kind: 'HELD', reason: AUTO_HOLD_AR.NOT_NOW_RETURN });
    expect(deliverMany).not.toHaveBeenCalled();
  });

  it('a parcel that never left us stays a person\'s', async () => {
    const r = await call({ order: { id: 'o1', shippingStatus: 'READY_FOR_PICKUP' } });
    expect(r.kind).toBe('HELD');
    expect(deliverMany).not.toHaveBeenCalled();
  });
});

describe('TRIAL', () => {
  it('says it would return, and writes nothing', async () => {
    expect(await call({ mode: 'TRIAL' })).toEqual({ kind: 'WOULD_RETURN' });
    expect(deliverMany).not.toHaveBeenCalled();
  });

  it('a failed try is at the door for a return — the «استلم» box is not asked', async () => {
    // FAILED_DELIVERY has no «استلم» box on the screen: the delivery trial refuses it (NO_BOX); a return is the common road back.
    lines({ ...said('DELIVERED'), metadata: JSON.stringify({ rawStatus: 'DELIVERED_TO_RECIPIENT', courierSaid: 'تم التوصيل' }) });
    const delivery = await call({ mode: 'TRIAL', wanted: undefined, liveStatus: 'DELIVERED' });
    expect(delivery.kind).toBe('HELD');
    lines(said());
    expect(await call({ mode: 'TRIAL' })).toEqual({ kind: 'WOULD_RETURN' });
  });

  it('an order already settled is held', async () => {
    db.order.findFirst.mockResolvedValue({ shippingStatus: 'FAILED_DELIVERY', deliveredAt: null, returnedAt: new Date(), _count: { items: 2 } });
    expect((await call({ mode: 'TRIAL' })).kind).toBe('HELD');
  });
});

describe('judgeAuto — the word asked', () => {
  const base = { liveStatus: 'RETURNED', shippingStatus: 'OUT_FOR_DELIVERY', newestLine: said(), now, delayMinutes: 0, undoneBefore: false };
  it('a delivery is still the default', () => {
    expect(judgeAuto(base)).toEqual({ go: false, reason: AUTO_HOLD_AR.NOT_NOW });
  });
  it('«راجع» when asked for', () => {
    expect(judgeAuto({ ...base, wanted: 'RETURNED' })).toEqual({ go: true });
  });
});
