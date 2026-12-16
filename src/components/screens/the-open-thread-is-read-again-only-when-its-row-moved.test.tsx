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
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import React from 'react';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { THREAD_PAGE } from '@/components/whatsapp/chat-model';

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
/** What the server holds now: the row (stamp, unread, preview), whether the list carries it, and the messages of the thread. */
const server = { rowAt: AT_OPEN, unread: 0, preview: 'مرحبا', listed: true, thread: [FIRST] as ReturnType<typeof msg>[] };
const row = () => ({ id: 'c1', customerPhone: '962790000001', customerName: 'زبونة تجريبية أولى', status: 'OPEN', unreadCount: server.unread, lastMessageAt: server.rowAt, lastMessagePreview: server.preview, lastMessageType: 'TEXT' });
const OTHER = { id: 'c9', customerPhone: '962790000009', customerName: 'زبون تجريبي آخر', status: 'OPEN', unreadCount: 0, lastMessageAt: AT_OPEN, lastMessagePreview: 'تمام', lastMessageType: 'TEXT' };
/** A customer's message as the server stores it: the row is stamped with Meta's WHOLE second, the message with its own time. */
const arrives = (m: ReturnType<typeof msg>, second: string) => {
  server.thread = [...server.thread, m];
  server.rowAt = second;
  server.unread += 1;
  server.preview = m.text;
};

vi.mock('@/lib/screen-api', async (orig) => {
  const real = await orig<typeof import('@/lib/screen-api')>();
  return {
    ...real,
    screenApi: vi.fn(async (path: string, init?: RequestInit) => {
      calls.push({ path, init });
      if (path === '/api/whatsapp/connection') return { status: 'CONNECTED', connection: { id: 'k' } };
      if (path.startsWith('/api/whatsapp/conversations?')) return { conversations: server.listed ? [row(), OTHER] : [OTHER] };
      if (path.endsWith('/read')) {
        server.unread = 0;
        return {};
      }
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
/** How many times these words are drawn in the open thread (not in the list's preview). */
const inThread = (text: string) => {
  const scroller = document.querySelector('.wa-scroll') as HTMLElement | null;
  return scroller ? within(scroller).queryAllByText(text).length : 0;
};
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
  server.preview = 'مرحبا';
  server.listed = true;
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
    arrives(NEXT, LATER);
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

  it('two messages in the same second: the second one is drawn on the next tick although the row’s stamp did not move', async () => {
    await openFirst();
    const SECOND = '2026-12-16T10:02:00.000Z';
    arrives(msg('m-in-3', 'وين صار طلبي؟', '2026-12-16T10:02:00.200Z'), SECOND);
    await tick();
    expect(inThread('وين صار طلبي؟')).toBe(1);
    // the same words again, in the same second: the stamp and the preview are what they were — the unread count is not
    arrives(msg('m-in-4', 'وين صار طلبي؟', '2026-12-16T10:02:00.700Z'), SECOND);
    await tick();
    expect(inThread('وين صار طلبي؟')).toBe(2);
    // and other words in that second, already read elsewhere (no unread): the preview moved
    arrives(msg('m-in-5', 'بدي ألغي اللون الأحمر', '2026-12-16T10:02:00.900Z'), SECOND);
    server.unread = 0;
    await tick();
    expect(inThread('بدي ألغي اللون الأحمر')).toBe(1);
    const reads = threadReads().length;
    await tick(2);
    expect(threadReads()).toHaveLength(reads);
  });

  it('a conversation the list no longer carries still gets the cheap «since» read on every tick', async () => {
    await openFirst();
    server.listed = false; // searched out, or it moved between «مفتوحة» and «مغلقة»
    await tick(3);
    expect(threadReads()).toHaveLength(4);
    expect(threadReads().slice(1).every((c) => c.path.includes('since='))).toBe(true);
    arrives(NEXT, LATER);
    await tick();
    expect(inThread(NEXT.text)).toBe(1);
  });

  it('the page the screen counts as «maybe cut» is the thread door’s own page', () => {
    const door = readFileSync(join(process.cwd(), 'src/app/api/whatsapp/conversations/[id]/route.ts'), 'utf8');
    expect(door).toContain(`const take = ${THREAD_PAGE};`);
  });
});
