/**
 * ═══════════════════════════════════════════════════════════════════════
 * «أرقام واتساب حسب البلد» — THE OWNER ADDS A NUMBER, BINDS IT TO A COUNTRY, SWITCHES ITS BOT (one number per country, 02/12).
 *
 * The owner asked for Syria and Jordan fully separate: a Jordanian Cloud API number for Jordan, its own bot and templates.
 * Here the owner, on the WhatsApp settings screen (never in Coolify, never in an environment variable):
 *
 *   · ADDS a number: its Phone Number ID, its WhatsApp Business Account ID and a permanent access token. The token is
 *     checked with Meta first (the number must be one of that account's), then SEALED in the row (`secrets.ts`) and never
 *     returned by any door, never written to an audit row, never logged — the screen is told «محفوظ» and nothing else;
 *   · BINDS any number — the site's own one included — to a country, or back to «كل البلدان» (the company default);
 *   · REPLACES a number's token (checked with Meta again), DISCONNECTS a number he added (its conversations stay, filed under
 *     it; nothing is deleted), and switches the order bot on that number (on / off / the company switch) with a few words
 *     of its own.
 *
 * ── TWO RULES THAT KEEP THE COUNTRIES APART ──
 *
 *   · ONE NUMBER PER COUNTRY: a country already served by a live number is refused for a second one, in Arabic.
 *   · ONE OWNER PER NUMBER: a Phone Number ID live anywhere else is refused — the webhook files a message by that id, and
 *     two rows answering to it would file a customer's message under somebody else's number.
 * ═══════════════════════════════════════════════════════════════════════
 */
import { z } from 'zod';
import { db } from '../db';
import { encryptSecret, encryptionAvailable } from '../secrets';
import { getPhoneNumberInfo } from './cloud-api';
import { CREDENTIALS_OWN, connectionById, credentialsOf } from './connection';

/** Meta's ids: digits only. */
const META_ID = /^\d{5,30}$/;
/** A token: printable, no spaces. The refusal never names any part of it. */
const TOKEN_SHAPE = /^[\x21-\x7e]{20,1024}$/;
export const BOT_PERSONA_MAX = 1500;

export const addNumberSchema = z
  .object({
    countryId: z.string().min(1).max(64).nullable(),
    phoneNumberId: z.string().trim(),
    wabaId: z.string().trim(),
    accessToken: z.string().trim(),
  })
  .strict();

export const patchNumberSchema = z
  .object({
    countryId: z.string().min(1).max(64).nullable().optional(),
    accessToken: z.string().trim().optional(),
    botEnabled: z.boolean().nullable().optional(),
    botPersona: z.string().max(BOT_PERSONA_MAX, `كلام البوت لهالرقم ${BOT_PERSONA_MAX} حرف على الأكثر`).optional(),
    disconnect: z.literal(true).optional(),
  })
  .strict();

export type NumberResult = { ok: true; id: string; changed: string[] } | { ok: false; status: number; error: string; code: string };

const refuse = (status: number, error: string, code: string): NumberResult => ({ ok: false, status, error, code });

/** The country is the company's own; null (= «كل البلدان») is always fine. */
async function countryOk(companyId: string, countryId: string | null): Promise<boolean> {
  if (!countryId) return true;
  return Boolean(await db.country.findFirst({ where: { id: countryId, companyId }, select: { id: true } }));
}

/** Another live number of this company already serves this country? (One number per country.) */
async function countryTaken(companyId: string, countryId: string | null, exceptId: string | null): Promise<boolean> {
  if (!countryId) return false;
  const other = await db.whatsAppConnection.findFirst({
    where: { companyId, countryId, status: { not: 'DISCONNECTED' }, ...(exceptId ? { id: { not: exceptId } } : {}) },
    select: { id: true },
  });
  return Boolean(other);
}

