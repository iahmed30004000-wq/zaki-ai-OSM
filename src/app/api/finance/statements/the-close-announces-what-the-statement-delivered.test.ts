/* eslint-disable @typescript-eslint/no-explicit-any */
import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * ═══════════════════════════════════════════════════════════════════════
 * F-20 — «إغلاق المطابقة» ANNOUNCES THE PARCELS THE STATEMENT DELIVERED, AFTER ITS COMMIT, WHEN THE OWNER SAYS SO.
 *
 * The statement is the courier's word that a parcel was delivered, and the close promotes it to «مُسلَّم». With the company's option
 * «تسليم ومرتجع المكاتب: مين بيسمع؟» on, the door asks the close for the list of what it delivered and hands it to the order window's
 * own announcer once the transaction committed; a close that rolled back announces nothing. OFF asks for no list and announces nothing.
 *
 * `settleStatement` itself is held by `lib/a-statement-delivery-is-listed-for-the-announcer.test.ts`; here it is a stand-in that delivers
 * the parcels it is told to, into whatever list the door handed it.
 * ═══════════════════════════════════════════════════════════════════════
 */

const h = vi.hoisted(() => {
  const S = { mode: null as null | string, deliver: [] as string[], breakAfter: false, listAsked: [] as boolean[] };
  const db: any = {
    courierStatement: {
      findFirst: vi.fn(async () => ({
        id: 'st1', reference: 'ST-1', status: 'APPROVED', approvedAt: new Date('2026-12-02'), matchingClosedAt: null, fileHash: 'ab'.repeat(32),
        currencyCode: 'JOD', createdAt: new Date('2026-12-01'), periodTo: new Date('2026-12-02'),
        matches: [{ result: 'MATCHED', resolution: null, orderId: 'o1' }],
      })),
      updateMany: vi.fn(async () => ({ count: 1 })),
    },
    settlementMatch: { findMany: vi.fn(async () => [{ id: 'm1', orderId: 'o1', result: 'MATCHED', resolution: null }]) },
    company: { findUnique: vi.fn(async () => ({ settings: S.mode === null ? null : JSON.stringify({ deskAnnouncements: { mode: S.mode } }) })) },
    appInstall: { findMany: vi.fn(async () => [{ app: { events: JSON.stringify(['order.delivered']) } }]) },
    customConversion: { count: vi.fn(async () => 1) },
    order: {
      findMany: vi.fn(async ({ where }: any) =>
        where.id.in.map((id: string) => ({ id, orderNumber: `ORD-${id}`, totalAmount: '20.000', currency: 'JOD', trackingNumber: null }))
      ),
    },
    $transaction: vi.fn(async (fn: any) => fn(db)),
  };
  return { S, db, emit: vi.fn<(...a: unknown[]) => Promise<number>>(async () => 1), queue: vi.fn<(...a: unknown[]) => Promise<number>>(async () => 1) };
});

vi.mock('@/lib/db', () => ({ db: h.db }));
vi.mock('@/lib/geo-context', () => ({
  requireContext: async () => ({ user: { id: 'u1', name: 'المحاسب', role: 'ACCOUNTANT' }, companyId: 'c1', storeId: 's1', country: { id: 'jo', minorUnit: 3 } }),
}));
vi.mock('@/lib/authorization', () => ({ can: () => true, requirePermission: async () => ({}) }));
vi.mock('@/lib/audit', () => ({ logAudit: async () => undefined }));
vi.mock('@/lib/statement-erp', () => ({ announceStatementMoney: async () => undefined }));
vi.mock('@/lib/settlement', () => ({ runMatching: async () => undefined, CARRY_OUT_MATCHING: () => ({}) }));
vi.mock('@/lib/statement-close', async (orig) => ({
  ...(await orig<typeof import('@/lib/statement-close')>()),
  approvedBeforeTheSplit: async () => false,
  tellShortfalls: () => undefined,
  settleStatement: async (_tx: unknown, p: any) => {
    h.S.listAsked.push(Array.isArray(p.delivered));
    for (const orderId of h.S.deliver) p.delivered?.push({ orderId, from: 'SHIPPED', to: 'DELIVERED' });
    if (h.S.breakAfter) throw new Error('the close broke after it delivered');
    return { deliveredCount: h.S.deliver.length, settledCount: h.S.deliver.length, acceptedCount: 0, claimCount: 0, shortfalls: [], shortfallsOnCompany: 0, settledEarlier: 0, heldBack: [] };
  },
}));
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

import { POST as close } from './[id]/close/route';

const press = () =>
  close(new Request('http://x', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' }), { params: Promise.resolve({ id: 'st1' }) });

beforeEach(() => {
  h.emit.mockClear();
  h.queue.mockClear();
  h.S.mode = null;
  h.S.deliver = ['o1', 'o2'];
  h.S.breakAfter = false;
  h.S.listAsked = [];
});

describe('«إغلاق المطابقة» and the option', () => {
  it('«التطبيقات ومنصة الإعلانات»: each parcel the statement delivered queues one `order.delivered` and one conversion', async () => {
    h.S.mode = 'APPS_AND_CONVERSIONS';
    const res = await press();
    expect(res.status).toBe(200);
    expect(h.emit.mock.calls.map((c) => [c[1], (c[2] as any).orderId, (c[2] as any).previousStatus])).toEqual([
      ['order.delivered', 'o1', 'SHIPPED'],
      ['order.delivered', 'o2', 'SHIPPED'],
    ]);
    expect(h.queue.mock.calls).toEqual([
      ['c1', 'order.delivered', 'o1'],
      ['c1', 'order.delivered', 'o2'],
    ]);
  });

  it('«التطبيقات بس»: the apps hear it, no conversion', async () => {
    h.S.mode = 'APPS';
    await press();
    expect(h.emit).toHaveBeenCalledTimes(2);
    expect(h.queue).not.toHaveBeenCalled();
  });

  it('a close that rolled back announces nothing', async () => {
    h.S.mode = 'APPS_AND_CONVERSIONS';
    h.S.breakAfter = true;
    await press().catch(() => undefined);
    expect(h.emit).not.toHaveBeenCalled();
    expect(h.queue).not.toHaveBeenCalled();
  });

  it('GUARD — OFF: no list is asked of the close, and nothing is queued', async () => {
    h.S.mode = 'OFF';
    expect((await press()).status).toBe(200);
    expect(h.S.listAsked).toEqual([false]);
    expect(h.emit).not.toHaveBeenCalled();
    expect(h.queue).not.toHaveBeenCalled();
  });
});
