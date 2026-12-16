// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import React from 'react';

/**
 * «استلام مرتجع» (the owner, 16/12) — WHAT THE DIALOG SHOWS AND ASKS.
 *
 *   · for each product coming back: «الكل · محجوز · متاح هلق · بعد الاستلام» of the RECEIVING place only — the warehouse chosen in
 *     «استلمته بمخزن», or a store's one shelf — and «بعد الاستلام» = متاح هلق + the pieces marked «سليم» («تالف» never adds);
 *     the figures follow the warehouse, the «سليم» count and a piece's colour;
 *   · a product with colours, the switch OFF: the per-piece colour picker, the recorded colour already chosen; a piece the order
 *     never named has no colour until the clerk picks one, and its figures wait for it; the receipt carries the picked colours;
 *   · the switch ON: as before (an unnamed piece starts on the first colour); one colour or none: the two boxes, as before.
 */

const { api, toast } = vi.hoisted(() => ({ api: vi.fn(), toast: { done: vi.fn(), warn: vi.fn(), failed: vi.fn() } }));
vi.mock('@/lib/api-client', () => ({ apiJson: (...a: unknown[]) => api(...a), apiFetch: vi.fn() }));
vi.mock('next/navigation', () => ({ usePathname: () => '/ops/returns', useSearchParams: () => new URLSearchParams() }));
vi.mock('@/components/ui/Toast', () => ({ useToast: () => toast }));
vi.mock('@/components/orders/OrderNotesPeek', () => ({ OrderNotesPeek: () => null }));
vi.mock('@/hooks/useMayOpen', () => ({ useMayOpen: () => () => true }));
vi.mock('@/hooks/useIsPhone', () => ({ useIsPhone: () => false }));
vi.mock('@/components/scan/ScanButton', () => ({ ScanButton: () => null }));
vi.mock('@/context/AppContext', () => ({ useApp: () => ({ t: { cancel: 'الغاء' }, locale: 'ar' }) }));

import { ReturnsScreen } from './ReturnsScreen';

const PLACES = [
  { id: 'w1', name: 'الرئيسي' },
  { id: 'w2', name: 'الفرع' },
];
const COMPLETION = { halves: [], settledCount: 0, degree: 'NONE', complete: false, awaiting: [], label: '' };
const row = (lines: { itemId: string; productName: string; expectedBack: number }[]) => ({
  id: 'o1', orderNumber: 'ORD-1', merchantRef: null, trackingNumber: 'T1', shippingStatus: 'RETURNED', returnReason: null,
  expectedQty: lines.reduce((s, l) => s + l.expectedBack, 0), daysWaited: 2, customer: { fullName: 'سارة' }, region: { name: 'عمّان' },
  deliveryProvider: { name: 'ناقل' },
  lines: lines.map((l) => ({ ...l, shipped: l.expectedBack, delivered: null })),
  completion: COMPLETION, action: null, sourceWarehouseName: 'الرئيسي',
});

/** The stock of each place: an ordinary product (oil) and the hoodie's two colours. */
const STOCK: Record<string, { products: Record<string, { all: number; reserved: number; free: number }>; variants: Record<string, { all: number; reserved: number; free: number }> }> = {
  w1: { products: { pOil: { all: 10, reserved: 3, free: 7 }, pHoodie: { all: 20, reserved: 5, free: 15 } }, variants: { black: { all: 12, reserved: 4, free: 8 }, white: { all: 8, reserved: 1, free: 7 } } },
  w2: { products: { pOil: { all: 25, reserved: 20, free: 5 }, pHoodie: { all: 3, reserved: 0, free: 3 } }, variants: { black: { all: 1, reserved: 0, free: 1 }, white: { all: 2, reserved: 2, free: 0 } } },
  shelf: { products: { pOil: { all: 40, reserved: 8, free: 32 } }, variants: {} },
};
const HOODIE = (required: boolean) => ({
  orderItemId: 'i2', productName: 'هودي', units: 2,
  recorded: [{ variantId: 'black', label: 'أسود' }, { variantId: null, label: '' }],
  combinations: [{ id: 'black', label: 'أسود' }, { id: 'white', label: 'أبيض' }],
  successorName: null, required,
});

let placed: boolean;
let order: ReturnType<typeof row>;
let pieceLines: ReturnType<typeof HOODIE>[];
const pieceReads = () => api.mock.calls.filter((c) => String(c[0]).startsWith('/api/ops/returns/pieces')).map((c) => new URL(String(c[0]), 'http://x').searchParams);
const posts = () => api.mock.calls.filter((c) => (c[1] as RequestInit | undefined)?.method === 'POST');

