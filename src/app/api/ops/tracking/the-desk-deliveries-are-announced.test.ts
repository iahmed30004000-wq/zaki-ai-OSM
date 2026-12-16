/* eslint-disable @typescript-eslint/no-explicit-any */
import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * ═══════════════════════════════════════════════════════════════════════
 * F-20 (A-049, D-16) — A DELIVERY RECORDED AT THE DESK IS ANNOUNCED, WHEN THE OWNER SAYS SO.
 *
 * «استلم» (`POST /api/ops/tracking/deliver`, `outcome: ALL`), «رفض / ملغى» (the same door, `outcome: NONE`) and «استلم المحدد»
 * (`POST /api/ops/tracking/deliver-many`) record what happened at the customer's door. Until F-20 they told nobody: only the order
 * window's door queued `order.delivered` for the installed apps and the «delivered» conversion for the ad platform. Now the company's
 * option «تسليم ومرتجع المكاتب: مين بيسمع؟» decides, with the three answers of D-16:
 *
 *   OFF                    nothing is queued — today's behaviour, held here as a guard;
 *   APPS                   the apps hear it, no conversion;
 *   APPS_AND_CONVERSIONS   the apps hear it and the conversion is queued, as the order window does.
 *
 * The real routes and the real `recordPartialDelivery` / `deliverMany` run against a small in-memory database; the order window's own
 * announcer (`emitAppEvent`) and conversions queue (`queueConversions`) are the spies — they are what the desks must now call.
 * ═══════════════════════════════════════════════════════════════════════
 */

const h = vi.hoisted(() => ({
  db: null as any,
  emit: vi.fn<(...a: unknown[]) => Promise<number>>(async () => 1),
  queue: vi.fn<(...a: unknown[]) => Promise<number>>(async () => 1),
}));

vi.mock('@/lib/db', () => ({ db: new Proxy({}, { get: (_t, k) => h.db[k] }) }));
vi.mock('@/lib/geo-context', () => ({
  requireContext: async () => ({
    user: { id: 'u1', name: 'عاملة المتابعة', role: 'MODERATOR', status: 'ACTIVE' },
    companyId: 'c1',
    storeId: 's1',
    country: { id: 'jo', minorUnit: 2, currencyCode: 'JOD' },
  }),
}));
vi.mock('@/lib/authorization', () => ({ can: () => true, requirePermission: async () => ({}) }));
vi.mock('@/lib/audit', () => ({ logAudit: async () => undefined }));
vi.mock('@/lib/statement-erp', () => ({ announceOrderChange: async () => undefined }));
vi.mock('@/lib/stock-consumption', () => ({ consumeOrderStock: async () => ({ taken: 0, short: 0, alreadyDone: false }) }));
// The batch twins are spied one item at a time, so each call reads as the order window's own `emitAppEvent(company, event, payload)`
// (that the batch writes the very rows of the one is `the-batch-writes-what-the-one-writes.test.ts`).
vi.mock('@/lib/apps/events', async (orig) => ({
  ...(await orig<typeof import('@/lib/apps/events')>()),
  emitAppEvents: async (c: string, items: { event: string; payload: unknown }[]) => {
    let n = 0;
    for (const i of items) n += await h.emit(c, i.event, i.payload);
    return n;
  },
}));
vi.mock('@/lib/conversions/emit', async (orig) => ({
  ...(await orig<typeof import('@/lib/conversions/emit')>()),
  // Like the real batch: one read of the conversions first, and nothing more when the store has none.
  queueConversionsMany: async (c: string, t: string, ids: string[]) => {
    const { db } = await import('@/lib/db');
    if (((await (db as any).customConversion.count({})) as number) === 0) return 0;
    let n = 0;
    for (const id of ids) n += await h.queue(c, t, id);
    return n;
  },
}));
vi.mock('@/lib/apps/desk-announce', async (orig) => {
  const real = await orig<typeof import('@/lib/apps/desk-announce')>();
  // Every test starts cold: the option's few-second cache is per process, and each test sets its own answer.
  return { ...real, deskAnnounceMode: (...a: Parameters<typeof real.deskAnnounceMode>) => (real.forgetDeskAnnounceMode?.(), real.deskAnnounceMode(...a)) };
});

