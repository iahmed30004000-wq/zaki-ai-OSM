// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import React from 'react';

/**
 * «شاشة البنات الجديدة»: ON asks first, «إطفاء» is one press with no question, and without the key the card offers nothing.
 */
const { apiJson, confirm } = vi.hoisted(() => ({ apiJson: vi.fn(), confirm: vi.fn() }));
vi.mock('@/lib/api-client', () => ({ apiJson: (...a: unknown[]) => apiJson(...a) }));
vi.mock('@/components/ui/Confirm', () => ({ useConfirm: () => confirm }));

import { AGENT_FLOW_DOOR, AgentFlowCard } from './AgentFlowCard';

const view = (flow: 'OLD' | 'NEW', over: Record<string, unknown> = {}) => ({ agentFlow: { storeId: 's1', flow, canSwitch: true, unreadable: false, switchKeyLabel: 'تبديل', ...over } });
const puts = () => apiJson.mock.calls.filter((c) => (c[1] as { method?: string } | undefined)?.method === 'PUT').map((c) => [c[0], JSON.parse((c[1] as { body: string }).body)]);

beforeEach(() => {
  apiJson.mockReset();
  confirm.mockReset();
});
afterEach(cleanup);

describe('the switch', () => {
  it('«إطفاء» is ONE press: no question, the door is told OLD at once', async () => {
    apiJson.mockImplementation(async (_u: string, init?: { method?: string }) => view(init?.method === 'PUT' ? 'OLD' : 'NEW'));
    render(<AgentFlowCard />);
    fireEvent.click(await screen.findByRole('button', { name: /إطفاء/ }));
    await screen.findByRole('button', { name: 'شغّل الشاشة الجديدة' });
    expect(confirm).not.toHaveBeenCalled();
    expect(puts()).toEqual([[AGENT_FLOW_DOOR, { flow: 'OLD' }]]);
  });

  it('turning it ON asks first — and «لا» sends nothing', async () => {
    apiJson.mockImplementation(async (_u: string, init?: { method?: string }) => view(init?.method === 'PUT' ? 'NEW' : 'OLD'));
    confirm.mockResolvedValueOnce(false).mockResolvedValueOnce(true);
    render(<AgentFlowCard />);
    fireEvent.click(await screen.findByRole('button', { name: 'شغّل الشاشة الجديدة' }));
    await waitFor(() => expect(confirm).toHaveBeenCalledTimes(1));
    expect(puts()).toEqual([]);
    fireEvent.click(screen.getByRole('button', { name: 'شغّل الشاشة الجديدة' }));
    await screen.findByRole('button', { name: /إطفاء/ });
    expect(puts()).toEqual([[AGENT_FLOW_DOOR, { flow: 'NEW' }]]);
  });

  it('NEGATIVE: without the key there is no button, only the key’s name', async () => {
    apiJson.mockResolvedValue(view('NEW', { canSwitch: false }));
    render(<AgentFlowCard />);
    await screen.findByText(/«تبديل»/);
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('NEGATIVE: a refused read draws nothing at all', async () => {
    apiJson.mockRejectedValue(new Error('403'));
    const { container } = render(<AgentFlowCard />);
    await waitFor(() => expect(apiJson).toHaveBeenCalled());
    expect(container.innerHTML).toBe('');
  });
});
