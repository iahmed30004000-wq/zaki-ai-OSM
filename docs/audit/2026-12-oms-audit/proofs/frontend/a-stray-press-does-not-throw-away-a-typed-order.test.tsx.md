# a-stray-press-does-not-throw-away-a-typed-order.test.tsx

A failing vitest test: it fails on `7af334d` and must pass after the fix. Kept here as text; to run it see [../README.md](../README.md).

Proves:

- **A-133** — A stray press beside a form dialog, or one Escape, throws away everything typed: the kit `Modal` has no dirty guard — «طلب سريع جديد» and the large stock-count forms

```tsx
// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import React from 'react';

/**
 * AUDIT PROOF (frontend) — WHAT IS TYPED IN «طلب سريع جديد» SURVIVES A STRAY PRESS.
 *
 * The seller has the customer on the phone and has typed his number, his name and his address. One press on the dimmed
 * page beside the dialog (on a phone: the strip above the bottom sheet), or one Escape, must not cost her all of it:
 * either the dialog stays, or it asks, or what she typed is still there when she opens it again.
 *
 * Asserts the CORRECT behaviour, so it fails today: the kit's `Modal` calls `onClose` on the backdrop and on Escape with no
 * question, and `CreateOrderModal` wipes every field each time it opens.
 *
 * Setup copied from `src/components/orders/confirm-now-in-the-new-order-form.test.tsx`. Fake values only.
 */

const { apiFetch, apiJson, toast, user } = vi.hoisted(() => ({
  apiFetch: vi.fn(),
  apiJson: vi.fn(),
  toast: { done: vi.fn(), warn: vi.fn(), failed: vi.fn() },
  user: { current: null as unknown },
}));

vi.mock('@/lib/api-client', () => ({ apiFetch: (...a: unknown[]) => apiFetch(...a), apiJson: (...a: unknown[]) => apiJson(...a) }));
vi.mock('@/context/AppContext', () => ({
  useApp: () => ({ t: (k: string) => k, locale: 'ar', isRtl: true, currentUser: user.current }),
}));
vi.mock('@/components/ui/Toast', () => ({ useToast: () => toast }));
vi.mock('@/hooks/useMayOpen', () => ({ useMayOpen: () => () => true }));
vi.mock('@/hooks/useRegions', () => ({
  useRegions: () => ({
    regions: [{ id: 'r1', name: 'عمّان', delivery: null, deliveryAr: null }],
    countryName: 'الأردن',
    currency: { code: 'JOD', minorUnit: 3 },
    loading: false,
  }),
}));
vi.mock('@/hooks/useDeliveryEta', () => ({ useDeliveryEta: () => ({ eta: null, loading: false }) }));
vi.mock('@/hooks/useProducts', () => ({
  useProducts: () => ({ products: [{ id: 'p1', name: 'كريم', basePrice: 10, offers: [] }], loading: false }),
}));

import { CreateOrderModal } from '@/components/orders/CreateOrderModal';

const PHONE = 'مثال: 09xxxxxxxx';
const NAME = 'مثال: عبدالله عبدالقادر';
const ADDRESS = 'الشارع، البناء، المنطقة...';

/** The screen that owns the dialog, as every screen does it: a boolean, and `onClose` turns it off. */
function Screen() {
  const [open, setOpen] = React.useState(true);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>
        طلب جديد
      </button>
      <CreateOrderModal isOpen={open} onClose={() => setOpen(false)} onSuccess={() => {}} />
    </>
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  user.current = { id: 'u1', status: 'ACTIVE', role: 'MODERATOR', permissions: ['orders.create'] };
  apiFetch.mockResolvedValue({ ok: true, json: async () => ({}) });
  apiJson.mockResolvedValue({});
});
afterEach(cleanup);

const typeTheCustomer = async () => {
  render(<Screen />);
  await screen.findByLabelText('المحافظة');
  fireEvent.change(screen.getByPlaceholderText(PHONE), { target: { value: '0790000001' } });
  fireEvent.change(screen.getByPlaceholderText(NAME), { target: { value: 'زبون تجريبي' } });
  fireEvent.change(screen.getByPlaceholderText(ADDRESS), { target: { value: 'عمّان - شارع تجريبي 1' } });
};

/** Whatever the dialog did with the press, what she typed must still be reachable: on screen now, or after opening it again. */
const whatIsLeft = async () => {
  if (!screen.queryByPlaceholderText(NAME)) {
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'طلب جديد' }));
    });
    await screen.findByLabelText('المحافظة');
  }
  return {
    phone: (screen.getByPlaceholderText(PHONE) as HTMLInputElement).value,
    name: (screen.getByPlaceholderText(NAME) as HTMLInputElement).value,
    address: (screen.getByPlaceholderText(ADDRESS) as HTMLTextAreaElement).value,
  };
};

describe('«طلب سريع جديد» with a customer typed in', () => {
  it('a press on the dimmed page beside the dialog does not lose what was typed', async () => {
    await typeTheCustomer();
    const backdrop = document.querySelector<HTMLElement>('div.fixed.inset-0[aria-hidden="true"]');
    expect(backdrop).not.toBeNull();
    await act(async () => {
      fireEvent.click(backdrop!);
    });
    expect(await whatIsLeft()).toEqual({ phone: '0790000001', name: 'زبون تجريبي', address: 'عمّان - شارع تجريبي 1' });
  });

  it('Escape does not lose what was typed', async () => {
    await typeTheCustomer();
    await act(async () => {
      fireEvent.keyDown(window, { key: 'Escape' });
    });
    expect(await whatIsLeft()).toEqual({ phone: '0790000001', name: 'زبون تجريبي', address: 'عمّان - شارع تجريبي 1' });
  });
});
```