import { POST as single } from './deliver/route';
import { POST as many } from './deliver-many/route';
import { COURIER_SAID } from '@/lib/couriers/courier-said';
import { wordLine } from '@/lib/couriers/courier-said-lines.fixture';

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const A = uuid(1);
const B = uuid(2);

type Mode = 'OFF' | 'APPS' | 'APPS_AND_CONVERSIONS' | null;

function world(opts: { mode: Mode; apps?: string[][]; conversions?: number; breakOn?: string }) {
  const S = { orders: [] as any[], activities: [] as any[] };
  const reads = { company: 0, installs: 0, conversions: 0, announceOrders: 0 };
  const models = () => ({
    $queryRaw: async () => [{ id: 'x' }],
    company: {
      findUnique: async () => {
        reads.company++;
        return { settings: opts.mode === null ? null : JSON.stringify({ deskAnnouncements: { mode: opts.mode } }) };
      },
    },
    appInstall: {
      findMany: async () => {
        reads.installs++;
        return (opts.apps ?? [['order.delivered', 'order.returned']]).map((events) => ({ app: { events: JSON.stringify(events) } }));
      },
    },
    customConversion: {
      count: async () => {
        reads.conversions++;
        return opts.conversions ?? 1;
      },
    },
    order: {
      // A copy, as a real database answers: the row read is what was true THEN.
      findFirst: async ({ where }: any) => structuredClone(S.orders.find((o) => o.id === where.id && o.companyId === where.companyId) ?? null),
      findMany: async ({ where }: any) => {
        reads.announceOrders++;
        return structuredClone(S.orders.filter((o) => where.id.in.includes(o.id) && o.companyId === where.companyId));
      },
      update: async ({ where, data }: any) => {
        if (opts.breakOn === where.id) throw new Error('the fake database broke');
        const o = S.orders.find((x) => x.id === where.id);
        for (const [k, v] of Object.entries(data)) if (!(v && typeof v === 'object' && 'increment' in (v as any))) o[k] = v;
        return o;
      },
    },
    orderItem: {
      findMany: async ({ where }: any) => structuredClone(S.orders.find((o) => o.id === where.orderId)?.items ?? []),
      update: async () => ({}),
    },
    orderActivity: {
      findFirst: async ({ where }: any) => S.activities.filter((a) => a.orderId === where.orderId && a.action === where.action).at(-1) ?? null,
      create: async ({ data }: any) => (S.activities.push({ id: `a${S.activities.length}`, createdAt: new Date(), ...data }), {}),
    },
    orderChangeRequest: { findFirst: async () => null },
    orderNote: { create: async () => ({}) },
    customer: { update: async () => ({}) },
    deliveryAttempt: { findFirst: async () => null, create: async () => ({}) },
  });
  const db: any = {
    ...models(),
    $transaction: async (fn: (tx: any) => Promise<unknown>) => {
      const snapshot = structuredClone(S);
      try {
        return await fn(models());
      } catch (e) {
        S.orders = snapshot.orders;
        S.activities = snapshot.activities;
        throw e;
      }
    },
  };
  const add = (id: string, over: Record<string, unknown> = {}) => {
    S.orders.push({
      id, companyId: 'c1', storeId: 's1', orderNumber: `ORD-${id.slice(-3)}`, shippingStatus: 'OUT_FOR_DELIVERY',
      deliveredAt: null, returnedAt: null, customerId: 'cu1', deliveryProviderId: 'dp1', deliveryFee: 3, priceIncludesDelivery: false,
      settlementStatus: 'NOT_APPLICABLE', totalAmount: '23.000', currency: 'JOD', trackingNumber: `TRK-${id.slice(-3)}`,
      items: [{ id: `${id}-i1`, productId: 'p1', productName: 'كريم', quantity: 2, freeQuantity: 0, unitPrice: 10, discountShare: 0, lineTotal: 20, deliveredQty: null, returnedQty: null }],
      addOns: [],
      ...over,
    });
    // The company's own word «تم التوصيل», as the real feed writes it — what «استلم المحدد» asks for.
    S.activities.push({ ...wordLine({ orderId: id, code: 'DELIVERED_TO_RECIPIENT', at: new Date(Date.now() - 30 * 60_000) }), companyId: 'c1', action: COURIER_SAID });
    return id;
  };
  return { S, db, reads, add };
}

