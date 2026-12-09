// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import React from 'react';

/**
 * ═══════════════════════════════════════════════════════════════════════
 * DEFINITION OF DONE — D4-list (قائمة طلبات «التوزيع»)
 *
 *  1. The eight status chips show the server's live counts, in the order الكل … ملغي نهائي; pressing one asks the door for it.
 *  2. A row is two lines (status · number · product · owner / next step); tapping it expands; the expansion is the caller's slot.
 *  3. ONE «فلاتر» button carries the count of active filters; the six smart filters (with counts) live under it; «مسح الفلاتر» empties all.
 *  4. The agent from the strip becomes `agentId`; a changed store asks again.
 *  5. The list never prints a phone or an address (the door does not send one).
 * ═══════════════════════════════════════════════════════════════════════
 */

const { api } = vi.hoisted(() => ({ api: vi.fn() }));
vi.mock('@/lib/api-client', () => ({ apiJson: (...a: unknown[]) => api(...a), apiFetch: vi.fn() }));
vi.mock('@/components/orders/OrderRef', () => ({ OrderRef: ({ number, onOpen }: { number: string; onOpen?: () => void }) => <button type="button" onClick={onOpen}>{number}</button> }));
vi.mock('@/components/ui/SavedViews', () => ({ SavedViews: () => <div>العروض المحفوظة</div> }));

import { DistributionOrdersList } from './DistributionOrdersList';
import type { DistributionOrdersResponse } from './model';

const answer = (over: Partial<DistributionOrdersResponse> = {}): DistributionOrdersResponse => ({
  orders: [
    {
      id: 'o1', orderNumber: 'SY-1', bucket: 'NO_ANSWER', product: { id: 'p1', name: 'كريم' }, offerName: null, holder: { id: 'a1', name: 'سلمى' },
      attempts: 1, attemptsMax: 3, next: { kind: 'NO_ANSWER', attempt: 2, of: 3, at: null }, manual: false, forcedNow: false, lastAttempt: false, createdAt: '2026-11-30T08:00:00Z',
    },
    {
      id: 'o2', orderNumber: 'SY-2', bucket: 'NEW', product: null, offerName: null, holder: null,
      attempts: 0, attemptsMax: 3, next: { kind: 'QUEUE' }, manual: false, forcedNow: false, lastAttempt: false, createdAt: '2026-11-30T09:00:00Z',
    },
  ],
  counts: { ALL: 9, NEW: 4, NO_ANSWER: 2, POSTPONED: 1, RETURN: 0, ISSUE: 1, CONFIRMED: 1, CANCELLED: 0 },
  smartCounts: { NEEDS_ME: 5, FORCED_NOW: 0, LAST_ATTEMPT: 1, WITH_AGENTS: 3, IN_QUEUE: 4, MANUAL: 2 },
  options: { products: [{ id: 'p1', name: 'كريم' }], sources: ['Landing Page'], regions: [], couriers: [] },
  pagination: { total: 2, page: 1, limit: 25, totalPages: 1 },
  ...over,
});

const lastUrl = () => String(api.mock.calls.at(-1)![0]);

beforeEach(() => api.mockResolvedValue(answer()));
afterEach(() => {
  cleanup();
  api.mockReset();
});

