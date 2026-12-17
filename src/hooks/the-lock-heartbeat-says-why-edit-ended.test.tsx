// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, renderHook } from '@testing-library/react';

/**
 * ═══════════════════════════════════════════════════════════════════════
 * THE LOCK'S HEARTBEAT NEVER SENDS HER AWAY — AND SAYS WHY EDIT MODE ENDED (A-134, audit F-49).
 *
 * The order window renews its editing lock every 45 seconds while she types. A 401 on that renewal sent the whole tab to the
 * sign-in — a request she never pressed, at a moment she was typing. Now it is a background request: edit mode ends, the
 * reason is handed to the window to say (the server's Arabic, or the window's own sentence), the tab stays, and keeping a lock
 * alive does not move the header's counters.
 * ═══════════════════════════════════════════════════════════════════════
 */

vi.mock('@/context/AppContext', () => ({ useApp: () => ({ currentUser: { id: 'u1' }, t: { actionError: 'خطأ', editingBy: 'محجوز' } }) }));

import { LOCK_ENDED_SIGNED_OUT, useOrderOwnership } from './useOrderOwnership';

let href = '';
let renewal: () => Response;
const fetchMock = vi.fn(async (_url: string, init?: RequestInit) =>
  init?.method === 'PUT' ? renewal() : new Response(JSON.stringify({ lockExpiresAt: null }), { status: 200 })
);
const heard = vi.fn();

beforeEach(() => {
  vi.useFakeTimers();
  href = '';
  Object.defineProperty(window, 'location', {
    configurable: true,
    value: {
      get href() {
        return href;
      },
      set href(to: string) {
        href = to;
      },
    },
  });
  fetchMock.mockClear();
  heard.mockClear();
  window.addEventListener('zaki:work-changed', heard);
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => {
  window.removeEventListener('zaki:work-changed', heard);
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

async function editing() {
  const hook = renderHook(() => useOrderOwnership('o-1'));
  await act(async () => void (await hook.result.current.acquireLock('o-1')));
  expect(hook.result.current.inEditMode).toBe(true);
  return hook;
}
const beat = () => act(async () => void (await vi.advanceTimersByTimeAsync(45_000)));

describe('the heartbeat', () => {
  it('a 401 on the renewal: edit mode ends, the sentence is handed to the window, the tab stays, no counter moves', async () => {
    renewal = () => new Response(JSON.stringify({ error: 'Unauthorized' }), { status: 401 });
    const { result } = await editing();
    await act(async () => void (await vi.advanceTimersByTimeAsync(3_000)));
    heard.mockClear(); // the acquire itself is her press, and may move the counters
    await beat();
    expect(fetchMock.mock.calls.filter(([, init]) => (init as RequestInit)?.method === 'PUT')).toHaveLength(1);
    expect(result.current.inEditMode).toBe(false);
    expect(result.current.lockEnded).toBe(LOCK_ENDED_SIGNED_OUT);
    expect(href, 'تجديد القفل ودّاها على صفحة الدخول وهي عم تكتب').toBe('');
    await act(async () => void (await vi.advanceTimersByTimeAsync(15_000)));
    expect(heard, 'تجديد القفل حرّك عدّادات الهيدر').not.toHaveBeenCalled();
    // …and once the window has said it, it is cleared.
    act(() => result.current.clearLockEnded());
    expect(result.current.lockEnded).toBeNull();
  });

  it('a missing store (400) or a lost lock is said in the server’s words', async () => {
    renewal = () => new Response(JSON.stringify({ code: 'STORE_REQUIRED', errorAr: 'اختاري المتجر من جديد' }), { status: 400 });
    const { result } = await editing();
    await beat();
    expect(result.current.inEditMode).toBe(false);
    expect(result.current.lockEnded).toBe('اختاري المتجر من جديد');
    expect(href, 'تجديد القفل ودّاها على اختيار المتجر').toBe('');
  });

  it('NEGATIVE: a renewal the server took keeps her editing and says nothing', async () => {
    renewal = () => new Response('{}', { status: 200 });
    const { result } = await editing();
    await beat();
    expect(result.current.inEditMode).toBe(true);
    expect(result.current.lockEnded).toBeNull();
  });
});

describe('the order window says it', () => {
  it('reads `lockEnded` and puts it where its other answers are (`setActionFeedback`), then clears it', async () => {
    const { readFileSync } = await import('node:fs');
    const src = readFileSync('src/components/orders/OrderDetailModal.tsx', 'utf8');
    expect(src).toMatch(/const \{ lockEnded, clearLockEnded \} = ownership;/);
    expect(src).toMatch(/setActionFeedback\(\{ type: 'error', text: lockEnded \}\);\s*clearLockEnded\(\);/);
  });
});
