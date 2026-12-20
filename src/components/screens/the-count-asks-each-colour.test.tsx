// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import React from 'react';

/**
 * THE «جرد مخزون» WINDOW ASKS EACH COLOUR (the owner, 20/12): a product with colours or sizes shows a table in place of the one box;
 * every colour must be typed (a blank is «ما عدّيته», not zero), the total adds itself, and what the system holds of a colour is
 * not shown. A product without options keeps its one box.
 */

const { api } = vi.hoisted(() => ({ api: vi.fn() }));
vi.mock('@/lib/api-client', () => ({ apiJson: (...a: unknown[]) => api(...a), apiFetch: vi.fn() }));
vi.mock('@/context/AppContext', () => ({ useApp: () => ({ t: { cancel: 'الغاء' }, locale: 'ar' }) }));
vi.mock('next/navigation', () => ({ useSearchParams: () => new URLSearchParams() }));
vi.mock('@/components/ui/ProductPicker', () => ({
  ProductPicker: ({ value, onChange, products }: { value: string; onChange: (id: string) => void; products: { id: string; name: string }[] }) => (
    <select aria-label="المنتج" value={value} onChange={(e) => onChange(e.target.value)}>
      {products.map((p) => (
        <option key={p.id} value={p.id}>{p.name}</option>
      ))}
    </select>
  ),
}));
vi.mock('@/components/inventory/OpeningStockCount', () => ({ OpeningStockCountBanner: () => null }));
vi.mock('@/components/inventory/PlacementSheet', () => ({ PlacementBanner: () => null }));
vi.mock('@/components/inventory/OldStockHome', () => ({ OldStockBanner: () => null }));

import { InventoryBalancesScreen } from './InventoryBalancesScreen';

const health = (available: number) => ({ state: 'HEALTHY', label: 'متوفر', tone: 'success', why: '', available, perDay: null, coverDays: null, windowDays: 13, score: null, bands: [], needsRestock: false });
const row = (id: string, name: string, n: number, over = {}) => ({ id, name, sku: id, sourceType: 'PURCHASED', produced: n, sold: 0, remaining: n, reserved: 0, health: health(n), ...over });
const COLOURS = [{ variantId: 'v1', label: 'أسود' }, { variantId: 'v2', label: 'خمري' }, { variantId: 'v3', label: 'كحلي' }];
const TWO = [{ id: 'w1', name: 'عين ترما', mayReceive: true }, { id: 'w2', name: 'قدسيا', mayReceive: true }];

let warehouses: typeof TWO | undefined;
let sent: Record<string, unknown>[];
let answer: { ok: boolean; body: Record<string, unknown> };

