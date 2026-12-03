import { createHmac, timingSafeEqual } from 'node:crypto';

/**
 * «رابط التأكيد» — THE SIGNED LINK OF ONE ORDER, FOR SEVEN DAYS (2/12).
 *
 * Meta does not deliver a business WhatsApp to a Syrian (+963) number, and what a Syrian customer writes back to an agent
 * never reaches the system. So the confirmation must not depend on a message coming back: the agent sends this link from
 * her OWN WhatsApp, and the customer answers with one tap on a page of ours (`/c/<token>`).
 *
 * ── DERIVED, LIKE THE RATING LINK ──
 *
 * The token is an HMAC over the order's id and the link's expiry, keyed on the installation's own secret
 * (`APP_ENCRYPTION_KEY`, the key `review-link.ts` and `secrets.ts` already use — no new setting). Nothing is stored: a
 * column holding a credential is a column a backup copy hands to whoever reads it. Nobody outside can compute one, a link
 * cannot be made for an order that does not exist, and changing either the id or the expiry breaks the signature.
 *
 * ── WHAT THE URL CARRIES ──
 *
 * The order's id (a uuid — not the customer's name, phone, address or the order number), the expiry in base-36 seconds,
 * and 128 bits of signature. Nothing about the customer.
 *
 * ── AND WHAT IT DOES NOT DECIDE ──
 *
 * «Once» is the database's: the answer is written by a conditional write (`confirmLinkAnswer: null` in the WHERE), so a
 * second tap on a perfectly valid link reads the first answer back. A leaked link costs one answer about one order, which
 * the agent sees and calls about — never a cancellation, never a block.
 *
 * Rotating `APP_ENCRYPTION_KEY` invalidates every outstanding link: the documented cost of storing none, as for the rating
 * link. In production WITHOUT the key the link is refused rather than signed with a known string (`ConfirmLinkUnavailable`).
 */

/** How long a link answers. A customer reads WhatsApp late; a week is longer than any order waits for its call. */
export const CONFIRM_LINK_DAYS = 7;

const SEPARATOR = '.';

/** A uuid, which is the only shape an order id has here. */
const ORDER_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The whole token: the id, the expiry (base-36 seconds), 32 hex characters of signature. */
export const CONFIRM_LINK_TOKEN = /^[0-9a-f-]{36}\.[0-9a-z]{1,10}\.[0-9a-f]{32}$/i;

/** No key in production: the link is not offered (the agent's door answers 503 in words), never signed with a known string. */
export class ConfirmLinkUnavailable extends Error {
  constructor() {
    super('CONFIRM_LINK_KEY_MISSING');
  }
}

function key(): string | null {
  const k = process.env.APP_ENCRYPTION_KEY || process.env.WHATSAPP_ENCRYPTION_KEY;
  if (k) return k;
  return process.env.NODE_ENV === 'production' ? null : 'development_only_insecure_confirm_link_key';
}

function signature(secret: string, orderId: string, exp: string): string {
  // A label of its own: a rating-link signature (`review:<id>`) can never be replayed as a confirmation one.
  return createHmac('sha256', secret).update(`confirm-link:${orderId.toLowerCase()}:${exp}`).digest('hex').slice(0, 32);
}

/** The token for this order's link, valid for `CONFIRM_LINK_DAYS` from `now`. */
export function confirmLinkToken(orderId: string, now: Date = new Date()): { token: string; expiresAt: Date } {
  const secret = key();
  if (!secret) throw new ConfirmLinkUnavailable();
  if (!ORDER_ID.test(orderId)) throw new Error('CONFIRM_LINK_BAD_ORDER_ID');
  const expiresAt = new Date(now.getTime() + CONFIRM_LINK_DAYS * 86_400_000);
  const exp = Math.floor(expiresAt.getTime() / 1000).toString(36);
  return { token: `${orderId.toLowerCase()}${SEPARATOR}${exp}${SEPARATOR}${signature(secret, orderId, exp)}`, expiresAt };
}

/** Where the customer taps — a path; the screen puts its own origin in front of it. */
export function confirmLinkPath(token: string): string {
  return `/c/${token}`;
}

export type ConfirmLinkRead = { ok: true; orderId: string; expiresAt: Date } | { ok: false; reason: 'BAD' | 'EXPIRED' };

/**
 * The order this token is for — or why not.
 *
 * `BAD` for the wrong shape, a non-uuid id and a signature that does not match, all with the SAME answer (telling them apart
 * tells whoever is guessing which half they got right). `EXPIRED` only AFTER the signature held: by then the token is ours,
 * and the customer is owed «the link is old» rather than «the link is wrong».
 */
export function readConfirmLinkToken(token: unknown, now: Date = new Date()): ConfirmLinkRead {
  const BAD = { ok: false, reason: 'BAD' } as const;
  if (typeof token !== 'string' || !CONFIRM_LINK_TOKEN.test(token)) return BAD;
  const secret = key();
  if (!secret) return BAD;
  const [orderId, exp, given] = token.split(SEPARATOR);
  if (!ORDER_ID.test(orderId)) return BAD;

  // Constant time, for the reason `review-link.ts` gives: a comparison that leaks by the clock is a trap for the next caller.
  const expected = Buffer.from(signature(secret, orderId, exp.toLowerCase()), 'utf8');
  const actual = Buffer.from(given.toLowerCase(), 'utf8');
  if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) return BAD;

  const expiresAt = new Date(parseInt(exp, 36) * 1000);
  if (!Number.isFinite(expiresAt.getTime())) return BAD;
  if (now.getTime() > expiresAt.getTime()) return { ok: false, reason: 'EXPIRED' };
  return { ok: true, orderId: orderId.toLowerCase(), expiresAt };
}
