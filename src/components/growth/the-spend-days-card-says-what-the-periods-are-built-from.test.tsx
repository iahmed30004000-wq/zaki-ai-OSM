// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import React from 'react';

/**
 * «الأيام المسحوبة» (26/12): per ad account, how many days it holds; a warning when it holds fewer than HER number; «اسحب آخر N يوم» with that
 * number — and it is drawn without the button for somebody who cannot manage campaigns.
 */
const { api, toast } = vi.hoisted(() => ({ api: vi.fn(), toast: { done: vi.fn(), failed: vi.fn() } }));
vi.mock('@/lib/api-client', () => ({ apiJson: (...a: unknown[]) => api(...a) }));
vi.mock('@/components/ui/Toast', () => ({ useToast: () => toast }));

import { SpendDaysCard } from './SpendDaysCard';

const held = {
  limits: { min: 7, max: 90, default: 31 },
  accounts: [
    { id: 'a1', name: 'كيوان سوريا', platform: 'META', days: 7, firstDay: '2026-12-20', lastDay: '2026-12-26', spanDays: 7, pulledAt: '2026-12-26T06:00:00Z' },
    { id: 'a2', name: 'حساب الأردن', platform: 'META', days: 31, firstDay: '2026-11-26', lastDay: '2026-12-26', spanDays: 31, pulledAt: null },
  ],
};

beforeEach(() => {
  vi.clearAllMocks();
  api.mockImplementation(async (url: string, init?: { method?: string }) =>
    init?.method === 'POST' ? { days: 60, rows: 300, errors: [] } : held
  );
});
afterEach(cleanup);

describe('the card', () => {
  it('says, per account, how many days it holds and from which day to which', async () => {
    render(<SpendDaysCard mayManage onPulled={vi.fn()} />);
    await screen.findByText('كيوان سوريا');
    expect(screen.getByText('7 يوم · 2026-12-20 → 2026-12-26')).toBeTruthy();
    expect(screen.getByText('31 يوم · 2026-11-26 → 2026-12-26')).toBeTruthy();
  });

  it('warns an account that holds fewer days than her number — and only that one', async () => {
    render(<SpendDaysCard mayManage onPulled={vi.fn()} />);
    await screen.findByText('كيوان سوريا');
    expect(screen.getByText('أقل من 31 يوم — أي فترة أطول من 7 يوم بتعطي نفس الرقم')).toBeTruthy();
    expect(screen.getAllByText(/أقل من/)).toHaveLength(1);
    fireEvent.change(screen.getByLabelText('عدد الأيام'), { target: { value: '5' } });
    expect(screen.queryByText(/أقل من/)).toBeNull();
  });

  it('«اسحب آخر N يوم» sends HER number, then reads the days again and tells the screen', async () => {
    const onPulled = vi.fn();
    render(<SpendDaysCard mayManage onPulled={onPulled} />);
    await screen.findByText('كيوان سوريا');
    fireEvent.change(screen.getByLabelText('عدد الأيام'), { target: { value: '60' } });
    api.mockClear();
    fireEvent.click(screen.getByRole('button', { name: 'اسحب آخر 60 يوم' }));
    await waitFor(() => expect(onPulled).toHaveBeenCalledTimes(1));
    const post = api.mock.calls.find((c) => (c[1] as { method?: string } | undefined)?.method === 'POST')!;
    expect(post[0]).toBe('/api/growth/campaigns/spend-days');
    expect(JSON.parse((post[1] as { body: string }).body)).toEqual({ days: 60 });
    await screen.findByText(/سُحب آخر 60 يوم — 300 سطر/);
  });

  it('a cut answer is said, with the account named', async () => {
    api.mockImplementation(async (_u: string, init?: { method?: string }) =>
      init?.method === 'POST' ? { days: 90, rows: 5, errors: [], truncated: ['كيوان سوريا'] } : held
    );
    render(<SpendDaysCard mayManage onPulled={vi.fn()} />);
    await screen.findByText('كيوان سوريا');
    fireEvent.click(screen.getByRole('button', { name: /اسحب آخر/ }));
    await screen.findByText(/ميتا قطعت الجواب لـكيوان سوريا/);
  });

  it('NEGATIVE: without «إدارة الحملات» the days are shown and there is no button; with no account there is no card', async () => {
    render(<SpendDaysCard mayManage={false} onPulled={vi.fn()} />);
    await screen.findByText('كيوان سوريا');
    expect(screen.queryByRole('button')).toBeNull();
    cleanup();
    api.mockImplementation(async () => ({ limits: held.limits, accounts: [] }));
    const { container } = render(<SpendDaysCard mayManage onPulled={vi.fn()} />);
    await waitFor(() => expect(api).toHaveBeenCalled());
    expect(container.textContent).toBe('');
  });
});
