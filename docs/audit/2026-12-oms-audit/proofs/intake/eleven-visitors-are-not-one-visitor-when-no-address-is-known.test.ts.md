# eleven-visitors-are-not-one-visitor-when-no-address-is-known.test.ts

A failing vitest test: it fails on `7af334d` and must pass after the fix. Kept here as text; to run it see [../README.md](../README.md).

Proves:

- **A-093** — when the server cannot read the visitor's address, all visitors of the public order doors are ONE visitor: ten orders in ten minutes for everybody

```ts
/**
 * AUDIT PROOF (intake) — the public order door when the server cannot tell visitors apart.
 *
 * Without `TRUST_PROXY=true` (or with a forwarded chain it cannot read) `getClientIp` answers the one word `local` for every
 * visitor, and `POST /api/public/landing-pages/[slug]/orders` counts all of them in ONE bucket — `lp_order:local`, ten
 * requests in ten minutes — before it reads a single field. The add-on doors already hold the rule «with no address to tell
 * visitors apart, no stranger can use the shared bucket as a switch»
 * (`src/app/api/public/the-token-comes-before-the-counter.test.ts:101`); the order door is where it costs an order.
 *
 * The real route, the real limiter; the page read and the order engine are doubles. Fake values only.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({
  createPublicOrder: vi.fn(async () => ({ ok: true as const, body: { success: true, orderNumber: 'ORD-2026-0001' } })),
}));
vi.mock('@/lib/db', () => ({
  db: {
    landingPage: {
      findFirst: async () => ({
        id: 'lp1', name: 'صفحة تجريبية', slug: 'offer-1', companyId: 'c1', productId: 'p1',
        company: { id: 'c1' },
        product: { id: 'p1', basePrice: 10, name: 'منتج تجريبي', image: null, status: 'ACTIVE' },
        store: { id: 's1', status: 'ACTIVE', countryId: 'jo', orderPrefix: null, theme: null, country: { code: 'JO', currencyCode: 'JOD', orderPrefix: 'ORD', minorUnit: 3 } },
      }),
    },
  },
}));
vi.mock('@/lib/public-order', () => ({ createPublicOrder: (...a: unknown[]) => h.createPublicOrder(...(a as [])) }));
vi.mock('@/lib/campaigns-server', () => ({ resolveCampaign: async () => null }));

import { POST } from '@/app/api/public/landing-pages/[slug]/orders/route';

/** One visitor: his own number, his own (unread) forwarded address — eleven different people. */
const visitor = (n: number) =>
  POST(
    new Request('http://localhost/api/public/landing-pages/offer-1/orders', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-forwarded-for': `203.0.113.${n}` },
      body: JSON.stringify({ full_name: 'زبون تجريبي', phone: `07900000${String(n).padStart(2, '0')}`, address: 'شارع تجريبي بناية 1', city: 'عمّان' }),
    }),
    { params: Promise.resolve({ slug: 'offer-1' }) }
  );

beforeEach(() => {
  vi.clearAllMocks();
  delete process.env.TRUST_PROXY;
  delete process.env.TRUST_PROXY_HOPS;
});

describe('eleven different visitors order from a landing page within ten minutes, and the server knows no address', () => {
  it('the eleventh visitor’s order is taken like the first ten', async () => {
    const statuses: number[] = [];
    for (let n = 1; n <= 11; n++) statuses.push((await visitor(n)).status);
    expect(statuses).toEqual(Array(11).fill(200));
    expect(h.createPublicOrder).toHaveBeenCalledTimes(11);
  });
});
```
