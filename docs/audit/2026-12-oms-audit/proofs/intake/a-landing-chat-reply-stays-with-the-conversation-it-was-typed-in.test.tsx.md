# a-landing-chat-reply-stays-with-the-conversation-it-was-typed-in.test.tsx

A failing vitest test: it fails on `7af334d` and must pass after the fix. Kept here as text; to run it see [../README.md](../README.md).

Proves:

- **A-085** — «رسائل اللاندينج»: one reply box for every conversation — what was typed for one customer sits under the next one and is sent to him

```tsx
// @vitest-environment jsdom
/**
 * AUDIT PROOF (intake) — «رسائل اللاندينج» (`LandingChatsScreen`): the reply box is ONE string for the whole screen.
 *
 * `open(t)` changes the conversation and never touches `composing`, so what was typed for one customer is still in the
 * box under the next customer's thread, and «إرسال» posts it to the conversation open NOW. (The WhatsApp inbox keeps one
 * draft per conversation for exactly this reason.) Fake values only.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import React from 'react';

const USER = { current: { id: 'u1', role: 'MODERATOR', permissions: ['whatsapp.view', 'whatsapp.send'] } };
vi.mock('@/context/AppContext', () => ({ useApp: () => ({ currentUser: USER.current }) }));
vi.mock('@/hooks/useLiveRefresh', () => ({ useLiveRefresh: () => {} }));

type Call = { path: string; init?: RequestInit };
const calls: Call[] = [];
const thread = (id: string, name: string) => ({
  id, mode: 'BOT', pageName: 'صفحة تجريبية', pageSlug: 'p', productName: 'منتج تجريبي', orderNumber: null, orderId: null,
  customerName: name, customerPhone: id === 't1' ? '0790000001' : '0790000002', botPaused: false, unreadCount: 0,
  lastMessageAt: new Date().toISOString(), lastMessagePreview: 'مرحبا', createdAt: new Date().toISOString(),
});
const T1 = thread('t1', 'زبون تجريبي أول');
const T2 = thread('t2', 'زبون تجريبي ثاني');

vi.mock('@/lib/screen-api', async (orig) => {
  const real = await orig<typeof import('@/lib/screen-api')>();
  return {
    ...real,
    screenApi: vi.fn(async (path: string, init?: RequestInit) => {
      calls.push({ path, init });
      if (path.startsWith('/api/landing-chats?') || path === '/api/landing-chats') return { threads: [T1, T2] };
      if (path.endsWith('/read')) return {};
      if (path.endsWith('/messages')) {
        return { message: { id: `m${calls.length}`, seq: String(calls.length), direction: 'STAFF', text: JSON.parse(String(init?.body)).text, event: null, authorName: 'موظفة', at: new Date().toISOString() } };
      }
      if (path.startsWith('/api/landing-chats/t1')) return { thread: T1, messages: [] };
      if (path.startsWith('/api/landing-chats/t2')) return { thread: T2, messages: [] };
      return {};
    }),
  };
});

import { LandingChatsScreen } from '@/components/screens/LandingChatsScreen';

const FOR_FIRST = 'طلبك بيوصل بكرا على شارع الجامعة';
const box = () => screen.getByPlaceholderText(/اكتب رسالة/) as HTMLTextAreaElement;
const open = async (name: string) => {
  const all = await screen.findAllByText(name);
  const row = all.map((el) => el.closest('button')).find(Boolean)!;
  fireEvent.click(row);
};

beforeEach(() => { calls.length = 0; });
afterEach(cleanup);

describe('a reply typed for one customer', () => {
  it('is not in the box under the next customer’s thread', async () => {
    render(<LandingChatsScreen />);
    await open(T1.customerName);
    fireEvent.change(await screen.findByPlaceholderText(/اكتب رسالة/), { target: { value: FOR_FIRST } });
    await open(T2.customerName);
    await waitFor(() => expect(calls.some((c) => c.path.startsWith('/api/landing-chats/t2'))).toBe(true));
    expect(box().value).toBe('');
  });

  it('and «إرسال» in the next customer’s thread does not send it to him', async () => {
    render(<LandingChatsScreen />);
    await open(T1.customerName);
    fireEvent.change(await screen.findByPlaceholderText(/اكتب رسالة/), { target: { value: FOR_FIRST } });
    await open(T2.customerName);
    await waitFor(() => expect(calls.some((c) => c.path.startsWith('/api/landing-chats/t2'))).toBe(true));
    const send = screen.getByRole('button', { name: 'إرسال' }) as HTMLButtonElement;
    if (!send.disabled) await act(async () => { fireEvent.click(send); });
    const toSecond = calls.filter((c) => c.path === '/api/landing-chats/t2/messages').map((c) => JSON.parse(String(c.init?.body)).text);
    expect(toSecond).not.toContain(FOR_FIRST);
  });
});
```
