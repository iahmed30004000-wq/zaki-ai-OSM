# the-receipt-says-what-the-order-was-taken-at.test.tsx

A failing vitest test: it fails on `7af334d` and must pass after the fix. Kept here as text; to run it see [../README.md](../README.md).

Proves:

- **A-099** — The receipt after the order prints the page's price, not the amount the order was taken at

```tsx
// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import React from 'react';

/**
 * AUDIT PROOF (storefront) — THE RECEIPT SAYS WHAT THE ORDER WAS TAKEN AT, NOT WHAT THE PAGE SAID WHEN IT WAS OPENED.
 *
 * The door prices every order itself (`createPublicOrder` → `resolvePublicLines` → `computeCod`) and answers with the
 * figure it wrote: `total`. A page that was opened before the seller changed the bundle's price still holds the OLD
 * price in its props. After the order the form's header becomes the receipt — «طلبك · <figure> · تدفعه عند الاستلام» —
 * and that figure is read from the page's own `offer.price`, never from the door's answer.
 *
 * Here the page was drawn at 22 and the door took the order at 25 (the price was edited in between).
 * Asserts the CORRECT behaviour — the receipt states 25 — so it fails today.
 */

vi.mock('@/lib/leave-for', () => ({ leaveFor: vi.fn() }));
vi.mock('@/lib/api-client', () => ({ apiJson: vi.fn(), apiFetch: vi.fn() }));
vi.mock('@/components/tracking/GlobalTrackingProvider', () => ({
  useTracking: () => ({ trackEvent: vi.fn(), registerPixels: vi.fn(), setPageContext: vi.fn() }),
}));

import OrderForm from '@/components/landing/OrderForm';

// What the page was drawn with: the bundle at 22.
const offers = [{ id: 'o1', name: 'عبوتان', quantity: 2, freeQuantity: 0, price: 22, isDefault: true }];

beforeEach(() => vi.clearAllMocks());
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

async function placeOrder(serverTotal: number) {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () =>
      new Response(
        JSON.stringify({
          success: true, orderNumber: 'JO1-2026-0601', total: serverTotal, currency: 'JOD',
          addonToken: 'x'.repeat(40), postOrderOffer: null, postOrderWindowMinutes: 0, recommendations: [],
        }),
        { status: 200 }
      )
    )
  );
  render(
    <OrderForm slug="demo" productName="كريم تجريبي" basePrice={12} currency="JOD" offers={offers} recommendations={[]} regions={['عمّان']} />
  );
  const field = (name: string) => document.querySelector(`[name="${name}"]`) as HTMLInputElement;
  fireEvent.change(field('full_name'), { target: { value: 'زبون تجريبي' } });
  fireEvent.change(field('phone'), { target: { value: '0790000001' } });
  fireEvent.change(field('address'), { target: { value: 'شارع تجريبي 5' } });
  fireEvent.click(screen.getByRole('button', { name: /المدينة|المحافظة/ }));
  fireEvent.click(screen.getByRole('button', { name: 'عمّان' }));
  fireEvent.submit(document.querySelector('form')!);
  await screen.findByText(/JO1-2026-0601/);
}

/** The receipt band: the line that sits right above «تدفعه عند الاستلام». */
function receiptFigure(): string {
  const said = screen.getByText('تدفعه عند الاستلام');
  return (said.previousElementSibling?.textContent ?? '').replace(/\s+/g, ' ').trim();
}

describe('the receipt after the order', () => {
  it('CONTROL (passes today): when nothing changed, it states the price', async () => {
    await placeOrder(22);
    expect(receiptFigure()).toBe('22 JOD');
  });

  it('states the total the door answered with when the price changed after the page was opened', async () => {
    await placeOrder(25);
    expect(receiptFigure(), 'الإيصال بيقول سعر الصفحة القديم، والطلب انكتب بسعر تاني').toBe('25 JOD');
  });
});
```
