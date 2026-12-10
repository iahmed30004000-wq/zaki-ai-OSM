# a-cart-order-carries-the-campaign-that-brought-it.test.tsx

A failing vitest test: it fails on `7af334d` and must pass after the fix. Kept here as text; to run it see [../README.md](../README.md).

Proves:

- **A-098** — An order loses its campaign whenever it is not sent from the very address the ad opened

```tsx
// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import React from 'react';

/**
 * AUDIT PROOF (storefront) — AN ORDER PLACED THROUGH THE CART IS CREDITED TO THE ADVERT THAT BROUGHT THE SHOPPER.
 *
 * An advert's link carries `?c=<code>`. The landing form remembers it for the visit (`sessionStorage`, key
 * `zaki_campaign`) and sends it with the order (`OrderForm.tsx`: `campaign: campaignCode()`); each door resolves the
 * code against the shop's own campaigns (`resolveCampaign`) and writes `campaignId` on the order.
 *
 * The cart's door is written to receive it too —
 *     `const campaignId = await resolveCampaign(store.companyId, store.id, raw?.campaign)`
 * — and the cart's form never sends it: the body is `{ ...values, items }`. Every order that goes through
 * `/s/<shop>/checkout` is written with no campaign, whatever link the shopper arrived by.
 *
 * The real `CheckoutForm` and `useCart`; the network is stood in for and the order's body is read off the wire.
 * Asserts the CORRECT behaviour — the body carries the code — so it fails today.
 */

const push = vi.fn();
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push, replace: vi.fn(), refresh: vi.fn(), prefetch: vi.fn() }),
}));
vi.mock('@/components/tracking/GlobalTrackingProvider', () => ({
  useTracking: () => ({ trackEvent: vi.fn(), registerPixels: vi.fn(), setPageContext: vi.fn() }),
}));

import { CheckoutForm } from '@/components/storefront/CheckoutForm';
import { cartKey } from '@/lib/cart';

let orderBodies: Record<string, unknown>[] = [];

beforeEach(() => {
  orderBodies = [];
  push.mockClear();
  window.localStorage.clear();
  window.sessionStorage.clear();
  window.localStorage.setItem(cartKey('demo'), JSON.stringify([{ productId: 'p1', offerId: null, quantity: 1 }]));
  // The shopper arrived by an advert: the code is in the address AND remembered for the visit, as the landing form
  // keeps it — so the test passes whichever of the two the cart's form is taught to read.
  window.history.replaceState(null, '', '/s/demo/checkout?c=SPRING1');
  window.sessionStorage.setItem('zaki_campaign', 'SPRING1');

  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: string, init?: RequestInit) => {
      if (String(input).endsWith('/quote')) {
        return new Response(
          JSON.stringify({
            lines: [{ productId: 'p1', name: 'كريم تجريبي', image: null, offerId: null, offerName: null, quantity: 1, freeQuantity: 0, unitPrice: 12, lineTotal: 12 }],
            subtotal: 12, cod: 12, currency: 'JOD', minorUnit: 3, pieces: 1,
          }),
          { status: 200 }
        );
      }
      if (String(input).endsWith('/api/public/stores/demo/orders')) {
        orderBodies.push(JSON.parse(String(init?.body ?? '{}')));
        return new Response(JSON.stringify({ success: true, orderNumber: 'JO1-2026-0601', total: 12, currency: 'JOD' }), { status: 200 });
      }
      throw new Error(`unexpected ${input}`);
    })
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('the cart’s order', () => {
  it('is sent with the campaign code the shopper arrived with', async () => {
    render(
      <CheckoutForm
        slug="demo" minorUnit={3}
        fields={['name', 'phone', 'region', 'address']} required={['name', 'phone', 'region', 'address']}
        regions={['عمّان']} submitText="تأكيد الطلب"
      />
    );
    // The total has arrived, so the button is live.
    await waitFor(() => expect((document.querySelector('button[type="submit"]') as HTMLButtonElement).disabled).toBe(false));

    const field = (name: string) => document.querySelector(`[name="${name}"]`) as HTMLInputElement;
    fireEvent.change(field('full_name'), { target: { value: 'زبون تجريبي' } });
    fireEvent.change(field('phone'), { target: { value: '0790000001' } });
    fireEvent.change(field('city'), { target: { value: 'عمّان' } });
    fireEvent.change(field('address'), { target: { value: 'شارع تجريبي 5' } });
    fireEvent.submit(document.querySelector('form')!);

    await waitFor(() => expect(orderBodies.length).toBe(1));
    // CONTROL: the order itself went out as the door expects it.
    expect(orderBodies[0].items).toEqual([{ productId: 'p1', quantity: 1 }]);
    expect(orderBodies[0].full_name).toBe('زبون تجريبي');
    // The proof.
    expect(
      orderBodies[0].campaign,
      `طلب السلة طلع بلا رمز الحملة: ${JSON.stringify(Object.keys(orderBodies[0]))}`
    ).toBe('SPRING1');
    expect(screen.queryByRole('alert')).toBeNull();
  });
});
```
