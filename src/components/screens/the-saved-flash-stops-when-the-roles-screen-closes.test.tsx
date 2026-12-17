// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import React from 'react';

/**
 * ═══════════════════════════════════════════════════════════════════════
 * «تم الحفظ بنجاح» GOES AWAY BY ITSELF — AND ITS TIMER DIES WITH THE SCREEN.
 *
 * The roles screen shows the line for 2.5 seconds after a save. The timer
 * that hid it was never cleared: a person who saved and left at once (or a
 * test that ended at once) left it running, and it fired into a screen that
 * was gone — in CI, after the test environment was torn down, as
 * «ReferenceError: window is not defined» on an unrelated PR.
 *
 *   · open, the line goes away 2.5 seconds after the save;
 *   · a second save restarts the 2.5 seconds, and the line ends once;
 *   · closed after the save, the timer never fires;
 *   · closed while the save is still in the air, no timer fires either.
 *
 * Pure fake timers: nothing here waits on the real clock, every second is
 * advanced by hand.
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
/** When set, the save waits until the test lets it answer. */
let holdSave: null | { release: () => void; promise: Promise<void> };

const ok = (body: unknown) => ({ ok: true, status: 200, json: async () => body });

beforeEach(() => {
  vi.useFakeTimers();
  flashFired = vi.fn<() => void>();
  holdSave = null;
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
      if (String(url).includes('/default')) return ok({ available: false });
      if (method === 'PATCH') {
        if (holdSave) await holdSave.promise;
        return ok({ success: true });
      }
      if (String(url).startsWith('/api/categories')) return ok({ categories: [] });
      return ok({ roles: [ROLE] });
    })
  );
});
afterEach(() => {
  cleanup();
  vi.clearAllTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

/** Let the answers already in hand land (promises and zero-delay timers), without moving the clock. */
async function settle() {
  for (let i = 0; i < 10; i++) {
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });
  }
}
/** Move the clock by hand. */
const advance = (ms: number) =>
  act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });

function hold() {
  let release!: () => void;
  const promise = new Promise<void>((r) => (release = r));
  holdSave = { release, promise };
}

/** Open the role and press save. Leaves the save answered and settled unless it is held. */
async function save() {
  await settle();
  fireEvent.click(screen.getByText('تعديل'));
  await settle();
  expect(screen.queryByText('حفظ التغييرات')).not.toBeNull();
  fireEvent.click(screen.getByText('حفظ التغييرات'));
  await settle();
}

describe('the saved line on the roles screen', () => {
  it('goes away by itself 2.5 seconds after the save, while the screen is open', async () => {
    render(<PermissionsScreen />);
    await save();
    expect(screen.queryByText(SAVED)).not.toBeNull();

    await advance(FLASH_MS - 100);
    expect(screen.queryByText(SAVED), 'went away too early').not.toBeNull();
    await advance(200);
    expect(flashFired).toHaveBeenCalledTimes(1);
    expect(screen.queryByText(SAVED)).toBeNull();
  });

  it('a second save a second later restarts the 2.5 seconds, and the line ends once', async () => {
    render(<PermissionsScreen />);
    await save();
    expect(screen.queryByText(SAVED)).not.toBeNull();
    await advance(1000);

    await save();
    expect(screen.queryByText(SAVED)).not.toBeNull();
    // 3 seconds after the first save — 2 after the second: still there.
    await advance(2000);
    expect(screen.queryByText(SAVED), 'the first save’s timer ended the second save’s line').not.toBeNull();
    expect(flashFired).not.toHaveBeenCalled();

    await advance(600);
    expect(screen.queryByText(SAVED)).toBeNull();
    expect(flashFired, 'the line ended more than once').toHaveBeenCalledTimes(1);
  });

  it('NEGATIVE: closed after the save, its timer never fires into a screen that is gone', async () => {
    const { unmount } = render(<PermissionsScreen />);
    await save();
    expect(screen.queryByText(SAVED)).not.toBeNull();
    unmount();
    await advance(FLASH_MS * 2);
    expect(flashFired, 'the flash timer fired after the screen was closed').not.toHaveBeenCalled();
  });

  it('NEGATIVE: closed while the save is still in the air, no timer fires when it answers', async () => {
    hold();
    const { unmount } = render(<PermissionsScreen />);
    await save();
    expect(screen.queryByText(SAVED), 'the save answered before it was let go').toBeNull();
    unmount();

    holdSave!.release();
    await settle();
    await advance(FLASH_MS * 2);
    expect(flashFired, 'a save that answered after the screen closed left its timer running').not.toHaveBeenCalled();
  });
});
