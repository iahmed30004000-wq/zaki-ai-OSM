import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * F-31 · A-088 — a message the database could not store is not called a duplicate (the WhatsApp twin of the Telegram proof).
 * Only a unique-key collision is a duplicate; a value refused for good is logged by its code and skipped; anything else marks the delivery for
 * retry (the route answers 5xx) while the messages that were stored keep their side effects. (The scaffold is the one of `inbound.test.ts`.)
 */

const h = vi.hoisted(() => ({
  db: {
    whatsAppConnection: { findFirst: vi.fn(), update: vi.fn() },
    whatsAppMessage: { findUnique: vi.fn(), create: vi.fn(), updateMany: vi.fn() },
    whatsAppConversation: { upsert: vi.fn(), update: vi.fn() },
    customer: { findFirst: vi.fn() },
  },
}));
vi.mock('../db', () => ({ db: h.db }));

import { processWebhookPayload, statusesBelow } from './inbound';

const payload = (value: Record<string, unknown>) => ({
  entry: [{ changes: [{ value: { metadata: { phone_number_id: 'PN1' }, ...value } }] }],
});

beforeEach(() => {
  vi.clearAllMocks();
  h.db.whatsAppConnection.findFirst.mockResolvedValue({ id: 'cn1', companyId: 'co1', phoneNumberId: 'PN1' });
  h.db.whatsAppConnection.update.mockResolvedValue({});
  h.db.whatsAppMessage.findUnique.mockResolvedValue(null);
  h.db.whatsAppMessage.create.mockImplementation(async () => ({ id: 'm-new' }));
  h.db.whatsAppMessage.updateMany.mockResolvedValue({ count: 1 });
  h.db.whatsAppConversation.upsert.mockResolvedValue({ id: 'cv1', customerName: null, customerId: null });
  h.db.whatsAppConversation.update.mockResolvedValue({});
  h.db.customer.findFirst.mockResolvedValue(null);
});

const err = (code: string) => Object.assign(new Error('db'), { code });
const one = () => payload({ messages: [{ from: '962790000000', id: 'wamid.77', timestamp: '1764150000', type: 'text', text: { body: 'مرحبا' } }] });

describe('an inbound message the database fails to store (F-31)', () => {
  it('CONTROL: a unique violation is a repeated delivery — skipped, nothing thrown, nothing else written', async () => {
    h.db.whatsAppMessage.create.mockRejectedValue(err('P2002'));
    const r = await processWebhookPayload(one());
    expect(r.skipped).toBe(1);
    expect(r.processed).toBe(0);
    expect(h.db.whatsAppConversation.update).not.toHaveBeenCalled();
  });

  it('a pool timeout is NOT a duplicate: the delivery is marked for retry (the route answers 5xx and Meta sends it again) and nothing is called stored', async () => {
    h.db.whatsAppMessage.create.mockRejectedValue(err('P2024'));
    const r = await processWebhookPayload(one());
    expect(r.retry).toBe('P2024');
    expect(r.processed).toBe(0);
    expect(r.skipped).toBe(0);
  });

  it('a dropped connection (no code at all) is marked for retry as well', async () => {
    h.db.whatsAppMessage.create.mockRejectedValue(new Error('Connection terminated unexpectedly'));
    expect((await processWebhookPayload(one())).retry).toBe('Error');
  });

  it('a batch: the message that was stored keeps its bot turn and the one that failed marks the delivery for retry', async () => {
    h.db.whatsAppMessage.create
      .mockResolvedValueOnce({ id: 'm-1' })
      .mockRejectedValueOnce(err('P2024'));
    const r = await processWebhookPayload(
      payload({
        messages: [
          { from: '962790000000', id: 'wamid.a', timestamp: '1764150000', type: 'text', text: { body: 'واحد' } },
          { from: '962790000001', id: 'wamid.b', timestamp: '1764150001', type: 'text', text: { body: 'اثنين' } },
        ],
      })
    );
    expect(r.processed).toBe(1);
    expect(r.botInbound).toHaveLength(1);
    expect(r.retry).toBe('P2024');
  });

  it('a NUL character and a lone surrogate never reach the insert (the database cannot store them, and a poison message must not be redelivered for ever)', async () => {
    await processWebhookPayload(
      payload({ messages: [{ from: '962790000000', id: 'wamid.n', timestamp: '1764150000', type: 'text', text: { body: 'مر\u0000حبا\ud800' } }] })
    );
    expect(h.db.whatsAppMessage.create.mock.calls[0][0].data.text).toBe('مرحبا');
    // …and the conversation's preview that follows the row is clean too (a NUL there would fail the update after the row was stored, for good)
    expect(h.db.whatsAppConversation.update.mock.calls[0][0].data.lastMessagePreview).toBe('مرحبا');
  });

  it('a value the column refuses for good is logged by its code only, skipped, and not retried for ever', async () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    h.db.whatsAppMessage.create.mockRejectedValue(err('P2000'));
    const r = await processWebhookPayload(one());
    expect(r.skipped).toBe(1);
    const logged = spy.mock.calls.flat().join(' ');
    expect(logged).toContain('P2000');
    expect(logged).not.toContain('مرحبا');
    expect(logged).not.toContain('962790000000');
    spy.mockRestore();
  });
});
