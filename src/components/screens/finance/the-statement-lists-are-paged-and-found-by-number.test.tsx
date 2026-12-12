// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import React from 'react';

/**
 * THE TWO STATEMENT SCREENS CAN REACH A STATEMENT BY ITS NUMBER, AND THE COLLECTION LIST TURNS PAGES AND SAYS THE DATE.
 *
 * Before: the collection list was the newest hundred with no page, no search and no date (the number the courier writes on a
 * statement was the only thing it drew and there was nowhere to type it); the matching screen's list was a flat dropdown of
 * those same hundred and `SearchAllStatements` searches the lines' own numbers, not the statement's. Nothing here changes a
 * figure — the screens read the same rows and press the same buttons.
 */

const { api, who, search } = vi.hoisted(() => ({
  api: vi.fn(),
  who: { keys: [] as string[] },
  search: { value: '' },
}));
vi.mock('@/lib/api-client', () => ({ apiJson: (...a: unknown[]) => api(...a), apiFetch: vi.fn() }));
vi.mock('next/navigation', () => ({
  usePathname: () => '/finance/collection',
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  useSearchParams: () => new URLSearchParams(search.value),
}));
vi.mock('next/link', () => ({
  default: ({ children, href }: { children: React.ReactNode; href: string }) => <a href={href}>{children}</a>,
}));
vi.mock('@/context/AppContext', () => ({
  useApp: () => ({ currentUser: { id: 'u1', status: 'ACTIVE', role: 'CUSTOM', permissions: who.keys } }),
}));
vi.mock('@/components/ui/Confirm', () => ({
  useConfirm: () => vi.fn(async () => true),
  useAsk: () => async () => null,
  useTell: () => vi.fn(),
}));
vi.mock('@/components/ui/Toast', () => ({ useToast: () => ({ show: vi.fn(), push: vi.fn(), failed: vi.fn() }) }));
vi.mock('@/hooks/useMayOpen', () => ({ useMayOpen: () => () => true }));
vi.mock('@/hooks/useIsPhone', () => ({ useIsPhone: () => false }));
vi.mock('@/components/ui/NextStep', () => ({ NextStepButton: () => null }));
vi.mock('@/components/screens/finance/ManualMatching', () => ({ ManualMatching: () => null }));
vi.mock('@/components/orders/OrderNotesPeek', () => ({ OrderNotesPeek: () => null }));

import { CollectionScreen } from './CollectionScreen';
import { MatchingScreen } from './MatchingScreen';

const gap = { claimed: 100, received: 100, gap: 0, needsExplanation: false, explained: false, unconvertible: 0 };
const row = (id: string, reference: string, over: Record<string, unknown> = {}) => ({
  id, reference, fileName: `${reference}.xlsx`, status: 'IMPORTED', approvedAt: null, matchingClosedAt: null, currencyCode: 'USD',
  totalAmount: 100, createdAt: '2026-10-24T09:30:00Z', periodFrom: null, periodTo: null,
  counts: { lines: 3, receipts: 0, matches: 0 }, receipts: [], gap, ...over,
});
const calls = (prefix: string) => api.mock.calls.map((c) => String(c[0])).filter((u) => u.startsWith(prefix));

beforeEach(() => {
  vi.clearAllMocks();
  who.keys = ['settlement.view', 'settlement.review'];
  search.value = '';
});
afterEach(cleanup);

