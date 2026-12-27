import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
/**
 * «التسليم التلقائي» IN THE TWO-MINUTE SWEEP (`sync-courier-status`).
 *
 * The real job, the real adapter, a stubbed network. OFF is today exactly: «تم التوصيل» is refused by the gate and only counted.
 * ON hands «تم التوصيل» to `autoDeliverParcel`, and — item أ — «راجع» as a return; partial and cancelled never. Each courier in each store
 * is its own switch. And the watch over what it delivered by itself never moves a status: a changed word is kept and alerted ONCE,
 * with the order number only.
 */
const { db, applyCourierEvent, keepWhatTheCourierSaid, createNotification, autoDeliverParcel, settings } = vi.hoisted(() => ({
  db: {
    deliveryProvider: { findMany: vi.fn() },
    order: { findMany: vi.fn() },
    orderActivity: { findFirst: vi.fn() },
    $executeRaw: vi.fn(async () => 1),
  },
  applyCourierEvent: vi.fn(async (_input: unknown) => 'NOT_AUTO_APPLICABLE'),
  keepWhatTheCourierSaid: vi.fn(async (_input: unknown) => true),
  createNotification: vi.fn(async (_n: unknown) => undefined),
  autoDeliverParcel: vi.fn(async (_input: unknown): Promise<{ kind: string; reason?: string }> => ({ kind: 'DELIVERED' })),
  settings: {
    value: {
      modes: {} as Record<string, string>, delayMinutes: 0, watchDays: 14, announceWithinHours: 24, watchUntil: {} as Record<string, string>,
      keepAsking: {} as Record<string, true>, keepAskingDays: 30,
    },
  },
}));

vi.mock('../db', () => ({ db }));
vi.mock('../couriers/apply-event', () => ({ applyCourierEvent, keepWhatTheCourierSaid }));
vi.mock('../couriers/missing-shipment', () => ({ recordMiss: vi.fn(), clearMiss: vi.fn(), missingHours: () => 7 }));
vi.mock('../notification', () => ({ createNotification }));
vi.mock('../outbound-limit', () => ({
  limitFor: () => ({ perSecond: 1000 }),
  paced: async <T, R>(_k: string, _l: unknown, items: T[], fn: (t: T) => Promise<R>) => Promise.all(items.map(fn)),
}));
vi.mock('../couriers/auto-deliver', () => ({
  autoDeliverParcel,
  autoDeliverContext: async () => ({ actorId: 'u-books', minorUnitOf: async () => 2 }),
}));
vi.mock('../auto-delivery', async (orig) => ({
  ...(await orig<typeof import('../auto-delivery')>()),
  autoDeliverySettings: async () => settings.value,
}));

const ENV = process.env.APP_ENCRYPTION_KEY;
process.env.APP_ENCRYPTION_KEY = 'e'.repeat(64);

import { encryptJson } from '../secrets';
import { syncCourierStatus } from './definitions/sync-courier-status';
import type { JobContext } from './runner';

const ctx = { now: new Date(), db } as unknown as JobContext;
const account = encryptJson({
  email: 'shop@example.com', password: 'test-password', companyId: 744, originCityId: 445053,
  senderName: 'متجر', senderPhone: '0999000000',
});
const BASHA = { id: 'p1', code: 'BASHA', name: 'الباشا', apiEnabled: true, companyId: 'c1', storeId: 's1', adapterCode: 'LOGESTECHS', apiConfig: {}, apiCredentials: account };

const parcel = (n: number, over: Record<string, unknown> = {}) => ({
  id: `o${n}`, trackingNumber: `KSA${n}`, shippingStatus: 'OUT_FOR_DELIVERY', companyId: 'c1', storeId: 's1', orderNumber: `ORD-${n}`,
  trackingMissCount: 0, trackingMissingSince: null, trackingMissingAlertedAt: null,
  shippedAt: null, outForDeliveryAt: null, failedAt: null, ...over,
});

/** The company answers each barcode with its own code. */
const answer = (codes: Record<string, string>) =>
  vi.stubGlobal('fetch', vi.fn(async (url: string) => {
    const barcode = new URL(url).searchParams.get('barcode') ?? '';
    return new Response(JSON.stringify({ status: codes[barcode] ?? 'SCANNED_BY_DRIVER_AND_IN_CAR' }));
  }));

/** The road (first read), then the watch (second read, only when some courier is ON). */
const roadThenWatch = (road: unknown[], watched: unknown[] = []) =>
  db.order.findMany.mockImplementation(async (q: { where: { shippingStatus?: unknown } }) => (q.where.shippingStatus === 'DELIVERED' ? watched : road));

