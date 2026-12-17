// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import React from 'react';

/**
 * AUDIT PROOF (frontend) — «اسحب الطلب التالي» IN THE PALETTE (Ctrl+K) IS ONE PULL PER PRESS.
 *
 * The pull screen's own button is held while a pull is in the air (`PullPanel.tsx`: `disabled={… pulling …}`). The palette's row
 * is not: `run: (ctx) => void pullNext(ctx)` and `ctx.working(true)` only lights a spinner. Enter twice (or a double click) is
 * two `POST /api/confirmation/pull` in the air at once — and the door's rule «سجّل محاولة اتصال على الطلب … قبل سحب طلب جديد» is
 * read from her counts INSIDE each pull's own transaction (`confirmation-queue.ts`: `ownedCounts` → `pullRefusal`), with no lock
 * on the agent, so two pulls that start together both see «nothing untouched».
 *
 * Asserts the CORRECT behaviour (one request while the first is unanswered), so it fails today.
 */

const { apiJson, push } = vi.hoisted(() => ({ apiJson: vi.fn(), push: vi.fn() }));

vi.mock('@/lib/api-client', () => ({ apiJson: (...a: unknown[]) => apiJson(...a), apiFetch: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push, replace: vi.fn(), refresh: vi.fn() }) }));
vi.mock('@/lib/sign-out', () => ({ signOut: vi.fn() }));

import { CommandPalette } from '@/components/shell/CommandPalette';

const pulls = () => apiJson.mock.calls.filter((c) => c[0] === '/api/confirmation/pull');

beforeEach(() => {
  vi.clearAllMocks();
  apiJson.mockImplementation((url: string, init?: RequestInit) => {
    if (url === '/api/palette' && !init?.method) return Promise.resolve({ facts: [], may: { pull: true, people: false, wide: false, create: [] } });
    // The pull is slow: it is still in the air when the second press lands.
    if (url === '/api/confirmation/pull') return new Promise(() => {});
    return Promise.resolve({});
  });
});
afterEach(cleanup);

describe('the palette command «اسحب الطلب التالي»', () => {
  it('pressed twice while the first pull is unanswered sends ONE pull', async () => {
    render(<CommandPalette groups={[]} canSearchRecords={false} canSwitchStore={false} open onClose={() => {}} />);
    const row = await screen.findByRole('button', { name: /اسحب الطلب التالي/ });

    await act(async () => {
      fireEvent.click(row);
    });
    await waitFor(() => expect(pulls()).toHaveLength(1));
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /اسحب الطلب التالي/ }));
    });

    expect(pulls()).toHaveLength(1);
  });

  it('and Enter twice on the lit row sends ONE pull', async () => {
    render(<CommandPalette groups={[]} canSearchRecords={false} canSwitchStore={false} open onClose={() => {}} />);
    await screen.findByRole('button', { name: /اسحب الطلب التالي/ });
    const box = screen.getByLabelText('ابحث أو انتقل أو نفّذ');
    // «اسحب» is the first row of an open, empty box for an account with nothing to create.
    await act(async () => {
      fireEvent.keyDown(box, { key: 'Enter' });
    });
    await act(async () => {
      fireEvent.keyDown(box, { key: 'Enter' });
    });
    expect(pulls()).toHaveLength(1);
  });
});

/* F-49 (A-031) — the other half: the guard lasts only while the pull is unanswered. A refused pull frees the row. */
describe('after the pull has answered', () => {
  it('a refused pull says why, and the next press pulls again', async () => {
    apiJson.mockImplementation((url: string, init?: RequestInit) => {
      if (url === '/api/palette' && !init?.method) return Promise.resolve({ facts: [], may: { pull: true, people: false, wide: false, create: [] } });
      if (url === '/api/confirmation/pull') return Promise.reject(new Error('سجّل محاولة اتصال على طلبك الحالي'));
      return Promise.resolve({});
    });
    render(<CommandPalette groups={[]} canSearchRecords={false} canSwitchStore={false} open onClose={() => {}} />);
    const row = await screen.findByRole('button', { name: /اسحب الطلب التالي/ });

    await act(async () => {
      fireEvent.click(row);
    });
    expect(await screen.findByText(/سجّل محاولة اتصال على طلبك الحالي/)).toBeTruthy();
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /اسحب الطلب التالي/ }));
    });
    await waitFor(() => expect(pulls()).toHaveLength(2));
  });
});
