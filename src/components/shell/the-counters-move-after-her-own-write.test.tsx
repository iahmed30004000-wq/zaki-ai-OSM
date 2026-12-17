// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render } from '@testing-library/react';
import React from 'react';

/**
 * ═══════════════════════════════════════════════════════════════════════
 * HER OWN WRITE MOVES THE SHELL'S COUNTERS (A-136, audit F-49).
 *
 * The header's chips, the bell (and the sidebar badges it feeds) and the carts badge were read by their own clock only: she
 * confirmed her last order on «شغلي», the list said N−1 at once, and the chip above it said N for up to a minute. Now a write
 * of hers that the server accepted (`apiFetch`, not a read, not `background`) raises one event, and the three read again.
 *
 * COALESCED: the event comes once, a second and a half after her LAST write — ten presses inside a second are one read per
 * poller, not thirty — and through the gates each poller already has (a hidden tab does not ask).
 * ═══════════════════════════════════════════════════════════════════════
 */

vi.mock('next/link', () => ({
  default: ({ href, children }: { href: string; children: React.ReactNode }) => <a href={href}>{children}</a>,
}));

import { NotificationsProvider } from './NotificationsProvider';
import { MyWork } from './MyWork';
import { useNewCartsCount } from '@/hooks/useNewCartsCount';
import { apiFetch } from '@/lib/api-client';
import { inBackground } from '@/lib/background-request';

function setHidden(hidden: boolean) {
  Object.defineProperty(document, 'hidden', { value: hidden, configurable: true });
  Object.defineProperty(document, 'visibilityState', { value: hidden ? 'hidden' : 'visible', configurable: true });
}

const pass = (ms: number) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));

const READS = { work: '/api/me/work', bell: '/api/notifications', carts: '/api/abandoned-carts/summary' } as const;
const writeOk = { current: true };
const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
  if (init?.method && init.method !== 'GET') return new Response(JSON.stringify({ ok: writeOk.current }), { status: writeOk.current ? 200 : 409 });
  const body = url.includes('notifications') ? { notifications: [], unreadCount: 0, byRoute: {} } : url.includes('carts') ? { new: 2 } : { items: [] };
  return new Response(JSON.stringify(body), { status: 200 });
});
const readsOf = (url: string) => fetchMock.mock.calls.filter(([u, init]) => u === url && !(init as RequestInit | undefined)?.method).length;
const counts = () => ({ work: readsOf(READS.work), bell: readsOf(READS.bell), carts: readsOf(READS.carts) });

function Carts() {
  useNewCartsCount(true);
  return null;
}
const Shell = () => (
  <NotificationsProvider>
    <MyWork />
    <Carts />
  </NotificationsProvider>
);

/** Ten presses inside a second: ten writes the server accepted. */
const tenPresses = async (init: RequestInit & { background?: boolean } = { method: 'POST' }) => {
  for (let i = 0; i < 10; i++) {
    await act(async () => void (await apiFetch(`/api/orders/o-${i}/confirmation`, init)));
    await pass(90);
  }
};