beforeEach(() => {
  vi.clearAllMocks();
  settings.value = { modes: {}, delayMinutes: 0, watchDays: 14, announceWithinHours: 24, watchUntil: {}, keepAsking: {}, keepAskingDays: 30 };
  keepWhatTheCourierSaid.mockResolvedValue(true);
  autoDeliverParcel.mockResolvedValue({ kind: 'DELIVERED' });
  db.deliveryProvider.findMany.mockResolvedValue([BASHA]);
  db.$executeRaw.mockResolvedValue(1);
  db.orderActivity.findFirst.mockResolvedValue(null);
  applyCourierEvent.mockImplementation(async (input: unknown) => {
    const s = (input as { event: { status: string | null } }).event.status;
    return s === 'DELIVERED' || s === 'RETURNED' || s === 'CANCELLED' || s === null ? 'NOT_AUTO_APPLICABLE' : 'APPLIED';
  });
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});
process.on('exit', () => {
  process.env.APP_ENCRYPTION_KEY = ENV;
});

describe('«النظام ما بيبطّل يسأل» (item ب) — closed orders asked about again, the state never moved', () => {
  /** The three reads: the road, the auto watch (`shippingStatus: 'DELIVERED'` at the top), and the closed orders (an `OR`). */
  const reads = (road: unknown[], closed: unknown[], watched: unknown[] = []) =>
    db.order.findMany.mockImplementation(async (q: { where: { shippingStatus?: unknown; OR?: unknown } }) =>
      q.where.OR ? closed : q.where.shippingStatus === 'DELIVERED' ? watched : road
    );
  const closedOrder = (n: number, state: string) => ({ id: `o${n}`, trackingNumber: `KSA${n}`, shippingStatus: state, companyId: 'c1', storeId: 's1', orderNumber: `ORD-${n}` });
  const closedQuery = () => db.order.findMany.mock.calls.map((c) => c[0] as { where: Record<string, unknown>; take: number }).find((q) => q.where.OR);

  it('OFF: not one read more, as today', async () => {
    reads([parcel(1)], [closedOrder(7, 'DELIVERED')]);
    answer({ KSA1: 'SCANNED_BY_DRIVER_AND_IN_CAR' });
    await syncCourierStatus.run(ctx);
    expect(closedQuery()).toBeUndefined();
    expect(db.order.findMany).toHaveBeenCalledTimes(1);
  });

  it('delivered and not settled + the company says «راجع» → a red alert once, order number only, and the status untouched', async () => {
    settings.value.keepAsking = { 'p1:s1': true };
    reads([parcel(1)], [closedOrder(7, 'DELIVERED')]);
    answer({ KSA1: 'SCANNED_BY_DRIVER_AND_IN_CAR', KSA7: 'RETURNED_BY_RECIPIENT' });
    const result = await syncCourierStatus.run(ctx);
    // The road is read first; the closed orders after it, in their own small batch.
    const order = db.order.findMany.mock.calls.map((c) => !!(c[0] as { where: { OR?: unknown } }).where.OR);
    expect(order).toEqual([false, true]);
    expect(closedQuery()!.take).toBe(20);
    // The gate that moves a status never sees the closed order.
    expect(applyCourierEvent.mock.calls.map((c) => (c[0] as { order: { id: string } }).order.id)).toEqual(['o1']);
    expect(keepWhatTheCourierSaid).toHaveBeenCalledTimes(1);
    expect(createNotification).toHaveBeenCalledTimes(1);
    const n = createNotification.mock.calls[0][0] as { audience: unknown; message: string; link: string; title: string };
    expect(n.audience).toEqual({ permission: 'ops.undo_delivery' });
    expect(n.message).toContain('ORD-7');
    expect(n.message).toContain('تراجع عن التسليم');
    // A delivered order is in the screen's default view: no state in its link.
    expect(n.link).toBe('/ops/tracking?order=ORD-7');
    expect((n as unknown as { orderId: string }).orderId).toBe('o7');
    expect(result.detail).toContain('1 منها الشركة صارت تقول عكس حالتنا');
    // The same word in the next sweep writes no new line, so no second alert.
    keepWhatTheCourierSaid.mockResolvedValue(false);
    await syncCourierStatus.run(ctx);
    expect(createNotification).toHaveBeenCalledTimes(1);
  });

  it('returned and not counted + the company says «تم التوصيل» → the alert names «تراجع عن المرتجع», the status untouched', async () => {
    settings.value.keepAsking = { 'p1:s1': true };
    reads([], [closedOrder(8, 'RETURNED')]);
    answer({ KSA8: 'DELIVERED_TO_RECIPIENT' });
    await syncCourierStatus.run(ctx);
    expect(applyCourierEvent).not.toHaveBeenCalled();
    expect(autoDeliverParcel).not.toHaveBeenCalled();
    const n = createNotification.mock.calls[0][0] as { message: string; link: string };
    expect(n.message).toContain('تراجع عن المرتجع');
    expect(n.link).toBe('/ops/tracking?order=ORD-8&status=RETURNED');
    // Only returns the desk has not counted, and only within the owner's days.
    const q = closedQuery()!.where as { OR: Record<string, unknown>[] };
    expect(q.OR[1]).toMatchObject({ shippingStatus: 'RETURNED', returnReceipt: { is: null } });
    expect(q.OR[0]).toMatchObject({ settlementStatus: { notIn: ['SETTLED', 'COLLECTED'] } });
  });

  it('a postponement is kept as a line and alerts nobody; the agreeing word comes back as a line only after another one', async () => {
    settings.value.keepAsking = { 'p1:s1': true };
    reads([], [closedOrder(7, 'DELIVERED'), closedOrder(8, 'RETURNED')]);
    answer({ KSA7: 'POSTPONED_DELIVERY', KSA8: 'RETURNED_BY_RECIPIENT' });
    db.orderActivity.findFirst.mockResolvedValue({ newStatus: 'DELIVERED' });
    await syncCourierStatus.run(ctx);
    expect(createNotification).not.toHaveBeenCalled();
    const kept = keepWhatTheCourierSaid.mock.calls.map((c) => c[0] as { order: { id: string }; evenIfAgrees?: boolean });
    expect(kept).toEqual([
      expect.objectContaining({ order: expect.objectContaining({ id: 'o7' }) }),
      expect.objectContaining({ order: expect.objectContaining({ id: 'o8' }), evenIfAgrees: true }),
    ]);
  });

  it('another courier or another store is not asked; the auto watch keeps its own orders', async () => {
    settings.value.keepAsking = { 'p1:s2': true };
    reads([], [closedOrder(7, 'DELIVERED')]);
    answer({ KSA7: 'RETURNED_BY_RECIPIENT' });
    await syncCourierStatus.run(ctx);
    expect(closedQuery()).toBeUndefined();

    // With the auto watch on, what it asked in this sweep is skipped by id — and nothing else is.
    vi.clearAllMocks();
    settings.value.keepAsking = { 'p1:s1': true };
    settings.value.modes = { 'p1:s1': 'ON' };
    reads([], [], [{ id: 'o9', trackingNumber: 'KSA9', shippingStatus: 'DELIVERED', companyId: 'c1', storeId: 's1', orderNumber: 'ORD-9' }]);
    answer({});
    await syncCourierStatus.run(ctx);
    const where = closedQuery()!.where;
    expect(where.id).toEqual({ notIn: ['o9'] });
    expect(where).not.toHaveProperty('NOT');
    // Without it, no exclusion at all.
    vi.clearAllMocks();
    settings.value.modes = {};
    reads([], []);
    await syncCourierStatus.run(ctx);
    expect(closedQuery()!.where).not.toHaveProperty('id');
  });
});

