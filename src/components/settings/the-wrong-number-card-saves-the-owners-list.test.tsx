// @vitest-environment jsdom
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';

/**
 * DEFINITION OF DONE — the «رقم خاطئ» card draws the server's list (two switches for the moderator and the replies system, the rest in a box), saves exactly
 * `{ sources }` to its one door, says «انحفظ» or the server's sentence, and offers no save to someone the server says may not.
 */
const { apiJson } = vi.hoisted(() => ({ apiJson: vi.fn() }));
vi.mock('@/lib/api-client', () => ({ apiJson: (...a: unknown[]) => apiJson(...a) }));

import { WrongNumberSourcesCard } from './WrongNumberSourcesCard';

const view = (over: Record<string, unknown> = {}) => ({ canManage: true, sources: ['MODERATOR', 'Landing Page'], defaults: ['MODERATOR', 'AIresponse'], sentence: 'جملة', ...over });
afterEach(() => { cleanup(); vi.clearAllMocks(); });

describe('WrongNumberSourcesCard', () => {
  it('draws the list, saves what is on screen, and says it saved', async () => {
    apiJson.mockResolvedValueOnce(view()).mockResolvedValueOnce({ sources: ['MODERATOR', 'AIresponse', 'Landing Page'] });
    render(<WrongNumberSourcesCard />);
    await screen.findByText(/المصادر اللي بترجع لصاحبها/);
    expect((screen.getByLabelText('طلبات المودريتور') as HTMLInputElement).checked).toBe(true);
    fireEvent.click(screen.getByLabelText('طلبات نظام الردود'));
    fireEvent.click(screen.getByText('احفظ'));
    await screen.findByText('انحفظ');
    const [url, init] = apiJson.mock.calls[1];
    expect(url).toBe('/api/settings/wrong-number-sources');
    expect(JSON.parse(init.body)).toEqual({ sources: ['MODERATOR', 'AIresponse', 'Landing Page'] });
  });

  it('shows the server’s sentence when it refuses', async () => {
    apiJson.mockResolvedValueOnce(view()).mockRejectedValueOnce(new Error('القائمة أطول من اللازم'));
    render(<WrongNumberSourcesCard />);
    fireEvent.click(await screen.findByText('احفظ'));
    await waitFor(() => expect(screen.getByText('القائمة أطول من اللازم')).toBeTruthy());
  });

  it('NEGATIVE: no save for someone who may not manage', async () => {
    apiJson.mockResolvedValueOnce(view({ canManage: false }));
    render(<WrongNumberSourcesCard />);
    await screen.findByText('الحفظ للمالك فقط.');
    expect(screen.queryByText('احفظ')).toBeNull();
  });
});
