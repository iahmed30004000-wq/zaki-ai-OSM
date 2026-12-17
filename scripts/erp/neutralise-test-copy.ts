/**
 * THE NEUTRALISER (step S22) — makes a restored COPY of the order system harmless to the outside world and to its customers.
 *
 *   TEST_COPY=yes DATABASE_URL=<the copy> node --import tsx scripts/erp/neutralise-test-copy.ts
 *
 * Run it ONCE on the copy, after the restore and BEFORE the app or the worker starts. Never on production.
 *
 * WHAT IT GUARANTEES — each point is a test (`neutralise-test-copy.test.ts`):
 *   1. A TRIPLE GUARD, all three before a single row changes: (a) `TEST_COPY=yes`; (b) the database name carries the WORD «test»
 *      (`zaki_test`, not `latest`) and the URL carries no parameter that could point the connection elsewhere; (c) the database the
 *      connection really reached says the same name (`current_database()`) and holds the marker table `_test_copy`, which the owner
 *      creates by hand on the copy and production never has. The client is built from the very URL (a) and (b) checked.
 *   2. Nothing in the copy can call out afterwards: every integration switch is off; every stored key, token, secret, webhook address
 *      and AI-provider key (`system_settings`, `companies.settings`, the tables of each integration) is cleared; queued sends are
 *      marked FAILED «test copy». The run ends by checking that no sealed value is left in the two settings tables.
 *   3. No customer is left: names become «زبون <n>»; phones become fake numbers in the number's own country format (the same real
 *      number always becomes the same fake one in every table and every shape, so the copy still hangs together, and a fake is never
 *      a number the copy held — every real number is collected BEFORE the first fake is made); addresses, locations, the free text
 *      people wrote and the chats' texts, the couriers' raw statement rows and the pages' links are cleared. The run then counts the
 *      real numbers still stored in the columns that held phones and, if one is left, throws.
 *   4. ONE transaction: it neutralises the copy completely or changes nothing.
 *   5. Set-based: a handful of statements per table whatever the size (a copy of 100 000 customers takes minutes, not hours), so it
 *      fits the transaction's time limit wherever it runs.
 *   6. A SCHEMA GUARD (in the test) lists every column of `prisma/schema.prisma` whose name looks personal, secret or free-text and
 *      fails the day a new one is added that this file neither handles nor has been told, with a reason, to leave alone.
 *
 * It deletes stored keys and rewrites customer rows: that is the point, and why the guard in (1) is not optional.
 */
import { createHash, randomBytes } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { PrismaClient, Prisma } from '@prisma/client';
import { PHONE_RULES, canonicalPhone, ruleFor, type PhoneRule } from '../../src/lib/phone-rules';

type Tx = Prisma.TransactionClient;

/** The one marker every neutralised text carries, so a person reading the copy knows why a row is empty. */
export const NEUTRAL_TEXT = '—';
export const NEUTRAL_FAILED = 'test copy';
/** The table the owner creates on the copy by hand (`CREATE TABLE _test_copy();`). Production never has it. */
export const MARKER_TABLE = '_test_copy';

// ───────────────────────────── the guard ─────────────────────────────

export class NotATestCopy extends Error {
  constructor(why: string) {
    super(`REFUSED: ${why}. This script rewrites customers and deletes keys; it runs only on a restored COPY (TEST_COPY=yes, a database named with the word «test», and the marker table ${MARKER_TABLE}).`);
  }
}

/** The connection parameters Prisma documents; anything else is refused (keys compared lower-cased). */
const ALLOWED_PARAMS = new Set([
  'schema', 'sslmode', 'sslaccept', 'sslcert', 'sslidentity', 'sslpassword', 'connection_limit', 'pool_timeout', 'connect_timeout',
  'pgbouncer', 'statement_cache_size', 'application_name', 'socket_timeout', 'max_connection_lifetime', 'max_idle_connection_lifetime',
]);

