/* eslint-disable @typescript-eslint/no-explicit-any */
import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * ═══════════════════════════════════════════════════════════════════════
 * F-20 (A-049, D-16) — A RETURN RECORDED AT THE RETURNS DESK IS ANNOUNCED, WHEN THE OWNER SAYS SO.
 *
 * «استلام مرتجع» (`POST /api/ops/returns`) and «استلام الكل» (`POST /api/ops/returns/receive-all`) write «مرتجع» on a parcel that comes
 * back. The order window's door tells the installed apps `order.returned` when it writes that state; the desk told nobody. With the
 * company's option «تسليم ومرتجع المكاتب: مين بيسمع؟» on, the desk now calls the window's own announcer, once per parcel, after the
 * receipt committed. A return is no sale, so no conversion is queued whatever the answer. OFF is today's behaviour, held as a guard.
 *
 * The real routes and the real `receiveReturn` run against a small in-memory database; the stock and commission writers are stand-ins
 * (they are not what this file is about); `emitAppEvent` and `queueConversions` are the spies.
 * ═══════════════════════════════════════════════════════════════════════
 */

const h = vi.hoisted(() => {
  const S = {
    orders: new Map<string, any>(),
    mode: null as null | string,
    apps: [['order.returned']] as string[][],
    reads: { company: 0, installs: 0, announceOrders: 0 },
  };
  const db: any = {
    company: {
      findUnique: vi.fn(async () => {
        S.reads.company++;
        return { settings: S.mode === null ? null : JSON.stringify({ deskAnnouncements: { mode: S.mode } }) };
      }),
    },
    appInstall: {
      findMany: vi.fn(async () => {
        S.reads.installs++;
        return S.apps.map((events) => ({ app: { events: JSON.stringify(events) } }));
      }),
    },
    customConversion: { count: vi.fn(async () => 1) },
    order: {
      findFirst: vi.fn(async ({ where }: any) => {
        const o = S.orders.get(where.id);
        if (!o || o.companyId !== where.companyId || o.storeId !== where.storeId) return null;
        return structuredClone(o);
      }),
      findMany: vi.fn(async ({ where, take }: any) => {
        // The announcer's one read: the orders it tells about, by id.
        if (where.id?.in) {
          S.reads.announceOrders++;
          return [...S.orders.values()].filter((o) => where.id.in.includes(o.id) && o.companyId === where.companyId).map((o) => structuredClone(o));
        }
        // «استلام الكل»'s walk of the pending parcels.
        const after = (where.AND ?? []).find((c: any) => c.id?.gt)?.id.gt as string | undefined;
        return [...S.orders.values()]
          .filter((o) => o.companyId === where.companyId && o.storeId === where.storeId)
          .filter((o) => (where.shippingStatus?.in ?? []).includes(o.shippingStatus))
          .filter((o) => (where.returnReceipt === null ? !o.returnReceipt : true))
          .filter((o) => !after || o.id > after)
          .sort((a, b) => (a.id < b.id ? -1 : 1))
          .slice(0, take)
          .map((o) => ({ id: o.id }));
      }),
      update: vi.fn(async (args: any) => {
        const o = S.orders.get(args.where.id);
        if (args.data.shippingStatus) o.shippingStatus = args.data.shippingStatus;
        return {};
      }),
    },
    returnReceipt: {
      create: vi.fn(async (args: any) => {
        S.orders.get(args.data.orderId).returnReceipt = { ...args.data };
        return { id: `rr-${args.data.orderId}`, ...args.data };
      }),
      updateMany: vi.fn(async () => ({ count: 1 })),
      findUniqueOrThrow: vi.fn(async ({ where }: any) => ({ id: `rr-${where.orderId}` })),
    },
    orderItem: { updateMany: vi.fn(async () => ({ count: 1 })) },
    orderNote: { create: vi.fn(async () => ({})) },
    $transaction: vi.fn(async (fn: any) => fn(db)),
  };
  return {
    S,
    db,
    emit: vi.fn<(...a: unknown[]) => Promise<number>>(async () => 1),
    queue: vi.fn<(...a: unknown[]) => Promise<number>>(async () => 1),
  };
});

vi.mock('@/lib/db', () => ({ db: h.db }));
vi.mock('@/lib/geo-context', () => ({
  requireContext: async () => ({
    user: { id: 'u-owner', name: 'سارة', role: 'SUPER_ADMIN', status: 'ACTIVE' },
    companyId: 'c1',
    storeId: 's1',
    country: { minorUnit: 3 },
  }),
}));
vi.mock('@/lib/authorization', () => ({ can: () => true, requirePermission: async () => ({}) }));
vi.mock('@/lib/audit', () => ({ logAudit: async () => undefined }));
vi.mock('@/lib/commission', () => ({ reverseForOrder: async () => 1 }));
vi.mock('@/lib/stock-consumption', () => ({ restoreOrderStock: async () => undefined, takeOffUnreturned: async () => undefined }));
vi.mock('@/lib/apps/events', async (orig) => ({ ...(await orig<typeof import('@/lib/apps/events')>()), emitAppEvent: (...a: unknown[]) => h.emit(...a) }));
vi.mock('@/lib/conversions/emit', async (orig) => ({ ...(await orig<typeof import('@/lib/conversions/emit')>()), queueConversions: (...a: unknown[]) => h.queue(...a) }));

