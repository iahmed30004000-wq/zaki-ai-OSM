// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import React from 'react';

/**
 * The continuous win-back WITHOUT THE CONSOLE (the owner, 11/12/2026): the three switches that had no screen — the store's new win-back rules, the shared pool and the automatic
 * backlog release (time · daily amount · which end first) — go through the engine's one switch door, shut for whoever the server says may not move them.
 */
const { api } = vi.hoisted(() => ({ api: vi.fn() }));
vi.mock('@/lib/api-client', () => ({ apiJson: (...a: unknown[]) => api(...a) }));
vi.mock('@/components/ui/Toast', () => ({ useToast: () => ({ failed: vi.fn(), done: vi.fn(), warn: vi.fn() }) }));

import { WinbackBucketControls } from './WinbackBucketControls';

const DOOR = '/api/settings/confirmation-center/rules-engine/switch';
const bucket = (over: Record<string, unknown> = {}) => ({
  rulesEngineSwitch: {
    winbackPull: true, winbackDesk: true, winbackDeskUnreadable: false, winbackPause: { enabled: false, newWaiting: null },
    winbackRules: false, winbackPool: false, winbackRelease: { enabled: false, time: null, max: null, order: 'OLDEST' },
    canSwitch: true, unreadable: false, ...over,
  },
});
let stored = bucket();
const puts = () => api.mock.calls.filter((c) => c[1]?.method === 'PUT').map((c) => [c[0], JSON.parse(c[1].body)]);

beforeEach(() => {
  vi.clearAllMocks();
  stored = bucket();
  api.mockImplementation(async () => stored);
});
afterEach(cleanup);

describe('the three switches and the release’s numbers', () => {
  it('«قواعد الاسترجاع الجديدة» and «المخزن المشترك» each send their own key', async () => {
    render(<WinbackBucketControls />);
    fireEvent.click(await screen.findByRole('checkbox', { name: /قواعد الاسترجاع الجديدة: موقّفة/ }));
    await waitFor(() => expect(puts()).toHaveLength(1));
    fireEvent.click(screen.getByRole('checkbox', { name: /المخزن المشترك.*موقّف/ }));
    await waitFor(() => expect(puts()).toHaveLength(2));
    expect(puts()).toEqual([[DOOR, { winbackRules: true }], [DOOR, { winbackPool: true }]]);
  });

  it('the release goes with the time, the amount and the order the owner typed — newest first is one choice away', async () => {
    render(<WinbackBucketControls />);
    fireEvent.change(await screen.findByLabelText('ساعة النزول'), { target: { value: '09:30' } });
    fireEvent.change(screen.getByLabelText('العدد اليومي (1 لـ 500)'), { target: { value: '300' } });
    fireEvent.change(screen.getByLabelText('ترتيب النزول'), { target: { value: 'NEWEST' } });
    fireEvent.click(screen.getByRole('button', { name: 'احفظ النزول' }));
    await waitFor(() => expect(puts()).toHaveLength(1));
    expect(puts()).toEqual([[DOOR, { winbackRelease: { enabled: true, time: '09:30', max: 300, order: 'NEWEST' } }]]);
  });

  it('turning the release off sends only { enabled: false } — its time and amount stay stored', async () => {
    stored = bucket({ winbackRelease: { enabled: true, time: '09:00', max: 500, order: 'OLDEST' } });
    render(<WinbackBucketControls />);
    fireEvent.click(await screen.findByRole('checkbox', { name: /نزول المتراكم تلقائياً: شغّال/ }));
    await waitFor(() => expect(puts()).toHaveLength(1));
    expect(puts()).toEqual([[DOOR, { winbackRelease: { enabled: false } }]]);
  });

  it('NEGATIVE: whoever may not move the switch sees them all shut', async () => {
    stored = bucket({ canSwitch: false });
    render(<WinbackBucketControls />);
    for (const name of [/قواعد الاسترجاع الجديدة/, /المخزن المشترك/, /نزول المتراكم/]) expect((await screen.findByRole('checkbox', { name }) as HTMLInputElement).disabled).toBe(true);
    expect((screen.getByRole('button', { name: 'احفظ النزول' }) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByLabelText('ترتيب النزول') as HTMLSelectElement).disabled).toBe(true);
  });
});