describe('D4-list · the screen', () => {
  it('shows the eight chips with the server counts, in order', async () => {
    render(<DistributionOrdersList />);
    await screen.findByText('SY-1');
    const tabs = screen.getAllByRole('tab').map((t) => t.textContent?.replace(/\s+/g, ' ').trim());
    expect(tabs).toEqual(['الكل 9', 'جديد 4', 'لا رد 2', 'مؤجل 1', 'استرجاع 0', 'رقم غلط 1', 'مؤكد 1', 'ملغي نهائي 0']);
  });

  it('pressing a chip asks the door for that bucket', async () => {
    render(<DistributionOrdersList />);
    await screen.findByText('SY-1');
    fireEvent.click(screen.getByRole('tab', { name: /لا رد/ }));
    await waitFor(() => expect(lastUrl()).toContain('bucket=NO_ANSWER'));
  });

  it('a row is two lines and a tap expands the caller’s slot', async () => {
    render(<DistributionOrdersList renderExpanded={(r) => <div>رحلة {r.orderNumber}</div>} />);
    await screen.findByText('SY-1');
    expect(screen.getByText(/محاولة 2 من 3/)).toBeTruthy();
    expect(screen.getByText(/عند سلمى/)).toBeTruthy();
    expect(screen.getByText('بالطابور — ينتظر السحب')).toBeTruthy();
    expect(screen.queryByText('رحلة SY-1')).toBeNull();
    fireEvent.click(screen.getByText('SY-1'));
    expect(screen.getByText('رحلة SY-1')).toBeTruthy();
  });

  it('PX1: the row’s tap target can shrink (min-w-0, flex-1, ≥44 px) so a long name truncates instead of widening the page', async () => {
    render(<DistributionOrdersList renderExpanded={(r) => <div>رحلة {r.orderNumber}</div>} />);
    await screen.findByText('SY-1');
    const tap = screen.getByRole('button', { name: /SY-1: كريم/ });
    const cls = tap.className.split(/\s+/);
    expect(cls).toEqual(expect.arrayContaining(['min-w-0', 'flex-1', 'min-h-11', '!grid', 'grid-cols-1']));
    expect(tap.getAttribute('aria-expanded')).toBe('false');
    // the shared Button's content wrapper stays at content width inside a flex button; a one-column grid gives it the track's width so `truncate` can cut
    expect(tap.querySelector('.truncate')).toBeTruthy();
    fireEvent.click(tap);
    expect(tap.getAttribute('aria-expanded')).toBe('true');
    fireEvent.click(tap);
    expect(screen.queryByText('رحلة SY-1')).toBeNull();
    // second line is shrinkable too
    expect(screen.getByText('بالطابور — ينتظر السحب').closest('button')!.className).toEqual(expect.stringContaining('min-w-0'));
  });

  it('the expansion falls back to «افتح الطلب», which reports the id', async () => {
    const onOpen = vi.fn();
    render(<DistributionOrdersList onOpenOrder={onOpen} />);
    await screen.findByText('SY-1');
    fireEvent.click(screen.getByText('كريم'));
    fireEvent.click(screen.getByText('افتح الطلب'));
    expect(onOpen).toHaveBeenCalledWith('o1');
  });

  it('one «فلاتر» button counts the active filters; the smart ones sit under it with counts; «مسح الفلاتر» clears', async () => {
    render(<DistributionOrdersList />);
    await screen.findByText('SY-1');
    fireEvent.click(screen.getByRole('button', { name: /^فلاتر/ }));
    for (const label of ['بدها تدخّل 5', 'إجباري هالساعة 0', 'آخر محاولة 1', 'بإيد البنات 3', 'بالطابور 4', 'تعديل يدوي 2']) {
      expect(screen.getByRole('button', { name: label })).toBeTruthy();
    }
    fireEvent.click(screen.getByRole('button', { name: 'آخر محاولة 1' }));
    await waitFor(() => expect(lastUrl()).toContain('smart=LAST_ATTEMPT'));
    expect(screen.getByRole('button', { name: /^فلاتر.*1 مفعّل/ })).toBeTruthy();
    fireEvent.click(screen.getAllByRole('button', { name: 'مسح الفلاتر' })[0]);
    await waitFor(() => expect(lastUrl()).not.toContain('smart='));
  });

  it('the strip’s agent is sent as agentId, and a new store asks again', async () => {
    const { rerender } = render(<DistributionOrdersList storeId="s1" agentId="a1" />);
    await screen.findByText('SY-1');
    expect(lastUrl()).toContain('agentId=a1');
    const before = api.mock.calls.length;
    rerender(<DistributionOrdersList storeId="s2" agentId="a1" />);
    await waitFor(() => expect(api.mock.calls.length).toBeGreaterThan(before));
  });

  it('an empty answer says so and offers to clear', async () => {
    api.mockResolvedValue(answer({ orders: [], pagination: { total: 0, page: 1, limit: 25, totalPages: 0 } }));
    render(<DistributionOrdersList />);
    expect(await screen.findByText('ما في طلبات بهالفلتر')).toBeTruthy();
  });

  it('a refused read shows the door’s sentence and offers a retry', async () => {
    api.mockRejectedValueOnce(new Error('لا تملك صلاحية عرض الطلبات.'));
    render(<DistributionOrdersList />);
    expect(await screen.findByText('لا تملك صلاحية عرض الطلبات.')).toBeTruthy();
  });
});
