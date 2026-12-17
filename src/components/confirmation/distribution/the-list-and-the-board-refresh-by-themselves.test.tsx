// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import React, { Profiler } from 'react';

/**
 * F-49 (A-030) — «التوزيع»: THE LIST AND THE BOARD REFRESH BY THEMSELVES, LIKE THE STRIP ABOVE THEM.
 *
 * Both were read on open (and the board after her own move) and never again, while «بإيدها» on the strip moved every
 * minute: the seven counters, the rows and the board's columns were of the moment she opened the screen. Now each asks
 * again every minute, quietly — a failed refresh keeps what is drawn, and the board does not move under a card being
 * dragged. Reads are counted with a fake interval clock (the timeouts stay real, so the screen's own waits still run).
 */

const { api } = vi.hoisted(() => ({ api: vi.fn() }));
vi.mock('@/lib/api-client', () => ({ apiJson: (...a: unknown[]) => api(...a), apiFetch: vi.fn() }));
vi.mock('@/components/orders/OrderRef', () => ({
  OrderRef: ({ number, onOpen }: { number: string; onOpen?: () => void }) => (
    <button type="button" onClick={onOpen}>
      {number}
    </button>
  ),
}));
vi.mock('@/components/ui/SavedViews', () => ({ SavedViews: () => null }));

import { DistributionOrdersList, LIST_REFRESH_MS } from './list/DistributionOrdersList';
import { DistributionBoard, BOARD_REFRESH_MS } from './board/DistributionBoard';
import type { DistributionOrdersResponse } from './list/model';

const row = (id: string, orderNumber: string) => ({
  id, orderNumber, bucket: 'NEW', product: null, offerName: null, holder: null, attempts: 0, attemptsMax: 3,
  next: { kind: 'QUEUE' }, manual: false, forcedNow: false, lastAttempt: false, createdAt: '2026-12-09T09:00:00Z',
});
const listAnswer = (orders: ReturnType<typeof row>[], newCount: number): DistributionOrdersResponse =>
  ({
    orders,
    counts: { ALL: orders.length, NEW: newCount, NO_ANSWER: 0, POSTPONED: 0, RETURN: 0, ISSUE: 0, CONFIRMED: 0, CANCELLED: 0 },
    smartCounts: { NEEDS_ME: 0, FORCED_NOW: 0, LAST_ATTEMPT: 0, WITH_AGENTS: 0, IN_QUEUE: 0, MANUAL: 0 },
    stageCounts: { NEW: newCount, NO_ANSWER: 0, DEFERRED_DUE: 0, DEFERRED_LATER: 0, WINBACK: 0, RETURNED: 0, WITH_AGENTS: 0 },
    options: { products: [{ id: 'p1', name: 'كريم' }], sources: [], regions: [], couriers: [] },
    pagination: { total: orders.length, page: 1, limit: 25, totalPages: 1 },
  }) as unknown as DistributionOrdersResponse;
/** What the door answers to `fresh=1`: the same, without the filter options. */
const freshAnswer = (orders: ReturnType<typeof row>[], newCount: number) => {
  const rest = { ...listAnswer(orders, newCount) } as Partial<DistributionOrdersResponse>;
  delete rest.options;
  return rest as DistributionOrdersResponse;
};

const board = (cards: { id: string; orderNumber: string; status: string }[]) => ({
  mode: 'MANUAL',
  heldOffDuty: 0,
  columns: [
    { agentId: null, name: 'الطابور', total: cards.length, cards },
    { agentId: 'a1', name: 'سلمى', total: 0, cards: [] },
  ],
});

const reads = (url: string) => api.mock.calls.filter(([u, init]) => String(u).startsWith(url) && (init as { method?: string } | undefined)?.method !== 'POST').length;
const minute = async (ms: number) => {
  await act(async () => {
    vi.advanceTimersByTime(ms);
  });
  // Let the answer land and the screen redraw.
  await act(async () => {
    await new Promise((r) => setTimeout(r, 0));
  });
};

/**
 * The first read is drawn (`then`) a microtask BEFORE it stops loading (`finally`), and the screen reads «loading»
 * through a ref an effect writes after that render. A minute advanced in between finds «loading» still true and
 * skips the tick — under a busy CI this lost the race (FLK-4). Let the first read finish before the clock moves.
 */
const settle = async () => {
  await act(async () => {
    await new Promise((r) => setTimeout(r, 0));
  });
};

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
  api.mockReset();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('the list of «التوزيع»', () => {
  const LIST = '/api/confirmation/distribution/orders';

  it('asks again every minute, and draws the new rows and the new counters', async () => {
    api.mockResolvedValueOnce(listAnswer([row('o1', 'SY-1')], 4)).mockResolvedValue(listAnswer([row('o1', 'SY-1'), row('o3', 'SY-3')], 5));
    render(<DistributionOrdersList counters />);
    await screen.findByText('SY-1');
    await settle();
    expect(reads(LIST)).toBe(1);

    await minute(LIST_REFRESH_MS);

    expect(reads(LIST), 'the list never asked again by itself').toBe(2);
    expect(await screen.findByText('SY-3')).toBeTruthy();
    const counters = screen.getByRole('group', { name: 'مراحل الطلبات' });
    expect(within(counters).getByText(/جديد/).textContent?.replace(/\s+/g, ' ').trim()).toBe('جديد 5');
  });

  it('a refresh that fails keeps the rows that are drawn', async () => {
    api.mockResolvedValueOnce(listAnswer([row('o1', 'SY-1')], 4)).mockRejectedValue(new Error('انقطع الاتصال'));
    render(<DistributionOrdersList counters />);
    await screen.findByText('SY-1');
    await settle();

    await minute(LIST_REFRESH_MS);

    expect(reads(LIST)).toBe(2);
    expect(screen.getByText('SY-1')).toBeTruthy();
    expect(screen.queryByRole('alert')).toBeNull();
  });
});

