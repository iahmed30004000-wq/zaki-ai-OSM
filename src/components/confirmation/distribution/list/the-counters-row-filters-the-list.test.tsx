// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import React from 'react';

/**
 * ═══════════════════════════════════════════════════════════════════════
 * DEFINITION OF DONE — the counters row of the supervisor board (Part 6)
 *
 *  1. With `counters` the list opens with the seven counters, in the owner's order, each carrying the server's number: جديد · لا رد · مؤجل حان · مؤجل لاحقاً · استرجاع · مرتجع · بإيد البنات.
 *  2. One tap on a counter asks the door for that stage; a second tap lets go. The other statuses (الكل · رقم غلط · مؤكد · ملغي نهائي) are one «الحالة» menu under «فلاتر».
 *  3. The row wraps — it is never a row that scrolls sideways — and the girls strip comes right under it, before the search and the orders.
 *  4. A row says who holds the order — the holder's NAME on its second line («عند سلمى»), or «بالطابور» — read-only: nothing on a row changes the holder.
 *  5. Without `counters` the list is exactly the eight chips it always was.
 * ═══════════════════════════════════════════════════════════════════════
 */

const { api } = vi.hoisted(() => ({ api: vi.fn() }));
vi.mock('@/lib/api-client', () => ({ apiJson: (...a: unknown[]) => api(...a), apiFetch: vi.fn() }));
vi.mock('@/components/orders/OrderRef', () => ({ OrderRef: ({ number }: { number: string }) => <span>{number}</span> }));
vi.mock('@/components/ui/SavedViews', () => ({ SavedViews: () => <div>العروض المحفوظة</div> }));

import { DistributionOrdersList } from './DistributionOrdersList';
import type { DistributionOrdersResponse } from './model';

const answer = (): DistributionOrdersResponse => ({
  orders: [
    { id: 'o1', orderNumber: 'SY-1', bucket: 'NO_ANSWER', product: { id: 'p1', name: 'كريم' }, offerName: null, holder: { id: 'a1', name: 'سلمى' }, attempts: 1, attemptsMax: 3, next: { kind: 'NO_ANSWER', attempt: 2, of: 3, at: null }, manual: false, forcedNow: false, lastAttempt: false, createdAt: '2026-12-09T08:00:00Z' },
    { id: 'o2', orderNumber: 'SY-2', bucket: 'NEW', product: null, offerName: null, holder: null, attempts: 0, attemptsMax: 3, next: { kind: 'QUEUE' }, manual: false, forcedNow: false, lastAttempt: false, createdAt: '2026-12-09T09:00:00Z' },
  ],
  counts: { ALL: 9, NEW: 4, NO_ANSWER: 2, POSTPONED: 1, RETURN: 0, ISSUE: 1, CONFIRMED: 1, CANCELLED: 0 },
  smartCounts: { NEEDS_ME: 5, FORCED_NOW: 0, LAST_ATTEMPT: 1, WITH_AGENTS: 3, IN_QUEUE: 4, MANUAL: 2 },
  stageCounts: { NEW: 4, NO_ANSWER: 2, DEFERRED_DUE: 1, DEFERRED_LATER: 3, WINBACK: 0, RETURNED: 6, WITH_AGENTS: 3 },
  options: { products: [], sources: [], regions: [], couriers: [] },
  pagination: { total: 2, page: 1, limit: 25, totalPages: 1 },
});

const lastUrl = () => String(api.mock.calls.at(-1)![0]);

beforeEach(() => api.mockResolvedValue(answer()));
afterEach(() => {
  cleanup();
  api.mockReset();
});

const countersRow = () => screen.getByRole('group', { name: 'مراحل الطلبات' });

describe('the counters row', () => {
  it('shows the seven counters in the owner’s order, each with the server’s number', async () => {
    render(<DistributionOrdersList counters />);
    await screen.findByText('SY-1');
    const labels = within(countersRow()).getAllByRole('button').map((b) => b.textContent?.replace(/\s+/g, ' ').trim());
    expect(labels).toEqual(['جديد 4', 'لا رد 2', 'مؤجل حان 1', 'مؤجل لاحقاً 3', 'استرجاع 0', 'مرتجع 6', 'بإيد البنات 3']);
  });

  it('wraps and never scrolls sideways', async () => {
    render(<DistributionOrdersList counters />);
    await screen.findByText('SY-1');
    const cls = countersRow().className;
    expect(cls).toContain('flex-wrap');
    expect(cls).not.toContain('overflow-x');
    // no status chips strip that scrolls: the eight tabs are not drawn in this mode
    expect(screen.queryAllByRole('tab')).toHaveLength(0);
  });

  it('one tap asks the door for that stage, a second tap lets go', async () => {
    render(<DistributionOrdersList counters />);
    await screen.findByText('SY-1');
    fireEvent.click(within(countersRow()).getByText(/مؤجل حان/));
    await waitFor(() => expect(lastUrl()).toContain('stage=DEFERRED_DUE'));
    expect(within(countersRow()).getByText(/مؤجل حان/).closest('button')!.getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(within(countersRow()).getByText(/مؤجل حان/));
    await waitFor(() => expect(lastUrl()).not.toContain('stage='));
  });

  it('the girls strip sits right under the counters, before the search', async () => {
    render(<DistributionOrdersList counters afterCounters={<i data-testid="strip" />} />);
    await screen.findByText('SY-1');
    const strip = screen.getByTestId('strip');
    const search = screen.getByLabelText('بحث بالطلبات');
    expect(countersRow().compareDocumentPosition(strip) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(strip.compareDocumentPosition(search) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('the other statuses are one «الحالة» menu under «فلاتر», and choosing one lets go of the counter', async () => {
    render(<DistributionOrdersList counters />);
    await screen.findByText('SY-1');
    fireEvent.click(within(countersRow()).getByText(/لا رد/));
    await waitFor(() => expect(lastUrl()).toContain('stage=NO_ANSWER'));
    fireEvent.click(screen.getByRole('button', { name: /^فلاتر/ }));
    fireEvent.change(await screen.findByLabelText('الحالة'), { target: { value: 'CONFIRMED' } });
    await waitFor(() => expect(lastUrl()).toContain('bucket=CONFIRMED'));
    expect(lastUrl()).not.toContain('stage=');
  });

  it('a row names its holder (second line) or says «بالطابور» — read-only', async () => {
    render(<DistributionOrdersList counters />);
    await screen.findByText('SY-1');
    expect(screen.getByText(/عند سلمى/).textContent).toContain('سلمى');
    expect(screen.getByText(/بالطابور/).textContent).toContain('بالطابور');
    // nothing on a row can change the holder: the supervisor's moves live in the opened journey, not on the row
    expect(screen.queryByText('إلى الطابور')).toBeNull();
  });

  it('an old server that sends no `stageCounts` still draws the seven, without numbers', async () => {
    const old = answer();
    delete old.stageCounts;
    api.mockResolvedValue(old);
    render(<DistributionOrdersList counters />);
    await screen.findByText('SY-1');
    expect(within(countersRow()).getAllByRole('button')).toHaveLength(7);
  });
});

describe('without `counters`', () => {
  it('is the eight chips it always was', async () => {
    render(<DistributionOrdersList />);
    await screen.findByText('SY-1');
    expect(screen.getAllByRole('tab')).toHaveLength(8);
    expect(screen.queryByRole('group', { name: 'مراحل الطلبات' })).toBeNull();
  });
});
