import crypto from 'crypto';
import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * F-31 · A-088 — when a message of a delivery could not be stored for a reason worth another try, the route answers 5xx (Meta sends the
 * delivery again) and the side effects of the messages that WERE stored are still scheduled. (The scaffold is the one of
 * `the-signature-is-over-the-raw-body.test.ts`.)
 */
const { processWebhookPayload, after, prefetchMedia, botAfterInbound } = vi.hoisted(() => ({
  processWebhookPayload: vi.fn(),
  after: vi.fn((fn: () => unknown) => void fn()),
  prefetchMedia: vi.fn(),
  botAfterInbound: vi.fn(),
}));
vi.mock('@/lib/whatsapp/inbound', () => ({ processWebhookPayload }));
vi.mock('next/server', async (orig) => ({ ...(await orig<typeof import('next/server')>()), after }));
vi.mock('@/lib/whatsapp/media', () => ({ prefetchMedia }));
vi.mock('@/lib/whatsapp/bot/engine', () => ({ botAfterInbound }));
vi.mock('@/lib/rate-limit', () => ({
  rateLimit: () => ({ allowed: true, remaining: 1, retryAfterSec: 0 }),
  getClientIp: () => '203.0.113.7',
}));

import { POST } from './route';

const APP_SECRET = 'test-meta-app-secret-for-hmac-0123456789';
const RAW = '{"object":"whatsapp_business_account","entry":[]}';
const call = () =>
  POST(
    new Request('http://localhost/api/webhooks/whatsapp', {
      method: 'POST',
      headers: { 'x-hub-signature-256': 'sha256=' + crypto.createHmac('sha256', APP_SECRET).update(RAW, 'utf8').digest('hex') },
      body: RAW,
    })
  );

beforeEach(() => {
  vi.clearAllMocks();
  process.env.WHATSAPP_APP_SECRET = APP_SECRET;
});

describe('the WhatsApp door and a delivery with a message to store again', () => {
  it('a delivery that stored everything is answered 200', async () => {
    processWebhookPayload.mockResolvedValue({ processed: 1, statuses: 0, skipped: 0, mediaMessageIds: [] });
    expect((await call()).status).toBe(200);
  });

  it('a delivery with a message that must be tried again is answered 500, and what was stored still gets its bot turn and media fetch', async () => {
    processWebhookPayload.mockResolvedValue({
      processed: 1, statuses: 0, skipped: 0, mediaMessageIds: ['m-1'], botInbound: [{ conversationId: 'cv1', messageId: 'm-1' }], retry: 'P2024',
    });
    const res = await call();
    expect(res.status).toBe(500);
    expect(prefetchMedia).toHaveBeenCalledWith(['m-1']);
    expect(botAfterInbound).toHaveBeenCalledWith([{ conversationId: 'cv1', messageId: 'm-1' }]);
  });
});
