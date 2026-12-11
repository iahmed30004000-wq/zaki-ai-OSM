/**
 * THE NEUTRALISER (step S22) — makes a restored COPY of the order system harmless to the outside world and to its customers.
 *
 *   TEST_COPY=yes DATABASE_URL=<the copy> node --import tsx scripts/erp/neutralise-test-copy.ts
 *
 * Run it ONCE on the copy, after the restore and BEFORE the worker starts (`RUN_WORKER=false` until then). Never on production.
 *
 * WHAT IT GUARANTEES — each point is a test (`neutralise-test-copy.test.ts`):
 *   1. It refuses to start unless `TEST_COPY=yes` AND the database name contains «test». Both, always; the guard runs before any connection.
 *   2. Nothing in the copy can call out afterwards: every integration switch is off and every stored key, token, secret and webhook
 *      address is cleared (the second list below); queued sends are marked FAILED «test copy».
 *   3. No customer is left: names become «زبون <n>», phones become fake numbers in the country's own format (the same real number
 *      always becomes the same fake one, in every table, so the copy still hangs together), addresses and the notes people typed about
 *      customers are cleared, and the chat and courier-row texts are replaced. No original phone remains — the run COUNTS them at the
 *      end and, if one is left, throws, which rolls the whole transaction back.
 *   4. Everything happens in ONE transaction: it either neutralises the copy completely or changes nothing.
 *   5. A SCHEMA GUARD (in the test) lists every personal-looking and secret-looking column of `prisma/schema.prisma` and fails the day
 *      a new one is added that this file neither handles nor has been told, with a reason, to leave alone.
 *
 * It deletes `integration_secrets` and rewrites customer rows: that is the point, and why the guard in (1) is not optional.
 */
import { createHash } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { PrismaClient, Prisma } from '@prisma/client';
import { canonicalPhone, ruleFor } from '../../src/lib/phone-rules';

type Tx = Prisma.TransactionClient;

/** The one marker every neutralised text carries, so a person reading the copy knows why a row is empty. */
export const NEUTRAL_TEXT = '—';
export const NEUTRAL_FAILED = 'test copy';

// ───────────────────────────── the guard ─────────────────────────────

export class NotATestCopy extends Error {
  constructor(why: string) {
    super(`REFUSED: ${why}. This script rewrites customers and deletes keys; it runs only on a restored COPY (TEST_COPY=yes and a database named *test*).`);
  }
}

