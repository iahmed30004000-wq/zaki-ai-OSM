# verify4-inbound-order.test.ts

Written by the independent reader of the shipping and intake findings. Unlike the tests of the other folders this one **passes today**: it runs the real handler over a fake database and pins what the code does now (the behaviour the finding describes). After the fix its expectations are turned round.

Supports:

- **A-096** — a WhatsApp message delivered late moves the conversation's «last message» and the 24-hour window backwards

```ts
import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * verify4 — intake-14: an older WhatsApp message processed AFTER a newer one. A PASS means the finding's claim about
 * today's behaviour holds. The database is a fake; fake numbers only.
 */

const { db, conv } = vi.hoisted(() => ({
  db: {
    whatsAppConnection: { findFirst: vi.fn(), update: vi.fn() },
    whatsAppMessage: { findUnique: vi.fn(), create: vi.fn(), updateMany: vi.fn() },
    whatsAppConversation: { upsert: vi.fn(), update: vi.fn() },
    customer: { findFirst: vi.fn() },
  },
  conv: { row: { id: 'conv-1', customerName: null as string | null, customerId: null as string | null, lastInboundAt: null as Date | null, lastMessageAt: null as Date | null, lastMessagePreview: null as string | null } },
}));

vi.mock('@/lib/db', () => ({ db }));

import { processWebhookPayload } from '@/lib/whatsapp/inbound';
import { serviceWindow } from '@/lib/whatsapp/service-window';

const at = (iso: string) => String(Math.floor(new Date(iso).getTime() / 1000));
const payloadOf = (id: string, iso: string, body: string) => ({
  entry: [{ changes: [{ value: { metadata: { phone_number_id: 'pn-1' }, messages: [{ id, from: '962700000001', timestamp: at(iso), type: 'text', text: { body } }] } }] }],
});

beforeEach(() => {
  vi.clearAllMocks();
  conv.row = { id: 'conv-1', customerName: null, customerId: null, lastInboundAt: null, lastMessageAt: null, lastMessagePreview: null };
  db.whatsAppConnection.findFirst.mockResolvedValue({ id: 'cn-1', companyId: 'c1', phoneNumberId: 'pn-1', phoneNumber: '+962700000000' });
  db.whatsAppConnection.update.mockResolvedValue({});
  db.whatsAppMessage.findUnique.mockResolvedValue(null);
  db.whatsAppMessage.create.mockImplementation(async () => ({ id: `m-${Math.random()}` }));
  db.customer.findFirst.mockResolvedValue(null);
  db.whatsAppConversation.upsert.mockImplementation(async () => conv.row);
  db.whatsAppConversation.update.mockImplementation(async ({ data }: { data: Record<string, unknown> }) => {
    Object.assign(conv.row, { lastInboundAt: data.lastInboundAt, lastMessageAt: data.lastMessageAt, lastMessagePreview: data.lastMessagePreview });
    return conv.row;
  });
});

describe('intake-14', () => {
  it('the 20:00 message is stored, then the 09:00 one is redelivered: both stamps and the preview go back to 09:00', async () => {
    await processWebhookPayload(payloadOf('wamid.NEW', '2026-12-01T20:00:00Z', 'رسالة المسا'));
    expect(conv.row.lastInboundAt?.toISOString()).toBe('2026-12-01T20:00:00.000Z');

    await processWebhookPayload(payloadOf('wamid.OLD', '2026-12-01T09:00:00Z', 'رسالة الصبح'));
    expect(conv.row.lastInboundAt?.toISOString()).toBe('2026-12-01T09:00:00.000Z');
    expect(conv.row.lastMessageAt?.toISOString()).toBe('2026-12-01T09:00:00.000Z');
    expect(conv.row.lastMessagePreview).toContain('رسالة الصبح');

    // next morning 10:00 — fourteen hours after the customer's last real message — the window reads closed
    expect(serviceWindow(conv.row.lastInboundAt, new Date('2026-12-02T10:00:00Z').getTime()).open).toBe(false);
  });
});
```
