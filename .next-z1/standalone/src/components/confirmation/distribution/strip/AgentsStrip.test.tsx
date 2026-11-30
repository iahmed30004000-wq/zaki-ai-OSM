// @vitest-environment jsdom
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { StripResponse } from './types';

const answer = vi.hoisted(() => ({ value: null as unknown }));
vi.mock('@/lib/api-client', () => ({ apiJson: vi.fn(async () => answer.value) }));

import { AgentsStrip } from './AgentsStrip';

const card = (over: Partial<StripResponse['agents'][number]> = {}): StripResponse['agents'][number] => ({
  id: 'a1',
  name: 'موظفة١',
  onDuty: true,
  status: { kind: 'FORCED_NO_ANSWER', until: '12:00' },
  next: { bucket: 'NO_ANSWER_DUE', reason: 'FORCED_HOUR' },
  phonePaired: true,
  numbers: { inHand: 3, handLimit: 5, pulled: 8, confirmed: 2, ratePercent: 25 },
  ...over,
});

afterEach(cleanup);

describe('the agents strip', () => {
  it('draws status, in hand x of limit, rate with its formula, next pull and the paired phone', async () => {
    answer.value = { agents: [card()], numbersShown: true, day: '2026-11-30' } satisfies StripResponse;
    render(<AgentsStrip onSelectAgent={() => {}} />);
    await waitFor(() => screen.getByText('إجباري «لا رد» لحد 12:00'));
    expect(screen.getByText('3 من 5')).toBeTruthy();
    expect(screen.getByText('25%')).toBeTruthy();
    expect(screen.getByText('النسبة = المؤكَّد 2 ÷ المسحوب 8')).toBeTruthy();
    expect(screen.getByText(/السحب الجاي: لا رد المستحق — ساعتها الإجبارية/)).toBeTruthy();
    expect(screen.getByText('مربوط')).toBeTruthy();
  });

  it('draws no figures when the server sent none', async () => {
    answer.value = { agents: [card({ numbers: null, phonePaired: false })], numbersShown: false, day: 'd' } satisfies StripResponse;
    render(<AgentsStrip onSelectAgent={() => {}} />);
    await waitFor(() => screen.getByText('غير مربوط'));
    expect(screen.queryByText(/من 5/)).toBeNull();
    expect(screen.queryByText(/النسبة =/)).toBeNull();
  });

  it('a press calls onSelectAgent with her id, and with null on the selected card', async () => {
    answer.value = { agents: [card()], numbersShown: true, day: 'd' } satisfies StripResponse;
    const pick = vi.fn();
    const { rerender } = render(<AgentsStrip onSelectAgent={pick} />);
    await waitFor(() => screen.getByRole('button'));
    fireEvent.click(screen.getByRole('button'));
    expect(pick).toHaveBeenLastCalledWith('a1');
    rerender(<AgentsStrip onSelectAgent={pick} selectedAgentId="a1" />);
    fireEvent.click(screen.getByRole('button'));
    expect(pick).toHaveBeenLastCalledWith(null);
  });

  it('swipes sideways with scroll-snap', async () => {
    answer.value = { agents: [card(), card({ id: 'a2' })], numbersShown: true, day: 'd' } satisfies StripResponse;
    const { container } = render(<AgentsStrip onSelectAgent={() => {}} />);
    await waitFor(() => screen.getAllByRole('button'));
    const list = container.querySelector('ul')!;
    expect(list.className).toMatch(/overflow-x-auto/);
    expect(list.style.scrollSnapType).toBe('x mandatory');
  });
});
