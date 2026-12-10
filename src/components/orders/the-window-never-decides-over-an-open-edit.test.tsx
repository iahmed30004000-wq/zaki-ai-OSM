// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import React from 'react';

/**
 * F-01 — the window never decides over an open edit. (copy of the audit's mocks; the customer, pieces and notes cards are REAL here.)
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
vi.mock('@/components/orders/ShapeRiskPanel', () => ({ ShapeRiskPanel: () => null }));
vi.mock('@/components/orders/DuplicateSuspectNotice', () => ({ DuplicateSuspectNotice: () => null }));
vi.mock('@/components/orders/IntakeNotice', () => ({ IntakeNotice: () => null }));
vi.mock('@/components/orders/ShippingSection', () => ({ ShippingSection: () => null }));
vi.mock('@/components/orders/OrderPieceCorrection', () => ({ OrderPieceCorrection: () => null }));
vi.mock('@/components/orders/DeliveryIncludedBox', () => ({ DeliveryIncludedBox: () => null, mayTellDelivery: () => false }));
vi.mock('@/components/orders/OrderStages', () => ({ OrderStages: () => null }));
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
  region: { id: 'r1', name: 'دمشق' },
  claimedById: 'u1',
  customer: { id: 'cu1', fullName: 'زبون تجريبي', phone: '0790000001', city: 'عمّان', address: 'شارع قديم ١' },
  totalAmount: 40,
  quantity: 2,
  sellingPrice: 40,
  discountAmount: 0,
  deliveryFee: null,
  priceIncludesDelivery: false,
  internalNotes: null,
  customerNotes: null,
  items: [
    { id: 'i1', productId: 'p1', productName: 'مقشر', quantity: 2, freeQuantity: 0, unitPrice: '20', discountShare: '0', lineTotal: '40', beforeDiscount: 40, variantSummary: 'أحمر، أحمر' },
  ],
  addOns: [],
  product: { name: 'مقشر', image: null },
  productNameSnapshot: 'مقشر',
  productImageSnapshot: null,
  offer: { id: 'of1', name: 'عرض ٢ بـ٤٠', quantity: 2, sellingPrice: 40 },
  deliveryProvider: null,
};

const PIECES = {
  lines: [
    {
      id: 'i1', productName: 'مقشر', quantity: 2, freeQuantity: 0, variantSummary: 'أحمر، أحمر',
      units: [{ variantId: 'v1', label: 'أحمر', free: false }, { variantId: 'v1', label: 'أحمر', free: false }],
      variants: { combinations: [
        { id: 'v1', label: 'أحمر', priceDelta: 0, available: true },
        { id: 'v2', label: 'أزرق', priceDelta: 0, available: true },
      ] },
    },
  ],
};

const reply = (body: unknown, ok = true) => ({ ok, status: ok ? 200 : 409, json: async () => body });

beforeEach(() => {
  vi.clearAllMocks();
  // jsdom has no scrollTo; the window scrolls its body to the top after an arrow.
  Element.prototype.scrollTo = () => {};
  apiFetch.mockImplementation(async (url: string, init?: { method?: string }) => {
    const u = String(url);
    const method = init?.method ?? 'GET';
    if (method === 'GET' && /\/api\/orders\/o1(\?|$)/.test(u)) {
      return reply({ order: ORDER, currency: { code: 'JOD', minorUnit: 2 }, cod: null, previousOrderId: null, nextOrderId: 'o2' });
    }
    if (method === 'GET' && /\/api\/orders\/o2(\?|$)/.test(u)) {
      return reply({ order: { ...ORDER, id: 'o2', orderNumber: 'ORD-6', channelId: 'ch2' }, currency: { code: 'JOD', minorUnit: 2 }, cod: null, previousOrderId: 'o1', nextOrderId: null });
    }
    if (method === 'GET') return reply({ attempts: [], summary: null });
    return reply({ success: true, ok: true });
  });
  apiJson.mockImplementation(async (url: string) => {
    if (String(url).includes('/api/products')) return { products: [{ id: 'p1', name: 'مقشر', basePrice: 20, offers: [] }] };
    if (String(url).endsWith('/pieces')) return PIECES;
    return { events: [], channels: [], notes: [] };
  });
});
afterEach(cleanup);

const DECISIONS = ['تأكيد الطلب', 'العميل رفض', 'تأجيل', 'متابعة', 'لا يرد', 'رقم خاطئ', 'العميل أجاب'];
const decisionButtons = () => DECISIONS.map((n) => screen.getByRole('button', { name: n }) as HTMLButtonElement);
const card = (title: string) => {
  const h = screen.getByRole('heading', { name: new RegExp(title) });
  return within(h.parentElement!.parentElement as HTMLElement);
};
const writes = () =>
  apiFetch.mock.calls
    .filter((c) => ['POST', 'PATCH', 'PUT'].includes((c[1] as { method?: string } | undefined)?.method ?? ''))
    .map((c) => `${(c[1] as { method: string }).method} ${String(c[0])}`);

async function openWindow() {
  const user = userEvent.setup();
  render(<OrderDetailModal orderId="o1" isOpen onClose={onClose} onRefresh={() => {}} />);
  await screen.findByRole('button', { name: 'تأكيد الطلب' });
  return user;
}
const onClose = vi.fn();

describe('F-01 · the window never decides over an open edit', () => {
  it('a clean window: every decision button is open and no sentence is drawn', async () => {
    await openWindow();
    expect(decisionButtons().every((b) => !b.disabled)).toBe(true);
    expect(screen.queryByTestId('open-draft-reason')).toBeNull();
  });

  it('A-001: an open but UNTOUCHED lines form shuts nothing', async () => {
    const user = await openWindow();
    await user.click(card('بيانات الطلب').getByRole('button', { name: /^تعديل/ }));
    await screen.findByRole('button', { name: /حفظ بيانات الطلب/ });
    expect(decisionButtons().every((b) => !b.disabled)).toBe(true);
  });

  it('A-001: a changed count shuts all seven decisions, names «بيانات الطلب», shuts the pieces card; «إلغاء» opens them again', async () => {
    const user = await openWindow();
    await user.click(card('بيانات الطلب').getByRole('button', { name: /^تعديل/ }));
    await user.click(await screen.findByRole('button', { name: 'زد الكمية' }));
    expect(decisionButtons().every((b) => b.disabled)).toBe(true);
    expect(screen.getByTestId('open-draft-reason').textContent).toContain('بيانات الطلب');
    expect(screen.getByText('احفظ بيانات الطلب أولاً — عدد القطع تغيّر')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'حفظ القطع' })).toBeNull();
    await user.click(card('بيانات الطلب').getByRole('button', { name: 'إلغاء' }));
    expect(decisionButtons().every((b) => !b.disabled)).toBe(true);
    expect(screen.queryByTestId('open-draft-reason')).toBeNull();
    expect(screen.getByRole('button', { name: 'حفظ القطع' })).toBeTruthy();
    expect(writes()).toEqual([]);
  });

  it('A-003: an unsaved address shuts the decisions and names «معلومات العميل»', async () => {
    const user = await openWindow();
    await user.click(card('معلومات العميل').getByRole('button', { name: /^تعديل/ }));
    const address = (await screen.findByDisplayValue('شارع قديم ١')) as HTMLInputElement;
    expect(decisionButtons().every((b) => !b.disabled)).toBe(true); // opened, not changed
    await user.clear(address);
    await user.type(address, 'شارع جديد ٢٠');
    expect(decisionButtons().every((b) => b.disabled)).toBe(true);
    expect(screen.getByTestId('open-draft-reason').textContent).toContain('معلومات العميل');
    await user.click(screen.getByRole('button', { name: 'تأكيد الطلب' }));
    expect(writes()).toEqual([]);
  });

  it('A-004: a colour changed in «المقاس واللون لكل قطعة» and not saved shuts the decisions', async () => {
    const user = await openWindow();
    const selects = await screen.findAllByRole('combobox', { name: /القطعة 1/ });
    await user.selectOptions(selects[0], 'v2');
    expect(decisionButtons().every((b) => b.disabled)).toBe(true);
    expect(screen.getByTestId('open-draft-reason').textContent).toContain('المقاس واللون لكل قطعة');
    await user.selectOptions(selects[0], 'v1'); // back to the saved piece: not a draft any more
    expect(decisionButtons().every((b) => !b.disabled)).toBe(true);
  });

  it('two drafts: cancelling one leaves the other registered and the buttons shut', async () => {
    const user = await openWindow();
    await user.click(card('بيانات الطلب').getByRole('button', { name: /^تعديل/ }));
    await user.click(await screen.findByRole('button', { name: 'زد الكمية' }));
    await user.click(card('معلومات العميل').getByRole('button', { name: /^تعديل/ }));
    const address = (await screen.findByDisplayValue('شارع قديم ١')) as HTMLInputElement;
    await user.type(address, '٢');
    const sentence = screen.getByTestId('open-draft-reason').textContent ?? '';
    expect(sentence).toContain('بيانات الطلب');
    expect(sentence).toContain('معلومات العميل');
    await user.click(card('بيانات الطلب').getByRole('button', { name: 'إلغاء' }));
    expect(decisionButtons().every((b) => b.disabled)).toBe(true);
    const left = screen.getByTestId('open-draft-reason').textContent ?? '';
    expect(left).toContain('معلومات العميل');
    expect(left).not.toContain('بيانات الطلب');
  });

  it('closing over a draft asks first; «رجوع» keeps the window, «تجاهل» closes it', async () => {
    const user = await openWindow();
    await user.click(card('بيانات الطلب').getByRole('button', { name: /^تعديل/ }));
    await user.click(await screen.findByRole('button', { name: 'زد الكمية' }));
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(await screen.findByText('عندك تعديل غير محفوظ — تجاهله؟')).toBeTruthy();
    expect(onClose).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'رجوع' }));
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.keyDown(document, { key: 'Escape' });
    await user.click(await screen.findByRole('button', { name: 'تجاهل' }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('closing a window with no draft does not ask', async () => {
    await openWindow();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(screen.queryByText('عندك تعديل غير محفوظ — تجاهله؟')).toBeNull();
  });
});

describe('F-01 · an arrow carries no draft, true or false, to the next order', () => {
  it('an untouched lines form left open does not shut the next order', async () => {
    const user = await openWindow();
    await user.click(card('بيانات الطلب').getByRole('button', { name: /^تعديل/ }));
    await screen.findByRole('button', { name: /حفظ بيانات الطلب/ });
    await user.click(screen.getByRole('button', { name: /الطلب التالي/ }));
    await screen.findByText(/ORD-6/);
    expect(screen.queryByRole('button', { name: /حفظ بيانات الطلب/ })).toBeNull();
    expect(decisionButtons().every((b) => !b.disabled)).toBe(true);
  });

  it('a changed lines form asks before the arrow; «تجاهل» goes on, and the next order is clean', async () => {
    const user = await openWindow();
    await user.click(card('بيانات الطلب').getByRole('button', { name: /^تعديل/ }));
    await user.click(await screen.findByRole('button', { name: 'زد الكمية' }));
    await user.click(screen.getByRole('button', { name: /الطلب التالي/ }));
    expect(await screen.findByText('عندك تعديل غير محفوظ — تجاهله؟')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'تجاهل' }));
    await screen.findByText(/ORD-6/);
    expect(decisionButtons().every((b) => !b.disabled)).toBe(true);
    expect(screen.queryByTestId('open-draft-reason')).toBeNull();
  });

  it('a note typed and not sent is a draft; it does not ride to the next order', async () => {
    const user = await openWindow();
    const box = await screen.findByPlaceholderText(/ملاحظة|اكتب/);
    await user.type(box, 'ملاحظة لم تُرسل');
    expect(decisionButtons().every((b) => b.disabled)).toBe(true);
    await user.click(screen.getByRole('button', { name: /الطلب التالي/ }));
    await user.click(await screen.findByRole('button', { name: 'تجاهل' }));
    await screen.findByText(/ORD-6/);
    expect(decisionButtons().every((b) => !b.disabled)).toBe(true);
  });
});

describe('F-01 · the confirm dialog says what it confirms', () => {
  it('prints the SAVED lines, offer, goods total, governorate and pieces — and a clean confirm still goes out', async () => {
    const user = await openWindow();
    await user.click(screen.getByRole('button', { name: 'تأكيد الطلب' }));
    const restated = await screen.findByTestId('confirm-restates');
    const text = restated.textContent ?? '';
    expect(text).toContain('مقشر × 2');
    expect(text).toContain('القطع: أحمر، أحمر');
    expect(text).toContain('عرض ٢ بـ٤٠');
    expect(text).toContain('40.00 JOD');
    expect(text).toContain('دمشق');
    await user.click(screen.getByRole('button', { name: 'تأكيد' }));
    await waitFor(() => expect(writes()).toContain('POST /api/orders/o1/confirmation'));
  });
});