beforeEach(() => {
  vi.clearAllMocks();
  placed = true;
  order = row([{ itemId: 'i1', productName: 'زيت', expectedBack: 2 }]);
  pieceLines = [];
  api.mockImplementation(async (url: string, init?: RequestInit) => {
    if (url === '/api/ops/returns/warehouses') return placed ? { placed: true, warehouses: PLACES } : { placed: false };
    if (url.startsWith('/api/ops/returns/pieces')) {
      const w = new URL(url, 'http://x').searchParams.get('warehouseId');
      const key = placed ? w : 'shelf';
      const stock = key && STOCK[key] ? { warehouseId: placed ? w : null, ...STOCK[key] } : null;
      return { lines: pieceLines, stock, lineProducts: { i1: 'pOil', i2: 'pHoodie' } };
    }
    if (init?.method === 'POST') return { missingQty: 0, courierFeeAmount: 0, completion: { ...COMPLETION, complete: true } };
    return {
      count: 1,
      orders: [order],
      pagination: { total: 1, page: 1, limit: 25, totalPages: 1 },
      facts: { views: { pending: 1, received: 0 }, statuses: { RETURN_REQUESTED: 0, RETURNED: 1, FAILED_DELIVERY: 0, PARTIALLY_DELIVERED: 0 }, couriers: [], ages: { fresh: 1, few: 0, week: 0, old: 0 }, noBarcode: 0 },
      applied: { view: 'pending', status: null, courier: null, age: null, q: null },
      mayChargeFee: false,
      mayReceiveAll: false,
    };
  });
});
afterEach(() => cleanup());

const openReceipt = async () => {
  render(<ReturnsScreen />);
  await screen.findByLabelText('العرض');
  const tr = screen.getAllByText('ORD-1').map((el) => el.closest('tr')).find((x): x is HTMLTableRowElement => !!x)!;
  fireEvent.click(within(tr).getByRole('button', { name: 'استلام' }));
  return screen.findByRole('dialog');
};
/** Each figure row: its name and the four numbers. */
const figures = (dialog: HTMLElement) =>
  within(dialog).queryAllByTestId('return-stock-row').map((r) => [...r.children].map((c) => c.textContent));

describe('an ordinary product: the four figures of the receiving warehouse', () => {
  it('الكل · محجوز · متاح هلق, and «بعد الاستلام» = متاح + السليم — read once when the dialog opens', async () => {
    const dialog = await openReceipt();
    await waitFor(() => expect(figures(dialog)).toEqual([['زيت', '10', '3', '7', '9']]));
    expect(within(dialog).getByTestId('return-stock').textContent).toContain('المخزون بمخزن الرئيسي');
    expect(pieceReads().map((p) => p.get('warehouseId'))).toEqual(['w1']);
  });

  it('changing the warehouse changes the figures (one more read)', async () => {
    const dialog = await openReceipt();
    await waitFor(() => expect(figures(dialog)).toEqual([['زيت', '10', '3', '7', '9']]));
    fireEvent.change(within(dialog).getByLabelText('استلمته بمخزن'), { target: { value: 'w2' } });
    await waitFor(() => expect(figures(dialog)).toEqual([['زيت', '25', '20', '5', '7']]));
    expect(pieceReads().map((p) => p.get('warehouseId'))).toEqual(['w1', 'w2']);
  });

  it('«تالف» never adds to available', async () => {
    const dialog = await openReceipt();
    await waitFor(() => expect(figures(dialog)).toHaveLength(1));
    fireEvent.change(within(dialog).getByLabelText('سليم'), { target: { value: '1' } });
    fireEvent.change(within(dialog).getByLabelText('تالف'), { target: { value: '1' } });
    await waitFor(() => expect(figures(dialog)).toEqual([['زيت', '10', '3', '7', '8']]));
  });

  it('a store that is not placed: its one shelf', async () => {
    placed = false;
    const dialog = await openReceipt();
    await waitFor(() => expect(figures(dialog)).toEqual([['زيت', '40', '8', '32', '34']]));
    expect(within(dialog).getByTestId('return-stock').textContent).toContain('المخزون');
    expect(pieceReads()[0].has('warehouseId')).toBe(false);
  });
});

