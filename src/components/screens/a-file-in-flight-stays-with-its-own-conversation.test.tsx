// @vitest-environment jsdom
/**
 * F-28 · A-084 — the edge cases of its DEFINITION OF DONE, on the real WhatsApp inbox:
 *  - she switches conversation while a photo is uploading: the next conversation's composer is its own (no photo waiting to
 *    be sent to the wrong customer, no «إرسال» spinning for an upload that is not hers), what she types there survives the
 *    upload's answer, and the row of the conversation the photo went to moves at once;
 *  - a send that fails after she left: the words are kept as that conversation's draft, the error is not shown under the
 *    other customer, and it waits in hers with «إعادة الإرسال» (review round 1);
 *  - what she types while a text or a photo is in flight is kept: only the words that left are cleared (review round 1).
 * Fails before F-28 (one composer and one `sending` for the screen; the answer wrote into the conversation open now).
 * The harness is the one of `the-whatsapp-inbox-keeps-the-24-hour-rule.test.tsx`. Fake values only.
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
const C1 = { id: 'c1', customerPhone: '962790000001', customerName: 'زبونة تجريبية أولى', status: 'OPEN', unreadCount: 0, lastMessageAt: '2026-12-16T09:00:00.000Z', lastMessagePreview: 'مرحبا', lastMessageType: 'TEXT' };
const C2 = { id: 'c2', customerPhone: '962790000002', customerName: 'زبونة تجريبية ثانية', status: 'OPEN', unreadCount: 0, lastMessageAt: '2026-12-16T09:00:00.000Z', lastMessagePreview: 'مرحبا', lastMessageType: 'TEXT' };

/** The answer held open by the test: the photo's upload (fetch) or the text's POST (screenApi). */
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
      if (path.startsWith('/api/whatsapp/conversations/c1')) return { conversation: { ...C1, windowOpen: true }, messages: [], recentOrders: [] };
      if (path.startsWith('/api/whatsapp/conversations/c2')) return { conversation: { ...C2, windowOpen: true }, messages: [], recentOrders: [] };
      return {};
    }),
  };
});

import { WhatsAppInboxScreen } from '@/components/screens/WhatsAppInboxScreen';

const CAPTION = 'هاي صورة المقاس الأول';
const FOR_FIRST = 'العنوان: شارع الجامعة بناية ٣';
const box = () => screen.getByPlaceholderText(/اكتب رسالة|أضف تعليقاً/) as HTMLTextAreaElement;
const rowOf = async (name: string) => (await screen.findAllByText(name)).map((el) => el.closest('button')).find(Boolean)! as HTMLElement;
const open = async (name: string) => { fireEvent.click(await rowOf(name)); };
const opened = async (id: string) => waitFor(() => expect(calls.some((c) => c.path.startsWith(`/api/whatsapp/conversations/${id}?`) || c.path === `/api/whatsapp/conversations/${id}`)).toBe(true));

beforeEach(() => {
  calls.length = 0;
  flight = null;
  window.sessionStorage.clear();
  const URLx = globalThis.URL as unknown as { createObjectURL?: unknown; revokeObjectURL?: unknown };
  URLx.createObjectURL = () => 'blob:preview';
  URLx.revokeObjectURL = () => {};
  vi.stubGlobal('fetch', vi.fn(() => new Promise((resolve, reject) => { flight = { resolve, reject }; })));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('she switches conversation while a photo is uploading', () => {
  it('the next conversation has its own composer, keeps what she types there, and the photo’s row is the first customer’s', async () => {
    const { container } = render(<WhatsAppInboxScreen />);
    await open(C1.customerName);
    await opened('c1');
    const input = (await waitFor(() => {
      const el = container.querySelector('input[type="file"][accept^="image/"]');
      expect(el).not.toBeNull();
      return el;
    })) as HTMLInputElement;
    fireEvent.change(input, { target: { files: [new File([new Uint8Array([0xff, 0xd8, 0xff])], 'a.jpg', { type: 'image/jpeg' })] } });
    expect(await screen.findByText('a.jpg')).toBeTruthy();
    fireEvent.change(box(), { target: { value: CAPTION } });
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'إرسال' })); });
    await waitFor(() => expect(flight).not.toBeNull());

    await open(C2.customerName);
    await opened('c2');
    // her composer: no photo of the first customer waiting, nothing spinning, the box empty and hers
    await waitFor(() => expect(screen.queryByText('a.jpg')).toBeNull());
    expect(box().value).toBe('');
    expect((screen.getByRole('button', { name: 'إرسال' }) as HTMLButtonElement).getAttribute('aria-busy')).not.toBe('true');
    fireEvent.change(box(), { target: { value: 'مسودة للثانية' } });

    await act(async () => {
      flight!.resolve(new Response(JSON.stringify({ message: { id: 'm-img', direction: 'OUTBOUND', messageType: 'IMAGE', text: CAPTION, status: 'SENT', createdAt: new Date().toISOString() } }), { status: 200 }));
      await new Promise((r) => setTimeout(r, 20));
    });

    expect(box().value).toBe('مسودة للثانية');
    expect(within(await rowOf(C2.customerName)).queryAllByText(CAPTION)).toHaveLength(0);
    expect(within(await rowOf(C1.customerName)).queryAllByText(CAPTION)).toHaveLength(1);

    // back in the first conversation the caption that left is not waiting to leave twice
    await open(C1.customerName);
    await waitFor(() => expect(box().value).toBe(''));
  });
});

