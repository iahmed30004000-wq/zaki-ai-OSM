/**
 * THE NEUTRALISER'S TESTS (step S22).
 *
 *   · Pure — run in CI: the triple guard, the masks, the SCHEMA GUARD (every personal-, secret- or free-text-looking column of the
 *     Prisma schema is handled by the neutraliser or reviewed and left alone, with a reason), and a scan of the script's source.
 *   · Database — run only against a scratch PostgreSQL: set `NEUTRALISE_TEST_DATABASE_URL` to a URL on localhost whose database
 *     name starts with `scratch_` and carries the word `test` (the neutraliser's own guard), migrations applied. Skipped otherwise.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PrismaClient } from '@prisma/client';
import {
  NEUTRAL_TEXT, NameMasker, NotATestCopy, PhoneMasker, assertTestCopy, databaseNameOf, identify, neutralise, run, stripSealed,
} from './neutralise-test-copy';
import { ruleFor } from '../../src/lib/phone-rules';

const ROOT = join(__dirname, '..', '..');
const SOURCE = readFileSync(join(__dirname, 'neutralise-test-copy.ts'), 'utf8');
const CODE = SOURCE.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`])\/\/.*$/gm, '$1');

// ───────────────────────── the guard ─────────────────────────

describe('the guard', () => {
  const good = { TEST_COPY: 'yes', DATABASE_URL: 'postgresql://u@db.internal:5432/zaki_test?schema=public' };

  it('accepts only TEST_COPY=yes together with a database named with the WORD test', () => {
    expect(assertTestCopy(good)).toBe('zaki_test');
    expect(assertTestCopy({ ...good, DATABASE_URL: 'postgresql://u@h/test' })).toBe('test');
    expect(assertTestCopy({ ...good, DATABASE_URL: 'postgresql://u@h/zaki-TEST-copy' })).toBe('zaki-TEST-copy');
    for (const TEST_COPY of [undefined, 'true', 'YES', 'y', '1', ''] as const) expect(() => assertTestCopy({ ...good, TEST_COPY })).toThrow(NotATestCopy);
  });

  it('refuses a name that only CONTAINS the letters, or that also says production', () => {
    for (const name of ['zaki', 'latest', 'contest', 'protest', 'attestation', 'greatest_db', 'zaki_prod', 'zaki_prod_test', 'live_test', 'main_test', 'testing']) {
      expect(() => assertTestCopy({ ...good, DATABASE_URL: `postgresql://u@h/${name}` }), name).toThrow(NotATestCopy);
    }
  });

  it('refuses an unreadable, missing, redirected or multi-database URL', () => {
    expect(() => databaseNameOf(undefined)).toThrow(NotATestCopy);
    expect(() => databaseNameOf('not a url')).toThrow(NotATestCopy);
    expect(() => databaseNameOf('mysql://u@h/test')).toThrow(NotATestCopy);
    expect(() => databaseNameOf('postgresql://u@h/')).toThrow(NotATestCopy);
    expect(() => databaseNameOf('postgresql://u@h/zaki_test/other')).toThrow(NotATestCopy);
    expect(() => databaseNameOf('postgresql://u@h/%E0%A4%A')).toThrow(NotATestCopy);
    expect(() => databaseNameOf('postgresql://u@h1,h2/zaki_test')).toThrow(NotATestCopy);
    for (const q of ['dbname=production', 'host=/var/run/postgresql', 'Host=x', 'HOSTADDR=1.2.3.4', 'service=prod', 'options=-c%20x', 'unknown=1']) {
      expect(() => databaseNameOf(`postgresql://u@h/zaki_test?${q}`), q).toThrow(/not one this script accepts/);
    }
    expect(databaseNameOf('postgresql://u@h/zaki_test?schema=public&sslmode=require&connection_limit=3')).toBe('zaki_test');
  });

  it('refuses BEFORE it touches the database, and builds no client of its own on a refusal', async () => {
    const touched: string[] = [];
    const client = new Proxy({}, { get: (_t, prop) => { touched.push(String(prop)); return () => { throw new Error('touched'); }; } }) as unknown as PrismaClient;
    await expect(run({ TEST_COPY: 'yes', DATABASE_URL: 'postgresql://u@h/zaki' }, client)).rejects.toThrow(NotATestCopy);
    await expect(run({ DATABASE_URL: 'postgresql://u@h/zaki_test' }, client)).rejects.toThrow(NotATestCopy);
    await expect(run({ TEST_COPY: 'yes', DATABASE_URL: 'postgresql://u@h/zaki' })).rejects.toThrow(NotATestCopy);
    expect(touched).toEqual([]);
  });

  it('the source has one way in: the guard first, the client from the checked URL, the database re-checked inside the transaction', () => {
    expect(SOURCE).toMatch(/process\.exit\(e instanceof NotATestCopy \? 3 : 2\)/);
    const body = SOURCE.slice(SOURCE.indexOf('export async function run('));
    expect(body.indexOf('assertTestCopy(')).toBeGreaterThan(-1);
    expect(body.indexOf('assertTestCopy(')).toBeLessThan(body.indexOf('new PrismaClient('));
    expect(body).toMatch(/new PrismaClient\(\{ datasourceUrl: env\.DATABASE_URL \}\)/);
    expect([...CODE.matchAll(/\$transaction\(/g)]).toHaveLength(1);
    // `neutralise` cannot be called without naming the database it expects, and starts by checking it.
    expect(SOURCE).toMatch(/export async function neutralise\(tx: Tx, opts: \{ expectedDatabase: string/);
    const n = SOURCE.slice(SOURCE.indexOf('export async function neutralise('));
    expect(n.indexOf('assertReallyTheCopy(')).toBeGreaterThan(-1);
    expect(n.indexOf('assertReallyTheCopy(')).toBeLessThan(n.indexOf('closeTheDoors('));
  });

  it('deletes nothing but the stored keys and the AI settings, and runs no unchecked SQL', () => {
    const deletes = [...CODE.matchAll(/\.(\w+)\.(deleteMany|delete)\(/g)].map((m) => m[1]);
    expect(deletes).toEqual(['integrationSecret', 'systemSetting']);
    expect(CODE).not.toMatch(/\$executeRawUnsafe|\$queryRawUnsafe|DROP |TRUNCATE|DELETE FROM/i);
    // every SQL identifier comes from a constant list in this file
    expect(CODE).not.toMatch(/Prisma\.raw\(process|Prisma\.raw\(env/);
  });
});

// ───────────────────────── the masks ─────────────────────────

describe('identify', () => {
  it('reads a number however it is stored', () => {
    for (const raw of ['0991234567', '991234567', '+963991234567', '00963991234567', '963991234567', '٠٩٩١٢٣٤٥٦٧', '+963 991 234 567']) {
      expect(identify(raw, 'SY'), raw).toMatchObject({ key: '991234567', rule: ruleFor('SY') });
    }
    expect(identify('963991234567', null)).toMatchObject({ key: '991234567' });
    expect(identify('', 'SY')).toBeNull();
    expect(identify('abc', 'SY')).toBeNull();
  });

  it('keeps a foreign or off-rule number as itself instead of failing', () => {
    expect(identify('+962791234567', 'SY')).toMatchObject({ key: '791234567', rule: ruleFor('JO') });
    expect(identify('+905321234567', 'SY')).toMatchObject({ key: '905321234567', rule: ruleFor('SY') });
    expect(identify('1234567', 'SY')).toMatchObject({ key: '1234567' });
  });
});

describe('PhoneMasker', () => {
  const masker = (salt = 'salt') => new PhoneMasker(salt);

  it('gives the same fake for the same real number, in every shape, however it is written', () => {
    const m = masker();
    for (const raw of ['0991234567', '+963991234567', '963991234567', '٠٩٩١٢٣٤٥٦٧']) m.meet(raw, 'SY');
    const national = m.mask('991234567', 'SY', 'national');
    expect(national).toHaveLength(9);
    expect(m.mask('0991234567', 'SY', 'display')).toBe(`0${national}`);
    expect(m.mask('+963991234567', 'SY', 'intl')).toBe(`963${national}`);
    const other = masker();
    other.meet('963991234567', null);
    other.meet('0991234567', 'SY');
    expect(other.mask('963991234567', null, 'intl')).toBe(`963${other.mask('0991234567', 'SY', 'national')}`);
  });

  it('never returns a real number, keeps the length, and respects the country rule', () => {
    const m = masker();
    const reals: [string, string][] = [['0991234567', 'SY'], ['0791234567', 'JO'], ['0991234568', 'SY'], ['0771234567', 'JO'], ['011 2345678', 'SY'], ['0501234567', 'AE']];
    for (const [raw, country] of reals) m.meet(raw, country);
    for (const [raw, country] of reals) {
      const fake = m.mask(raw, country, 'national');
      const real = raw.replace(/\D/g, '').replace(/^0/, '');
      expect(fake).not.toBe(real);
      expect(m.originals.has(fake)).toBe(false);
      expect(fake).toHaveLength(real.length);
      expect(ruleFor(country)!.national.test(fake), `${raw} → ${fake}`).toBe(true);
    }
  });

  it('survives numbers that follow no rule: foreign, junk, no digits', () => {
    const m = masker();
    const odd = ['+905321234567', '1234567', '+962791234567', 'no digits'];
    for (const raw of odd) m.meet(raw, 'SY');
    for (const raw of odd.slice(0, 3)) {
      const fake = m.mask(raw, 'SY', 'display');
      expect(fake).toMatch(/^\d+$/);
      expect(fake).not.toContain(raw.replace(/\D/g, '').slice(-7));
    }
    expect(m.mask('no digits', 'SY', 'display')).toMatch(/^0\d{8}$/);
    expect(m.mask('', 'SY', 'display')).toBe('');
  });

  it('never makes a fake that is any OTHER real number, even among many (the unique keys hold)', () => {
    const m = masker();
    const reals: string[] = [];
    for (let i = 0; i < 4000; i++) reals.push(`0991${String(100000 + i * 7).slice(-6)}0`.slice(0, 10));
    for (const r of reals) m.meet(r, 'SY');
    const fakes = new Set<string>();
    for (const r of reals) {
      const fake = m.mask(r, 'SY', 'national');
      expect(m.originals.has(fake)).toBe(false);
      fakes.add(fake);
    }
    expect(fakes.size).toBe(new Set(reals.map((r) => r.slice(1))).size);
  });

  it('two spellings of one number in one column get two different fakes (a unique key can sit on the column)', () => {
    const m = masker();
    m.meet('0991234567', 'SY');
    m.meet('991234567', 'SY');
    const a = m.mask('0991234567', 'SY', 'national');
    const b = m.mask('991234567', 'SY', 'national');
    expect(a).not.toBe(b);
    expect(m.mask('0991234567', 'SY', 'national')).toBe(a);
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

describe('stripSealed', () => {
  it('removes keys, sealed values and endpoints at any depth, and leaves the rest', () => {
    const settings = {
      shipping: { defaultFee: 3 },
      ai: { apiKeyEncrypted: 'x', keys: { OPENROUTER: { enc: 'y' } }, compat: { baseUrl: 'https://a.example' }, localBaseUrl: 'http://b', model: 'm', list: [{ token: 't', keep: 1 }] },
    };
    expect(stripSealed(settings)).toBe(true);
    expect(settings).toEqual({ shipping: { defaultFee: 3 }, ai: { compat: {}, model: 'm', list: [{ keep: 1 }] } });
    expect(stripSealed(settings)).toBe(false);
    expect(JSON.stringify(settings)).not.toMatch(/"enc"|apiKey|baseUrl|token/i);
    const other = { limit: 5, hookUrl: 'https://x', botToken: 't', chatId: '1', nested: { Authorization: 'a', keep: true } };
    expect(stripSealed(other)).toBe(true);
    expect(other).toEqual({ limit: 5, nested: { keep: true } });
  });
});

// ───────────────────────── the schema guard ─────────────────────────

/**
 * Every column whose NAME looks personal, secret or free-text must be decided here: HANDLED (the neutraliser rewrites or clears it),
 * or REVIEWED — a column, or a whole model with `Model.*`, left alone with the reason. A column added to the schema tomorrow that
 * looks like one of them fails this test until someone decides.
 */
