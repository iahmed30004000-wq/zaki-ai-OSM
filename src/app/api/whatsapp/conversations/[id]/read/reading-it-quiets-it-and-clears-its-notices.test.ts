import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * READING A CONVERSATION QUIETS IT AND PUTS ITS NOTICES OUT OF THE BELL («أنا بتابعها», 17/12).
 *
 *  · the read door keeps the moment (`lastReadAt`): a customer's message within minutes of it is a live chat, no notice rings;
 *  · it marks the conversation's `WHATSAPP_MESSAGE` notices read — hers, and everybody's when nobody follows it;
 *  · opening it (the first page of the thread, not the poll) marks HER notices about it read.
 */
const h = vi.hoisted(() => ({
  db: {
    whatsAppConversation: { findFirst: vi.fn(), update: vi.fn() },
    whatsAppMessage: { findFirst: vi.fn(), findMany: vi.fn() },
    notification: { updateMany: vi.fn() },
    order: { findMany: vi.fn() },
  },
  who: { id: 'reem', role: 'MODERATOR', status: 'ACTIVE', companyId: 'c1', permissions: [] } as unknown,
}));
vi.mock('@/lib/db', () => ({ db: h.db }));
vi.mock('@/lib/auth', () => ({
  requireAuth: async () => h.who,
  requirePermission: async () => h.who,
  requireCompanyTenant: async () => ({ user: h.who, companyId: 'c1' }),
  tenantOf: async (user: unknown) => ({ user, companyId: 'c1' }),
}));
vi.mock('@/lib/whatsapp/config', () => ({ getAccessToken: async () => null, getPhoneNumberId: async () => null }));
vi.mock('@/lib/whatsapp/here', () => ({ whatsappHere: async () => ({ here: true, only: null }) }));
vi.mock('@/lib/whatsapp/send', () => ({ templateReady: async () => false }));
vi.mock('@/lib/whatsapp/bot/settings', () => ({ botAgent: async () => ({ active: false, name: 'سارة', avatarText: 'س' }) }));
vi.mock('@/lib/whatsapp/message-view', () => ({ viewsOf: async () => [] }));

import { POST as read } from './route';
import { GET as open } from '../route';

const params = { params: Promise.resolve({ id: 'cv1' }) };
const LINK = '/growth/whatsapp/inbox?c=cv1';

beforeEach(() => {
  vi.clearAllMocks();
  h.db.whatsAppConversation.update.mockResolvedValue({});
  h.db.notification.updateMany.mockResolvedValue({ count: 1 });
  h.db.whatsAppMessage.findMany.mockResolvedValue([]);
  h.db.order.findMany.mockResolvedValue([]);
});

describe('the read door', () => {
  it('keeps the moment it was read, beside the unread count', async () => {
    h.db.whatsAppConversation.findFirst.mockResolvedValue({ id: 'cv1', assignedUserId: 'reem', lastMessageAt: null });
    const before = Date.now();
    await read(new Request('http://x', { method: 'POST' }), params);
    const data = h.db.whatsAppConversation.update.mock.calls[0][0].data;
    expect(data.unreadCount).toBe(0);
    expect(data.lastReadAt.getTime()).toBeGreaterThanOrEqual(before);
  });

  it('a followed conversation: only HER notices about it are marked read', async () => {
    h.db.whatsAppConversation.findFirst.mockResolvedValue({ id: 'cv1', assignedUserId: 'reem', lastMessageAt: null });
    await read(new Request('http://x', { method: 'POST' }), params);
    expect(h.db.notification.updateMany.mock.calls[0][0]).toEqual({
      where: { companyId: 'c1', isRead: false, type: 'WHATSAPP_MESSAGE', link: LINK, userId: 'reem' },
      data: { isRead: true },
    });
  });

  it('a conversation nobody follows: everybody’s notices about it are marked read (it went to the whole inbox)', async () => {
    h.db.whatsAppConversation.findFirst.mockResolvedValue({ id: 'cv1', assignedUserId: null, lastMessageAt: null });
    await read(new Request('http://x', { method: 'POST' }), params);
    expect(h.db.notification.updateMany.mock.calls[0][0].where).toEqual({ companyId: 'c1', isRead: false, type: 'WHATSAPP_MESSAGE', link: LINK });
  });
});

describe('opening the thread', () => {
  const conv = { id: 'cv1', customerPhone: '962790000000', assignedUserId: null, assignedTo: null, customer: null, customerId: null, lastInboundAt: null };

  it('the first page marks her notices about it read; the poll does not touch the bell', async () => {
    h.db.whatsAppConversation.findFirst.mockResolvedValue(conv);
    expect((await open(new Request('http://x/api/whatsapp/conversations/cv1'), params)).status).toBe(200);
    expect(h.db.notification.updateMany.mock.calls[0][0].where).toEqual({ companyId: 'c1', isRead: false, type: 'WHATSAPP_MESSAGE', link: LINK, userId: 'reem' });
    h.db.notification.updateMany.mockClear();
    await open(new Request(`http://x/api/whatsapp/conversations/cv1?since=${encodeURIComponent(new Date().toISOString())}`), params);
    expect(h.db.notification.updateMany).not.toHaveBeenCalled();
  });
});