beforeEach(() => {
  warehouses = undefined;
  sent = [];
  answer = { ok: true, body: { success: true, difference: -2, balanceAfter: 12 } };
  api.mockReset();
  api.mockImplementation(async (url: string) => ({ combinations: url.includes('product=shirt') ? [{ variantId: 's1', label: 'وسط' }] : COLOURS }));
  vi.stubGlobal(
    'fetch',
    vi.fn(async (_url: string, init?: RequestInit) => {
      if (init?.method === 'POST') {
        sent.push(JSON.parse(String(init.body)));
        return { ok: answer.ok, json: async () => answer.body };
      }
      const stockSummary = [row('hoodie', 'هودي', 14, { hasOptions: true }), row('shirt', 'قميص', 5, { hasOptions: true }), row('cream', 'كريم', 9)];
      return { ok: true, json: async () => ({ stockSummary, alerts: [], ledgerDays: 13, ...(warehouses ? { warehouses } : {}) }) };
    })
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const open = async () => {
  render(<InventoryBalancesScreen />);
  await waitFor(() => expect(screen.getAllByText('هودي').length).toBeGreaterThan(0));
  fireEvent.click(screen.getAllByRole('button', { name: /جرد مخزون/ })[0]);
};
const box = (label: string) => screen.getByLabelText(`عدّيت من «${label}»`) as HTMLInputElement;
const type = (label: string, value: string) => fireEvent.change(box(label), { target: { value } });
const reason = () => fireEvent.change(screen.getByLabelText('سبب الفرق *'), { target: { value: 'جرد نهاية الشهر' } });
const press = () => screen.getByRole('button', { name: 'سجّل الجرد' }) as HTMLButtonElement;
const total = () => document.querySelector('[data-figure="counted"]')!.textContent;

describe('a product with colours', () => {
  it('a placed store: a box per colour and no figure beside it; every colour must be typed; the body names each one', async () => {
    warehouses = TWO;
    answer.body = { success: true, waits: true, countId: 'c1', message: 'طلع فرق، وعم تستنى اعتماد شخص تاني.' };
    await open();
    await screen.findByLabelText('عدّيت من «أسود»');
    expect(api.mock.calls[0][0]).toBe('/api/inventory/receive-options?product=hoodie&for=count');
    expect(screen.queryByLabelText('الكمية الموجودة فعلياً بالمخزن *')).toBeNull();
    expect(document.querySelector('[data-count-colours]')!.textContent).not.toContain('14');
    fireEvent.change(screen.getByLabelText('المخزن اللي عدّيته *'), { target: { value: 'w1' } });
    reason();
    type('أسود', '7');
    type('خمري', '٣');
    expect(total()).toBe('10');
    // «كحلي» is blank: not counted, so the press waits for it — a zero is an answer.
    expect(press().disabled).toBe(true);
    type('كحلي', '0');
    expect(press().disabled).toBe(false);
    fireEvent.click(press());
    await screen.findByText('طلع فرق، وعم تستنى اعتماد شخص تاني.');
    expect(sent).toEqual([
      {
        action: 'recount', productId: 'hoodie', countedQuantity: 10, reason: 'جرد نهاية الشهر', warehouseId: 'w1',
        variants: [{ variantId: 'v1', quantity: 7 }, { variantId: 'v2', quantity: 3 }, { variantId: 'v3', quantity: 0 }],
      },
    ]);
  });

  it('a store that is not placed: the difference is the total’s, and a matching total can still be sent (the colours may differ)', async () => {
    await open();
    await screen.findByLabelText('عدّيت من «أسود»');
    expect(screen.queryByLabelText('الكمية المتاحة المعدودة *')).toBeNull();
    reason();
    type('أسود', '10');
    type('خمري', '4');
    expect(screen.getByText('اكتب عدد كل لون ليظهر الفرق.')).toBeTruthy();
    type('كحلي', '0');
    expect(screen.getByText('المجموع مطابق — وإذا في لون عدده مختلف بيتصحّح.')).toBeTruthy();
    fireEvent.click(press());
    await waitFor(() => expect(sent).toHaveLength(1));
    expect(sent[0]).toMatchObject({ countedQuantity: 14, shownAvailable: 14 });
    expect('warehouseId' in sent[0]).toBe(false);
  });

  it('NEGATIVE: something that is not a whole number holds the press; Enter goes to the next colour and never sends', async () => {
    await open();
    await screen.findByLabelText('عدّيت من «أسود»');
    reason();
    type('أسود', '2.5');
    type('خمري', '1');
    type('كحلي', '1');
    expect(press().disabled).toBe(true);
    type('أسود', '2');
    expect(press().disabled).toBe(false);
    box('أسود').focus();
    expect(fireEvent.keyDown(box('أسود'), { key: 'Enter' })).toBe(false);
    expect(document.activeElement).toBe(box('خمري'));
    expect(sent).toEqual([]);
  });

  it('another product: its own colours, and nothing typed for the one before is carried over', async () => {
    await open();
    await screen.findByLabelText('عدّيت من «أسود»');
    type('أسود', '7');
    fireEvent.change(screen.getByLabelText('المنتج'), { target: { value: 'shirt' } });
    expect(screen.queryByLabelText('عدّيت من «أسود»')).toBeNull();
    await screen.findByLabelText('عدّيت من «وسط»');
    expect(total()).toBe('0');
    fireEvent.change(screen.getByLabelText('المنتج'), { target: { value: 'hoodie' } });
    await screen.findByLabelText('عدّيت من «أسود»');
    expect(box('أسود').value).toBe('');
  });

  it('a colour added meanwhile: the refusal is said, the rows are read again, what was typed stays', async () => {
    await open();
    await screen.findByLabelText('عدّيت من «أسود»');
    reason();
    for (const c of COLOURS) type(c.label, '1');
    answer = { ok: false, body: { error: 'ما انعدّ: «رمادي».', code: 'VARIANTS_REQUIRED' } };
    api.mockImplementation(async () => ({ combinations: [...COLOURS, { variantId: 'v4', label: 'رمادي' }] }));
    fireEvent.click(press());
    await screen.findByText('ما انعدّ: «رمادي».');
    await screen.findByLabelText('عدّيت من «رمادي»');
    expect(box('أسود').value).toBe('1');
  });

  it('the colours could not be read: it says so and nothing can be sent', async () => {
    api.mockImplementation(async () => {
      throw new Error('down');
    });
    await open();
    await screen.findByText(/ما قدرنا نجيب ألوان/);
    reason();
    expect(press().disabled).toBe(true);
  });
});

describe('a product without options', () => {
  it('keeps its one box, asks nothing, and sends the body it always sent', async () => {
    await open();
    fireEvent.change(screen.getByLabelText('المنتج'), { target: { value: 'cream' } });
    api.mockClear();
    fireEvent.change(screen.getByLabelText('الكمية المتاحة المعدودة *'), { target: { value: '7' } });
    reason();
    fireEvent.click(press());
    await waitFor(() => expect(sent).toHaveLength(1));
    expect(sent[0]).toEqual({ action: 'recount', productId: 'cream', countedQuantity: '7', reason: 'جرد نهاية الشهر', shownAvailable: 9 });
    expect(api).not.toHaveBeenCalled();
  });
});
