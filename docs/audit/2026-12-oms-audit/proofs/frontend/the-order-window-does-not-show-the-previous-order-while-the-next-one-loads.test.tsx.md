# the-order-window-does-not-show-the-previous-order-while-the-next-one-loads.test.tsx

A failing vitest test: it fails on `7af334d` and must pass after the fix. Kept here as text; to run it see [../README.md](../README.md).

Proves:

- **A-002** — «الطلب السابق / التالي» with the lines form open: the draft made on order A is saved onto order B

```tsx
// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import React from 'react';

/**
 * AUDIT PROOF (frontend) — «الطلبات» OPENS THE NEXT ORDER ON THE PREVIOUS ORDER'S WINDOW UNTIL THE ANSWER ARRIVES.
 *
 * `OrdersScreen` keeps ONE window mounted for the whole visit (`<OrderDetailModal orderId={selectedOrderId}
 * isOpen={!!selectedOrderId} …/>`, OrdersScreen.tsx:1317-1319). The window never forgets the order it showed last: `order` is
 * only replaced when the next answer arrives (OrderDetailModal.tsx:242) and the waiting state is drawn only when there is no
 * order at all (`if (!order && loading)`, :290). So after order A was looked at and closed, pressing order B's row opens the
 * window titled «الطلب A», with A's customer and A's buttons, for as long as `GET /api/orders/B` takes — and everything in it
 * is live. «تعديل» pressed in that moment copies A's customer into the form; the form is then saved onto B.
 *
 * CORRECT: while B is loading nothing of A is on screen, and no save can write A's customer onto B. Both tests fail today.
 * Fake values only.
 */

const { apiFetch, apiJson } = vi.hoisted(() => ({ apiFetch: vi.fn(), apiJson: vi.fn() }));

vi.mock('@/lib/api-client', () => ({
  apiFetch: (...a: unknown[]) => apiFetch(...a),
  apiJson: (...a: unknown[]) => apiJson(...a),
}));
const USER = { id: 'u1', name: 'موظفة تجريبية', role: 'SUPERVISOR', permissions: ['orders.view', 'orders.edit', 'orders.navigate'], status: 'ACTIVE' };
vi.mock('@/context/AppContext', () => ({
  useApp: () => ({ locale: 'ar', isRtl: true, t: {}, currentUser: USER }),
  useAppOptional: () => ({ currentUser: USER }),
}));
vi.mock('@/hooks/useRegions', () => ({
  useRegions: () => ({
    regions: [{ id: 'r1', name: 'عمّان' }, { id: 'r2', name: 'إربد' }],
    countryName: 'الأردن',
    currency: { code: 'JOD', minorUnit: 3 },
    loading: false,
  }),
}));
vi.mock('@/hooks/useIsPhone', () => ({ useIsPhone: () => false }));
vi.mock('@/hooks/useProducts', () => ({ useProducts: () => ({ products: [] }) }));
vi.mock('@/components/ui/Confirm', () => ({ useAsk: () => vi.fn(), useConfirm: () => vi.fn(), useTell: () => vi.fn() }));
// The lines editor's own widget is not the subject; its helpers stay real.
vi.mock('@/components/orders/ProductLinesEditor', async (original) => ({
  ...(await original<typeof import('@/components/orders/ProductLinesEditor')>()),
  ProductLinesEditor: () => null,
}));
// Everybody else's subject — written out one by one, as the neighbouring test of the arrows does.
vi.mock('@/components/orders/OrderResponsibility', () => ({ OrderResponsibility: () => null }));
vi.mock('@/components/orders/ConfirmationActions', () => ({ ConfirmationActions: () => null }));
vi.mock('@/components/orders/ShapeRiskPanel', () => ({ ShapeRiskPanel: () => null }));
vi.mock('@/components/orders/ShippingSection', () => ({ ShippingSection: () => null }));
vi.mock('@/components/orders/OrderStages', () => ({ OrderStages: () => null }));
vi.mock('@/components/orders/OrderNotes', () => ({ OrderNotes: () => null }));
vi.mock('@/components/orders/OrderStateBadge', () => ({ OrderStateBadge: () => null }));
vi.mock('@/components/orders/OrderPieces', () => ({ OrderPieces: () => null }));
vi.mock('@/components/orders/OrderPieceCorrection', () => ({ OrderPieceCorrection: () => null }));
vi.mock('@/components/orders/CustomerHistory', () => ({ CustomerHistoryModal: () => null }));
vi.mock('@/components/orders/ContactButtons', () => ({ ContactButtons: () => null }));
vi.mock('@/components/orders/WholesaleSwitch', () => ({ WholesaleSwitch: () => null }));
vi.mock('@/components/screens/confirmation/ActionDialogs', () => ({ ChangeRequestDialog: () => null }));
vi.mock('@/components/orders/raiseChangeRequest', () => ({ raiseChangeRequest: vi.fn() }));

import { OrderDetailModal } from '@/components/orders/OrderDetailModal';

const order = (o: {
  id: string; version: number; number: string; customerId: string; name: string; phone: string; address: string;
  regionId: string; regionName: string; lineId: string; productId: string; productName: string; quantity: number; total: number;
}) => ({
  id: o.id,
  version: o.version,
  orderNumber: o.number,
  createdAt: '2026-12-01T06:00:00.000Z',
  source: 'Manual',
  status: 'NEW',
  // Not confirmed yet: a save is a direct PATCH /api/orders/:id.
  confirmationStatus: 'IN_PROGRESS',
  customer: { id: o.customerId, fullName: o.name, phone: o.phone, rawPhone: o.phone, altPhone: null, address: o.address, city: o.regionName, totalOrders: 1 },
  regionId: o.regionId,
  region: { id: o.regionId, name: o.regionName },
  deliveryAddress: null,
  items: [{
    id: o.lineId, productId: o.productId, productName: o.productName, quantity: o.quantity, freeQuantity: 0,
    unitPrice: o.total / o.quantity, discountShare: 0, lineTotal: o.total, beforeDiscount: o.total,
  }],
  addOns: [],
  totalAmount: o.total,
  quantity: o.quantity,
  sellingPrice: o.total / o.quantity,
  discountAmount: 0,
  deliveryFee: null,
  priceIncludesDelivery: false,
  internalNotes: null,
  customerNotes: null,
});

const A = order({
  id: 'o1', version: 3, number: 'ORD-A-0001', customerId: 'cA', name: 'زبون تجريبي الأول', phone: '0790000001',
  address: 'عمّان - شارع تجريبي 1', regionId: 'r1', regionName: 'عمّان', lineId: 'lA', productId: 'pA', productName: 'منتج تجريبي أ', quantity: 3, total: 30,
});
const B = order({
  id: 'o2', version: 7, number: 'ORD-B-0002', customerId: 'cB', name: 'زبون تجريبي الثاني', phone: '0790000002',
  address: 'إربد - شارع تجريبي 2', regionId: 'r2', regionName: 'إربد', lineId: 'lB', productId: 'pB', productName: 'منتج تجريبي ب', quantity: 1, total: 15,
});

const answer = (body: unknown, status = 200) => ({
  ok: status < 400,
  status,
  json: async () => body,
  clone: () => ({ json: async () => body }),
});

beforeEach(() => {
  vi.clearAllMocks();
  // The window's own unmount sends one bare `fetch` (the lock release); it is not the subject.
  vi.stubGlobal('fetch', vi.fn(async () => answer({})));
  apiFetch.mockImplementation(async (url: string, init?: RequestInit) => {
    const method = init?.method ?? 'GET';
    if (method === 'GET' && url.startsWith('/api/orders/o1?')) {
      return answer({ order: A, currency: { code: 'JOD', minorUnit: 3 }, cod: null, previousOrderId: null, nextOrderId: 'o2' });
    }
    if (method === 'GET' && url.startsWith('/api/orders/o2?')) {
      return answer({ order: B, currency: { code: 'JOD', minorUnit: 3 }, cod: null, previousOrderId: 'o1', nextOrderId: null });
    }
    if (url.endsWith('/lock')) return answer({ lockExpiresAt: new Date(Date.now() + 5 * 60_000).toISOString() });
    return answer({});
  });
  apiJson.mockResolvedValue({ events: [], channels: [] });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const cardOf = (heading: string) => screen.getByText(heading).closest('.space-y-3') as HTMLElement;
const patches = () =>
  (apiFetch.mock.calls as [string, RequestInit | undefined][])
    .filter(([, init]) => init?.method === 'PATCH')
    .map(([url, init]) => ({ url, body: JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown> }));


/** `GET /api/orders/o2` answers only when the test says so: the slow line of a phone, or a busy server. */
function slowSecondOrder() {
  let release: () => void = () => {};
  const gate = new Promise<void>((resolve) => { release = resolve; });
  apiFetch.mockImplementation(async (url: string, init?: RequestInit) => {
    const method = init?.method ?? 'GET';
    if (method === 'GET' && url.startsWith('/api/orders/o1?')) {
      return answer({ order: A, currency: { code: 'JOD', minorUnit: 3 }, cod: null, previousOrderId: null, nextOrderId: null });
    }
    if (method === 'GET' && url.startsWith('/api/orders/o2?')) {
      await gate;
      return answer({ order: B, currency: { code: 'JOD', minorUnit: 3 }, cod: null, previousOrderId: null, nextOrderId: null });
    }
    if (url.endsWith('/lock')) return answer({ lockExpiresAt: new Date(Date.now() + 5 * 60_000).toISOString() });
    return answer({});
  });
  return () => release();
}

/** The one window of «الطلبات», as that screen mounts it. */
function Screen({ selected }: { selected: string | null }) {
  return <OrderDetailModal orderId={selected} isOpen={!!selected} onClose={() => {}} onRefresh={() => {}} />;
}

describe('«الطلبات»: order A was opened and closed, then order B is opened on a slow line', () => {
  it('does not draw order A under the press on order B while B is loading', async () => {
    const arrive = slowSecondOrder();
    const view = render(<Screen selected="o1" />);
    await waitFor(() => expect(screen.queryByText(/ORD-A-0001/)).not.toBeNull());
    view.rerender(<Screen selected={null} />);
    expect(screen.queryByText(/ORD-A-0001/)).toBeNull();

    // She presses order B's row. Its answer has not arrived yet.
    await act(async () => {
      view.rerender(<Screen selected="o2" />);
    });

    const shown = { title: screen.queryByText(/ORD-A-0001/) !== null, customer: screen.queryByText(A.customer.fullName) !== null };
    arrive();
    expect(shown, 'the window opened on B shows A').toEqual({ title: false, customer: false });
  });

  it('and «تعديل» pressed in that moment does not end as order A\'s customer saved onto order B', async () => {
    const arrive = slowSecondOrder();
    const view = render(<Screen selected="o1" />);
    await waitFor(() => expect(screen.queryByText(/ORD-A-0001/)).not.toBeNull());
    view.rerender(<Screen selected={null} />);
    await act(async () => {
      view.rerender(<Screen selected="o2" />);
    });

    // Whatever «معلومات العميل» is on screen now, she presses its «تعديل» (she opened B to fix its phone).
    const heading = screen.queryByText('معلومات العميل');
    if (heading) {
      await act(async () => {
        fireEvent.click(within(heading.closest('.space-y-3') as HTMLElement).getByRole('button', { name: /تعديل/ }));
      });
    }
    // B arrives.
    await act(async () => {
      arrive();
    });
    await waitFor(() => expect(screen.queryByText(/ORD-B-0002/)).not.toBeNull());

    const phone = screen.queryByLabelText('رقم الهاتف') as HTMLInputElement | null;
    if (phone) fireEvent.change(phone, { target: { value: '0790000009' } });
    const save = screen.queryByRole('button', { name: /حفظ بيانات العميل/ });
    if (save) {
      await act(async () => {
        fireEvent.click(save);
      });
    }

    const wrong = patches().filter((p) => p.url === '/api/orders/o2' && p.body.customerName === A.customer.fullName);
    expect(wrong, JSON.stringify(wrong)).toEqual([]);
  });
});
```
