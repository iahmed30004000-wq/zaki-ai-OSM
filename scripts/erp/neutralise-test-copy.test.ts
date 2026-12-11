/**
 * THE NEUTRALISER'S TESTS (step S22).
 *
 *   · Pure — run in CI: the double guard, the masks, the SCHEMA GUARD (every personal-looking and secret-looking column of the Prisma
 *     schema is either handled by the neutraliser or reviewed and left alone, with a reason), and a scan of the script's source.
 *   · Database — run only against a scratch PostgreSQL: set `NEUTRALISE_TEST_DATABASE_URL` to a URL on localhost whose database
 *     name starts with `scratch_` AND contains `test` (the neutraliser's own guard), migrations applied. Skipped otherwise.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PrismaClient } from '@prisma/client';
import { NameMasker, NotATestCopy, PhoneMasker, assertTestCopy, databaseNameOf, neutralise, residue, run } from './neutralise-test-copy';
import { ruleFor } from '../../src/lib/phone-rules';

const ROOT = join(__dirname, '..', '..');
const SOURCE = readFileSync(join(__dirname, 'neutralise-test-copy.ts'), 'utf8');

// ───────────────────────── the guard ─────────────────────────

describe('the double guard', () => {
  const good = { TEST_COPY: 'yes', DATABASE_URL: 'postgresql://u:p@db.internal:5432/zaki_test?schema=public' };

  it('accepts only TEST_COPY=yes together with a database named *test*', () => {
    expect(assertTestCopy(good)).toBe('zaki_test');
    expect(() => assertTestCopy({ ...good, TEST_COPY: undefined })).toThrow(NotATestCopy);
    expect(() => assertTestCopy({ ...good, TEST_COPY: 'true' })).toThrow(NotATestCopy);
    expect(() => assertTestCopy({ ...good, TEST_COPY: 'YES' })).toThrow(NotATestCopy);
    expect(() => assertTestCopy({ ...good, DATABASE_URL: 'postgresql://u:p@db:5432/zaki?schema=public' })).toThrow(/not named \*test\*/);
    expect(() => assertTestCopy({ ...good, DATABASE_URL: 'postgresql://u:p@db:5432/zaki_prod' })).toThrow(NotATestCopy);
  });

  it('refuses an unreadable, missing or redirected URL', () => {
    expect(() => databaseNameOf(undefined)).toThrow(NotATestCopy);
    expect(() => databaseNameOf('not a url')).toThrow(NotATestCopy);
    expect(() => databaseNameOf('mysql://u@h/test')).toThrow(NotATestCopy);
    expect(() => databaseNameOf('postgresql://u@h/')).toThrow(NotATestCopy);
    // a path that says "test" while a query parameter sends the connection somewhere else
    expect(() => databaseNameOf('postgresql://u@h/zaki_test?dbname=production')).toThrow(/redirect/);
    expect(() => databaseNameOf('postgresql://u@h/zaki_test?host=/var/run/postgresql')).toThrow(/redirect/);
  });

  it('refuses BEFORE it touches the database', async () => {
    const touched: string[] = [];
    const client = new Proxy({}, { get: (_t, prop) => { touched.push(String(prop)); return () => { throw new Error('touched'); }; } }) as unknown as PrismaClient;
    await expect(run({ TEST_COPY: 'yes', DATABASE_URL: 'postgresql://u@h/zaki' }, client)).rejects.toThrow(NotATestCopy);
    await expect(run({ DATABASE_URL: 'postgresql://u@h/zaki_test' }, client)).rejects.toThrow(NotATestCopy);
    expect(touched).toEqual([]);
  });

  it('the CLI exits with 3 for a refusal, and the script holds no way round the guard', () => {
    expect(SOURCE).toMatch(/process\.exit\(e instanceof NotATestCopy \? 3 : 2\)/);
    // `run` asserts the guard first; the only `$transaction` is inside `run`.
    const body = SOURCE.slice(SOURCE.indexOf('export async function run('));
    expect(body.indexOf('assertTestCopy(')).toBeGreaterThan(-1);
    expect(body.indexOf('assertTestCopy(')).toBeLessThan(body.indexOf('$transaction'));
    expect([...SOURCE.matchAll(/\$transaction\(/g)]).toHaveLength(1);
  });

  it('deletes nothing but the stored keys', () => {
    const deletes = [...SOURCE.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/\.(\w+)\.(deleteMany|delete)\(/g)].map((m) => m[1]);
    expect(deletes).toEqual(['integrationSecret']);
    expect(SOURCE).not.toMatch(/\$executeRawUnsafe|\$queryRawUnsafe|DROP |TRUNCATE/i);
  });
});

