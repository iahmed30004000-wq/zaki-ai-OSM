// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import React from 'react';

/**
 * ═══════════════════════════════════════════════════════════════════════
 * F-19 · A-054 — «أقرّ بالتنبيه وأتابع» GOES WITH THE SELECTION.
 *
 * A reload of «إنشاء شحنة» cleared the selection and never the ticks, and the door takes the tick for ANY soft warning of the
 * order (`acknowledgedOrderIds`). So a tick given to one warning passed a different one that appeared with the reload. Now the
 * reload clears the ticks where it clears the selection:
 *
 *   · the warning changes while the box is ticked → after the reload the box is unticked;
 *   · and the press then sends no acknowledgement for that order — the new warning was not read.
 * ═══════════════════════════════════════════════════════════════════════
 */

const { apiJson, user } = vi.hoisted(() => ({ apiJson: vi.fn(), user: { current: null as unknown } }));

vi.mock('@/lib/api-client', () => ({ apiJson: (...a: unknown[]) => apiJson(...a), apiFetch: vi.fn() }));
vi.mock('next/navigation', () => ({ usePathname: () => '/ops/shipments/new', useRouter: () => ({ push: vi.fn() }) }));
vi.mock('@/components/ui/Toast', () => ({ useToast: () => ({ failed: vi.fn(), done: vi.fn() }) }));
vi.mock('@/components/ui/Confirm', () => ({
  useConfirm: () => vi.fn(async () => true),
  useAsk: () => vi.fn(async () => null),
  useTell: () => vi.fn(),
}));
vi.mock('@/context/AppContext', () => ({ useApp: () => ({ currentUser: user.current }) }));
vi.mock('@/hooks/useMayOpen', () => ({ useMayOpen: () => () => true }));
vi.mock('@/components/orders/CustomerHistory', () => ({ CustomerHistoryButton: () => null }));
vi.mock('@/components/screens/confirmation/ActionDialogs', () => ({ RejectDialog: () => null }));
vi.mock('@/components/ops/DelayShipmentDialog', () => ({ DelayShipmentDialog: () => null }));

import { ShipmentsNewScreen } from './ShipmentsNewScreen';

const WAIT = { timeout: 8000 };
vi.setConfig({ testTimeout: 15000 });

const SHIPPER = { id: 'u2', status: 'ACTIVE', role: 'MANAGER', permissions: ['ops.ship'] };
const FIRST = 'للزبون مرتجع قريب';
const SECOND = 'للزبون شحنة سابقة لسا بالطريق';

const row = (warning: { code: string; message: string }) => ({
  id: '1', orderNumber: 'SY-2026-0002', merchantRef: null,
  customer: { id: 'c1', fullName: 'سامر خليل', phone: '0790000000', city: 'دمشق' },
  previousOrders: 0, region: { id: 'r1', name: 'دمشق' },
  items: [{ productName: 'منتج', quantity: 1, freeQuantity: 0 }],
  cod: { subtotal: 20, discount: 0, deliveryFee: 0, cod: 20, currency: 'SYP', feeSource: 'region' },
  shipHoldUntil: null, standDownBlocked: null, shipHoldReason: null,
  blocks: [{ ...warning, hard: false }], selectable: true, hardBlocked: false,
});

let current: ReturnType<typeof row>;

beforeEach(() => {
  vi.clearAllMocks();
  user.current = SHIPPER;
  current = row({ code: 'RECENT_RETURN', message: FIRST });
  apiJson.mockImplementation(async (url: string, init?: RequestInit) => {
    if (init?.method === 'POST') return { batch: { id: 'b1', batchNumber: 'B-1' }, shipped: 1, exceptions: [] };
    if (url.includes('/api/ops/shipments')) return { orders: [current], heldCount: 0 };
    return { providers: [{ id: 'p1', name: 'شركة الشحن أ' }], regions: [{ id: 'r1', name: 'دمشق' }] };
  });
});
afterEach(cleanup);

const ticks = () => screen.getAllByRole('checkbox', { name: 'أقرّ بالتنبيه وأتابع' }) as HTMLInputElement[];

describe('the warning changes while the box is ticked', () => {
  it('→ unticked after the reload, and the press acknowledges nothing for that order', async () => {
    render(<ShipmentsNewScreen />);
    await waitFor(() => expect(screen.queryAllByText(new RegExp(FIRST)).length).toBeGreaterThan(0), WAIT);
    fireEvent.click(ticks()[0]);
    await waitFor(() => expect(ticks().every((t) => t.checked)).toBe(true));

    // Another warning on the same order; the list is read again (a filter changed).
    current = row({ code: 'PREVIOUS_SHIPMENT_IN_TRANSIT', message: SECOND });
    fireEvent.change(screen.getByLabelText(/شركة الشحن/), { target: { value: 'p1' } });
    await waitFor(() => expect(screen.queryAllByText(new RegExp(SECOND)).length).toBeGreaterThan(0), WAIT);

    expect(ticks().some((t) => t.checked)).toBe(false);

    fireEvent.click(document.querySelector('thead input[type="checkbox"]') as HTMLInputElement);
    await act(async () => {
      fireEvent.click(screen.getAllByText(/إنشاء شحنة \(/)[0]);
    });
    const post = await waitFor(() => {
      const c = apiJson.mock.calls.find((x) => (x[1] as RequestInit | undefined)?.method === 'POST');
      expect(c).toBeTruthy();
      return c!;
    });
    const body = JSON.parse(String((post[1] as RequestInit).body));
    expect(body.orderIds).toEqual(['1']);
    expect(body.acknowledgedOrderIds).toEqual([]);
  });
});