const HANDLED = new Set([
  // phones, names, addresses of customers
  'Customer.fullName', 'Customer.phone', 'Customer.rawPhone', 'Customer.altPhone', 'Customer.address', 'Customer.notes',
  'Order.deliveryAddress', 'Order.deliveryArea', 'Order.ccSender', 'Order.internalNotes', 'Order.customerNotes', 'Order.deliveryNote', 'Order.shippingNote',
  'Order.shipHoldReason', 'Order.rejectionNote', 'Order.signatureNote', 'Order.postponePreferredTime', 'Order.deliveryFeeOverrideReason', 'Order.conversationRef',
  'Order.landingUrl', 'Order.deliveryFailureReason', 'Order.returnReason', 'Order.clientUserAgent', 'Order.psidEnc', 'Order.ctwaClidEnc', 'Order.fbcEnc', 'Order.fbpEnc',
  'WhatsAppConversation.customerPhone', 'WhatsAppConversation.customerName', 'WhatsAppConversation.lastMessagePreview', 'WhatsAppConversationNote.body',
  'WhatsAppMessage.senderPhone', 'WhatsAppMessage.recipientPhone', 'WhatsAppMessage.text', 'WhatsAppMessage.meta', 'WhatsAppMessage.mediaId', 'WhatsAppMessage.mediaKey',
  'WhatsAppMessage.fileName', 'WhatsAppMessage.mimeType', 'WhatsAppMessage.mediaSha256', 'WhatsAppMessage.statusError', 'WhatsAppMessage.replyToExternalId',
  'WhatsAppMessage.reactionToExternalId', 'WhatsAppMessage.latitude', 'WhatsAppMessage.longitude',
  'TelegramMessage.senderUserId', 'TelegramMessage.senderUsername', 'TelegramMessage.senderName', 'TelegramMessage.text', 'TelegramMessage.internalError',
  'StatementLine.receiverName', 'StatementLine.receiverPhone', 'StatementLine.receiverAddress', 'StatementLine.receiverCity', 'StatementLine.receiverArea', 'StatementLine.rawRow',
  'CustomerBlock.phone', 'CustomerBlock.name', 'CustomerBlock.reason', 'CustomerBlock.releaseReason',
  'AbandonedCart.customerName', 'AbandonedCart.phone', 'AbandonedCart.phoneNormalized', 'AbandonedCart.landingPageUrl', 'AbandonedCartActivity.note', 'AbandonedCartActivity.metadata',
  'Lead.fullName', 'Lead.phone', 'Lead.phoneKey', 'Lead.pageUrl', 'Lead.city',
  'LandingChatThread.customerName', 'LandingChatThread.customerPhone', 'LandingChatThread.lastMessagePreview', 'LandingChatThread.pageUrl',
  'LandingChatMessage.text', 'LandingChatMessage.authorName', 'AuditLog.ipAddress', 'AuditLog.previousData', 'AuditLog.newData',
  'OrderNote.body', 'OrderContactAttempt.note', 'CallLog.notes', 'OrderStatusLog.note', 'OrderIssue.note', 'OrderIssue.reason', 'ReturnReceipt.note',
  'OrderChangeRequest.changes', 'OrderChangeRequest.reason', 'OrderChangeRequest.cancelReason', 'OrderChangeRequest.decisionNote',
  'DeliveryAttempt.note', 'DeliveryAttempt.failureReason', 'FinancialTransaction.note', 'ShippingBatch.notes', 'SettlementMatch.note', 'SettlementMatch.resolutionNote',
  'StatementReceipt.note', 'OrderClaimHistory.reason', 'OrderClaimHistory.metadata', 'OrderActivity.metadata', 'OrderPieceCorrection.note',
  'PieceChangeRequest.reason', 'PieceChangeRequest.decisionNote', 'ProductReview.text', 'ProductReview.firstName', 'ProductReview.city', 'ProductReview.proofImage',
  'Notification.title', 'Notification.message', 'Notification.link', 'AiDailySummary.summaryText', 'AiDailySummary.observations', 'AiDailySummary.risks',
  'AiDailySummary.recommendations', 'AiDistributionDecision.reason', 'IdempotencyRecord.response', 'ClientError.message', 'ClientError.stack',
  'JobRun.detail', 'JobRun.error', 'ConfirmationEodReport.payload',
  // secrets, endpoints, switches
  'TrackingPixel.capiToken', 'TrackingPixel.capiTokenHint', 'User.resetToken', 'DeliveryProvider.apiCredentials', 'DeliveryProvider.webhookSecretHash',
  'WhatsAppConnection.accessTokenEncrypted', 'WhatsAppConnection.lastError', 'WhatsAppBotSettings.apiKeyEncrypted', 'WhatsAppBotSettings.apiKeyHint', 'WhatsAppBotSettings.baseUrl',
  'App.webhookUrl', 'App.secret', 'AdAccount.tokenEncrypted', 'AdAccount.tokenHint', 'AdAccount.lastError', 'AppInstall.config', 'AppDelivery.payload', 'AppDelivery.url',
  'AppDelivery.error', 'ConversionDelivery.lastError', 'IntegrationSecret.valueEncrypted', 'IntegrationSecret.hint', 'SystemSetting.value', 'Company.settings',
  'LandingPage.metaPixelId', 'WhatsAppMessage.externalMessageId',
]);
const REVIEWED: Record<string, string> = {
  'User.*': 'staff, not customers: they keep logging in with their own accounts (email, phone, password hash, second factor); the app sends no email',
  'Passkey.*': 'staff passkeys; public ids, useless without the device',
  'SystemToken.tokenHash': 'a hash; the token is revoked in the same run',
  'CallHelperDevice.*': 'hashes and a sealed key of a device that is revoked in the same run',
  'DeliveryProvider.*': 'the courier company\'s own business contact (phone, email, address, notes); no customer',
  'WhatsAppConnection.*': 'the shop\'s own number and Meta ids; with no token it calls nothing',
  'TelegramSource.*': 'the shop\'s own groups; switched off',
  'TelegramMessage.chatId': 'the shop\'s own group id',
  'Store.*': 'the shop\'s own contact numbers and settings text',
  'ProductVerifyPage.*': 'the shop\'s own number and page text',
  'OrderContactAttempt.contactMethod': 'a kind (CALL, WHATSAPP), not a person',
  'Customer.city': 'a city name from a short list, no street; the address itself is cleared',
  'AbandonedCart.city': 'a city name, no street',
  'ProductImage.url': 'the shop\'s own product picture',
  'ProductReview.hiddenReason': 'a moderator\'s word, staff text',
  'Order.rejectionReason': 'a code from a fixed list (PRICE_TOO_HIGH…), not text',
  'Order.followUpReason': 'a code from a fixed list, not text',
  'WhatsAppConversation.botPausedReason': 'a code from a fixed list',
  'WhatsAppBotSettings.productNotes': 'the owner\'s own facts per product, no customer',
  'TelegramMessage.reviewReason': 'a code from a fixed list',
  'StockTransferLine.zeroCostReason': 'staff stock text, no customer',
  'CommissionEntry.reversalReason': 'staff money text, no customer',
  'UserSession.*': 'staff browser sessions: user agent and revoke reason; no customer',
  'ConfirmationRule.payload': 'the rule\'s own settings, no customer',
  'TwoFactorRecoveryCode.codeHash': 'a hash of a staff code',
  'CourierStatement.fileHash': 'a file hash',
  'StatementReceipt.proofHash': 'a file hash',
  'IdempotencyRecord.requestHash': 'a request hash',
  'CallHelperPairCode.codeHash': 'a hash; the device is revoked in the same run',
  'ErpOutbox.payload': 'the facts the ERP reads: ids, store and product names, counts; no customer by construction (src/lib/erp/pii-guard.ts)',
  'ErpOutboxPending.payload': 'the same facts, staged for numbering (S26a) and deleted by the sequencer when moved to erp_outbox; no customer by construction (src/lib/erp/pii-guard.ts)',
  'App.*': 'the app registry: the shop\'s integrations; webhook address and secret are cleared above',
};
/** Models whose free text is the business's own (products, money, stock, staff) — not customer data. */
const BUSINESS_MODELS = new Set([
  'Product', 'ProductVariant', 'ProductionBatch', 'StockOpeningCount', 'WarehousePlacement', 'InventoryMovement', 'VariantStockMovement', 'StockTransfer', 'StockExit',
  'StockCount', 'StockCountLine', 'Expense', 'Wallet', 'WalletMovement', 'WalletOpeningCount', 'WalletTransfer', 'PartnerWithdrawal', 'Penalty', 'Payslip',
  'CommissionPayout', 'AttendanceMark', 'Campaign', 'AuthenticityCode', 'StorePage', 'Warehouse', 'Category', 'Country', 'Region', 'Partner', 'Offer',
  'ProductPair', 'Role',
]);
const PERSONAL = /phone|address|fullname|receiver|recipient|email|whatsapp|contact|street|landmark|mobile|sender|chatid|customername|waid|^city$|area$|latitude|longitude|url$|useragent/i;
const SECRET = /token|secret|credential|apikey|password|webhookurl|signingkey|privatekey|authkey|passhash|pushsub|endpoint|p256dh|enc$|encrypted|hint$|hash$|^config$|^settings$/i;
const FREE_TEXT = /^(notes?|body|text|message|reason|comment|caption|summary\w*|observations|risks|recommendations|payload|metadata|response|preview|changes|title|stack|detail|error|lasterror|meta|rawrow|\w*note|\w*reason|\w*notes|lastmessagepreview|statuserror|internalerror)$/i;

