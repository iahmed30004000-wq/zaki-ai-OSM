// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import React from 'react';

/**
 * «المنتج» ON «المرتجعات» AND «متابعة الشحن» — THE SCREENS (the owner, 16/12).
 *
 *   · one product or several, chosen by searching the store's products by name; each chosen one is a chip with its ✕;
 *   · the choice is ONE more question to the list's own door (`products=id1,id2`), from page one, with every other filter;
 *   · it is kept in the address: a link that carries it opens filtered, a change writes it back, «إعادة تعيين» takes it out;
 *   · the store's products are asked of the desk's own door, and only once somebody reaches for the box (or the address
 *     already names products) — a screen opened without it asks exactly what it asked before;
 *   · «استلام الكل» is a write that does not walk the products, so it is not drawn while a product is chosen.
 */

const { api, search } = vi.hoisted(() => ({ api: vi.fn(), search: { value: '' } }));
vi.mock('@/lib/api-client', () => ({ apiJson: (...a: unknown[]) => api(...a), apiFetch: vi.fn() }));
vi.mock('next/navigation', () => ({
  useSearchParams: () => new URLSearchParams(search.value),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => '/ops/returns',
}));
vi.mock('@/components/ui/Toast', () => ({ useToast: () => ({ failed: vi.fn(), done: vi.fn(), warn: vi.fn() }) }));
vi.mock('@/components/orders/OrderNotesPeek', () => ({ OrderNotesPeek: () => null }));
vi.mock('@/hooks/useMayOpen', () => ({ useMayOpen: () => () => true }));
vi.mock('@/components/scan/ScanButton', () => ({ ScanButton: () => null }));
vi.mock('@/components/ui/Confirm', () => ({
  useAsk: () => async () => null,
  useConfirm: () => async () => true,
  useTell: () => async () => undefined,
}));

import { ReturnsScreen } from './ReturnsScreen';
import { TrackingScreen } from './TrackingScreen';

const A = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const B = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const CATALOGUE = [
  { id: A, name: 'كريم الفطريات', sku: 'CR-1' },
  { id: B, name: 'زيت الأرغان', sku: 'OIL' },
];

const RETURNS_FACTS = {
  views: { pending: 3, received: 1 },
  statuses: { RETURN_REQUESTED: 0, RETURNED: 3, FAILED_DELIVERY: 0, PARTIALLY_DELIVERED: 0 },
  couriers: [],
  ages: { fresh: 3, few: 0, week: 0, old: 0 },
  noBarcode: 0,
};
const NO_TASKS = { CANCELLED: 0, CHANGED: 0, FAILED: 0, RETURNING: 0, LATE: 0, NO_BARCODE: 0, COLLECT: 0 };
const TRACKING_FACTS = { total: 0, tasks: NO_TASKS, lateCount: 0, couriers: [], regions: [], ages: { fresh: 0, few: 0, week: 0, old: 0 } };

/** The list's own questions — not the warehouses' nor the choices'. */
const listAsks = (door: string) =>
  api.mock.calls.filter((c) => typeof c[0] === 'string' && c[0].startsWith(`${door}?`)).map((c) => new URL(c[0] as string, 'http://x').searchParams);
const choicesAsked = (door: string) => api.mock.calls.filter((c) => c[0] === `${door}/products`).length;

beforeEach(() => {
  vi.clearAllMocks();
  search.value = '';
  window.history.replaceState(null, '', '/ops/returns');
  api.mockImplementation(async (url: string) => {
    if (url.endsWith('/products')) return { products: CATALOGUE };
    if (url === '/api/ops/returns/warehouses') return { placed: false };
    if (url.startsWith('/api/ops/tracking?')) {
      return { count: 0, orders: [], lateCount: 0, dialCode: '962', pagination: { total: 0, page: 1, limit: 25, totalPages: 1 }, facts: TRACKING_FACTS, applied: {}, capped: false };
    }
    return {
      count: 0,
      orders: [],
      pagination: { total: 3, page: 1, limit: 25, totalPages: 1 },
      facts: RETURNS_FACTS,
      applied: { view: 'pending' },
      mayReceiveAll: true,
    };
  });
});
afterEach(() => cleanup());

