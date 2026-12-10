# one-withdrawn-product-does-not-lock-the-whole-cart.test.tsx

A failing vitest test: it fails on `7af334d` and must pass after the fix. Kept here as text; to run it see [../README.md](../README.md).

Proves:

- **A-100** — One withdrawn product (or one ended offer) locks the whole cart, and the page cannot say which line

```tsx
// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import React from 'react';

/**
 * AUDIT PROOF (storefront) — ONE PRODUCT THE SHOP STOPPED SELLING DOES NOT LOCK THE WHOLE CART.
 *
 * A cart lives on the customer's device (`localStorage`, key `zaki.cart.<slug>`), holds identities and counts only, and
 * never expires. Its names and prices come from `POST /api/public/stores/<slug>/quote`. When ONE line can no longer be
 * sold — the product was set «غير نشط» / «نفد المخزون», or its bundle ended — `resolvePublicLines` refuses the WHOLE
 * basket, and the quote answers 400 with one sentence and no line:
 *
 *     { "error": "أحد المنتجات لم يعد متاحاً. أعد تحميل الصفحة." }
 *
 * `useCart` then drops the quote, `CartView` draws EVERY line as «…» with no name and no price, «إتمام الطلب» is
 * switched off, and reloading (what the sentence asks for) changes nothing — the dead line is still in localStorage.
 * The shopper cannot tell which of the nameless lines to remove.
 *
 * The real route, the real `resolvePublicLines`, the real `useCart` and `CartView`; only the database and the address
 * limiter are stood in for. Asserts the CORRECT behaviour, so it fails today:
 *   1. the door's answer says WHICH line is gone;
 *   2. the cart still names the line that can be bought.
 */

const { db, getStorefront } = vi.hoisted(() => ({
  db: {
    product: { findMany: vi.fn() },
    offer: { findMany: vi.fn(async () => []) },
    order: { groupBy: vi.fn(async () => []) },
    country: { findUnique: vi.fn() },
  },
  getStorefront: vi.fn(),
}));

vi.mock('@/lib/db', () => ({ db }));
vi.mock('@/lib/storefront', () => ({ getStorefront: (...a: unknown[]) => getStorefront(...a) }));
vi.mock('@/lib/rate-limit', () => ({
  rateLimit: () => ({ allowed: true }),
  releaseRateLimit: () => {},
  getClientIp: () => '10.0.0.9',
  UNKNOWN_IP: 'local',
}));

import { POST as quote } from '@/app/api/public/stores/[store]/quote/route';
import { CartView } from '@/components/storefront/CartView';
import { cartKey } from '@/lib/cart';

const SOLD = { id: 'p-sold', name: 'كريم تجريبي', image: null, basePrice: 12 };
const CART = [
  { productId: 'p-sold', offerId: null, quantity: 1 },
  // Added last week; the seller has since set it «غير نشط», so the door's product read no longer returns it.
  { productId: 'p-gone', offerId: null, quantity: 1 },
];

const ask = (items: unknown) =>
  quote(
    new Request('http://localhost/api/public/stores/demo/quote', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ items }),
    }),
    { params: Promise.resolve({ store: 'demo' }) }
  );

beforeEach(() => {
  vi.clearAllMocks();
  getStorefront.mockResolvedValue({ id: 's1', companyId: 'c1', countryId: 'co1', currencyCode: 'JOD', slug: 'demo', name: 'متجر تجريبي' });
  db.country.findUnique.mockResolvedValue({ currencyCode: 'JOD', minorUnit: 3 });
  // The door asks for ACTIVE products of this shop: the withdrawn one is not among them.
  db.product.findMany.mockResolvedValue([SOLD]);
  db.offer.findMany.mockResolvedValue([]);
  window.localStorage.clear();
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('a cart holding one product the shop stopped selling', () => {
  it('CONTROL (passes today): without the withdrawn line the same cart is priced', async () => {
    const res = await ask([CART[0]]);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.lines.map((l: { name: string }) => l.name)).toEqual(['كريم تجريبي']);
    expect(body.cod).toBe(12);
  });

  it('the door says WHICH line is gone, so the page can act on it', async () => {
    const res = await ask(CART);
    const body = await res.json();
    expect(
      JSON.stringify(body),
      `الجواب ما بيسمّي السطر اللي راح: ${JSON.stringify(body)}`
    ).toContain('p-gone');
  });

  it('the cart page still names the line that can be bought', async () => {
    window.localStorage.setItem(cartKey('demo'), JSON.stringify(CART));
    // The page's own request, answered by the real door.
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: string, init?: RequestInit) =>
        quote(
          new Request(`http://localhost${input}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: String(init?.body ?? '') }),
          { params: Promise.resolve({ store: 'demo' }) }
        )
      )
    );
    render(<CartView slug="demo" minorUnit={3} />);
    // The quote has been asked for and answered.
    await waitFor(() => expect((globalThis.fetch as unknown as { mock: { calls: unknown[] } }).mock.calls.length).toBeGreaterThan(0));
    await new Promise((r) => setTimeout(r, 400));
    expect(
      screen.queryByText('كريم تجريبي'),
      `السلة ما بتسمّي ولا سطر — كل الأسطر «…»: ${document.body.textContent?.replace(/\s+/g, ' ').slice(0, 300)}`
    ).not.toBeNull();
  });
});
```
