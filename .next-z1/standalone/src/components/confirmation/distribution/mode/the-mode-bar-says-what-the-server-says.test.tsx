// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import React from 'react';

/** The bar and the chip: the server's mode, since and AI refusal are shown as given; a switch is confirmed first and sent with `confirm: true`; a refusal is said as it came. */
const { api, confirm } = vi.hoisted(() => ({ api: vi.fn(), confirm: vi.fn() }));
vi.mock('@/lib/api-client', () => ({ apiJson: (...a: unknown[]) => api(...a) }));
vi.mock('@/components/ui/Confirm', () => ({ useConfirm: () => confirm }));

import { ModeBar } from './ModeBar';
import { ModeIndicator } from './ModeIndicator';

const STATE = { storeId: 's1', mode: 'RULES', manualSubMode: 'SUPERVISOR_ASSIGNS', since: '2026-11-30T09:00:00Z', pendingRules: false, canSwitch: true, unreadable: false, aiRefusedAr: 'الوضع الذكي لسا ما انبنى' };
const serve = (over: object = {}) => api.mockImplementation(async (_u: string, init?: { method?: string; body?: string }) =>
  init?.method === 'PUT' ? { mode: { ...STATE, ...over, mode: JSON.parse(init.body!).mode, manualSubMode: JSON.parse(init.body!).manualSubMode ?? 'SUPERVISOR_ASSIGNS' }, changed: true } : { mode: { ...STATE, ...over } });

const puts = () => api.mock.calls.filter((c) => c[1]?.method === 'PUT');
beforeEach(() => { api.mockReset(); confirm.mockReset(); confirm.mockResolvedValue(true); serve(); });
afterEach(cleanup);

describe('ModeBar', () => {
  it('shows the active mode, since, three equal buttons and the validator’s AI sentence (AI not offered)', async () => {
    render(<ModeBar />);
    expect(await screen.findByText(/شغّال هلّق: بالقواعد/)).toBeTruthy();
    expect(screen.getByText('الوضع الذكي لسا ما انبنى')).toBeTruthy();
    const group = screen.getByRole('group', { name: 'اختار الوضع' });
    expect(group.className).toContain('grid-cols-3');
    expect(group.querySelectorAll('button')).toHaveLength(3);
    expect((screen.getByRole('button', { name: 'ذكي' }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.queryByRole('group', { name: 'طريقة اليدوي' })).toBeNull();
  });
  it('a switch asks first, and sends confirm: true', async () => {
    render(<ModeBar />);
    fireEvent.click(await screen.findByRole('button', { name: 'يدوي' }));
    await waitFor(() => expect(puts()).toHaveLength(1));
    expect(confirm).toHaveBeenCalledTimes(1);
    const [, init] = puts()[0];
    expect(JSON.parse(init.body)).toMatchObject({ mode: 'MANUAL', confirm: true });
    expect(await screen.findByText(/صار الوضع «يدوي/)).toBeTruthy();
  });
  it('a declined confirm sends nothing', async () => {
    confirm.mockResolvedValue(false);
    render(<ModeBar />);
    fireEvent.click(await screen.findByRole('button', { name: 'يدوي' }));
    await waitFor(() => expect(confirm).toHaveBeenCalled());
    expect(puts()).toHaveLength(0);
  });
  it('a viewer without the key cannot press, and is told why', async () => {
    serve({ canSwitch: false });
    render(<ModeBar />);
    await screen.findByText(/شغّال هلّق/);
    expect((screen.getByRole('button', { name: 'يدوي' }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText(/صلاحية «تبديل وضع التوزيع»/)).toBeTruthy();
  });
  it('a refusal of the server is said as it came', async () => {
    api.mockImplementation(async (_u: string, init?: { method?: string }) => {
      if (init?.method === 'PUT') throw new Error('في تعارض بالقواعد');
      return { mode: STATE };
    });
    render(<ModeBar />);
    fireEvent.click(await screen.findByRole('button', { name: 'يدوي' }));
    expect(await screen.findByText('في تعارض بالقواعد')).toBeTruthy();
  });
  it('under MANUAL the sub-mode switch moves only the sub-mode', async () => {
    serve({ mode: 'MANUAL' });
    render(<ModeBar />);
    fireEvent.click(await screen.findByRole('button', { name: 'البنات بيختاروا' }));
    await waitFor(() => expect(puts()).toHaveLength(1));
    expect(JSON.parse(puts()[0][1].body)).toMatchObject({ mode: 'MANUAL', manualSubMode: 'AGENTS_PICK', confirm: true });
  });
});

describe('ModeIndicator', () => {
  it('says «شغّال هلّق» with the mode and since', async () => {
    render(<ModeIndicator />);
    expect(await screen.findByText(/شغّال هلّق: بالقواعد/)).toBeTruthy();
    expect(screen.getByText(/^من /)).toBeTruthy();
  });
  it('an unknown start is said, not invented', async () => {
    serve({ since: null });
    render(<ModeIndicator />);
    expect(await screen.findByText('من قبل ما نسجّل')).toBeTruthy();
  });
});
