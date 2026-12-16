// @vitest-environment jsdom
/**
 * AUDIT PROOF (intake) — the WhatsApp inbox: a reply whose answer comes back AFTER the agent opened another conversation.
 *
 * `WhatsAppInboxScreen.sendMessage` posts to the conversation that was open when «إرسال» was pressed, and then — after the
 * await — writes its result into whatever conversation is open NOW (`afterSent`, `setComposing('')`, `refused`,
 * `setRetryText`). `loadMessages` and `loadOlder` guard that moment with `if (selectedIdRef.current !== convId) return;`;
 * the send does not.
 *
 * The harness is the one of src/components/screens/the-whatsapp-inbox-keeps-the-24-hour-rule.test.tsx. Fake values only.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import React from 'react';

const USER = { current: { id: 'u1', role: 'MODERATOR', permissions: ['whatsapp.view', 'whatsapp.send'] } };
vi.mock('@/context/AppContext', () => ({ useApp: () => ({ currentUser: USER.current }) }));
vi.mock('@/components/shell/ScreenGuide', () => ({ GuideButton: () => null }));
vi.mock('@/hooks/useLiveRefresh', () => ({ useLiveRefresh: () => {} }));

type Call = { path: string; init?: RequestInit };
const calls: Call[] = [];
const C1 = { id: 'c1', customerPhone: '962790000001', customerName: 'زبونة تجريبية أولى', status: 'OPEN', unreadCount: 0, lastMessageAt: new Date().toISOString(), lastMessagePreview: 'مرحبا', lastMessageType: 'TEXT' };
const C2 = { id: 'c2', customerPhone: '962790000002', customerName: 'زبونة تجريبية ثانية', status: 'OPEN', unreadCount: 0, lastMessageAt: new Date().toISOString(), lastMessagePreview: 'مرحبا', lastMessageType: 'TEXT' };

/** The answer of the POST to c1's messages door, held open by the test. */
let flight: { resolve: (v: unknown) => void; reject: (e: unknown) => void } | null = null;

vi.mock('@/lib/screen-api', async (orig) => {
  const real = await orig<typeof import('@/lib/screen-api')>();
  return {
    ...real,
    screenApi: vi.fn(async (path: string, init?: RequestInit) => {
      calls.push({ path, init });
      if (path === '/api/whatsapp/connection') return { status: 'CONNECTED', connection: { id: 'k' } };
      if (path.startsWith('/api/whatsapp/conversations?')) return { conversations: [C1, C2] };
      if (path.endsWith('/read')) return {};
      if (path === '/api/whatsapp/conversations/c1/messages') return new Promise((resolve, reject) => { flight = { resolve, reject }; });
      if (path === '/api/whatsapp/conversations/c2/messages') {
        return { message: { id: 'm-c2', direction: 'OUTBOUND', messageType: 'TEXT', text: JSON.parse(String(init?.body)).text, status: 'SENT', createdAt: new Date().toISOString() } };
      }
      if (path.startsWith('/api/whatsapp/conversations/c1')) return { conversation: { ...C1, windowOpen: true }, messages: [], recentOrders: [] };
      if (path.startsWith('/api/whatsapp/conversations/c2')) return { conversation: { ...C2, windowOpen: true }, messages: [], recentOrders: [] };
      return {};
    }),
  };
});

import { WhatsAppInboxScreen } from '@/components/screens/WhatsAppInboxScreen';

const FOR_FIRST = 'عنوانك شارع الجامعة بناية ٣، صح؟';
const box = () => screen.getByPlaceholderText('اكتب رسالة...') as HTMLTextAreaElement;
const open = async (name: string) => {
  const all = await screen.findAllByText(name);
  const row = all.map((el) => el.closest('button')).find(Boolean)!;
  fireEvent.click(row);
};
const sent = (text: string) => ({ message: { id: 'm-c1', direction: 'OUTBOUND', messageType: 'TEXT', text, status: 'SENT', createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() } });