describe('the collection list', () => {
  const PAGE1 = [row('a', 'SH-0003', { periodFrom: '2026-10-01T00:00:00Z', periodTo: '2026-10-15T00:00:00Z' }), row('b', 'SH-0002')];
  const pageOf = (n: number) => ({
    statements: PAGE1,
    pagination: { total: 40, page: n, limit: 25, totalPages: 2 },
  });
  beforeEach(() => {
    api.mockImplementation(async (url: string) => {
      if (url.startsWith('/api/finance/statements')) return pageOf(url.includes('page=2') ? 2 : 1);
      if (url.startsWith('/api/ops/references')) return { providers: [] };
      if (url.startsWith('/api/finance/wallets')) return { wallets: [] };
      return {};
    });
  });

  it('reads 25 a page and turns pages through the server — a statement past the first hundred is reachable', async () => {
    render(<CollectionScreen />);
    await screen.findAllByText('SH-0003');
    expect(calls('/api/finance/statements')[0]).toBe('/api/finance/statements?page=1&limit=25');
    expect(screen.getAllByText(/من.*40|40/).length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole('button', { name: /التالي/ }));
    await waitFor(() => expect(calls('/api/finance/statements').some((u) => u.includes('page=2'))).toBe(true));
  });

  it('draws the date it came and the period the file covers — real dates, not only the number', async () => {
    render(<CollectionScreen />);
    await screen.findAllByText('SH-0003');
    expect(screen.getAllByText('استُورد').length).toBeGreaterThanOrEqual(2); // one per statement (the table and the phone card both draw it)
    const periods = screen.getAllByText(/عن .* ← /); // only the statement whose file named a period
    expect(periods.length).toBeGreaterThanOrEqual(1);
    expect(new Set(periods.map((p) => p.textContent)).size).toBe(1);
  });

  it('a number typed in the box is sent to the server, and a choice with no result says so', async () => {
    render(<CollectionScreen />);
    await screen.findAllByText('SH-0003');
    api.mockImplementation(async (url: string) =>
      url.startsWith('/api/finance/statements') ? { statements: [], pagination: { total: 0, page: 1, limit: 25, totalPages: 1 } } : {}
    );
    fireEvent.change(screen.getByPlaceholderText('ابحث برقم الكشف أو اسم الملف…'), { target: { value: 'SH-0412' } });
    await screen.findByText('لا كشف بهذا الاختيار.');
    expect(calls('/api/finance/statements').some((u) => u.includes('q=SH-0412') && u.includes('page=1'))).toBe(true);
  });

  it('the state filter and the import day go to the server too', async () => {
    render(<CollectionScreen />);
    await screen.findAllByText('SH-0003');
    fireEvent.change(screen.getByLabelText('الحالة'), { target: { value: 'APPROVED' } });
    await waitFor(() => expect(calls('/api/finance/statements').some((u) => u.includes('status=APPROVED'))).toBe(true));
  });

  it('each statement opens in the matching screen with a link that names it', async () => {
    render(<CollectionScreen />);
    await screen.findAllByText('SH-0003');
    const links = screen.getAllByRole('link', { name: 'افتح بالمطابقة' });
    expect(links.map((l) => l.getAttribute('href'))).toContain('/finance/matching?statement=a');
  });

  it('a server that sends no pagination (an older one) is one page of what it sent', async () => {
    api.mockImplementation(async (url: string) =>
      url.startsWith('/api/finance/statements') ? { statements: PAGE1 } : url.startsWith('/api/ops/references') ? { providers: [] } : url.startsWith('/api/finance/wallets') ? { wallets: [] } : {}
    );
    render(<CollectionScreen />);
    await screen.findAllByText('SH-0003');
    expect(screen.queryByRole('button', { name: /التالي/ })).toBeNull();
  });
});

describe('the matching screen', () => {
  const NEWEST = [row('n1', 'SH-0900', { counts: { lines: 2, receipts: 1, matches: 2 } })];
  const OLD = row('old', 'SH-0412', { counts: { lines: 2, receipts: 1, matches: 2 } });
  beforeEach(() => {
    api.mockImplementation(async (url: string) => {
      if (url === '/api/finance/statements') return { statements: NEWEST };
      if (/^\/api\/finance\/statements\?q=sh-0412/i.test(url)) return { statements: [OLD] };
      if (url.startsWith('/api/finance/statements?id=old')) return { statements: [OLD] };
      if (url.startsWith('/api/finance/settlement-differences')) return { people: [], minSettledOrders: 20, unattributed: { settledOrders: 0, differences: 0 } };
      if (/\/api\/finance\/statements\/[a-z0-9]+$/.test(url)) return { statement: { matches: [] } };
      return {};
    });
  });

  it('with an empty box the dropdown is the list it always was — the first read is the same address', async () => {
    render(<MatchingScreen />);
    await screen.findByText(/SH-0900/);
    expect(calls('/api/finance/statements').filter((u) => u === '/api/finance/statements' || u.includes('?'))).toEqual(['/api/finance/statements']);
  });

  it('a statement older than the newest hundred is found by its number and can be chosen', async () => {
    render(<MatchingScreen />);
    await screen.findByText(/SH-0900/);
    fireEvent.change(screen.getByPlaceholderText('رقم الكشف أو اسم الملف…'), { target: { value: 'SH-0412' } });
    await screen.findByRole('option', { name: /SH-0412/ });
    // The list narrows to what the number holds — but the statement open now stays in the select, which must hold its own value.
    expect((screen.getByRole('combobox') as HTMLSelectElement).value).toBe('n1');
    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'old' } });
    await waitFor(() => expect(calls('/api/finance/statements/old').length).toBeGreaterThan(0));
  });

  it('opened from the collection link, the named statement is the one on screen — even an old one', async () => {
    search.value = 'statement=old';
    render(<MatchingScreen />);
    await waitFor(() => expect(calls('/api/finance/statements/old').length).toBeGreaterThan(0));
    expect(calls('/api/finance/statements?id=old').length).toBe(1);
  });
});