/** The database name of a connection URL, or throws NotATestCopy. Pure. */
export function databaseNameOf(url: string | undefined): string {
  if (!url) throw new NotATestCopy('DATABASE_URL is not set');
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    throw new NotATestCopy('DATABASE_URL cannot be read');
  }
  if (parsed.protocol !== 'postgresql:' && parsed.protocol !== 'postgres:') throw new NotATestCopy('DATABASE_URL is not PostgreSQL');
  if (parsed.hostname.includes(',')) throw new NotATestCopy('DATABASE_URL names more than one host');
  // `?host=` / `?dbname=` can redirect a connection to somewhere the path does not say: only the documented parameters pass.
  for (const key of parsed.searchParams.keys()) {
    if (!ALLOWED_PARAMS.has(key.toLowerCase())) throw new NotATestCopy(`the query parameter "${key}" is not one this script accepts (it could redirect the connection)`);
  }
  let name: string;
  try {
    name = decodeURIComponent(parsed.pathname.replace(/^\//, ''));
  } catch {
    throw new NotATestCopy('DATABASE_URL names a database that cannot be read');
  }
  if (!name || name.includes('/')) throw new NotATestCopy('DATABASE_URL names no single database');
  return name;
}

/** `zaki_test`, `test`, `test-copy` pass; `latest`, `contest`, `zaki_prod_testing` do not. */
export const TEST_WORD = /(^|[_-])test($|[_-])/i;
const PRODUCTION_WORD = /(^|[_-])(prod|production|live|main)($|[_-])/i;

/** Throws unless both halves of the guard hold. Pure: called before any connection is made. */
export function assertTestCopy(env: { TEST_COPY?: string; DATABASE_URL?: string }): string {
  if (env.TEST_COPY !== 'yes') throw new NotATestCopy('TEST_COPY is not "yes"');
  const name = databaseNameOf(env.DATABASE_URL);
  if (!TEST_WORD.test(name)) throw new NotATestCopy(`the database "${name}" is not named with the word «test»`);
  if (PRODUCTION_WORD.test(name)) throw new NotATestCopy(`the database "${name}" also looks like production`);
  return name;
}

/** The part of the guard that needs the database: it IS the database the URL named, and it is marked as the copy. */
export async function assertReallyTheCopy(tx: Tx, expectedDatabase: string): Promise<void> {
  const [{ db }] = await tx.$queryRaw<{ db: string }[]>`SELECT current_database() AS db`;
  if (db !== expectedDatabase) throw new NotATestCopy(`the connection reached "${db}", not "${expectedDatabase}"`);
  if (!TEST_WORD.test(db)) throw new NotATestCopy(`the database "${db}" is not named with the word «test»`);
  const [{ marker }] = await tx.$queryRaw<{ marker: string | null }[]>`SELECT to_regclass(current_schema() || '.' || ${MARKER_TABLE})::text AS marker`;
  if (!marker) throw new NotATestCopy(`the marker table ${MARKER_TABLE} does not exist in "${db}" — create it on the copy: CREATE TABLE ${MARKER_TABLE}();`);
}

// ───────────────────────────── masks ─────────────────────────────

export interface Ident {
  /** The national digits, no leading zero, no dial code: what two spellings of one number have in common. */
  key: string;
  /** The country rule the number follows, or null when it follows none (a legacy or foreign number). */
  rule: PhoneRule | null;
}

/** What a stored phone really is. `country` is the ISO code of its row when the row has one. Null for an empty value. */
export function identify(raw: string | null | undefined, country?: string | null): Ident | null {
  const c = canonicalPhone(raw, country || null);
  if (!c) return null;
  const own = ruleFor(country);
  const rules = Object.values(PHONE_RULES);
  if (own?.national.test(c)) return { key: c, rule: own };
  // A number stored with its dial code («963991234567», a WhatsApp id) or a foreign one in a local store.
  for (const r of rules) {
    if (c.startsWith(r.dialCode) && r.national.test(c.slice(r.dialCode.length))) return { key: c.slice(r.dialCode.length), rule: r };
  }
  if (!own) for (const r of rules) if (r.national.test(c)) return { key: c, rule: r };
  return { key: c, rule: own };
}

export type Shape = 'national' | 'display' | 'intl';

/** Real phones → fake ones of the same country and length. The same real number gets the same fake in every table and shape. */
export class PhoneMasker {
  private readonly byKey = new Map<string, string>();
  private readonly byStored = new Map<string, string>();
  private readonly owner = new Map<string, string>();
  private readonly used = new Set<string>();
  /** Keys of every real number met. Fill it with `meet` for EVERY stored number before the first `mask`: a fake is never one of them. */
  readonly originals = new Set<string>();
  constructor(private readonly salt: string) {}

  meet(raw: string | null | undefined, country?: string | null): void {
    const id = identify(raw, country);
    if (id) this.originals.add(id.key);
  }

  private fake(id: Ident, attempt: number): string {
    for (let i = 0; i < 2000; i++) {
      const stream = createHash('sha256').update(`${this.salt}|${id.key}|${attempt}|${i}`).digest();
      // Keep the first two digits (the operator or area block, public), draw the rest.
      let fake = id.key.slice(0, 2);
      for (let j = 2; j < id.key.length; j++) fake += String(stream[j % stream.length] % 10);
      if (fake === id.key || this.originals.has(fake) || this.used.has(`${attempt}|${fake}`)) continue;
      if (id.rule?.national.test(id.key) && !id.rule.national.test(fake)) continue;
      return fake;
    }
    throw new Error('could not find a fake number');
  }

  /** The stored value to write instead of `raw`, in the column's `shape`. Never empty for a non-empty, digit-bearing value. */
  mask(raw: string, country: string | null | undefined, shape: Shape): string {
    const memo = `${shape}|${raw}`;
    const known = this.byStored.get(memo);
    if (known !== undefined) return known;
    const id = identify(raw, country);
    let out: string;
    if (!id || id.key.length < 6) {
      // No digits at all, or too few to be a number (a 3-digit key has only ~9 fakes and would collide): nothing real to hide: nothing real to hide, but the column may be unique — a stable placeholder of its own.
      out = raw.trim() === '' ? raw : `0${[...createHash('sha256').update(`${this.salt}|x|${raw}`).digest()].slice(0, 8).map((b) => b % 10).join('')}`;
    } else {
      let attempt = 0;
      let national = this.byKey.get(id.key);
      const place = (n: string) => (shape === 'national' ? n : shape === 'display' ? `0${n}` : `${id.rule?.dialCode ?? ''}${n}`);
      for (;;) {
        if (national === undefined) national = this.fake(id, attempt);
        const dst = place(national);
        const owner = this.owner.get(`${shape}|${dst}`);
        // Two different stored spellings of one number must not land on one value (a unique key may sit on the column).
        if (owner === undefined || owner === memo) {
          this.owner.set(`${shape}|${dst}`, memo);
          if (attempt === 0 && !this.byKey.has(id.key)) this.byKey.set(id.key, national);
          this.used.add(`${attempt}|${national}`);
          out = dst;
          break;
        }
        attempt += 1;
        national = undefined;
      }
    }
    this.byStored.set(memo, out);
    return out;
  }
}

/** A real name → «زبون <n>», the same n for the same name everywhere. */
export class NameMasker {
  private readonly names = new Map<string, string>();
  mask(name: string | null | undefined): string | null {
    const key = (name ?? '').trim();
    if (!key) return null;
    let masked = this.names.get(key);
    if (!masked) this.names.set(key, (masked = `زبون ${this.names.size + 1}`));
    return masked;
  }
}

// ───────────────────────────── the steps ─────────────────────────────

export interface Count {
  step: string;
  table: string;
  rows: number;
}
const done = (step: string, table: string, r: { count: number }): Count => ({ step, table, rows: r.count });
const J = (v: unknown) => v as Prisma.InputJsonValue;

/** A settings key that holds a sealed value, a key, a token, a password or an address to call. Broad on purpose: on a copy, losing a setting is cheap. */
const SEALED_KEY = /^enc$|key|token|secret|passw|url|endpoint|hook|chat|auth|credential|callback|host$/i;

/** Removes every sealed value, key, token and endpoint from a settings JSON. Pure; returns whether anything changed. */
export function stripSealed(value: unknown): boolean {
  if (Array.isArray(value)) return value.map(stripSealed).some(Boolean);
  if (!value || typeof value !== 'object') return false;
  let changed = false;
  const obj = value as Record<string, unknown>;
  for (const k of Object.keys(obj)) {
    if (SEALED_KEY.test(k)) {
      delete obj[k];
      changed = true;
    } else if (stripSealed(obj[k])) changed = true;
  }
  return changed;
}

/** Switch off, clear keys, kill queues. The list is the whole of «nothing can call out». */
async function closeTheDoors(tx: Tx, now: Date): Promise<Count[]> {
  const out: Count[] = [
    done('apps off', 'app_installs', await tx.appInstall.updateMany({ data: { enabled: false, config: null } })),
    done('apps off', 'apps', await tx.app.updateMany({ data: { status: 'DISABLED', webhookUrl: null, secret: null } })),
    done('keys deleted', 'integration_secrets', await tx.integrationSecret.deleteMany({})),
    done('ai keys deleted', 'system_settings', await tx.systemSetting.deleteMany({
      where: { OR: [{ key: 'ai' }, { value: { contains: '"enc"' } }, { value: { contains: 'apiKeyEncrypted' } }, { value: { contains: '"apiKey"' } }] },
    })),
    done('couriers off', 'delivery_providers', await tx.deliveryProvider.updateMany({
      data: { apiEnabled: false, apiBaseUrl: null, apiConfig: Prisma.DbNull, apiCredentials: null, credentialsUpdatedAt: null, webhookSecretHash: null, webhookSecretSetAt: null },
    })),
    // A courier AGENT is one person: his phone and email are personal data. (A courier COMPANY's contact is the business's own.)
    done('agents cleared', 'delivery_providers', await tx.deliveryProvider.updateMany({ where: { kind: 'AGENT' }, data: { phone: null, email: null } })),
    done('ads manual', 'ad_accounts', await tx.adAccount.updateMany({ data: { status: 'MANUAL', tokenEncrypted: null, tokenHint: null, lastError: null } })),
    done('pixels off', 'tracking_pixels', await tx.trackingPixel.updateMany({
      data: { enabled: false, capiToken: null, capiTokenHint: null, capiTestCode: null, capiDatasetId: null },
    })),
    done('pixels off', 'landing_pages', await tx.landingPage.updateMany({ data: { metaPixelEnabled: false, metaPixelId: null } })),
    done('whatsapp off', 'whatsapp_connections', await tx.whatsAppConnection.updateMany({ data: { status: 'DISCONNECTED', accessTokenEncrypted: null, lastError: null } })),
    done('bot off', 'whatsapp_bot_settings', await tx.whatsAppBotSettings.updateMany({ data: { enabled: false, apiKeyEncrypted: null, apiKeyHint: null, baseUrl: 'about:blank' } })),
    done('telegram off', 'telegram_sources', await tx.telegramSource.updateMany({ data: { isActive: false } })),
    done('tokens revoked', 'system_tokens', await tx.systemToken.updateMany({ where: { revokedAt: null }, data: { revokedAt: now } })),
    done('phones revoked', 'call_helper_devices', await tx.callHelperDevice.updateMany({ where: { revokedAt: null }, data: { revokedAt: now } })),
    done('reset links', 'users', await tx.user.updateMany({ where: { resetToken: { not: null } }, data: { resetToken: null } })),
    // The copy gets its OWN encryption key, so the staff's second-factor seeds (sealed with the production key) cannot be read: 2FA is off on the copy.
    done('2fa off', 'users', await tx.user.updateMany({ where: { OR: [{ totpSecretEnc: { not: null } }, { totpEnabledAt: { not: null } }] }, data: { totpSecretEnc: null, totpEnabledAt: null, totpLastStep: null } })),
    // Every delivery loses its body and address; the pending ones become FAILED so no worker picks them up.
    done('queue failed', 'app_deliveries', await tx.appDelivery.updateMany({ where: { status: 'PENDING' }, data: { status: 'FAILED', nextAttemptAt: null } })),
    done('queue emptied', 'app_deliveries', await tx.appDelivery.updateMany({ data: { payload: '{}', url: 'about:blank', error: NEUTRAL_FAILED } })),
    done('queue failed', 'conversion_deliveries', await tx.conversionDelivery.updateMany({ where: { status: 'PENDING' }, data: { status: 'FAILED', nextAttemptAt: null } })),
    done('queue emptied', 'conversion_deliveries', await tx.conversionDelivery.updateMany({ data: { lastError: NEUTRAL_FAILED } })),
  ];
  // Every other settings row: strip keys, tokens and addresses (JSON in a text column); a row that is not JSON stays as it is.
  let strippedSettings = 0;
  for (const r of await tx.systemSetting.findMany({ select: { key: true, value: true } })) {
    try {
      const parsed: unknown = JSON.parse(r.value);
      if (stripSealed(parsed)) {
        await tx.systemSetting.update({ where: { key: r.key }, data: { value: JSON.stringify(parsed) } });
        strippedSettings += 1;
      }
    } catch { /* not JSON: nothing to strip */ }
  }
  out.push({ step: 'settings stripped', table: 'system_settings', rows: strippedSettings });
  // A WhatsApp message id (wamid) is base64 of the sender's number: the column is unique, so it is rewritten, not cleared.
  out.push({ step: 'message ids', table: 'whatsapp_messages', rows: await tx.$executeRaw`UPDATE whatsapp_messages SET "externalMessageId" = 'wamid.' || md5(id)` });
  // The company settings hold the AI provider's sealed keys and endpoints (JSON in a text column).
  let changed = 0;
  for (const c of await tx.company.findMany({ where: { settings: { not: null } }, select: { id: true, settings: true } })) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(c.settings!);
    } catch {
      parsed = null;
    }
    if (parsed === null) {
      // A settings text nobody can read is a text nobody can prove clean: it goes.
      await tx.company.update({ where: { id: c.id }, data: { settings: null }, select: { id: true } });
      changed += 1;
    } else if (stripSealed(parsed)) {
      await tx.company.update({ where: { id: c.id }, data: { settings: JSON.stringify(parsed) }, select: { id: true } });
      changed += 1;
    }
  }
  out.push({ step: 'ai keys cleared', table: 'companies.settings', rows: changed });
  return out;
}

