// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import React from 'react';

/**
 * «تسليم جزئي» ON A LINE WITH A DIFFERENCE, WHATEVER THE ORDER'S STATE (the owner, 26/12 — stage A). On the road · «مسلَّم» keep the card's own button; an
 * order that is already «تسليم جزئي» or «مرتجع» (no receipt counted yet) draws the same word and opens the forced door's dialog (kind PARTIAL, the delivered
 * part recorded and the rest left for the returns desk); a return the warehouse COUNTED says so instead of a dash. Rendered, not only read from the source.
 */
const { api } = vi.hoisted(() => ({ api: vi.fn() }));
vi.mock('@/lib/api-client', () => ({ apiJson: (...a: unknown[]) => api(...a), apiFetch: vi.fn() }));
vi.mock('next/navigation', () => ({
  usePathname: () => '/finance/matching',
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock('@/context/AppContext', () => ({
  useApp: () => ({
    currentUser: { id: 'u1', status: 'ACTIVE', role: 'ACCOUNTANT', permissions: ['settlement.review', 'ops.deliver', 'ops.undo_delivery'] },
  }),
}));
vi.mock('@/components/ui/NextStep', () => ({ NextStepButton: () => null }));
vi.mock('@/components/ui/Confirm', () => ({ useConfirm: () => async () => true, useAsk: () => async () => null }));
vi.mock('@/components/screens/finance/DifferencesByPerson', () => ({ DifferencesByPerson: () => null }));
vi.mock('@/components/screens/finance/ManualMatching', () => ({ ManualMatching: () => null }));
vi.mock('@/components/orders/OrderNotesPeek', () => ({ OrderNotesPeek: () => null }));

import { MatchingScreen } from './MatchingScreen';

const base = {
  matchedBy: null, expectedFee: null, statementFee: null, feeDifference: null, resolution: null, resolutionNote: null,
  courierWord: null, orderOutcome: null, followUp: null, expectedAmount: 20, difference: -2, note: null, result: 'MISMATCHED', statementAmount: 18,
};
const line = (ref: string) => ({ merchantRef: ref, barcode: null, amount: 18, status: null, rawRow: null });
const order = (id: string, ref: string, shippingStatus: string, returnReceipt: { receivedQty: number } | null = null) => ({
  id, orderNumber: `ORD-${id}`, merchantRef: ref, shippingStatus, returnReceipt,
});
const matches = [
  { ...base, id: 'm1', orderId: 'o1', order: order('o1', 'REF-SHIPPED', 'SHIPPED'), statementLine: line('REF-SHIPPED') },
  { ...base, id: 'm2', orderId: 'o2', order: order('o2', 'REF-DELIVERED', 'DELIVERED'), statementLine: line('REF-DELIVERED') },
  { ...base, id: 'm3', orderId: 'o3', order: order('o3', 'REF-PARTIAL', 'PARTIALLY_DELIVERED'), statementLine: line('REF-PARTIAL') },
  { ...base, id: 'm4', orderId: 'o4', order: order('o4', 'REF-RETURNED', 'RETURNED'), statementLine: line('REF-RETURNED') },
  { ...base, id: 'm5', orderId: 'o5', order: order('o5', 'REF-COUNTED', 'RETURNED', { receivedQty: 2 }), statementLine: line('REF-COUNTED') },
];
const statementRow = {
  id: 's1', reference: 'ST-1', fileName: 'x.xlsx', status: 'MATCHED', approvedAt: null, currencyCode: 'JOD', totalAmount: 90,
  createdAt: '2026-12-15T00:00:00Z', periodFrom: null, periodTo: null, counts: { lines: 5, receipts: 0, matches: 5, openLines: 5 }, receipts: [],
  gap: { claimed: 90, received: 0, gap: 90, needsExplanation: false, explained: false, unconvertible: 0 },
};
const preview = {
  order: { id: 'o3', orderNumber: 'ORD-o3', merchantRef: 'REF-PARTIAL', shippingStatus: 'PARTIALLY_DELIVERED' },
  lines: [{ id: 'i1', productName: 'قطعة', shipped: 2, delivered: 1 }],
  defaultFee: 3, feeFrom: 'FEE_TABLE', maxFee: 25, moneyRecorded: false, matchingClosed: false, undoKeyMissing: null,
};

beforeEach(() => {
  vi.clearAllMocks();
  api.mockImplementation(async (url: string) => {
    const path = String(url).split('?')[0];
    if (path === '/api/finance/statements') return { statements: [statementRow] };
    if (url === '/api/finance/statements/s1') return { statement: { matches } };
    if (path === '/api/finance/matching/force-outcome') return preview;
    if (url.startsWith('/api/ops/references')) return { providers: [] };
    return {};
  });
});
afterEach(cleanup);

const openEveryCard = async () => {
  await screen.findAllByText('REF-PARTIAL');
  for (const b of Array.from(document.querySelectorAll('[aria-expanded="false"]'))) fireEvent.click(b);
};
const rowOf = (text: string) => {
  const tr = screen.getAllByText(text)[0].closest('tr') as HTMLElement;
  return (tr.nextElementSibling?.matches('[data-rows-stacked]') ? tr.nextElementSibling : tr) as HTMLElement;
};
const PLAIN = { name: 'تسليم جزئي' };

describe('the «تسليم جزئي» column on a line with a difference', () => {
  it('an order on the road and one recorded «مسلَّم» keep the card’s own button; a partial and a return (no receipt) get the same word', async () => {
    render(<MatchingScreen queuesStartOpen />);
    await openEveryCard();
    for (const ref of ['REF-SHIPPED', 'REF-DELIVERED', 'REF-PARTIAL', 'REF-RETURNED']) {
      expect(within(rowOf(ref)).getByRole('button', PLAIN), ref).toBeTruthy();
    }
  });

  it('a return the warehouse already counted says so, and offers no button of this name', async () => {
    render(<MatchingScreen queuesStartOpen />);
    await openEveryCard();
    const row = rowOf('REF-COUNTED');
    expect(within(row).queryByRole('button', PLAIN)).toBeNull();
    expect(within(row).getByText('استلام المرتجع معدود — ما بنقدر نغيّره من هون')).toBeTruthy();
  });

  it('on a partial order the button opens the forced door’s dialog and records the pieces through it (kind PARTIAL)', async () => {
    render(<MatchingScreen queuesStartOpen />);
    await openEveryCard();
    fireEvent.click(within(rowOf('REF-PARTIAL')).getByRole('button', PLAIN));
    await screen.findByLabelText('القطع المسلَّمة من قطعة');
    fireEvent.change(screen.getByLabelText('القطع المسلَّمة من قطعة'), { target: { value: '1' } });
    fireEvent.change(screen.getByLabelText(/المبلغ المستلم/), { target: { value: '9' } });
    fireEvent.change(screen.getByPlaceholderText(/استلم قطعتين/), { target: { value: 'العميل استلم قطعة ورجّع وحدة' } });
    api.mockClear();
    api.mockResolvedValue({ message: 'تم', moneyKept: false });
    fireEvent.click(screen.getByRole('button', { name: 'سجّل التسليم الجزئي' }));
    await waitFor(() => expect(api.mock.calls.some((c) => (c[1] as RequestInit | undefined)?.method === 'POST')).toBe(true));
    const post = api.mock.calls.find((c) => (c[1] as RequestInit | undefined)?.method === 'POST')!;
    expect(post[0]).toBe('/api/finance/matching/force-outcome');
    expect(JSON.parse((post[1] as { body: string }).body)).toMatchObject({ statementId: 's1', orderId: 'o3', kind: 'PARTIAL', receivedAmount: 9, lines: [{ itemId: 'i1', deliveredQty: 1 }] });
  });
});
