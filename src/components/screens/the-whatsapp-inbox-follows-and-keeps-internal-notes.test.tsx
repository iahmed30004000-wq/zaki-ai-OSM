// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import React from 'react';

/**
 * «أنا بتابعها» AND «ملاحظات داخلية» IN THE WHATSAPP INBOX (the owner, 17/12).
 *
 *  · the open conversation says who follows it and since when; «أنا بتابعها» follows it, «اتركها» leaves it, and the list row
 *    says the same at once;
 *  · somebody else's conversation shows her name and no press (only a holder of «إسناد» may take it over); a refusal is said;
 *  · without the send key there is no press;
 *  · the customer's card holds the internal notes, marked as never reaching the customer; a note is written with the send key
 *    only.
 */

const USER: { current: { id: string; role: string; permissions: string[] } } = {
  current: { id: 'me', role: 'MODERATOR', permissions: ['whatsapp.view', 'whatsapp.send'] },
};
vi.mock('@/context/AppContext', () => ({ useApp: () => ({ currentUser: USER.current }) }));
vi.mock('@/components/shell/ScreenGuide', () => ({ GuideButton: () => null }));
vi.mock('@/hooks/useLiveRefresh', () => ({ useLiveRefresh: () => {} }));
const ask = vi.hoisted(() => ({ answer: true, asked: [] as Array<{ title: string }> }));
vi.mock('@/components/ui/Confirm', () => ({
  useConfirm: () => async (o: { title: string }) => {
    ask.asked.push(o);
    return ask.answer;
  },
}));

type Call = { path: string; init?: RequestInit };
const calls: Call[] = [];
const TODAY_10 = new Date(new Date().setHours(10, 30, 0, 0)).toISOString();
const state: { conv: Record<string, unknown>; followAnswer: unknown; followFails: string | null } = {
  conv: {},
  followAnswer: null,
  followFails: null,
};
const base = () => ({
  id: 'c1',
  customerPhone: '962790000001',
  customerName: 'زبون تجريبي',
  status: 'OPEN',
  unreadCount: 0,
  lastMessageAt: null,
  lastMessagePreview: 'مرحبا',
  assignedUserId: null,
  assignedAt: null,
  assignedTo: null,
});
vi.mock('@/lib/screen-api', async (orig) => {
  const real = await orig<typeof import('@/lib/screen-api')>();
  return {
    ...real,
    screenApi: vi.fn(async (path: string, init?: RequestInit) => {
      calls.push({ path, init });
      if (path === '/api/whatsapp/connection') return { status: 'CONNECTED', connection: { id: 'k' } };
      if (path.startsWith('/api/whatsapp/conversations?')) return { conversations: [state.conv] };
      if (path === '/api/whatsapp/conversations/c1/assign') return { ok: true, assignedUserId: null, assignedAt: null, assignedTo: null };
      if (path === '/api/whatsapp/conversations/c1/follow') {
        if (state.followFails) throw new Error(state.followFails);
        return state.followAnswer;
      }
      if (path === '/api/whatsapp/conversations/c1/notes' && init?.method === 'POST') {
        const { body } = JSON.parse(String(init.body));
        return { note: { id: 'n2', body, authorName: 'سارة', createdAt: new Date().toISOString() } };
      }
      if (path.startsWith('/api/whatsapp/conversations/c1/notes?')) {
        return { notes: [{ id: 'n0', body: 'ملاحظة قديمة', authorName: 'هبة', createdAt: '2026-12-01T08:00:00.000Z' }], hasOlder: false };
      }
      if (path === '/api/whatsapp/conversations/c1/notes') {
        return { notes: [{ id: 'n1', body: 'بدّه يتصل بعد العصر', authorName: 'ريم', createdAt: '2026-12-17T08:00:00.000Z' }], hasOlder: true };
      }
      if (path.startsWith('/api/whatsapp/conversations/c1')) return { conversation: state.conv, messages: [], recentOrders: [] };
      return {};
    }),
  };
});

import { WhatsAppInboxScreen } from './WhatsAppInboxScreen';

beforeEach(() => {
  calls.length = 0;
  state.conv = base();
  state.followAnswer = null;
  state.followFails = null;
  ask.answer = true;
  ask.asked.length = 0;
  USER.current = { id: 'me', role: 'MODERATOR', permissions: ['whatsapp.view', 'whatsapp.send'] };
});
afterEach(cleanup);

