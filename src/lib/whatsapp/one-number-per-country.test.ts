import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * ONE WHATSAPP NUMBER PER COUNTRY (the owner, 02/12: «سوريا والأردن منفصلين»).
 *
 * The database, the site's settings and the sealed-token store are fakes; no Graph call is made. Held:
 *  · the routing rule: a country's own number, else the company default, else none — Jordan's never serves Syria;
 *  · a number's credentials: its own sealed token and id, or the site's values for the site's own number (the install with
 *    one number keeps working untouched);
 *  · inbound on phone number id X is filed under X's number (so X's country);
 *  · a Jordan-only agent's inbox is narrowed to Jordan's number and the company default; somebody who sees every country
 *    is not narrowed and no query is made for her;
 *  · the bot on one number: its own switch wins, null follows the company's, never without a key.
 */

const h = vi.hoisted(() => ({
  db: {
    whatsAppConnection: { findFirst: vi.fn(), findMany: vi.fn(), update: vi.fn() },
    whatsAppMessage: { findUnique: vi.fn(), create: vi.fn(), updateMany: vi.fn() },
    whatsAppConversation: { upsert: vi.fn(), update: vi.fn() },
    customer: { findFirst: vi.fn() },
    country: { findMany: vi.fn() },
    userStoreAccess: { findMany: vi.fn() },
  },
  settings: { token: 'SITE-TOKEN' as string | null, phone: 'pn-site' as string | null, configured: true },
}));
vi.mock('../db', () => ({ db: h.db }));
vi.mock('./config', () => ({
  getAccessToken: async () => h.settings.token,
  getPhoneNumberId: async () => h.settings.phone,
  envConfigured: async () => h.settings.configured,
}));
vi.mock('../secrets', () => ({
  decryptSecret: (b: string) => {
    if (!b.startsWith('sealed:')) throw new Error('unreadable');
    return b.slice(7);
  },
}));

import { pickConnection, sendableForCountry, sendableForConversation, credentialsOf } from './connection';
import { processWebhookPayload } from './inbound';
import { inboxCountryWhere, inboxWhere } from './inbox-scope';
import { botActiveOn } from './bot/settings';
import { templateFor, validateAfterNoAnswer } from './after-no-answer';

const SITE = { id: 'w-site', companyId: 'c1', status: 'CONNECTED', countryId: null, credentialsSource: 'SETTINGS', phoneNumberId: 'pn-site', accessTokenEncrypted: null };
const JO = { id: 'w-jo', companyId: 'c1', status: 'CONNECTED', countryId: 'jo', credentialsSource: 'OWN', phoneNumberId: 'pn-jo', accessTokenEncrypted: 'sealed:TOKEN-JO' };
const SY = { id: 'w-sy', companyId: 'c1', status: 'CONNECTED', countryId: 'sy', credentialsSource: 'OWN', phoneNumberId: 'pn-sy', accessTokenEncrypted: 'sealed:TOKEN-SY' };

beforeEach(() => {
  vi.clearAllMocks();
  h.settings = { token: 'SITE-TOKEN', phone: 'pn-site', configured: true };
});

describe('which number serves a country', () => {
  it("a country's own number; else the company default; else none", () => {
    expect(pickConnection([SITE, JO, SY], 'jo')).toBe(JO);
    expect(pickConnection([SITE, JO, SY], 'sy')).toBe(SY);
    expect(pickConnection([SITE, JO], 'sy')).toBe(SITE);
    expect(pickConnection([SITE, JO], null)).toBe(SITE);
    // The default bound to Jordan: Syria has no company number — Jordan's is never borrowed.
    expect(pickConnection([{ ...SITE, countryId: 'jo' }], 'sy')).toBeNull();
  });

  it("an order in Jordan sends with Jordan's token and id; Syria's with Syria's", async () => {
    h.db.whatsAppConnection.findMany.mockResolvedValue([SITE, JO, SY]);
    expect(await sendableForCountry('c1', 'jo')).toMatchObject({ ok: true, token: 'TOKEN-JO', phoneNumberId: 'pn-jo', conn: { id: 'w-jo' } });
    expect(await sendableForCountry('c1', 'sy')).toMatchObject({ ok: true, token: 'TOKEN-SY', phoneNumberId: 'pn-sy', conn: { id: 'w-sy' } });
    expect(h.db.whatsAppConnection.findMany.mock.calls[0][0].where).toMatchObject({ companyId: 'c1', status: { not: 'DISCONNECTED' } });
  });

  it('the install with one number: the site’s own number, bound to no country, sends for every country with the site’s values', async () => {
    h.db.whatsAppConnection.findMany.mockResolvedValue([SITE]);
    for (const country of ['jo', 'sy', null]) {
      expect(await sendableForCountry('c1', country)).toMatchObject({ ok: true, token: 'SITE-TOKEN', phoneNumberId: 'pn-site', conn: { id: 'w-site' } });
    }
  });

  it('NEGATIVE: the site’s values missing — not connected, nothing to send with', async () => {
    h.settings.configured = false;
    h.db.whatsAppConnection.findMany.mockResolvedValue([SITE]);
    expect(await sendableForCountry('c1', 'jo')).toEqual({ ok: false, reason: 'NOT_CONNECTED' });
  });

  it('NEGATIVE: a sealed token that no longer opens is not connected; a disconnected number is not linked', async () => {
    expect(await credentialsOf({ ...JO, accessTokenEncrypted: 'garbage' } as never)).toBeNull();
    h.db.whatsAppConnection.findFirst.mockResolvedValue({ ...JO, accessTokenEncrypted: 'garbage' });
    expect(await sendableForConversation('c1', 'w-jo')).toEqual({ ok: false, reason: 'NOT_CONNECTED' });
    h.db.whatsAppConnection.findFirst.mockResolvedValue({ ...JO, status: 'DISCONNECTED' });
    expect(await sendableForConversation('c1', 'w-jo')).toEqual({ ok: false, reason: 'NOT_LINKED' });
  });

  it("a conversation answers from its own number, whatever the order's country", async () => {
    h.db.whatsAppConnection.findFirst.mockResolvedValue(SY);
    expect(await sendableForConversation('c1', 'w-sy')).toMatchObject({ ok: true, phoneNumberId: 'pn-sy', token: 'TOKEN-SY' });
    expect(h.db.whatsAppConnection.findFirst.mock.calls[0][0].where).toEqual({ id: 'w-sy', companyId: 'c1' });
  });
});

