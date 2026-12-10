import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * F-31 · A-088 — a message the database could not store is not called a duplicate (the WhatsApp twin of the Telegram proof).
 * (The scaffold is the one of `inbound.test.ts`.)
 *
 * THE WEBHOOK KEEPS EVERY KIND, AND A TICK ONLY MOVES FORWARD.
 *
 * `processWebhookPayload` with the database mocked: a photo is stored with its media id and PENDING (its file is fetched after
 * the 200), a reaction moves the preview without adding an unread, the customer's message opens the 24-hour window
 * (`lastInboundAt`), and a status update can never take a tick back.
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

  it('a pool timeout is NOT a duplicate: it is thrown, so the route answers 5xx and Meta sends the message again', async () => {
    h.db.whatsAppMessage.create.mockRejectedValue(err('P2024'));
    await expect(processWebhookPayload(one())).rejects.toMatchObject({ code: 'P2024' });
  });

  it('a dropped connection (no code at all) is thrown as well', async () => {
    h.db.whatsAppMessage.create.mockRejectedValue(new Error('Connection terminated unexpectedly'));
    await expect(processWebhookPayload(one())).rejects.toThrow('Connection terminated');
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