/** Each test starts an hour after the last one's clock, so the ten-second floor of one test never holds back the next. */
let hour = 0;
beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(Date.UTC(2026, 11, 17, 8) + ++hour * 3_600_000);
  setHidden(false);
  writeOk.current = true;
  fetchMock.mockClear();
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('after her own write', () => {
  it('ten presses inside a second make ONE read per poller, a moment after the last one — not a minute later, not thirty reads', async () => {
    render(<Shell />);
    await pass(0);
    expect(counts(), 'كل عدّاد بيقرا مرة لما يفتح').toEqual({ work: 1, bell: 1, carts: 1 });

    await tenPresses();
    // Still pressing: nothing yet.
    expect(counts()).toEqual({ work: 1, bell: 1, carts: 1 });
    await pass(2_000);
    expect(counts(), 'العدّادات ما تحرّكت بعد شغلها').toEqual({ work: 2, bell: 2, carts: 2 });
    // …and nothing more until the clock's own minute.
    await pass(30_000);
    expect(counts()).toEqual({ work: 2, bell: 2, carts: 2 });
  });

  it('a second burst within ten seconds waits for the floor — a form that saves as she types is not three ten-second polls', async () => {
    render(<Shell />);
    await pass(0);
    await tenPresses();
    await pass(2_000);
    await tenPresses();
    await pass(2_000);
    expect(counts().work, 'دفعة تانية جوّا عشر ثواني قرت فوراً').toBe(2);
    await pass(10_000);
    expect(counts()).toEqual({ work: 3, bell: 3, carts: 3 });
  });

  it('NEGATIVE: a refused write moves nothing — nothing changed', async () => {
    writeOk.current = false;
    render(<Shell />);
    await pass(0);
    await tenPresses();
    await pass(5_000);
    expect(counts()).toEqual({ work: 1, bell: 1, carts: 1 });
  });

  it('NEGATIVE: a read, and a background request (a lock kept alive), are not her action', async () => {
    render(<Shell />);
    await pass(0);
    await act(async () => void (await apiFetch('/api/orders')));
    await tenPresses({ method: 'PUT', background: true });
    // …and the heartbeat's own way of saying it: a renewal begun inside `inBackground`.
    for (let i = 0; i < 3; i++) await act(async () => void (await inBackground(() => apiFetch('/api/orders/o-1/lock', { method: 'PUT' }))));
    await pass(5_000);
    expect(counts()).toEqual({ work: 1, bell: 1, carts: 1 });
  });

  it('and the gates still hold: a hidden tab does not ask (the return to it does, as before)', async () => {
    render(<Shell />);
    await pass(0);
    setHidden(true);
    await tenPresses();
    await pass(5_000);
    expect(counts()).toEqual({ work: 1, bell: 1, carts: 1 });
  });

  it('NEGATIVE: a POST that only asks (`quiet`: a search, a preview) moves nothing — and `quiet` never leaves for the server', async () => {
    render(<Shell />);
    await pass(0);
    await tenPresses({ method: 'POST', quiet: true } as RequestInit);
    await pass(5_000);
    expect(counts()).toEqual({ work: 1, bell: 1, carts: 1 });
    const sent = fetchMock.mock.calls.find(([, init]) => (init as RequestInit | undefined)?.method === 'POST')![1] as Record<string, unknown>;
    expect(Object.keys(sent)).not.toContain('quiet');
  });

  it('the read after her write PUSHES the minute: the tick right after it is skipped, so the write adds one read, not two', async () => {
    render(<Shell />);
    await pass(0);
    // Her write lands just before the first minute's tick: the event reads at ~59.9 s, and the tick at 60 s is skipped.
    await pass(58_000);
    await act(async () => void (await apiFetch('/api/orders/o-1/confirmation', { method: 'POST' })));
    await pass(1_600);
    expect(counts()).toEqual({ work: 2, bell: 2, carts: 2 });
    await pass(1_000); // the 60 s tick
    expect(counts(), 'الدقّة اللي بعد قراءة الكتابة ما انشالت').toEqual({ work: 2, bell: 2, carts: 2 });
    await pass(60_000); // the 120 s tick asks as always
    expect(counts()).toEqual({ work: 3, bell: 3, carts: 3 });
  });

  it('and after a SLOW answer the event waits like every automatic call (`tooSoonAfterSlow`)', async () => {
    // Every read takes five seconds: slow (over two), so the gate holds automatic calls for four times that.
    fetchMock.mockImplementation(async (url: string, init?: RequestInit) => {
      if (init?.method && init.method !== 'GET') return new Response('{}', { status: 200 });
      await new Promise((r) => setTimeout(r, 5_000));
      const body = url.includes('notifications') ? { notifications: [], unreadCount: 0, byRoute: {} } : url.includes('carts') ? { new: 2 } : { items: [] };
      return new Response(JSON.stringify(body), { status: 200 });
    });
    render(<Shell />);
    await pass(5_100); // the opening reads come back, slowly
    await act(async () => void (await apiFetch('/api/orders/o-1/confirmation', { method: 'POST' })));
    await pass(1_600);
    expect(counts(), 'بعد جواب بطيء القراءة بعد الكتابة ما استنّت').toEqual({ work: 1, bell: 1, carts: 1 });
  });
});