describe('«مرتجع تلقائي» (item أ) — the same switch, the company\'s «راجع»', () => {
  it('OFF: «راجع» is only counted, as today', async () => {
    roadThenWatch([parcel(2)]);
    answer({ KSA2: 'RETURNED_BY_RECIPIENT' });
    const result = await syncCourierStatus.run(ctx);
    expect(autoDeliverParcel).not.toHaveBeenCalled();
    expect(result.detail).toContain('1 حالة تحتاج قراراً بشرياً');
  });

  it('ON: both of the company\'s return codes go to the door as a return; a postponement and a cancellation never', async () => {
    settings.value.modes = { 'p1:s1': 'ON' };
    autoDeliverParcel.mockResolvedValue({ kind: 'RETURNED' });
    roadThenWatch([parcel(2), parcel(4), parcel(5), parcel(6)]);
    answer({ KSA2: 'RETURNED_BY_RECIPIENT', KSA4: 'DELIVERED_TO_SENDER', KSA5: 'POSTPONED_DELIVERY', KSA6: 'CANCELLED' });
    const result = await syncCourierStatus.run(ctx);
    const handed = autoDeliverParcel.mock.calls.map((c) => c[0] as { order: { id: string }; wanted?: string; liveStatus: string });
    expect(handed.map((h) => h.order.id).sort()).toEqual(['o2', 'o4']);
    for (const h of handed) expect(h).toMatchObject({ wanted: 'RETURNED', liveStatus: 'RETURNED', mode: 'ON' });
    expect(result.detail).toContain('مرتجع تلقائي: 2');
    expect(result.processed).toBeGreaterThanOrEqual(2);
  });

  it('a hold stays a person\'s and is counted apart from the delivery holds', async () => {
    settings.value.modes = { 'p1:s1': 'ON' };
    autoDeliverParcel.mockResolvedValue({ kind: 'HELD', reason: 'x' });
    roadThenWatch([parcel(2)]);
    answer({ KSA2: 'RETURNED_BY_RECIPIENT' });
    const result = await syncCourierStatus.run(ctx);
    expect(result.detail).toContain('1 حالة تحتاج قراراً بشرياً');
    expect(result.detail).toContain('منها 1 «راجع» ما مشي تلقائي');
    expect(result.detail).not.toContain('«تم التوصيل» ما مشي');
  });

  it('TRIAL counts what would have become a return', async () => {
    settings.value.modes = { 'p1:s1': 'TRIAL' };
    autoDeliverParcel.mockResolvedValue({ kind: 'WOULD_RETURN' });
    roadThenWatch([parcel(2)]);
    answer({ KSA2: 'RETURNED_BY_RECIPIENT' });
    const result = await syncCourierStatus.run(ctx);
    expect(result.detail).toContain('كان رح يصير مرتجع 1');
  });

  it('the courier\'s own store only', async () => {
    settings.value.modes = { 'p1:s1': 'ON' };
    roadThenWatch([parcel(2, { storeId: 's2' })]);
    answer({ KSA2: 'RETURNED_BY_RECIPIENT' });
    await syncCourierStatus.run(ctx);
    expect(autoDeliverParcel).not.toHaveBeenCalled();
  });
});

