/**
 * AU-F31-1 — an inbound message the database refuses FOR GOOD is answered 200 (so the sender stops sending it), and now leaves an
 * audit row the owner can see: the channel, the error code, the provider's own numbers and the time — never the text, a name, a
 * phone, an address or a chat/user id. The row is written AFTER the answer (`after()`), in ONE batched write per delivery, at most
 * `DROPS_PER_DELIVERY_CAP` rows per company, the last one counting what was cut. A duplicate or a retry leaves nothing, and a
 * failing audit write changes nothing in the answer.
 *
 * Both webhook routes, `processTelegramUpdate` and `processWebhookPayload` are REAL; the database is a double; `after` is caught and
 * flushed by the test, as a route handler's `after` runs once the response is finished. Fake values only.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Prisma } from '@prisma/client';

const h = vi.hoisted(() => ({
  tgCreate: vi.fn(),
  createMany: vi.fn(),
  afterTasks: [] as Array<() => unknown>,
  afterThrows: false,
  wa: {
    whatsAppConnection: { findFirst: vi.fn(), update: vi.fn() },
    whatsAppMessage: { findUnique: vi.fn(), create: vi.fn(), updateMany: vi.fn() },
    whatsAppConversation: { upsert: vi.fn(), update: vi.fn() },
    customer: { findFirst: vi.fn() },
  },
}));

vi.mock('next/server', async (orig) => ({
  ...(await orig<typeof import('next/server')>()),
  after: (task: () => unknown) => {
    if (h.afterThrows) throw new Error('`after` was called outside a request scope');
    h.afterTasks.push(task);
  },
}));
vi.mock('@/lib/telegram/signature', () => ({ verifyTelegramSecret: async () => true }));
vi.mock('@/lib/telegram/owner-commands', () => ({ handleOwnerCommand: async () => ({ handled: false }) }));
vi.mock('@/lib/whatsapp/signature', () => ({ verifyMetaSignature: async () => true }));
vi.mock('@/lib/whatsapp/media', () => ({ prefetchMedia: vi.fn() }));
vi.mock('@/lib/whatsapp/bot/engine', () => ({ botAfterInbound: vi.fn() }));
vi.mock('@/lib/rate-limit', () => ({ rateLimit: () => ({ allowed: true, remaining: 1, retryAfterSec: 0 }), getClientIp: () => '203.0.113.7' }));
vi.mock('@/lib/db', () => {
  const db = {
    telegramSource: {
      findFirst: async () => ({ id: 'src1', companyId: 'c1', chatId: '-1001', topicId: null, topicName: null, isActive: true, storeId: 'st1' }),
    },
    telegramMessage: {
      create: (...a: unknown[]) => h.tgCreate(...a),
      findUnique: async () => null,
      findFirst: async () => null,
      findMany: async () => [],
      update: async () => ({}),
      updateMany: async () => ({ count: 0 }),
    },
    auditLog: { createMany: (...a: unknown[]) => h.createMany(...a) },
    ...h.wa,
  };
  return { db, default: db };
});

import { POST as telegramPOST } from '@/app/api/webhooks/telegram/route';
import { POST as whatsappPOST } from '@/app/api/webhooks/whatsapp/route';
import { processWebhookPayload } from '@/lib/whatsapp/inbound';
import { DROPS_PER_DELIVERY_CAP } from '@/lib/inbound-dropped';

const known = (code: string) => new Prisma.PrismaClientKnownRequestError('db', { code, clientVersion: 'test' });
/** Run what the route scheduled after its answer, as Next does once the response has finished. */
const flush = async () => {
  while (h.afterTasks.length) await h.afterTasks.shift()!();
};
type Row = { companyId: string; userId: null; action: string; entity: string; entityId: string; newData: string };
const written = (): Row[] => h.createMany.mock.calls.flatMap((c) => (c[0] as { data: Row[] }).data);

// ── Telegram ──
const NAME = 'زبون تجريبي';
const PHONE = '0790000001';
const ADDRESS = 'عمّان الشميساني';
const TEXT = ['رقم الطلب: 1', `إسم العميل: ${NAME}`, `رقم الهاتف: ${PHONE}`, `عنوان العميل: ${ADDRESS}`, 'إسم المنتج: منتج تجريبي', 'السعر: 10', 'الكمية: 1'].join('\n');
const deliverTelegram = () =>
  telegramPOST(
    new Request('http://localhost/api/webhooks/telegram', {
      method: 'POST',
      headers: { 'x-telegram-bot-api-secret-token': 's' },
      body: JSON.stringify({
        update_id: 4242,
        message: {
          message_id: 77,
          date: Math.floor(Date.now() / 1000),
          chat: { id: -1001, type: 'supergroup', title: 'مجموعة تجريبية' },
          from: { id: 555123, first_name: 'مرسل', username: 'sender_user' },
          text: TEXT,
        },
      }),
    })
  );

