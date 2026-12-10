# the-landing-door-refuses-a-withdrawn-product.test.ts

A failing vitest test: it fails on `7af334d` and must pass after the fix. Kept here as text; to run it see [../README.md](../README.md).

Proves:

- **A-097** — A published landing page keeps taking orders for a product set «غير نشط» or «نفد المخزون», and for a store that is not active

```ts
import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * AUDIT PROOF (storefront) — A PRODUCT THE SELLER WITHDREW IS NOT SOLD THROUGH ITS LANDING PAGE EITHER.
 *
 * `Product.status` is ACTIVE · INACTIVE («غير نشط») · OUT_OF_STOCK («نفد المخزون»), set from the product's own dialog.
 * Three of the four public doors read it before anything is written:
 *
 *   · the shop's single-product door  — `status: 'ACTIVE', basePrice > 0` in the product read;
 *   · the shop's cart door            — the same;
 *   · the Zaki Pages door (v1)        — «refuses a paused store or a retired product before anything is written».
 *
 * The landing-page door — `/api/public/landing-pages/<slug>/orders`, the address the adverts point at — reads the page
 * by `{ slug, isPublished: true }` and takes `product: { id, basePrice, name, image }`: the status is never asked for.
 * So a product set «غير نشط» or «نفد المخزون» leaves the shop's shelf and keeps taking orders from its advert.
 *
 * The real route. The database is stood in for by a function that ANSWERS THE QUESTION IT IS ASKED: a read that
 * filters on the product's status gets no page for a withdrawn product; a read that does not gets the row, status
 * included — so the test passes whichever way the door is taught to refuse. Asserts the CORRECT behaviour, so it
 * fails today.
 */

const { db, createPublicOrder } = vi.hoisted(() => ({
  db: {
    landingPage: { findFirst: vi.fn() },
    campaign: { findFirst: vi.fn(async () => null) },
  },
  createPublicOrder: vi.fn(),
}));

vi.mock('@/lib/db', () => ({ db }));
vi.mock('@/lib/campaigns-server', () => ({ resolveCampaign: vi.fn(async () => null) }));
vi.mock('@/lib/rate-limit', () => ({
  rateLimit: () => ({ allowed: true }),
  releaseRateLimit: () => {},
  getClientIp: () => '10.0.0.9',
  UNKNOWN_IP: 'local',
}));
vi.mock('@/lib/public-order', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/public-order')>()),
  createPublicOrder: (...a: unknown[]) => createPublicOrder(...a),
}));

import { POST } from '@/app/api/public/landing-pages/[slug]/orders/route';

/** The page, as the table holds it. */
function page(productStatus: string) {
  return {
    id: 'lp1', companyId: 'c1', storeId: 's1', productId: 'p1', name: 'صفحة تجريبية', slug: 'demo', isPublished: true,
    company: { id: 'c1' },
    product: { id: 'p1', basePrice: 12, name: 'كريم تجريبي', image: null, status: productStatus },
    store: {
      id: 's1', countryId: 'co1', orderPrefix: 'JO1', theme: null, status: 'ACTIVE', storefrontEnabled: true,
      country: { code: 'JO', currencyCode: 'JOD', orderPrefix: 'JO', minorUnit: 3 },
    },
  };
}

/** A where-clause that asks for an ACTIVE product, in any of the shapes Prisma accepts. */
function asksForActiveProduct(where: unknown): boolean {
  const text = JSON.stringify(where ?? {});
  return /"product":\{[^}]*"status":"ACTIVE"/.test(text) || /"product":\{"is":\{[^}]*"status":"ACTIVE"/.test(text);
}

function serve(productStatus: string) {
  db.landingPage.findFirst.mockImplementation(async (args: { where?: unknown }) => {
    const row = page(productStatus);
    if (asksForActiveProduct(args?.where) && productStatus !== 'ACTIVE') return null;
    return row;
  });
}

const order = () =>
  POST(
    new Request('http://localhost/api/public/landing-pages/demo/orders', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-forwarded-for': '10.0.0.9' },
      body: JSON.stringify({ full_name: 'زبون تجريبي', phone: '0790000001', address: 'شارع تجريبي 5', city: 'عمّان' }),
    }),
    { params: Promise.resolve({ slug: 'demo' }) }
  );

beforeEach(() => {
  vi.clearAllMocks();
  createPublicOrder.mockResolvedValue({ ok: true, body: { success: true, orderNumber: 'JO1-2026-0001', total: 12, currency: 'JOD' } });
});

describe('the landing-page door and the product’s own status', () => {
  it('CONTROL (passes today): an ACTIVE product is handed to the one order door', async () => {
    serve('ACTIVE');
    const res = await order();
    expect(res.status).toBe(200);
    expect(createPublicOrder).toHaveBeenCalledTimes(1);
  });

  for (const [status, word] of [['INACTIVE', 'غير نشط'], ['OUT_OF_STOCK', 'نفد المخزون']] as const) {
    it(`a product set «${word}» is refused before anything is written`, async () => {
      serve(status);
      const res = await order();
      expect(createPublicOrder, `الباب استلم طلب على منتج «${word}»`).not.toHaveBeenCalled();
      expect(res.status).toBeGreaterThanOrEqual(400);
    });
  }
});
```