const box = () => screen.getByPlaceholderText(/ابحث بالاسم أو الرمز/) as HTMLInputElement;
const pick = async (name: string) => {
  fireEvent.focus(box());
  fireEvent.change(box(), { target: { value: name.slice(0, 4) } });
  const option = await screen.findByRole('button', { name: new RegExp(name) });
  fireEvent.mouseDown(option);
};

describe('the returns desk', () => {
  it('opens asking exactly what it asked before — no products question, no catalogue read until the box is reached for', async () => {
    render(<ReturnsScreen />);
    await screen.findByLabelText('العرض');
    expect(listAsks('/api/ops/returns')[0].has('products')).toBe(false);
    expect(choicesAsked('/api/ops/returns')).toBe(0);
    expect(screen.getByRole('group', { name: 'المنتج' })).toBeTruthy();
  });

  it('a product chosen by searching its name is ONE more question, from page one — and written into the address', async () => {
    render(<ReturnsScreen />);
    await screen.findByLabelText('العرض');
    await pick('كريم الفطريات');
    await waitFor(() => expect(listAsks('/api/ops/returns').at(-1)!.get('products')).toBe(A));
    const last = listAsks('/api/ops/returns').at(-1)!;
    expect(last.get('page')).toBe('1');
    expect(last.get('view')).toBe('pending');
    expect(new URLSearchParams(window.location.search).get('products')).toBe(A);
    expect(choicesAsked('/api/ops/returns')).toBe(1);

    // A second product: «any of them», in the order chosen.
    await pick('زيت الأرغان');
    await waitFor(() => expect(listAsks('/api/ops/returns').at(-1)!.get('products')).toBe(`${A},${B}`));
    expect(new URLSearchParams(window.location.search).get('products')).toBe(`${A},${B}`);
  });

  it('a link that carries products opens filtered, names them as chips, and hides «استلام الكل» — the ✕ takes one out', async () => {
    search.value = `products=${A},not-valid!`;
    window.history.replaceState(null, '', `/ops/returns?products=${A}`);
    render(<ReturnsScreen />);
    await screen.findByLabelText('العرض');
    expect(listAsks('/api/ops/returns')[0].get('products')).toBe(A);
    const chip = await screen.findByRole('button', { name: 'شيل «كريم الفطريات» من الفلتر' });
    expect(screen.queryByRole('button', { name: /استلام الكل/ })).toBeNull();

    fireEvent.click(chip);
    await waitFor(() => expect(listAsks('/api/ops/returns').at(-1)!.has('products')).toBe(false));
    expect(window.location.search).toBe('');
    expect(await screen.findByRole('button', { name: /استلام الكل \(3\)/ })).toBeTruthy();
  });

  it('«إعادة تعيين» counts it and takes it out — of the question and of the address', async () => {
    search.value = `products=${A}`;
    window.history.replaceState(null, '', `/ops/returns?products=${A}&keep=1`);
    render(<ReturnsScreen />);
    const reset = await screen.findByRole('button', { name: /إعادة تعيين \(1\)/ });
    fireEvent.click(reset);
    await waitFor(() => expect(listAsks('/api/ops/returns').at(-1)!.has('products')).toBe(false));
    // Every other parameter of the address stays as it was.
    expect(window.location.search).toBe('?keep=1');
  });
});

describe('the shipment follow-up', () => {
  it('reads the same parameter from its address, sends it with its other choices, and asks its OWN door for the products', async () => {
    search.value = `products=${B}`;
    window.history.replaceState(null, '', `/ops/tracking?products=${B}`);
    render(<TrackingScreen />);
    await waitFor(() => expect(listAsks('/api/ops/tracking').length).toBeGreaterThan(0));
    expect(listAsks('/api/ops/tracking')[0].get('products')).toBe(B);
    expect(await screen.findByRole('button', { name: 'شيل «زيت الأرغان» من الفلتر' })).toBeTruthy();
    expect(choicesAsked('/api/ops/tracking')).toBe(1);
    expect(choicesAsked('/api/ops/returns')).toBe(0);
  });
});