import { POST as single } from './route';
import { POST as receiveAll } from './receive-all/route';

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const parcel = (n: number, shippingStatus: string) => ({
  id: uuid(n), orderNumber: `ORD-${n}`, companyId: 'c1', storeId: 's1', shippingStatus, settlementStatus: 'PENDING_COLLECTION',
  regionId: 'r1', deliveryProviderId: 'dp1', returnReceipt: null, totalAmount: '31.500', currency: 'JOD', trackingNumber: `TRK-${n}`,
  items: [{ id: `i${n}`, productId: 'p1', productName: 'ماء الكمأ', quantity: 3, freeQuantity: 0, deliveredQty: null }],
});
const seed = (...orders: ReturnType<typeof parcel>[]) => {
  h.S.orders = new Map(orders.map((o) => [o.id, structuredClone(o)]));
};
const post = (fn: (r: Request) => Promise<Response>, body: unknown) =>
  fn(new Request('http://x', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }));
const receive = (n: number) => post(single, { orderId: uuid(n), receivedQty: 3, damagedQty: 0, countedAndInspected: true, chargeCourierFee: false });
const events = () => h.emit.mock.calls.map((c) => [c[1], (c[2] as any).orderId]);

beforeEach(() => {
  h.emit.mockClear();
  h.queue.mockClear();
  h.S.mode = null;
  h.S.apps = [['order.returned']];
  h.S.reads = { company: 0, installs: 0, announceOrders: 0 };
});

describe('«استلام مرتجع» — one parcel', () => {
  it('with the option on: a parcel that comes back queues ONE `order.returned`, with the order window’s fields, and no conversion', async () => {
    h.S.mode = 'APPS_AND_CONVERSIONS';
    seed(parcel(1, 'RETURN_REQUESTED'));
    const res = await receive(1);
    expect(res.status).toBe(201);
    expect(events()).toEqual([['order.returned', uuid(1)]]);
    expect(h.emit.mock.calls[0]).toEqual([
      'c1',
      'order.returned',
      { orderId: uuid(1), orderNumber: 'ORD-1', shippingStatus: 'RETURNED', previousStatus: 'RETURN_REQUESTED', total: 31.5, currency: 'JOD', trackingNumber: 'TRK-1' },
    ]);
    expect(h.queue).not.toHaveBeenCalled();
  });

  it('a parcel already «مرتجع» (refused at the door, told then) is not told again when it is counted in', async () => {
    h.S.mode = 'APPS';
    seed(parcel(1, 'RETURNED'));
    expect((await receive(1)).status).toBe(201);
    expect(h.emit).not.toHaveBeenCalled();
  });

  it('received twice: the second press is refused, and the parcel is told once', async () => {
    h.S.mode = 'APPS';
    seed(parcel(1, 'FAILED_DELIVERY'));
    await receive(1);
    expect((await receive(1)).status).toBe(409);
    expect(events()).toEqual([['order.returned', uuid(1)]]);
  });

  it('GUARD — OFF, and a company that never chose: nothing is queued, and only the option itself is read', async () => {
    for (const mode of ['OFF', null]) {
      h.S.mode = mode;
      h.S.reads = { company: 0, installs: 0, announceOrders: 0 };
      seed(parcel(1, 'RETURN_REQUESTED'));
      expect((await receive(1)).status).toBe(201);
      expect(h.emit).not.toHaveBeenCalled();
      expect(h.queue).not.toHaveBeenCalled();
      expect(h.S.reads).toEqual({ company: 1, installs: 0, announceOrders: 0 });
    }
  });

  it('no app installed: nothing is queued and no order is read to announce it', async () => {
    h.S.mode = 'APPS_AND_CONVERSIONS';
    h.S.apps = [];
    seed(parcel(1, 'RETURN_REQUESTED'));
    await receive(1);
    expect(h.emit).not.toHaveBeenCalled();
    expect(h.S.reads.announceOrders).toBe(0);
  });
});

describe('«استلام الكل» — a chunk of parcels', () => {
  it('with the option on: every parcel that turns «مرتجع» is told once — the option read once for the chunk, not once per parcel', async () => {
    h.S.mode = 'APPS';
    seed(parcel(1, 'RETURN_REQUESTED'), parcel(2, 'FAILED_DELIVERY'), parcel(3, 'RETURNED'));
    const res = await post(receiveAll, { countedAndInspected: true });
    expect(res.status).toBe(200);
    expect((await res.json()).received).toBe(3);
    // Parcel 3 was «مرتجع» already: its state did not change, so it is not told again.
    expect(events()).toEqual([
      ['order.returned', uuid(1)],
      ['order.returned', uuid(2)],
    ]);
    expect(h.queue).not.toHaveBeenCalled();
    expect(h.S.reads).toEqual({ company: 1, installs: 1, announceOrders: 1 });
  });

  it('GUARD — OFF: the chunk is received and nothing is queued', async () => {
    h.S.mode = 'OFF';
    seed(parcel(1, 'RETURN_REQUESTED'), parcel(2, 'FAILED_DELIVERY'));
    const res = await post(receiveAll, { countedAndInspected: true });
    expect((await res.json()).received).toBe(2);
    expect(h.emit).not.toHaveBeenCalled();
    expect(h.S.reads).toEqual({ company: 1, installs: 0, announceOrders: 0 });
  });
});
