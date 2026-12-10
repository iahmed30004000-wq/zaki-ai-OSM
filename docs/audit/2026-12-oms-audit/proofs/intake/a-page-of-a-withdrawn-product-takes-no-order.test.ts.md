# a-page-of-a-withdrawn-product-takes-no-order.test.ts

A failing vitest test: it fails on `7af334d` and must pass after the fix. Kept here as text; to run it see [../README.md](../README.md).

Proves:

- **A-097** — A published landing page keeps taking orders for a product set «غير نشط» or «نفد المخزون», and for a store that is not active

```ts
/**
 * AUDIT PROOF (intake) — the in-repo landing page door and a product the owner withdrew.
 *
 * The storefront doors sell only `status: 'ACTIVE'` products, and the Zaki Pages door refuses a product or a store that is
 * not ACTIVE (`v1/landing-door.ts › sellableProduct`). `POST /api/public/landing-pages/[slug]/orders` reads the page's
 * product without its status and the store without its status, and hands both to the order engine, which never asks.
 *
 * The db double returns the published page of an INACTIVE product in a store that is not ACTIVE; it honours a
 * `status: 'ACTIVE'` filter if the door ever asks for one, so either way of fixing passes. Fake values only.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({
  page: null as Record<string, unknown> | null,
  createPublicOrder: vi.fn(async () => ({ ok: true as const, body: { success: true, orderNumber: 'ORD-2026-0001' } })),
  findFirst: vi.fn(),
}));
vi.mock('@/lib/db', () => ({ db: { landingPage: { findFirst: (...a: unknown[]) => h.findFirst(...a) } } }));
vi.mock('@/lib/public-order', () => ({ createPublicOrder: (...a: unknown[]) => h.createPublicOrder(...(a as [])) }));
vi.mock('@/lib/campaigns-server', () => ({ resolveCampaign: async () => null }));

import { POST } from '@/app/api/public/landing-pages/[slug]/orders/route';

const body = { full_name: 'زبون تجريبي', phone: '0790000001', address: 'شارع تجريبي بناية 1', city: 'عمّان' };
const call = () =>
  POST(
    new Request('http://localhost/api/public/landing-pages/offer-1/orders', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }),
    { params: Promise.resolve({ slug: 'offer-1' }) }
  );

const page = (product: string, store: string) => ({
  id: 'lp1', name: 'صفحة تجريبية', slug: 'offer-1', companyId: 'c1', productId: 'p1',
  company: { id: 'c1' },
  product: { id: 'p1', basePrice: 10, name: 'منتج تجريبي', image: null, status: product },
  store: { id: 's1', status: store, countryId: 'jo', orderPrefix: null, theme: null, country: { code: 'JO', currencyCode: 'JOD', orderPrefix: 'ORD', minorUnit: 3 } },
});

beforeEach(() => {
  vi.clearAllMocks();
  // A door that asks only for ACTIVE rows gets nothing for a row that is not.
  h.findFirst.mockImplementation(async (args: { where?: unknown }) => {
    const asksActive = JSON.stringify(args?.where ?? {}).includes('"status":"ACTIVE"');
    const p = h.page as { product: { status: string }; store: { status: string } };
    return asksActive && (p.product.status !== 'ACTIVE' || p.store.status !== 'ACTIVE') ? null : h.page;
  });
});

describe('a published landing page', () => {
  it('CONTROL: of an ACTIVE product in an ACTIVE store hands the order to the engine', async () => {
    h.page = page('ACTIVE', 'ACTIVE');
    const res = await call();
    expect(res.status).toBe(200);
    expect(h.createPublicOrder).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['a product the owner made «غير نشط»', 'INACTIVE', 'ACTIVE'],
    ['a product marked «نفد المخزون»', 'OUT_OF_STOCK', 'ACTIVE'],
    ['a store that is not ACTIVE', 'ACTIVE', 'INACTIVE'],
  ])('of %s takes no order', async (_name, product, store) => {
    h.page = page(product, store);
    const res = await call();
    expect(h.createPublicOrder).not.toHaveBeenCalled();
    expect(res.status).toBeGreaterThanOrEqual(400);
  });
});
```
