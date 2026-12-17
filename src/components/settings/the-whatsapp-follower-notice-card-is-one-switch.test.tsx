// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import React from 'react';

/**
 * «إشعار رسائل واتساب للمتابِعة» on «الربط» (17/12): one kit switch, as the server reads it (ON by default), saved with one PUT by
 * a holder of `whatsapp.manage`; read-only for anybody else; drawn not at all when the setting cannot be read.
 */
const h = vi.hoisted(() => ({ apiJson: vi.fn(), can: { manage: true } }));
vi.mock('@/lib/api-client', () => ({ apiJson: (...a: unknown[]) => h.apiJson(...a) }));
vi.mock('@/hooks/useCan', () => ({ useCan: (k: string) => k === 'whatsapp.manage' && h.can.manage }));

import { WhatsAppFollowerNoticeCard } from './WhatsAppFollowerNoticeCard';

beforeEach(() => {
  h.apiJson.mockReset();
  h.can.manage = true;
  h.apiJson.mockImplementation(async (_url: string, init?: RequestInit) => (init?.method === 'PUT' ? JSON.parse(String(init.body)) : { on: true }));
});
afterEach(cleanup);

describe('the follower notice card', () => {
  it('shows the switch ON as read, and turning it off sends one PUT', async () => {
    render(<WhatsAppFollowerNoticeCard />);
    const sw = (await screen.findByRole('switch')) as HTMLInputElement;
    expect(sw.checked).toBe(true);
    expect(screen.getByText('إشعار رسائل واتساب للمتابِعة')).toBeTruthy();
    await act(async () => { fireEvent.click(sw); });
    const puts = h.apiJson.mock.calls.filter(([, i]) => (i as RequestInit | undefined)?.method === 'PUT');
    expect(puts).toHaveLength(1);
    expect(puts[0][0]).toBe('/api/settings/whatsapp-follower-notice');
    expect(JSON.parse(String((puts[0][1] as RequestInit).body))).toEqual({ on: false });
    expect(((await screen.findByRole('switch')) as HTMLInputElement).checked).toBe(false);
  });

  it('without whatsapp.manage the switch cannot be moved', async () => {
    h.can.manage = false;
    render(<WhatsAppFollowerNoticeCard />);
    expect(((await screen.findByRole('switch')) as HTMLInputElement).disabled).toBe(true);
  });

  it('a setting that cannot be read draws nothing', async () => {
    h.apiJson.mockRejectedValue(new Error('x'));
    const { container } = render(<WhatsAppFollowerNoticeCard />);
    await act(async () => {});
    expect(container.textContent).toBe('');
  });
});