interface Col { model: string; field: string; type: string }
function columns(): Col[] {
  const out: Col[] = [];
  let model = '';
  for (const line of readFileSync(join(ROOT, 'prisma', 'schema.prisma'), 'utf8').split('\n')) {
    const m = line.match(/^model (\w+) \{/);
    if (m) model = m[1];
    else if (/^\}/.test(line)) model = '';
    else if (model) {
      const f = line.match(/^  (\w+)\s+(String|Json|Float)\b/);
      if (f) out.push({ model, field: f[1], type: f[2] });
    }
  }
  return out;
}

describe('the schema guard', () => {
  const all = columns();
  const looks = all.filter((c) => PERSONAL.test(c.field) || SECRET.test(c.field) || FREE_TEXT.test(c.field)).map((c) => `${c.model}.${c.field}`);
  const decided = (k: string) => HANDLED.has(k) || k in REVIEWED || `${k.split('.')[0]}.*` in REVIEWED || BUSINESS_MODELS.has(k.split('.')[0]);

  it('reads the real schema', () => {
    expect(all.length).toBeGreaterThan(900);
    expect(looks).toContain('Customer.phone');
    expect(looks).toContain('OrderChangeRequest.changes');
    expect(looks).toContain('Notification.message');
  });

  it('every personal-, secret- or free-text-looking column is handled or reviewed', () => {
    const undecided = looks.filter((k) => !decided(k));
    expect(undecided, 'a new column that looks personal, secret or free text: handle it in neutralise-test-copy.ts, or review it here with a reason').toEqual([]);
  });

  it('the lists name no column that is gone, and nothing is both handled and reviewed', () => {
    const exists = new Set(all.map((c) => `${c.model}.${c.field}`));
    const models = new Set(all.map((c) => c.model));
    expect([...HANDLED].filter((k) => !exists.has(k))).toEqual([]);
    expect(Object.keys(REVIEWED).filter((k) => (k.endsWith('.*') ? !models.has(k.slice(0, -2)) : !exists.has(k)))).toEqual([]);
    expect([...BUSINESS_MODELS].filter((m) => !models.has(m))).toEqual([]);
    expect(Object.keys(REVIEWED).filter((k) => HANDLED.has(k))).toEqual([]);
  });

  it('every handled column is written by the script, inside the statement for ITS table', () => {
    const tableOf = new Map<string, string>();
    let model = '';
    for (const line of readFileSync(join(ROOT, 'prisma', 'schema.prisma'), 'utf8').split('\n')) {
      const m = line.match(/^model (\w+) \{/);
      if (m) { model = m[1]; tableOf.set(model, model); }
      const t = line.match(/^\s+@@map\("(\w+)"\)/);
      if (t && model) tableOf.set(model, t[1]);
    }
    // each `done(...)` / `out.push(...)` statement is one chunk; a column counts only inside a chunk that writes its own model's table
    const chunks = CODE.split(/\bdone\(/).slice(1);
    const special = new Set(['SystemSetting.value', 'Company.settings', 'IntegrationSecret.valueEncrypted', 'IntegrationSecret.hint', 'WhatsAppMessage.externalMessageId']);
    const missing = [...HANDLED].filter((k) => {
      if (special.has(k)) return false;
      const [mdl, field] = k.split('.');
      const client = mdl.replace(/^./, (c) => c.toLowerCase());
      const inApi = chunks.some((c) => c.includes(`tx.${client}.updateMany(`) && new RegExp(`\\b${field}\\b`).test(c));
      const table = tableOf.get(mdl)!;
      const inTargets = new RegExp(`table: '${table}', column: '${field}'`).test(CODE);
      return !(inApi || inTargets);
    });
    expect(missing).toEqual([]);
    // the specials are really in the script
    expect(CODE).toMatch(/UPDATE whatsapp_messages SET "externalMessageId"/);
    expect(CODE).toMatch(/tx\.systemSetting\.update\(/);
    expect(CODE).toMatch(/tx\.company\.update\(/);
  });
});

// ───────────────────────── on a scratch PostgreSQL ─────────────────────────

const URL_ = process.env.NEUTRALISE_TEST_DATABASE_URL;
const scratch = (() => {
  if (!URL_) return false;
  const u = new URL(URL_);
  const name = decodeURIComponent(u.pathname.slice(1));
  return ['localhost', '127.0.0.1'].includes(u.hostname) && name.startsWith('scratch_') && /(^|[_-])test($|[_-])/i.test(name);
})();
if (URL_ && !scratch) throw new Error('NEUTRALISE_TEST_DATABASE_URL must be on localhost with a database named scratch_*_test*');

describe.skipIf(!scratch)('on a restored copy', () => {
  const db = new PrismaClient({ datasourceUrl: URL_ });
  const tag = randomUUID().slice(0, 8);
  // Stand-in personal values; the test proves none of them survives anywhere in the database.
  const REAL = {
    name: `اسم-حقيقي-${tag}`,
    name2: `اسم-ثاني-${tag}`,
    phone: '0991234567',
    phone2: '0791234567',
    wa: '963991234567',
    address: `شارع-حقيقي-${tag}`,
    note: `ملاحظة-زبون-${tag}`,
    chat: `نص-محادثة-${tag}`,
    secret: `secret-${tag}`,
    host: `https://api-${tag}.example.invalid`,
  };
  const ids = {} as Record<string, string>;
  const env = { TEST_COPY: 'yes', DATABASE_URL: URL_ };
  const BULK = 1300;
  const WAMID = `wamid.${Buffer.from(`963991234567-${tag}`).toString('base64')}`;

  beforeAll(async () => {
    await db.$executeRawUnsafe('CREATE TABLE IF NOT EXISTS "_test_copy" ()');
    const company = await db.company.create({
      data: {
        name: `S22-${tag}`,
        settings: JSON.stringify({ shipping: { defaultFee: 3 }, ai: { apiKeyEncrypted: REAL.secret, keys: { OPENROUTER: { enc: REAL.secret } }, compat: { baseUrl: REAL.host }, model: 'm' } }),
      },
    });
    await db.systemSetting.create({ data: { key: `ai`, value: JSON.stringify({ keys: { ANTHROPIC: { enc: REAL.secret } }, compat: { baseUrl: REAL.host } }) } }).catch(async () => {
      await db.systemSetting.update({ where: { key: 'ai' }, data: { value: JSON.stringify({ keys: { ANTHROPIC: { enc: REAL.secret } }, compat: { baseUrl: REAL.host } }) } });
    });
    await db.systemSetting.upsert({ where: { key: `other-${tag}` }, create: { key: `other-${tag}`, value: JSON.stringify({ limit: 5, hookUrl: REAL.host, nested: { botToken: REAL.secret, keep: 1 } }) }, update: {} });
    const country = await db.country.create({ data: { companyId: company.id, code: 'SY', name: 'سوريا', currencyCode: 'SYP' } });
    const region = await db.region.create({ data: { countryId: country.id, name: 'منطقة' } });
    const store = await db.store.create({ data: { companyId: company.id, countryId: country.id, name: `متجر ${tag}`, slug: `s22-${tag}` } });
    const product = await db.product.create({ data: { companyId: company.id, storeId: store.id, name: 'منتج', sku: `S22-${tag}`, basePrice: 20, status: 'ACTIVE' } });
    const user = await db.user.create({ data: { companyId: company.id, name: 'موظف', email: `staff-${tag}@example.test`, passwordHash: 'x', resetToken: REAL.secret, totpSecretEnc: REAL.secret, totpEnabledAt: new Date() } });
    const customer = await db.customer.create({
      data: { companyId: company.id, storeId: store.id, fullName: REAL.name, phone: '991234567', rawPhone: REAL.phone, altPhone: REAL.phone2, address: REAL.address, city: 'دمشق', country: 'SY', notes: REAL.note, totalOrders: 1 },
    });
    const customer2 = await db.customer.create({
      data: { companyId: company.id, storeId: store.id, fullName: REAL.name2, phone: '791234567', rawPhone: REAL.phone2, address: REAL.address, city: 'عمّان', country: 'JO', totalOrders: 0 },
    });
    // Many customers of one store with real numbers close to each other: no fake may land on one of them, and the unique key must hold.
    await db.customer.createMany({
      data: Array.from({ length: BULK }, (_, i) => ({
        companyId: company.id, storeId: store.id, fullName: `${REAL.name}-${i}`, phone: `9${String(30000000 + i * 13).padStart(8, '0')}`,
        rawPhone: `09${String(30000000 + i * 13).padStart(8, '0')}`, address: REAL.address, city: 'دمشق', country: 'SY',
      })),
    });
    await db.lead.create({ data: { companyId: company.id, storeId: store.id, externalId: `L2-${tag}`, fullName: REAL.name2, phone: '12', phoneKey: '12', productId: product.id } });
    await db.lead.create({ data: { companyId: company.id, storeId: store.id, externalId: `L3-${tag}`, fullName: REAL.name2, phone: '+905321234567', phoneKey: '905321234567', productId: product.id } });
    await db.auditLog.create({ data: { companyId: company.id, action: 'UPDATE', entity: 'Customer', entityId: customer.id, previousData: JSON.stringify({ fullName: REAL.name }), newData: JSON.stringify({ phone: REAL.phone }), ipAddress: '203.0.113.7' } });
    const order = await db.order.create({
      data: {
        companyId: company.id, countryId: country.id, storeId: store.id, orderNumber: `S22-${tag}`, merchantRef: `S22-${tag}`, regionId: region.id, customerId: customer.id,
        productId: product.id, quantity: 1, sellingPrice: 20, shippingCost: 0, totalAmount: 20, currency: 'USD', estimatedCostOfGoods: 5, source: 'Manual',
        deliveryAddress: REAL.address, internalNotes: REAL.note, customerNotes: REAL.note, deliveryNote: REAL.note, ccSender: REAL.phone, landingUrl: `https://x.example/?p=${REAL.phone}`,
      },
    });
    await db.orderNote.create({ data: { companyId: company.id, orderId: order.id, body: REAL.note } });
    await db.orderChangeRequest.create({
      data: { companyId: company.id, orderId: order.id, requestedById: user.id, requestedRole: 'MODERATOR', reason: REAL.note, changes: { customerName: REAL.name, customerPhone: REAL.phone, customerAddress: REAL.address } },
    });
    await db.notification.create({ data: { companyId: company.id, title: REAL.name, message: `${REAL.name} ${REAL.phone}`, type: 'INFO', link: `/x?p=${REAL.phone}` } });
    await db.lead.create({ data: { companyId: company.id, storeId: store.id, externalId: `L-${tag}`, fullName: REAL.name, phone: REAL.phone, phoneKey: '991234567', productId: product.id, pageUrl: `https://x.example/?p=${REAL.phone}` } });
    await db.abandonedCart.create({
      data: { companyId: company.id, externalId: `C-${tag}`, customerName: REAL.name, phone: REAL.phone, phoneNormalized: '991234567', country: 'SY', firstSeenAt: new Date(), lastSeenAt: new Date() },
    });
    await db.customerBlock.create({ data: { companyId: company.id, phone: '991234567', name: REAL.name, reason: REAL.note, blockedById: user.id } });
    const conn = await db.whatsAppConnection.create({ data: { companyId: company.id, wabaId: `w-${tag}`, phoneNumberId: `p-${tag}`, status: 'CONNECTED', accessTokenEncrypted: REAL.secret } });
    const conv = await db.whatsAppConversation.create({ data: { companyId: company.id, connectionId: conn.id, customerPhone: REAL.wa, customerName: REAL.name, lastMessagePreview: REAL.chat } });
    await db.whatsAppConversationNote.create({ data: { companyId: company.id, conversationId: conv.id, body: REAL.note, authorId: user.id } });
    await db.whatsAppMessage.create({
      data: { companyId: company.id, conversationId: conv.id, connectionId: conn.id, externalMessageId: WAMID, direction: 'IN', text: REAL.chat, senderPhone: REAL.wa, recipientPhone: `p-${tag}`, latitude: 33.5, longitude: 36.3, meta: { name: REAL.name } },
    });
    await db.whatsAppBotSettings.create({ data: { companyId: company.id, enabled: true, apiKeyEncrypted: REAL.secret, apiKeyHint: '1234' } });
    await db.telegramSource.create({ data: { companyId: company.id, chatId: `-100${tag}`, chatType: 'group', isActive: true } });
    await db.integrationSecret.create({ data: { key: `k-${tag}`, valueEncrypted: REAL.secret, hint: '1234' } });
    const app = await db.app.create({ data: { companyId: company.id, code: `a-${tag}`, name: 'تطبيق', webhookUrl: REAL.host, secret: REAL.secret } });
    const install = await db.appInstall.create({ data: { companyId: company.id, appCode: app.code, appId: app.id, enabled: true, config: REAL.secret } });
    await db.appDelivery.create({ data: { companyId: company.id, installId: install.id, event: 'order.created', payload: JSON.stringify({ phone: REAL.phone }), url: REAL.host, status: 'PENDING' } });
    await db.appDelivery.create({ data: { companyId: company.id, installId: install.id, event: 'order.done', payload: JSON.stringify({ name: REAL.name }), url: REAL.host, status: 'OK' } });
    await db.deliveryProvider.create({
      data: { companyId: company.id, name: 'شركة توصيل', code: `dp-${tag}`, apiEnabled: true, apiBaseUrl: REAL.host, apiCredentials: REAL.secret, webhookSecretHash: `wh-${tag}` },
    });
    await db.deliveryProvider.create({ data: { companyId: company.id, name: 'مندوب', code: `ag-${tag}`, kind: 'AGENT', phone: REAL.phone2, email: `agent-${tag}@example.test` } });
    await db.trackingPixel.create({ data: { companyId: company.id, platform: 'META', name: 'بكسل', pixelId: `${Date.now()}`.slice(-10), enabled: true, capiToken: REAL.secret, capiTokenHint: '1234' } });
    await db.adAccount.create({ data: { companyId: company.id, storeId: store.id, accountId: `act-${tag}`, tokenEncrypted: REAL.secret, tokenHint: '1234', status: 'CONNECTED' } });
    await db.systemToken.create({ data: { companyId: company.id, name: `t-${tag}`, system: 'workspace', tokenHash: `h-${tag}`, prefix: 'zk_' } });
    Object.assign(ids, { company: company.id, customer: customer.id, customer2: customer2.id, order: order.id, user: user.id, store: store.id });
  });

  afterAll(async () => {
    await db.$executeRawUnsafe('CREATE TABLE IF NOT EXISTS "_test_copy" ()');
    await db.$disconnect();
  });

  /** Every text, varchar, json and jsonb column of the database, searched for every real value the fixture planted. */
  async function leftovers(): Promise<string[]> {
    const cols = await db.$queryRaw<{ table_name: string; column_name: string }[]>`
      SELECT table_name, column_name FROM information_schema.columns
      WHERE table_schema = 'public' AND data_type IN ('text', 'character varying', 'json', 'jsonb') AND table_name NOT IN ('_prisma_migrations', '_test_copy')`;
    const needles = [Buffer.from(`963991234567-${tag}`).toString('base64'), REAL.name, REAL.name2, REAL.address, REAL.note, REAL.chat, REAL.secret, REAL.host, '991234567', '791234567', REAL.wa];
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
  const snapshot = async () => ({
    names: (await db.customer.findMany({ where: { companyId: ids.company }, select: { fullName: true }, orderBy: { id: 'asc' }, take: 5 })).map((c) => c.fullName),
    secrets: await db.integrationSecret.count(),
  });

  it('refuses without the marker table, on another database than the URL names, and on a URL that is not a test copy — and changes nothing', async () => {
    // The control: before the run the search DOES find the planted values (so an empty answer later means something).
    expect((await leftovers()).length).toBeGreaterThan(15);
    const before = await snapshot();
    // 1. the marker
    await db.$executeRawUnsafe('DROP TABLE "_test_copy"');
    await expect(run(env, db)).rejects.toThrow(/marker table/);
    await db.$executeRawUnsafe('CREATE TABLE "_test_copy" ()');
    // 2. the connection reached another database than the URL says
    await expect(run({ TEST_COPY: 'yes', DATABASE_URL: URL_!.replace(/scratch_\w+/, 'other_test') }, db)).rejects.toThrow(/reached "scratch_/);
    // 3. the URL itself
    await expect(run({ TEST_COPY: 'yes', DATABASE_URL: URL_!.replace(/scratch_\w+/, 'scratch_latest') }, db)).rejects.toThrow(NotATestCopy);
    await expect(run({ DATABASE_URL: URL_ }, db)).rejects.toThrow(NotATestCopy);
    expect(await snapshot()).toEqual(before);
  });

  it('after the run no row can call out', async () => {
    const report = await run(env, db);
    expect(report.counts.length).toBeGreaterThan(40);
    expect(await db.appInstall.count({ where: { OR: [{ enabled: true }, { config: { not: null } }] } })).toBe(0);
    expect(await db.app.count({ where: { OR: [{ status: { not: 'DISABLED' } }, { webhookUrl: { not: null } }, { secret: { not: null } }] } })).toBe(0);
    expect(await db.integrationSecret.count()).toBe(0);
    expect(await db.systemSetting.count({ where: { key: 'ai' } })).toBe(0);
    expect(JSON.parse((await db.systemSetting.findUniqueOrThrow({ where: { key: `other-${tag}` } })).value)).toEqual({ limit: 5, nested: { keep: 1 } });
    expect(await db.user.count({ where: { OR: [{ totpSecretEnc: { not: null } }, { totpEnabledAt: { not: null } }] } })).toBe(0);
    const agent = await db.deliveryProvider.findFirstOrThrow({ where: { code: `ag-${tag}` } });
    expect([agent.phone, agent.email]).toEqual([null, null]);
    expect(await db.deliveryProvider.count({ where: { apiBaseUrl: { not: null } } })).toBe(0);
    expect(await db.auditLog.count({ where: { companyId: ids.company, OR: [{ previousData: { not: null } }, { newData: { not: null } }, { ipAddress: { not: null } }] } })).toBe(0);
    // the audit log is append-only again after the run: the trigger is back on
    await expect(db.auditLog.updateMany({ where: { companyId: ids.company }, data: { action: 'X' } })).rejects.toThrow(/append-only/);
    const msg0 = await db.whatsAppMessage.findFirstOrThrow({ where: { companyId: ids.company } });
    expect(msg0.externalMessageId).toMatch(/^wamid\.[0-9a-f]{32}$/);
    const settings = JSON.parse((await db.company.findUniqueOrThrow({ where: { id: ids.company } })).settings!);
    expect(settings).toEqual({ shipping: { defaultFee: 3 }, ai: { compat: {}, model: 'm' } });
    expect(await db.deliveryProvider.count({ where: { OR: [{ apiEnabled: true }, { apiCredentials: { not: null } }, { webhookSecretHash: { not: null } }] } })).toBe(0);
    expect(await db.adAccount.count({ where: { OR: [{ status: { not: 'MANUAL' } }, { tokenEncrypted: { not: null } }] } })).toBe(0);
    expect(await db.trackingPixel.count({ where: { OR: [{ enabled: true }, { capiToken: { not: null } }] } })).toBe(0);
    expect(await db.whatsAppConnection.count({ where: { OR: [{ status: { not: 'DISCONNECTED' } }, { accessTokenEncrypted: { not: null } }] } })).toBe(0);
    expect(await db.whatsAppBotSettings.count({ where: { OR: [{ enabled: true }, { apiKeyEncrypted: { not: null } }] } })).toBe(0);
    expect(await db.telegramSource.count({ where: { isActive: true } })).toBe(0);
    expect(await db.systemToken.count({ where: { revokedAt: null } })).toBe(0);
    expect(await db.user.count({ where: { resetToken: { not: null } } })).toBe(0);
    expect(await db.appDelivery.count({ where: { status: 'PENDING' } })).toBe(0);
    expect(await db.appDelivery.count({ where: { payload: { not: '{}' } } })).toBe(0);
    expect(await db.appDelivery.count({ where: { url: { not: 'about:blank' } } })).toBe(0);
  });

  it('no customer is left: names, phones in every shape, addresses, notes, chats, change requests', async () => {
    const [a, b] = await Promise.all([ids.customer, ids.customer2].map((id) => db.customer.findUniqueOrThrow({ where: { id } })));
    expect(a.fullName).toMatch(/^زبون \d+$/);
    expect(b.fullName).toMatch(/^زبون \d+$/);
    expect(a.fullName).not.toBe(b.fullName);
    expect(a.phone).not.toBe('991234567');
    expect(a.phone).toHaveLength(9);
    expect(ruleFor('SY')!.national.test(a.phone)).toBe(true);
    expect(ruleFor('JO')!.national.test(b.phone)).toBe(true);
    expect(a.rawPhone).toBe(`0${a.phone}`);
    expect([a.address, a.notes, a.altPhone]).toEqual(['', null, null]);
    // junk and foreign numbers: gone, not crashing
    const leads = await db.lead.findMany({ where: { companyId: ids.company, externalId: { in: [`L2-${tag}`, `L3-${tag}`] } }, orderBy: { externalId: 'asc' } });
    expect(leads).toHaveLength(2);
    for (const l of leads) expect([l.phone, l.phoneKey].join('|')).not.toMatch(/\|12$|905321234567/);
    // the same real number became the same fake one in the other tables and shapes
    expect((await db.lead.findFirstOrThrow({ where: { companyId: ids.company }, select: { phoneKey: true } })).phoneKey).toBe(a.phone);
    expect((await db.abandonedCart.findFirstOrThrow({ where: { companyId: ids.company }, select: { phoneNormalized: true } })).phoneNormalized).toBe(a.phone);
    expect((await db.customerBlock.findFirstOrThrow({ where: { companyId: ids.company } })).phone).toBe(a.phone);
    expect((await db.whatsAppConversation.findFirstOrThrow({ where: { companyId: ids.company } })).customerPhone).toBe(`963${a.phone}`);
    const msg = await db.whatsAppMessage.findFirstOrThrow({ where: { companyId: ids.company } });
    expect([msg.senderPhone, msg.text, msg.latitude, msg.longitude, msg.meta]).toEqual([`963${a.phone}`, '—', null, null, null]);
    // «ملاحظات داخلية» on a WhatsApp conversation: what the staff wrote about the customer is gone, the row stays.
    expect((await db.whatsAppConversationNote.findFirstOrThrow({ where: { companyId: ids.company } })).body).toBe(NEUTRAL_TEXT);
    const order = await db.order.findUniqueOrThrow({ where: { id: ids.order } });
    expect([order.deliveryAddress, order.internalNotes, order.customerNotes, order.deliveryNote, order.ccSender, order.landingUrl]).toEqual([null, null, null, null, null, null]);
    expect((await db.orderChangeRequest.findFirstOrThrow({ where: { companyId: ids.company } })).changes).toEqual({});
    expect((await db.notification.findFirstOrThrow({ where: { companyId: ids.company } })).message).toBe('—');
  });

  it('a thousand customers of one store: every fake distinct, none a real number, the unique key holds', async () => {
    const rows = await db.customer.findMany({ where: { companyId: ids.company, storeId: ids.store }, select: { phone: true, fullName: true } });
    expect(rows.length).toBe(BULK + 2);
    expect(new Set(rows.map((r) => r.phone)).size).toBe(rows.length);
    const reals = new Set(Array.from({ length: BULK }, (_, i) => `9${String(30000000 + i * 13).padStart(8, '0')}`).concat(['991234567', '791234567']));
    expect(rows.filter((r) => reals.has(r.phone))).toEqual([]);
    expect(rows.every((r) => /^زبون \d+$/.test(r.fullName))).toBe(true);
  });

  it('and not one real value is left in ANY text or json column of the database', async () => {
    expect(await leftovers()).toEqual([]);
  });

  it('is safe to run twice', async () => {
    await expect(run(env, db)).resolves.toBeDefined();
    expect((await db.customer.findUniqueOrThrow({ where: { id: ids.customer } })).fullName).toMatch(/^زبون \d+$/);
  });

  it('stops and changes nothing when a real number would be left behind', async () => {
    // A trigger that puts the old phone back makes every masked customer a leftover: the check must see it and the run must roll back.
    await db.$executeRawUnsafe('UPDATE customers SET phone = $1 WHERE id = $2', '991234567', ids.customer);
    await db.customer.update({ where: { id: ids.customer2 }, data: { fullName: REAL.name2, notes: REAL.note } });
    await db.$executeRawUnsafe(`CREATE OR REPLACE FUNCTION _keep_phone() RETURNS trigger AS $$ BEGIN NEW.phone := OLD.phone; RETURN NEW; END $$ LANGUAGE plpgsql`);
    await db.$executeRawUnsafe('CREATE TRIGGER _keep_phone BEFORE UPDATE ON customers FOR EACH ROW EXECUTE FUNCTION _keep_phone()');
    try {
      await expect(run(env, db)).rejects.toThrow(/real phone number/);
      expect((await db.customer.findUniqueOrThrow({ where: { id: ids.customer } })).phone).toBe('991234567');
      // everything else the run had already rewritten is back too — the real values are still here, so nothing was half-done
      const c2 = await db.customer.findUniqueOrThrow({ where: { id: ids.customer2 } });
      expect([c2.fullName, c2.notes]).toEqual([REAL.name2, REAL.note]);
    } finally {
      await db.$executeRawUnsafe('DROP TRIGGER _keep_phone ON customers');
      await db.$executeRawUnsafe('DROP FUNCTION _keep_phone()');
    }
  });

  it('a transaction that throws after the run leaves the rows as they were', async () => {
    await expect(
      db.$transaction(async (tx) => {
        await neutralise(tx, { expectedDatabase: decodeURIComponent(new URL(URL_!).pathname.slice(1)), salt: 'x' });
        throw new Error('forced');
      }, { timeout: 120_000 })
    ).rejects.toThrow('forced');
    expect((await db.customer.findUniqueOrThrow({ where: { id: ids.customer } })).phone).toBe('991234567');
  });
});
