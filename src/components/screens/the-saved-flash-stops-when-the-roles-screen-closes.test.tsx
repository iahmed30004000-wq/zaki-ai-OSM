// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import React from 'react';

/**
 * ═══════════════════════════════════════════════════════════════════════
 * «تم الحفظ بنجاح» GOES AWAY BY ITSELF — AND ITS TIMER DIES WITH THE SCREEN.
 *
 * The roles screen shows the line for 2.5 seconds after a save. The timer
 * that hides it was never cleared: a person who saved and left at once (or a
 * test that ended at once) left it running, and it fired into a screen that
 * was gone — in CI, after the test environment was torn down, as
 * «ReferenceError: window is not defined» on an unrelated PR.
 *
 *   · mounted, the line still goes away after 2.5 seconds;
 *   · unmounted before that, the timer never fires.
 * ═══════════════════════════════════════════════════════════════════════
 */

vi.mock('next/navigation', () => ({ usePathname: () => '/admin/permissions', useRouter: () => ({ push: vi.fn() }) }));
vi.mock('@/components/ui/Toast', () => ({ useToast: () => ({ failed: vi.fn(), done: vi.fn() }) }));
vi.mock('@/components/ui/Confirm', () => ({ useConfirm: () => vi.fn(async () => true), useTell: () => vi.fn() }));
vi.mock('@/context/AppContext', () => ({
  useApp: () => ({
    locale: 'ar',
    t: {},
    currentUser: { id: 'u0', role: 'SUPER_ADMIN', permissions: [], status: 'ACTIVE' },
  }),
}));

import { PermissionsScreen } from './PermissionsScreen';

const VERSION = '2026-10-28T10:00:00.000Z';
const ROLE = {
  id: 'r1',
  name: 'دور تجربة',
  usersCount: 2,
  isSystem: false,
  createdAt: VERSION,
  updatedAt: VERSION,
  permissions: [{ permission: 'orders.view', scope: 'ALL_COMPANY', scopeIds: [] }],
};
const FLASH_MS = 2500;
const SAVED = 'تم الحفظ بنجاح';

/** Every run of the flash's own timer (the one set for 2.5 seconds), counted. */
let flashFired: ReturnType<typeof vi.fn<() => void>>;

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  flashFired = vi.fn<() => void>();
  const fakeSet = globalThis.setTimeout;
  vi.spyOn(globalThis, 'setTimeout').mockImplementation(((fn: (...a: unknown[]) => void, ms?: number, ...rest: unknown[]) =>
    fakeSet(
      ms === FLASH_MS
        ? (...a: unknown[]) => {
            flashFired();
            fn(...a);
          }
        : fn,
      ms,
      ...rest
    )) as unknown as typeof setTimeout);
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init?: { method?: string }) => {
      const method = init?.method ?? 'GET';
      if (String(url).includes('/default')) return { ok: true, status: 200, json: async () => ({ available: false }) };
      if (method === 'PATCH') return { ok: true, status: 200, json: async () => ({ success: true }) };
      if (String(url).startsWith('/api/categories')) return { ok: true, status: 200, json: async () => ({ categories: [] }) };
      return { ok: true, status: 200, json: async () => ({ roles: [ROLE] }) };
    })
  );
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

async function saveTheRole() {
  await waitFor(() => expect(screen.queryByText('دور تجربة')).not.toBeNull());
  fireEvent.click(await screen.findByText('تعديل'));
  await waitFor(() => expect(screen.queryByText('حفظ التغييرات')).not.toBeNull());
  fireEvent.click(screen.getByText('حفظ التغييرات'));
  await waitFor(() => expect(screen.queryByText(SAVED)).not.toBeNull());
}

describe('the saved line on the roles screen', () => {
  it('goes away by itself after 2.5 seconds while the screen is open', async () => {
    render(<PermissionsScreen />);
    await saveTheRole();
    await act(async () => {
      vi.advanceTimersByTime(FLASH_MS + 100);
    });
    expect(flashFired).toHaveBeenCalledTimes(1);
    expect(screen.queryByText(SAVED)).toBeNull();
  });

  it('NEGATIVE: closed before that, its timer never fires into a screen that is gone', async () => {
    const { unmount } = render(<PermissionsScreen />);
    await saveTheRole();
    unmount();
    vi.advanceTimersByTime(FLASH_MS * 2);
    expect(flashFired, 'the flash timer fired after the screen was closed').not.toHaveBeenCalled();
  });
});
