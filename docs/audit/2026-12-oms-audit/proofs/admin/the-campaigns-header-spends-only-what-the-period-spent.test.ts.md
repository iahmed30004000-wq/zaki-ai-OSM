# the-campaigns-header-spends-only-what-the-period-spent.test.ts

A failing vitest test: it fails on `7af334d` and must pass after the fix. Kept here as text; to run it see [../README.md](../README.md).

Proves:

- **A-110** — «الحملات»: «أُنفق» is the campaign's spend since it began, set against the orders of the chosen period — and the screen opens on «اليوم»

```ts
import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * admin-04 — «أُنفق» ON THE CAMPAIGNS SCREEN IS WHAT WAS SPENT IN THE PERIOD BEING READ.
 *
 * `GET /api/growth/campaigns` reads the orders of the chosen period
 * (`campaignPerformance({ …, start, end })`, route.ts:62) and puts beside them
 * `Number(c.spend)` (route.ts:76) — the campaign's spend over its WHOLE life
 * (`windowFor`: start → today, ads/sync.ts:72-76, or the figure the seller
 * typed). The route's own comment says the header is «What the shop actually
 * spent and made in the window» (route.ts:130).
 *
 * The screen opens on «اليوم» (CampaignsScreen.tsx:126), so a campaign that has
 * spent 10 a day for thirty days shows «أُنفق 300» against today's orders, and
 * «الفرق», «العائد على الإنفاق», «كلفة الطلب» are worked out from that.
 *
 * The fake database also holds the per-day spend rows (`ad_spend_days`, which
 * the nightly pull already fills) and answers findMany / groupBy / aggregate on
 * them with the dates asked, so a fix that reads them passes.
 */

const { state, DAY } = vi.hoisted(() => ({ state: { now: new Date('2026-12-10T09:00:00.000Z') }, DAY: 86_400_000 }));

vi.mock('@/lib/db', () => {
  const start = new Date(state.now.getTime() - 29 * DAY);
  const campaign = {
    id: 'camp1', name: 'حملة تجريبية', platform: 'META', code: 'AB12', status: 'ACTIVE',
    spend: 300, spendSource: 'SYNCED', externalId: 'ext1', adAccountId: 'acc1', lastSyncAt: state.now,
    startDate: start, endDate: null, notes: null, sortOrder: 0, productId: null,
    landingPage: null, product: null, adAccount: { id: 'acc1', accountName: 'حساب تجريبي', accountId: 'act_1', status: 'CONNECTED' },
  };
  // 10 a day for thirty days, today included: 300 in all.
  const days = Array.from({ length: 30 }, (_, i) => ({
    companyId: 'c1', storeId: 's1', adAccountId: 'acc1', adId: 'ad1', adsetId: 'set1', campaignId: 'ext1',
    date: new Date(Date.UTC(2026, 11, 10) - i * DAY), spend: 10, currency: 'JOD',
  }));
  const inRange = (w: { date?: { gte?: Date; lte?: Date; gt?: Date; lt?: Date } } | undefined) =>
    days.filter((d) => {
      const r = w?.date ?? {};
      return (!r.gte || d.date >= r.gte) && (!r.gt || d.date > r.gt) && (!r.lte || d.date <= r.lte) && (!r.lt || d.date < r.lt);
    });
  const sum = (rows: typeof days) => rows.reduce((n, r) => n + r.spend, 0);
  const db = {
    campaign: { findMany: async () => [campaign] },
    store: { findFirst: async () => ({ slug: 'shop' }) },
    adAccount: { findMany: async () => [] },
    adSpendDay: {
      findMany: async (a: { where?: { date?: object } }) => inRange(a?.where as never),
      aggregate: async (a: { where?: { date?: object } }) => ({ _sum: { spend: sum(inRange(a?.where as never)) } }),
      groupBy: async (a: { where?: { date?: object } }) => {
        const rows = inRange(a?.where as never);
        return rows.length ? [{ campaignId: 'ext1', adAccountId: 'acc1', currency: 'JOD', _sum: { spend: sum(rows) } }] : [];
      },
    },
  };
  return { db, default: db };
});
vi.mock('@/lib/geo-context', () => ({
  requireContext: vi.fn(async () => ({
    user: { id: 'u1', role: 'SUPER_ADMIN', status: 'ACTIVE', companyId: 'c1', effectiveGrants: { fullAccess: true, grants: {} } },
    companyId: 'c1', storeId: 's1', countryId: 'jo',
    country: { id: 'jo', code: 'JO', currencyCode: 'JOD', minorUnit: 3, timezone: 'Asia/Amman' },
  })),
}));
vi.mock('@/lib/authorization', async (orig) => ({
  ...(await orig<typeof import('@/lib/authorization')>()),
  requirePermission: vi.fn(async () => ({ id: 'u1' })),
}));
vi.mock('@/lib/insights-key', () => ({ mayReadInsights: () => false }));
vi.mock('@/lib/audit', () => ({ logAudit: vi.fn() }));
vi.mock('@/lib/passkey', () => ({ publicOrigin: () => 'https://shop.example' }));
// Today's orders of this campaign: two came, one delivered for 25.
vi.mock('@/lib/attribution-performance', () => ({
  campaignPerformance: vi.fn(async () => [
    { id: 'camp1', brought: 2, confirmed: 1, rejected: 0, delivered: 1, returned: 0, confirmationRate: 50, deliveryRate: 100, revenue: 25 },
  ]),
}));

import { GET } from '@/app/api/growth/campaigns/route';

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(state.now);
});

describe('the campaigns header for «اليوم»', () => {
  it('a campaign that spent 10 a day for thirty days: «أُنفق» for today is not its 300 of a lifetime', async () => {
    const res = await GET(new Request('http://x/api/growth/campaigns?period=today'));
    vi.useRealTimers();
    expect(res.status).toBe(200);
    const body = (await res.json()) as { totals: { spend: number; net: number }; campaigns: { money: { spend: number } }[] };

    expect(
      body.totals.spend,
      `«أُنفق» لليوم = ${body.totals.spend} (إنفاق الحملة منذ بدايتها) مقابل طلبات يوم واحد — «الفرق» = ${body.totals.net}`
    ).toBeLessThan(300);
    expect(body.campaigns[0].money.spend).toBeLessThan(300);
  });
});
```
