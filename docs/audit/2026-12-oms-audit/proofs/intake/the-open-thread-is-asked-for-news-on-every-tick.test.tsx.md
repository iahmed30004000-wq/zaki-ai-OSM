# the-open-thread-is-asked-for-news-on-every-tick.test.tsx

A failing vitest test: it fails on `7af334d` and must pass after the fix. Kept here as text; to run it see [../README.md](../README.md).

Proves:

- **A-089** — the open WhatsApp conversation never refreshes by itself: a customer's new message is not drawn until she presses the row again

```tsx
// @vitest-environment jsdom
/**
 * AUDIT PROOF (intake) — the WhatsApp inbox: what one tick of the live refresh asks the server.
 *
 * The screen says of itself (WhatsAppInboxScreen.tsx, above `useLiveRefresh`): «It refreshes TWO things: the list, and the
 * conversation that is open. A list that updates while the thread under it does not is the same staleness wearing a fresher
 * list.» Both reads share ONE busy flag (`inFlightRef`): the tick calls `loadConversations(true)`, which raises the flag
 * before its first await, and then `loadMessages(id, true)`, which returns at once because the flag is up.
 *
 * `useLiveRefresh` is replaced by a double that hands the test the screen's own tick. Fake values only.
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

type Call = { path: string; init?: RequestInit };
const calls: Call[] = [];
const C1 = { id: 'c1', customerPhone: '962790000001', customerName: 'زبونة تجريبية أولى', status: 'OPEN', unreadCount: 0, lastMessageAt: new Date().toISOString(), lastMessagePreview: 'مرحبا', lastMessageType: 'TEXT' };
const NEW_FROM_CUSTOMER = { id: 'm-in-2', direction: 'INBOUND', messageType: 'TEXT', text: 'بدي غيّر العنوان لو سمحتي', status: 'RECEIVED', createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() };
let arrived = false;

vi.mock('@/lib/screen-api', async (orig) => {
  const real = await orig<typeof import('@/lib/screen-api')>();
  return {
    ...real,
    screenApi: vi.fn(async (path: string, init?: RequestInit) => {
      calls.push({ path, init });
      if (path === '/api/whatsapp/connection') return { status: 'CONNECTED', connection: { id: 'k' } };
      if (path.startsWith('/api/whatsapp/conversations?')) return { conversations: [C1] };
      if (path.endsWith('/read')) return {};
      if (path.startsWith('/api/whatsapp/conversations/c1')) {
        return { conversation: { ...C1, windowOpen: true }, messages: arrived ? [NEW_FROM_CUSTOMER] : [], recentOrders: [] };
      }
      return {};
    }),
  };
});

import { WhatsAppInboxScreen } from '@/components/screens/WhatsAppInboxScreen';

const listReads = () => calls.filter((c) => c.path.startsWith('/api/whatsapp/conversations?'));
const threadReads = () => calls.filter((c) => c.path.startsWith('/api/whatsapp/conversations/c1') && !c.path.endsWith('/read') && (!c.init?.method || c.init.method === 'GET'));

beforeEach(() => {
  calls.length = 0;
  arrived = false;
  live.tick = null;
  window.sessionStorage.clear();
});
afterEach(cleanup);

describe('a conversation is open and the live refresh ticks', () => {
  it('the tick asks the server for the open thread again, and a message the customer just sent is drawn', async () => {
    render(<WhatsAppInboxScreen />);
    const all = await screen.findAllByText(C1.customerName);
    fireEvent.click(all.map((el) => el.closest('button')).find(Boolean)!);
    await waitFor(() => expect(threadReads().length).toBe(1)); // opening the conversation read it once
    await act(async () => { await Promise.resolve(); });

    arrived = true; // the customer writes; nothing on the screen was pressed
    const listBefore = listReads().length;
    for (let i = 0; i < 3; i++) {
      await act(async () => {
        live.tick?.();
        await new Promise((r) => setTimeout(r, 20));
      });
    }

    // CONTROL: the ticks ran — each one asked for the list
    expect(listReads().length).toBe(listBefore + 3);
    expect(threadReads().length).toBeGreaterThan(1);
    expect(screen.queryAllByText(NEW_FROM_CUSTOMER.text).length).toBeGreaterThan(0);
  });
});
```