describe('inbound', () => {
  it("a message to phone number id X is filed under X's number", async () => {
    h.db.whatsAppConnection.findFirst.mockImplementation(async ({ where }: { where: { phoneNumberId: string } }) =>
      [JO, SY].find((c) => c.phoneNumberId === where.phoneNumberId) ?? null
    );
    h.db.whatsAppConnection.update.mockResolvedValue({});
    h.db.whatsAppMessage.findUnique.mockResolvedValue(null);
    h.db.whatsAppMessage.create.mockResolvedValue({ id: 'm1' });
    h.db.whatsAppConversation.upsert.mockResolvedValue({ id: 'cv1', customerName: null, customerId: null });
    h.db.whatsAppConversation.update.mockResolvedValue({});
    h.db.customer.findFirst.mockResolvedValue(null);
    const msg = (pn: string, id: string, from: string) => ({
      entry: [{ changes: [{ value: { metadata: { phone_number_id: pn }, messages: [{ id, from, type: 'text', text: { body: 'hi' }, timestamp: '1764600000' }] } }] }],
    });

    await processWebhookPayload(msg('pn-jo', 'wamid.J', '962791234567'));
    await processWebhookPayload(msg('pn-sy', 'wamid.S', '963944123456'));

    const ups = h.db.whatsAppConversation.upsert.mock.calls.map((c) => c[0].where.companyId_connectionId_customerPhone);
    expect(ups).toEqual([
      { companyId: 'c1', connectionId: 'w-jo', customerPhone: '962791234567' },
      { companyId: 'c1', connectionId: 'w-sy', customerPhone: '963944123456' },
    ]);
    expect(h.db.whatsAppMessage.create.mock.calls.map((c) => c[0].data.connectionId)).toEqual(['w-jo', 'w-sy']);
  });
});

describe('her countries only', () => {
  const agent = { id: 'u-jo', role: 'CONFIRMATION_AGENT', status: 'ACTIVE', permissions: ['whatsapp.view', 'whatsapp.send'] } as never;
  const owner = { id: 'u-own', role: 'SUPER_ADMIN', status: 'ACTIVE', permissions: [] } as never;

  it("a Jordan-only agent sees Jordan's number and the company default — not Syria's", async () => {
    h.db.country.findMany.mockResolvedValue([{ id: 'jo' }]);
    h.db.userStoreAccess.findMany.mockResolvedValue([]);
    const where = await inboxCountryWhere(agent, 'c1');
    expect(where).toEqual({ OR: [{ connection: { countryId: null } }, { connection: { countryId: { in: ['jo'] } } }] });
    expect(JSON.stringify(where)).not.toContain('sy');
    expect(await inboxWhere(agent, 'c1')).toEqual([where]);
  });

  it('somebody who sees every country is not narrowed, and nothing is read for her', async () => {
    expect(await inboxCountryWhere(owner, 'c1')).toBeNull();
    expect(h.db.country.findMany).not.toHaveBeenCalled();
  });
});

describe("a country's own template", () => {
  it('is kept when named, dropped when empty, refused in Arabic when malformed; the company one answers otherwise', () => {
    const ok = validateAfterNoAnswer({
      byDialCode: { '962': 'COMPANY' },
      templateName: 'no_answer_followup',
      templatesByDialCode: { '962': { templateName: 'hello_saha_plus', templateLang: 'ar', templateParams: 'name_order' }, '963': { templateName: '' } },
    });
    expect(ok.ok).toBe(true);
    if (!ok.ok) return;
    expect(ok.value.templatesByDialCode).toEqual({ '962': { templateName: 'hello_saha_plus', templateLang: 'ar', templateParams: 'name_order' } });
    expect(templateFor(ok.value, '962').templateName).toBe('hello_saha_plus');
    expect(templateFor(ok.value, '963').templateName).toBe('no_answer_followup');
    expect(templateFor(ok.value, null).templateName).toBe('no_answer_followup');
    const bad = validateAfterNoAnswer({ byDialCode: {}, templatesByDialCode: { '962': { templateName: 'Hello World' } } });
    expect(bad.ok).toBe(false);
    if (!bad.ok) expect(bad.errorAr).toMatch(/[؀-ۿ]/);
  });
});

describe('the bot on one number', () => {
  const s = (enabled: boolean, apiKey: string | null) => ({ enabled, apiKey }) as never;
  it('its own switch wins; null follows the company; never without a key', () => {
    expect(botActiveOn(s(true, 'k'), { botEnabled: false })).toBe(false);
    expect(botActiveOn(s(false, 'k'), { botEnabled: true })).toBe(true);
    expect(botActiveOn(s(true, 'k'), { botEnabled: null })).toBe(true);
    expect(botActiveOn(s(true, 'k'), null)).toBe(true);
    expect(botActiveOn(s(false, 'k'), null)).toBe(false);
    expect(botActiveOn(s(true, null), { botEnabled: true })).toBe(false);
  });
});
