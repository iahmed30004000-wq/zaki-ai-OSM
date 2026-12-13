// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import React from 'react';

/**
 * ═══════════════════════════════════════════════════════════════════════
 * DEFINITION OF DONE — THE MATCHING CARDS (the owner, 13/12, fix 1 of four)
 *
 *  What must work
 *   1. Each card stands apart: a heavier divider and every other card on the surface token (`Rows` `striped`).
 *   2. An answered card folds to ONE LINE — order number · what was answered · the company's figure — and a tap opens it again
 *      (its answer, «غيّر البتّ» and the note are all there), a second tap folds it.
 *   3. THE LIST KEEPS ITS PLACE: an answer reloads the statement, and the rows are swapped in place — no spinner, nothing unmounted,
 *      so the scroll position and what she opened survive. Only choosing ANOTHER statement starts from nothing.
 *   4. Up / down arrows carry her to the previous / next card still OPEN (unanswered); none for a closed statement or when nothing is
 *      open; they move the page only when pressed.
 *
 *  Tests: this file + `rows-striped-and-folded.test.tsx` (the kit). Both fail on main (no fold, no arrows, a spinner on every reload).
 *  Edge cases: the last open card (next does nothing) · the first (previous does nothing) · a row answered while she is on it ·
 *  a different statement (the list does start empty) · phone and desk draw the same fold.
 *  Blockers: none — display only; no door, no figure, no migration. Kit components only (`Rows`, `Button`, `Money`).
 * ═══════════════════════════════════════════════════════════════════════
 */
