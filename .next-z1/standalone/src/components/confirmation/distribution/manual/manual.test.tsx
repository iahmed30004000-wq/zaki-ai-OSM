// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import React from 'react';

/** The two manual screens speak to their own doors only, send what was ticked, and print the server's refusals as they came. */
const { api } = vi.hoisted(() => ({ api: vi.fn() }));
vi.mock('@/lib/api-client', () => ({ apiJson: (...a: unknown[]) => api(...a) }));

vi.mock('@/components/orders/OrderRef', () => ({ OrderRef: ({ number }: { number: string }) => <span>{number}</span> }));

import { SupervisorAssign } from './SupervisorAssign';
import { AgentPick } from './AgentPick';

const STATE = {
  doors: { assign: true, pick: false },
  queue: [
    { id: 'o1', orderNumber: 'N-1', confirmationStatus: 'NEW', createdAt: '2026-11-30T09:00:00Z', product: 'P', city: 'C' },
    { id: 'o2', orderNumber: 'N-2', confirmationStatus: 'NEW', createdAt: '2026-11-30T09:01:00Z', product: null, city: null },
  ],
  agents: [{ id: 'a1', name: 'Agent A', inHand: 1, handLimit: 5, room: 4 }],
};

beforeEach(() => {
  api.mockReset();
});
afterEach(cleanup);

describe('«المشرف بيوزّع»', () => {
  it('lists the queue and the agents on duty, with what each holds', async () => {
    api.mockResolvedValue(STATE);
    render(<SupervisorAssign />);
    expect(await screen.findByText(/N-1/)).toBeTruthy();
    expect(screen.getByText(/بإيدها 1 من 5/)).toBeTruthy();
  });

  it('gives the ticked orders to the chosen agent through the assign door, and prints a refusal order by order', async () => {
    api.mockImplementation(async (url: string, init?: { method?: string }) =>
      init?.method === 'POST' ? { given: [{ orderId: 'o1', agentId: 'a1' }], refused: [{ orderId: 'o2', code: 'CAP_TOTAL', said: 'وصلت الحد' }] } : STATE
    );
    render(<SupervisorAssign />);
    fireEvent.click(await screen.findByLabelText('حدّد N-1'));
    fireEvent.change(screen.getByLabelText('أعطي المحدّد لـ'), { target: { value: 'a1' } });
    fireEvent.click(screen.getByRole('button', { name: /أعطي 1 لـ Agent A/ }));
    expect(await screen.findByText(/N-2: وصلت الحد/)).toBeTruthy();
    const call = api.mock.calls.find((c) => c[1]?.method === 'POST')!;
    expect(call[0]).toBe('/api/confirmation/distribution/manual/assign');
    expect(JSON.parse(call[1].body)).toEqual({ orderIds: ['o1'], agentId: 'a1' });
  });

  it('«وزّع الطابور بالتساوي» with nothing ticked asks for the spread of the whole queue', async () => {
    api.mockImplementation(async (_u: string, init?: { method?: string }) => (init?.method === 'POST' ? { given: [], refused: [], left: [] } : STATE));
    render(<SupervisorAssign />);
    fireEvent.click(await screen.findByRole('button', { name: 'وزّع الطابور بالتساوي' }));
    await waitFor(() => expect(api.mock.calls.some((c) => c[1]?.method === 'POST')).toBe(true));
    expect(JSON.parse(api.mock.calls.find((c) => c[1]?.method === 'POST')![1].body)).toEqual({ spread: true });
  });

  it('a store where the manual mode is off says so and draws no controls', async () => {
    api.mockResolvedValue({ ...STATE, doors: { assign: false, pick: false } });
    render(<SupervisorAssign />);
    expect(await screen.findByText(/مش شغّال/)).toBeTruthy();
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('a refused read is said, with a retry', async () => {
    api.mockRejectedValue(new Error('ما عندك صلاحية'));
    render(<SupervisorAssign />);
    expect(await screen.findByText('ما عندك صلاحية')).toBeTruthy();
    expect(screen.getByRole('button', { name: /جرّب/ })).toBeTruthy();
  });
});

describe('«البنات بيختاروا»', () => {
  it('«اسحبيه» posts the order to the pick door and reports', async () => {
    api.mockImplementation(async (url: string, init?: { method?: string }) =>
      init?.method === 'POST' ? { orderId: 'o1', gotInstead: false } : { open: true, queue: [{ id: 'o1', orderNumber: 'N-1', createdAt: '', product: null, city: null }] }
    );
    const onPicked = vi.fn();
    render(<AgentPick onPicked={onPicked} />);
    fireEvent.click(await screen.findByRole('button', { name: 'اسحبيه' }));
    expect(await screen.findByText('صار بإيدك')).toBeTruthy();
    expect(onPicked).toHaveBeenCalledWith('o1');
    expect(api.mock.calls.find((c) => c[1]?.method === 'POST')![0]).toBe('/api/confirmation/distribution/manual/pick');
  });

  it('a cap or pace refusal is printed as it came', async () => {
    api.mockImplementation(async (_u: string, init?: { method?: string }) => {
      if (init?.method === 'POST') throw new Error('سحبت كتير — استني');
      return { open: true, queue: [{ id: 'o1', orderNumber: 'N-1', createdAt: '', product: null, city: null }] };
    });
    render(<AgentPick />);
    fireEvent.click(await screen.findByRole('button', { name: 'اسحبيه' }));
    expect(await screen.findByText('سحبت كتير — استني')).toBeTruthy();
  });

  it('when the agents do not pick, the list is closed and says so', async () => {
    api.mockResolvedValue({ open: false, queue: [] });
    render(<AgentPick />);
    expect(await screen.findByText(/مش مفتوح/)).toBeTruthy();
    expect(screen.queryByRole('button')).toBeNull();
  });
});
