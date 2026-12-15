// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import React from 'react';

/** «سكور التأكيد اليومي» on the card: OFF as it comes, no token or chat id anywhere, the presses go to the one door. */
const { apiJson } = vi.hoisted(() => ({ apiJson: vi.fn() }));
vi.mock('@/lib/api-client', () => ({ apiJson: (...a: unknown[]) => apiJson(...a) }));

import { ScoreDigestCard } from './ScoreDigestCard';

const VIEW = { enabled: false, recipientUsername: 'test_recipient', hour: 22, timezone: 'Asia/Amman', linked: false, lastSentDay: null, botConfigured: true, botUsername: 'zaki_score_bot' };

beforeEach(() => {
  apiJson.mockReset().mockImplementation(async (_u: string, init?: { method?: string; body?: string }) => {
    if (init?.method === 'POST') return { ok: true };
    if (init?.method === 'PUT') return { ...VIEW, ...JSON.parse(init.body as string) };
    return VIEW;
  });
});
afterEach(cleanup);

describe('the daily score card', () => {
  it('shows the switch OFF, the bot’s name, the recipient and the hour as they come', async () => {
    render(<ScoreDigestCard />);
    expect(await screen.findByText('سكور التأكيد اليومي')).toBeTruthy();
    expect((screen.getByRole('switch') as HTMLInputElement).checked).toBe(false);
    expect(screen.getByText('@zaki_score_bot')).toBeTruthy();
    expect((screen.getByLabelText('اسم مستخدم المستلم على تيليجرام') as HTMLInputElement).value).toBe('test_recipient');
    expect(screen.getByText(/المستلم لسا مش مربوط/)).toBeTruthy();
  });

  it('«اربط المستلم» and «ابعت تجربة» post their own action to the one door', async () => {
    render(<ScoreDigestCard />);
    fireEvent.click(await screen.findByText('اربط المستلم'));
    await waitFor(() => expect(apiJson.mock.calls.some((c) => c[1]?.method === 'POST' && JSON.parse(c[1].body).action === 'link')).toBe(true));
    fireEvent.click(await screen.findByText('ابعت تجربة'));
    await waitFor(() => expect(apiJson.mock.calls.some((c) => c[1]?.method === 'POST' && JSON.parse(c[1].body).action === 'test')).toBe(true));
  });

  it('draws nothing when the door answers something that is not its shape', async () => {
    apiJson.mockResolvedValue({ items: [] });
    const { container } = render(<ScoreDigestCard />);
    await waitFor(() => expect(apiJson).toHaveBeenCalled());
    expect(container.textContent).toBe('');
  });
});
