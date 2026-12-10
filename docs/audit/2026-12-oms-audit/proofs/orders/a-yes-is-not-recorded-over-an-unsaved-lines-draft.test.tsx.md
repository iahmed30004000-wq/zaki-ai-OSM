# a-yes-is-not-recorded-over-an-unsaved-lines-draft.test.tsx

A failing vitest test: it fails on `7af334d` and must pass after the fix. Kept here as text; to run it see [../README.md](../README.md).

Proves:

- **A-001** — The order window decides on the SAVED order while an unsaved edit of «بيانات الطلب» is open: the 3-piece / 50 draft is dropped and the order is confirmed at 1 piece / 25 (order SY1-2026-2283)

```tsx
// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import React from 'react';

/**
 * orders-02 — «تأكيد الطلب» WHILE «بيانات الطلب» HOLDS AN UNSAVED DRAFT.
 *
 * The REAL order window, the REAL lines card and the REAL confirmation card. She opens «تعديل», raises the count from
 * 2 to 3, types the new price 60 and presses «تأكدت من السعر» — the screen now reads «3 بـ60» — and, without pressing
 * «حفظ بيانات الطلب», presses «تأكيد الطلب» → «تأكيد».
 *
 * Correct behaviour (asserted): the yes is never recorded on the order while the lines she is looking at are not the
 * lines the server holds — the window saves them first, or refuses/asks. Either way no `/confirmation` goes out before a
 * save of the lines.
 */

const { apiFetch, apiJson } = vi.hoisted(() => ({ apiFetch: vi.fn(), apiJson: vi.fn() }));

vi.mock('@/lib/api-client', () => ({
  apiFetch: (...a: unknown[]) => apiFetch(...a),
  apiJson: (...a: unknown[]) => apiJson(...a),
}));
vi.mock('@/context/AppContext', () => {
  // The owner's own account: every key, so no card is hidden by a permission.
  const app = {
    locale: 'ar',
    t: {},
    currentUser: { id: 'u1', name: 'مالك تجريبي', role: 'SUPER_ADMIN', permissions: [], status: 'ACTIVE' },
  };
  return { useApp: () => app, useAppOptional: () => app };
});
vi.mock('@/hooks/useOrderOwnership', () => ({
  useOrderOwnership: () => ({
    inEditMode: false,
    acquireLock: async () => ({ ok: true, lockExpiresAt: new Date(Date.now() + 5 * 60_000).toISOString() }),
    releaseLock: async () => {},
    claim: vi.fn(),
    release: vi.fn(),
    busy: false,
    error: null,
  }),
}));
vi.mock('@/hooks/useRegions', () => ({ useRegions: () => ({ regions: [], loading: false }) }));
vi.mock('@/components/ui/Confirm', () => ({ useAsk: () => async () => null, useConfirm: () => async () => true }));
vi.mock('@/components/ui/ProductThumb', () => ({ ProductThumb: () => <span /> }));
vi.mock('@/components/ui/ProductPicker', () => ({
  ProductPicker: ({ value, onChange, products }: { value: string; onChange: (id: string) => void; products: { id: string; name: string }[] }) => (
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
// Everything that is not one of the two cards under test.
vi.mock('@/components/orders/OrderResponsibility', () => ({ OrderResponsibility: () => null }));
vi.mock('@/components/orders/CustomerCard', () => ({ CustomerCard: () => null }));
vi.mock('@/components/orders/ShapeRiskPanel', () => ({ ShapeRiskPanel: () => null }));
vi.mock('@/components/orders/DuplicateSuspectNotice', () => ({ DuplicateSuspectNotice: () => null }));
vi.mock('@/components/orders/IntakeNotice', () => ({ IntakeNotice: () => null }));
vi.mock('@/components/orders/ShippingSection', () => ({ ShippingSection: () => null }));
vi.mock('@/components/orders/OrderPieces', () => ({ OrderPieces: () => null }));
vi.mock('@/components/orders/OrderPieceCorrection', () => ({ OrderPieceCorrection: () => null }));
vi.mock('@/components/orders/DeliveryIncludedBox', () => ({ DeliveryIncludedBox: () => null, mayTellDelivery: () => false }));
vi.mock('@/components/orders/OrderStages', () => ({ OrderStages: () => null }));
vi.mock('@/components/orders/OrderNotes', () => ({ OrderNotes: () => null }));
vi.mock('@/components/orders/OrderStateBadge', () => ({ OrderStateBadge: () => null }));
vi.mock('@/components/orders/CustomerHistory', () => ({ CustomerHistoryModal: () => null }));
vi.mock('@/components/screens/confirmation/ActionDialogs', () => ({ ChangeRequestDialog: () => null }));
vi.mock('@/components/orders/raiseChangeRequest', () => ({ raiseChangeRequest: vi.fn() }));

import { OrderDetailModal } from '@/components/orders/OrderDetailModal';

const ORDER = {
  id: 'o1',
  orderNumber: 'ORD-5',
  version: 7,
  createdAt: '2026-10-15T06:00:00.000Z',
  source: 'Manual',
  status: 'NEW',
  confirmationStatus: 'IN_PROGRESS',
  shippingStatus: 'NOT_READY',
  regionId: 'r1',
  claimedById: 'u1',
  customer: { id: 'cu1', fullName: 'زبون تجريبي', phone: '0790000001', city: 'عمّان' },
  totalAmount: 40,
  quantity: 2,
  sellingPrice: 40,
  discountAmount: 0,
  deliveryFee: null,
  priceIncludesDelivery: false,
  internalNotes: null,
  customerNotes: null,
  items: [
    {
      id: 'i1', productId: 'p1', productName: 'مقشر', quantity: 2, freeQuantity: 0,
      unitPrice: '20', discountShare: '0', lineTotal: '40', beforeDiscount: 40,
    },
  ],
  addOns: [],
  product: { name: 'مقشر', image: null },
  productNameSnapshot: 'مقشر',
  productImageSnapshot: null,
  offer: null,
  deliveryProvider: null,
};

const reply = (body: unknown, ok = true) => ({ ok, status: ok ? 200 : 409, json: async () => body });

beforeEach(() => {
  vi.clearAllMocks();
  apiFetch.mockImplementation(async (url: string, init?: { method?: string }) => {
    const u = String(url);
    const method = init?.method ?? 'GET';
    if (method === 'GET' && /\/api\/orders\/o1(\?|$)/.test(u)) {
      return reply({ order: ORDER, currency: { code: 'JOD', minorUnit: 2 }, cod: null, previousOrderId: null, nextOrderId: null });
    }
    if (method === 'GET') return reply({ attempts: [], summary: null });
    return reply({ success: true, ok: true });
  });
  apiJson.mockImplementation(async (url: string) => {
    if (String(url).includes('/api/products')) return { products: [{ id: 'p1', name: 'مقشر', basePrice: 20, offers: [] }] };
    return { events: [], channels: [], notes: [] };
  });
});
afterEach(cleanup);

const writes = () =>
  apiFetch.mock.calls
    .filter((c) => ['POST', 'PATCH', 'PUT'].includes((c[1] as { method?: string } | undefined)?.method ?? ''))
    .map((c) => ({
      method: (c[1] as { method: string }).method,
      url: String(c[0]),
      body: JSON.parse(String((c[1] as { body?: string }).body ?? '{}')) as Record<string, unknown>,
    }));

describe('the order window: a yes pressed while the lines card is still being edited', () => {
  it('never reaches the confirmation door before the lines she sees are saved', async () => {
    const user = userEvent.setup();
    render(<OrderDetailModal orderId="o1" isOpen onClose={() => {}} onRefresh={() => {}} />);

    // 1 · open «بيانات الطلب» → «تعديل», raise 2 → 3, type the new price, press «تأكدت من السعر».
    const quick = await screen.findByRole('button', { name: 'تأكيد الطلب' });
    await user.click(screen.getAllByRole('button', { name: /^تعديل/ })[0]);
    await waitFor(() => expect(screen.getByRole('option', { name: 'مقشر' })).toBeTruthy());
    await user.click(screen.getByRole('button', { name: 'زد الكمية' }));
    const price = screen.getByPlaceholderText('سعر السطر') as HTMLInputElement;
    await user.type(price, '60');
    await user.click(screen.getByRole('button', { name: 'تأكدت من السعر' }));
    // The screen now says 3 pieces for 60 — and «حفظ بيانات الطلب» has NOT been pressed.
    expect(price.value).toBe('60');
    expect((screen.getByRole('button', { name: /حفظ بيانات الطلب/ }) as HTMLButtonElement).disabled).toBe(false);

    // 2 · «تأكيد الطلب» → «تأكيد», if the window still offers them.
    if (!(quick as HTMLButtonElement).disabled) {
      fireEvent.click(quick);
      const yes = await screen.findByRole('button', { name: 'تأكيد' }).catch(() => null);
      if (yes && !(yes as HTMLButtonElement).disabled) fireEvent.click(yes);
    }
    await new Promise((r) => setTimeout(r, 50));

    // 3 · what went to the server, in order.
    const sent = writes();
    const yesAt = sent.findIndex((w) => w.url === '/api/orders/o1/confirmation' && w.body.action === 'confirm');
    const savedAt = sent.findIndex((w) => w.method === 'PATCH' && w.url === '/api/orders/o1' && Array.isArray(w.body.items));
    expect(
      { confirmedWithoutSavingTheDraft: yesAt >= 0 && (savedAt < 0 || savedAt > yesAt), sent: sent.map((w) => `${w.method} ${w.url}`) },
      'the order was confirmed at the stored «2 بـ40» while the open card showed «3 بـ60»'
    ).toMatchObject({ confirmedWithoutSavingTheDraft: false });
  });
});
```