// ───────────────────────── the masks ─────────────────────────

describe('PhoneMasker', () => {
  it('gives the same fake for the same real number, however it is written', () => {
    const m = new PhoneMasker('salt');
    const a = m.national('0991234567', 'SY');
    expect(m.national('+963991234567', 'SY')).toBe(a);
    expect(m.national('00963 991 234 567', 'SY')).toBe(a);
    expect(m.national('٠٩٩١٢٣٤٥٦٧', 'SY')).toBe(a);
    expect(m.display('0991234567', 'SY')).toBe(`0${a}`);
  });

  it('never returns the real number, keeps the length, and respects the country rule', () => {
    const m = new PhoneMasker('salt');
    for (const [raw, country] of [['0991234567', 'SY'], ['0791234567', 'JO'], ['0991234568', 'SY'], ['0771234567', 'JO'], ['011 2345678', 'SY']] as const) {
      const fake = m.national(raw, country);
      const real = raw.replace(/\D/g, '').replace(/^0/, '');
      expect(fake).not.toBe(real);
      expect(fake).toHaveLength(real.length);
      expect(ruleFor(country)!.national.test(fake), `${raw} → ${fake}`).toBe(true);
    }
  });

  it('gives different real numbers different fakes (the unique key on customers still holds)', () => {
    const m = new PhoneMasker('salt');
    const fakes = new Set<string>();
    for (let i = 0; i < 300; i++) fakes.add(m.national(`09912${String(10000 + i)}`, 'SY'));
    expect(fakes.size).toBe(300);
  });

  it('records every real number it met, and leaves an empty value empty', () => {
    const m = new PhoneMasker('salt');
    m.national('0991234567', 'SY');
    expect([...m.originals]).toEqual(['991234567']);
    expect(m.national('', 'SY')).toBe('');
    expect(m.national(null)).toBe('');
  });
});

describe('NameMasker', () => {
  it('numbers the names «زبون n», the same for the same name', () => {
    const m = new NameMasker();
    expect(m.mask('أحمد')).toBe('زبون 1');
    expect(m.mask('سارة')).toBe('زبون 2');
    expect(m.mask(' أحمد ')).toBe('زبون 1');
    expect(m.mask('')).toBeNull();
    expect(m.mask(null)).toBeNull();
  });
});

// ───────────────────────── the schema guard ─────────────────────────

/**
 * Every column whose NAME looks personal or secret must be listed here: HANDLED (the neutraliser rewrites or clears it) or REVIEWED
 * (left alone, with the reason). A column added to the schema tomorrow that looks like either fails this test until someone decides.
 */