describe('OFF', () => {
  it('is today exactly: «تم التوصيل» is not delivered, and no watch is read', async () => {
    roadThenWatch([parcel(1)]);
    answer({ KSA1: 'DELIVERED_TO_RECIPIENT' });
    await syncCourierStatus.run(ctx);
    expect(autoDeliverParcel).not.toHaveBeenCalled();
    expect(db.order.findMany).toHaveBeenCalledTimes(1);
    expect(createNotification).not.toHaveBeenCalled();
  });
});

describe('ON', () => {
  it('hands «تم التوصيل» to the auto door, and nothing else of the delivery kind', async () => {
    settings.value.modes = { 'p1:s1': 'ON' };
    roadThenWatch([parcel(1), parcel(3)]);
    answer({ KSA1: 'DELIVERED_TO_RECIPIENT', KSA3: 'SCANNED_BY_DRIVER_AND_IN_CAR' });
    const result = await syncCourierStatus.run(ctx);
    expect(autoDeliverParcel).toHaveBeenCalledTimes(1);
    expect(autoDeliverParcel.mock.calls[0][0]).toMatchObject({ order: { id: 'o1' }, liveStatus: 'DELIVERED', mode: 'ON' });
    expect(autoDeliverParcel.mock.calls[0][0]).not.toHaveProperty('wanted');
    expect(result.detail).toContain('تسلّم تلقائي: 1');
  });

  it('keeps couriers and stores apart: ON for another store is OFF here', async () => {
    settings.value.modes = { 'p1:s2': 'ON' };
    roadThenWatch([parcel(1)]);
    answer({ KSA1: 'DELIVERED_TO_RECIPIENT' });
    await syncCourierStatus.run(ctx);
    expect(autoDeliverParcel).not.toHaveBeenCalled();
  });

  it('a switch left behind by a courier that moved to another store delivers nothing', async () => {
    db.deliveryProvider.findMany.mockResolvedValue([{ ...BASHA, storeId: 's2' }]);
    settings.value.modes = { 'p1:s1': 'ON' };
    roadThenWatch([parcel(1)], [{ id: 'o9', trackingNumber: 'KSA9', shippingStatus: 'DELIVERED', companyId: 'c1', storeId: 's1', orderNumber: 'ORD-9' }]);
    answer({ KSA1: 'DELIVERED_TO_RECIPIENT' });
    await syncCourierStatus.run(ctx);
    expect(autoDeliverParcel).not.toHaveBeenCalled();
    expect(db.order.findMany).toHaveBeenCalledTimes(1);
  });

  it('is never run under the poll trial switch', async () => {
    vi.stubEnv('COURIER_POLL_DRY_RUN', '1');
    settings.value.modes = { 'p1:s1': 'ON' };
    roadThenWatch([parcel(1)]);
    answer({ KSA1: 'DELIVERED_TO_RECIPIENT' });
    await syncCourierStatus.run(ctx);
    expect(autoDeliverParcel).not.toHaveBeenCalled();
  });

  it('TRIAL counts what it would deliver', async () => {
    settings.value.modes = { 'p1:s1': 'TRIAL' };
    autoDeliverParcel.mockResolvedValueOnce({ kind: 'WOULD_DELIVER' });
    roadThenWatch([parcel(1)]);
    answer({ KSA1: 'DELIVERED_TO_RECIPIENT' });
    const result = await syncCourierStatus.run(ctx);
    expect(autoDeliverParcel.mock.calls[0][0]).toMatchObject({ mode: 'TRIAL' });
    expect(result.detail).toContain('كان رح يتسلّم 1');
  });
});

