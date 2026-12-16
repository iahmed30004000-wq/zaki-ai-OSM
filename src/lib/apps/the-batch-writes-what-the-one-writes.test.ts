/* eslint-disable @typescript-eslint/no-explicit-any */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * ═══════════════════════════════════════════════════════════════════════
 * F-20 — THE BATCH WRITES WHAT THE ONE WRITES, BYTE FOR BYTE.
 *
 * The desks announce a whole press at once (`emitAppEvents`, `queueConversionsMany`) instead of calling the order window's
 * `emitAppEvent` / `queueConversions` once per parcel — a handful of queries for fifty parcels instead of fifty times four. That is
 * only allowed if what reaches the apps, Zaki Pages and the ad platform is the very same: the same rows, the same bodies, the same
 * idempotency keys and event ids. So the same orders go through both, at the same frozen instant, and the written rows are compared.
 * ═══════════════════════════════════════════════════════════════════════
 */

const h = vi.hoisted(() => {
  const orders: any[] = [
    // From a landing page, and from Zaki Pages too (it carries `externalLandingPageId`).
    { id: 'o1', companyId: 'c1', orderNumber: 'ORD-1', externalLandingPageId: 'ext-1', source: 'Landing Page', landingPageId: 'lp1', storeId: 's1', countryId: 'jo', ccSender: null, statusLogs: [] },
    // From the storefront, sent to the ad platform by Zaki Pages itself: written SKIPPED, owed nothing.
    { id: 'o2', companyId: 'c1', orderNumber: 'ORD-2', externalLandingPageId: null, source: 'Store', landingPageId: null, storeId: 's1', countryId: 'jo', ccSender: 'pages', statusLogs: [] },
    // Typed in by hand: owed no conversion.
    { id: 'o3', companyId: 'c1', orderNumber: 'ORD-3', externalLandingPageId: null, source: 'Manual', landingPageId: null, storeId: 's1', countryId: 'jo', ccSender: null, statusLogs: [] },
    // Cancelled by the duplicates rule: written SKIPPED with the reason.
    { id: 'o4', companyId: 'c1', orderNumber: 'ORD-4', externalLandingPageId: 'ext-4', source: 'Landing Page', landingPageId: 'lp1', storeId: 's1', countryId: 'jo', ccSender: null, statusLogs: [{ id: 'mark' }] },
    // Another store's sale: the store-scoped pixel never hears it.
    { id: 'o5', companyId: 'c1', orderNumber: 'ORD-5', externalLandingPageId: null, source: 'Landing Page', landingPageId: 'lp2', storeId: 's2', countryId: 'jo', ccSender: null, statusLogs: [] },
  ];
  const writes = { apps: [] as any[], conversions: [] as any[] };
  const queries: string[] = [];
  const db: any = {
    appInstall: {
      findMany: vi.fn(async () => {
        queries.push('appInstall.findMany');
        return [
          { id: 'i-replies', app: { events: JSON.stringify(['order.delivered', 'order.returned']), webhookUrl: 'https://replies.example/hook' } },
          { id: 'i-pages', app: { events: JSON.stringify(['pages.order_status']), webhookUrl: 'https://pages.example/hook' } },
          { id: 'i-other', app: { events: JSON.stringify(['order.created']), webhookUrl: 'https://other.example/hook' } },
        ];
      }),
    },
    order: {
      findFirst: vi.fn(async ({ where }: any) => {
        queries.push('order.findFirst');
        const o = orders.find((x) => x.id === where.id && x.companyId === where.companyId);
        if (!o) return null;
        if (where.externalLandingPageId && !o.externalLandingPageId) return null;
        return structuredClone(o);
      }),
      findMany: vi.fn(async ({ where }: any) => {
        queries.push('order.findMany');
        return orders
          .filter((x) => where.id.in.includes(x.id) && x.companyId === where.companyId)
          .filter((x) => !where.externalLandingPageId || x.externalLandingPageId)
          .map((x) => structuredClone(x));
      }),
    },
    appDelivery: {
      createMany: vi.fn(async ({ data, skipDuplicates }: any) => {
        queries.push('appDelivery.createMany');
        writes.apps.push(...data.map((d: any) => ({ ...d, skipDuplicates: !!skipDuplicates })));
        return { count: data.length };
      }),
    },
    customConversion: {
      findMany: vi.fn(async () => {
        queries.push('customConversion.findMany');
        return [
          { id: 'cc-everywhere', pixel: { scope: 'GLOBAL', storeId: null, countryId: null } },
          { id: 'cc-store-1', pixel: { scope: 'LANDING_PAGES', storeId: 's1', countryId: null } },
        ];
      }),
    },
    conversionDelivery: {
      createMany: vi.fn(async ({ data, skipDuplicates }: any) => {
        queries.push('conversionDelivery.createMany');
        writes.conversions.push(...data.map((d: any) => ({ ...d, skipDuplicates: !!skipDuplicates })));
        return { count: data.length };
      }),
    },
  };
  return { db, writes, queries };
});