/** Text a person typed about a customer, locations, links, and the raw rows of the couriers' statements and the chats: replaced. */
async function clearTexts(tx: Tx): Promise<Count[]> {
  return [
    done('order texts', 'orders', await tx.order.updateMany({
      data: {
        deliveryAddress: null, deliveryArea: null, internalNotes: null, customerNotes: null, deliveryNote: null, shippingNote: null, shipHoldReason: null,
        rejectionNote: null, signatureNote: null, postponePreferredTime: null, deliveryFeeOverrideReason: null, conversationRef: null, landingUrl: null,
        deliveryFailureReason: null, returnReason: null, ccSender: null, clientUserAgent: null, psidEnc: null, ctwaClidEnc: null, fbcEnc: null, fbpEnc: null,
      },
    })),
    done('customer extras', 'customers', await tx.customer.updateMany({ data: { altPhone: null, address: '', notes: null } })),
    done('statement rows', 'statement_lines', await tx.statementLine.updateMany({
      data: { receiverName: null, receiverPhone: null, receiverAddress: null, receiverCity: null, receiverArea: null, rawRow: null },
    })),
    done('change requests', 'order_change_requests', await tx.orderChangeRequest.updateMany({
      data: { changes: J({}), reason: NEUTRAL_TEXT, cancelReason: null, decisionNote: null },
    })),
    done('order notes', 'order_notes', await tx.orderNote.updateMany({ data: { body: NEUTRAL_TEXT } })),
    done('contact notes', 'order_contact_attempts', await tx.orderContactAttempt.updateMany({ data: { note: null } })),
    done('call notes', 'call_logs', await tx.callLog.updateMany({ data: { notes: null } })),
    done('status notes', 'order_status_logs', await tx.orderStatusLog.updateMany({ data: { note: null } })),
    done('issue notes', 'order_issues', await tx.orderIssue.updateMany({ data: { note: null, reason: NEUTRAL_TEXT } })),
    done('return notes', 'return_receipts', await tx.returnReceipt.updateMany({ data: { note: null } })),
    done('attempt notes', 'delivery_attempts', await tx.deliveryAttempt.updateMany({ data: { note: null, failureReason: null } })),
    done('money notes', 'financial_transactions', await tx.financialTransaction.updateMany({ data: { note: null } })),
    done('batch notes', 'shipping_batches', await tx.shippingBatch.updateMany({ data: { notes: null } })),
    done('match notes', 'settlement_matches', await tx.settlementMatch.updateMany({ data: { note: null, resolutionNote: null } })),
    done('receipt notes', 'statement_receipts', await tx.statementReceipt.updateMany({ data: { note: null } })),
    done('claim history', 'order_claim_history', await tx.orderClaimHistory.updateMany({ data: { reason: null, metadata: null } })),
    done('activity data', 'order_activities', await tx.orderActivity.updateMany({ data: { metadata: null } })),
    done('piece notes', 'order_piece_corrections', await tx.orderPieceCorrection.updateMany({ data: { note: null } })),
    done('piece requests', 'piece_change_requests', await tx.pieceChangeRequest.updateMany({ data: { reason: NEUTRAL_TEXT, decisionNote: null } })),
    done('cart notes', 'abandoned_cart_activities', await tx.abandonedCartActivity.updateMany({ data: { note: null, metadata: null } })),
    done('carts links', 'abandoned_carts', await tx.abandonedCart.updateMany({ data: { landingPageUrl: null } })),
    done('leads links', 'leads', await tx.lead.updateMany({ data: { pageUrl: null, city: null } })),
    done('block reasons', 'customer_blocks', await tx.customerBlock.updateMany({ data: { reason: NEUTRAL_TEXT, releaseReason: null } })),
    done('reviews', 'product_reviews', await tx.productReview.updateMany({ data: { text: null, firstName: null, city: null, proofImage: null } })),
    done('chat texts', 'whatsapp_messages', await tx.whatsAppMessage.updateMany({
      data: {
        text: NEUTRAL_TEXT, meta: Prisma.DbNull, mediaId: null, mediaKey: null, fileName: null, mimeType: null, mediaSha256: null, statusError: null,
        replyToExternalId: null, reactionToExternalId: null, latitude: null, longitude: null,
      },
    })),
    done('chat previews', 'whatsapp_conversations', await tx.whatsAppConversation.updateMany({ data: { lastMessagePreview: null } })),
    done('chat notes', 'whatsapp_conversation_notes', await tx.whatsAppConversationNote.updateMany({ data: { body: NEUTRAL_TEXT } })),
    done('chat texts', 'telegram_messages', await tx.telegramMessage.updateMany({
      data: { text: NEUTRAL_TEXT, senderUserId: null, senderUsername: null, senderName: null, internalError: null },
    })),
    done('chat texts', 'landing_chat_messages', await tx.landingChatMessage.updateMany({ data: { text: NEUTRAL_TEXT, authorName: null } })),
    done('chat previews', 'landing_chat_threads', await tx.landingChatThread.updateMany({ data: { lastMessagePreview: null, pageUrl: null } })),
    done('notifications', 'notifications', await tx.notification.updateMany({ data: { title: NEUTRAL_TEXT, message: NEUTRAL_TEXT, link: null } })),
    done('ai texts', 'ai_daily_summaries', await tx.aiDailySummary.updateMany({ data: { summaryText: NEUTRAL_TEXT, observations: null, risks: null, recommendations: null } })),
    done('ai texts', 'ai_distribution_decisions', await tx.aiDistributionDecision.updateMany({ data: { reason: null } })),
    done('stored answers', 'idempotency_records', await tx.idempotencyRecord.updateMany({ data: { response: '{}' } })),
    done('error texts', 'client_errors', await tx.clientError.updateMany({ data: { message: NEUTRAL_TEXT, stack: null } })),
    done('job texts', 'job_runs', await tx.jobRun.updateMany({ data: { detail: null, error: null } })),
    done('end-of-day', 'confirmation_eod_reports', await tx.confirmationEodReport.updateMany({ data: { payload: J({}), system: J({}) } })),
    // The audit log refuses UPDATE with a trigger (append-only). On the copy only, inside this transaction: DDL is transactional, so the
    // trigger is back on at the commit — and also back if the run rolls back.
    done('audit data', 'audit_logs', await (async () => {
      await tx.$executeRaw`ALTER TABLE audit_logs DISABLE TRIGGER audit_logs_no_update`;
      const r = await tx.auditLog.updateMany({
        where: { OR: [{ previousData: { not: null } }, { newData: { not: null } }, { ipAddress: { not: null } }] },
        data: { previousData: null, newData: null, ipAddress: null },
      });
      await tx.$executeRaw`ALTER TABLE audit_logs ENABLE TRIGGER audit_logs_no_update`;
      return r;
    })()),
  ];
}

