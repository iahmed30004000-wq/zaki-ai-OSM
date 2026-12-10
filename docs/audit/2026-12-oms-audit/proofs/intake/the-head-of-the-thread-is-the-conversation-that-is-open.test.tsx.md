# the-head-of-the-thread-is-the-conversation-that-is-open.test.tsx

A failing vitest test: it fails on `7af334d` and must pass after the fix. Kept here as text; to run it see [../README.md](../README.md).

Proves:

- **A-084** — WhatsApp inbox: an answer that comes back late is written into whichever conversation is open NOW

```tsx
// @vitest-environment jsdom
/**
 * AUDIT PROOF (intake) — the WhatsApp inbox: the head of the thread after «إغلاق المحادثة» answered late.
 *
 * `toggleStatus` (and `assign`, the same shape) awaits its request and then writes `setSelected({ ...selected, … })` with the
 * conversation object it captured BEFORE the await. If she opened another conversation meanwhile, the head of the thread
 * (name, number, open/closed, the composer or «المحادثة مغلقة») becomes the FIRST customer's again, while the messages on
 * screen and the conversation a send goes to (`selectedId`) are the SECOND customer's.
 *
 * The harness is the one of src/components/screens/the-whatsapp-inbox-keeps-the-24-hour-rule.test.tsx. Fake values only.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import React from 'react';

const USER = { current: { id: 'u1', role: 'MODERATOR', permissions: ['whatsapp.view', 'whatsapp.send'] } };
vi.mock('@/context/AppContext', () => ({ useApp: () => ({ currentUser: USER.current }) }));
vi.mock('@/components/shell/ScreenGuide', () => ({ GuideButton: () => null }));
vi.mock('@/hooks/useLiveRefresh', () => ({ useLiveRefresh: () => {} }));

type Call = { path: string; init?: RequestInit };
const calls: Call[] = [];
const C1 = { id: 'c1', customerPhone: '962790000001', customerName: 'زبونة تجريبية أولى', status: 'OPEN', unreadCount: 0, lastMessageAt: new Date().toISOString(), lastMessagePreview: 'مرحبا', lastMessageType: 'TEXT' };
const C2 = { id: 'c2', customerPhone: '962790000002', customerName: 'زبونة تجريبية ثانية', status: 'OPEN', unreadCount: 0, lastMessageAt: new Date().toISOString(), lastMessagePreview: 'مرحبا', lastMessageType: 'TEXT' };

/** The answer of the PATCH that closes c1, held open by the test. */
let flight: { resolve: (v: unknown) => void } | null = null;

vi.mock('@/lib/screen-api', async (orig) => {
  const real = await orig<typeof import('@/lib/screen-api')>();
  return {
    ...real,
    screenApi: vi.fn(async (path: string, init?: RequestInit) => {
      calls.push({ path, init });
      if (path === '/api/whatsapp/connection') return { status: 'CONNECTED', connection: { id: 'k' } };
      if (path.startsWith('/api/whatsapp/conversations?')) return { conversations: [C1, C2] };
      if (path.endsWith('/read')) return {};
      if (path === '/api/whatsapp/conversations/c1' && init?.method === 'PATCH') return new Promise((resolve) => { flight = { resolve }; });
      if (path === '/api/whatsapp/users') return { users: [{ id: 'u2', name: 'موظفة تجريبية' }] };
      if (path === '/api/whatsapp/conversations/c1/assign') return new Promise((resolve) => { flight = { resolve }; });
      if (/\/api\/whatsapp\/conversations\/c[12]\/messages$/.test(path)) {
        return { message: { id: 'm-out', direction: 'OUTBOUND', messageType: 'TEXT', text: JSON.parse(String(init?.body)).text, status: 'SENT', createdAt: new Date().toISOString() } };
      }
      if (path.startsWith('/api/whatsapp/conversations/c1')) return { conversation: { ...C1, windowOpen: true }, messages: [], recentOrders: [] };
      if (path.startsWith('/api/whatsapp/conversations/c2')) return { conversation: { ...C2, windowOpen: true }, messages: [], recentOrders: [] };
      return {};
    }),
  };
});

import { WhatsAppInboxScreen } from '@/components/screens/WhatsAppInboxScreen';

const open = async (name: string) => {
  const all = await screen.findAllByText(name);
  const row = all.map((el) => el.closest('button')).find(Boolean)!;
  fireEvent.click(row);
};
const headName = () => document.querySelector('.wa-head-name')?.textContent ?? '';

beforeEach(() => {
  calls.length = 0;
  flight = null;
  USER.current = { id: 'u1', role: 'MODERATOR', permissions: ['whatsapp.view', 'whatsapp.send'] };
  window.sessionStorage.clear();
});
afterEach(cleanup);

describe('she presses «إغلاق المحادثة» on the first customer and opens the second before the answer is back', () => {
  it('the head of the thread, and the reply box under it, are the second customer’s', async () => {
    render(<WhatsAppInboxScreen />);
    await open(C1.customerName);
    await waitFor(() => expect(headName()).toBe(C1.customerName));
    await act(async () => { fireEvent.click(screen.getAllByRole('button', { name: 'إغلاق المحادثة' })[0]); });
    await waitFor(() => expect(flight).not.toBeNull());

    await open(C2.customerName);
    await waitFor(() => expect(calls.some((c) => c.path.startsWith('/api/whatsapp/conversations/c2'))).toBe(true));
    await waitFor(() => expect(headName()).toBe(C2.customerName));

    await act(async () => { flight!.resolve({ ok: true }); });

    // the second customer's conversation is open: its head says so…
    expect(headName()).toBe(C2.customerName);
    // …and it is an OPEN conversation with its reply box, not «المحادثة مغلقة»
    expect(screen.queryByPlaceholderText('اكتب رسالة...')).not.toBeNull();
  });
});

describe('she assigns the first customer’s conversation and opens the second before the answer is back', () => {
  it('what she then types and sends goes to the customer whose name is on the head of the thread', async () => {
    USER.current = { id: 'u1', role: 'MODERATOR', permissions: ['whatsapp.view', 'whatsapp.send', 'whatsapp.assign'] };
    render(<WhatsAppInboxScreen />);
    await open(C1.customerName);
    await waitFor(() => expect(headName()).toBe(C1.customerName));
    const select = (await screen.findAllByLabelText('إسناد المحادثة'))[0] as HTMLSelectElement;
    await waitFor(() => expect(select.querySelectorAll('option').length).toBeGreaterThan(1));
    await act(async () => { fireEvent.change(select, { target: { value: 'u2' } }); });
    await waitFor(() => expect(flight).not.toBeNull());

    await open(C2.customerName);
    await waitFor(() => expect(headName()).toBe(C2.customerName));
    await act(async () => { flight!.resolve({ assignedUserId: 'u2', assignedTo: { id: 'u2', name: 'موظفة تجريبية' } }); });

    // she reads the name on the head, writes, and presses «إرسال»
    const named = headName();
    fireEvent.change(screen.getByPlaceholderText('اكتب رسالة...'), { target: { value: 'طلبك بيوصل بكرا' } });
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'إرسال' })); });
    const went = calls.filter((c) => /\/messages$/.test(c.path)).map((c) => c.path);
    expect(went).toHaveLength(1);
    const nameOf: Record<string, string> = { '/api/whatsapp/conversations/c1/messages': C1.customerName, '/api/whatsapp/conversations/c2/messages': C2.customerName };
    expect(nameOf[went[0]]).toBe(named);
  });
});
```