/** Meta says this token reaches that account, and the number is one of the account's. Display number and name back. */
async function checkWithMeta(wabaId: string, phoneNumberId: string, token: string) {
  const res = await getPhoneNumberInfo({ wabaId, token });
  if (!res.ok) return { ok: false as const, error: res.error || 'تعذر الاتصال بواتساب' };
  const match = res.phones.find((p) => p.id === phoneNumberId);
  if (!match) return { ok: false as const, error: 'الرقم مش من حساب واتساب بزنس هاد — تأكد من Phone Number ID و WABA ID.' };
  return { ok: true as const, phoneNumber: match.display_phone_number ?? null, displayName: match.verified_name ?? match.name ?? null };
}

/** «أضف رقم»: checked with Meta, sealed, bound. Nothing is written when anything is refused. */
export async function addNumber(companyId: string, raw: unknown): Promise<NumberResult> {
  const parsed = addNumberSchema.safeParse(raw);
  if (!parsed.success) return refuse(400, 'أرسل البلد و Phone Number ID و WABA ID والرمز فقط.', 'INVALID_BODY');
  const { countryId, phoneNumberId, wabaId, accessToken } = parsed.data;
  if (!META_ID.test(phoneNumberId) || !META_ID.test(wabaId)) {
    return refuse(400, 'Phone Number ID و WABA ID أرقام فقط، متل ما هي بميتا.', 'INVALID_ID');
  }
  if (!TOKEN_SHAPE.test(accessToken)) return refuse(400, 'رمز الوصول مش بالشكل المطلوب: بلا فراغات، 20 خانة أو أكتر.', 'INVALID_TOKEN');
  if (!encryptionAvailable()) {
    return refuse(400, 'مفتاح التشفير (APP_ENCRYPTION_KEY) غير مُهيّأ على الخادم — ما بنحفظ رمز بلا تشفير.', 'NO_ENCRYPTION');
  }
  if (!(await countryOk(companyId, countryId))) return refuse(400, 'البلد مش من بلدان الشركة.', 'INVALID_COUNTRY');
  if (await countryTaken(companyId, countryId, null)) {
    return refuse(409, 'هالبلد إله رقم موصول — افصل رقمه أو غيّر بلده أولاً.', 'COUNTRY_TAKEN');
  }
  const live = await db.whatsAppConnection.findFirst({ where: { phoneNumberId, status: { not: 'DISCONNECTED' } }, select: { id: true } });
  if (live) return refuse(409, 'هالرقم موصول من قبل — ما بينضاف مرتين.', 'NUMBER_TAKEN');

  const meta = await checkWithMeta(wabaId, phoneNumberId, accessToken);
  if (!meta.ok) return refuse(502, meta.error, 'META_REFUSED');

  const data = {
    wabaId,
    phoneNumberId,
    phoneNumber: meta.phoneNumber,
    displayName: meta.displayName,
    status: 'CONNECTED',
    lastError: null,
    countryId,
    credentialsSource: CREDENTIALS_OWN,
    accessTokenEncrypted: encryptSecret(accessToken),
  };
  // A number this company disconnected earlier comes back on its own row (its conversations are still filed under it).
  const before = await db.whatsAppConnection.findFirst({ where: { companyId, phoneNumberId }, select: { id: true } });
  const row = before
    ? await db.whatsAppConnection.update({ where: { id: before.id }, data, select: { id: true } })
    : await db.whatsAppConnection.create({ data: { companyId, ...data }, select: { id: true } });
  return { ok: true, id: row.id, changed: ['added'] };
}