// ───────────────────────── phones and names, set-based ─────────────────────────

interface PhoneTarget {
  table: string;
  column: string;
  shape: Shape;
  /** The column that holds the row's ISO country code, when the table has one. */
  country?: string;
}
/** Every column that holds a phone. SQL identifiers are these constants, never input. */
export const PHONE_TARGETS: readonly PhoneTarget[] = [
  { table: 'customers', column: 'phone', shape: 'national', country: 'country' },
  { table: 'customers', column: 'rawPhone', shape: 'display', country: 'country' },
  { table: 'leads', column: 'phone', shape: 'display' },
  { table: 'leads', column: 'phoneKey', shape: 'national' },
  { table: 'abandoned_carts', column: 'phone', shape: 'display', country: 'country' },
  { table: 'abandoned_carts', column: 'phoneNormalized', shape: 'national', country: 'country' },
  { table: 'customer_blocks', column: 'phone', shape: 'national' },
  { table: 'whatsapp_conversations', column: 'customerPhone', shape: 'intl' },
  { table: 'whatsapp_messages', column: 'senderPhone', shape: 'intl' },
  { table: 'whatsapp_messages', column: 'recipientPhone', shape: 'intl' },
  { table: 'landing_chat_threads', column: 'customerPhone', shape: 'display' },
];
export const NAME_TARGETS: readonly { table: string; column: string }[] = [
  { table: 'customers', column: 'fullName' },
  { table: 'leads', column: 'fullName' },
  { table: 'abandoned_carts', column: 'customerName' },
  { table: 'customer_blocks', column: 'name' },
  { table: 'whatsapp_conversations', column: 'customerName' },
  { table: 'landing_chat_threads', column: 'customerName' },
];

