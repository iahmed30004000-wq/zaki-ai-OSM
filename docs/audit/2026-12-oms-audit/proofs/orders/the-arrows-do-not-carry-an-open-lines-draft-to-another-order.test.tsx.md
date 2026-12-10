# the-arrows-do-not-carry-an-open-lines-draft-to-another-order.test.tsx

A failing vitest test: it fails on `7af334d` and must pass after the fix. Kept here as text; to run it see [../README.md](../README.md).

Proves:

- **A-002** — «الطلب السابق / التالي» with the lines form open: the draft made on order A is saved onto order B

```tsx
// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import React from 'react';
import type { Currency } from '@/lib/format';

/**
 * orders-01 — «الطلب التالي» / «الطلب السابق» MUST NOT CARRY AN OPEN DRAFT OF ORDER A ONTO ORDER B.
 *
 * `OrderDetailModal` keeps the SAME `OrderLinesCard` instance when the arrows load another order
 * (`navigateToOrder` → `loadOrder(targetId)` → `setOrder(data.order)`; the card has no `key`), so the test does
 * exactly that: one mounted card, the `order` prop replaced by another order.
 *
 * Correct behaviour (asserted): after the order under the card changes, pressing «حفظ بيانات الطلب» never sends
 * order A's lines to order B's door.
 */

const { apiFetch, apiJson } = vi.hoisted(() => ({ apiFetch: vi.fn(), apiJson: vi.fn() }));

vi.mock('@/lib/api-client', () => ({ apiFetch, apiJson }));
vi.mock('@/components/ui/Confirm', () => ({ useAsk: () => async () => null }));
vi.mock('@/components/ui/ProductThumb', () => ({ ProductThumb: () => <span data-testid="thumb" /> }));
vi.mock('@/components/ui/ProductPicker', () => ({
  ProductPicker: ({
    value,
    onChange,
    products,
  }: {
    value: string;
    onChange: (id: string) => void;
    products: { id: string; name: string }[];
  }) => (
    <select aria-label="المنتج" value={value} onChange={(e) => onChange(e.target.value)}>
      <option value="">—</option>
      {products.map((p) => (
        <option key={p.id} value={p.id}>
          {p.name}
        </option>
      ))}
    </select>
  ),
}));

import { OrderLinesCard } from '@/components/orders/OrderLinesCard';

const CURRENCY: Currency = { code: 'JOD', minorUnit: 3 };

const line = (id: string, productId: string, productName: string, quantity: number, total: number) => ({
  id,
  productId,
  productName,
  quantity,
  freeQuantity: 0,
  unitPrice: String(total / quantity) as unknown as number,
  discountShare: '0' as unknown as number,
  lineTotal: String(total) as unknown as number,
  beforeDiscount: total,
});

const order = (over: Record<string, unknown>) => ({
  confirmationStatus: 'NEW',
  discountAmount: 0,
  deliveryFee: null,
  priceIncludesDelivery: false,
  internalNotes: null,
  customerNotes: null,
  productImageSnapshot: null,
  offer: null,
  deliveryProvider: null,
  ...over,
});

/** Order A: زبون تجريبي أ — 2 × مقشر = 40. */
const ORDER_A = order({
  id: 'orderA',
  version: 7,
  totalAmount: 40,
  quantity: 2,
  sellingPrice: 40,
  customerNotes: 'ملاحظة الطلب أ',
  items: [line('iA', 'pA', 'مقشر', 2, 40)],
  product: { name: 'مقشر', image: null },
  productNameSnapshot: 'مقشر',
});

/** Order B: another customer's order — 1 × شامبو = 10. */
const ORDER_B = order({
  id: 'orderB',
  version: 3,
  totalAmount: 10,
  quantity: 1,
  sellingPrice: 10,
  customerNotes: 'ملاحظة الطلب ب',
  items: [line('iB', 'pB', 'شامبو', 1, 10)],
  product: { name: 'شامبو', image: null },
  productNameSnapshot: 'شامبو',
});

beforeEach(() => {
  vi.clearAllMocks();
  apiJson.mockResolvedValue({
    products: [
      { id: 'pA', name: 'مقشر', basePrice: 20, offers: [] },
      { id: 'pB', name: 'شامبو', basePrice: 10, offers: [] },
    ],
  });
  apiFetch.mockResolvedValue(new Response('{"ok":true}', { status: 200 }));
});
afterEach(cleanup);

describe('the order window’s arrows and an open «بيانات الطلب» draft', () => {
  it('order A’s open draft is never saved onto order B after «الطلب التالي»', async () => {
    const user = userEvent.setup();
    const card = (o: typeof ORDER_A) => (
      // `canEdit` exactly as the window computes it: she holds A's lock; on B she holds none.
      <OrderLinesCard order={o as never} currency={CURRENCY} canEdit={o.id === 'orderA'} onAcquireLock={() => {}} onSaved={() => {}} />
    );
    const view = render(card(ORDER_A));

    // She opens «تعديل» on order A — the draft now holds A's line (2 × مقشر = 40).
    await user.click(screen.getByRole('button', { name: /تعديل/ }));
    await waitFor(() => expect(screen.getByRole('option', { name: 'مقشر' })).toBeTruthy());
    expect((screen.getByPlaceholderText('سعر السطر') as HTMLInputElement).value).toBe('40');

    // «الطلب التالي»: the window hands the SAME card another order.
    view.rerender(card(ORDER_B as never));

    // Whatever the card draws now, a press on its save must not write A's goods onto B.
    const save = screen.queryByRole('button', { name: /حفظ بيانات الطلب/ }) as HTMLButtonElement | null;
    if (save && !save.disabled) await user.click(save);
    await new Promise((r) => setTimeout(r, 20));

    const writesOntoB = apiFetch.mock.calls
      .map(([url, init]) => ({ url: String(url), body: init?.body ? JSON.parse(String(init.body)) : null }))
      .filter((c) => c.url === '/api/orders/orderB' && Array.isArray(c.body?.items));
    const carriedA = writesOntoB.filter((c) => c.body.items.some((it: { productId: string }) => it.productId === 'pA'));

    expect(
      carriedA.map((c) => c.body),
      'order A’s lines (pA × 2 = 40) and note were sent to PATCH /api/orders/orderB with B’s own version'
    ).toEqual([]);
  });
});
```
