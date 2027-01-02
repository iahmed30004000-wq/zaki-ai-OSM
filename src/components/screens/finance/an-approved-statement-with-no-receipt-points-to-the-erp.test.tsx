// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import React from 'react';

/**
 * The statements screen, read only on the money (the owner's order of 2/1/2027): an APPROVED statement that carries no receipt of ours says where the receipt is — «الاستلام بيتسجّل بالإدارة العامة» —
 * with a link when the list sent the ERP's address. Nothing is summed, no wallet is named. An open statement, or one with a receipt, is drawn as before.
 */
const { api, row } = vi.hoisted(() => ({ api: vi.fn(), row: { current: {} as Record<string, unknown> } }));
vi.mock('@/lib/api-client', () => ({ apiJson: (...a: unknown[]) => api(...a), apiFetch: vi.fn() }));
vi.mock('next/navigation', () => ({ usePathname: () => '/finance/collection', useRouter: () => ({ push: vi.fn(), replace: vi.fn() }), useSearchParams: () => new URLSearchParams() }));
vi.mock('@/context/AppContext', () => ({
  useApp: () => ({ currentUser: { id: 'u1', status: 'ACTIVE', role: 'ACCOUNTANT', permissions: ['settlement.review', 'settlement.upload', 'settlement.approve'] } }),
}));
vi.mock('@/components/ui/NextStep', () => ({ NextStepButton: () => null }));
vi.mock('@/components/ui/Confirm', () => ({ useConfirm: () => async () => true, useAsk: () => async () => null }));

import { CollectionScreen } from './CollectionScreen';

const base = () => ({
  id: 's1', reference: 'ST-1', fileName: 'x.xlsx', status: 'APPROVED', approvedAt: '2027-01-02T10:00:00Z', matchingClosedAt: '2027-01-02T10:00:00Z', currencyCode: 'JOD', totalAmount: 35,
  createdAt: '2027-01-01T00:00:00Z', periodFrom: null, periodTo: null,
  counts: { lines: 3, receipts: 0, matches: 3, openLines: 0 }, receipts: [],
  gap: { claimed: 35, received: 0, gap: 35, needsExplanation: false, explained: false, unconvertible: 0 },
});

beforeEach(() => {
  vi.clearAllMocks();
  api.mockImplementation(async (url: string) => {
    if (String(url).split('?')[0] === '/api/finance/statements') return { statements: [row.current] };
    if (String(url).startsWith('/api/ops/references')) return { providers: [] };
    if (String(url).startsWith('/api/finance/wallets')) return { wallets: [] };
    return {};
  });
});
afterEach(cleanup);

describe('approved with no receipt of ours', () => {
  it('says the receipt is recorded at the ERP and links to it (new tab, no opener)', async () => {
    row.current = { ...base(), erpMode: 'SHADOW', erpUrl: 'https://erp.example.test' };
    render(<CollectionScreen />);
    await screen.findAllByText(/الاستلام بيتسجّل بالإدارة العامة/);
    const link = screen.getAllByRole('link', { name: 'افتحها' })[0] as HTMLAnchorElement;
    expect(link.getAttribute('href')).toBe('https://erp.example.test');
    expect(link.getAttribute('target')).toBe('_blank');
    expect(link.getAttribute('rel')).toContain('noopener');
  });

  it('with no address set it still says where, and draws no link', async () => {
    row.current = { ...base(), erpMode: 'ON' };
    render(<CollectionScreen />);
    await screen.findAllByText(/الاستلام بيتسجّل بالإدارة العامة/);
    expect(screen.queryByRole('link', { name: 'افتحها' })).toBeNull();
  });

  it('a country with the link OFF (no erpMode) is drawn as before — a dash', async () => {
    row.current = base();
    render(<CollectionScreen />);
    await screen.findAllByText('ST-1');
    expect(screen.queryByText(/الاستلام بيتسجّل بالإدارة العامة/)).toBeNull();
  });
});
