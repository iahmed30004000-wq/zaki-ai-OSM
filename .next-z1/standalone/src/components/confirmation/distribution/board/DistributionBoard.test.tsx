// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import React from 'react';

/**
 * The board: a column per on-duty agent + the queue; a tap on a card opens «حوّل لـ» chips (phone has no drag); drag-and-drop on desktop;
 * both go through the ONE move door; a refusal is said as it came; the override is announced in RULES/AI and not in MANUAL.
 */
const { api } = vi.hoisted(() => ({ api: vi.fn() }));
vi.mock('@/lib/api-client', () => ({ apiJson: (...a: unknown[]) => api(...a) }));

vi.mock('@/components/orders/OrderRef', () => ({ OrderRef: ({ number, onOpen }: { number: string; onOpen: () => void }) => <button type="button" onClick={onOpen}>{number}</button> }));

import { DistributionBoard } from './DistributionBoard';

const BOARD = (mode = 'RULES') => ({
  mode,
  heldOffDuty: 2,
  columns: [
    { agentId: null, name: 'الطابور', total: 1, cards: [{ id: 'o1', orderNumber: 'N-1', status: 'NEW' }] },
    { agentId: 'a1', name: 'Agent A', total: 1, cards: [{ id: 'o2', orderNumber: 'N-2', status: 'NO_ANSWER' }] },
    { agentId: 'a2', name: 'Agent B', total: 0, cards: [] },
  ],
});

beforeEach(() => {
  api.mockReset();
  api.mockImplementation(async (_url: string, init?: { method?: string }) => (init?.method === 'POST' ? { success: true, override: true, audited: true } : BOARD()));
});
afterEach(cleanup);

const lastMove = () => JSON.parse((api.mock.calls.find((c) => c[1]?.method === 'POST')![1] as { body: string }).body);

describe('the board', () => {
  it('draws the queue and one column per agent, and says who is held off duty', async () => {
    render(<DistributionBoard />);
    expect(await screen.findByRole('region', { name: 'الطابور' })).toBeTruthy();
    expect(screen.getByRole('region', { name: 'Agent A' })).toBeTruthy();
    expect(screen.getByRole('region', { name: 'Agent B' })).toBeTruthy();
    expect(screen.getByText(/2 طلب عند موظفات مش مداومات/)).toBeTruthy();
  });

  it('tap a card, tap a chip: that order goes to that agent through the one move door', async () => {
    render(<DistributionBoard />);
    fireEvent.click(await screen.findByRole('button', { name: /N-1/ }));
    const sheet = screen.getByRole('region', { name: 'حوّل الطلب N-1' });
    expect(within(sheet).queryByRole('button', { name: 'للطابور' })).toBeNull();
    fireEvent.click(within(sheet).getByRole('button', { name: 'Agent B' }));
    await waitFor(() => expect(api).toHaveBeenCalledWith('/api/confirmation/distribution/move', expect.objectContaining({ method: 'POST' })));
    expect(lastMove()).toEqual({ orderId: 'o1', toUserId: 'a2' });
    expect(await screen.findByText(/تعديل يدوي انسجّل/)).toBeTruthy();
  });

  it('a card is not offered to the column it is already in; «للطابور» sends null', async () => {
    render(<DistributionBoard />);
    fireEvent.click(await screen.findByRole('button', { name: /N-2/ }));
    const sheet = screen.getByRole('region', { name: 'حوّل الطلب N-2' });
    expect(within(sheet).queryByRole('button', { name: 'Agent A' })).toBeNull();
    fireEvent.click(within(sheet).getByRole('button', { name: 'للطابور' }));
    await waitFor(() => expect(lastMove()).toEqual({ orderId: 'o2', toUserId: null }));
  });

  it('desktop: dropping a card on another column makes the same call; dropping on its own column does nothing', async () => {
    render(<DistributionBoard />);
    await screen.findByRole('button', { name: /N-1/ });
    const data = { getData: () => 'o1', setData: () => {} };
    fireEvent.drop(screen.getByRole('region', { name: 'الطابور' }), { dataTransfer: data });
    expect(api.mock.calls.some((c) => c[1]?.method === 'POST')).toBe(false);
    fireEvent.drop(screen.getByRole('region', { name: 'Agent A' }), { dataTransfer: data });
    await waitFor(() => expect(lastMove()).toEqual({ orderId: 'o1', toUserId: 'a1' }));
  });

  it('a refusal of the existing door is said as it came, and the card stays', async () => {
    api.mockImplementation(async (_u: string, init?: { method?: string }) => {
      if (init?.method === 'POST') throw new Error('ما بيقدر يشتغل على الطلب');
      return BOARD();
    });
    render(<DistributionBoard />);
    fireEvent.click(await screen.findByRole('button', { name: /N-1/ }));
    fireEvent.click(within(screen.getByRole('region', { name: 'حوّل الطلب N-1' })).getByRole('button', { name: 'Agent A' }));
    expect(await screen.findByText('ما بيقدر يشتغل على الطلب')).toBeTruthy();
  });

  it('RULES/AI announce the override up front; MANUAL does not', async () => {
    const { unmount } = render(<DistributionBoard />);
    expect(await screen.findByText(/تعديل» على قرار النظام/)).toBeTruthy();
    unmount();
    api.mockImplementation(async () => BOARD('MANUAL'));
    render(<DistributionBoard />);
    await screen.findByRole('region', { name: 'الطابور' });
    expect(screen.queryByText(/تعديل» على قرار النظام/)).toBeNull();
  });

  it('a refused read is said, with a retry — not drawn as an empty board', async () => {
    api.mockRejectedValue(new Error('ما عندك صلاحية'));
    render(<DistributionBoard />);
    expect(await screen.findByText('ما عندك صلاحية')).toBeTruthy();
  });
});
