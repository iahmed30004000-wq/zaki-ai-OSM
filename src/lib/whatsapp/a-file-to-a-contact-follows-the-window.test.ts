import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * A FILE FROM THE SYSTEM TO A BUSINESS CONTACT (`sendFileToContact`, written for «المرتجعات المتأخرة»).
 *
 *  · inside Meta's 24-hour window: a plain document with the text under it;
 *  · outside it: the approved template, the file in its header — and the old template call (no header) is exactly as it was;
 *  · outside it with no template named: nothing is sent;
 *  · a number the company's WhatsApp does not serve: nothing is sent;
 *  · the send never silences the bot, is not marked as the bot's, and is audited under its own action.
 * Meta's client is mocked — no Graph call is made here.
 */

const h = vi.hoisted(() => ({
  db: {
    whatsAppConversation: { upsert: vi.fn(), update: vi.fn() },
    whatsAppMessage: { create: vi.fn() },
    whatsAppConnection: { update: vi.fn() },
  },
  meta: { sendTextMessage: vi.fn(), sendMediaMessage: vi.fn(), sendReaction: vi.fn(), sendTemplateMessage: vi.fn(), uploadMedia: vi.fn(), sendTypingIndicator: vi.fn() },
  serves: { value: true },
  audit: vi.fn(),
}));
vi.mock('../db', () => ({ db: h.db }));
vi.mock('../audit', () => ({ logAudit: async (...a: unknown[]) => h.audit(...a) }));
vi.mock('../auth', () => ({ requirePermission: async () => ({ id: 'u1' }), requireCompanyTenant: async () => ({ companyId: 'co1' }) }));
vi.mock('./inbox-scope', () => ({ inboxScopeWhere: () => null }));
vi.mock('./config', () => ({ getAccessToken: async () => 'tok', getPhoneNumberId: async () => 'pn' }));
vi.mock('./connection', () => ({ getActiveConnection: async () => ({ id: 'cn1' }), effectiveStatus: async () => 'CONNECTED' }));
vi.mock('./media', () => ({ keepOutboundFile: async () => 'key1', validateOutboundFile: () => ({ ok: false }) }));
vi.mock('./company-countries', () => ({
  COUNTRY_NOT_SERVED_AR: 'مش متاح',
  COUNTRY_NOT_SERVED_CODE: 'COUNTRY_NOT_SERVED',
  companyCountries: async () => ({ only: null }),
  servesNumber: () => h.serves.value,
}));
vi.mock('./cloud-api', () => h.meta);

import { sendFileToContact } from './send';