vi.mock('@/lib/db', () => ({ db: h.db }));
vi.mock('../db', () => ({ db: h.db }));

import { emitAppEvent, emitAppEvents, type AppEvent } from './events';
import { queueConversions, queueConversionsMany } from '../conversions/emit';

const byKey = (r: any) => `${r.installId ?? r.conversionId}|${r.event ?? ''}|${r.orderId ?? ''}|${r.payload ?? ''}|${r.eventId ?? ''}`;
const sorted = (rows: any[]) => [...rows].sort((a, b) => (byKey(a) < byKey(b) ? -1 : 1));

const items: { event: AppEvent; payload: Record<string, unknown> }[] = [
  { event: 'order.delivered', payload: { orderId: 'o1', orderNumber: 'ORD-1', shippingStatus: 'DELIVERED', previousStatus: 'SHIPPED', total: 31.5, currency: 'JOD', trackingNumber: 'T1' } },
  { event: 'order.returned', payload: { orderId: 'o4', orderNumber: 'ORD-4', shippingStatus: 'RETURNED', previousStatus: 'FAILED_DELIVERY', total: 12, currency: 'JOD', trackingNumber: null } },
  { event: 'order.delivered', payload: { orderId: 'o3', orderNumber: 'ORD-3', shippingStatus: 'DELIVERED', previousStatus: 'SHIPPED', total: 7.25, currency: 'SYP', trackingNumber: 'T3' } },
];

beforeEach(() => {
  vi.useFakeTimers({ now: new Date('2026-12-16T09:30:00.000Z'), toFake: ['Date'] });
  h.writes.apps = [];
  h.writes.conversions = [];
  h.queries.length = 0;
});
afterEach(() => vi.useRealTimers());

describe('emitAppEvents = emitAppEvent for each item', () => {
  it('the same rows to the same apps — the six’s envelopes and Zaki Pages’ keyed rows — byte for byte', async () => {
    let one = 0;
    for (const it of items) one += await emitAppEvent('c1', it.event, it.payload);
    const fromOne = sorted(h.writes.apps);

    h.writes.apps = [];
    const many = await emitAppEvents('c1', items);
    const fromMany = sorted(h.writes.apps);

    expect(fromOne.length).toBeGreaterThan(0);
    expect(fromMany).toEqual(fromOne);
    expect(many).toBe(one);
    // The two Zaki Pages orders, each keyed and written with skipDuplicates; the hand-typed one is not a Pages order.
    const pages = fromMany.filter((r) => r.event === 'pages.order_status');
    expect(pages.map((r) => r.idempotencyKey).sort()).toEqual(['pages.order_status:c1:o1:delivered', 'pages.order_status:c1:o4:returned']);
    expect(pages.every((r) => r.skipDuplicates)).toBe(true);
  });

  it('a whole press is a handful of queries, not four per order — and none when the caller already read the apps', async () => {
    h.queries.length = 0;
    await emitAppEvents('c1', items);
    expect(h.queries).toEqual(['appInstall.findMany', 'appDelivery.createMany', 'order.findMany', 'appDelivery.createMany']);

    const installs = await h.db.appInstall.findMany();
    h.queries.length = 0;
    await emitAppEvents('c1', items, installs);
    expect(h.queries).not.toContain('appInstall.findMany');
  });
});

describe('queueConversionsMany = queueConversions for each order', () => {
  it('the same rows (owed, Zaki Pages’ SKIPPED, the duplicate’s SKIPPED), the same event ids, the same count', async () => {
    const ids = ['o1', 'o2', 'o3', 'o4', 'o5'];
    let one = 0;
    for (const id of ids) one += await queueConversions('c1', 'order.delivered', id);
    const fromOne = sorted(h.writes.conversions);

    h.writes.conversions = [];
    h.queries.length = 0;
    const many = await queueConversionsMany('c1', 'order.delivered', ids);
    const fromMany = sorted(h.writes.conversions);

    expect(fromOne.length).toBeGreaterThan(0);
    expect(fromMany).toEqual(fromOne);
    expect(many).toBe(one);
    expect(fromMany.every((r) => r.skipDuplicates)).toBe(true);
    // One read of the conversions, one of the orders, one insert of what is owed and one of what is written for the record only.
    expect(h.queries).toEqual(['customConversion.findMany', 'order.findMany', 'conversionDelivery.createMany', 'conversionDelivery.createMany']);
  });

  it('a store with no conversion: one read, and nothing else', async () => {
    h.db.customConversion.findMany.mockImplementationOnce(async () => {
      h.queries.push('customConversion.findMany');
      return [];
    });
    expect(await queueConversionsMany('c1', 'order.delivered', ['o1', 'o2'])).toBe(0);
    expect(h.queries).toEqual(['customConversion.findMany']);
    expect(h.writes.conversions).toEqual([]);
  });
});
