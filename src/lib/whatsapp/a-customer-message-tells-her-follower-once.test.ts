import crypto from 'crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * ═══════════════════════════════════════════════════════════════════════
 * A CUSTOMER'S NEW WHATSAPP MESSAGE TELLS HER FOLLOWER — ONCE PER RUN OF UNREAD MESSAGES (the owner, 17/12).
 *
 *  1. The webhook names a conversation only when its unread count went 0 → 1 (a second unread message, a reaction: nothing), with
 *     its follower at that moment; the route tells after it has answered.
 *  2. A follower who may read the inbox is the ONLY one told; nobody follows → the holders of `whatsapp.view`; a follower who can no
 *     longer read → the viewers whose inbox is not narrowed to «المسندة إليه» (the only ones who can open it).
 *  3. The switch «إشعار رسائل واتساب للمتابِعة»: no choice saved = ON, `{ on: false }` = nobody is told, an unreadable document = ON.
 *  4. The notice never carries the message, the name or the number; it links to the conversation.
 *  5. Nothing the staff or the bot send (OUTBOUND) reaches the notice: only the webhook route calls it.
 *  6. A live chat does not ring: read within `READ_QUIET_MS` = no notice; reading a conversation puts its notices out of the bell.
 *  7. The reading wall: a number of a country the company's WhatsApp does not serve is news for nobody; the inbox's people are read
 *     once per company per delivery.
 *  8. A supervisor who takes a conversation over tells the one who followed it, in one line with no customer data.
 * ═══════════════════════════════════════════════════════════════════════
 */

const h = vi.hoisted(() => ({
  db: {
    whatsAppConnection: { findFirst: vi.fn(), update: vi.fn() },
    whatsAppMessage: { findUnique: vi.fn(), create: vi.fn(), updateMany: vi.fn() },
    whatsAppConversation: { upsert: vi.fn(), update: vi.fn() },
    customer: { findFirst: vi.fn() },
    company: { findUnique: vi.fn() },
    notification: { updateMany: vi.fn(), findMany: vi.fn() },
  },
  audience: vi.fn(),
  notify: vi.fn(async (o: { recipients?: unknown[] }) => o.recipients?.length ?? 0),
}));
vi.mock('../db', () => ({ db: h.db }));
vi.mock('@/lib/db', () => ({ db: h.db }));
vi.mock('../notification-audience', () => ({ resolveAudience: (q: unknown) => h.audience(q) }));
vi.mock('../notification', () => ({ createNotification: (o: { recipients?: unknown[] }) => h.notify(o) }));

import { attachGrants } from '../authorization';
import type { SessionUser } from '@/types/auth';
import { processWebhookPayload } from './inbound';
import {
  FOLLOWER_NOTICE_KEY, READ_QUIET_MS, clearConversationNotices, conversationLink, parseFollowerNotice, tellInboundNews, tellPreviousFollower,
  type InboundNews,
} from './following';
import { COMPANY_COUNTRIES_KEY, forgetCompanyCountries } from './company-countries';

type G = Record<string, { scope: 'ALL_COMPANY' | 'ASSIGNED' }>;
const person = (id: string, grants: G): SessionUser =>
  attachGrants({ id, name: id, role: 'MODERATOR', status: 'ACTIVE', companyId: 'co1', permissions: Object.keys(grants) } as unknown as SessionUser, {
    fullAccess: false,
    grants,
  });
const VIEW: G = { 'whatsapp.view': { scope: 'ALL_COMPANY' } };
const VIEW_ASSIGNED: G = { 'whatsapp.view': { scope: 'ASSIGNED' } };
const PHONE = '962790000000';

const payload = (messages: unknown[]) => ({ entry: [{ changes: [{ value: { metadata: { phone_number_id: 'PN1' }, messages } }] }] });
const news = (conversationId: string, followerId: string | null, over: Partial<InboundNews> = {}): InboundNews => ({
  companyId: 'co1', conversationId, followerId, customerPhone: PHONE, lastReadAt: null, ...over,
});
const text = (id: string) => ({ from: PHONE, id, timestamp: '1764150000', type: 'text', text: { body: 'وين طلبي؟' } });

