// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, waitFor } from '@testing-library/react';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

/**
 * AU-F02-1 — the frame between «the order asked for changed» and «the read started» was an EMPTY window (`return null`). The waiting spinner
 * is drawn there too. Display only: the read, the save and the order's own data are untouched (a failed read still shows its error).
 */
const { apiFetch, apiJson } = vi.hoisted(() => ({ apiFetch: vi.fn(), apiJson: vi.fn() }));
vi.mock('@/lib/api-client', () => ({ apiFetch: (...a: unknown[]) => apiFetch(...a), apiJson: (...a: unknown[]) => apiJson(...a) }));
vi.mock('@/context/AppContext', () => ({
  useApp: () => ({ locale: 'ar', t: {}, currentUser: { id: 'u1', role: 'CONFIRMATION_AGENT', permissions: ['orders.view'], status: 'ACTIVE' } }),
}));
vi.mock('@/hooks/useOrderOwnership', () => ({ useOrderOwnership: () => ({ claim: vi.fn(), release: vi.fn(), busy: false, error: null }) }));
vi.mock('@/components/orders/useOrderPatch', () => ({ useOrderPatch: () => ({ patch: vi.fn(), saving: false }) }));
vi.mock('@/components/orders/OrderResponsibility', () => ({ OrderResponsibility: () => null }));
vi.mock('@/components/orders/CustomerCard', () => ({ CustomerCard: () => null }));
vi.mock('@/components/orders/OrderLinesCard', () => ({ OrderLinesCard: () => null }));
vi.mock('@/components/orders/ConfirmationActions', () => ({ ConfirmationActions: () => null }));
vi.mock('@/components/orders/ShapeRiskPanel', () => ({ ShapeRiskPanel: () => null }));
vi.mock('@/components/orders/ShippingSection', () => ({ ShippingSection: () => null }));
vi.mock('@/components/orders/OrderStages', () => ({ OrderStages: () => null }));
vi.mock('@/components/orders/OrderNotes', () => ({ OrderNotes: () => null }));
vi.mock('@/components/orders/OrderStateBadge', () => ({ OrderStateBadge: () => null }));
vi.mock('@/components/orders/CustomerHistory', () => ({ CustomerHistoryModal: () => null }));
vi.mock('@/components/screens/confirmation/ActionDialogs', () => ({ ChangeRequestDialog: () => null }));
vi.mock('@/components/orders/raiseChangeRequest', () => ({ raiseChangeRequest: vi.fn() }));

vi.mock('@/components/ui/Modal', () => ({ Modal: ({ children, isOpen }: { children: React.ReactNode; isOpen: boolean }) => (isOpen ? <div>{children}</div> : null) }));

import { OrderDetailModal } from '@/components/orders/OrderDetailModal';

const order = (id: string) => ({
  id, orderNumber: `ORD-${id}`, version: 1, createdAt: '2026-10-15T06:00:00.000Z', source: 'Manual', status: 'NEW', confirmationStatus: 'NEW',
  customer: { id: `cu-${id}`, fullName: 'زبون تجريبي', phone: '0790000001', city: 'عمّان' }, items: [], addOns: [], totalAmount: 20,
});
const spinner = () => document.querySelector('.animate-spin');

beforeEach(() => {
  vi.clearAllMocks();
  apiFetch.mockImplementation(async (url: string) => ({
    ok: true,
    json: async () => ({ order: order(String(url).includes('/api/orders/o2') ? 'o2' : 'o1'), currency: 'JOD', cod: null, previousOrderId: null, nextOrderId: null }),
  }));
  apiJson.mockResolvedValue({ events: [], channels: [] });
});
afterEach(cleanup);

describe('the order window while an order is on its way', () => {
  it('the very first frame — an order asked for, nothing read yet, no effect run — is the spinner, not an empty window', () => {
    // Effects do not run in a static render, which is exactly the frame before the read starts.
    const html = renderToStaticMarkup(<OrderDetailModal orderId="o1" isOpen onClose={() => {}} onRefresh={() => {}} />);
    expect(html).toContain('animate-spin');
  });

  it('an answer that is not the order asked for ends in the error panel, not in a spinner that never ends', async () => {
    apiFetch.mockImplementation(async () => ({ ok: true, json: async () => ({ currency: 'JOD', cod: null }) }));
    render(<OrderDetailModal orderId="o1" isOpen onClose={() => {}} onRefresh={() => {}} />);
    await waitFor(() => expect(document.body.textContent).toContain('تعذّر تحميل الطلب'));
    expect(spinner()).toBeNull();
  });

  it('a failed read ends in its error, with no spinner', async () => {
    apiFetch.mockImplementation(async () => ({ ok: false, status: 404, json: async () => ({ errorAr: 'الطلب مش موجود' }) }));
    render(<OrderDetailModal orderId="o1" isOpen onClose={() => {}} onRefresh={() => {}} />);
    await waitFor(() => expect(document.body.textContent).toContain('الطلب مش موجود'));
    expect(spinner()).toBeNull();
  });

  it('a closed window with an order id draws nothing', () => {
    const html = renderToStaticMarkup(<OrderDetailModal orderId="o1" isOpen={false} onClose={() => {}} onRefresh={() => {}} />);
    expect(html).not.toContain('animate-spin');
  });

  it('a window with no order asked for still draws nothing', () => {
    const { container } = render(<OrderDetailModal orderId={null as unknown as string} isOpen onClose={() => {}} onRefresh={() => {}} />);
    expect(spinner()).toBeNull();
    expect(container.textContent).toBe('');
  });
});