const HANDLED = new Set([
  // personal
  'Customer.fullName', 'Customer.phone', 'Customer.rawPhone', 'Customer.altPhone', 'Customer.address',
  'Order.deliveryAddress', 'Order.ccSender',
  'WhatsAppConversation.customerPhone', 'WhatsAppConversation.customerName',
  'WhatsAppMessage.senderPhone', 'WhatsAppMessage.recipientPhone',
  'TelegramMessage.senderUserId', 'TelegramMessage.senderUsername', 'TelegramMessage.senderName',
  'StatementLine.receiverName', 'StatementLine.receiverPhone', 'StatementLine.receiverAddress', 'StatementLine.receiverCity', 'StatementLine.receiverArea',
  'CustomerBlock.phone', 'AbandonedCart.customerName', 'AbandonedCart.phone', 'AbandonedCart.phoneNormalized',
  'Lead.fullName', 'Lead.phone', 'Lead.phoneKey', 'LandingChatThread.customerName', 'LandingChatThread.customerPhone',
  'AuditLog.ipAddress',
  // secret
  'TrackingPixel.capiToken', 'TrackingPixel.capiTokenHint', 'User.resetToken', 'DeliveryProvider.apiCredentials', 'DeliveryProvider.webhookSecretHash',
  'WhatsAppConnection.accessTokenEncrypted', 'WhatsAppBotSettings.apiKeyEncrypted', 'WhatsAppBotSettings.apiKeyHint',
  'App.webhookUrl', 'App.secret', 'AdAccount.tokenEncrypted', 'AdAccount.tokenHint',
]);
const REVIEWED: Record<string, string> = {
  'User.email': 'staff, not customers: they keep logging in with their own accounts; the app sends no email',
  'User.phone': 'staff, not customers',
  'User.passwordHash': 'staff keep their passwords so people can sign in; hashes only',
  'User.totpSecretEnc': 'staff second factor, encrypted; calls nobody',
  'OrderContactAttempt.contactMethod': 'a kind (CALL, WHATSAPP), not a person',
  'DeliveryProvider.phone': 'the courier company\'s own business contact, not a customer',
  'DeliveryProvider.email': 'the courier company\'s own business contact',
  'DeliveryProvider.address': 'the courier company\'s own business address',
  'DeliveryProvider.credentialsUpdatedById': 'a user id',
  'WhatsAppConnection.phoneNumberId': 'Meta\'s id of the shop\'s own number; with no token it calls nothing',
  'WhatsAppConnection.phoneNumber': 'the shop\'s own number',
  'TelegramSource.chatId': 'the shop\'s own group id; the source is switched off',
  'TelegramMessage.chatId': 'the shop\'s own group id',
  'Store.supportPhone': 'the shop\'s own support number',
  'Store.whatsappMode': 'a mode word',
  'Store.whatsappNumber': 'the shop\'s own number',
  'ProductVerifyPage.whatsappNumber': 'the shop\'s own number',
  'SystemToken.tokenHash': 'a hash; the token is revoked in the same run',
  'Passkey.credentialId': 'staff passkey public id; useless without the device',
  'CallHelperDevice.tokenHash': 'a hash; the device is revoked in the same run',
};
const PERSONAL = /phone|address|fullname|receiver|recipient|email|whatsapp|contact|street|landmark|mobile|sender|chatid|customername|waid/i;
const SECRET = /token|secret|credential|apikey|password|webhookurl|signingkey|privatekey|authkey|passhash|pushsub|endpoint|p256dh/i;

function columns(): { model: string; field: string }[] {
  const out: { model: string; field: string }[] = [];
  let model = '';
  for (const line of readFileSync(join(ROOT, 'prisma', 'schema.prisma'), 'utf8').split('\n')) {
    const m = line.match(/^model (\w+) \{/);
    if (m) model = m[1];
    else if (/^\}/.test(line)) model = '';
    else if (model) {
      const f = line.match(/^  (\w+)\s+String\b/);
      if (f) out.push({ model, field: f[1] });
    }
  }
  return out;
}

describe('the schema guard', () => {
  const all = columns();
  const looks = all.filter((c) => PERSONAL.test(c.field) || SECRET.test(c.field)).map((c) => `${c.model}.${c.field}`);

  it('reads the real schema', () => {
    expect(all.length).toBeGreaterThan(500);
    expect(looks).toContain('Customer.phone');
  });

  it('every personal- or secret-looking column is handled or reviewed', () => {
    const undecided = looks.filter((k) => !HANDLED.has(k) && !(k in REVIEWED));
    expect(undecided, 'a new column that looks personal or secret: handle it in neutralise-test-copy.ts, or review it here with a reason').toEqual([]);
  });

  it('the lists name no column that is gone, and no column is in both', () => {
    const exists = new Set(all.map((c) => `${c.model}.${c.field}`));
    expect([...HANDLED, ...Object.keys(REVIEWED)].filter((k) => !exists.has(k))).toEqual([]);
    expect(Object.keys(REVIEWED).filter((k) => HANDLED.has(k))).toEqual([]);
  });

  it('every handled column is really written by the script', () => {
    const missing = [...HANDLED].filter((k) => !new RegExp(`\\b${k.split('.')[1]}\\b`).test(SOURCE));
    expect(missing).toEqual([]);
  });
});

// ───────────────────────── on a scratch PostgreSQL ─────────────────────────

const URL_ = process.env.NEUTRALISE_TEST_DATABASE_URL;
const scratch = (() => {
  if (!URL_) return false;
  const u = new URL(URL_);
  const name = decodeURIComponent(u.pathname.slice(1));
  return ['localhost', '127.0.0.1'].includes(u.hostname) && name.startsWith('scratch_') && /test/i.test(name);
})();
if (URL_ && !scratch) throw new Error('NEUTRALISE_TEST_DATABASE_URL must be on localhost with a database named scratch_*test*');