beforeEach(() => {
  vi.clearAllMocks();
  h.db.whatsAppConnection.findFirst.mockResolvedValue({ id: 'cn1', companyId: 'co1', phoneNumberId: 'PN1' });
  h.db.whatsAppConnection.update.mockResolvedValue({});
  h.db.whatsAppMessage.findUnique.mockResolvedValue(null);
  h.db.whatsAppMessage.create.mockImplementation(async () => ({ id: 'm-new' }));
  h.db.whatsAppConversation.upsert.mockResolvedValue({ id: 'cv1', customerName: 'أبو أحمد', customerId: null });
  h.db.customer.findFirst.mockResolvedValue(null);
  h.db.company.findUnique.mockResolvedValue({ settings: null });
  h.db.notification.updateMany.mockResolvedValue({ count: 0 });
  h.db.notification.findMany.mockResolvedValue([]);
  forgetCompanyCountries();
});

describe('1 · the webhook names the conversation once per run of unread messages', () => {
  it('the first unread message (0 → 1) names it, with its follower', async () => {
    h.db.whatsAppConversation.update.mockResolvedValue({ unreadCount: 1, assignedUserId: 'reem' });
    const r = await processWebhookPayload(payload([text('w1')]));
    expect(r.followerNews).toEqual([{ companyId: 'co1', conversationId: 'cv1', followerId: 'reem', customerPhone: PHONE, lastReadAt: null }]);
  });

  it('a second unread message (1 → 2) of a conversation read a minute before names nothing (a live chat)', async () => {
    h.db.whatsAppConversation.update.mockResolvedValue({ unreadCount: 2, assignedUserId: 'reem', lastReadAt: new Date(1764150000 * 1000 - 60_000) });
    const r = await processWebhookPayload(payload([text('w2')]));
    expect(r.followerNews).toBeUndefined();
  });

  it('two messages in one delivery: only the first one names it', async () => {
    h.db.whatsAppConversation.update.mockResolvedValueOnce({ unreadCount: 1, assignedUserId: null }).mockResolvedValueOnce({ unreadCount: 2, assignedUserId: null });
    const r = await processWebhookPayload(payload([text('w3'), text('w4')]));
    expect(r.followerNews).toEqual([{ companyId: 'co1', conversationId: 'cv1', followerId: null, customerPhone: PHONE, lastReadAt: null }]);
  });

  it('a reaction adds nothing unread and names nothing', async () => {
    h.db.whatsAppConversation.update.mockResolvedValue({ unreadCount: 1, assignedUserId: null });
    const r = await processWebhookPayload(payload([{ from: PHONE, id: 'w5', type: 'reaction', reaction: { message_id: 'wamid.OUT', emoji: '👍' } }]));
    expect(r.followerNews).toBeUndefined();
  });
});

describe('2 · who hears it', () => {
  it('a follower who may read the inbox is the only one told — the viewers are not even asked', async () => {
    h.audience.mockImplementation(async (q: { audience: { userIds?: string[] } }) => (q.audience.userIds ? [person('reem', VIEW)] : [person('other', VIEW)]));
    await tellInboundNews([news('cv1', 'reem')]);
    expect(h.notify).toHaveBeenCalledTimes(1);
    const sent = h.notify.mock.calls[0][0] as unknown as { recipients: SessionUser[]; type: string; link: string };
    expect(sent.recipients.map((u) => u.id)).toEqual(['reem']);
    expect(sent.type).toBe('WHATSAPP_MESSAGE');
    expect(sent.link).toBe('/growth/whatsapp/inbox?c=cv1');
    expect(h.audience.mock.calls.every(([q]) => !(q as { audience: { permission?: string } }).audience.permission)).toBe(true);
  });

  it('nobody follows: every holder of whatsapp.view is told (the scope «المسندة إليه» reads the free ones too)', async () => {
    h.audience.mockResolvedValue([person('a', VIEW), person('b', VIEW_ASSIGNED)]);
    await tellInboundNews([news('cv1', null)]);
    expect(h.audience.mock.calls[0][0]).toMatchObject({ companyId: 'co1', storeId: null, audience: { permission: 'whatsapp.view' } });
    expect((h.notify.mock.calls[0][0] as unknown as { recipients: SessionUser[] }).recipients.map((u) => u.id)).toEqual(['a', 'b']);
  });

  it('a follower who lost the inbox key: the viewers who can open it (not narrowed to «المسندة إليه») are told instead', async () => {
    h.audience.mockImplementation(async (q: { audience: { userIds?: string[] } }) =>
      q.audience.userIds ? [person('reem', {})] : [person('a', VIEW), person('b', VIEW_ASSIGNED)]
    );
    await tellInboundNews([news('cv1', 'reem')]);
    expect((h.notify.mock.calls[0][0] as unknown as { recipients: SessionUser[] }).recipients.map((u) => u.id)).toEqual(['a']);
  });
});