const id = (name: string) => Prisma.raw(`"${name}"`);
const BATCH = 10_000;

async function loadMap(tx: Tx, kind: string, rows: { country: string; src: string; dst: string }[]): Promise<void> {
  for (let i = 0; i < rows.length; i += BATCH) {
    const part = rows.slice(i, i + BATCH);
    await tx.$executeRaw`INSERT INTO _neutral_map (kind, country, src, dst)
      SELECT ${kind}, t.c, t.s, t.d FROM unnest(${part.map((r) => r.country)}::text[], ${part.map((r) => r.src)}::text[], ${part.map((r) => r.dst)}::text[]) AS t(c, s, d)`;
  }
}

async function maskPeople(tx: Tx, phones: PhoneMasker, names: NameMasker): Promise<Count[]> {
  const out: Count[] = [];
  await tx.$executeRaw`CREATE TEMP TABLE _neutral_map (kind text NOT NULL, country text NOT NULL, src text NOT NULL, dst text NOT NULL) ON COMMIT DROP`;

  // 1. Every distinct stored phone, with its row's country: first all of them are MET (so no fake is ever a real number), then masked.
  const found = new Map<string, { country: string; src: string }[]>();
  for (const t of PHONE_TARGETS) {
    const countryExpr = t.country ? Prisma.sql`COALESCE(${id(t.country)}, '')` : Prisma.sql`''`;
    const rows = await tx.$queryRaw<{ v: string; c: string }[]>(
      Prisma.sql`SELECT DISTINCT ${id(t.column)}::text AS v, ${countryExpr}::text AS c FROM ${id(t.table)} WHERE ${id(t.column)} IS NOT NULL AND ${id(t.column)}::text <> ''`
    );
    found.set(`${t.table}.${t.column}`, rows.map((r) => ({ country: r.c, src: r.v })));
    for (const r of rows) phones.meet(r.v, r.c);
  }
  // The numbers cleared elsewhere (the second phone of a customer, a courier's receiver) are real numbers too: a fake must not be one of them.
  for (const q of [
    Prisma.sql`SELECT DISTINCT "altPhone"::text AS v FROM customers WHERE "altPhone" IS NOT NULL`,
    Prisma.sql`SELECT DISTINCT "receiverPhone"::text AS v FROM statement_lines WHERE "receiverPhone" IS NOT NULL`,
  ]) {
    for (const r of await tx.$queryRaw<{ v: string }[]>(q)) phones.meet(r.v);
  }
  for (const t of PHONE_TARGETS) {
    const key = `${t.table}.${t.column}`;
    const rows = found.get(key)!.map((r) => ({ country: r.country, src: r.src, dst: phones.mask(r.src, r.country || null, t.shape) }));
    await loadMap(tx, key, rows);
  }

  // 2. Names.
  const nameRows: { country: string; src: string; dst: string }[] = [];
  const seen = new Set<string>();
  for (const t of NAME_TARGETS) {
    for (const r of await tx.$queryRaw<{ v: string }[]>(Prisma.sql`SELECT DISTINCT ${id(t.column)}::text AS v FROM ${id(t.table)} WHERE ${id(t.column)} IS NOT NULL AND btrim(${id(t.column)}) <> ''`)) {
      if (seen.has(r.v)) continue;
      seen.add(r.v);
      nameRows.push({ country: '', src: r.v, dst: names.mask(r.v) ?? NEUTRAL_TEXT });
    }
  }
  await loadMap(tx, 'name', nameRows);
  await tx.$executeRaw`CREATE INDEX ON _neutral_map (kind, country, src)`;
  await tx.$executeRaw`ANALYZE _neutral_map`;

  // 3. One statement per column.
  for (const t of PHONE_TARGETS) {
    const key = `${t.table}.${t.column}`;
    const countryJoin = t.country ? Prisma.sql`AND m.country = COALESCE(t.${id(t.country)}, '')` : Prisma.sql`AND m.country = ''`;
    const rows = await tx.$executeRaw(
      Prisma.sql`UPDATE ${id(t.table)} t SET ${id(t.column)} = m.dst FROM _neutral_map m WHERE m.kind = ${key} AND m.src = t.${id(t.column)} ${countryJoin}`
    );
    out.push({ step: 'phones masked', table: key, rows });
  }
  for (const t of NAME_TARGETS) {
    const rows = await tx.$executeRaw(Prisma.sql`UPDATE ${id(t.table)} t SET ${id(t.column)} = m.dst FROM _neutral_map m WHERE m.kind = 'name' AND m.src = t.${id(t.column)}`);
    out.push({ step: 'names masked', table: `${t.table}.${t.column}`, rows });
  }
  return out;
}

