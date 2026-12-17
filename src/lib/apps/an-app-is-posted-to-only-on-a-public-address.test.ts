import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * ═══════════════════════════════════════════════════════════════════════
 * AN APP'S WEBHOOK IS POSTED ONLY TO A PUBLIC ADDRESS (A-129, F-47 — D-42 «أ»).
 *
 * The registration checked «starts with https://» and nothing else; the worker then posted every signed order event to
 * whatever was written — `https://127.0.0.1:8443/…`, `https://10.0.0.5/…`, the cloud metadata address, a one-word
 * Docker name — from inside the server's own network, and the deliveries list told the registrant the answer's code.
 *
 * Now the registration refuses such an address with a sentence, and the send refuses it too — whichever door wrote it,
 * and however long ago: the row is FAILED at once, with the reason in words, no response code, and nothing dialled.
 * A public https host — the ones the apps use today — is accepted and delivered exactly as before.
 * ═══════════════════════════════════════════════════════════════════════
 */

const h = vi.hoisted(() => ({
  db: {
    app: { findFirst: vi.fn(), create: vi.fn() },
    appDelivery: { findUnique: vi.fn(), update: vi.fn() },
  },
}));

vi.mock('@/lib/db', () => ({ db: h.db }));
vi.mock('../db', () => ({ db: h.db }));
vi.mock('@/lib/auth', () => ({ requireCompanyTenant: async () => ({ user: { id: 'u1' }, companyId: 'c1' }) }));
vi.mock('@/lib/authorization', () => ({ requirePermission: async () => undefined, can: () => true }));
vi.mock('@/lib/audit', () => ({ logAudit: vi.fn() }));
vi.mock('@/lib/secrets', () => ({ encryptSecret: (s: string) => `enc:${s.length}`, encryptionAvailable: () => true, decryptSecret: () => 's3cret' }));
vi.mock('../secrets', () => ({ encryptSecret: (s: string) => `enc:${s.length}`, encryptionAvailable: () => true, decryptSecret: () => 's3cret' }));

import { POST } from '@/app/api/apps/route';
import { deliverOne } from './events';
import { webhookAddressRefusal } from './webhook-address';

const fetchMock = vi.fn();
vi.stubGlobal('fetch', fetchMock);

/** Inside the server's own network, in the spellings a person can type. */
const INSIDE = [
  'https://127.0.0.1/hook',
  'https://127.0.0.1:8443/x',
  'https://127.1/hook', // the URL parser makes it 127.0.0.1
  'https://2130706433/hook', // and this one too
  'https://0x7f000001/hook',
  'https://10.0.0.5/x',
  'https://10.255.255.255/x',
  'https://172.16.0.1/x',
  'https://192.168.1.10/x',
  'https://169.254.169.254/latest/meta-data',
  'https://100.64.0.1/x',
  'https://0.0.0.0/x',
  'https://localhost/hook',
  'https://localhost:8443/hook',
  'https://localhost./hook',
  'https://api.localhost/hook',
  'https://[::1]/hook',
  'https://[::]/hook',
  'https://[::ffff:127.0.0.1]/hook',
  'https://[::ffff:a9fe:a9fe]/hook',
  'https://[fd00::1]/hook',
  'https://[fe80::1]/hook',
  'https://db/hook', // a one-word name: a container on the same network
  'https://redis:6379/x',
  'https://printer.local/x',
  'https://svc.internal/x',
  'https://box.lan/x',
  // round 1 of the review: more spellings of the same inside
  'https://0x7f.1/', // hex and a short form: 127.0.0.1
  'https://0177.0.0.1/', // octal: 127.0.0.1
  'https://public@127.0.0.1/', // a name before the @ is not the host
  'https://[::ffff:7f00:1]/',
  'https://[0:0:0:0:0:ffff:127.0.0.1]/',
  'https://[2::1]/', // not a full first group: not global unicast
  'https://[2002:7f00:1::]/', // 6to4 of 127.0.0.1
  'https://[2001::1]/', // Teredo
  'https://[2001:0:4136:e378::1]/', // Teredo
];

