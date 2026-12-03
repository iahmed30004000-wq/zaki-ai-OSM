/**
 * WHATSAPP CONNECTION — server-side helpers for loading/serializing the company's WhatsApp numbers. The access token (env,
 * the site's «الربط» values, or a row's own sealed blob) is NEVER included in serialized output.
 *
 * ═══════════════════════════════════════════════════════════════════════
 * ONE NUMBER PER COUNTRY (20261202120000 — the owner, 02/12: «سوريا والأردن منفصلين»).
 *
 * A company may hold more than one Cloud API number, each bound to a country (`countryId`), or to none (the company
 * default). Which number a send uses:
 *
 *   · a CONVERSATION always answers from the number it lives on (`conversation.connectionId`) — the customer wrote to that
 *     number, and existing conversations keep theirs;
 *   · an ORDER (the call sheet's «ابعت من رقم الشركة», «واتساب OMS» on an order) uses its country's number: the one bound to
 *     that country, else the company default (`countryId` null), else none (`pickConnection`);
 *   · the INBOUND webhook resolves the number by Meta's `phone_number_id` (`inbound.ts`), and the conversation is filed
 *     under that number — and so under its country.
 *
 * A country that has a number of its own NEVER borrows another country's, and a number bound to Jordan never serves
 * Syria: once the owner binds the default to a country, a country without a number has no company number at all, and every
 * door says «ابعتي من واتسابك». That is the separation asked for.
 *
 * ── THE INSTALL WITH ONE NUMBER IS UNTOUCHED ──
 *
 * Every row that existed before is `credentialsSource: SETTINGS` and `countryId: null`: its token is still read from the
 * site's «الربط» values / the environment (`config.ts`), and it still serves every country — until the owner binds it on the
 * settings screen. A number the owner adds there is `OWN`: its token is sealed in the row (`secrets.ts`), written once,
 * never returned.
 * ═══════════════════════════════════════════════════════════════════════
 */
import { db } from '../db';
import { decryptSecret } from '../secrets';
import { ruleFor } from '../phone-rules';
import { envConfigured, getAccessToken, getPhoneNumberId } from './config';

export const CREDENTIALS_SETTINGS = 'SETTINGS';
export const CREDENTIALS_OWN = 'OWN';

export type WhatsAppConnectionRow = {
  id: string;
  companyId: string;
  wabaId: string;
  phoneNumberId: string;
  phoneNumber: string | null;
  displayName: string | null;
  status: string;
  accessTokenEncrypted: string | null;
  lastWebhookAt: Date | null;
  lastMessageAt: Date | null;
  lastError: string | null;
  /** The country this number serves; null = the company default. Absent on rows read by an older shape (tests). */
  countryId?: string | null;
  /** SETTINGS (the site's values / env) or OWN (this row's sealed token). Absent = SETTINGS. */
  credentialsSource?: string | null;
  botEnabled?: boolean | null;
  botPersona?: string | null;
  createdAt?: Date;
};

const ownsToken = (conn: Pick<WhatsAppConnectionRow, 'credentialsSource'>) => conn.credentialsSource === CREDENTIALS_OWN;

/**
 * THE SITE'S OWN NUMBER — the one whose token is the «الربط» values / the environment. «اختبار الاتصال» and «إعادة الاتصال»
 * create and refresh it, as they always did; a number the owner added with its own token is never touched by them.
 */
export async function getActiveConnection(companyId: string): Promise<WhatsAppConnectionRow | null> {
  const conn = await db.whatsAppConnection.findFirst({
    where: { companyId, status: { not: 'DISCONNECTED' }, credentialsSource: CREDENTIALS_SETTINGS },
    orderBy: { createdAt: 'asc' },
  });
  return conn as WhatsAppConnectionRow | null;
}

/** Every number of the company that is not disconnected, oldest first. */
export async function listConnections(companyId: string): Promise<WhatsAppConnectionRow[]> {
  const rows = await db.whatsAppConnection.findMany({
    where: { companyId, status: { not: 'DISCONNECTED' } },
    orderBy: { createdAt: 'asc' },
  });
  return rows as WhatsAppConnectionRow[];
}

/**
 * WHICH NUMBER SERVES THIS COUNTRY. Pure, so the rule is tested without a database: the number bound to the country; else
 * the company default (bound to none); else null. The oldest wins a tie (the list comes oldest first).
 */
export function pickConnection<T extends Pick<WhatsAppConnectionRow, 'countryId'>>(rows: readonly T[], countryId: string | null | undefined): T | null {
  if (countryId) {
    const own = rows.find((r) => r.countryId === countryId);
    if (own) return own;
  }
  return rows.find((r) => !r.countryId) ?? null;
}

/**
 * THE COMPANY COUNTRY A WHATSAPP NUMBER BELONGS TO, by its calling code (full international digits, as WhatsApp keys it):
 * the longest calling code of the company's own countries that the number starts with; null when none matches.
 */