/** She writes to the first customer, presses «إرسال», and opens the second customer before the answer is back. */
async function sendToFirstThenOpenSecond() {
  render(<WhatsAppInboxScreen />);
  await open(C1.customerName);
  fireEvent.change(await screen.findByPlaceholderText('اكتب رسالة...'), { target: { value: FOR_FIRST } });
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'إرسال' })); });
  await waitFor(() => expect(flight).not.toBeNull());
  expect(calls.filter((c) => c.path === '/api/whatsapp/conversations/c1/messages')).toHaveLength(1);
  await open(C2.customerName);
  await waitFor(() => expect(calls.some((c) => c.path.startsWith('/api/whatsapp/conversations/c2'))).toBe(true));
  await waitFor(() => expect(box().value).toBe(''));
}

beforeEach(() => {
  calls.length = 0;
  flight = null;
  window.sessionStorage.clear();
});
afterEach(cleanup);

describe('CONTROL — she stays in the conversation she wrote in', () => {
  it('the message is drawn in that thread and the box empties', async () => {
    render(<WhatsAppInboxScreen />);
    await open(C1.customerName);
    fireEvent.change(await screen.findByPlaceholderText('اكتب رسالة...'), { target: { value: FOR_FIRST } });
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'إرسال' })); });
    await waitFor(() => expect(flight).not.toBeNull());
    await act(async () => { flight!.resolve(sent(FOR_FIRST)); });
    expect(screen.queryAllByText(FOR_FIRST).length).toBeGreaterThan(0);
    expect(box().value).toBe('');
  });
});

describe('the answer of a send comes back after she opened another conversation', () => {
  it('SENT: the message she sent to the first customer is not drawn in the second customer’s thread', async () => {
    await sendToFirstThenOpenSecond();
    await act(async () => { flight!.resolve(sent(FOR_FIRST)); });
    // the second customer's thread is on screen; nothing was sent to her
    expect(calls.some((c) => c.path === '/api/whatsapp/conversations/c2/messages')).toBe(false);
    // …so her thread, and her row in the list, do not show the words written to the first customer.
    // (F-28: the one place they may appear is the FIRST customer's own row — the plan's ruling «afterSent(convId, …) maps the
    // list by convId» moves the row of the conversation it was sent to at once. The audit's proof counted the whole screen.)
    const firstRow = (await screen.findAllByText(C1.customerName)).map((el) => el.closest('button')).find(Boolean)!;
    expect(screen.queryAllByText(FOR_FIRST).filter((el) => !firstRow.contains(el))).toHaveLength(0);
    expect(within(firstRow).queryAllByText(FOR_FIRST)).toHaveLength(1);
  });

  it('SENT: what she was typing to the second customer meanwhile is still in the box', async () => {
    await sendToFirstThenOpenSecond();
    fireEvent.change(box(), { target: { value: 'مسودة للثانية' } });
    await act(async () => { flight!.resolve(sent(FOR_FIRST)); });
    expect(box().value).toBe('مسودة للثانية');
  });

  it('SENT: back in the first conversation the box is empty — the text that left is not waiting to leave twice', async () => {
    await sendToFirstThenOpenSecond();
    await act(async () => { flight!.resolve(sent(FOR_FIRST)); });
    await open(C1.customerName);
    await waitFor(() => expect(calls.filter((c) => c.path.startsWith('/api/whatsapp/conversations/c1')).length).toBeGreaterThan(2));
    expect(box().value).toBe('');
  });

  it('FAILED: «إعادة الإرسال» in the second customer’s thread never sends her the first customer’s text', async () => {
    await sendToFirstThenOpenSecond();
    await act(async () => { flight!.reject(new Error('تعذر إرسال الرسالة')); });
    const retry = screen.queryByRole('button', { name: /إعادة الإرسال/ });
    if (retry) {
      await act(async () => { fireEvent.click(retry); });
      await act(async () => { await new Promise((r) => setTimeout(r, 120)); });
    }
    // neither sent to her, nor sitting in her box one Enter away
    const toSecond = calls.filter((c) => c.path === '/api/whatsapp/conversations/c2/messages').map((c) => JSON.parse(String(c.init?.body)).text);
    expect(toSecond).not.toContain(FOR_FIRST);
    expect(box().value).not.toBe(FOR_FIRST);
  });
});
