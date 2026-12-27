import { beforeEach, describe, expect, it, vi } from 'vitest';
/**
 * «التسليم التلقائي» FOR ONE PARCEL (`auto-deliver.ts`).
 *
 * TRIAL reads and writes nothing; ON goes through the door «استلم المحدد» (`deliverMany`) exactly once, signed by the bookkeeping account
 * and with the sweep's note, never with an amount; a refusal of the door (an unanswered request, a race another press won) is a hold,
 * and nothing in here throws.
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

import { autoDeliverContext, autoDeliverParcel } from './auto-deliver';
import { AUTO_DELIVERY_DEFAULTS, AUTO_DELIVERY_NOTE_AR, AUTO_HOLD_AR } from '../auto-delivery';
import { COURIER_SAID } from './courier-said';
import { DELIVERY_UNDO_ACTION } from '../delivery-undo-words';

const now = new Date('2026-12-27T12:00:00Z');
const said = (status = 'DELIVERED', minutesAgo = 5) => ({
  newStatus: status,
  metadata: JSON.stringify({ rawStatus: 'DELIVERED_TO_RECIPIENT', courierSaid: 'تم التوصيل' }),
  createdAt: new Date(now.getTime() - minutesAgo * 60_000),
});
const ctx = { actorId: 'u-books', minorUnitOf: vi.fn(async () => 2) };
const call = (over: Partial<Parameters<typeof autoDeliverParcel>[0]> = {}) =>
  autoDeliverParcel({
    companyId: 'c1',
    storeId: 's1',
    order: { id: 'o1', shippingStatus: 'OUT_FOR_DELIVERY' },
    liveStatus: 'DELIVERED',
    mode: 'ON',
    settings: AUTO_DELIVERY_DEFAULTS,
    ctx,
    now,
    ...over,
  });

/** What the two reads of the activity table answer: the newest word, and whether a delivery was ever taken back. */
const lines = (newest: ReturnType<typeof said> | null, undone = false) =>
  db.orderActivity.findFirst.mockImplementation(async (q: { where: { action: string } }) =>
    q.where.action === COURIER_SAID ? newest : q.where.action === DELIVERY_UNDO_ACTION && undone ? { id: 'a1' } : null
  );

beforeEach(() => {
  vi.clearAllMocks();
  lines(said());
  db.order.findFirst.mockResolvedValue({ shippingStatus: 'OUT_FOR_DELIVERY', deliveredAt: null, returnedAt: null, _count: { items: 2 } });
  db.orderChangeRequest.findFirst.mockResolvedValue(null);
  deliverMany.mockResolvedValue({ delivered: 1, refused: 0, results: [{ orderId: 'o1', orderNumber: 'X-1', ok: true }] });
  deskAnnounceMode.mockResolvedValue('OFF');
});

describe('ON', () => {
  it('delivers once through the door, signed by the books, with the sweep note and no amount', async () => {
    expect(await call()).toEqual({ kind: 'DELIVERED' });
    expect(deliverMany).toHaveBeenCalledTimes(1);
    const input = deliverMany.mock.calls[0][1];
    expect(input).toMatchObject({ companyId: 'c1', storeId: 's1', userId: 'u-books', minorUnit: 2, orderIds: ['o1'], note: AUTO_DELIVERY_NOTE_AR, automatedBy: 'AUTO_DELIVERY' });
    expect(JSON.stringify(input)).not.toMatch(/amount|collected/i);
  });

  it('holds a parcel the door refuses — an unanswered request, or a press that got there first', async () => {
    deliverMany.mockResolvedValue({ delivered: 0, refused: 1, results: [{ orderId: 'o1', orderNumber: 'X-1', ok: false, reason: 'عليه طلب' }] });
    expect(await call()).toEqual({ kind: 'HELD', reason: 'عليه طلب' });
  });

  it('writes nothing when a person once took a delivery back', async () => {
    lines(said(), true);
    expect(await call()).toEqual({ kind: 'HELD', reason: AUTO_HOLD_AR.UNDONE });
    expect(deliverMany).not.toHaveBeenCalled();
  });

  it('writes nothing for an order already delivered (the word twice)', async () => {
    expect((await call({ order: { id: 'o1', shippingStatus: 'DELIVERED' } })).kind).toBe('HELD');
    expect(deliverMany).not.toHaveBeenCalled();
  });

  it('never delivers a parcel that has not left us (a barcode typed by hand at «بانتظار الاستلام»)', async () => {
    for (const shippingStatus of ['READY_FOR_PICKUP', 'NOT_READY', 'RETURNED', 'CANCELLED']) {
      expect((await call({ order: { id: 'o1', shippingStatus } })).kind).toBe('HELD');
    }
    expect(deliverMany).not.toHaveBeenCalled();
    expect(db.orderActivity.findFirst).not.toHaveBeenCalled();
  });

  it('writes nothing without a bookkeeping account to sign with', async () => {
    expect((await call({ ctx: { ...ctx, actorId: null } })).kind).toBe('HELD');
    expect(deliverMany).not.toHaveBeenCalled();
  });

  it('tells the other systems only about a fresh word', async () => {
    deskAnnounceMode.mockResolvedValue('APPS');
    await call();
    expect(deskAnnounceMode).toHaveBeenCalledTimes(1);
    vi.clearAllMocks();
    lines(said('DELIVERED', 60 * 48));
    deliverMany.mockResolvedValue({ delivered: 1, refused: 0, results: [{ orderId: 'o1', orderNumber: 'X-1', ok: true }] });
    await call();
    expect(deskAnnounceMode).not.toHaveBeenCalled();
    expect(deliverMany.mock.calls[0][1].announce).toBeUndefined();
  });

  it('never throws: a failing door is a hold', async () => {
    deliverMany.mockRejectedValue(Object.assign(new Error('boom 0999'), { code: 'P2034' }));
    const err = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    expect((await call()).kind).toBe('HELD');
    expect(String(err.mock.calls[0])).not.toContain('0999');
    err.mockRestore();
  });
});

describe('TRIAL', () => {
  it('says what ON would do, and writes nothing', async () => {
    expect(await call({ mode: 'TRIAL' })).toEqual({ kind: 'WOULD_DELIVER' });
    expect(deliverMany).not.toHaveBeenCalled();
  });

  it('holds an order with an unanswered request', async () => {
    db.orderChangeRequest.findFirst.mockResolvedValue({ id: 'r1' });
    expect((await call({ mode: 'TRIAL' })).kind).toBe('HELD');
    expect(deliverMany).not.toHaveBeenCalled();
  });
});

describe('the context', () => {
  it('reads the country rounding once per store', async () => {
    bookkeepingActor.mockResolvedValue({ id: 'u-books' });
    db.store.findFirst.mockResolvedValue({ countryId: 'eg' });
    db.country.findUnique.mockResolvedValue({ minorUnit: 2 });
    const c = await autoDeliverContext('c1');
    expect(c.actorId).toBe('u-books');
    expect(await c.minorUnitOf('s1')).toBe(2);
    expect(await c.minorUnitOf('s1')).toBe(2);
    expect(db.store.findFirst).toHaveBeenCalledTimes(1);
  });
});
