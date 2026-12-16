// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import React from 'react';

/**
 * AUDIT PROOF (inventory) — the count sheet «جرد <المخزن>» on /inventory/counts.
 *
 * Two keepers may write on one sheet (the door keeps `writerIds`, and `recordAnswers` writes every line it is sent:
 * «an answer replaces the one before it»). The screen fills every box from the server when the sheet opens and never
 * again («What the keeper has typed is kept across the screen's own refreshes»), and «احفظ العدّ» sends EVERY box that
 * holds a number — the ones she never touched too.
 *
 * So: سارة opens the sheet while line «كريم اليدين» already says 5. Her colleague re-counts that line as 7. سارة types
 * only «قميص» = 12 and presses «احفظ العدّ» (or «سلّم الجرد», which saves first). Her press carries «كريم اليدين» = 5
 * again, the door writes it over the 7 in her name, and the sheet is then frozen and approved on the wrong number.
 *
 * CORRECT behaviour asserted here (fails today): a save carries only the lines she typed in.
 *
 * The scaffold (mocks, helpers) is the one of `src/components/screens/the-stock-counts-screen-stays-blind.test.tsx`.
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

describe('the count sheet with two keepers', () => {
  it('«احفظ العدّ» carries only the line I typed — not the line my colleague re-counted after I opened the sheet', async () => {
    render(<StockCountsScreen />);
    await waitFor(() => expect(api).toHaveBeenCalledWith('/api/inventory/counts'));
    fireEvent.click((await screen.findAllByRole('button', { name: 'افتح الورقة' }))[0]);
    const d = (await screen.findByRole('dialog')) as HTMLElement;

    // I opened the sheet when «كريم اليدين» said 5.
    const cream = (await within(d).findByLabelText('عدد «كريم اليدين»')) as HTMLInputElement;
    expect(cream.value).toBe('5');

    // My colleague re-counts it: the server now says 7, in her name. The screen refreshes itself (the live refresh).
    sheet = sheetWith(7, 'u-helper');
    for (const load of [...refreshers]) await load();

    // I count the other line only, and save.
    fireEvent.change(within(d).getByLabelText('عدد «قميص»'), { target: { value: '12' } });
    fireEvent.click(btn('احفظ العدّ', d)!);
    await waitFor(() => expect(writes()).toHaveLength(1));

    // CORRECT: my press carries my line. TODAY it also carries «كريم اليدين» = 5, which the door writes over the 7.
    // AU-F21-2 (changed from `{ productId: 'p2', counted: 12 }`): «قميص» was uncounted when I opened the sheet, so the line also
    // says so (`seenCountedAt: null`) and the door refuses it if a colleague counted it meanwhile, instead of writing over him.
    expect(writes()[0]).toEqual(['/api/inventory/counts/k1', 'PATCH', { lines: [{ productId: 'p2', counted: 12, seenCountedAt: null }] }]);
  });

  it('AU-F21-2: a line I saw uncounted is sent with `seenCountedAt: null`; a line I saw counted carries the time I saw', async () => {
    render(<StockCountsScreen />);
    await waitFor(() => expect(api).toHaveBeenCalledWith('/api/inventory/counts'));
    fireEvent.click((await screen.findAllByRole('button', { name: 'افتح الورقة' }))[0]);
    const d = (await screen.findByRole('dialog')) as HTMLElement;

    fireEvent.change(await within(d).findByLabelText('عدد «كريم اليدين»'), { target: { value: '6' } });
    fireEvent.change(within(d).getByLabelText('عدد «قميص»'), { target: { value: '12' } });
    fireEvent.click(btn('احفظ العدّ', d)!);
    await waitFor(() => expect(writes()).toHaveLength(1));

    expect(writes()[0][2]).toEqual({
      lines: [
        { productId: 'p1', counted: 6, seenCountedAt: '2026-11-21T09:00:00.000Z' },
        { productId: 'p2', counted: 12, seenCountedAt: null },
      ],
    });
  });
});
