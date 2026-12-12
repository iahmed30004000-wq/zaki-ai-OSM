// @vitest-environment jsdom
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';

/** «شغلي» ج٦: her prize and her share, in two short lines — and no card at all for a store with no prize rule and nobody under her. */
const { apiJson } = vi.hoisted(() => ({ apiJson: vi.fn() }));
vi.mock('@/lib/api-client', () => ({ apiJson }));

import { MyStanding } from './MyStanding';

const prize = { ruleId: 'r1', ruleName: 'جائزة أعلى مؤكِّدة', value: 50000, currency: 'SYP', top: 1, measure: 'CONFIRMED_COUNT', tie: 'SPLIT', minOrders: 10, count: 18, place: 2, prizes: 0, leaderCount: 22, ranked: 2 };

beforeEach(() => vi.clearAllMocks());
afterEach(cleanup);

describe('MyStanding', () => {
  it('draws nothing while there is nothing to say', async () => {
    apiJson.mockResolvedValue({ prizes: [], team: null });
    const { container } = render(<MyStanding version="1" />);
    await waitFor(() => expect(apiJson).toHaveBeenCalled());
    expect(container.innerHTML).toBe('');
  });

  it('says her place and the leader\'s number, and that the figures become money only after the day', async () => {
    apiJson.mockResolvedValue({ prizes: [prize], team: null });
    render(<MyStanding version="1" />);
    expect(await screen.findByText(/مرتبتك 2 بـ 18 — المتصدّرة عندها 22/)).toBeTruthy();
    expect(screen.getByText(/بتصير مال بعد انتهائه/)).toBeTruthy();
    expect(screen.queryByText(/حصتك كمشرفة/)).toBeNull();
  });

  it('a supervisor sees her share this month per currency', async () => {
    apiJson.mockResolvedValue({ prizes: [], team: { percent: 20, members: 2, month: '2026-12', byCurrency: [{ currencyCode: 'SYP', amount: 21000 }] } });
    render(<MyStanding version="1" />);
    expect(await screen.findByText('حصتك كمشرفة هالشهر')).toBeTruthy();
    expect(screen.getByText(/20٪ من عمولة/)).toBeTruthy();
    expect(screen.queryByText(/بتصير مال بعد انتهائه/)).toBeNull();
  });

  it('a read that fails leaves the screen as it was (the desk never stops for it)', async () => {
    apiJson.mockRejectedValue(new Error('x'));
    const { container } = render(<MyStanding version="1" />);
    await waitFor(() => expect(apiJson).toHaveBeenCalled());
    expect(container.innerHTML).toBe('');
  });

  it('is read again only when her day changes', async () => {
    apiJson.mockResolvedValue({ prizes: [prize], team: null });
    const { rerender } = render(<MyStanding version="1" />);
    await screen.findByText(/مرتبتك 2/);
    rerender(<MyStanding version="1" />);
    expect(apiJson).toHaveBeenCalledTimes(1);
    rerender(<MyStanding version="2" />);
    await waitFor(() => expect(apiJson).toHaveBeenCalledTimes(2));
  });
});