async function openConversation() {
  render(<WhatsAppInboxScreen />);
  await screen.findByText('زبون تجريبي');
  fireEvent.click(screen.getByText('زبون تجريبي').closest('button')!);
  await screen.findByPlaceholderText('اكتب رسالة...');
  return screen.getByRole('group', { name: 'متابعة المحادثة' });
}

describe('«أنا بتابعها»', () => {
  it('a free conversation says nobody follows it, and the press follows it: the head and the list row say «إنتِ بتتابعيها من …»', async () => {
    const bar = await openConversation();
    expect(bar.textContent).toContain('ما حدا بيتابعها');
    state.followAnswer = { ok: true, assignedUserId: 'me', assignedAt: TODAY_10, assignedTo: { id: 'me', name: 'سارة' } };
    await act(async () => { fireEvent.click(within(bar).getByRole('button', { name: 'أنا بتابعها' })); });
    const post = calls.find((c) => c.path === '/api/whatsapp/conversations/c1/follow');
    expect(post?.init?.method).toBe('POST');
    expect(post?.init?.body).toBe(JSON.stringify({ follow: true }));
    await waitFor(() => expect(bar.textContent).toContain('إنتِ بتتابعيها من 10:30'));
    expect(within(bar).getByRole('button', { name: 'اتركها' })).toBeTruthy();
    // The list row says it too, without waiting for the next poll.
    expect(document.querySelector('.wa-row .wa-sub')?.textContent).toBe('إنتِ بتتابعيها من 10:30');
  });

  it('«اتركها» on her own sends follow: false and the line goes back to nobody', async () => {
    state.conv = { ...base(), assignedUserId: 'me', assignedAt: TODAY_10, assignedTo: { id: 'me', name: 'سارة' } };
    const bar = await openConversation();
    state.followAnswer = { ok: true, assignedUserId: null, assignedAt: null, assignedTo: null };
    await act(async () => { fireEvent.click(within(bar).getByRole('button', { name: 'اتركها' })); });
    expect(calls.find((c) => c.path.endsWith('/follow'))?.init?.body).toBe(JSON.stringify({ follow: false }));
    await waitFor(() => expect(bar.textContent).toContain('ما حدا بيتابعها'));
  });

  it('somebody else’s: her name and the time, and no press for an agent', async () => {
    state.conv = { ...base(), assignedUserId: 'reem', assignedAt: TODAY_10, assignedTo: { id: 'reem', name: 'ريم' } };
    const bar = await openConversation();
    expect(bar.textContent).toContain('بتتابعها ريم من 10:30');
    expect(within(bar).queryByRole('button')).toBeNull();
    expect(document.querySelector('.wa-row .wa-sub')?.textContent).toBe('بتتابعها ريم من 10:30');
  });

  it('a supervisor (whatsapp.assign) is asked before she takes it over; saying no sends nothing', async () => {
    USER.current = { ...USER.current, permissions: ['whatsapp.view', 'whatsapp.send', 'whatsapp.assign'] };
    state.conv = { ...base(), assignedUserId: 'reem', assignedAt: TODAY_10, assignedTo: { id: 'reem', name: 'ريم' } };
    const bar = await openConversation();
    ask.answer = false;
    await act(async () => { fireEvent.click(within(bar).getByRole('button', { name: 'أنا بتابعها' })); });
    expect(ask.asked[0].title).toContain('ريم');
    expect(calls.some((c) => c.path.endsWith('/follow'))).toBe(false);
    ask.answer = true;
    state.followAnswer = { ok: true, assignedUserId: 'me', assignedAt: TODAY_10, assignedTo: { id: 'me', name: 'سارة' } };
    await act(async () => { fireEvent.click(within(bar).getByRole('button', { name: 'أنا بتابعها' })); });
    expect(calls.filter((c) => c.path.endsWith('/follow'))).toHaveLength(1);
    await waitFor(() => expect(bar.textContent).toContain('إنتِ بتتابعيها'));
  });

  it('a refusal is said in the line, and goes once the follower changes', async () => {
    USER.current = { ...USER.current, permissions: ['whatsapp.view', 'whatsapp.send', 'whatsapp.assign'] };
    state.conv = { ...base(), assignedUserId: 'reem', assignedAt: TODAY_10, assignedTo: { id: 'reem', name: 'ريم' } };
    const bar = await openConversation();
    state.followFails = 'بتتابعها ريم — ما بتقدري تاخديها.';
    await act(async () => { fireEvent.click(within(bar).getByRole('button', { name: 'أنا بتابعها' })); });
    await waitFor(() => expect(within(bar).getByRole('alert').textContent).toBe('بتتابعها ريم — ما بتقدري تاخديها.'));
    // The supervisor's «مُسندة إلى» gives it to somebody else: the refusal was about ريم, it is not true any more.
    fireEvent.change(screen.getByRole('combobox', { name: 'إسناد المحادثة' }), { target: { value: '' } });
    await waitFor(() => expect(within(bar).queryByRole('alert')).toBeNull());
  });

  it('without the send key the line is read-only', async () => {
    USER.current = { ...USER.current, permissions: ['whatsapp.view'] };
    render(<WhatsAppInboxScreen />);
    await screen.findByText('زبون تجريبي');
    fireEvent.click(screen.getByText('زبون تجريبي').closest('button')!);
    const bar = await screen.findByRole('group', { name: 'متابعة المحادثة' });
    expect(within(bar).queryByRole('button')).toBeNull();
  });
});