describe('the watch over what it delivered by itself', () => {
  const delivered = { id: 'o9', trackingNumber: 'KSA9', shippingStatus: 'DELIVERED', companyId: 'c1', storeId: 's1', orderNumber: 'ORD-9' };

  it('keeps a changed word and alerts once, with the order number only — and moves no status', async () => {
    settings.value.modes = { 'p1:s1': 'ON' };
    roadThenWatch([], [delivered]);
    answer({ KSA9: 'RETURNED_BY_RECIPIENT' });
    await syncCourierStatus.run(ctx);
    expect(keepWhatTheCourierSaid).toHaveBeenCalledTimes(1);
    expect(applyCourierEvent).not.toHaveBeenCalled();
    expect(createNotification).toHaveBeenCalledTimes(1);
    const n = createNotification.mock.calls[0][0] as { message: string; link: string; audience: unknown };
    expect(n.message).toContain('ORD-9');
    expect(n.link).toBe('/ops/tracking?order=ORD-9');
    expect(n.audience).toEqual({ permission: 'ops.undo_delivery' });

    // The same word on the next sweep: the line's own dedupe writes nothing, and nothing is shouted again.
    vi.clearAllMocks();
    db.deliveryProvider.findMany.mockResolvedValue([BASHA]);
    keepWhatTheCourierSaid.mockResolvedValueOnce(false);
    roadThenWatch([], [delivered]);
    await syncCourierStatus.run(ctx);
    expect(createNotification).not.toHaveBeenCalled();
  });

  it('says nothing while the company still says «تم التوصيل»', async () => {
    settings.value.modes = { 'p1:s1': 'ON' };
    roadThenWatch([], [delivered]);
    answer({ KSA9: 'DELIVERED_TO_RECIPIENT' });
    await syncCourierStatus.run(ctx);
    expect(keepWhatTheCourierSaid).not.toHaveBeenCalled();
    expect(createNotification).not.toHaveBeenCalled();
  });

  it('goes on after the courier is taken off ON, for the watch days', async () => {
    settings.value.watchUntil = { 'p1:s1': new Date(Date.now() + 86_400_000).toISOString() };
    roadThenWatch([], [delivered]);
    answer({ KSA9: 'RETURNED_BY_RECIPIENT' });
    await syncCourierStatus.run(ctx);
    expect(createNotification).toHaveBeenCalledTimes(1);
  });

  it('a آ«طھظ… ط§ظ„طھظˆطµظٹظ„آ» again after another word is kept, so the next آ«ط±ط§ط¬ط¹آ» is a new word', async () => {
    settings.value.modes = { 'p1:s1': 'ON' };
    db.orderActivity.findFirst.mockResolvedValue({ newStatus: 'RETURNED' });
    roadThenWatch([], [delivered]);
    answer({ KSA9: 'DELIVERED_TO_RECIPIENT' });
    await syncCourierStatus.run(ctx);
    expect(keepWhatTheCourierSaid).toHaveBeenCalledTimes(1);
    expect(keepWhatTheCourierSaid.mock.calls[0][0]).toMatchObject({ evenIfAgrees: true });
    expect(createNotification).not.toHaveBeenCalled();
  });

  it('is not read for a courier never turned ON (TRIAL only)', async () => {
    settings.value.modes = { 'p1:s1': 'TRIAL' };
    roadThenWatch([], [delivered]);
    answer({ KSA9: 'RETURNED_BY_RECIPIENT' });
    await syncCourierStatus.run(ctx);
    expect(db.order.findMany).toHaveBeenCalledTimes(1);
  });
});
