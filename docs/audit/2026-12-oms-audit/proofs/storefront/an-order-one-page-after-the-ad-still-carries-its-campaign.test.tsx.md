# an-order-one-page-after-the-ad-still-carries-its-campaign.test.tsx

A failing vitest test: it fails on `7af334d` and must pass after the fix. Kept here as text; to run it see [../README.md](../README.md).

Proves:

- **A-098** — An order loses its campaign whenever it is not sent from the very address the ad opened

```tsx
// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import React from 'react';

/**
 * AUDIT PROOF (storefront) — AN ORDER PLACED ONE PAGE AFTER THE AD STILL CARRIES ITS CAMPAIGN.
 *
 * `OrderForm.tsx` says of the campaign code: «From the URL if it is still there, otherwise from where it was put the
 * first time it was seen … by then the query string is often gone». But the only place that puts it anywhere is
 * `campaignCode()`, and its only caller is the submit itself (`campaign: campaignCode()`), so the code is «put» only
 * when an order is already being sent from an address that still has `?c=`. A visitor who arrives on the store's page
 * from an ad (`/s/<store>?c=SPRING1`), opens another product (`/s/<store>/p/<sku>`, no `?c=`) and orders there sends
 * an empty code: the order is credited to no campaign.
 *
 * Asserts the CORRECT behaviour (the code seen on arrival is the code the order carries), so the second case fails
 * today. Fake values only.
 */

vi.mock('@/lib/leave-for', () => ({ leaveFor: vi.fn() }));
vi.mock('@/lib/api-client', () => ({ apiJson: vi.fn(), apiFetch: vi.fn() }));
vi.mock('@/components/tracking/GlobalTrackingProvider', () => ({
  useTracking: () => ({ trackEvent: vi.fn(), registerPixels: vi.fn(), setPageContext: vi.fn() }),
}));

import OrderForm from '@/components/landing/OrderForm';

const offers = [{ id: 'o1', name: 'عبوتان', quantity: 2, freeQuantity: 0, price: 22, isDefault: true }];
let sent: Record<string, unknown>[] = [];

beforeEach(() => {
  vi.clearAllMocks();
  sent = [];
  sessionStorage.clear();
  vi.stubGlobal(
    'fetch',
    vi.fn(async (_url: string, init?: RequestInit) => {
      if (init?.body) sent.push(JSON.parse(String(init.body)));
      return new Response(
        JSON.stringify({
          success: true, orderNumber: 'JO1-2026-0602', total: 22, currency: 'JOD',
          addonToken: 'x'.repeat(40), postOrderOffer: null, postOrderWindowMinutes: 0, recommendations: [],
        }),
        { status: 200 }
      );
    })
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  window.history.replaceState({}, '', '/');
});

function form(slug: string, productName: string) {
  return (
    <OrderForm slug={slug} productName={productName} basePrice={12} currency="JOD" offers={offers} recommendations={[]} regions={['عمّان']} />
  );
}

async function fillAndSend() {
  const field = (name: string) => document.querySelector(`[name="${name}"]`) as HTMLInputElement;
  fireEvent.change(field('full_name'), { target: { value: 'زبون تجريبي' } });
  fireEvent.change(field('phone'), { target: { value: '0790000001' } });
  fireEvent.change(field('address'), { target: { value: 'شارع تجريبي 5' } });
  fireEvent.click(screen.getByRole('button', { name: /المدينة|المحافظة/ }));
  fireEvent.click(screen.getByRole('button', { name: 'عمّان' }));
  fireEvent.submit(document.querySelector('form')!);
  await screen.findByText(/JO1-2026-0602/);
}

describe('the campaign an order is credited to', () => {
  it('CONTROL (passes today): ordering on the very address the ad opened carries the code', async () => {
    window.history.replaceState({}, '', '/s/demo-store?c=SPRING1');
    render(form('front', 'كريم تجريبي'));
    await fillAndSend();
    expect(sent[0]?.campaign).toBe('SPRING1');
  });

  it('ordering one page later — the ad opened the store, she ordered from another product — still carries the code', async () => {
    // 1. The ad opens the store's page; its order form is on the screen.
    window.history.replaceState({}, '', '/s/demo-store?c=SPRING1');
    const first = render(form('front', 'كريم تجريبي'));
    // 2. She opens another product of the same store. Same tab, same visit; the address has no ?c= any more.
    first.unmount();
    window.history.pushState({}, '', '/s/demo-store/p/SERUM-1');
    render(form('serum', 'سيروم تجريبي'));
    // 3. She orders there.
    await fillAndSend();
    expect(sent[0]?.campaign, 'الطلب طلع بلا رمز الحملة اللي جابت الزبونة').toBe('SPRING1');
  });
});
```
