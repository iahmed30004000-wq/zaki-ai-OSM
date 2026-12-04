// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import React from 'react';

/**
 * «محادثة جديدة» LANDS IN THE CONVERSATION, AND THE LIST READS LIKE WHATSAPP (the owner, 3/12/2026: «لما افتح محادثة جديدة
 * واحط رقم شخص يرحلني على inbox تاعه مباشرة ويكون سلس … زي الواتساب تماما»).
 *
 * What it pins:
 *  1. A typed number opens — or finds — its thread and the inbox is IN it: the reply box shows, the panel is gone, and only
 *     `/conversations/start` and the thread itself were asked. Enter does what the green row does.
 *  2. A refusal from the server stays on the panel, in words, and nothing else changes.
 *  3. Typing part of a number the inbox already holds lists that conversation; a press opens it without asking the server
 *     to start anything.
 *  4. «غير مقروءة» and «المسندة لي» narrow the open list on screen.
 *  5. On a phone the back button closes the open conversation back to the list — it never leaves the inbox.
 */

vi.mock('@/context/AppContext', () => ({
  useApp: () => ({ currentUser: { id: 'u1', role: 'MODERATOR', permissions: ['whatsapp.view', 'whatsapp.send'] } }),
}));
vi.mock('@/components/shell/ScreenGuide', () => ({ GuideButton: () => null }));
vi.mock('@/hooks/useLiveRefresh', () => ({ useLiveRefresh: () => {} }));

type Call = { path: string; init?: RequestInit };
const calls: Call[] = [];
const ROW = { status: 'OPEN', lastMessageAt: null, lastMessagePreview: 'مرحبا' };
const MINE = { ...ROW, id: 'c1', customerPhone: '962790000001', customerName: 'زبونة مسندة', unreadCount: 2, assignedUserId: 'u1' };
const FREE = { ...ROW, id: 'c2', customerPhone: '962780000002', customerName: 'زبون حر', unreadCount: 0, assignedUserId: null };
const NEW = { ...ROW, id: 'c9', customerPhone: '962790000099', customerName: 'رقم جديد', unreadCount: 0, assignedUserId: null };
let refuseStart: string | null = null;

vi.mock('@/lib/screen-api', async (orig) => {
  const real = await orig<typeof import('@/lib/screen-api')>();
  return {
    ...real,
    screenApi: vi.fn(async (path: string, init?: RequestInit) => {
      calls.push({ path, init });
      if (path === '/api/whatsapp/connection') return { status: 'CONNECTED', connection: { id: 'k' } };
      if (path.startsWith('/api/whatsapp/conversations?')) return { conversations: [MINE, FREE] };
      if (path === '/api/whatsapp/conversations/start') {
        if (refuseStart) throw new Error(refuseStart);
        return { id: 'c9' };
      }
      for (const c of [MINE, FREE, NEW]) {
        if (path === `/api/whatsapp/conversations/${c.id}`) return { conversation: c, messages: [], recentOrders: [] };
      }
      return {};
    }),
  };
});

import { WhatsAppInboxScreen } from './WhatsAppInboxScreen';

beforeEach(() => {
  calls.length = 0;
  refuseStart = null;
});
afterEach(cleanup);

async function openInbox() {
  render(<WhatsAppInboxScreen />);
  await screen.findByText('زبونة مسندة');
}
async function openNewChat() {
  await openInbox();
  fireEvent.click(screen.getAllByRole('button', { name: 'محادثة جديدة' })[0]);
  return screen.findByLabelText('رقم الزبون');
}
const started = () => calls.filter((c) => c.path === '/api/whatsapp/conversations/start');

