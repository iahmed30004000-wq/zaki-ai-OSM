// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import React from 'react';

/**
 * orders-10 — «الطلبات»: THE ROWS SHE TICKED MUST STILL BE TICKED AFTER THE LIST REFRESHES ITSELF.
 *
 * `OrdersScreen.tsx` reloads the page she is on every 30 seconds and every time she comes back to the window
 * (`useLiveRefresh(() => loadOrdersRef.current(paginationRef.current.page), { everyMs: 30_000 })`, line 352), and every
 * successful load ends in `setSelected(new Set())` (line 267) — whether or not the rows changed. So the ticks for
 * «طباعة البوالص» / «تصدير المحدد» live at most thirty seconds, or until she looks at another window and comes back.
 *
 * The hook itself calls the same loss a bug on another screen (`useLiveRefresh.ts:108-112`: «a clerk's whole selection,
 * gone, with nothing on the screen to explain it»).
 *
 * Correct behaviour (asserted): after a refresh that brings back the same rows, the rows she ticked are still ticked and
 * the bar still counts them. The harness is the one of `the-orders-list-stands-on-the-kit.test.tsx`; the hook is the real one.
 */

const { apiFetch, user } = vi.hoisted(() => ({
  apiFetch: vi.fn(),
  user: { current: null as unknown },
}));

vi.mock('@/lib/api-client', () => ({
  apiJson: vi.fn(),
  apiFetch: (...a: unknown[]) => apiFetch(...a),
}));
vi.mock('next/navigation', () => ({
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => '/orders',
}));
vi.mock('@/context/AppContext', () => ({
  useApp: () => ({ locale: 'ar', t: { quickCreateOrder: 'إدخال طلب سريع', export: 'تصدير' }, currentUser: user.current }),
}));
vi.mock('@/components/ui/Confirm', () => ({
  useConfirm: () => vi.fn(async () => true),
  useAsk: () => vi.fn(async () => null),
  useTell: () => vi.fn(),
}));
vi.mock('@/components/ui/Toast', () => ({ useToast: () => ({ failed: vi.fn(), done: vi.fn() }) }));
vi.mock('@/hooks/useIsPhone', () => ({ useIsPhone: () => false }));
vi.mock('@/hooks/useMayOpen', () => ({ useMayOpen: () => () => true }));
vi.mock('@/hooks/useRegions', () => ({ useRegions: () => ({ regions: [] }) }));
vi.mock('@/hooks/useProducts', () => ({ useProducts: () => ({ products: [] }) }));
vi.mock('@/components/labels/LabelSize', () => ({ useLabelSize: () => 'thermal', LabelSizePicker: () => <i data-picker /> }));
vi.mock('@/components/labels/openWaybills', () => ({
  openWaybills: vi.fn(async () => ({ refused: [], count: 1, opened: true })),
  describeRefused: () => '',
  BLOCKED_WAYBILLS: 'x',
  WaybillError: class extends Error {},
}));
vi.mock('@/components/orders/CreateOrderModal', () => ({ CreateOrderModal: () => null }));
vi.mock('@/components/orders/AiOrderModal', () => ({ AiOrderModal: () => null }));
vi.mock('@/components/orders/OrderDetailModal', () => ({ OrderDetailModal: () => null }));
vi.mock('@/components/orders/ImportOrdersDialog', () => ({ ImportOrdersDialog: () => null }));
vi.mock('@/components/orders/MigrateOrdersDialog', () => ({ MigrateOrdersDialog: () => null }));
vi.mock('@/components/scan/ScanButton', () => ({ ScanButton: () => null }));
vi.mock('@/components/ui/ProductPicker', () => ({ ProductPicker: () => null }));
vi.mock('@/components/ui/SavedViews', () => ({ SavedViews: () => null }));
vi.mock('@/components/orders/CustomerHistory', () => ({ CustomerHistoryButton: () => null }));

import { OrdersScreen } from '@/components/screens/OrdersScreen';

const ORDERS = Array.from({ length: 3 }, (_, i) => ({
  id: `o${i + 1}`,
  orderNumber: `ORD-26-${8000 + i}`,
  state: 'CONFIRMED',
  customer: { id: `c${i + 1}`, fullName: `زبون تجريبي ${i + 1}`, city: 'عمّان' },
  region: { name: 'إربد' },
  productNameSnapshot: 'منتج',
  quantity: 1,
  source: 'يدوي',
  createdAt: '2026-10-20T09:00:00.000Z',
  totalAmount: 40,
  confirmationStatus: 'CONFIRMED',
  deliveryProvider: { kind: 'COMPANY', name: 'ناقل' },
}));