const NOW = new Date('2026-12-28T09:00:00.000Z');
const conv = (lastInboundAt: Date | null) => ({
  id: 'cv9',
  companyId: 'co1',
  connectionId: 'cn1',
  customerPhone: '962790000001',
  customerName: 'هيثم',
  customerId: null,
  lastInboundAt,
  botPaused: false,
});
const file = { bytes: Buffer.from('PK'), mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', fileName: 'late-returns-2026-12-28.xlsx' };
const opts = { caption: 'مرحبا هيثم', template: { name: 'late_sheet', lang: 'ar', bodyValues: ['هيثم', '3', '10'] }, auditAction: 'late_returns.sheet.send', now: NOW };

beforeEach(() => {
  vi.clearAllMocks();
  h.serves.value = true;
  h.db.whatsAppConversation.update.mockResolvedValue({});
  h.db.whatsAppConnection.update.mockResolvedValue({});
  h.db.whatsAppMessage.create.mockImplementation(async ({ data }: { data: Record<string, unknown> }) => ({ id: 'm-new', ...data }));
  h.meta.uploadMedia.mockResolvedValue({ ok: true, mediaId: 'media-1' });
  h.meta.sendMediaMessage.mockResolvedValue({ ok: true, wamid: 'w-doc' });
  h.meta.sendTemplateMessage.mockResolvedValue({ ok: true, wamid: 'w-tpl' });
});

describe('inside the 24 hours', () => {
  it('a plain document with the text', async () => {
    h.db.whatsAppConversation.upsert.mockResolvedValue(conv(new Date(NOW.getTime() - 3_600_000)));
    const r = await sendFileToContact('co1', { phone: '962790000001', name: 'هيثم' }, file, opts);
    expect(r).toMatchObject({ ok: true, kind: 'DOCUMENT', wamid: 'w-doc', mediaId: 'media-1' });
    expect(h.meta.sendMediaMessage.mock.calls[0][0]).toMatchObject({ kind: 'document', mediaId: 'media-1', caption: 'مرحبا هيثم', fileName: file.fileName });
    expect(h.meta.sendTemplateMessage).not.toHaveBeenCalled();
    const row = h.db.whatsAppMessage.create.mock.calls[0][0].data;
    expect(row.sentByBot).toBeUndefined();
    expect(row.messageType).toBe('DOCUMENT');
    // Never silences the bot; audited under its own action.
    expect(h.db.whatsAppConversation.update.mock.calls[0][0].data.botPaused).toBeUndefined();
    expect(h.audit.mock.calls[0][0].action).toBe('late_returns.sheet.send');
  });

  it('a media id already uploaded is reused, not uploaded again', async () => {
    h.db.whatsAppConversation.upsert.mockResolvedValue(conv(new Date(NOW.getTime() - 3_600_000)));
    await sendFileToContact('co1', { phone: '962790000001', name: 'هيثم' }, { ...file, mediaId: 'media-0' }, opts);
    expect(h.meta.uploadMedia).not.toHaveBeenCalled();
    expect(h.meta.sendMediaMessage.mock.calls[0][0].mediaId).toBe('media-0');
  });
});

describe('outside the 24 hours', () => {
  it('the approved template with the file in its header', async () => {
    h.db.whatsAppConversation.upsert.mockResolvedValue(conv(new Date(NOW.getTime() - 30 * 3_600_000)));
    const r = await sendFileToContact('co1', { phone: '962790000001', name: 'هيثم' }, file, opts);
    expect(r).toMatchObject({ ok: true, kind: 'TEMPLATE' });
    expect(h.meta.sendTemplateMessage.mock.calls[0][0]).toMatchObject({
      templateName: 'late_sheet',
      templateLang: 'ar',
      bodyValues: ['هيثم', '3', '10'],
      headerDocument: { mediaId: 'media-1', fileName: file.fileName },
    });
    expect(h.meta.sendMediaMessage).not.toHaveBeenCalled();
  });

  it('a contact who never wrote is outside the window too', async () => {
    h.db.whatsAppConversation.upsert.mockResolvedValue(conv(null));
    expect((await sendFileToContact('co1', { phone: '962790000001', name: 'هيثم' }, file, opts)).ok).toBe(true);
    expect(h.meta.sendTemplateMessage).toHaveBeenCalledTimes(1);
  });

  it('NEGATIVE: no template named — nothing is sent', async () => {
    h.db.whatsAppConversation.upsert.mockResolvedValue(conv(null));
    const r = await sendFileToContact('co1', { phone: '962790000001', name: 'هيثم' }, file, { ...opts, template: null });
    expect(r).toMatchObject({ ok: false, code: 'WINDOW_CLOSED' });
    expect(h.meta.uploadMedia).not.toHaveBeenCalled();
    expect(h.meta.sendTemplateMessage).not.toHaveBeenCalled();
  });
});

describe('NEGATIVE: a number the company number does not serve', () => {
  it('nothing is sent, no conversation is opened', async () => {
    h.serves.value = false;
    const r = await sendFileToContact('co1', { phone: '962790000001', name: 'هيثم' }, file, opts);
    expect(r).toMatchObject({ ok: false, code: 'COUNTRY_NOT_SERVED' });
    expect(h.db.whatsAppConversation.upsert).not.toHaveBeenCalled();
  });
});