/** Counts the real numbers still stored in the columns that held phones, and the sealed values still in the settings. */
export async function residue(tx: Tx, originals: ReadonlySet<string>): Promise<number> {
  let left = 0;
  for (const t of PHONE_TARGETS) {
    const countryExpr = t.country ? Prisma.sql`COALESCE(${id(t.country)}, '')` : Prisma.sql`''`;
    const rows = await tx.$queryRaw<{ v: string; c: string }[]>(
      Prisma.sql`SELECT DISTINCT ${id(t.column)}::text AS v, ${countryExpr}::text AS c FROM ${id(t.table)} WHERE ${id(t.column)} IS NOT NULL AND ${id(t.column)}::text <> ''`
    );
    for (const r of rows) {
      const found = identify(r.v, r.c || null);
      if (found && originals.has(found.key)) left += 1;
    }
  }
  return left;
}

/** The two settings tables must hold no sealed value, key or endpoint after the run. */
export async function sealedLeft(tx: Tx): Promise<number> {
  const pattern = '("enc"|apiKeyEncrypted|"apiKey"|"token"|"secret"|"password"|"baseUrl"|"url")';
  const [a] = await tx.$queryRaw<{ n: bigint }[]>`SELECT count(*) AS n FROM system_settings WHERE value ~ ${pattern}`;
  const [b] = await tx.$queryRaw<{ n: bigint }[]>`SELECT count(*) AS n FROM companies WHERE settings ~ ${pattern}`;
  return Number(a.n) + Number(b.n);
}