// ── WhatsApp ──
const WA_FROM = '962790000000';
const WA_ID = 'wamid.HBgMOTYyNzkwMDAwMDAwFQIAEhgUM0E3';
const WA_TEXT = 'مرحبا بدي اطلب';
const waMessage = (i: number) => ({ from: WA_FROM, id: `${WA_ID}${i}`, timestamp: '1764150000', type: 'text', text: { body: WA_TEXT } });
const waPayload = (n = 1) => ({
  object: 'whatsapp_business_account',
  entry: [{ changes: [{ value: { metadata: { phone_number_id: 'PN1' }, messages: Array.from({ length: n }, (_, i) => waMessage(i)) } }] }],
});
const deliverWhatsApp = (body: unknown) =>
  whatsappPOST(new Request('http://localhost/api/webhooks/whatsapp', { method: 'POST', headers: { 'x-hub-signature-256': 'sha256=x' }, body: JSON.stringify(body) }));

beforeEach(() => {
  vi.clearAllMocks();
  h.afterTasks.length = 0;
  h.afterThrows = false;
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
  h.createMany.mockResolvedValue({ count: 1 });
  h.wa.whatsAppConnection.findFirst.mockResolvedValue({ id: 'cn1', companyId: 'co1', phoneNumberId: 'PN1' });
  h.wa.whatsAppConnection.update.mockResolvedValue({});
  h.wa.whatsAppMessage.findUnique.mockResolvedValue(null);
  h.wa.whatsAppMessage.create.mockResolvedValue({ id: 'm-new' });
  h.wa.whatsAppMessage.updateMany.mockResolvedValue({ count: 1 });
  h.wa.whatsAppConversation.upsert.mockResolvedValue({ id: 'cv1', customerName: null, customerId: null });
  h.wa.whatsAppConversation.update.mockResolvedValue({});
  h.wa.customer.findFirst.mockResolvedValue(null);
});

describe('Telegram — a message the database refuses for good', () => {
  it('is answered 200, and AFTER the answer leaves exactly ONE audit row: the company, the source, the channel, the code and Telegram’s numbers', async () => {
    h.tgCreate.mockRejectedValue(known('P2000'));
    const res = await deliverTelegram();
    expect(res.status).toBe(200);
    expect(h.createMany, 'nothing is written before the answer').not.toHaveBeenCalled();
    await flush();
    expect(h.createMany).toHaveBeenCalledTimes(1);
    const rows = written();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ companyId: 'c1', userId: null, action: 'INBOUND_MESSAGE_DROPPED', entity: 'TelegramSource', entityId: 'src1' });
    const data = JSON.parse(rows[0].newData);
    expect(data).toMatchObject({ channel: 'TELEGRAM', errorCode: 'P2000', messageId: '77', updateId: 4242, storeId: 'st1' });
    expect(Object.keys(data).sort()).toEqual(['at', 'channel', 'errorCode', 'messageId', 'storeId', 'updateId']);
    expect(Number.isNaN(Date.parse(data.at))).toBe(false);
  });

  it('the row carries no message text, no name, no phone, no address, no chat id and no sender', async () => {
    h.tgCreate.mockRejectedValue(known('P2000'));
    await deliverTelegram();
    await flush();
    const raw = JSON.stringify(written());
    for (const leak of [NAME, PHONE, ADDRESS, 'منتج تجريبي', '-1001', '555123', 'sender_user', 'مرسل', 'مجموعة تجريبية']) expect(raw).not.toContain(leak);
  });

  it('CONTROL: a unique-key duplicate leaves NO audit row (a repeat delivery is not a dropped message)', async () => {
    h.tgCreate.mockRejectedValue(known('P2002'));
    expect((await deliverTelegram()).status).toBe(200);
    await flush();
    expect(h.createMany).not.toHaveBeenCalled();
  });

  it('a pool timeout (RETRY) is answered 5xx and leaves NO audit row: Telegram sends it again, nothing was dropped', async () => {
    h.tgCreate.mockRejectedValue(known('P2024'));
    expect((await deliverTelegram()).status).toBe(500);
    await flush();
    expect(h.createMany).not.toHaveBeenCalled();
  });

  it('an audit table that refuses the rows still answers 200, the flush does not throw, and the code is still logged', async () => {
    h.tgCreate.mockRejectedValue(known('P2000'));
    h.createMany.mockRejectedValue(new Error('audit down'));
    expect((await deliverTelegram()).status).toBe(200);
    await expect(flush()).resolves.toBeUndefined();
    expect(h.createMany).toHaveBeenCalledTimes(1);
    expect(vi.mocked(console.error).mock.calls.flat().join(' ')).toContain('P2000');
  });

  it('outside a request scope (`after` throws) the row is written in place, and the answer is still 200', async () => {
    h.tgCreate.mockRejectedValue(known('P2000'));
    h.afterThrows = true;
    expect((await deliverTelegram()).status).toBe(200);
    expect(written()).toHaveLength(1);
  });
});