export async function countryIdForNumber(companyId: string, digits: string): Promise<string | null> {
  const rows = await db.country.findMany({ where: { companyId }, select: { id: true, code: true } });
  let best: { id: string; len: number } | null = null;
  for (const r of rows) {
    const dial = ruleFor(r.code)?.dialCode;
    if (dial && digits.startsWith(dial) && (!best || dial.length > best.len)) best = { id: r.id, len: dial.length };
  }
  return best?.id ?? null;
}

/** The number an order of this country sends from (see `pickConnection`). */
export async function connectionFor(companyId: string, countryId: string | null | undefined): Promise<WhatsAppConnectionRow | null> {
  return pickConnection(await listConnections(companyId), countryId);
}

/** One number of this company by id, whatever its status (a conversation's own). */
export async function connectionById(companyId: string, id: string): Promise<WhatsAppConnectionRow | null> {
  const conn = await db.whatsAppConnection.findFirst({ where: { id, companyId } });
  return conn as WhatsAppConnectionRow | null;
}

/** An OWN row's token, opened for the call — null when it cannot be (no blob, the application's key changed). */
function ownToken(conn: Pick<WhatsAppConnectionRow, 'accessTokenEncrypted'>): string | null {
  if (!conn.accessTokenEncrypted) return null;
  try {
    return decryptSecret(conn.accessTokenEncrypted) || null;
  } catch {
    return null;
  }
}

/** Effective connection status shown in the UI. Async: «configured» is asked of the site's saved settings first, then the environment (`integration-settings.ts`). */
export async function effectiveStatus(conn: WhatsAppConnectionRow | null): Promise<'CONNECTED' | 'NEEDS_SETUP'> {
  if (!conn) return 'NEEDS_SETUP';
  if (conn.status !== 'CONNECTED') return 'NEEDS_SETUP';
  // A number with its own token is connected when Meta accepted it and the token still opens.
  if (ownsToken(conn)) return ownToken(conn) ? 'CONNECTED' : 'NEEDS_SETUP';
  return (await envConfigured()) ? 'CONNECTED' : 'NEEDS_SETUP';
}

/** The credentials a send on this number uses: its own sealed token and id, or the site's values (the number of every install). */
export async function credentialsOf(conn: WhatsAppConnectionRow): Promise<{ token: string; phoneNumberId: string } | null> {
  if (ownsToken(conn)) {
    const token = ownToken(conn);
    return token && conn.phoneNumberId ? { token, phoneNumberId: conn.phoneNumberId } : null;
  }
  const [token, phoneNumberId] = await Promise.all([getAccessToken(), getPhoneNumberId()]);
  return token && phoneNumberId ? { token, phoneNumberId } : null;
}

export type Sendable =
  | { ok: true; conn: WhatsAppConnectionRow; token: string; phoneNumberId: string }
  | { ok: false; reason: 'NOT_LINKED' | 'NOT_CONNECTED' };

/** A number ready to send now: connected and its credentials present. Never throws. */
export async function sendableConnection(conn: WhatsAppConnectionRow | null): Promise<Sendable> {
  try {
    if (!conn || conn.status === 'DISCONNECTED') return { ok: false, reason: 'NOT_LINKED' };
    if ((await effectiveStatus(conn)) !== 'CONNECTED') return { ok: false, reason: 'NOT_CONNECTED' };
    const creds = await credentialsOf(conn);
    if (!creds) return { ok: false, reason: 'NOT_CONNECTED' };
    return { ok: true, conn, ...creds };
  } catch {
    return { ok: false, reason: 'NOT_CONNECTED' };
  }
}

/** The number a conversation lives on, ready to send — the conversation's own, never another one. */
export async function sendableForConversation(companyId: string, connectionId: string): Promise<Sendable> {
  return sendableConnection(await connectionById(companyId, connectionId));
}

/** The number an order of this country sends from, ready to send. */
export async function sendableForCountry(companyId: string, countryId: string | null | undefined): Promise<Sendable> {
  return sendableConnection(await connectionFor(companyId, countryId));
}

/** Safe serialization — never includes accessTokenEncrypted or env token. */
export async function serializeConnection(conn: WhatsAppConnectionRow | null) {
  if (!conn) return null;
  return {
    id: conn.id,
    wabaId: conn.wabaId,
    phoneNumberId: conn.phoneNumberId,
    phoneNumber: conn.phoneNumber,
    displayName: conn.displayName,
    status: await effectiveStatus(conn),
    dbStatus: conn.status,
    lastWebhookAt: conn.lastWebhookAt,
    lastMessageAt: conn.lastMessageAt,
    lastError: conn.lastError,
    countryId: conn.countryId ?? null,
    ownToken: ownsToken(conn),
    botEnabled: conn.botEnabled ?? null,
    botPersona: conn.botPersona ?? '',
  };
}
