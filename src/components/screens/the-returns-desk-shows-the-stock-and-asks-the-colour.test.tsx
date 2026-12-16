// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import React from 'react';

/**
 * «استلام مرتجع» (the owner, 16/12) — WHAT THE DIALOG SHOWS AND ASKS.
 *
 *   · for each product coming back: «المتاح هلق · المحجوز · الإجمالي · المتاح بعد الاستلام» (in that order, 16/12 12:20) of the
 *     RECEIVING place only — the warehouse chosen in «استلمته بمخزن», which opens on the one the parcel LEFT FROM, or a store's one
 *     shelf — and «المتاح بعد الاستلام» = المتاح هلق + the pieces marked «سليم» («تالف» never adds); the figures follow the
 *     warehouse, the «سليم» count and a piece's colour;
 *   · a product with colours, the switch OFF: the per-piece colour picker FOR THE FIGURES ONLY, the recorded colour already chosen; a
 *     piece the order never named has no colour until the clerk picks one, and its figures wait for it; the picked colours are NOT
 *     sent — the receipt is by count, exactly as before — and one line under the picker says so;
 *   · the switch ON: as before (an unnamed piece starts on the first colour, the pieces are sent); one colour or none: the two
 *     boxes, as before.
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
let hidden: boolean;
/** The lines read waits for this — a test can hold it to see the dialog before the pieces are known. */
let linesGate: Promise<void>;
let order: ReturnType<typeof row>;
let pieceLines: ReturnType<typeof HOODIE>[];
const pieceCalls = () => api.mock.calls.filter((c) => String(c[0]).startsWith('/api/ops/returns/pieces'));
const params = (c: unknown[]) => new URL(String(c[0]), 'http://x').searchParams;
/** The figures reads (`stockOnly=1`) — the lines are read once, on their own (`stock=0`). */
const pieceReads = () => pieceCalls().map(params).filter((p) => p.get('stockOnly') === '1');
const lineReads = () => pieceCalls().map(params).filter((p) => p.get('stock') === '0');
const posts = () => api.mock.calls.filter((c) => (c[1] as RequestInit | undefined)?.method === 'POST');