describe('«ملاحظات داخلية»', () => {
  it('the customer’s card shows the notes, says they never reach the customer, and saves a new one', async () => {
    await openConversation();
    expect(calls.some((c) => c.path === '/api/whatsapp/conversations/c1/notes')).toBe(false); // not read while the card is closed
    fireEvent.click(screen.getAllByRole('button', { name: 'معلومات الزبون' })[0]);
    const panel = await screen.findByRole('region', { name: 'ملاحظات داخلية' });
    expect(panel.textContent).toContain('ما بتوصل للزبون');
    await within(panel).findByText('بدّه يتصل بعد العصر');
    expect(panel.textContent).toContain('ريم');
    fireEvent.change(within(panel).getByLabelText('ملاحظة داخلية جديدة'), { target: { value: '  ردّ عليه بكرة  ' } });
    await act(async () => { fireEvent.click(within(panel).getByRole('button', { name: 'احفظ الملاحظة' })); });
    const post = calls.find((c) => c.path === '/api/whatsapp/conversations/c1/notes' && c.init?.method === 'POST');
    expect(post?.init?.body).toBe(JSON.stringify({ body: 'ردّ عليه بكرة' }));
    await within(panel).findByText('ردّ عليه بكرة');
  });

  it('«أقدم» asks for the page before the oldest note shown, and puts it above', async () => {
    await openConversation();
    fireEvent.click(screen.getAllByRole('button', { name: 'معلومات الزبون' })[0]);
    const panel = await screen.findByRole('region', { name: 'ملاحظات داخلية' });
    await within(panel).findByText('بدّه يتصل بعد العصر');
    await act(async () => { fireEvent.click(within(panel).getByRole('button', { name: 'أقدم' })); });
    expect(calls.some((c) => c.path === '/api/whatsapp/conversations/c1/notes?beforeAt=2026-12-17T08%3A00%3A00.000Z&beforeId=n1')).toBe(true);
    const items = await within(panel).findAllByRole('listitem');
    expect(items.map((li) => li.querySelector('p')?.textContent)).toEqual(['ملاحظة قديمة', 'بدّه يتصل بعد العصر']);
    expect(within(panel).queryByRole('button', { name: 'أقدم' })).toBeNull();
  });

  it('without the send key the notes are read, and there is no box to write one', async () => {
    USER.current = { ...USER.current, permissions: ['whatsapp.view'] };
    render(<WhatsAppInboxScreen />);
    await screen.findByText('زبون تجريبي');
    fireEvent.click(screen.getByText('زبون تجريبي').closest('button')!);
    await screen.findByRole('group', { name: 'متابعة المحادثة' });
    fireEvent.click(screen.getAllByRole('button', { name: 'معلومات الزبون' })[0]);
    const panel = await screen.findByRole('region', { name: 'ملاحظات داخلية' });
    await within(panel).findByText('بدّه يتصل بعد العصر');
    expect(within(panel).queryByLabelText('ملاحظة داخلية جديدة')).toBeNull();
    expect(within(panel).queryByRole('button', { name: 'احفظ الملاحظة' })).toBeNull();
  });
});
