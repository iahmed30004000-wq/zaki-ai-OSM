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
 * ═══════════════════════════════════════════════════════════════════════
 */

const h = vi.hoisted(() => ({
  db: {
    whatsAppConnection: { findFirst: vi.fn(), update: vi.fn() },
    whatsAppMessage: { findUnique: vi.fn(), create: vi.fn(), updateMany: vi.fn() },
    whatsAppConversation: { upsert: vi.fn(), update: vi.fn() },
    customer: { findFirst: vi.fn() },
    company: { findUnique: vi.fn() },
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
import { FOLLOWER_NOTICE_KEY, parseFollowerNotice, tellInboundNews } from './following';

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
});

describe('1 · the webhook names the conversation once per run of unread messages', () => {
  it('the first unread message (0 → 1) names it, with its follower', async () => {
    h.db.whatsAppConversation.update.mockResolvedValue({ unreadCount: 1, assignedUserId: 'reem' });
    const r = await processWebhookPayload(payload([text('w1')]));
    expect(r.followerNews).toEqual([{ companyId: 'co1', conversationId: 'cv1', followerId: 'reem' }]);
  });

  it('a second unread message (1 → 2) names nothing', async () => {
    h.db.whatsAppConversation.update.mockResolvedValue({ unreadCount: 2, assignedUserId: 'reem' });
    const r = await processWebhookPayload(payload([text('w2')]));
    expect(r.followerNews).toBeUndefined();
  });

  it('two messages in one delivery: only the first one names it', async () => {
    h.db.whatsAppConversation.update.mockResolvedValueOnce({ unreadCount: 1, assignedUserId: null }).mockResolvedValueOnce({ unreadCount: 2, assignedUserId: null });
    const r = await processWebhookPayload(payload([text('w3'), text('w4')]));
    expect(r.followerNews).toEqual([{ companyId: 'co1', conversationId: 'cv1', followerId: null }]);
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
    await tellInboundNews([{ companyId: 'co1', conversationId: 'cv1', followerId: 'reem' }]);
    expect(h.notify).toHaveBeenCalledTimes(1);
    const sent = h.notify.mock.calls[0][0] as unknown as { recipients: SessionUser[]; type: string; link: string };
    expect(sent.recipients.map((u) => u.id)).toEqual(['reem']);
    expect(sent.type).toBe('WHATSAPP_MESSAGE');
    expect(sent.link).toBe('/growth/whatsapp/inbox?c=cv1');
    expect(h.audience.mock.calls.every(([q]) => !(q as { audience: { permission?: string } }).audience.permission)).toBe(true);
  });

  it('nobody follows: every holder of whatsapp.view is told (the scope «المسندة إليه» reads the free ones too)', async () => {
    h.audience.mockResolvedValue([person('a', VIEW), person('b', VIEW_ASSIGNED)]);
    await tellInboundNews([{ companyId: 'co1', conversationId: 'cv1', followerId: null }]);
    expect(h.audience.mock.calls[0][0]).toMatchObject({ companyId: 'co1', storeId: null, audience: { permission: 'whatsapp.view' } });
    expect((h.notify.mock.calls[0][0] as unknown as { recipients: SessionUser[] }).recipients.map((u) => u.id)).toEqual(['a', 'b']);
  });

  it('a follower who lost the inbox key: the viewers who can open it (not narrowed to «المسندة إليه») are told instead', async () => {
    h.audience.mockImplementation(async (q: { audience: { userIds?: string[] } }) =>
      q.audience.userIds ? [person('reem', {})] : [person('a', VIEW), person('b', VIEW_ASSIGNED)]
    );
    await tellInboundNews([{ companyId: 'co1', conversationId: 'cv1', followerId: 'reem' }]);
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
    expect(await tellInboundNews([{ companyId: 'co1', conversationId: 'cv1', followerId: 'reem' }])).toBe(0);
    expect(h.notify).not.toHaveBeenCalled();
    expect(h.audience).not.toHaveBeenCalled();
  });

  it('a settings document that cannot be read is ON', async () => {
    h.db.company.findUnique.mockResolvedValue({ settings: '{broken' });
    h.audience.mockResolvedValue([person('reem', VIEW)]);
    await tellInboundNews([{ companyId: 'co1', conversationId: 'cv1', followerId: 'reem' }]);
    expect(h.notify).toHaveBeenCalledTimes(1);
  });
});

describe('4 · the words', () => {
  it('neither the message, nor the name, nor the number', async () => {
    h.audience.mockImplementation(async (q: { audience: { userIds?: string[] } }) => (q.audience.userIds ? [person('reem', VIEW)] : [person('a', VIEW)]));
    await tellInboundNews([
      { companyId: 'co1', conversationId: 'cv1', followerId: 'reem' },
      { companyId: 'co1', conversationId: 'cv2', followerId: null },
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
    const news = [{ companyId: 'co1', conversationId: 'cv1', followerId: 'reem' }];
    r.process.mockResolvedValue({ processed: 1, statuses: 0, skipped: 0, mediaMessageIds: [], followerNews: news });
    expect((await call()).status).toBe(200);
    expect(r.tell).toHaveBeenCalledWith(news);
    r.tell.mockClear();
    r.process.mockResolvedValue({ processed: 1, statuses: 0, skipped: 0, mediaMessageIds: [] });
    expect((await call()).status).toBe(200);
    expect(r.tell).not.toHaveBeenCalled();
  });
});
