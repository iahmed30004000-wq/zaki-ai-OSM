// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import React from 'react';

/**
 * «اعتماد الكشف بلا إيصال» ON THE SCREEN (the owner's order of 2/1/2027). The list says `receiptsOptional` only when the company's switch, the link and a SHADOW/ON country
 * agree. Then: no «إيصال استلام» button (the ERP records how the money came), «مطابقة» and «اعتماد» are not held back for a missing receipt, and the approval button's sentence is the
 * gate's own. Without the key — today's way — nothing changes: the receipt button is there and the matching waits for it.
 */
const { api, optional } = vi.hoisted(() => ({ api: vi.fn(), optional: { current: false } }));
vi.mock('@/lib/api-client', () => ({ apiJson: (...a: unknown[]) => api(...a), apiFetch: vi.fn() }));
vi.mock('next/navigation', () => ({ usePathname: () => '/finance/collection', useRouter: () => ({ push: vi.fn(), replace: vi.fn() }), useSearchParams: () => new URLSearchParams() }));
vi.mock('@/context/AppContext', () => ({
  useApp: () => ({ currentUser: { id: 'u1', status: 'ACTIVE', role: 'ACCOUNTANT', permissions: ['settlement.review', 'settlement.upload', 'settlement.approve'] } }),
}));
vi.mock('@/components/ui/NextStep', () => ({ NextStepButton: () => null }));
vi.mock('@/components/ui/Confirm', () => ({ useConfirm: () => async () => true, useAsk: () => async () => null }));

import { CollectionScreen } from './CollectionScreen';

// A statement with NO receipt, matched once (3 match rows), with a gap that would need an explanation if a receipt were typed.
const row = () => ({
  id: 's1', reference: 'ST-1', fileName: 'x.xlsx', status: 'MATCHED', approvedAt: null, currencyCode: 'JOD', totalAmount: 35,
  createdAt: '2026-12-28T00:00:00Z', periodFrom: null, periodTo: null,
  counts: { lines: 3, receipts: 0, matches: 3, openLines: 0 }, receipts: [],
  gap: { claimed: 35, received: 0, gap: 35, needsExplanation: true, explained: false, unconvertible: 0 },
  ...(optional.current ? { erpMode: 'SHADOW', receiptsOptional: true } : {}),
});

beforeEach(() => {
  vi.clearAllMocks();
  optional.current = false;
  api.mockImplementation(async (url: string) => {
    if (String(url).split('?')[0] === '/api/finance/statements') return { statements: [row()] };
    if (String(url).startsWith('/api/ops/references')) return { providers: [] };
    if (String(url).startsWith('/api/finance/wallets')) return { wallets: [] };
    return {};
  });
});
afterEach(cleanup);

const rowOf = async () => (await screen.findAllByText('ST-1'))[0].closest('tr') as HTMLElement;

describe('today’s way (no `receiptsOptional` from the list)', () => {
  it('the receipt button is there, the matching waits for the receipt, and the approval is grey with the gate’s sentence', async () => {
    render(<CollectionScreen />);
    const tr = await rowOf();
    expect(within(tr).getByRole('button', { name: 'إيصال استلام' })).toBeTruthy();
    expect((within(tr).getByRole('button', { name: 'مطابقة' }) as HTMLButtonElement).disabled).toBe(true);
    expect((within(tr).getByRole('button', { name: /اعتماد/ }) as HTMLButtonElement).disabled).toBe(true);
  });
});

describe('with the ERP taking the receipt', () => {
  it('no receipt button; the matching is not held for a receipt; the approval is open (the gap needs no explanation: nothing was received here)', async () => {
    optional.current = true;
    render(<CollectionScreen />);
    const tr = await rowOf();
    expect(within(tr).queryByRole('button', { name: 'إيصال استلام' })).toBeNull();
    expect((within(tr).getByRole('button', { name: 'مطابقة' }) as HTMLButtonElement).disabled).toBe(false);
    expect((within(tr).getByRole('button', { name: /اعتماد/ }) as HTMLButtonElement).disabled).toBe(false);
  });
});
