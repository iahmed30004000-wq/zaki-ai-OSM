// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import React from 'react';

/**
 * THE NEWEST MESSAGE IS ON TOP — as in WhatsApp.
 *
 *  · the list is drawn newest-message first, whatever order the rows arrive in;
 *  · a reply sent from this screen moves its chat to the top at once, not on the next poll.
 * (A customer writing to a closed chat opens it again: src/lib/whatsapp/inbound.test.ts.)
 */

vi.mock('@/context/AppContext', () => ({ useApp: () => ({ currentUser: { id: 'u1', role: 'MODERATOR', permissions: ['whatsapp.view', 'whatsapp.send'] } }) }));
vi.mock('@/components/shell/ScreenGuide', () => ({ GuideButton: () => null }));
vi.mock('@/hooks/useLiveRefresh', () => ({ useLiveRefresh: () => {} }));

const HOUR = 3600_000;
const ago = (h: number) => new Date(Date.now() - h * HOUR).toISOString();
// The server's rows, deliberately not in order: the screen must not rely on it.
const OLD = { id: 'c-old', customerPhone: '962790000011', customerName: 'رامي القديم', status: 'OPEN', unreadCount: 0, lastMessageAt: ago(5), lastMessagePreview: 'شكراً', lastMessageType: 'TEXT' };
const MID = { id: 'c-mid', customerPhone: '962790000012', customerName: 'هبة الوسط', status: 'OPEN', unreadCount: 0, lastMessageAt: ago(2), lastMessagePreview: 'تمام', lastMessageType: 'TEXT' };
const NEW = { id: 'c-new', customerPhone: '962790000013', customerName: 'سامر الجديد', status: 'OPEN', unreadCount: 1, lastMessageAt: ago(0.1), lastMessagePreview: 'مرحبا', lastMessageType: 'TEXT' };

vi.mock('@/lib/screen-api', async (orig) => {
  const real = await orig<typeof import('@/lib/screen-api')>();
  return {
    ...real,
    screenApi: vi.fn(async (path: string, init?: RequestInit) => {
      if (path === '/api/whatsapp/connection') return { status: 'CONNECTED', connection: { id: 'k' } };
      if (path.startsWith('/api/whatsapp/conversations?')) return { conversations: [OLD, NEW, MID] };
      if (path.endsWith('/read')) return {};
      if (path === '/api/whatsapp/conversations/c-old/messages' && init?.method === 'POST') {
        return { message: { id: 'm1', direction: 'OUTBOUND', messageType: 'TEXT', text: 'أهلاً رامي', status: 'SENT', createdAt: new Date().toISOString() } };
      }
      if (path.startsWith('/api/whatsapp/conversations/c-old')) return { conversation: { ...OLD, windowOpen: true }, messages: [], recentOrders: [] };
      return {};
    }),
  };
});

import { WhatsAppInboxScreen } from './WhatsAppInboxScreen';

beforeEach(() => window.sessionStorage.clear());
afterEach(cleanup);

/** The names of the list rows, top to bottom: a row is a button with a name and a last-message line. */
const PREVIEWS = ['شكراً', 'تمام', 'مرحبا', 'أهلاً رامي'];
const rows = () => screen.getAllByRole('button')
  .filter((b) => PREVIEWS.some((p) => b.textContent?.includes(p)))
  .map((b) => [OLD, MID, NEW].find((c) => b.textContent?.includes(c.customerName!))?.customerName)
  .filter(Boolean);

describe('the newest message is on top', () => {
  it('draws the list newest first, whatever order the rows arrive in', async () => {
    render(<WhatsAppInboxScreen />);
    await screen.findAllByText('سامر الجديد');
    expect(rows()).toEqual(['سامر الجديد', 'هبة الوسط', 'رامي القديم']);
  });

  it('a reply from this screen moves its chat to the top at once', async () => {
    render(<WhatsAppInboxScreen />);
    const row = (await screen.findAllByText('رامي القديم')).map((el) => el.closest('button')).find(Boolean)!;
    fireEvent.click(row);
    const box = await screen.findByPlaceholderText('اكتب رسالة...');
    fireEvent.change(box, { target: { value: 'أهلاً رامي' } });
    expect(rows()[0]).toBe('سامر الجديد');
    await act(async () => { fireEvent.keyDown(box, { key: 'Enter' }); });
    await waitFor(() => expect(rows()).toEqual(['رامي القديم', 'سامر الجديد', 'هبة الوسط']));
  });
});