describe('a send that fails after she left', () => {
  it('keeps the words as that conversation’s draft, and shows no error under the other customer', async () => {
    render(<WhatsAppInboxScreen />);
    await open(C1.customerName);
    fireEvent.change(await screen.findByPlaceholderText('اكتب رسالة...'), { target: { value: FOR_FIRST } });
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'إرسال' })); });
    await waitFor(() => expect(flight).not.toBeNull());
    await open(C2.customerName);
    await opened('c2');
    fireEvent.change(box(), { target: { value: '' } });

    await act(async () => { flight!.reject(new Error('تعذر إرسال الرسالة')); });
    expect(screen.queryByRole('alert')).toBeNull();
    expect(box().value).toBe('');

    await open(C1.customerName);
    await waitFor(() => expect(box().value).toBe(FOR_FIRST));
    // …and the refusal waits there: its words and «إعادة الإرسال», which sends them to HER conversation
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('تعذر إرسال الرسالة');
    await act(async () => { fireEvent.click(within(alert).getByRole('button', { name: /إعادة الإرسال/ })); });
    const toFirst = calls.filter((c) => c.path === '/api/whatsapp/conversations/c1/messages').map((c) => JSON.parse(String(c.init?.body)).text);
    expect(toFirst).toEqual([FOR_FIRST, FOR_FIRST]);
  });
});

describe('what she types while a send is in flight is kept (the sent words only are cleared)', () => {
  it('a text: the next words she started in the same conversation are still in the box', async () => {
    render(<WhatsAppInboxScreen />);
    await open(C1.customerName);
    fireEvent.change(await screen.findByPlaceholderText('اكتب رسالة...'), { target: { value: FOR_FIRST } });
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'إرسال' })); });
    await waitFor(() => expect(flight).not.toBeNull());
    fireEvent.change(box(), { target: { value: 'ورقم البناية ٣' } });
    await act(async () => {
      flight!.resolve({ message: { id: 'm-t', direction: 'OUTBOUND', messageType: 'TEXT', text: FOR_FIRST, status: 'SENT', createdAt: new Date().toISOString() } });
    });
    expect(box().value).toBe('ورقم البناية ٣');
  });

  it('a photo: the caption she changed while it was uploading is still in the box', async () => {
    const { container } = render(<WhatsAppInboxScreen />);
    await open(C1.customerName);
    await opened('c1');
    const input = (await waitFor(() => {
      const el = container.querySelector('input[type="file"][accept^="image/"]');
      expect(el).not.toBeNull();
      return el;
    })) as HTMLInputElement;
    fireEvent.change(input, { target: { files: [new File([new Uint8Array([0xff, 0xd8, 0xff])], 'a.jpg', { type: 'image/jpeg' })] } });
    expect(await screen.findByText('a.jpg')).toBeTruthy();
    fireEvent.change(box(), { target: { value: CAPTION } });
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'إرسال' })); });
    await waitFor(() => expect(flight).not.toBeNull());
    fireEvent.change(box(), { target: { value: 'وهاي التانية بعدين' } });
    await act(async () => {
      flight!.resolve(new Response(JSON.stringify({ message: { id: 'm-img', direction: 'OUTBOUND', messageType: 'IMAGE', text: CAPTION, status: 'SENT', createdAt: new Date().toISOString() } }), { status: 200 }));
      await new Promise((r) => setTimeout(r, 20));
    });
    await waitFor(() => expect(screen.queryByText('a.jpg')).toBeNull());
    expect(box().value).toBe('وهاي التانية بعدين');
  });
});