describe('a product with colours and the switch OFF: the colour of each piece', () => {
  beforeEach(() => {
    order = row([{ itemId: 'i2', productName: 'هودي', expectedBack: 2 }]);
    pieceLines = [HOODIE(false)];
  });

  it('the recorded colour is chosen; an unnamed piece has none — its figures wait, and the receipt waits — then the picked colours travel', async () => {
    const dialog = await openReceipt();
    const second = (await within(dialog).findByLabelText('اللون الحقيقي للقطعة 2')) as HTMLSelectElement;
    expect((within(dialog).getByLabelText('اللون الحقيقي للقطعة 1') as HTMLSelectElement).value).toBe('black');
    expect(second.value).toBe('');
    await waitFor(() => expect(figures(dialog)).toEqual([
      ['هودي — اختار اللون لتبيّن الأرقام', '—', '—', '—', '—'],
      ['هودي — أسود', '12', '4', '8', '9'],
    ]));
    fireEvent.click(within(dialog).getByRole('checkbox', { name: /أقرّ بأنني عددت البضاعة/ }));
    const confirm = within(dialog).getByRole('button', { name: 'تأكيد الاستلام' }) as HTMLButtonElement;
    expect(confirm.disabled).toBe(true);

    fireEvent.change(second, { target: { value: 'white' } });
    await waitFor(() => expect(figures(dialog)).toEqual([
      ['هودي — أسود', '12', '4', '8', '9'],
      ['هودي — أبيض', '8', '1', '7', '8'],
    ]));
    // a broken piece adds nothing to its colour
    fireEvent.change(within(dialog).getByLabelText('حالة القطعة 2'), { target: { value: 'DAMAGED' } });
    await waitFor(() => expect(figures(dialog)[1]).toEqual(['هودي — أبيض', '8', '1', '7', '7']));
    // and the figures follow the warehouse
    fireEvent.change(within(dialog).getByLabelText('استلمته بمخزن'), { target: { value: 'w2' } });
    await waitFor(() => expect(figures(dialog)).toEqual([
      ['هودي — أسود', '1', '0', '1', '2'],
      ['هودي — أبيض', '2', '2', '0', '0'],
    ]));

    expect(confirm.disabled).toBe(false);
    fireEvent.click(confirm);
    await waitFor(() => expect(posts()).toHaveLength(1));
    expect(JSON.parse(String((posts()[0][1] as RequestInit).body))).toMatchObject({
      receivedQty: 1, damagedQty: 1, warehouseId: 'w2',
      pieces: [{ orderItemId: 'i2', pieces: [{ variantId: 'black', state: 'SOUND' }, { variantId: 'white', state: 'DAMAGED' }] }],
    });
  });

  it('the rest of the parcel (no colours) is counted in its own boxes, beside the pieces', async () => {
    order = row([{ itemId: 'i2', productName: 'هودي', expectedBack: 2 }, { itemId: 'i1', productName: 'زيت', expectedBack: 2 }]);
    pieceLines = [{ ...HOODIE(false), recorded: [{ variantId: 'black', label: 'أسود' }, { variantId: 'black', label: 'أسود' }] }];
    const dialog = await openReceipt();
    const restSound = await within(dialog).findByLabelText('سليم — باقي القطع');
    fireEvent.change(restSound, { target: { value: '1' } });
    await waitFor(() => expect(figures(dialog)).toEqual([
      ['زيت', '10', '3', '7', '8'],
      ['هودي — أسود', '12', '4', '8', '10'],
    ]));
    fireEvent.click(within(dialog).getByRole('checkbox', { name: /أقرّ بأنني عددت البضاعة/ }));
    fireEvent.click(within(dialog).getByRole('button', { name: 'تأكيد الاستلام' }));
    await waitFor(() => expect(posts()).toHaveLength(1));
    expect(JSON.parse(String((posts()[0][1] as RequestInit).body))).toMatchObject({ receivedQty: 3, damagedQty: 0 });
  });
});

describe('what stays as it was', () => {
  it('the switch ON: an unnamed piece starts on the first colour, as before', async () => {
    order = row([{ itemId: 'i2', productName: 'هودي', expectedBack: 2 }]);
    pieceLines = [HOODIE(true)];
    const dialog = await openReceipt();
    const second = (await within(dialog).findByLabelText('اللون الحقيقي للقطعة 2')) as HTMLSelectElement;
    expect(second.value).toBe('black');
    expect([...second.options].map((o) => o.value)).toEqual(['black', 'white']);
  });
  it('one colour or none: no picker — the two boxes, as before', async () => {
    const dialog = await openReceipt();
    await waitFor(() => expect(figures(dialog)).toHaveLength(1));
    expect(within(dialog).queryByTestId('return-pieces')).toBeNull();
    expect(within(dialog).getByLabelText('سليم')).toBeTruthy();
  });
});