const post = (fn: (r: Request) => Promise<Response>, body: unknown) =>
  fn(new Request('http://x', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }));
const events = () => h.emit.mock.calls.map((c) => [c[0], c[1], (c[2] as any).orderId]);

let w: ReturnType<typeof world>;
const open = (o: Parameters<typeof world>[0]) => {
  w = world(o);
  h.db = w.db;
};

beforeEach(() => {
  h.emit.mockClear();
  h.queue.mockClear();
});

describe('«استلم المحدد» — the bulk delivery door', () => {
  it('with «التطبيقات ومنصة الإعلانات»: each delivered parcel queues ONE `order.delivered` and ONE conversion, with the order window’s fields', async () => {
    open({ mode: 'APPS_AND_CONVERSIONS' });
    w.add(A);
    w.add(B);
    const res = await post(many, { orderIds: [A, B] });
    expect(res.status).toBe(200);
    expect((await res.json()).delivered).toBe(2);

    expect(events()).toEqual([
      ['c1', 'order.delivered', A],
      ['c1', 'order.delivered', B],
    ]);
    expect(h.emit.mock.calls[0][2]).toEqual({
      orderId: A, orderNumber: 'ORD-001', shippingStatus: 'DELIVERED', previousStatus: 'OUT_FOR_DELIVERY',
      total: 23, currency: 'JOD', trackingNumber: 'TRK-001',
    });
    expect(h.queue.mock.calls).toEqual([
      ['c1', 'order.delivered', A],
      ['c1', 'order.delivered', B],
    ]);
    // The option is read once for the press, not once per parcel; the «who listens» questions once too.
    expect(w.reads).toEqual({ company: 1, installs: 1, conversions: 1, announceOrders: 1 });
  });

  it('with «التطبيقات بس»: the apps hear it, and no conversion is queued', async () => {
    open({ mode: 'APPS' });
    w.add(A);
    await post(many, { orderIds: [A] });
    expect(events()).toEqual([['c1', 'order.delivered', A]]);
    expect(h.queue).not.toHaveBeenCalled();
    expect(w.reads.conversions).toBe(0);
  });

  it('GUARD — «ما حدا» (OFF), and a company that never chose: nothing is queued and nothing else is read', async () => {
    for (const mode of ['OFF', null] as const) {
      open({ mode });
      w.add(A);
      const res = await post(many, { orderIds: [A] });
      expect((await res.json()).delivered).toBe(1);
      expect(h.emit).not.toHaveBeenCalled();
      expect(h.queue).not.toHaveBeenCalled();
      expect(w.reads).toEqual({ company: 1, installs: 0, conversions: 0, announceOrders: 0 });
    }
  });

  it('a parcel whose transaction rolled back announces nothing; the others still do', async () => {
    open({ mode: 'APPS_AND_CONVERSIONS', breakOn: B });
    w.add(A);
    w.add(B);
    const body = await (await post(many, { orderIds: [A, B] })).json();
    expect(body.delivered).toBe(1);
    expect(events()).toEqual([['c1', 'order.delivered', A]]);
    expect(h.queue.mock.calls).toEqual([['c1', 'order.delivered', A]]);
  });

  it('recorded twice: the second press is refused, and the parcel is announced once', async () => {
    open({ mode: 'APPS_AND_CONVERSIONS' });
    w.add(A);
    await post(many, { orderIds: [A] });
    const again = await (await post(many, { orderIds: [A] })).json();
    expect(again.delivered).toBe(0);
    expect(events()).toEqual([['c1', 'order.delivered', A]]);
    expect(h.queue).toHaveBeenCalledTimes(1);
  });

  it('no app installed and no conversion set up: nothing is queued, and no order is read to announce it', async () => {
    open({ mode: 'APPS_AND_CONVERSIONS', apps: [], conversions: 0 });
    w.add(A);
    await post(many, { orderIds: [A] });
    expect(h.emit).not.toHaveBeenCalled();
    expect(h.queue).not.toHaveBeenCalled();
    expect(w.reads.announceOrders).toBe(0);
  });

  it('an app that listens to something else hears nothing; the conversion is still queued', async () => {
    open({ mode: 'APPS_AND_CONVERSIONS', apps: [['order.created']] });
    w.add(A);
    await post(many, { orderIds: [A] });
    expect(h.emit).not.toHaveBeenCalled();
    expect(h.queue.mock.calls).toEqual([['c1', 'order.delivered', A]]);
  });
});