/** The database name of a connection URL, or throws. Pure. */
export function databaseNameOf(url: string | undefined): string {
  if (!url) throw new NotATestCopy('DATABASE_URL is not set');
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    throw new NotATestCopy('DATABASE_URL cannot be read');
  }
  if (parsed.protocol !== 'postgresql:' && parsed.protocol !== 'postgres:') throw new NotATestCopy('DATABASE_URL is not PostgreSQL');
  // `?host=` / `?dbname=` can redirect a connection to somewhere the path does not say.
  for (const key of ['host', 'hostaddr', 'dbname', 'service']) {
    if (parsed.searchParams.has(key)) throw new NotATestCopy(`the query parameter "${key}" can redirect the connection`);
  }
  const name = decodeURIComponent(parsed.pathname.replace(/^\//, ''));
  if (!name) throw new NotATestCopy('DATABASE_URL names no database');
  return name;
}

/** Throws unless both halves of the guard hold. Pure: called before any connection is made. */
export function assertTestCopy(env: { TEST_COPY?: string; DATABASE_URL?: string }): string {
  if (env.TEST_COPY !== 'yes') throw new NotATestCopy('TEST_COPY is not "yes"');
  const name = databaseNameOf(env.DATABASE_URL);
  if (!/test/i.test(name)) throw new NotATestCopy(`the database "${name}" is not named *test*`);
  return name;
}

// ───────────────────────────── masks ─────────────────────────────

/** A real phone → a fake one of the same country and length, always the same fake for the same real number. */
export class PhoneMasker {
  private readonly fakes = new Map<string, string>();
  private readonly used = new Set<string>();
  /** Canonical forms of every real number met: what the final check looks for. */
  readonly originals = new Set<string>();
  constructor(private readonly salt: string) {}

  /** `raw` as stored (any shape), `country` the ISO code if known. Returns the national digits of the fake, no leading zero. */
  national(raw: string | null | undefined, country?: string | null): string {
    const real = canonicalPhone(raw, country);
    if (!real) return '';
    this.originals.add(real);
    const known = this.fakes.get(real);
    if (known) return known;
    const rule = ruleFor(country);
    for (let attempt = 0; attempt < 1000; attempt++) {
      const stream = createHash('sha256').update(`${this.salt}|${real}|${attempt}`).digest();
      // Keep the first two digits (the operator or area block, which is public), draw the rest.
      let fake = real.slice(0, 2);
      for (let i = 2; i < real.length; i++) fake += String(stream[i % stream.length] % 10);
      if (fake === real || this.used.has(fake)) continue;
      if (rule && !rule.national.test(fake)) continue;
      this.used.add(fake);
      this.fakes.set(real, fake);
      return fake;
    }
    throw new Error('could not find a fake number');
  }

  /** The shape the app stores in a «raw/display» column: a leading zero and the fake digits. */
  display(raw: string | null | undefined, country?: string | null): string {
    const n = this.national(raw, country);
    return n ? `0${n}` : '';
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

/** Switch off, clear keys, kill queues. The list is the whole of «nothing can call out». */
async function closeTheDoors(tx: Tx, now: Date): Promise<Count[]> {
  return [
    done('apps off', 'app_installs', await tx.appInstall.updateMany({ data: { enabled: false, config: null } })),
    done('apps off', 'apps', await tx.app.updateMany({ data: { status: 'DISABLED', webhookUrl: null, secret: null } })),
    done('keys deleted', 'integration_secrets', await tx.integrationSecret.deleteMany({})),
    done('couriers off', 'delivery_providers', await tx.deliveryProvider.updateMany({
      data: { apiEnabled: false, apiCredentials: null, credentialsUpdatedAt: null, webhookSecretHash: null, webhookSecretSetAt: null },
    })),
    done('ads manual', 'ad_accounts', await tx.adAccount.updateMany({ data: { status: 'MANUAL', tokenEncrypted: null, tokenHint: null } })),
    done('pixels off', 'tracking_pixels', await tx.trackingPixel.updateMany({
      data: { enabled: false, capiToken: null, capiTokenHint: null, capiTestCode: null, capiDatasetId: null },
    })),
    done('whatsapp off', 'whatsapp_connections', await tx.whatsAppConnection.updateMany({ data: { status: 'DISCONNECTED', accessTokenEncrypted: null } })),
    done('bot off', 'whatsapp_bot_settings', await tx.whatsAppBotSettings.updateMany({ data: { enabled: false, apiKeyEncrypted: null, apiKeyHint: null } })),
    done('telegram off', 'telegram_sources', await tx.telegramSource.updateMany({ data: { isActive: false } })),
    done('tokens revoked', 'system_tokens', await tx.systemToken.updateMany({ where: { revokedAt: null }, data: { revokedAt: now } })),
    done('phones revoked', 'call_helper_devices', await tx.callHelperDevice.updateMany({ where: { revokedAt: null }, data: { revokedAt: now } })),
    done('reset links', 'users', await tx.user.updateMany({ where: { resetToken: { not: null } }, data: { resetToken: null } })),
    done('queue failed', 'app_deliveries', await tx.appDelivery.updateMany({
      where: { status: 'PENDING' },
      data: { status: 'FAILED', error: NEUTRAL_FAILED, nextAttemptAt: null },
    })),
    done('queue failed', 'conversion_deliveries', await tx.conversionDelivery.updateMany({
      where: { status: 'PENDING' },
      data: { status: 'FAILED', lastError: NEUTRAL_FAILED, nextAttemptAt: null },
    })),
  ];
}

/** Text a person typed about a customer, and the raw rows of the couriers' statements and the chats: replaced. */
async function clearTexts(tx: Tx): Promise<Count[]> {
  return [
    done('order texts', 'orders', await tx.order.updateMany({
      data: {
        deliveryAddress: null, internalNotes: null, customerNotes: null, deliveryNote: null, shippingNote: null, shipHoldReason: null,
        rejectionNote: null, signatureNote: null, ccSender: null, clientUserAgent: null, psidEnc: null, ctwaClidEnc: null, fbcEnc: null, fbpEnc: null,
      },
    })),
    done('statement rows', 'statement_lines', await tx.statementLine.updateMany({
      data: { receiverName: null, receiverPhone: null, receiverAddress: null, receiverCity: null, receiverArea: null, rawRow: null },
    })),
    done('order notes', 'order_notes', await tx.orderNote.updateMany({ data: { body: NEUTRAL_TEXT } })),
    done('contact notes', 'order_contact_attempts', await tx.orderContactAttempt.updateMany({ data: { note: null } })),
    done('call notes', 'call_logs', await tx.callLog.updateMany({ data: { notes: null } })),
    done('status notes', 'order_status_logs', await tx.orderStatusLog.updateMany({ data: { note: null } })),
    done('issue notes', 'order_issues', await tx.orderIssue.updateMany({ data: { note: null } })),
    done('return notes', 'return_receipts', await tx.returnReceipt.updateMany({ data: { note: null } })),
    done('cart notes', 'abandoned_cart_activities', await tx.abandonedCartActivity.updateMany({ data: { note: null, metadata: null } })),
    done('block reasons', 'customer_blocks', await tx.customerBlock.updateMany({ data: { reason: NEUTRAL_TEXT, releaseReason: null } })),
    done('reviews', 'product_reviews', await tx.productReview.updateMany({ data: { text: null, firstName: null, city: null, proofImage: null } })),
    done('chat texts', 'whatsapp_messages', await tx.whatsAppMessage.updateMany({
      data: { text: NEUTRAL_TEXT, meta: Prisma.DbNull, mediaId: null, mediaKey: null, fileName: null },
    })),
    done('chat previews', 'whatsapp_conversations', await tx.whatsAppConversation.updateMany({ data: { lastMessagePreview: null } })),
    done('chat texts', 'telegram_messages', await tx.telegramMessage.updateMany({
      data: { text: NEUTRAL_TEXT, senderUserId: null, senderUsername: null, senderName: null },
    })),
    done('chat texts', 'landing_chat_messages', await tx.landingChatMessage.updateMany({ data: { text: NEUTRAL_TEXT, authorName: null } })),
    done('chat previews', 'landing_chat_threads', await tx.landingChatThread.updateMany({ data: { lastMessagePreview: null } })),
    done('audit data', 'audit_logs', await tx.auditLog.updateMany({ data: { previousData: null, newData: null, ipAddress: null } })),
  ];
}

const CHUNK = 500;

/** Rows are read in id order, a chunk at a time, and rewritten one by one: the masks are per row and per country. */
async function eachChunk<T extends { id: string }>(read: (after: string | undefined) => Promise<T[]>, write: (row: T) => Promise<unknown>): Promise<number> {
  let after: string | undefined;
  let n = 0;
  for (;;) {
    const rows = await read(after);
    if (rows.length === 0) return n;
    for (const row of rows) await write(row);
    n += rows.length;
    after = rows[rows.length - 1].id;
  }
}

async function maskPeople(tx: Tx, phones: PhoneMasker, names: NameMasker): Promise<Count[]> {
  const paged = (after: string | undefined) => ({ orderBy: { id: 'asc' as const }, take: CHUNK, ...(after ? { skip: 1, cursor: { id: after } } : {}) });
  const out: Count[] = [];
  const count = (step: string, table: string, rows: number) => out.push({ step, table, rows });

  // Customers first: their numbers are the ones the other tables will find again.
  count('customers masked', 'customers', await eachChunk(
    (after) => tx.customer.findMany({ ...paged(after), select: { id: true, fullName: true, phone: true, rawPhone: true, altPhone: true, country: true } }),
    (c) => tx.customer.update({
      where: { id: c.id },
      data: {
        fullName: names.mask(c.fullName) ?? NEUTRAL_TEXT,
        phone: phones.national(c.phone, c.country) || c.phone.replace(/\d/g, '0'),
        rawPhone: phones.display(c.rawPhone || c.phone, c.country) || NEUTRAL_TEXT,
        altPhone: null,
        address: '',
        notes: null,
      },
    })
  ));
  count('leads masked', 'leads', await eachChunk(
    (after) => tx.lead.findMany({ ...paged(after), select: { id: true, fullName: true, phone: true, phoneKey: true } }),
    (l) => tx.lead.update({ where: { id: l.id }, data: { fullName: names.mask(l.fullName) ?? NEUTRAL_TEXT, phone: phones.display(l.phone) || NEUTRAL_TEXT, phoneKey: phones.national(l.phone) || NEUTRAL_TEXT } })
  ));
  count('carts masked', 'abandoned_carts', await eachChunk(
    (after) => tx.abandonedCart.findMany({ ...paged(after), select: { id: true, customerName: true, phone: true, phoneNormalized: true, country: true } }),
    (a) => tx.abandonedCart.update({
      where: { id: a.id },
      data: { customerName: names.mask(a.customerName), phone: phones.display(a.phone, a.country) || NEUTRAL_TEXT, phoneNormalized: phones.national(a.phoneNormalized || a.phone, a.country) || NEUTRAL_TEXT },
    })
  ));
  count('blocks masked', 'customer_blocks', await eachChunk(
    (after) => tx.customerBlock.findMany({ ...paged(after), select: { id: true, phone: true, name: true } }),
    (b) => tx.customerBlock.update({ where: { id: b.id }, data: { phone: phones.national(b.phone) || NEUTRAL_TEXT, name: names.mask(b.name) } })
  ));
  count('chats masked', 'whatsapp_conversations', await eachChunk(
    (after) => tx.whatsAppConversation.findMany({ ...paged(after), select: { id: true, customerPhone: true, customerName: true } }),
    (c) => tx.whatsAppConversation.update({ where: { id: c.id }, data: { customerPhone: phones.national(c.customerPhone) || NEUTRAL_TEXT, customerName: names.mask(c.customerName) } })
  ));
  count('chats masked', 'whatsapp_messages', await eachChunk(
    (after) => tx.whatsAppMessage.findMany({ ...paged(after), select: { id: true, senderPhone: true, recipientPhone: true } }),
    (m) => tx.whatsAppMessage.update({
      where: { id: m.id },
      data: { senderPhone: m.senderPhone ? phones.national(m.senderPhone) || NEUTRAL_TEXT : null, recipientPhone: m.recipientPhone ? phones.national(m.recipientPhone) || NEUTRAL_TEXT : null },
    })
  ));
  count('chats masked', 'landing_chat_threads', await eachChunk(
    (after) => tx.landingChatThread.findMany({ ...paged(after), select: { id: true, customerName: true, customerPhone: true } }),
    (t) => tx.landingChatThread.update({ where: { id: t.id }, data: { customerName: names.mask(t.customerName), customerPhone: t.customerPhone ? phones.national(t.customerPhone) || NEUTRAL_TEXT : null } })
  ));
  return out;
}

/** Counts the real numbers still stored in the masked columns. Anything but zero stops the run. */
export async function residue(tx: Tx, originals: ReadonlySet<string>): Promise<number> {
  let left = 0;
  const hit = (...values: (string | null | undefined)[]) => {
    for (const v of values) {
      if (!v) continue;
      const c = canonicalPhone(v, null);
      if (c && originals.has(c)) left += 1;
    }
  };
  const paged = (after: string | undefined) => ({ orderBy: { id: 'asc' as const }, take: CHUNK, ...(after ? { skip: 1, cursor: { id: after } } : {}) });
  await eachChunk((a) => tx.customer.findMany({ ...paged(a), select: { id: true, phone: true, rawPhone: true, altPhone: true } }), async (r) => hit(r.phone, r.rawPhone, r.altPhone));
  await eachChunk((a) => tx.lead.findMany({ ...paged(a), select: { id: true, phone: true, phoneKey: true } }), async (r) => hit(r.phone, r.phoneKey));
  await eachChunk((a) => tx.abandonedCart.findMany({ ...paged(a), select: { id: true, phone: true, phoneNormalized: true } }), async (r) => hit(r.phone, r.phoneNormalized));
  await eachChunk((a) => tx.customerBlock.findMany({ ...paged(a), select: { id: true, phone: true } }), async (r) => hit(r.phone));
  await eachChunk((a) => tx.whatsAppConversation.findMany({ ...paged(a), select: { id: true, customerPhone: true } }), async (r) => hit(r.customerPhone));
  await eachChunk((a) => tx.whatsAppMessage.findMany({ ...paged(a), select: { id: true, senderPhone: true, recipientPhone: true } }), async (r) => hit(r.senderPhone, r.recipientPhone));
  await eachChunk((a) => tx.landingChatThread.findMany({ ...paged(a), select: { id: true, customerPhone: true } }), async (r) => hit(r.customerPhone));
  return left;
}

export interface Report {
  database: string;
  counts: Count[];
}

/** Runs every step inside the caller's transaction. Throws (and so rolls back) if a real number is left. */
export async function neutralise(tx: Tx, opts: { salt?: string; now?: Date } = {}): Promise<Count[]> {
  const phones = new PhoneMasker(opts.salt ?? createHash('sha256').update(String(Math.random()) + Date.now()).digest('hex'));
  const names = new NameMasker();
  const counts: Count[] = [];
  counts.push(...(await closeTheDoors(tx, opts.now ?? new Date())));
  counts.push(...(await clearTexts(tx)));
  counts.push(...(await maskPeople(tx, phones, names)));
  const left = await residue(tx, phones.originals);
  if (left > 0) throw new Error(`${left} real phone number(s) are still in the copy — nothing was changed`);
  return counts;
}

export async function run(env: { TEST_COPY?: string; DATABASE_URL?: string }, client: PrismaClient = new PrismaClient()): Promise<Report> {
  const database = assertTestCopy(env); // before any connection is used
  const counts = await client.$transaction((tx) => neutralise(tx), { timeout: 30 * 60_000, maxWait: 60_000 });
  return { database, counts };
}

async function main() {
  const client = new PrismaClient();
  try {
    const { database, counts } = await run({ TEST_COPY: process.env.TEST_COPY, DATABASE_URL: process.env.DATABASE_URL }, client);
    console.log(`تمّ تعطيل نسخة الاختبار «${database}»:`);
    for (const c of counts) console.log(`  ${c.table}: ${c.rows}  (${c.step})`);
    console.log('الجاي: شغّل الـworker (RUN_WORKER=true) وافتح التطبيق.');
  } finally {
    await client.$disconnect();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exit(e instanceof NotATestCopy ? 3 : 2);
  });
}
