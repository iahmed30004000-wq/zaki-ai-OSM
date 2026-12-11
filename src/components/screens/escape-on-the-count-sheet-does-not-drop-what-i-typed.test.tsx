// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import React from 'react';

/**
 * AUDIT PROOF (inventory) — the count sheet «جرد <المخزن>» on /inventory/counts (the same holds for «العدّ الافتتاحيّ
 * للمخزون» and «توزيع الرصيد على المخازن»: each is a kit Modal mounted only while open, with everything typed living
 * inside it).
 *
 * The kit's Modal closes on Escape and on a click of the dark area around it (`src/components/ui/Modal.tsx:103-104`,
 * `:241-245`), and none of these forms asks first. A keeper half-way down a sheet of forty lines who presses Escape (or
 * whose thumb lands beside the dialog on a phone) loses every number she had not saved, with no word.
 *
 * CORRECT behaviour asserted here (fails today): with unsaved numbers in the boxes, Escape does not make them vanish —
 * the sheet is still there (or a question is), and the number is still in its box.
 */

const { api, user } = vi.hoisted(() => ({
  api: vi.fn(),
  user: { current: { id: 'u-me', name: 'سارة', role: 'CUSTOM', permissions: [] as string[], status: 'ACTIVE' } as Record<string, unknown> },
}));

vi.mock('@/lib/api-client', () => ({ apiJson: (...a: unknown[]) => api(...a), apiFetch: vi.fn() }));
vi.mock('@/context/AppContext', () => ({ useApp: () => ({ t: { cancel: 'إلغاء' }, locale: 'ar', currentUser: user.current }) }));
vi.mock('next/navigation', () => ({ usePathname: () => '/inventory/counts', useSearchParams: () => new URLSearchParams(), useRouter: () => ({ push: vi.fn() }) }));
vi.mock('@/hooks/useMayOpen', () => ({ useMayOpen: () => () => true }));
vi.mock('@/components/shell/ScreenGuide', () => ({ GuideButton: () => null }));
// The real hook calls `load` on mount and again on a timer / when the window comes back; here: on mount, and on demand.
const refreshers: Array<() => unknown> = [];
vi.mock('@/hooks/useLiveRefresh', async () => {
  const R = await import('react');
  return {
    useLiveRefresh: (load: () => unknown) =>
      R.useEffect(() => {
        refreshers.push(load);
        void load();
      }, [load]),
  };
});
vi.mock('@/hooks/useProducts', () => ({
  useProducts: () => ({
    loading: false,
    products: [
      { id: 'p1', name: 'كريم اليدين', sku: 'K-1' },
      { id: 'p2', name: 'قميص', sku: 'S-2' },
    ],
  }),
}));

import { StockCountsScreen } from '@/components/screens/StockCountsScreen';

type T = Record<string, unknown>;

const listRow: T = {
  id: 'k1', warehouseId: 'wA', warehouseName: 'مخزن الشمال', status: 'OPEN', statusAr: 'عم ينعدّ', scope: 'ALL', note: null,
  openedById: 'u-other', openedByName: 'رنا', openedAt: '2026-11-21T08:00:00.000Z', submittedByName: null, submittedAt: null,
  decidedByName: null, decidedAt: null, voidReason: null, lineCount: 2,
};

/** The sheet as the door answers the keeper (blind: no book figure). */
const sheetWith = (creamCounted: number | null, creamBy: string | null): T => ({
  id: 'k1', warehouseId: 'wA', warehouseName: 'مخزن الشمال', status: 'OPEN', statusAr: 'عم ينعدّ', scope: 'ALL', note: null,
  openedById: 'u-other', openedAt: '2026-11-21T08:00:00.000Z', submittedAt: null, decidedAt: null, voidReason: null, youCounted: false,
  lines: [
    { productId: 'p1', productName: 'كريم اليدين', sku: 'K-1', counted: creamCounted, countedById: creamBy, countedAt: creamBy ? '2026-11-21T09:00:00.000Z' : null, combinations: [] },
    { productId: 'p2', productName: 'قميص', sku: 'S-2', counted: null, countedById: null, countedAt: null, combinations: [] },
  ],
});

let sheet: T;
const writes = () =>
  api.mock.calls
    .filter(([, init]) => ['POST', 'PATCH'].includes((init as RequestInit | undefined)?.method ?? ''))
    .map(([u, init]) => [u, (init as RequestInit).method, (init as RequestInit).body ? JSON.parse((init as RequestInit).body as string) : null] as [string, string, T | null]);

beforeEach(() => {
  api.mockReset();
  refreshers.length = 0;
  user.current = { ...user.current, permissions: ['inventory.view', 'inventory.count'] };
  sheet = sheetWith(5, 'u-me');
  api.mockImplementation(async (url: string, init?: RequestInit) => {
    if (init?.method === 'POST' || init?.method === 'PATCH') return { count: { id: 'k1' }, replay: false };
    if (url === '/api/inventory/counts') return { warehouses: [{ id: 'wA', name: 'مخزن الشمال' }], counts: [listRow] };
    if (url.startsWith('/api/inventory/counts/')) return { count: sheet };
    throw new Error(`unexpected ${url}`);
  });
});
afterEach(() => cleanup());

const btn = (name: string, root: HTMLElement) => within(root).queryAllByRole('button', { name })[0] ?? null;

describe('the count sheet and a stray Escape', () => {
  it('Escape with an unsaved number in a box does not throw the number away', async () => {
    sheet = sheetWith(null, null);
    render(<StockCountsScreen />);
    await waitFor(() => expect(api).toHaveBeenCalledWith('/api/inventory/counts'));
    fireEvent.click((await screen.findAllByRole('button', { name: 'افتح الورقة' }))[0]);
    const d = (await screen.findByRole('dialog')) as HTMLElement;

    fireEvent.change(await within(d).findByLabelText('عدد «كريم اليدين»'), { target: { value: '41' } });
    fireEvent.change(within(d).getByLabelText('عدد «قميص»'), { target: { value: '12' } });

    fireEvent.keyDown(document, { key: 'Escape' });

    // Nothing was sent, so the numbers exist only on this screen.
    expect(writes()).toHaveLength(0);
    // CORRECT: they are still there (the sheet stayed, or a question keeps it mounted). TODAY the dialog is gone.
    const box = screen.queryByLabelText('عدد «كريم اليدين»') as HTMLInputElement | null;
    expect(box?.value ?? '(the sheet closed — 41 and 12 are gone)').toBe('41');
  });

  it('a sheet whose boxes only hold what was saved is not dirty: Escape closes it without asking (F-35)', async () => {
    sheet = sheetWith(5, 'u-me');
    const asked = vi.spyOn(window, 'confirm').mockReturnValue(false);
    render(<StockCountsScreen />);
    await waitFor(() => expect(api).toHaveBeenCalledWith('/api/inventory/counts'));
    fireEvent.click((await screen.findAllByRole('button', { name: 'افتح الورقة' }))[0]);
    const d = (await screen.findByRole('dialog')) as HTMLElement;
    expect(((await within(d).findByLabelText('عدد «كريم اليدين»')) as HTMLInputElement).value).toBe('5');

    fireEvent.keyDown(document, { key: 'Escape' });

    expect(asked).not.toHaveBeenCalled();
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });
});