const listCalls = () => apiFetch.mock.calls.filter(([url]) => String(url).startsWith('/api/orders?')).length;

beforeEach(() => {
  vi.clearAllMocks();
  user.current = { id: 'u1', name: 'م', role: 'ADMIN', permissions: ['orders.view', 'reports.export', 'ops.labels'], status: 'ACTIVE' };
  apiFetch.mockImplementation(async (url: string) => ({
    ok: true,
    status: 200,
    json: async () => {
      const u = String(url);
      if (u.startsWith('/api/orders/summary')) return { counts: [], countsTotal: 3, cards: null };
      // The SAME three rows every time: nothing under her ticks changed.
      if (u.startsWith('/api/orders?')) return { orders: ORDERS, pagination: { page: 1, limit: 25, total: 3, totalPages: 1 } };
      return {};
    },
  }));
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('«الطلبات»: the rows ticked for printing, and the list’s own refresh', () => {
  it('keeps her ticks when the list reloads the same rows (coming back to the window, or the 30-second tick)', async () => {
    render(<OrdersScreen />);
    const box = (n: number) => screen.getByLabelText(`تحديد الطلب ${ORDERS[n].orderNumber}`) as HTMLInputElement;
    await screen.findByLabelText(`تحديد الطلب ${ORDERS[2].orderNumber}`);

    fireEvent.click(box(0));
    fireEvent.click(box(1));
    expect(screen.getByText('محدَّد: 2 طلب')).toBeTruthy();

    // A minute later she comes back to the window — the same refresh the 30-second tick runs.
    const loadsBefore = listCalls();
    const realNow = Date.now();
    vi.spyOn(Date, 'now').mockReturnValue(realNow + 60_000);
    window.dispatchEvent(new Event('focus'));
    await waitFor(() => expect(listCalls(), 'the refresh did not run').toBeGreaterThan(loadsBefore));
    // Let the answer land and the screen redraw.
    await waitFor(() => expect(screen.getByLabelText(`تحديد الطلب ${ORDERS[2].orderNumber}`)).toBeTruthy());
    await new Promise((r) => setTimeout(r, 50));

    expect(
      { first: box(0).checked, second: box(1).checked, bar: screen.queryByText('محدَّد: 2 طلب') !== null },
      'the list refreshed itself with the same rows and her two ticks were thrown away'
    ).toEqual({ first: true, second: true, bar: true });
  });

  /* F-49 (A-016) — the other half: the tick of a row the refresh no longer lists goes, the rest stay. */
  it('a row that left the list loses its tick; the row still listed keeps it', async () => {
    render(<OrdersScreen />);
    const box = (n: number) => screen.queryByLabelText(`تحديد الطلب ${ORDERS[n].orderNumber}`) as HTMLInputElement | null;
    await screen.findByLabelText(`تحديد الطلب ${ORDERS[2].orderNumber}`);

    fireEvent.click(box(0)!);
    fireEvent.click(box(1)!);
    expect(screen.getByText('محدَّد: 2 طلب')).toBeTruthy();

    // The first order was confirmed elsewhere and left this filter; the refresh lists the other two.
    apiFetch.mockImplementation(async (url: string) => ({
      ok: true,
      status: 200,
      json: async () => {
        const u = String(url);
        if (u.startsWith('/api/orders/summary')) return { counts: [], countsTotal: 2, cards: null };
        if (u.startsWith('/api/orders?')) return { orders: ORDERS.slice(1), pagination: { page: 1, limit: 25, total: 2, totalPages: 1 } };
        return {};
      },
    }));
    const realNow = Date.now();
    vi.spyOn(Date, 'now').mockReturnValue(realNow + 60_000);
    window.dispatchEvent(new Event('focus'));
    await waitFor(() => expect(box(0), 'the row that left is still drawn').toBeNull());
    await new Promise((r) => setTimeout(r, 50));

    expect({ second: box(1)?.checked, third: box(2)?.checked, bar: screen.queryByText('محدَّد: 1 طلب') !== null }).toEqual({
      second: true,
      third: false,
      bar: true,
    });
  });
});
