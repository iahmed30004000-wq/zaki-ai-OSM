// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import React from 'react';

/**
 * «حذف المنتج» REFUSED → THE SENTENCE, AND «غير نشط» ONE PRESS AWAY (F-22, A-055).
 *
 * The door refuses a product that entered the books with 409, its own Arabic sentence and `inactiveInstead`. The screen
 * says that sentence (not a red «تعذر») and offers to open the edit dialog with its «الحالة» switch already on «غير نشط»
 * (still unsaved: the owner presses «حفظ»). The delete button stays. Before F-22 the screen showed a red «تعذر حذف المنتج» and offered nothing.
 */

const { push, tell, ask } = vi.hoisted(() => ({ push: vi.fn(), tell: vi.fn(), ask: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push }), useSearchParams: () => new URLSearchParams() }));
vi.mock('next/link', () => ({ default: ({ children }: { children: React.ReactNode }) => <span>{children}</span> }));
vi.mock('@/context/AppContext', () => ({ useApp: () => ({ t: { products: 'المنتجات', loading: 'جارٍ التحميل…' }, locale: 'ar' }) }));
vi.mock('@/context/StoreCurrency', () => ({ useStoreCurrency: () => ({ code: 'JOD', minorUnit: 3 }) }));
vi.mock('@/components/ui/Confirm', () => ({ useConfirm: () => ask, useTell: () => tell }));
vi.mock('@/components/products/CategoryPicker', () => ({ CategoryPicker: () => <div data-testid="category-picker" /> }));

import { ProductsScreen } from './ProductsScreen';

const SENTENCE = 'لا يمكن حذف هذا المنتج لأنه دخل الدفاتر: له دفعات مخزون. غيّر حالته إلى «غير نشط» بدلاً من الحذف.';
const PRODUCT = {
  id: 'p1', name: 'غسول للبشرة', nameEn: null, sku: 'SKIN-1', basePrice: 10, status: 'ACTIVE', categoryId: null,
  description: '', descriptionEn: '', category: null, images: [], offers: [], analytics: { totalRemaining: 4 },
};
const json = (status: number, body: unknown) =>
  ({ ok: status < 400, status, headers: new Headers({ 'content-type': 'application/json' }), json: async () => body, text: async () => JSON.stringify(body) }) as unknown as Response;

beforeEach(() => {
  push.mockReset();
  tell.mockReset();
  ask.mockReset();
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init?: { method?: string }) => {
      const method = init?.method ?? 'GET';
      if (url.startsWith('/api/products/stats')) return json(500, {});
      if (url === '/api/categories') return json(200, { categories: [] });
      if (method === 'DELETE') return json(409, { error: SENTENCE, code: 'PRODUCT_IN_THE_BOOKS', traces: ['BATCH'], inactiveInstead: true });
      return json(200, { products: [PRODUCT] });
    }),
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const pressDelete = async () => {
  render(<ProductsScreen />);
  await waitFor(() => expect(screen.getAllByText('غسول للبشرة').length).toBeGreaterThan(0));
  await userEvent.setup().click(screen.getAllByRole('button', { name: 'حذف المنتج' })[0]);
};

describe('«حذف المنتج» refused by the door', () => {
  it('says the door’s sentence and opens the edit dialog with «الحالة» on «غير نشط», nothing saved yet', async () => {
    ask.mockResolvedValueOnce(true).mockResolvedValueOnce(true);
    await pressDelete();
    await waitFor(() => expect(ask).toHaveBeenCalledTimes(2));
    const refusal = ask.mock.calls[1][0];
    expect(refusal.body).toBe(SENTENCE);
    expect(refusal.confirmLabel).toContain('«غير نشط»');
    expect(refusal.tone).toBe('normal');
    expect(await screen.findByText('تعديل المنتج: غسول للبشرة')).toBeTruthy();
    await waitFor(() => expect((screen.getByLabelText('الحالة') as HTMLSelectElement).value).toBe('INACTIVE'));
    // Preselected, not saved: no write left the screen but the refused DELETE.
    const writes = (fetch as unknown as { mock: { calls: [string, { method?: string }?][] } }).mock.calls.filter(([, i]) => (i?.method ?? 'GET') !== 'GET');
    expect(writes.map(([u, i]) => `${i?.method} ${u}`)).toEqual(['DELETE /api/products/p1']);
    expect(tell).not.toHaveBeenCalled();
  });

  it('«إغلاق» leaves the product as it is, with no red error and no dialog', async () => {
    ask.mockResolvedValueOnce(true).mockResolvedValueOnce(false);
    await pressDelete();
    await waitFor(() => expect(ask).toHaveBeenCalledTimes(2));
    expect(screen.queryByText('تعديل المنتج: غسول للبشرة')).toBeNull();
    expect(tell).not.toHaveBeenCalled();
    expect(screen.getAllByRole('button', { name: 'حذف المنتج' }).length).toBeGreaterThan(0);
  });
});
