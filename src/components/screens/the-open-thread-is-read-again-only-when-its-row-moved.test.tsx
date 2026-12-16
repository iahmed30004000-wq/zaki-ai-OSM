// @vitest-environment jsdom
/**
 * F-28 · A-089 · D-21 «ب» — the open WhatsApp conversation is read again by the live refresh ONLY when the list's own answer
 * says THIS conversation moved (its row's last-message stamp changed). A tick where nothing moved for it asks the server for
 * the list and nothing more: each thread read re-reads the session (7 to 10 queries, `src/lib/inbox-pace.ts`), and the owner
 * has not chosen «every tick» (D-21 «أ»). Fails before F-28: the moved row was never followed by a thread read (RV368, the
 * two reads shared one busy flag); and with the flag split alone, every quiet tick would read the thread.
 *
 * The harness is the one of `the-open-thread-is-asked-for-news-on-every-tick.test.tsx`. Fake values only.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import React from 'react';

const USER = { current: { id: 'u1', role: 'MODERATOR', permissions: ['whatsapp.view', 'whatsapp.send'] } };
vi.mock('@/context/AppContext', () => ({ useApp: () => ({ currentUser: USER.current }) }));
vi.mock('@/components/shell/ScreenGuide', () => ({ GuideButton: () => null }));

/** The screen's own tick, as it handed it to the hook on its latest render. */
const live: { tick: null | (() => void) } = { tick: null };
vi.mock('@/hooks/useLiveRefresh', () => ({
  useLiveRefresh: (load: () => void) => {
    live.tick = load;
  },
}));

const AT_OPEN = '2026-12-16T10:00:00.000Z';
const LATER = '2026-12-16T10:01:00.000Z';
const msg = (id: string, text: string, at: string, direction = 'INBOUND') => ({ id, direction, messageType: 'TEXT', text, status: direction === 'INBOUND' ? 'RECEIVED' : 'SENT', createdAt: at, updatedAt: at });
const FIRST = msg('m-in-1', 'مرحبا، بدي اسأل عن الطلب', AT_OPEN);
const NEXT = msg('m-in-2', 'بدي غيّر العنوان لو سمحتي', LATER);

type Call = { path: string; init?: RequestInit };
const calls: Call[] = [];
/** What the server holds now: the row's stamp and the messages of the thread. */
const server = { rowAt: AT_OPEN, unread: 0, thread: [FIRST] as ReturnType<typeof msg>[] };
const row = () => ({ id: 'c1', customerPhone: '962790000001', customerName: 'زبونة تجريبية أولى', status: 'OPEN', unreadCount: server.unread, lastMessageAt: server.rowAt, lastMessagePreview: 'مرحبا', lastMessageType: 'TEXT' });

vi.mock('@/lib/screen-api', async (orig) => {
  const real = await orig<typeof import('@/lib/screen-api')>();
  return {
    ...real,
    screenApi: vi.fn(async (path: string, init?: RequestInit) => {
      calls.push({ path, init });
      if (path === '/api/whatsapp/connection') return { status: 'CONNECTED', connection: { id: 'k' } };
      if (path.startsWith('/api/whatsapp/conversations?')) return { conversations: [row()] };
      if (path.endsWith('/read')) return {};
      if (path.startsWith('/api/whatsapp/conversations/c1')) {
        const since = new URL(path, 'http://x').searchParams.get('since');
        const messages = since ? server.thread.filter((m) => Date.parse(m.updatedAt) > Date.parse(since)) : server.thread;
        return { conversation: { ...row(), windowOpen: true }, messages, recentOrders: [] };
      }
      return {};
    }),
  };
});

import { WhatsAppInboxScreen } from '@/components/screens/WhatsAppInboxScreen';

const listReads = () => calls.filter((c) => c.path.startsWith('/api/whatsapp/conversations?'));
const threadReads = () => calls.filter((c) => c.path.startsWith('/api/whatsapp/conversations/c1') && !c.path.endsWith('/read') && (!c.init?.method || c.init.method === 'GET'));
const tick = async (times = 1) => {
  for (let i = 0; i < times; i++) {
    await act(async () => {
      live.tick?.();
      await new Promise((r) => setTimeout(r, 20));
    });
  }
};
const openFirst = async () => {
  render(<WhatsAppInboxScreen />);
  const all = await screen.findAllByText('زبونة تجريبية أولى');
  fireEvent.click(all.map((el) => el.closest('button')).find(Boolean)!);
  await waitFor(() => expect(threadReads().length).toBe(1));
  await screen.findByText(FIRST.text);
};

beforeEach(() => {
  calls.length = 0;
  live.tick = null;
  server.rowAt = AT_OPEN;
  server.unread = 0;
  server.thread = [FIRST];
  window.sessionStorage.clear();
});
afterEach(cleanup);

describe('the open conversation and the live refresh', () => {
  it('a tick where nothing moved for the open conversation asks for the list only — no thread read', async () => {
    await openFirst();
    const listBefore = listReads().length;
    await tick(3);
    expect(listReads().length).toBe(listBefore + 3); // CONTROL: the ticks ran
    expect(threadReads()).toHaveLength(1);
  });

  it('when its row moves, ONE silent read asks for what changed since, draws it, and the next quiet ticks ask nothing', async () => {
    await openFirst();
    await tick(2);
    expect(threadReads()).toHaveLength(1);

    // the customer writes; nothing on the screen was pressed
    server.thread = [FIRST, NEXT];
    server.rowAt = LATER;
    server.unread = 1;
    await tick();
    expect(threadReads()).toHaveLength(2);
    expect(threadReads()[1].path).toContain('since=');
    expect(screen.queryAllByText(NEXT.text).length).toBeGreaterThan(0);

    await tick(3);
    expect(threadReads()).toHaveLength(2);
  });

  it('a conversation whose first page does not reach its row’s stamp is read once on the first tick, then no more', async () => {
    // the last thing in it was sent from here: the row is stamped a moment after the message was written
    server.rowAt = '2026-12-16T10:00:00.250Z';
    await openFirst();
    await tick(4);
    expect(threadReads()).toHaveLength(2);
  });
});