export interface Report {
  database: string;
  counts: Count[];
}

/**
 * A check, not a cure: every other text column (staff notes on money and stock, ids from other systems…) searched for a run of 8+ digits, which
 * may be a phone someone typed. Printed for the owner to look at; it does not stop the run.
 */
export async function longDigitRuns(tx: Tx): Promise<Count[]> {
  const cols = await tx.$queryRaw<{ table_name: string; column_name: string }[]>`
    SELECT table_name, column_name FROM information_schema.columns
    WHERE table_schema = current_schema() AND data_type IN ('text', 'character varying')
      AND table_name NOT IN ('_prisma_migrations', ${MARKER_TABLE}, '_neutral_map') ORDER BY table_name, column_name`;
  const out: Count[] = [];
  for (const c of cols) {
    const [r] = await tx.$queryRaw<{ n: bigint }[]>(Prisma.sql`SELECT count(*) AS n FROM ${Prisma.raw(`"${c.table_name.replace(/"/g, '')}"`)} WHERE ${Prisma.raw(`"${c.column_name.replace(/"/g, '')}"`)} ~ '[0-9]{8,}'`);
    if (Number(r.n) > 0) out.push({ step: 'to review: has a run of 8+ digits', table: `${c.table_name}.${c.column_name}`, rows: Number(r.n) });
  }
  return out;
}