beforeEach(() => {
  vi.clearAllMocks();
  placed = true;
  hidden = false;
  linesGate = Promise.resolve();
  order = row([{ itemId: 'i1', productName: 'زيت', expectedBack: 2 }]);
  pieceLines = [];
  api.mockImplementation(async (url: string, init?: RequestInit) => {
    if (url === '/api/ops/returns/warehouses') return placed ? { placed: true, warehouses: PLACES } : { placed: false };
    if (url.startsWith('/api/ops/returns/pieces')) {
      const q = new URL(url, 'http://x').searchParams;
      const lineProducts = { i1: 'pOil', i2: 'pHoodie' };
      if (q.get('stock') === '0') return linesGate.then(() => ({ lines: pieceLines, lineProducts }));
      if (hidden) return { stock: null, stockHidden: true, lineProducts };
      const w = q.get('warehouseId');
      const key = placed ? w : 'shelf';
      const stock = key && STOCK[key] ? { warehouseId: placed ? w : null, ...STOCK[key] } : null;
      return { stock, lineProducts };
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
  it('the heads, in the owner\'s order: المتاح هلق · المحجوز · الإجمالي · المتاح بعد الاستلام', async () => {
    const dialog = await openReceipt();
    await waitFor(() => expect(within(dialog).queryByTestId('return-stock')).not.toBeNull());
    expect(within(dialog).getByTestId('return-stock').textContent).toContain('المنتجالمتاح هلقالمحجوزالإجماليالمتاح بعد الاستلام');
  });

  it('المتاح هلق · المحجوز · الإجمالي, and «المتاح بعد الاستلام» = المتاح + السليم — read once when the dialog opens', async () => {
    const dialog = await openReceipt();
    await waitFor(() => expect(figures(dialog)).toEqual([['زيت', '7', '3', '10', '9']]));
    expect(within(dialog).getByTestId('return-stock').textContent).toContain('المخزون بمخزن الرئيسي');
    expect(pieceReads().map((p) => p.get('warehouseId'))).toEqual(['w1']);
    // the lines: once, at once, with no warehouse (as before 16/12)
    expect(lineReads().map((p) => p.has('warehouseId'))).toEqual([false]);
  });

  it('changing the warehouse changes the figures (one more read)', async () => {
    const dialog = await openReceipt();
    await waitFor(() => expect(figures(dialog)).toEqual([['زيت', '7', '3', '10', '9']]));
    fireEvent.change(within(dialog).getByLabelText('استلمته بمخزن'), { target: { value: 'w2' } });
    await waitFor(() => expect(figures(dialog)).toEqual([['زيت', '5', '20', '25', '7']]));
    expect(pieceReads().map((p) => p.get('warehouseId'))).toEqual(['w1', 'w2']);
    expect(lineReads()).toHaveLength(1);
  });

  it('without «عرض المخزون»: no figures, one sentence that says why', async () => {
    hidden = true;
    const dialog = await openReceipt();
    await within(dialog).findByText('أرقام المخزون بدها صلاحية «عرض المخزون».');
    expect(within(dialog).queryByTestId('return-stock')).toBeNull();
  });

  it('a read made stale is aborted: closing the dialog aborts what it asked', async () => {
    const dialog = await openReceipt();
    await waitFor(() => expect(pieceReads()).toHaveLength(1));
    fireEvent.click(within(dialog).getByRole('button', { name: 'إلغاء' }));
    const signals = pieceCalls().map((c) => (c[1] as RequestInit | undefined)?.signal);
    expect(signals.every((x) => x instanceof AbortSignal && x.aborted)).toBe(true);
  });

  it('the receipt cannot be confirmed before the lines are read', async () => {
    let open!: () => void;
    linesGate = new Promise<void>((r) => (open = r));
    const dialog = await openReceipt();
    fireEvent.click(within(dialog).getByRole('checkbox', { name: /أقرّ بأنني عددت البضاعة/ }));
    const confirm = within(dialog).getByRole('button', { name: 'تأكيد الاستلام' }) as HTMLButtonElement;
    expect(confirm.disabled).toBe(true);
    open();
    await waitFor(() => expect(confirm.disabled).toBe(false));
  });

  it('«تالف» never adds to available', async () => {
    const dialog = await openReceipt();
    await waitFor(() => expect(figures(dialog)).toHaveLength(1));
    fireEvent.change(within(dialog).getByLabelText('سليم'), { target: { value: '1' } });
    fireEvent.change(within(dialog).getByLabelText('تالف'), { target: { value: '1' } });
    await waitFor(() => expect(figures(dialog)).toEqual([['زيت', '7', '3', '10', '8']]));
  });

  it('a store that is not placed: its one shelf', async () => {
    placed = false;
    const dialog = await openReceipt();
    await waitFor(() => expect(figures(dialog)).toEqual([['زيت', '32', '8', '40', '34']]));
    expect(within(dialog).getByTestId('return-stock').textContent).toContain('المخزون');
    expect(pieceReads().map((p) => p.has('warehouseId'))).toEqual([false]);
  });
});

describe('the warehouse: the picker opens on the one the parcel LEFT FROM (the owner, 16/12: «لازم يكون محطوط عالي طلع منو»)', () => {
  it('the source is the second of the list: it is the one chosen, and its figures are the ones read', async () => {
    order = { ...order, sourceWarehouseName: 'الفرع' };
    const dialog = await openReceipt();
    const picker = (await within(dialog).findByLabelText('استلمته بمخزن')) as HTMLSelectElement;
    await waitFor(() => expect(picker.value).toBe('w2'));
    expect(picker.selectedOptions[0].textContent).toBe('الفرع (طلع منه)');
    await waitFor(() => expect(figures(dialog)).toEqual([['زيت', '5', '20', '25', '7']]));
    expect(pieceReads().map((p) => p.get('warehouseId'))).toEqual(['w2']);
  });
  it('a source the person cannot receive into is not in the list: nothing is chosen, no figure is read', async () => {
    order = { ...order, sourceWarehouseName: 'مخزن غيره' };
    const dialog = await openReceipt();
    const picker = (await within(dialog).findByLabelText('استلمته بمخزن')) as HTMLSelectElement;
    expect(picker.value).toBe('');
    await waitFor(() => expect(lineReads()).toHaveLength(1));
    expect(pieceReads()).toEqual([]);
  });
});

describe('a product with colours and the switch OFF: the colour of each piece, for the figures only', () => {
  beforeEach(() => {
    order = row([{ itemId: 'i2', productName: 'هودي', expectedBack: 2 }]);
    pieceLines = [HOODIE(false)];
  });

  it('the recorded colour is chosen; an unnamed piece has none — its figures wait, and the receipt waits — and the colours are NOT sent', async () => {
    const dialog = await openReceipt();
    const second = (await within(dialog).findByLabelText('اللون الحقيقي للقطعة 2')) as HTMLSelectElement;
    expect((within(dialog).getByLabelText('اللون الحقيقي للقطعة 1') as HTMLSelectElement).value).toBe('black');
    expect(second.value).toBe('');
    await waitFor(() => expect(figures(dialog)).toEqual([
      ['هودي — اختار اللون لتبيّن الأرقام', '—', '—', '—', '—'],
      ['هودي — أسود', '8', '4', '12', '9'],
    ]));
    fireEvent.click(within(dialog).getByRole('checkbox', { name: /أقرّ بأنني عددت البضاعة/ }));
    const confirm = within(dialog).getByRole('button', { name: 'تأكيد الاستلام' }) as HTMLButtonElement;
    expect(confirm.disabled).toBe(true);

    fireEvent.change(second, { target: { value: 'white' } });
    await waitFor(() => expect(figures(dialog)).toEqual([
      ['هودي — أسود', '8', '4', '12', '9'],
      ['هودي — أبيض', '7', '1', '8', '8'],
    ]));
    // a broken piece adds nothing to its colour
    fireEvent.change(within(dialog).getByLabelText('حالة القطعة 2'), { target: { value: 'DAMAGED' } });
    await waitFor(() => expect(figures(dialog)[1]).toEqual(['هودي — أبيض', '7', '1', '8', '7']));
    // and the figures follow the warehouse
    fireEvent.change(within(dialog).getByLabelText('استلمته بمخزن'), { target: { value: 'w2' } });
    await waitFor(() => expect(figures(dialog)).toEqual([
      ['هودي — أسود', '1', '0', '1', '2'],
      ['هودي — أبيض', '0', '2', '2', '0'],
    ]));

    expect(confirm.disabled).toBe(false);
    fireEvent.click(confirm);
    await waitFor(() => expect(posts()).toHaveLength(1));
    const body = JSON.parse(String((posts()[0][1] as RequestInit).body));
    // by count, exactly as before: the colours were for the figures only
    expect(body).toMatchObject({ receivedQty: 1, damagedQty: 1, warehouseId: 'w2' });
    expect(body).not.toHaveProperty('pieces');
  });

  it('one line under the picker says the colour is for the figures only, and how to make it count', async () => {
    const dialog = await openReceipt();
    await within(dialog).findByText('اللون هون للأرقام بس — ليرجع المرتجع على لونه الحقيقي شغّل «تصحيح الألوان والمرتجع بالقطعة» للمنتج.');
  });

  it('the rest of the parcel (no colours) is counted in its own boxes, beside the pieces', async () => {
    order = row([{ itemId: 'i2', productName: 'هودي', expectedBack: 2 }, { itemId: 'i1', productName: 'زيت', expectedBack: 2 }]);
    pieceLines = [{ ...HOODIE(false), recorded: [{ variantId: 'black', label: 'أسود' }, { variantId: 'black', label: 'أسود' }] }];
    const dialog = await openReceipt();
    const restSound = await within(dialog).findByLabelText('سليم — باقي القطع');
    fireEvent.change(restSound, { target: { value: '1' } });
    await waitFor(() => expect(figures(dialog)).toEqual([
      ['زيت', '7', '3', '10', '8'],
      ['هودي — أسود', '8', '4', '12', '10'],
    ]));
    fireEvent.click(within(dialog).getByRole('checkbox', { name: /أقرّ بأنني عددت البضاعة/ }));
    fireEvent.click(within(dialog).getByRole('button', { name: 'تأكيد الاستلام' }));
    await waitFor(() => expect(posts()).toHaveLength(1));
    expect(JSON.parse(String((posts()[0][1] as RequestInit).body))).toMatchObject({ receivedQty: 3, damagedQty: 0 });
  });
});

describe('said before the press, and the rest of the parcel', () => {
  beforeEach(() => {
    order = row([{ itemId: 'i2', productName: 'هودي', expectedBack: 2 }, { itemId: 'i1', productName: 'زيت', expectedBack: 2 }]);
    pieceLines = [{ ...HOODIE(false), recorded: [{ variantId: 'black', label: 'أسود' }, { variantId: 'white', label: 'أبيض' }] }];
  });
  it('the switch ON: a broken piece before a sound unit of a later product — the receipt will be refused, said before the press', async () => {
    pieceLines = [{ ...pieceLines[0], required: true }];
    const dialog = await openReceipt();
    const state = await within(dialog).findByLabelText('حالة القطعة 1');
    expect(within(dialog).queryByText(/ترتيب السليم والتالف/)).toBeNull();
    fireEvent.change(state, { target: { value: 'DAMAGED' } });
    await within(dialog).findByText(/الاستلام رح ينرفض/);
  });
  it('the switch OFF: nothing to say — its colours are not sent, the receipt is by count', async () => {
    const dialog = await openReceipt();
    fireEvent.change(await within(dialog).findByLabelText('حالة القطعة 1'), { target: { value: 'DAMAGED' } });
    await waitFor(() => expect(figures(dialog).length).toBeGreaterThan(0));
    expect(within(dialog).queryByText(/ترتيب السليم والتالف/)).toBeNull();
  });
  it('«تالف — باقي القطع» never takes more than «سليم» left', async () => {
    const dialog = await openReceipt();
    const broken = (await within(dialog).findByLabelText('تالف — باقي القطع')) as HTMLInputElement;
    fireEvent.change(broken, { target: { value: '2' } });
    expect(broken.value).toBe('0');
    fireEvent.change(within(dialog).getByLabelText('سليم — باقي القطع'), { target: { value: '1' } });
    fireEvent.change(broken, { target: { value: '2' } });
    expect(broken.value).toBe('1');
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
    expect(within(dialog).queryByText(/اللون هون للأرقام بس/)).toBeNull();
    // and its pieces go with the receipt, as since 7/12
    fireEvent.click(within(dialog).getByRole('checkbox', { name: /أقرّ بأنني عددت البضاعة/ }));
    fireEvent.click(within(dialog).getByRole('button', { name: 'تأكيد الاستلام' }));
    await waitFor(() => expect(posts()).toHaveLength(1));
    expect(JSON.parse(String((posts()[0][1] as RequestInit).body)).pieces).toEqual([
      { orderItemId: 'i2', pieces: [{ variantId: 'black', state: 'SOUND' }, { variantId: 'black', state: 'SOUND' }] },
    ]);
  });
  it('one colour or none: no picker — the two boxes, as before', async () => {
    const dialog = await openReceipt();
    await waitFor(() => expect(figures(dialog)).toHaveLength(1));
    expect(within(dialog).queryByTestId('return-pieces')).toBeNull();
    expect(within(dialog).getByLabelText('سليم')).toBeTruthy();
  });
});