describe('«استلم» and «رفض / ملغى» — the single door', () => {
  it('«استلم» with «التطبيقات ومنصة الإعلانات»: one `order.delivered`, one conversion — and the door’s mark says who was told', async () => {
    open({ mode: 'APPS_AND_CONVERSIONS' });
    w.add(A);
    const res = await post(single, { orderId: A, outcome: 'ALL' });
    expect(res.status).toBe(200);
    expect(events()).toEqual([['c1', 'order.delivered', A]]);
    expect(h.queue.mock.calls).toEqual([['c1', 'order.delivered', A]]);
    const mark = w.S.activities.find((a) => a.action === 'PARTIAL_DELIVERY_RECORDED');
    expect(JSON.parse(mark.metadata).announced).toBe('APPS_AND_CONVERSIONS');
  });

  it('«رفض / ملغى» — the returned twin: one `order.returned`, and no conversion (a return is no sale)', async () => {
    open({ mode: 'APPS_AND_CONVERSIONS' });
    w.add(A);
    await post(single, { orderId: A, outcome: 'NONE' });
    expect(events()).toEqual([['c1', 'order.returned', A]]);
    expect(h.emit.mock.calls[0][2]).toMatchObject({ shippingStatus: 'RETURNED', previousStatus: 'OUT_FOR_DELIVERY', total: 23 });
    expect(h.queue).not.toHaveBeenCalled();
  });

  it('a partial delivery tells nobody, as the order window tells nobody of one', async () => {
    open({ mode: 'APPS_AND_CONVERSIONS' });
    w.add(A, {
      items: [
        { id: `${A}-i1`, productId: 'p1', productName: 'كريم', quantity: 1, freeQuantity: 0, unitPrice: 10, discountShare: 0, lineTotal: 10, deliveredQty: null, returnedQty: null },
        { id: `${A}-i2`, productId: 'p2', productName: 'صابون', quantity: 1, freeQuantity: 0, unitPrice: 10, discountShare: 0, lineTotal: 10, deliveredQty: null, returnedQty: null },
      ],
    });
    await post(single, { orderId: A, lines: [{ itemId: `${A}-i1`, deliveredQty: 1 }, { itemId: `${A}-i2`, deliveredQty: 0 }] });
    expect(h.emit).not.toHaveBeenCalled();
    expect(h.queue).not.toHaveBeenCalled();
  });

  it('GUARD — OFF: nothing is queued, and the mark is the row it always was', async () => {
    open({ mode: 'OFF' });
    w.add(A);
    await post(single, { orderId: A, outcome: 'ALL' });
    expect(h.emit).not.toHaveBeenCalled();
    expect(h.queue).not.toHaveBeenCalled();
    const mark = w.S.activities.find((a) => a.action === 'PARTIAL_DELIVERY_RECORDED');
    expect('announced' in JSON.parse(mark.metadata)).toBe(false);
  });

  it('recorded twice: the second «استلم» is refused (409) and nothing is announced again', async () => {
    open({ mode: 'APPS' });
    w.add(A);
    await post(single, { orderId: A, outcome: 'ALL' });
    const again = await post(single, { orderId: A, outcome: 'ALL' });
    expect(again.status).toBe(409);
    expect(h.emit).toHaveBeenCalledTimes(1);
    expect(h.queue).not.toHaveBeenCalled();
  });
});
