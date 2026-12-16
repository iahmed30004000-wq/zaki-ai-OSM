// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import React from 'react';

/**
 * ═════════════════════════════════════════════════════════════════
 * DEFINITION OF DONE — S30b · the handover's payment line in a country whose money mode is SHADOW or ON.
 *  · OFF (the handover carries no `erpMode`): no request beyond the three the panel always made, no ERP select — the line is what it was;
 *  · ON: the ERP wallet select replaces the local wallet and currency selects, is required, and the payment is sent as `erpWalletId` with NO `walletId`;
 *  · SHADOW: the local wallet stays and the ERP wallet is offered beside it as optional.
 * ═════════════════════════════════════════════════════════════════
 */

const { api, user } = vi.hoisted(() => ({ api: vi.fn(), user: { current: null as unknown } }));
vi.mock('@/lib/api-client', () => ({ apiJson: (...a: unknown[]) => api(...a), apiFetch: vi.fn() }));
vi.mock('@/context/AppContext', () => ({ useApp: () => ({ currentUser: user.current }) }));

import { HandoverPanel } from './HandoverPanel';

const ST = '88888888-8888-4888-8888-888888888888';
const ALL = { id: 'u1', status: 'ACTIVE', role: 'CUSTOM', permissions: ['settlement.upload', 'settlement.review', 'settlement.approve'] };
const handover = (over: Record<string, unknown> = {}) => ({
  id: ST, reference: 'تسليم', courier: 'أبو علي', currencyCode: 'JOD', orders: 2,
  gap: { claimed: 100, received: 0, gap: -100, unconvertible: 0, needsExplanation: true },
  standing: { claimed: 100, received: 0, remaining: 100, over: 0 },
  receipts: [], table: [], ...over,
});
let open = handover();
const posted = () => api.mock.calls.filter((c) => (c[0] as string) === `/api/finance/statements/${ST}/receipts` && (c[1] as RequestInit)?.method === 'POST');

beforeEach(() => {
  vi.clearAllMocks();
  user.current = ALL;
  open = handover();
  api.mockImplementation(async (url: string, init?: RequestInit) => {
    if (url.startsWith('/api/finance/statements/manual')) return { handovers: [open] };
    if (url === '/api/finance/wallets?scope=collect') return { wallets: [{ id: 'w-jod', name: 'الصندوق', currencyCode: 'JOD' }] };
    if (url === `/api/finance/statements/${ST}/receipts` && init?.method === 'POST') return { receipt: {}, gap: {} };
    if (url === `/api/finance/statements/${ST}/receipts`) return { mode: (open as { erpMode?: string }).erpMode, wallets: [{ id: 'erpw-1', name: 'محفظة المتجر', currency: 'JOD' }] };
    throw new Error(`unexpected ${url}`);
  });
});
afterEach(cleanup);

describe('the payment line', () => {
  it('OFF: no ERP request, no ERP select, the payment carries walletId', async () => {
    render(<HandoverPanel statementId={ST} onApproved={vi.fn()} />);
    await screen.findByLabelText('المحفظة');
    expect(api.mock.calls.map((c) => c[0])).toEqual([`/api/finance/statements/manual?id=${ST}`, '/api/finance/wallets?scope=collect']);
    expect(screen.queryByLabelText(/محفظة الإدارة العامة/)).toBeNull();
    fireEvent.change(screen.getByLabelText('المحفظة'), { target: { value: 'w-jod' } });
    fireEvent.change(screen.getByLabelText('المبلغ (JOD)'), { target: { value: '100' } });
    fireEvent.click(screen.getByRole('button', { name: /سجّل الدفعة/ }));
    await waitFor(() => expect(posted()).toHaveLength(1));
    const body = JSON.parse(posted()[0][1].body as string);
    expect(body).toMatchObject({ walletId: 'w-jod', amount: 100 });
    expect(body).not.toHaveProperty('erpWalletId');
  });

  it('ON: the ERP wallet replaces the local one, is required, and the payment is sent without walletId', async () => {
    open = handover({ erpMode: 'ON' });
    render(<HandoverPanel statementId={ST} onApproved={vi.fn()} />);
    const erp = (await screen.findByLabelText('محفظة الإدارة العامة')) as HTMLSelectElement;
    expect(screen.queryByLabelText('المحفظة')).toBeNull();
    expect([...erp.options].map((o) => o.textContent)).toEqual(['اختر…', 'محفظة المتجر']);
    expect(erp.required).toBe(true);
    fireEvent.change(screen.getByLabelText('المبلغ (JOD)'), { target: { value: '100' } });
    // the store's only ERP wallet is chosen for her; clearing it shuts the button (required)
    await waitFor(() => expect(erp.value).toBe('erpw-1'));
    fireEvent.change(erp, { target: { value: '' } });
    expect((screen.getByRole('button', { name: /سجّل الدفعة/ }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(erp, { target: { value: 'erpw-1' } });
    fireEvent.click(screen.getByRole('button', { name: /سجّل الدفعة/ }));
    await waitFor(() => expect(posted()).toHaveLength(1));
    const body = JSON.parse(posted()[0][1].body as string);
    expect(body).toMatchObject({ erpWalletId: 'erpw-1', amount: 100 });
    expect(body).not.toHaveProperty('walletId');
  });

  it('SHADOW: the local wallet stays and the ERP wallet is an optional second choice', async () => {
    open = handover({ erpMode: 'SHADOW' });
    render(<HandoverPanel statementId={ST} onApproved={vi.fn()} />);
    const erp = (await screen.findByLabelText('محفظة الإدارة العامة (اختياري)')) as HTMLSelectElement;
    expect(erp.required).toBe(false);
    fireEvent.change(screen.getByLabelText('المحفظة'), { target: { value: 'w-jod' } });
    fireEvent.change(erp, { target: { value: 'erpw-1' } });
    fireEvent.change(screen.getByLabelText('المبلغ (JOD)'), { target: { value: '40' } });
    fireEvent.click(screen.getByRole('button', { name: /سجّل الدفعة/ }));
    await waitFor(() => expect(posted()).toHaveLength(1));
    expect(JSON.parse(posted()[0][1].body as string)).toMatchObject({ walletId: 'w-jod', erpWalletId: 'erpw-1', amount: 40 });
  });
});
