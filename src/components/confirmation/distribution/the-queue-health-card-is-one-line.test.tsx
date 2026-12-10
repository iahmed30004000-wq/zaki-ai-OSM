// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import React from 'react';

/** «صحة الطابور» on «التوزيع»: one line that links to the queue screen, with the server's alert count; nothing when the board would draw nothing. */
const { api } = vi.hoisted(() => ({ api: vi.fn() }));
vi.mock('@/lib/api-client', () => ({ apiJson: (...a: unknown[]) => api(...a) }));

import { QueueHealthLink } from './QueueHealthLink';

beforeEach(() => { api.mockReset(); });
afterEach(cleanup);

describe('QueueHealthLink', () => {
  it('is one link to /confirmation/queue and shows the number of alerts', async () => {
    api.mockResolvedValue({ enabled: true, alerts: [{ kind: 'a', title: 't', message: 'm' }, { kind: 'b', title: 't', message: 'm' }] });
    render(<QueueHealthLink />);
    const link = await screen.findByRole('link');
    expect(link.getAttribute('href')).toBe('/confirmation/queue');
    expect(link.textContent).toContain('صحة الطابور');
    expect(link.textContent).toContain('2 تنبيهات');
    expect(api).toHaveBeenCalledWith('/api/confirmation/health');
  });
  it('without alerts there is no chip', async () => {
    api.mockResolvedValue({ enabled: true, alerts: [] });
    render(<QueueHealthLink />);
    const link = await screen.findByRole('link');
    expect(link.textContent).not.toContain('تنبيه');
  });
  it.each([
    ['the switch is off', { enabled: false }],
    ['an odd answer', 'nope'],
  ])('draws nothing when %s', async (_n, answer) => {
    api.mockResolvedValue(answer);
    render(<QueueHealthLink />);
    await waitFor(() => expect(api).toHaveBeenCalled());
    expect(screen.queryByRole('link')).toBeNull();
  });
  it('draws nothing when the door refuses (403) or fails', async () => {
    api.mockImplementation(() => Promise.reject(new Error('403')));
    render(<QueueHealthLink />);
    await waitFor(() => expect(api).toHaveBeenCalled());
    expect(screen.queryByRole('link')).toBeNull();
  });
  it('on the board it is a switch (not a link back to the board) that reports its state', async () => {
    api.mockResolvedValue({ enabled: true, alerts: [{ kind: 'a', title: 't', message: 'm' }] });
    const onToggle = vi.fn();
    const { rerender } = render(<QueueHealthLink open={false} onToggle={onToggle} />);
    const button = await screen.findByRole('button');
    expect(screen.queryByRole('link')).toBeNull();
    expect(button.getAttribute('aria-expanded')).toBe('false');
    expect(button.textContent).toContain('تنبيه');
    fireEvent.click(button);
    expect(onToggle).toHaveBeenCalledTimes(1);
    rerender(<QueueHealthLink open onToggle={onToggle} />);
    expect(screen.getByRole('button').getAttribute('aria-expanded')).toBe('true');
  });
});
