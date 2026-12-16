/**
 * AU-F31-1 — an inbound message the database refuses FOR GOOD is answered 200 (so the sender stops sending it), and now leaves ONE
 * audit row the owner can see: the channel, the error code, the provider's own numbers and the time — never the text, a name, a
 * phone, an address or a chat/user id. A unique-key duplicate leaves nothing, and a failing audit writer changes nothing in the answer.
 *
 * Telegram goes through the REAL webhook route and `processTelegramUpdate`; WhatsApp through the real `processWebhookPayload`. The
 * database is a double; the audit writer is the real `logAudit`, wrapped so one test can make it throw. Fake values only.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Prisma } from '@prisma/client';

const h = vi.hoisted(() => ({
  tgCreate: vi.fn(),
  auditCreate: vi.fn(),
  logAudit: vi.fn(),
  realLogAudit: null as null | ((...a: unknown[]) => Promise<unknown>),
  wa: {
    whatsAppConnection: { findFirst: vi.fn(), update: vi.fn() },
    whatsAppMessage: { findUnique: vi.fn(), create: vi.fn(), updateMany: vi.fn() },
    whatsAppConversation: { upsert: vi.fn(), update: vi.fn() },
    customer: { findFirst: vi.fn() },
  },
}));

vi.mock('@/lib/telegram/signature', () => ({ verifyTelegramSecret: async () => true }));
vi.mock('@/lib/telegram/owner-commands', () => ({ handleOwnerCommand: async () => ({ handled: false }) }));
vi.mock('@/lib/audit', async (orig) => {
  const real = await orig<typeof import('@/lib/audit')>();
  h.realLogAudit = real.logAudit as (...a: unknown[]) => Promise<unknown>;
  return { ...real, logAudit: (...a: unknown[]) => h.logAudit(...a) };
});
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
    auditLog: { create: (...a: unknown[]) => h.auditCreate(...a) },
    ...h.wa,
  };
  return { db, default: db };
});

import { POST } from '@/app/api/webhooks/telegram/route';
import { processWebhookPayload } from '@/lib/whatsapp/inbound';

const known = (code: string) => new Prisma.PrismaClientKnownRequestError('db', { code, clientVersion: 'test' });

// ── Telegram ──
const NAME = 'زبون تجريبي';
const PHONE = '0790000001';
const ADDRESS = 'عمّان الشميساني';
const TEXT = ['رقم الطلب: 1', `إسم العميل: ${NAME}`, `رقم الهاتف: ${PHONE}`, `عنوان العميل: ${ADDRESS}`, 'إسم المنتج: منتج تجريبي', 'السعر: 10', 'الكمية: 1'].join('\n');
const deliverTelegram = () =>
  POST(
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
const waPayload = () => ({
  entry: [{ changes: [{ value: { metadata: { phone_number_id: 'PN1' }, messages: [{ from: WA_FROM, id: WA_ID, timestamp: '1764150000', type: 'text', text: { body: WA_TEXT } }] } }] }],
});

const auditRows = () => h.auditCreate.mock.calls.map((c) => (c[0] as { data: Record<string, unknown> }).data);

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
  h.logAudit.mockImplementation((...a: unknown[]) => h.realLogAudit!(...a));
  h.auditCreate.mockResolvedValue({ id: 'a1' });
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
  it('is answered 200 and leaves exactly ONE audit row: the company, the source, the channel, the code and Telegram’s numbers', async () => {
    h.tgCreate.mockRejectedValue(known('P2000'));
    const res = await deliverTelegram();
    expect(res.status).toBe(200);
    expect(h.auditCreate).toHaveBeenCalledTimes(1);
    const row = auditRows()[0];
    expect(row).toMatchObject({ companyId: 'c1', userId: null, action: 'INBOUND_MESSAGE_DROPPED', entity: 'TelegramSource', entityId: 'src1', previousData: null });
    const data = JSON.parse(row.newData as string);
    expect(data).toMatchObject({ channel: 'TELEGRAM', errorCode: 'P2000', messageId: '77', updateId: 4242, storeId: 'st1' });
    expect(Object.keys(data).sort()).toEqual(['at', 'channel', 'errorCode', 'messageId', 'storeId', 'updateId']);
    expect(Number.isNaN(Date.parse(data.at))).toBe(false);
  });

  it('the row carries no message text, no name, no phone, no address, no chat id and no sender', async () => {
    h.tgCreate.mockRejectedValue(known('P2000'));
    await deliverTelegram();
    const raw = JSON.stringify(auditRows());
    for (const leak of [NAME, PHONE, ADDRESS, 'منتج تجريبي', '-1001', '555123', 'sender_user', 'مرسل', 'مجموعة تجريبية']) expect(raw).not.toContain(leak);
  });

  it('CONTROL: a unique-key duplicate leaves NO audit row (a repeat delivery is not a dropped message)', async () => {
    h.tgCreate.mockRejectedValue(known('P2002'));
    expect((await deliverTelegram()).status).toBe(200);
    expect(h.auditCreate).not.toHaveBeenCalled();
  });

  it('an audit table that refuses the row still answers 200, and the code is still logged', async () => {
    h.tgCreate.mockRejectedValue(known('P2000'));
    h.auditCreate.mockRejectedValue(new Error('audit down'));
    expect((await deliverTelegram()).status).toBe(200);
    expect(h.auditCreate).toHaveBeenCalledTimes(1);
    expect(vi.mocked(console.error).mock.calls.flat().join(' ')).toContain('P2000');
  });

  it('an audit writer that throws outright still answers 200', async () => {
    h.tgCreate.mockRejectedValue(known('P2000'));
    h.logAudit.mockImplementation(() => {
      throw new Error('writer broke');
    });
    expect((await deliverTelegram()).status).toBe(200);
    expect(h.logAudit).toHaveBeenCalledTimes(1);
  });
});

describe('WhatsApp — a message the database refuses for good', () => {
  it('is skipped (not retried) and leaves exactly ONE audit row: the company, the connection, the channel, the code and a fingerprint of Meta’s id', async () => {
    h.wa.whatsAppMessage.create.mockRejectedValue(known('P2000'));
    const r = await processWebhookPayload(waPayload());
    expect(r.retry).toBeUndefined();
    expect(r.skipped).toBe(1);
    expect(h.auditCreate).toHaveBeenCalledTimes(1);
    const row = auditRows()[0];
    expect(row).toMatchObject({ companyId: 'co1', userId: null, action: 'INBOUND_MESSAGE_DROPPED', entity: 'WhatsAppConnection', entityId: 'cn1' });
    const data = JSON.parse(row.newData as string);
    expect(data).toMatchObject({ channel: 'WHATSAPP', errorCode: 'P2000' });
    expect(data.messageRef).toMatch(/^[0-9a-f]{16}$/);
    expect(Object.keys(data).sort()).toEqual(['at', 'channel', 'errorCode', 'messageRef']);
  });

  it('the row carries no text, no phone and not Meta’s id itself (it is base64 that holds the sender’s phone)', async () => {
    h.wa.whatsAppMessage.create.mockRejectedValue(known('P2000'));
    await processWebhookPayload(waPayload());
    const raw = JSON.stringify(auditRows());
    for (const leak of [WA_TEXT, WA_FROM, WA_ID, 'HBgMOTYy']) expect(raw).not.toContain(leak);
  });

  it('CONTROL: a unique-key duplicate leaves NO audit row', async () => {
    h.wa.whatsAppMessage.create.mockRejectedValue(known('P2002'));
    const r = await processWebhookPayload(waPayload());
    expect(r.skipped).toBe(1);
    expect(h.auditCreate).not.toHaveBeenCalled();
  });

  it('a retry (pool timeout) is not a drop: NO audit row, the delivery is marked for retry', async () => {
    h.wa.whatsAppMessage.create.mockRejectedValue(known('P2024'));
    const r = await processWebhookPayload(waPayload());
    expect(r.retry).toBe('P2024');
    expect(h.auditCreate).not.toHaveBeenCalled();
  });

  it('a failing audit writer changes nothing: skipped, not retried, nothing thrown', async () => {
    h.wa.whatsAppMessage.create.mockRejectedValue(known('P2000'));
    h.logAudit.mockImplementation(() => {
      throw new Error('writer broke');
    });
    const r = await processWebhookPayload(waPayload());
    expect(r.skipped).toBe(1);
    expect(r.retry).toBeUndefined();
    expect(h.logAudit).toHaveBeenCalledTimes(1);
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