describe('3 · the switch', () => {
  it('no choice saved, or any value but an explicit off, is ON', () => {
    expect(parseFollowerNotice(undefined)).toBe(true);
    expect(parseFollowerNotice(null)).toBe(true);
    expect(parseFollowerNotice({ on: true })).toBe(true);
    expect(parseFollowerNotice('off')).toBe(true);
    expect(parseFollowerNotice({ on: false })).toBe(false);
  });

  it('switched off: nobody is told, and nobody is even looked up', async () => {
    h.db.company.findUnique.mockResolvedValue({ settings: JSON.stringify({ [FOLLOWER_NOTICE_KEY]: { on: false } }) });
    h.audience.mockResolvedValue([person('reem', VIEW)]);
    expect(await tellInboundNews([news('cv1', 'reem')])).toBe(0);
    expect(h.notify).not.toHaveBeenCalled();
    expect(h.audience).not.toHaveBeenCalled();
  });

  it('a settings document that cannot be read is ON', async () => {
    h.db.company.findUnique.mockResolvedValue({ settings: '{broken' });
    h.audience.mockResolvedValue([person('reem', VIEW)]);
    await tellInboundNews([news('cv1', 'reem')]);
    expect(h.notify).toHaveBeenCalledTimes(1);
  });
});

describe('4 · the words', () => {
  it('neither the message, nor the name, nor the number', async () => {
    h.audience.mockImplementation(async (q: { audience: { userIds?: string[] } }) => (q.audience.userIds ? [person('reem', VIEW)] : [person('a', VIEW)]));
    await tellInboundNews([
      news('cv1', 'reem'),
      news('cv2', null),
    ]);
    expect(h.notify).toHaveBeenCalledTimes(2);
    for (const [o] of h.notify.mock.calls) {
      const words = JSON.stringify({ title: (o as { title: string }).title, message: (o as { message: string }).message, link: (o as { link: string }).link });
      expect(words).not.toMatch(/\d{6,}/);
      expect(words).not.toContain('أبو أحمد');
      expect(words).not.toContain('وين طلبي');
    }
  });
});

describe('6b · a message inside the quiet window does not silence the ones after it', () => {
  // She reads at 12:00, replies and closes the app. The customer answers at 12:02 (inside the window: quiet) and again at 12:06.
  const T0 = Date.UTC(2026, 11, 17, 12, 0, 0);
  const at = (min: number) => new Date(T0 + min * 60_000);
  const msg = (id: string, min: number) => ({ from: PHONE, id, timestamp: String((T0 + min * 60_000) / 1000), type: 'text', text: { body: 'وينك؟' } });
  beforeEach(() => h.audience.mockResolvedValue([person('reem', VIEW)]));

  it('read at 0, a message at minute 2 is quiet, and the one at minute 6 tells her', async () => {
    h.db.whatsAppConversation.update.mockResolvedValueOnce({ unreadCount: 1, assignedUserId: 'reem', lastReadAt: at(0) });
    const r2 = await processWebhookPayload(payload([msg('m2', 2)]));
    expect(await tellInboundNews(r2.followerNews ?? [], at(2))).toBe(0);

    h.db.whatsAppConversation.update.mockResolvedValueOnce({ unreadCount: 2, assignedUserId: 'reem', lastReadAt: at(0) });
    const r6 = await processWebhookPayload(payload([msg('m6', 6)]));
    expect(r6.followerNews?.map((x) => x.conversationId)).toEqual(['cv1']);
    expect(await tellInboundNews(r6.followerNews ?? [], at(6))).toBe(1);
    expect((h.notify.mock.calls[0][0] as unknown as { recipients: SessionUser[] }).recipients.map((u) => u.id)).toEqual(['reem']);
  });

  it('a later message while her notice about it is still unread tells nobody again', async () => {
    h.db.notification.findMany.mockResolvedValue([{ userId: 'reem' }]);
    h.db.whatsAppConversation.update.mockResolvedValueOnce({ unreadCount: 3, assignedUserId: 'reem', lastReadAt: at(0) });
    const r = await processWebhookPayload(payload([msg('m9', 9)]));
    expect(await tellInboundNews(r.followerNews ?? [], at(9))).toBe(0);
    expect(h.notify).not.toHaveBeenCalled();
    expect(h.db.notification.findMany.mock.calls[0][0].where).toEqual({
      companyId: 'co1', type: 'WHATSAPP_MESSAGE', isRead: false, link: '/growth/whatsapp/inbox?c=cv1', userId: { in: ['reem'] },
    });
  });

  it('the inbox (nobody follows): whoever still holds an unread notice is left out, the others are told', async () => {
    h.audience.mockResolvedValue([person('a', VIEW), person('b', VIEW)]);
    h.db.notification.findMany.mockResolvedValue([{ userId: 'a' }]);
    await tellInboundNews([news('cv1', null)], at(30));
    expect((h.notify.mock.calls[0][0] as unknown as { recipients: SessionUser[] }).recipients.map((u) => u.id)).toEqual(['b']);
  });

  it('after she opened it (its notices cleared, read long ago), the next first unread message tells her again', async () => {
    h.db.notification.findMany.mockResolvedValue([]);
    h.db.whatsAppConversation.update.mockResolvedValueOnce({ unreadCount: 1, assignedUserId: 'reem', lastReadAt: at(10) });
    const r = await processWebhookPayload(payload([msg('m40', 40)]));
    expect(await tellInboundNews(r.followerNews ?? [], at(40))).toBe(1);
  });

  it('one entry per conversation per delivery, however many of its messages arrive', async () => {
    h.db.whatsAppConversation.update
      .mockResolvedValueOnce({ unreadCount: 4, assignedUserId: null, lastReadAt: null })
      .mockResolvedValueOnce({ unreadCount: 5, assignedUserId: null, lastReadAt: null });
    const r = await processWebhookPayload(payload([msg('a1', 50), msg('a2', 50)]));
    expect(r.followerNews).toHaveLength(1);
  });
});

