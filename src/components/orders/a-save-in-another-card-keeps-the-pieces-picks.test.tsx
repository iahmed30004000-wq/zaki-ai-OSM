// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import React from 'react';

/**
 * F-06 · A-005 — the pieces card keeps the picks she has not saved when the order is read again.
 *
 * Besides the audit's proof (saving one line keeps the other line's pick): a save in ANOTHER card moves the order's version and the
 * card is read again (it is no longer remounted, which threw every pick away); a failed save keeps every draft; a box a colleague
 * changed meanwhile takes the stored value when she did not touch it; a line that is gone leaves no draft behind.
 */

const { apiJson } = vi.hoisted(() => ({ apiJson: vi.fn() }));
vi.mock('@/lib/api-client', () => ({ apiJson: (...a: unknown[]) => apiJson(...a), apiFetch: vi.fn() }));

import { OrderPieces, mergePicks } from '@/components/orders/OrderPieces';

const combos = (p: string) => ({
  combinations: [
    { id: `${p}-red`, label: 'أحمر', available: true, free: 5, priceDelta: 0 },
    { id: `${p}-blue`, label: 'أزرق', available: true, free: 5, priceDelta: 0 },
    { id: `${p}-green`, label: 'أخضر', available: true, free: 5, priceDelta: 0 },
  ],
});
const line = (id: string, p: string, boxes: string[], free = 0) => ({
  id, productId: p, productName: `منتج ${id}`, quantity: boxes.length - free, freeQuantity: free, variantSummary: 'x',
  units: boxes.map((b) => ({ variantId: b, label: b, free: false })), variants: combos(p),
});

let stored: { lines: ReturnType<typeof line>[] };
beforeEach(() => {
  vi.clearAllMocks();
  stored = { lines: [line('l1', 'a', ['a-red']), line('l2', 'b', ['b-red', 'b-red'])] };
  apiJson.mockImplementation(async (_u: string, init?: { method?: string }) => (init?.method === 'PUT' ? { variantDelta: 0 } : stored));
});
afterEach(cleanup);

const boxes = () => (screen.getAllByRole('combobox') as HTMLSelectElement[]).map((s) => s.value);
const pick = (i: number, v: string) => fireEvent.change(screen.getAllByRole('combobox')[i], { target: { value: v } });
const ready = async (n: number) => waitFor(() => expect(screen.getAllByRole('combobox')).toHaveLength(n));

describe('a save in another card (the version moves)', () => {
  it('reads the card again and keeps every pick she has not saved', async () => {
    const view = render(<OrderPieces orderId="o1" version={3} canEdit />);
    await ready(3);
    pick(0, 'a-blue');
    pick(2, 'b-green');
    const reads = apiJson.mock.calls.length;
    view.rerender(<OrderPieces orderId="o1" version={4} canEdit />);
    await waitFor(() => expect(apiJson.mock.calls.length).toBeGreaterThan(reads));
    expect(boxes()).toEqual(['a-blue', 'b-red', 'b-green']);
  });

  it('a box she did NOT touch takes what a colleague saved meanwhile; the box she touched stays', async () => {
    const view = render(<OrderPieces orderId="o1" version={3} canEdit />);
    await ready(3);
    pick(1, 'b-blue'); // hers (line 2, piece 1)
    stored = { lines: [line('l1', 'a', ['a-red']), line('l2', 'b', ['b-red', 'b-green'])] }; // the colleague changed piece 2
    view.rerender(<OrderPieces orderId="o1" version={4} canEdit />);
    await waitFor(() => expect(boxes()[2]).toBe('b-green'));
    expect(boxes()).toEqual(['a-red', 'b-blue', 'b-green']);
  });

  it('a line that is gone leaves no draft, and a line whose piece count changed starts from the server', async () => {
    const view = render(<OrderPieces orderId="o1" version={3} canEdit />);
    await ready(3);
    pick(0, 'a-blue');
    pick(1, 'b-blue');
    stored = { lines: [line('l2', 'b', ['b-red', 'b-red', 'b-red'])] }; // l1 removed, l2 now three pieces
    view.rerender(<OrderPieces orderId="o1" version={4} canEdit />);
    await ready(3);
    expect(boxes()).toEqual(['b-red', 'b-red', 'b-red']);
  });
});

describe('a failed save', () => {
  it('keeps every draft and says why', async () => {
    render(<OrderPieces orderId="o1" version={3} canEdit />);
    await ready(3);
    pick(0, 'a-blue');
    pick(1, 'b-blue');
    apiJson.mockImplementation(async (_u: string, init?: { method?: string }) => {
      if (init?.method === 'PUT') throw new Error('رفض الباب');
      return stored;
    });
    fireEvent.click(screen.getAllByRole('button', { name: 'حفظ القطع' })[0]);
    expect(await screen.findByText('رفض الباب')).toBeTruthy();
    expect(boxes()).toEqual(['a-blue', 'b-blue', 'b-red']);
  });
});

describe('mergePicks (the rule on its own)', () => {
  const was = [line('l1', 'a', ['a-red']), line('l2', 'b', ['b-red', 'b-red'])] as never[];
  it('a line with nothing picked is the server’s', () => {
    expect(mergePicks(was, was, { l1: ['a-red'], l2: ['b-red', 'b-red'] })).toEqual({ l1: ['a-red'], l2: ['b-red', 'b-red'] });
  });
  it('the line just saved takes its stored boxes even if the draft differs', () => {
    expect(mergePicks(was, was, { l1: ['a-blue'], l2: ['b-blue', 'b-red'] }, 'l1')).toEqual({ l1: ['a-red'], l2: ['b-blue', 'b-red'] });
  });
});

describe('a re-read that fails', () => {
  it('leaves the card and her picks as they are', async () => {
    const view = render(<OrderPieces orderId="o1" version={3} canEdit />);
    await ready(3);
    pick(0, 'a-blue');
    apiJson.mockImplementation(async () => {
      throw new Error('offline');
    });
    const calls = apiJson.mock.calls.length;
    view.rerender(<OrderPieces orderId="o1" version={4} canEdit />);
    await waitFor(() => expect(apiJson.mock.calls.length).toBeGreaterThan(calls));
    await act(async () => {});
    expect(boxes()).toEqual(['a-blue', 'b-red', 'b-red']);
  });
});