/** Bind / re-seal / bot / disconnect one number. Only what was sent changes. */
export async function patchNumber(companyId: string, id: string, raw: unknown): Promise<NumberResult> {
  const parsed = patchNumberSchema.safeParse(raw);
  if (!parsed.success) return refuse(400, parsed.error.issues[0]?.message?.match(/[؀-ۿ]/) ? parsed.error.issues[0].message : 'طلب غير صالح', 'INVALID_BODY');
  const input = parsed.data;
  const conn = await connectionById(companyId, id);
  if (!conn) return refuse(404, 'الرقم غير موجود', 'NOT_FOUND');

  const data: Record<string, unknown> = {};
  const changed: string[] = [];

  if (input.disconnect) {
    if (conn.credentialsSource !== CREDENTIALS_OWN) {
      return refuse(409, 'رقم «الربط» بينفصل من قيم الربط نفسها — هون بس الأرقام اللي انضافت من هالشاشة.', 'SITE_NUMBER');
    }
    data.status = 'DISCONNECTED';
    changed.push('disconnect');
  }
  if (input.countryId !== undefined && input.countryId !== (conn.countryId ?? null)) {
    if (!(await countryOk(companyId, input.countryId))) return refuse(400, 'البلد مش من بلدان الشركة.', 'INVALID_COUNTRY');
    if (await countryTaken(companyId, input.countryId, conn.id)) {
      return refuse(409, 'هالبلد إله رقم موصول — افصل رقمه أو غيّر بلده أولاً.', 'COUNTRY_TAKEN');
    }
    data.countryId = input.countryId;
    changed.push('countryId');
  }
  if (input.accessToken) {
    if (conn.credentialsSource !== CREDENTIALS_OWN) {
      return refuse(409, 'رمز رقم «الربط» بيتغيّر من بطاقة «القيم المطلوبة».', 'SITE_NUMBER');
    }
    if (!TOKEN_SHAPE.test(input.accessToken)) return refuse(400, 'رمز الوصول مش بالشكل المطلوب: بلا فراغات، 20 خانة أو أكتر.', 'INVALID_TOKEN');
    if (!encryptionAvailable()) {
      return refuse(400, 'مفتاح التشفير (APP_ENCRYPTION_KEY) غير مُهيّأ على الخادم — ما بنحفظ رمز بلا تشفير.', 'NO_ENCRYPTION');
    }
    const meta = await checkWithMeta(conn.wabaId, conn.phoneNumberId, input.accessToken);
    if (!meta.ok) return refuse(502, meta.error, 'META_REFUSED');
    Object.assign(data, { accessTokenEncrypted: encryptSecret(input.accessToken), status: 'CONNECTED', lastError: null, phoneNumber: meta.phoneNumber, displayName: meta.displayName });
    changed.push('accessToken');
  }
  if (input.botEnabled !== undefined && input.botEnabled !== (conn.botEnabled ?? null)) {
    data.botEnabled = input.botEnabled;
    changed.push('botEnabled');
  }
  if (input.botPersona !== undefined && (input.botPersona.trim() || null) !== (conn.botPersona ?? null)) {
    data.botPersona = input.botPersona.trim() || null;
    changed.push('botPersona');
  }
  if (changed.length > 0) await db.whatsAppConnection.update({ where: { id: conn.id }, data });
  return { ok: true, id: conn.id, changed };
}

/** «اختبار»: one number's token asked of Meta now. Its row records the answer. */
export async function testNumber(companyId: string, id: string): Promise<NumberResult> {
  const conn = await connectionById(companyId, id);
  if (!conn) return refuse(404, 'الرقم غير موجود', 'NOT_FOUND');
  const creds = await credentialsOf(conn);
  if (!creds) return refuse(409, 'الرمز مش محفوظ أو ما بينقرا — أدخله من جديد.', 'NO_TOKEN');
  const meta = await checkWithMeta(conn.wabaId, conn.phoneNumberId, creds.token);
  await db.whatsAppConnection.update({
    where: { id: conn.id },
    data: meta.ok ? { status: 'CONNECTED', lastError: null } : { status: 'NEEDS_SETUP', lastError: meta.error },
  });
  return meta.ok ? { ok: true, id: conn.id, changed: [] } : refuse(502, meta.error, 'META_REFUSED');
}