const { api, phone } = vi.hoisted(() => ({ api: vi.fn(), phone: { value: false } }));
vi.mock('@/lib/api-client', () => ({ apiJson: (...a: unknown[]) => api(...a), apiFetch: vi.fn() }));
vi.mock('@/hooks/useIsPhone', () => ({ useIsPhone: () => phone.value }));
vi.mock('next/navigation', () => ({
  usePathname: () => '/finance/matching',
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock('@/context/AppContext', () => ({
  useApp: () => ({ currentUser: { id: 'u1', status: 'ACTIVE', role: 'ACCOUNTANT', permissions: ['settlement.review', 'settlement.view'] } }),
}));
vi.mock('@/hooks/useMayOpen', () => ({ useMayOpen: () => () => true }));
vi.mock('@/components/ui/NextStep', () => ({ NextStepButton: () => null }));
vi.mock('@/components/screens/finance/ManualMatching', () => ({ ManualMatching: () => null }));
vi.mock('@/components/orders/OrderNotesPeek', () => ({ OrderNotesPeek: () => null }));

import { MatchingScreen } from './MatchingScreen';

const OK = { allowed: true, why: null };
const word = { phrase: 'تم إرجاعها', outcome: 'RETURNED', known: true, label: 'تقول الشركة: رجع' };
const lineOf = (n: number) => ({
  merchantRef: `2000${n}`, barcode: `B${String(n).padStart(6, '0')}`, amount: '10.75', collected: '10.75', fee: '0', status: 'تم إرجاعها',
  rawRow: `B${n}`, receiverName: `زبون ${n}`, receiverPhone: `09000000${n}`, receiverAddress: `شارع ${n}`, receiverCity: 'حماة', receiverArea: 'حماة',
});
const mismatch = (n: number, over: Record<string, unknown> = {}) => ({
  id: `d${n}`, result: 'MISMATCHED', matchedBy: 'MERCHANT_REF', statementAmount: '10.75', expectedAmount: '12.5', difference: '-1.75',
  expectedFee: null, statementFee: null, feeDifference: null, resolution: null, resolutionKind: null, resolutionNote: null, note: null,
  orderOutcome: null, followUp: null, claim: null, decisions: { ACCEPTED_COURIER: OK, OURS_STANDS: OK, UNDER_REVIEW: OK },
  wordGroup: 'MEANS:RETURNED', courierWord: word, statementLine: lineOf(n),
  order: { id: `o${n}`, orderNumber: `ORD-${n}`, merchantRef: null, shippingStatus: 'DELIVERED' },
  ...over,
});
const answered = (n: number, resolution = 'ACCEPTED_COURIER', note = 'اتفقنا مع الشركة') => mismatch(n, { resolution, resolutionNote: note });

const MISMATCH = 'فرق في المبلغ';
let rows: Record<string, unknown>[];
let approvedAt: string | null;
let reloadGate: Promise<void> | null;
let scrolled: string[];

beforeEach(() => {
  vi.clearAllMocks();
  phone.value = false;
  approvedAt = null;
  reloadGate = null;
  scrolled = [];
  rows = [mismatch(1), answered(2), mismatch(3), mismatch(4), answered(5, 'OURS_STANDS', 'رقمنا صحيح')];
  const store: Record<string, string> = {};
  vi.stubGlobal('localStorage', { getItem: (k: string) => (k in store ? store[k] : null), setItem: (k: string, v: string) => { store[k] = v; }, removeItem: () => undefined });
  // jsdom has no layout and no scrolling: record which card each press scrolled to, and lay the cards out one after another.
  Element.prototype.scrollIntoView = function (this: Element) {
    scrolled.push((this as HTMLElement).getAttribute('data-row-key') ?? '?');
  };
  Element.prototype.getClientRects = function (this: Element) {
    return ((this as HTMLElement).closest('table') || (this as HTMLElement).closest('ul') ? [{}] : []) as unknown as DOMRectList;
  };
  api.mockImplementation(async (url: string) => {
    if (url === '/api/finance/statements') {
      return { statements: [
        { id: 's1', reference: 'ST-1', status: 'MATCHED', approvedAt, currencyCode: 'JOD', counts: { lines: rows.length, receipts: 1, matches: rows.length } },
        { id: 's2', reference: 'ST-2', status: 'MATCHED', approvedAt: null, currencyCode: 'JOD', counts: { lines: 1, receipts: 1, matches: 1 } },
      ] };
    }
    if (url === '/api/finance/statements/s1') {
      if (reloadGate) await reloadGate;
      return { statement: { matches: rows } };
    }
    if (url === '/api/finance/statements/s2') return { statement: { matches: [mismatch(9)] } };
    if (url === '/api/finance/settlement-differences') return { people: [], minSettledOrders: 20, unattributed: { settledOrders: 0, differences: 0 } };
    return {};
  });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const draw = async () => {
  render(<MatchingScreen queuesStartOpen />);
  await screen.findAllByText(MISMATCH);
  await waitFor(() => expect(document.querySelectorAll('tbody [data-row-key]').length).toBeGreaterThan(0));
};
const queue = () => screen.getAllByText(MISMATCH).map((el) => el.closest('button')).find((b) => b?.hasAttribute('aria-expanded'))!.parentElement as HTMLElement;
const deskKeys = () => Array.from(queue().querySelectorAll('tbody tr[data-row-key]')).map((tr) => tr.getAttribute('data-row-key'));
const line = (needle: RegExp) => within(queue()).getAllByRole('button', { name: needle })[0];

describe('1 — each card stands apart', () => {
  it('the desk rows are separated by a heavier line and alternate on the surface token', async () => {
    await draw();
    const trs = Array.from(queue().querySelectorAll('tbody tr[data-row-key]'));
    expect(trs.length).toBe(5);
    for (const tr of trs) expect(tr.className).toContain('border-t-2');
    expect(trs.some((tr) => tr.className.includes('bg-[var(--sys-surface)]'))).toBe(true);
  });
});

describe('2 — an answered card is one line, and a tap opens it again', () => {
  it('says the order number · what was answered · the company’s figure, and hides the rest', async () => {
    await draw();
    const folded = line(/ORD-2/);
    expect(folded.textContent).toContain('ORD-2');
    expect(folded.textContent).toContain('اعتُمد رقم الشركة');
    expect(folded.textContent).toContain('10.75');
    expect(folded.getAttribute('aria-expanded')).toBe('false');
    expect(line(/ORD-5/).textContent).toContain('رقمنا هو المعتمد');
    // The open cards are whole; the answered one has no «غيّر البتّ» until it is opened.
    expect(within(queue()).queryAllByText('غيّر البتّ')).toHaveLength(0 + 0);
  });

  it('a tap opens it (its answer and «غيّر البتّ» are there), a second tap folds it', async () => {
    await draw();
    fireEvent.click(line(/ORD-2/));
    expect(line(/ORD-2/).getAttribute('aria-expanded')).toBe('true');
    expect(within(queue()).getAllByText('غيّر البتّ').length).toBeGreaterThan(0);
    fireEvent.click(line(/ORD-2/));
    expect(within(queue()).queryAllByText('غيّر البتّ')).toHaveLength(0);
  });

  it('the phone draws the same fold', async () => {
    phone.value = true;
    await draw();
    expect(within(queue()).getAllByRole('button', { name: /ORD-2/ }).length).toBeGreaterThan(0);
  });
});

describe('3 — the list keeps its place when an answer reloads the statement', () => {
  it('no spinner, the queue is the SAME element, what she opened stays open, and the answered card folds by itself', async () => {
    await draw();
    fireEvent.click(line(/ORD-2/)); // she is reading an answered card
    const before = queue();
    let release!: () => void;
    reloadGate = new Promise<void>((r) => { release = r; });
    rows = rows.map((r) => (r.id === 'd1' ? { ...r, resolution: 'UNDER_REVIEW', resolutionNote: 'ننتظر الكشف' } : r));
    fireEvent.change(within(queue()).getAllByLabelText('تفسير القرار')[0], { target: { value: 'اتفقنا على رقم الشركة' } });
    fireEvent.click(within(queue()).getAllByRole('button', { name: /رقمنا هو المعتمد/ })[0]);
    await waitFor(() => expect(api.mock.calls.filter((c) => c[0] === '/api/finance/statements/s1').length).toBeGreaterThanOrEqual(2));
    // While the reload is in the air: still the list, never the spinner.
    expect(screen.queryByText('جارٍ التحميل…')).toBeNull();
    expect(queue()).toBe(before);
    release();
    await waitFor(() => expect(line(/ORD-1/).textContent).toContain('قيد المراجعة'));
    expect(queue()).toBe(before);
    expect(line(/ORD-2/).getAttribute('aria-expanded')).toBe('true');
  });

  it('a DIFFERENT statement does start from nothing', async () => {
    await draw();
    fireEvent.change(screen.getAllByRole('combobox').find((c) => within(c).queryByText(/ST-2/))!, { target: { value: 's2' } });
    await waitFor(() => expect(deskKeys()).toEqual(['d9']));
  });
});

describe('3b — a late answer for the statement she left does not draw its rows under the new one', () => {
  it('the reload of s1 is still in the air when she picks s2: s2 stays what is on screen', async () => {
    await draw();
    let release!: () => void;
    reloadGate = new Promise<void>((r) => { release = r; });
    // An answer on s1 starts a reload that is held...
    fireEvent.change(within(queue()).getAllByLabelText('تفسير القرار')[0], { target: { value: 'اتفقنا على رقم الشركة' } });
    fireEvent.click(within(queue()).getAllByRole('button', { name: /رقمنا هو المعتمد/ })[0]);
    await waitFor(() => expect(api.mock.calls.filter((c) => c[0] === '/api/finance/statements/s1').length).toBeGreaterThanOrEqual(2));
    // ...she moves to the other statement before it lands, and then it lands.
    fireEvent.change(screen.getAllByRole('combobox').find((c) => within(c).queryByText(/ST-2/))!, { target: { value: 's2' } });
    await waitFor(() => expect(deskKeys()).toEqual(['d9']));
    release();
    await new Promise((r) => setTimeout(r, 50));
    expect(deskKeys()).toEqual(['d9']);
  });
});

describe('4 — the arrows go to the previous / next card still open', () => {
  /** Lay the cards out: each open card sits at `tops[key]` from the top of the window. */
  const layout = (tops: Record<string, number>) => {
    for (const el of Array.from(document.querySelectorAll('[data-row-key]'))) {
      const top = tops[el.getAttribute('data-row-key')!] ?? 0;
      el.getBoundingClientRect = () => ({ top, bottom: top + 100, left: 0, right: 0, width: 0, height: 100, x: 0, y: top, toJSON: () => ({}) }) as DOMRect;
    }
  };

  it('says how many are open and walks forward then back — answered cards are skipped', async () => {
    await draw();
    expect(screen.getAllByText(/بلا بتّ:/).length).toBeGreaterThan(0);
    layout({ d1: 80, d2: 300, d3: 500, d4: 900, d5: 1100 }); // she is on the first open card
    fireEvent.click(within(queue().parentElement as HTMLElement).getAllByRole('button', { name: 'السطر المفتوح التالي' })[0]);
    expect(scrolled).toEqual(['d3']); // d2 is answered: skipped
    layout({ d1: -400, d2: -200, d3: 80, d4: 400, d5: 600 }); // now on d3
    fireEvent.click(within(queue().parentElement as HTMLElement).getAllByRole('button', { name: 'السطر المفتوح التالي' })[0]);
    expect(scrolled).toEqual(['d3', 'd4']);
    layout({ d1: -900, d2: -700, d3: -400, d4: 80, d5: 300 }); // on d4
    fireEvent.click(within(queue().parentElement as HTMLElement).getAllByRole('button', { name: 'السطر المفتوح السابق' })[0]);
    expect(scrolled).toEqual(['d3', 'd4', 'd3']);
  });

  it('on the last open card «next» does nothing, and on the first «previous» does nothing', async () => {
    await draw();
    layout({ d1: -900, d2: -700, d3: -400, d4: 80, d5: 300 }); // on d4, the last open
    fireEvent.click(within(queue().parentElement as HTMLElement).getAllByRole('button', { name: 'السطر المفتوح التالي' })[0]);
    expect(scrolled).toEqual([]);
    layout({ d1: 80, d2: 200, d3: 400, d4: 800, d5: 900 }); // on d1, the first open
    fireEvent.click(within(queue().parentElement as HTMLElement).getAllByRole('button', { name: 'السطر المفتوح السابق' })[0]);
    expect(scrolled).toEqual([]);
  });

  it('are not drawn when nothing is open, nor on a closed statement', async () => {
    rows = [answered(1), answered(2)];
    await draw();
    expect(screen.queryAllByRole('button', { name: 'السطر المفتوح التالي' })).toHaveLength(0);
    cleanup();
    rows = [mismatch(1), mismatch(2)];
    approvedAt = '2026-12-01T00:00:00Z';
    render(<MatchingScreen queuesStartOpen />);
    await screen.findAllByText(MISMATCH);
    expect(screen.queryAllByRole('button', { name: 'السطر المفتوح التالي' })).toHaveLength(0);
  });
});