describe('WhatsApp — a message the database refuses for good', () => {
  it('the door writes nothing itself: it skips the message (no retry) and hands it back as dropped, with the company and the connection', async () => {
    h.wa.whatsAppMessage.create.mockRejectedValue(known('P2000'));
    const r = await processWebhookPayload(waPayload());
    expect(r.retry).toBeUndefined();
    expect(r.skipped).toBe(1);
    expect(h.createMany).not.toHaveBeenCalled();
    expect(r.dropped).toHaveLength(1);
    expect(r.dropped![0]).toMatchObject({ companyId: 'co1', channel: 'WHATSAPP', entity: 'WhatsAppConnection', entityId: 'cn1', code: 'P2000' });
  });

  it('through the real route: 200, and AFTER the answer exactly ONE audit row with the channel, the code and a fingerprint of Meta’s id', async () => {
    h.wa.whatsAppMessage.create.mockRejectedValue(known('P2000'));
    const res = await deliverWhatsApp(waPayload());
    expect(res.status).toBe(200);
    expect(h.createMany, 'nothing is written before the answer').not.toHaveBeenCalled();
    await flush();
    const rows = written();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ companyId: 'co1', userId: null, action: 'INBOUND_MESSAGE_DROPPED', entity: 'WhatsAppConnection', entityId: 'cn1' });
    const data = JSON.parse(rows[0].newData);
    expect(data).toMatchObject({ channel: 'WHATSAPP', errorCode: 'P2000' });
    expect(data.messageRef).toMatch(/^[0-9a-f]{16}$/);
    expect(Object.keys(data).sort()).toEqual(['at', 'channel', 'errorCode', 'messageRef']);
  });

  it('the row carries no text, no phone and not Meta’s id itself (it is base64 that holds the sender’s phone)', async () => {
    h.wa.whatsAppMessage.create.mockRejectedValue(known('P2000'));
    await deliverWhatsApp(waPayload());
    await flush();
    const raw = JSON.stringify(written());
    for (const leak of [WA_TEXT, WA_FROM, WA_ID, 'HBgMOTYy']) expect(raw).not.toContain(leak);
  });

  it('CONTROL: a unique-key duplicate leaves NO audit row', async () => {
    h.wa.whatsAppMessage.create.mockRejectedValue(known('P2002'));
    expect((await deliverWhatsApp(waPayload())).status).toBe(200);
    await flush();
    expect(h.createMany).not.toHaveBeenCalled();
  });

  it('a delivery answered 5xx drops nothing yet: NO audit row (Meta sends it whole again, and the refusal is written when it is answered 200)', async () => {
    h.wa.whatsAppMessage.create.mockRejectedValueOnce(known('P2000')).mockRejectedValueOnce(known('P2024'));
    expect((await deliverWhatsApp(waPayload(2))).status).toBe(500);
    await flush();
    expect(h.createMany).not.toHaveBeenCalled();
  });

  it('THE CAP: more drops than the cap in one delivery → ONE write of exactly cap rows, and only the last says how many more', async () => {
    const extra = 5;
    h.wa.whatsAppMessage.create.mockRejectedValue(known('P2000'));
    expect((await deliverWhatsApp(waPayload(DROPS_PER_DELIVERY_CAP + extra))).status).toBe(200);
    await flush();
    expect(h.createMany).toHaveBeenCalledTimes(1);
    const rows = written();
    expect(rows).toHaveLength(DROPS_PER_DELIVERY_CAP);
    const details = rows.map((r) => JSON.parse(r.newData));
    expect(details[details.length - 1].moreDropped).toBe(extra);
    expect(details.slice(0, -1).every((d) => !('moreDropped' in d))).toBe(true);
  });

  it('a failing audit write changes nothing: 200, and the flush does not throw', async () => {
    h.wa.whatsAppMessage.create.mockRejectedValue(known('P2000'));
    h.createMany.mockRejectedValue(new Error('audit down'));
    expect((await deliverWhatsApp(waPayload())).status).toBe(200);
    await expect(flush()).resolves.toBeUndefined();
    expect(h.createMany).toHaveBeenCalledTimes(1);
  });
});

describe('the audit screen reads the row in Arabic', () => {
  it('the new action has its own words, not the bare code', async () => {
    const { describeAction } = await import('@/lib/audit-view');
    for (const entity of ['TelegramSource', 'WhatsAppConnection']) {
      const said = describeAction('INBOUND_MESSAGE_DROPPED', entity);
      expect(said).not.toBe('INBOUND_MESSAGE_DROPPED');
      expect(said).toMatch(/رسالة واردة/);
    }
  });
});