describe('1 · a typed number lands in its conversation', () => {
  it('the green row opens the thread and the inbox is in it — the panel is gone', async () => {
    const input = await openNewChat();
    fireEvent.change(input, { target: { value: '0790000099' } });
    fireEvent.change(screen.getByLabelText('اسم الزبون'), { target: { value: ' رقم جديد ' } });
    const go = screen.getByRole('button', { name: /مراسلة 0790000099/ });
    await act(async () => { fireEvent.click(go); });
    await screen.findByPlaceholderText('اكتب رسالة...');
    expect(screen.queryByLabelText('رقم الزبون')).toBeNull();
    expect(started()).toHaveLength(1);
    expect(started()[0].init?.method).toBe('POST');
    expect(started()[0].init?.body).toBe(JSON.stringify({ phone: '0790000099', name: 'رقم جديد' }));
    expect(calls.some((c) => c.path === '/api/whatsapp/conversations/c9')).toBe(true);
    // nothing is sent on the way in
    expect(calls.some((c) => c.path.endsWith('/messages') && c.init?.method === 'POST')).toBe(false);
  });

  it('Enter in the number does the same, and a number too short to be one cannot be started', async () => {
    const input = await openNewChat();
    fireEvent.change(input, { target: { value: '079' } });
    expect((screen.getByRole('button', { name: /مراسلة الرقم/ }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.submit(input.closest('form')!);
    expect(started()).toHaveLength(0);
    fireEvent.change(input, { target: { value: '+962 79 000 0099' } });
    await act(async () => { fireEvent.submit(input.closest('form')!); });
    await screen.findByPlaceholderText('اكتب رسالة...');
    expect(started()[0].init?.body).toBe(JSON.stringify({ phone: '+962 79 000 0099' }));
  });
});

describe('2 · a refusal stays on the panel, in words', () => {
  it('the server’s reason shows and nothing opens', async () => {
    refuseStart = 'هالرقم إله محادثة مسندة لموظف تاني — اطلب من المدير يسندها إلك.';
    const input = await openNewChat();
    fireEvent.change(input, { target: { value: '0790000001' } });
    await act(async () => { fireEvent.submit(input.closest('form')!); });
    expect((await screen.findByRole('alert')).textContent).toContain('مسندة لموظف تاني');
    expect(screen.getByLabelText('رقم الزبون')).toBeTruthy();
    expect(screen.queryByPlaceholderText('اكتب رسالة...')).toBeNull();
  });
});

describe('3 · a number the inbox already holds is listed as it is typed', () => {
  it('part of the number lists that one conversation, and a press opens it without starting anything', async () => {
    const input = await openNewChat();
    fireEvent.change(input, { target: { value: '07900' } });
    const found = await screen.findByText('محادثات موجودة');
    const list = found.parentElement!;
    expect(within(list).getByText('زبونة مسندة')).toBeTruthy();
    expect(within(list).queryByText('زبون حر')).toBeNull();
    await act(async () => { fireEvent.click(within(list).getByText('زبونة مسندة').closest('button')!); });
    await screen.findByPlaceholderText('اكتب رسالة...');
    expect(started()).toHaveLength(0);
    expect(screen.queryByLabelText('رقم الزبون')).toBeNull();
  });

  it('a name finds it too', async () => {
    const input = await openNewChat();
    fireEvent.change(input, { target: { value: 'حر' } });
    expect(within((await screen.findByText('محادثات موجودة')).parentElement!).getByText('زبون حر')).toBeTruthy();
  });
});

describe('4 · the chips narrow the open list', () => {
  it('«غير مقروءة» and «المسندة لي» keep only what they say; «مفتوحة» shows all again', async () => {
    await openInbox();
    const radios = within(screen.getByRole('radiogroup', { name: 'حالة المحادثات' })).getAllByRole('radio');
    fireEvent.click(radios[1]);
    await waitFor(() => expect(screen.queryByText('زبون حر')).toBeNull());
    expect(screen.getByText('زبونة مسندة')).toBeTruthy();
    fireEvent.click(radios[2]);
    await waitFor(() => expect(radios[2].getAttribute('aria-checked')).toBe('true'));
    expect(screen.queryByText('زبون حر')).toBeNull();
    expect(screen.getByText('زبونة مسندة')).toBeTruthy();
    fireEvent.click(radios[0]);
    await screen.findByText('زبون حر');
  });
});

describe('5 · a phone’s back button', () => {
  beforeEach(() => { Object.defineProperty(window, 'innerWidth', { value: 375, configurable: true }); });

  it('closes the open conversation back to the list, and stays in the inbox', async () => {
    const { container } = render(<WhatsAppInboxScreen />);
    await screen.findByText('زبونة مسندة');
    const before = window.history.length;
    fireEvent.click(screen.getByText('زبونة مسندة').closest('button')!);
    await screen.findByPlaceholderText('اكتب رسالة...');
    expect(window.history.length).toBe(before + 1);
    const [list] = [...container.querySelectorAll<HTMLElement>('.zk-card')];
    expect(list.className).toMatch(/(^|\s)hidden(\s|$)/);
    await act(async () => { window.dispatchEvent(new PopStateEvent('popstate')); });
    await waitFor(() => expect(list.className).not.toMatch(/(^|\s)hidden(\s|$)/));
  });
});