/** Public https hosts — the ones the apps use today, the test hosts of the contract tests, and a public literal. */
const PUBLIC = [
  'https://mediabuyer.zakiai.io/api/inbound/oms',
  'https://pages.example.test/webhooks/oms',
  'https://a.test/h',
  'https://hooks.example.com/n8n/order-events',
  'https://8.8.8.8/hook',
  'https://[2001:4860:4860::8888]/hook',
];

const register = (webhookUrl: string) =>
  POST(
    new Request('https://crm.test/api/apps', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ name: 'تجربة', code: 'TEST_HOOK', webhookUrl, events: ['order.created'] }),
    })
  );

beforeEach(() => {
  vi.clearAllMocks();
  h.db.app.findFirst.mockResolvedValue(null);
  h.db.app.create.mockImplementation(async ({ data }: { data: { code: string; name: string } }) => ({ id: 'a1', code: data.code, name: data.name }));
  h.db.appDelivery.update.mockResolvedValue({});
});

describe('the rule', () => {
  it('refuses every inside address, in every spelling', () => {
    for (const u of INSIDE) expect(webhookAddressRefusal(u)?.code, u).toBe('INSIDE');
  });
  it('accepts a public https host', () => {
    for (const u of PUBLIC) expect(webhookAddressRefusal(u), u).toBeNull();
  });
  it('and still refuses plain http and what is not an address', () => {
    expect(webhookAddressRefusal('http://mediabuyer.zakiai.io/x')?.code).toBe('NOT_HTTPS');
    expect(webhookAddressRefusal('not a url')?.code).toBe('MALFORMED');
  });
});

describe('registering an app', () => {
  for (const u of ['https://127.0.0.1/hook', 'https://10.0.0.5/x', 'https://192.168.1.10/x', 'https://169.254.169.254/latest', 'https://localhost:8443/hook', 'https://[::1]/hook', 'https://db/hook']) {
    it(`refuses ${u} with a sentence, and stores nothing`, async () => {
      const res = await register(u);
      const body = await res.json();
      expect(res.status).toBe(400);
      expect(body.error).toMatch(/داخل شبكة الخادم/);
      expect(h.db.app.create).not.toHaveBeenCalled();
    });
  }

  it('accepts a public https host, as before', async () => {
    const res = await register('https://hooks.example.com/oms');
    expect(res.status).toBe(200);
    expect(h.db.app.create.mock.calls[0][0].data.webhookUrl).toBe('https://hooks.example.com/oms');
  });
});

describe('delivering', () => {
  const row = (url: string) => ({
    id: 'd1', url, payload: '{"event":"order.created"}', event: 'order.created', attempts: 0,
    install: { app: { secret: 'enc', code: 'MY_APP' } },
  });

  it('an address that is now inside the network → FAILED at once, the reason in words, no code, nothing dialled', async () => {
    for (const u of ['https://10.0.0.5/x', 'https://169.254.169.254/latest', 'https://localhost/hook', 'https://[::1]/hook']) {
      vi.clearAllMocks();
      h.db.appDelivery.update.mockResolvedValue({});
      h.db.appDelivery.findUnique.mockResolvedValue(row(u));
      fetchMock.mockResolvedValue({ status: 200 });
      expect(await deliverOne('d1'), u).toBe(false);
      expect(fetchMock, u).not.toHaveBeenCalled();
      const data = h.db.appDelivery.update.mock.calls[0][0].data;
      expect(data.status).toBe('FAILED');
      expect(data.nextAttemptAt).toBeNull();
      expect(data.responseCode).toBeNull();
      expect(data.error).toMatch(/^ADDRESS_REFUSED: .*داخل شبكة الخادم/);
      // no echo: the stored error carries nothing an answer could have said
      expect(data.error).not.toMatch(/HTTP \d|ECONN|fetch failed/);
    }
  });

  it('a public address is delivered exactly as before', async () => {
    h.db.appDelivery.findUnique.mockResolvedValue(row('https://a.test/h'));
    fetchMock.mockResolvedValue({ status: 200 });
    expect(await deliverOne('d1')).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(h.db.appDelivery.update.mock.calls[0][0].data).toMatchObject({ status: 'OK', responseCode: 200 });
  });
});