describe('6 · a live chat does not ring', () => {
  const NOW = new Date('2026-12-17T12:00:00Z');
  beforeEach(() => h.audience.mockResolvedValue([person('reem', VIEW)]));

  it('the webhook hands on when it was last read', async () => {
    const at = new Date('2026-12-17T11:58:00Z');
    h.db.whatsAppConversation.update.mockResolvedValue({ unreadCount: 1, assignedUserId: null, lastReadAt: at });
    const r = await processWebhookPayload(payload([text('w9')]));
    expect(r.followerNews?.[0].lastReadAt).toEqual(at);
    expect(h.db.whatsAppConversation.update.mock.calls[0][0].select).toMatchObject({ lastReadAt: true });
  });

  it('read a minute ago: nobody is told, and nobody is looked up', async () => {
    const recently = new Date(NOW.getTime() - 60_000);
    expect(await tellInboundNews([news('cv1', 'reem', { lastReadAt: recently }), news('cv2', null, { lastReadAt: recently })], NOW)).toBe(0);
    expect(h.notify).not.toHaveBeenCalled();
    expect(h.audience).not.toHaveBeenCalled();
  });

  it('read longer ago than the quiet window (or never): the notice goes', async () => {
    const long = new Date(NOW.getTime() - READ_QUIET_MS - 1000);
    await tellInboundNews([news('cv1', 'reem', { lastReadAt: long }), news('cv2', 'reem')], NOW);
    expect(h.notify).toHaveBeenCalledTimes(2);
  });

  it('reading puts the conversation’s notices out of the bell: hers, or everybody’s when nobody follows it', async () => {
    await clearConversationNotices({ companyId: 'co1', conversationId: 'cv1', readerId: 'reem', everybody: false });
    expect(h.db.notification.updateMany.mock.calls[0][0]).toEqual({
      where: { companyId: 'co1', isRead: false, type: 'WHATSAPP_MESSAGE', link: conversationLink('cv1'), userId: 'reem' },
      data: { isRead: true },
    });
    await clearConversationNotices({ companyId: 'co1', conversationId: 'cv1', readerId: 'reem', everybody: true });
    expect(h.db.notification.updateMany.mock.calls[1][0].where).not.toHaveProperty('userId');
  });

  it('a failed clear is not an error', async () => {
    h.db.notification.updateMany.mockRejectedValue(new Error('down'));
    expect(await clearConversationNotices({ companyId: 'co1', conversationId: 'cv1', readerId: 'reem', everybody: true })).toBe(0);
  });
});

describe('7 · the reading wall, and one read of the inbox per delivery', () => {
  it('a number of a country the company’s WhatsApp does not serve tells nobody', async () => {
    h.db.company.findUnique.mockResolvedValue({ settings: JSON.stringify({ [COMPANY_COUNTRIES_KEY]: { only: ['963'] } }) });
    h.audience.mockResolvedValue([person('reem', VIEW)]);
    expect(await tellInboundNews([news('cv1', 'reem'), news('cv2', null)])).toBe(0);
    expect(h.notify).not.toHaveBeenCalled();
  });

  it('three conversations nobody follows in one delivery: the inbox’s people are read once', async () => {
    h.audience.mockResolvedValue([person('a', VIEW)]);
    await tellInboundNews([news('cv1', null), news('cv2', null), news('cv3', null)]);
    expect(h.notify).toHaveBeenCalledTimes(3);
    expect(h.audience).toHaveBeenCalledTimes(1);
    expect(h.db.company.findUnique.mock.calls.length).toBeLessThanOrEqual(2); // the switch once, the countries once
  });
});