/** Runs every step inside the caller's transaction. Re-checks the guard against the database itself; throws (and so rolls back) on any leftover. */
export async function neutralise(tx: Tx, opts: { expectedDatabase: string; salt?: string; now?: Date }): Promise<Count[]> {
  await assertReallyTheCopy(tx, opts.expectedDatabase);
  const phones = new PhoneMasker(opts.salt ?? randomBytes(32).toString('hex'));
  const names = new NameMasker();
  const counts: Count[] = [];
  counts.push(...(await closeTheDoors(tx, opts.now ?? new Date())));
  counts.push(...(await maskPeople(tx, phones, names)));
  counts.push(...(await clearTexts(tx)));
  counts.push(...(await longDigitRuns(tx)));
  const left = await residue(tx, phones.originals);
  if (left > 0) throw new Error(`${left} real phone number(s) are still in the copy — nothing was changed`);
  const sealed = await sealedLeft(tx);
  if (sealed > 0) throw new Error(`${sealed} settings row(s) still hold a sealed key or endpoint — nothing was changed`);
  return counts;
}

/** The only way in. The client is built here from the URL the guard checked, unless a test hands over one built from the same URL. */
export async function run(env: { TEST_COPY?: string; DATABASE_URL?: string }, client?: PrismaClient): Promise<Report> {
  const database = assertTestCopy(env); // before any connection exists
  const own = client ?? new PrismaClient({ datasourceUrl: env.DATABASE_URL });
  try {
    const counts = await own.$transaction((tx) => neutralise(tx, { expectedDatabase: database }), { timeout: 30 * 60_000, maxWait: 60_000 });
    return { database, counts };
  } finally {
    if (!client) await own.$disconnect();
  }
}

async function main() {
  const { database, counts } = await run({ TEST_COPY: process.env.TEST_COPY, DATABASE_URL: process.env.DATABASE_URL });
  console.log(`تمّ تعطيل نسخة الاختبار «${database}»:`);
  for (const c of counts) console.log(`  ${c.table}: ${c.rows}  (${c.step})`);
  console.log('الجاي: ابدأ التطبيق (RUN_WORKER=true) وافتح التطبيق.');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exit(e instanceof NotATestCopy ? 3 : 2);
  });
}
