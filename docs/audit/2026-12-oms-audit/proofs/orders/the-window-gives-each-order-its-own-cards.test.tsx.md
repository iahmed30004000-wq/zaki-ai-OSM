# the-window-gives-each-order-its-own-cards.test.tsx

A failing vitest test: it fails on `7af334d` and must pass after the fix. Kept here as text; to run it see [../README.md](../README.md).

Proves:

- **A-002** — «الطلب السابق / التالي» with the lines form open: the draft made on order A is saved onto order B

```tsx
// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import React, { useState } from 'react';

/**
 * orders-01 (the window's half) — AFTER «الطلب التالي» THE FORM CARDS MUST BE NEW CARDS, BORN FOR THE NEW ORDER.
 *
 * `OrderDetailModal.tsx:255-258` says «The cards that actually hold forms — CustomerCard, OrderLinesCard, ShippingSection —
 * are keyed off the order they are handed and reset themselves». They are not: only `OrderPieces` and `OrderPieceCorrection`
 * carry a `key` (lines 713, 724). The two probes below stand where `CustomerCard` and `OrderLinesCard` stand and remember,
 * in `useState` (exactly where the real cards keep `open`, `form` and `draft`), which order they were first mounted for.
 *
 * Correct behaviour (asserted): once order o2 is on screen, the state held by both cards was born for o2.
 * The harness is the repository's own (`the-arrows-are-not-drawn-greyed.test.tsx`).
 */

const { apiFetch, apiJson } = vi.hoisted(() => ({ apiFetch: vi.fn(), apiJson: vi.fn() }));

vi.mock('@/lib/api-client', () => ({
  apiFetch: (...a: unknown[]) => apiFetch(...a),
  apiJson: (...a: unknown[]) => apiJson(...a),
}));
vi.mock('@/context/AppContext', () => ({
  useApp: () => ({
    locale: 'ar',
    t: {},
    currentUser: { id: 'u1', role: 'CONFIRMATION_AGENT', permissions: ['orders.view'], status: 'ACTIVE' },
  }),
}));
vi.mock('@/hooks/useOrderOwnership', () => ({
  useOrderOwnership: () => ({ claim: vi.fn(), release: vi.fn(), busy: false, error: null }),
}));
vi.mock('@/components/orders/useOrderPatch', () => ({ useOrderPatch: () => ({ patch: vi.fn(), saving: false }) }));
vi.mock('@/components/orders/OrderResponsibility', () => ({ OrderResponsibility: () => null }));

/** A card that keeps local state the way the real ones do — and says which order that state was made for. */
function probe(name: string) {
  return function Probe({ order }: { order: { id: string } }) {
    const [bornFor] = useState(order.id);
    return <div data-testid={name} data-order={order.id} data-state-born-for={bornFor} />;
  };
}
vi.mock('@/components/orders/CustomerCard', () => ({ CustomerCard: probe('customer-card') }));
vi.mock('@/components/orders/OrderLinesCard', () => ({ OrderLinesCard: probe('lines-card') }));

vi.mock('@/components/orders/ConfirmationActions', () => ({ ConfirmationActions: () => null }));
vi.mock('@/components/orders/ShapeRiskPanel', () => ({ ShapeRiskPanel: () => null }));
vi.mock('@/components/orders/ShippingSection', () => ({ ShippingSection: () => null }));
vi.mock('@/components/orders/OrderStages', () => ({ OrderStages: () => null }));
vi.mock('@/components/orders/OrderNotes', () => ({ OrderNotes: () => null }));
vi.mock('@/components/orders/OrderStateBadge', () => ({ OrderStateBadge: () => null }));
vi.mock('@/components/orders/CustomerHistory', () => ({ CustomerHistoryModal: () => null }));
vi.mock('@/components/screens/confirmation/ActionDialogs', () => ({ ChangeRequestDialog: () => null }));
vi.mock('@/components/orders/raiseChangeRequest', () => ({ raiseChangeRequest: vi.fn() }));

import { OrderDetailModal } from '@/components/orders/OrderDetailModal';

const order = (id: string, orderNumber: string) => ({
  id,
  orderNumber,
  version: 1,
  createdAt: '2026-10-15T06:00:00.000Z',
  source: 'Manual',
  status: 'NEW',
  confirmationStatus: 'NEW',
  customer: { id: `cu-${id}`, fullName: 'زبون تجريبي', phone: '0790000001', city: 'عمّان' },
  items: [],
  addOns: [],
  totalAmount: 20,
});

beforeEach(() => {
  vi.clearAllMocks();
  apiFetch.mockImplementation(async (url: string) => {
    const second = String(url).includes('/api/orders/o2');
    return {
      ok: true,
      json: async () => ({
        order: second ? order('o2', 'ORD-6') : order('o1', 'ORD-5'),
        currency: 'JOD',
        cod: null,
        previousOrderId: second ? 'o1' : null,
        nextOrderId: second ? null : 'o2',
      }),
    };
  });
  apiJson.mockResolvedValue({ events: [], channels: [] });
});
afterEach(cleanup);

describe('«الطلب التالي» with the order window open', () => {
  it('hands order o2 to cards whose local state was made for o2 — not to the cards (and drafts) of o1', async () => {
    render(<OrderDetailModal orderId="o1" isOpen onClose={() => {}} onRefresh={() => {}} />);
    await waitFor(() => expect(screen.getByTestId('lines-card').getAttribute('data-order')).toBe('o1'));

    fireEvent.click(screen.getByText('الطلب التالي'));
    await waitFor(() => expect(screen.getByTestId('lines-card').getAttribute('data-order')).toBe('o2'));

    // The order on screen is o2. Whatever the cards remember must be o2's.
    expect(
      {
        lines: screen.getByTestId('lines-card').getAttribute('data-state-born-for'),
        customer: screen.getByTestId('customer-card').getAttribute('data-state-born-for'),
      },
      'the cards showing order o2 still hold the local state (open form, draft) they made for order o1'
    ).toEqual({ lines: 'o2', customer: 'o2' });
  });
});
```