describe.skipIf(!scratch)('on a restored copy', () => {
  const db = new PrismaClient({ datasourceUrl: URL_ });
  const tag = randomUUID().slice(0, 8);
  // Stand-in personal values; the test proves none of them survives anywhere in the database.
  const REAL = {
    name: `اسم-حقيقي-${tag}`,
    name2: `اسم-ثاني-${tag}`,
    phone: '0991234567',
    phone2: '0791234567',
    address: `شارع-حقيقي-${tag}`,
    note: `ملاحظة-زبون-${tag}`,
    chat: `نص-محادثة-${tag}`,
    secret: `secret-${tag}`,
  };
  const ids = {} as Record<string, string>;
  const env = { TEST_COPY: 'yes', DATABASE_URL: URL_ };

  beforeAll(async () => {
    const company = await db.company.create({ data: { name: `S22-${tag}` } });
    const country = await db.country.create({ data: { companyId: company.id, code: 'SY', name: 'سوريا', currencyCode: 'SYP' } });
    const region = await db.region.create({ data: { countryId: country.id, name: 'منطقة' } });
    const store = await db.store.create({ data: { companyId: company.id, countryId: country.id, name: `متجر ${tag}`, slug: `s22-${tag}` } });
    const product = await db.product.create({ data: { companyId: company.id, storeId: store.id, name: 'منتج', sku: `S22-${tag}`, basePrice: 20, status: 'ACTIVE' } });
    const user = await db.user.create({ data: { companyId: company.id, name: 'موظف', email: `staff-${tag}@example.test`, passwordHash: 'x', resetToken: REAL.secret } });
    const customer = await db.customer.create({
      data: { companyId: company.id, storeId: store.id, fullName: REAL.name, phone: '991234567', rawPhone: REAL.phone, altPhone: REAL.phone2, address: REAL.address, city: 'دمشق', country: 'SY', notes: REAL.note, totalOrders: 1 },
    });
    const customer2 = await db.customer.create({
      data: { companyId: company.id, storeId: store.id, fullName: REAL.name2, phone: '791234567', rawPhone: REAL.phone2, address: REAL.address, city: 'عمّان', country: 'JO', totalOrders: 0 },
    });
    const order = await db.order.create({
      data: {
        companyId: company.id, countryId: country.id, storeId: store.id, orderNumber: `S22-${tag}`, merchantRef: `S22-${tag}`, regionId: region.id, customerId: customer.id,
        productId: product.id, quantity: 1, sellingPrice: 20, shippingCost: 0, totalAmount: 20, currency: 'USD', estimatedCostOfGoods: 5, source: 'Manual',
        deliveryAddress: REAL.address, internalNotes: REAL.note, customerNotes: REAL.note, deliveryNote: REAL.note, ccSender: REAL.phone,
      },
    });
    await db.orderNote.create({ data: { companyId: company.id, orderId: order.id, body: REAL.note } });
    await db.lead.create({ data: { companyId: company.id, storeId: store.id, externalId: `L-${tag}`, fullName: REAL.name, phone: REAL.phone, phoneKey: '991234567', productId: product.id } });
    await db.abandonedCart.create({
      data: { companyId: company.id, externalId: `C-${tag}`, customerName: REAL.name, phone: REAL.phone, phoneNormalized: '991234567', country: 'SY', firstSeenAt: new Date(), lastSeenAt: new Date() },
    });
    await db.customerBlock.create({ data: { companyId: company.id, phone: '991234567', name: REAL.name, reason: REAL.note, blockedById: user.id } });
    const conn = await db.whatsAppConnection.create({ data: { companyId: company.id, wabaId: `w-${tag}`, phoneNumberId: `p-${tag}`, status: 'CONNECTED', accessTokenEncrypted: REAL.secret } });
    const conv = await db.whatsAppConversation.create({ data: { companyId: company.id, connectionId: conn.id, customerPhone: '+963991234567', customerName: REAL.name, lastMessagePreview: REAL.chat } });
    await db.whatsAppMessage.create({
      data: { companyId: company.id, conversationId: conv.id, connectionId: conn.id, externalMessageId: `m-${tag}`, direction: 'IN', text: REAL.chat, senderPhone: '963991234567', recipientPhone: `p-${tag}` },
    });
    await db.whatsAppBotSettings.create({ data: { companyId: company.id, enabled: true, apiKeyEncrypted: REAL.secret, apiKeyHint: '1234' } });
    await db.telegramSource.create({ data: { companyId: company.id, chatId: `-100${tag}`, chatType: 'group', isActive: true } });
    await db.integrationSecret.create({ data: { key: `k-${tag}`, valueEncrypted: REAL.secret, hint: '1234' } });
    const app = await db.app.create({ data: { companyId: company.id, code: `a-${tag}`, name: 'تطبيق', webhookUrl: 'https://example.invalid/hook', secret: REAL.secret } });
    const install = await db.appInstall.create({ data: { companyId: company.id, appCode: app.code, appId: app.id, enabled: true, config: REAL.secret } });
    await db.appDelivery.create({ data: { companyId: company.id, installId: install.id, event: 'order.created', payload: '{}', url: 'https://example.invalid/hook', status: 'PENDING' } });
    await db.deliveryProvider.create({
      data: { companyId: company.id, name: 'شركة توصيل', code: `dp-${tag}`, apiEnabled: true, apiCredentials: REAL.secret, webhookSecretHash: `wh-${tag}` },
    });
    await db.trackingPixel.create({ data: { companyId: company.id, platform: 'META', name: 'بكسل', pixelId: `${Date.now()}`.slice(-10), enabled: true, capiToken: REAL.secret, capiTokenHint: '1234' } });
    await db.adAccount.create({ data: { companyId: company.id, storeId: store.id, accountId: `act-${tag}`, tokenEncrypted: REAL.secret, tokenHint: '1234', status: 'CONNECTED' } });
    await db.systemToken.create({ data: { companyId: company.id, name: `t-${tag}`, system: 'workspace', tokenHash: `h-${tag}`, prefix: 'zk_' } });
    Object.assign(ids, { company: company.id, customer: customer.id, customer2: customer2.id, order: order.id, user: user.id, install: install.id });
  });

  afterAll(() => db.$disconnect());

  /** Every text column of the database, searched for every real value the fixture planted. */
  async function leftovers(): Promise<string[]> {
    const cols = await db.$queryRaw<{ table_name: string; column_name: string }[]>`
      SELECT table_name, column_name FROM information_schema.columns
      WHERE table_schema = 'public' AND data_type IN ('text', 'character varying') AND table_name <> '_prisma_migrations'`;
    const needles = [REAL.name, REAL.name2, REAL.address, REAL.note, REAL.chat, REAL.secret, '991234567', '791234567'];
    const found: string[] = [];
    for (const { table_name, column_name } of cols) {
      for (const needle of needles) {
        // identifiers come from information_schema, never from input
        const rows = await db.$queryRawUnsafe<{ n: bigint }[]>(`SELECT count(*) AS n FROM "${table_name}" WHERE "${column_name}"::text LIKE $1`, `%${needle}%`);
        if (Number(rows[0].n) > 0) found.push(`${table_name}.${column_name} ⊃ ${needle}`);
      }
    }
    return found;
  }

  it('refuses on a database not named *test*, and changes nothing', async () => {
    // The control: before the run the search DOES find the planted values (so an empty answer later means something).
    expect((await leftovers()).length).toBeGreaterThan(10);
    const before = await db.customer.findUniqueOrThrow({ where: { id: ids.customer }, select: { fullName: true } });
    await expect(run({ TEST_COPY: 'yes', DATABASE_URL: URL_!.replace(/scratch_\w+/, 'scratch_zaki') }, db)).rejects.toThrow(NotATestCopy);
    await expect(run({ DATABASE_URL: URL_ }, db)).rejects.toThrow(NotATestCopy);
    expect(await db.customer.findUniqueOrThrow({ where: { id: ids.customer }, select: { fullName: true } })).toEqual(before);
    expect(await db.integrationSecret.count()).toBeGreaterThan(0);
  });

  it('after the run no row can call out', async () => {
    const report = await run(env, db);
    expect(report.counts.length).toBeGreaterThan(20);
    expect(await db.appInstall.count({ where: { enabled: true } })).toBe(0);
    expect(await db.appInstall.count({ where: { config: { not: null } } })).toBe(0);
    expect(await db.app.count({ where: { OR: [{ status: { not: 'DISABLED' } }, { webhookUrl: { not: null } }, { secret: { not: null } }] } })).toBe(0);
    expect(await db.integrationSecret.count()).toBe(0);
    expect(await db.deliveryProvider.count({ where: { OR: [{ apiEnabled: true }, { apiCredentials: { not: null } }, { webhookSecretHash: { not: null } }] } })).toBe(0);
    expect(await db.adAccount.count({ where: { OR: [{ status: { not: 'MANUAL' } }, { tokenEncrypted: { not: null } }] } })).toBe(0);
    expect(await db.trackingPixel.count({ where: { OR: [{ enabled: true }, { capiToken: { not: null } }] } })).toBe(0);
    expect(await db.whatsAppConnection.count({ where: { OR: [{ status: { not: 'DISCONNECTED' } }, { accessTokenEncrypted: { not: null } }] } })).toBe(0);
    expect(await db.whatsAppBotSettings.count({ where: { OR: [{ enabled: true }, { apiKeyEncrypted: { not: null } }] } })).toBe(0);
    expect(await db.telegramSource.count({ where: { isActive: true } })).toBe(0);
    expect(await db.systemToken.count({ where: { revokedAt: null } })).toBe(0);
    expect(await db.user.count({ where: { resetToken: { not: null } } })).toBe(0);
    expect(await db.appDelivery.count({ where: { status: 'PENDING' } })).toBe(0);
    expect(await db.appDelivery.count({ where: { status: 'FAILED', error: 'test copy' } })).toBeGreaterThan(0);
  });

  it('no customer is left: names, phones, addresses, notes and chats', async () => {
    const [a, b] = await Promise.all([ids.customer, ids.customer2].map((id) => db.customer.findUniqueOrThrow({ where: { id } })));
    expect(a.fullName).toMatch(/^زبون \d+$/);
    expect(b.fullName).toMatch(/^زبون \d+$/);
    expect(a.fullName).not.toBe(b.fullName);
    expect(a.phone).not.toBe('991234567');
    expect(a.phone).toHaveLength(9);
    expect(ruleFor('SY')!.national.test(a.phone)).toBe(true);
    expect(ruleFor('JO')!.national.test(b.phone)).toBe(true);
    expect([a.address, a.notes, a.altPhone]).toEqual(['', null, null]);
    // the same real number became the same fake one in the other tables
    expect((await db.lead.findFirstOrThrow({ where: { companyId: ids.company }, select: { phoneKey: true } })).phoneKey).toBe(a.phone);
    expect((await db.abandonedCart.findFirstOrThrow({ where: { companyId: ids.company }, select: { phoneNormalized: true } })).phoneNormalized).toBe(a.phone);
    const conv = await db.whatsAppConversation.findFirstOrThrow({ where: { companyId: ids.company } });
    expect(conv.customerPhone).toBe(a.phone);
    const order = await db.order.findUniqueOrThrow({ where: { id: ids.order } });
    expect([order.deliveryAddress, order.internalNotes, order.customerNotes, order.deliveryNote, order.ccSender]).toEqual([null, null, null, null, null]);
  });

  it('and not one real value is left in ANY text column of the database', async () => {
    expect(await leftovers()).toEqual([]);
  });

  it('is safe to run twice', async () => {
    await expect(run(env, db)).resolves.toBeDefined();
    expect((await db.customer.findUniqueOrThrow({ where: { id: ids.customer } })).fullName).toMatch(/^زبون \d+$/);
  });

  it('stops and rolls back when a real number would be left behind', async () => {
    // The check itself: a real number still stored is counted.
    const left = await db.$transaction((tx) => residue(tx, new Set(['111222333'])));
    expect(left).toBe(0);
    await db.customer.update({ where: { id: ids.customer }, data: { phone: '991234567' } });
    expect(await db.$transaction((tx) => residue(tx, new Set(['991234567'])))).toBeGreaterThan(0);
    // …and a transaction that throws inside `neutralise` leaves the rows as they were.
    await expect(
      db.$transaction(async (tx) => {
        await neutralise(tx, { salt: 'x' });
        throw new Error('forced');
      })
    ).rejects.toThrow('forced');
    expect((await db.customer.findUniqueOrThrow({ where: { id: ids.customer } })).phone).toBe('991234567');
  });
});
