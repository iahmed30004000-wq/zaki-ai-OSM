// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import React from 'react';

/**
 * F-02 — A FORM BELONGS TO ONE ORDER (the audit's mocks, the real window and cards).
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


const lockCalls = (method: string) =>
  (apiFetch.mock.calls as [string, RequestInit | undefined][])
    .filter(([url, init]) => url.endsWith('/lock') && (init?.method ?? 'GET') === method)
    .map(([url]) => url);

describe('F-02 · the lock follows the order being edited', () => {
  it('the arrow gives back the lock of the order she leaves, before the next order is read', async () => {
    await openWindowOnA();
    await act(async () => {
      fireEvent.click(within(cardOf('معلومات العميل')).getByRole('button', { name: /تعديل/ }));
    });
    await screen.findByLabelText('اسم العميل');
    expect(lockCalls('POST')).toEqual(['/api/orders/o1/lock']);
    await pressNextOrder();
    expect(lockCalls('DELETE')).toContain('/api/orders/o1/lock');
    const calls = (apiFetch.mock.calls as [string, RequestInit | undefined][]).map(([u, i]) => `${i?.method ?? 'GET'} ${u.split('?')[0]}`);
    expect(calls.indexOf('DELETE /api/orders/o1/lock')).toBeLessThan(calls.indexOf('GET /api/orders/o2'));
  });

  it('cancelling a form gives the lock back at once', async () => {
    await openWindowOnA();
    await act(async () => {
      fireEvent.click(within(cardOf('معلومات العميل')).getByRole('button', { name: /تعديل/ }));
    });
    await screen.findByLabelText('اسم العميل');
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'إلغاء' }));
    });
    expect(lockCalls('DELETE')).toContain('/api/orders/o1/lock');
  });
});

describe('F-02 · the two forms share one lock', () => {
  it('closing one form while the other is open keeps the lock; closing the last one gives it back', async () => {
    await openWindowOnA();
    await act(async () => {
      fireEvent.click(within(cardOf('معلومات العميل')).getByRole('button', { name: /تعديل/ }));
    });
    await screen.findByLabelText('اسم العميل');
    await act(async () => {
      fireEvent.click(within(cardOf('بيانات الطلب')).getByRole('button', { name: /تعديل/ }));
    });
    await waitFor(() => expect(within(cardOf('بيانات الطلب')).getByRole('button', { name: 'إلغاء' })).toBeTruthy());
    await act(async () => {
      fireEvent.click(within(cardOf('معلومات العميل')).getByRole('button', { name: 'إلغاء' }));
    });
    expect(lockCalls('DELETE')).toEqual([]);
    await act(async () => {
      fireEvent.click(within(cardOf('بيانات الطلب')).getByRole('button', { name: 'إلغاء' }));
    });
    expect(lockCalls('DELETE')).toEqual(['/api/orders/o1/lock']);
  });

  it('a lock that arrives after an arrow was pressed is given back, not claimed on the next order', async () => {
    await openWindowOnA();
    let grant: (v: unknown) => void = () => {};
    const slow = new Promise((r) => { grant = r; });
    const before = apiFetch.getMockImplementation()!;
    apiFetch.mockImplementation(async (url: string, init?: RequestInit) => {
      if (url.endsWith('/lock') && init?.method === 'POST') return slow;
      return before(url, init);
    });
    await act(async () => {
      fireEvent.click(within(cardOf('معلومات العميل')).getByRole('button', { name: /تعديل/ }));
    });
    await pressNextOrder();
    await act(async () => {
      grant(answer({ lockExpiresAt: new Date(Date.now() + 5 * 60_000).toISOString() }));
    });
    await waitFor(() => expect(lockCalls('DELETE')).toContain('/api/orders/o1/lock'));
    expect(screen.queryByLabelText('اسم العميل')).toBeNull();
  });
});

describe('F-02 · a form saves under the version it was opened on', () => {
  it('a save sends the version of the order as it was when «تعديل» was pressed, and a refused one keeps what she typed and says why', async () => {
    await openWindowOnA();
    await act(async () => {
      fireEvent.click(within(cardOf('معلومات العميل')).getByRole('button', { name: /تعديل/ }));
    });
    const phone = (await screen.findByLabelText('رقم الهاتف')) as HTMLInputElement;
    fireEvent.change(phone, { target: { value: '0790000077' } });
    // The door says the order moved on.
    apiFetch.mockImplementation(async (url: string, init?: RequestInit) => {
      if (init?.method === 'PATCH') return answer({ code: 'VERSION_CONFLICT', errorAr: 'x', currentVersion: 9 }, 409);
      if (url.endsWith('/lock')) return answer({ lockExpiresAt: new Date(Date.now() + 5 * 60_000).toISOString() });
      return answer({});
    });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /حفظ بيانات العميل/ }));
    });
    expect(patches()[0].body.expectedVersion).toBe(A.version);
    expect(await screen.findByText(/الطلب اتغيّر بعد ما فتحت التعديل/)).toBeTruthy();
    expect((screen.getByLabelText('رقم الهاتف') as HTMLInputElement).value).toBe('0790000077');
  });
});

describe('F-02 · the window draws the order it was asked for', () => {
  it('after the arrows the cards hold nothing of the order she left (a draft does not outlive its order)', async () => {
    await openWindowOnA();
    await act(async () => {
      fireEvent.click(within(cardOf('معلومات العميل')).getByRole('button', { name: /تعديل/ }));
    });
    await screen.findByLabelText('اسم العميل');
    await pressNextOrder();
    expect(screen.queryByLabelText('اسم العميل')).toBeNull();
    expect(patches()).toEqual([]);
  });
});