describe('the board of «التوزيع»', () => {
  const BOARD_URL = '/api/confirmation/distribution/move';

  it('asks again every minute: a card confirmed elsewhere leaves its column', async () => {
    api.mockResolvedValueOnce(board([{ id: 'o1', orderNumber: 'N-1', status: 'NEW' }])).mockResolvedValue(board([]));
    render(<DistributionBoard />);
    await screen.findByRole('button', { name: 'N-1' });
    await settle();
    expect(reads(BOARD_URL)).toBe(1);

    await minute(BOARD_REFRESH_MS);

    expect(reads(BOARD_URL), 'the board never asked again by itself').toBe(2);
    expect(screen.queryByRole('button', { name: 'N-1' })).toBeNull();
  });

  it('does not move under a card she is dragging', async () => {
    api.mockResolvedValue(board([{ id: 'o1', orderNumber: 'N-1', status: 'NEW' }]));
    render(<DistributionBoard />);
    const card = (await screen.findByRole('button', { name: 'N-1' })).closest('li')!;
    await settle();

    fireEvent.dragStart(card, { dataTransfer: { setData: () => undefined } });
    await minute(BOARD_REFRESH_MS);
    expect(reads(BOARD_URL), 'the board was read again while a card was in her hand').toBe(1);

    fireEvent.dragEnd(card);
    await minute(BOARD_REFRESH_MS);
    expect(reads(BOARD_URL)).toBe(2);
  });
});

/* F-49 review — the quiet refresh costs less: `fresh=1`, the options kept, no redraw when nothing moved, a failure cleared. */
describe('the quiet refresh of the list', () => {
  const LIST = '/api/confirmation/distribution/orders';
  const lastUrl = () => String(api.mock.calls.at(-1)![0]);

  it('asks with fresh=1, and the filter options drawn before stay', async () => {
    api.mockResolvedValueOnce(listAnswer([row('o1', 'SY-1')], 4)).mockResolvedValue(freshAnswer([row('o1', 'SY-1'), row('o3', 'SY-3')], 5));
    render(<DistributionOrdersList counters />);
    await screen.findByText('SY-1');
    await settle();

    await minute(LIST_REFRESH_MS);

    expect(lastUrl(), 'the refresh read the filter options again').toContain('fresh=1');
    expect(await screen.findByText('SY-3')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /^فلاتر/ }));
    expect(screen.getAllByRole('option', { name: 'كريم' }).length).toBeGreaterThan(0);
  });

  it('nothing moved: the refresh draws nothing', async () => {
    api.mockResolvedValueOnce(listAnswer([row('o1', 'SY-1')], 4)).mockResolvedValue(freshAnswer([row('o1', 'SY-1')], 4));
    let commits = 0;
    render(
      <Profiler id="list" onRender={() => (commits += 1)}>
        <DistributionOrdersList counters />
      </Profiler>
    );
    await screen.findByText('SY-1');
    await settle();
    await act(async () => {
      await new Promise((r) => setTimeout(r, 0));
    });
    const before = commits;

    await minute(LIST_REFRESH_MS);

    expect(reads(LIST)).toBe(2);
    expect(commits - before, 'the same picture was drawn again').toBe(0);
  });

  it('a first read that failed is replaced by the refresh that worked', async () => {
    api.mockRejectedValueOnce(new Error('انقطع الاتصال')).mockResolvedValue(freshAnswer([row('o1', 'SY-1')], 4));
    render(<DistributionOrdersList counters />);
    expect(await screen.findByRole('alert')).toBeTruthy();
    await settle();

    await minute(LIST_REFRESH_MS);

    expect(await screen.findByText('SY-1')).toBeTruthy();
    expect(screen.queryByRole('alert')).toBeNull();
  });
});

describe('the quiet refresh of the board', () => {
  it('the same columns with the same cards: nothing is drawn again', async () => {
    api.mockResolvedValue(board([{ id: 'o1', orderNumber: 'N-1', status: 'NEW' }]));
    let commits = 0;
    render(
      <Profiler id="board" onRender={() => (commits += 1)}>
        <DistributionBoard />
      </Profiler>
    );
    await screen.findByRole('button', { name: 'N-1' });
    await settle();
    await act(async () => {
      await new Promise((r) => setTimeout(r, 0));
    });
    const before = commits;

    await minute(BOARD_REFRESH_MS);

    expect(reads('/api/confirmation/distribution/move')).toBe(2);
    expect(commits - before, 'the same board was drawn again').toBe(0);
  });
});
