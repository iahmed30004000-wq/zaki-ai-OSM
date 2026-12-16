// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import React from 'react';

/**
 * «رفض عند الاستلام» / «تسليم جزئي» — ALWAYS THERE (the owner, 15/12 22:16). Drawn on every card whose lines are THIS statement's orders:
 * «مطابق» (the company's figure equals ours, yet the parcel came back), «فرق في المبلغ» and «مستبعدة — مرتجع أو مؤجل» — rendered, not
 * only read from the source. A line with no order draws «—». And a delivery already recorded, for somebody without the undo key, is said
 * in the dialog BEFORE she types a reason: the door would refuse the press (`UNDO_FORBIDDEN`), so the press is grey.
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
    currentUser: { id: 'u1', status: 'ACTIVE', role: 'ACCOUNTANT', permissions: ['settlement.review', 'ops.deliver'] },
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
  courierWord: null, orderOutcome: null, followUp: null, expectedAmount: null, difference: null, orderId: null, note: null,
};
const line = (ref: string, amount: number) => ({ merchantRef: ref, barcode: null, amount, status: null, rawRow: null });
const order = (id: string, ref: string, shippingStatus: string) => ({ id, orderNumber: `ORD-${id}`, merchantRef: ref, shippingStatus });
const matches = [
  { ...base, id: 'm-ok', result: 'MATCHED', expectedAmount: 20, statementAmount: 20, difference: 0, orderId: 'o1', order: order('o1', 'REF-MATCHED', 'DELIVERED'), statementLine: line('REF-MATCHED', 20) },
  { ...base, id: 'm-dif', result: 'MISMATCHED', expectedAmount: 20, statementAmount: 18, difference: -2, orderId: 'o2', order: order('o2', 'REF-DIF', 'DELIVERED'), statementLine: line('REF-DIF', 18) },
  { ...base, id: 'm-ex', result: 'EXCLUDED', statementAmount: 0, orderId: 'o3', order: order('o3', 'REF-EXCLUDED', 'RETURN_REQUESTED'), statementLine: line('REF-EXCLUDED', 0) },
  { ...base, id: 'm-stray', result: 'MISSING_IN_SYSTEM', statementAmount: 7, order: null, statementLine: { merchantRef: null, barcode: 'BC-STRAY', amount: 7, status: null, rawRow: null } },
];
const statementRow = {
  id: 's1', reference: 'ST-1', fileName: 'x.xlsx', status: 'MATCHED', approvedAt: null, currencyCode: 'JOD', totalAmount: 45,
  createdAt: '2026-12-15T00:00:00Z', periodFrom: null, periodTo: null, counts: { lines: 4, receipts: 0, matches: 4, openLines: 2 }, receipts: [],
  gap: { claimed: 45, received: 0, gap: 45, needsExplanation: false, explained: false, unconvertible: 0 },
};
const preview = (undoKeyMissing: string | null) => ({
  order: { id: 'o1', orderNumber: 'ORD-o1', merchantRef: 'REF-MATCHED', shippingStatus: 'DELIVERED' },
  lines: [{ id: 'i1', productName: 'قطعة', shipped: 2, delivered: 2 }],
  defaultFee: 3, feeFrom: 'FEE_TABLE', maxFee: 25, moneyRecorded: false, matchingClosed: false, undoKeyMissing,
});
const UNDO = 'تغيير تسليم مسجَّل بحاجة لمفتاح «التراجع عن التسليم» كمان.';
let undoMissing: string | null = UNDO;

beforeEach(() => {
  vi.clearAllMocks();
  undoMissing = UNDO;
  api.mockImplementation(async (url: string) => {
    const path = String(url).split('?')[0];
    if (path === '/api/finance/statements') return { statements: [statementRow] };
    if (url === '/api/finance/statements/s1') return { statement: { matches } };
    if (path === '/api/finance/matching/force-outcome') return preview(undoMissing);
    if (url.startsWith('/api/ops/references')) return { providers: [] };
    return {};
  });
});
afterEach(cleanup);

// «مطابق» starts folded whatever `queuesStartOpen` says: open every card that is still folded.
const openEveryCard = async () => {
  await screen.findAllByText('مستبعدة — مرتجع أو مؤجل');
  for (const b of Array.from(document.querySelectorAll('[aria-expanded="false"]'))) fireEvent.click(b);
  await screen.findAllByText('REF-MATCHED');
};

// The actions of a line sit in the line UNDER it (the table fits its width).
const rowOf = (text: string) => {
  const tr = screen.getAllByText(text)[0].closest('tr') as HTMLElement;
  return (tr.nextElementSibling?.matches('[data-rows-stacked]') ? tr.nextElementSibling : tr) as HTMLElement;
};

describe('the forced pair on every card of this statement’s orders', () => {
  it('«مطابق», «فرق في المبلغ» and «مستبعدة» each draw «رفض عند الاستلام» and «تسليم جزئي (بالقوة)»; the line with no order does not', async () => {
    render(<MatchingScreen queuesStartOpen />);
    await openEveryCard();
    for (const ref of ['REF-MATCHED', 'REF-DIF', 'REF-EXCLUDED']) {
      const row = rowOf(ref);
      expect(within(row).getByRole('button', { name: 'رفض عند الاستلام' }), ref).toBeTruthy();
      expect(within(row).getByRole('button', { name: 'تسليم جزئي (بالقوة)' }), ref).toBeTruthy();
    }
    expect(within(rowOf('BC-STRAY')).queryByRole('button', { name: 'رفض عند الاستلام' })).toBeNull();
  });

  it('a recorded delivery, for somebody without the undo key: the dialog says so before any reason, and the press is grey', async () => {
    render(<MatchingScreen queuesStartOpen />);
    await openEveryCard();
    fireEvent.click(within(rowOf('REF-MATCHED')).getByRole('button', { name: 'رفض عند الاستلام' }));
    expect(await screen.findByText(UNDO)).toBeTruthy();
    expect(screen.queryByText('السبب (مطلوب)')).toBeNull();
    expect((screen.getByRole('button', { name: 'سجّل الرفض' }) as HTMLButtonElement).disabled).toBe(true);
    expect(api.mock.calls.some((c) => (c[1] as RequestInit | undefined)?.method === 'POST')).toBe(false);
  });

  it('with the key (no sentence from the door) the same dialog asks the fee and the reason as before', async () => {
    undoMissing = null;
    render(<MatchingScreen queuesStartOpen />);
    await openEveryCard();
    fireEvent.click(within(rowOf('REF-MATCHED')).getByRole('button', { name: 'رفض عند الاستلام' }));
    await waitFor(() => expect(screen.getByText('السبب (مطلوب)')).toBeTruthy());
    expect(screen.queryByText(UNDO)).toBeNull();
  });
});