describe('8 · taken over', () => {
  it('the one who followed it is told who took it — one line, no customer — and nobody about her own press', async () => {
    h.audience.mockResolvedValue([person('reem', VIEW)]);
    await tellPreviousFollower({ companyId: 'co1', conversationId: 'cv1', previousId: 'reem', actorId: 'boss', actorName: 'هبة' });
    const sent = h.notify.mock.calls[0][0] as unknown as { recipients: SessionUser[]; message: string; actorId: string; link: string };
    expect(sent.recipients.map((u) => u.id)).toEqual(['reem']);
    expect(sent.message).toContain('هبة');
    expect(sent.message).not.toMatch(/\d{6,}/);
    expect(sent.link).toBe('/growth/whatsapp/inbox?c=cv1');
    h.notify.mockClear();
    expect(await tellPreviousFollower({ companyId: 'co1', conversationId: 'cv1', previousId: 'boss', actorId: 'boss', actorName: 'هبة' })).toBe(0);
    expect(h.notify).not.toHaveBeenCalled();
  });
});

describe('5 · only the webhook tells', () => {
  it('the only callers of the notice are the webhook route (and the assign door’s own notice)', () => {
    const src = (p: string) => readFileSync(join(process.cwd(), p), 'utf8');
    expect(src('src/app/api/webhooks/whatsapp/route.ts')).toMatch(/after\(\(\) => tellInboundNews\(news\)\)/);
    for (const f of ['src/lib/whatsapp/send.ts', 'src/lib/whatsapp/bot/engine.ts', 'src/lib/whatsapp/bot/door.ts']) {
      expect(src(f), f).not.toMatch(/tellInboundNews|whatsapp\/following|['"]\.\.?\/following['"]/);
    }
  });
});

// The route, end to end with the webhook's signature: what `processWebhookPayload` named is told after the answer.
const r = vi.hoisted(() => ({ process: vi.fn(), tell: vi.fn(async () => 1) }));
vi.mock('next/server', async (orig) => ({ ...(await orig<typeof import('next/server')>()), after: (fn: () => unknown) => void fn() }));
vi.mock('@/lib/whatsapp/media', () => ({ prefetchMedia: vi.fn() }));
vi.mock('@/lib/whatsapp/bot/engine', () => ({ botAfterInbound: vi.fn() }));
vi.mock('@/lib/rate-limit', () => ({ rateLimit: () => ({ allowed: true, remaining: 1, retryAfterSec: 0 }), getClientIp: () => '203.0.113.7' }));

describe('the webhook route', () => {
  it('tells after it answers, with what the delivery named — and tells nothing when nothing was named', async () => {
    vi.resetModules();
    vi.doMock('@/lib/whatsapp/inbound', () => ({ processWebhookPayload: r.process }));
    vi.doMock('@/lib/whatsapp/following', () => ({ tellInboundNews: r.tell }));
    const { POST } = await import('@/app/api/webhooks/whatsapp/route');
    const SECRET = 'test-meta-app-secret-for-hmac-0123456789';
    process.env.WHATSAPP_APP_SECRET = SECRET;
    const RAW = '{"object":"whatsapp_business_account","entry":[]}';
    const call = () =>
      POST(new Request('http://localhost/api/webhooks/whatsapp', {
        method: 'POST',
        headers: { 'x-hub-signature-256': 'sha256=' + crypto.createHmac('sha256', SECRET).update(RAW, 'utf8').digest('hex') },
        body: RAW,
      }));
    const named = [news('cv1', 'reem')];
    r.process.mockResolvedValue({ processed: 1, statuses: 0, skipped: 0, mediaMessageIds: [], followerNews: named });
    expect((await call()).status).toBe(200);
    expect(r.tell).toHaveBeenCalledWith(named);
    r.tell.mockClear();
    r.process.mockResolvedValue({ processed: 1, statuses: 0, skipped: 0, mediaMessageIds: [] });
    expect((await call()).status).toBe(200);
    expect(r.tell).not.toHaveBeenCalled();
  });
});
