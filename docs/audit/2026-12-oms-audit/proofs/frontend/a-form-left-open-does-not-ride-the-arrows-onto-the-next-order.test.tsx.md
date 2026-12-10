# a-form-left-open-does-not-ride-the-arrows-onto-the-next-order.test.tsx

A failing vitest test: it fails on `7af334d` and must pass after the fix. Kept here as text; to run it see [../README.md](../README.md).

Proves:

- **A-002** — «الطلب السابق / التالي» with the lines form open: the draft made on order A is saved onto order B
- **A-011** — after the arrows the edit lock is released for the wrong order: the order she edited stays locked up to 5 minutes, and the first one stays locked while she walks the list

```tsx
// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import React from 'react';

/**
 * AUDIT PROOF (frontend) — THE ARROWS OF THE ORDER WINDOW CARRY AN OPEN FORM ONTO THE NEXT ORDER.
 *
 * The REAL window (`OrderDetailModal`) with the REAL «معلومات العميل» and «بيانات الطلب» cards.
 *
 * «الطلب التالي» calls `navigateToOrder` → `loadOrder(targetId)` → `setOrder(data.order)` (OrderDetailModal.tsx:275-279, 242).
 * The two cards are rendered with no `key` (OrderDetailModal.tsx:686, 700) and hold `open` + their draft in their own state,
 * filled ONCE by `openForm` (CustomerCard.tsx:111-131, OrderLinesCard.tsx:161-225). So a form opened on order A is still open
 * when the window shows order B — holding A's customer / A's lines — and its save goes to
 *
 *     PATCH /api/orders/<B>   { expectedVersion: <B's version>, …A's values… }
 *
 * CORRECT: after the arrow nothing of order A is left in a form under order B's title, and no save can write A's customer
 * or A's lines onto B. Both tests fail today. Fake values only.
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

async function openWindowOnA() {
  render(<OrderDetailModal orderId="o1" isOpen onClose={() => {}} onRefresh={() => {}} />);
  await waitFor(() => expect(screen.queryByText(/ORD-A-0001/)).not.toBeNull());
}
async function pressNextOrder() {
  await act(async () => {
    fireEvent.click(screen.getByText('الطلب التالي').closest('button') as HTMLButtonElement);
  });
  await waitFor(() => expect(screen.queryByText(/ORD-B-0002/)).not.toBeNull());
}

describe('a form left open in the order window, then «الطلب التالي»', () => {
  it('«معلومات العميل»: the first customer is not written onto the second order', async () => {
    await openWindowOnA();
    await act(async () => {
      fireEvent.click(within(cardOf('معلومات العميل')).getByRole('button', { name: /تعديل/ }));
    });
    expect(((await screen.findByLabelText('اسم العميل')) as HTMLInputElement).value).toBe(A.customer.fullName);

    await pressNextOrder();

    // If a form is still open under order B's title, she uses it for what she came to do on B: fix the phone. Then saves.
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

  it('«بيانات الطلب»: the first order\'s lines are not written onto the second order', async () => {
    await openWindowOnA();
    await act(async () => {
      fireEvent.click(within(cardOf('بيانات الطلب')).getByRole('button', { name: /تعديل/ }));
    });
    await screen.findByRole('button', { name: /حفظ بيانات الطلب/ });

    await pressNextOrder();

    // Still open under order B's title? She adds the note she came to add, and saves.
    const note = screen.queryByPlaceholderText(/ما طلبه العميل/) as HTMLTextAreaElement | null;
    if (note) fireEvent.change(note, { target: { value: 'التوصيل بعد الخامسة' } });
    const save = screen.queryByRole('button', { name: /حفظ بيانات الطلب/ });
    if (save) {
      await act(async () => {
        fireEvent.click(save);
      });
    }

    const wrong = patches().filter(
      (p) => p.url === '/api/orders/o2' && Array.isArray(p.body.items) && (p.body.items as { productId: string }[]).some((l) => l.productId === 'pA'),
    );
    expect(wrong, JSON.stringify(wrong)).toEqual([]);
  });
});

describe('the edit lock taken on an order reached by the arrows', () => {
  it('is released on THAT order when the window closes — not on the order the window was first opened on', async () => {
    const view = render(<OrderDetailModal orderId="o1" isOpen onClose={() => {}} onRefresh={() => {}} />);
    await waitFor(() => expect(screen.queryByText(/ORD-A-0001/)).not.toBeNull());
    await pressNextOrder();

    // She edits order B: the lock is asked for on B (handleEnterEditMode → acquireLock(order.id)).
    await act(async () => {
      fireEvent.click(within(cardOf('معلومات العميل')).getByRole('button', { name: /تعديل/ }));
    });
    await screen.findByLabelText('اسم العميل');
    const lockCalls = (method: string) =>
      (apiFetch.mock.calls as [string, RequestInit | undefined][])
        .filter(([url, init]) => url.endsWith('/lock') && (init?.method ?? 'GET') === method)
        .map(([url]) => url);
    expect(lockCalls('POST')).toEqual(['/api/orders/o2/lock']);

    // She closes the window.
    await act(async () => {
      view.rerender(<OrderDetailModal orderId="o1" isOpen={false} onClose={() => {}} onRefresh={() => {}} />);
    });

    // The release must name the order that is locked.
    expect(lockCalls('DELETE'), `released: ${JSON.stringify(lockCalls('DELETE'))}`).toContain('/api/orders/o2/lock');
  });
});
```
