// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import React from 'react';

/**
 * F-21 · A-058 — «جرد مخزون» counts against the available the counter SAW, and the list is read again when the dialog opens.
 * (The scaffold is the one of `the-counted-quantity-is-not-zero.test.tsx`.)
 */

vi.mock('@/context/AppContext', () => ({
  useApp: () => ({ t: { cancel: 'الغاء' }, locale: 'ar' }),
}));
// The screen reads `?product=` (the receive dialog's deep link); this test has none.
vi.mock('next/navigation', () => ({
  useSearchParams: () => new URLSearchParams(),
}));
// The picker is a second question. The screen selects the first product on
// load, which is precisely the condition the defect needs.
vi.mock('@/components/ui/ProductPicker', () => ({
  ProductPicker: ({ value }: { value: string }) => <div data-testid="picker">{value}</div>,
}));
vi.mock('@/components/inventory/OpeningStockCount', () => ({
  OpeningStockCountBanner: () => null,
}));

import { InventoryBalancesScreen } from './InventoryBalancesScreen';

const HEALTH = {
  state: 'HEALTHY',
  label: 'متوفر',
  tone: 'success' as const,
  why: '480 متاحة ولا معدَّل بعد.',
  available: 480,
  perDay: null,
  coverDays: null,
  windowDays: 13,
  score: null,
  bands: [],
  needsRestock: false,
};

const PRODUCT = {
  id: 'prod-1',
  name: 'كريم',
  sku: 'KR-1',
  sourceType: 'MANUFACTURED',
  produced: 500,
  sold: 20,
  remaining: 480,
  reserved: 0,
  health: HEALTH,
};

/** Every non-GET body the screen sent, in order. */
/** Every non-GET body the screen sent, and how many times the list was read. */
let sent: { url: string; method: string; body: any }[] = [];
let reads = 0;
let available = 480;
let answer: { ok: boolean; json: () => Promise<unknown> } | null = null;

beforeEach(() => {
  sent = [];
  reads = 0;
  available = 480;
  answer = null;
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init?: RequestInit) => {
      const method = init?.method ?? 'GET';
      if (method !== 'GET') {
        sent.push({ url, method, body: init?.body ? JSON.parse(String(init.body)) : null });
        return answer ?? ({ ok: true, json: async () => ({ success: true, difference: -1, balanceAfter: 479 }) } as any);
      }
      reads += 1;
      return { ok: true, json: async () => ({ stockSummary: [{ ...PRODUCT, health: { ...HEALTH, available } }], alerts: [], ledgerDays: 13 }) } as any;
    })
  );
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const COUNTED = 'الكمية المتاحة المعدودة *';
const REASON = 'سبب الفرق *';
const posts = () => sent.filter((s) => s.method === 'POST');


describe('the count is made against what the counter saw (A-058)', () => {
  it('reads the list again when the dialog opens, and sends the available it shows as `shownAvailable`', async () => {
    const user = userEvent.setup();
    render(<InventoryBalancesScreen />);
    await waitFor(() => expect(screen.getByText('كريم')).toBeTruthy());
    const base = reads;
    available = 475; // confirmations since the page opened
    await user.click(screen.getAllByRole('button', { name: /جرد مخزون/ })[0]);
    await waitFor(() => expect(reads).toBeGreaterThan(base));
    await user.type(screen.getByLabelText(COUNTED), '474');
    await user.type(screen.getByLabelText(REASON), 'قطعة تالفة');
    await user.click(screen.getByRole('button', { name: 'سجّل الجرد' }));
    await waitFor(() => expect(posts()).toHaveLength(1));
    expect(posts()[0].body).toMatchObject({ action: 'recount', productId: 'prod-1', countedQuantity: '474', shownAvailable: 475 });
  });

  it('a refusal «COUNT_BASIS_MOVED» is shown in the dialog (it stays open) and the figures are read again', async () => {
    const user = userEvent.setup();
    answer = { ok: false, json: async () => ({ error: 'تغيّر المتاح من 480 إلى 478 منذ فتحت الشاشة — حدّث الصفحة وأعد العدّ.', code: 'COUNT_BASIS_MOVED' }) };
    render(<InventoryBalancesScreen />);
    await waitFor(() => expect(screen.getByText('كريم')).toBeTruthy());
    await user.click(screen.getAllByRole('button', { name: /جرد مخزون/ })[0]);
    await user.type(screen.getByLabelText(COUNTED), '479');
    await user.type(screen.getByLabelText(REASON), 'قطعة تالفة');
    available = 478;
    const before = reads;
    await user.click(screen.getByRole('button', { name: 'سجّل الجرد' }));
    expect(await screen.findByText(/تغيّر المتاح من 480 إلى 478/)).toBeTruthy();
    await waitFor(() => expect(reads).toBeGreaterThan(before));
    expect(screen.getByLabelText(COUNTED)).toBeTruthy();
  });

  it('what the door wrote is said before the dialog closes', async () => {
    const user = userEvent.setup();
    render(<InventoryBalancesScreen />);
    await waitFor(() => expect(screen.getByText('كريم')).toBeTruthy());
    await user.click(screen.getAllByRole('button', { name: /جرد مخزون/ })[0]);
    await user.type(screen.getByLabelText(COUNTED), '479');
    await user.type(screen.getByLabelText(REASON), 'قطعة تالفة');
    await user.click(screen.getByRole('button', { name: 'سجّل الجرد' }));
    expect(await screen.findByText('سُجّل نقص 1 من المتاح.')).toBeTruthy();
  });
});
