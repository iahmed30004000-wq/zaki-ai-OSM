import { apiJson } from '../api-client';

/**
 * The screens' copy of «is the company's WhatsApp here?» (`/api/whatsapp/here`, `here.ts`) — asked once a minute per tab at
 * most, however many contact strips a list draws. A failed read is `null`: the strip then offers what it always offered and
 * the server's own door refuses what it must (`company-countries.ts`).
 */
export interface WhatsappHereView {
  here: boolean;
  only: string[] | null;
}

const TTL_MS = 60_000;
let cached: { at: number; value: Promise<WhatsappHereView | null> } | null = null;

export function loadWhatsappHere(nowMs: number = Date.now()): Promise<WhatsappHereView | null> {
  if (!cached || nowMs - cached.at > TTL_MS) {
    cached = { at: nowMs, value: apiJson<WhatsappHereView>('/api/whatsapp/here').catch(() => null) };
  }
  return cached.value;
}

/** Forget the copy — a store switch may, and so may a test. */
export function forgetWhatsappHereView(): void {
  cached = null;
}

/**
 * Is this customer's number one the company's WhatsApp serves, here? A number typed with + or 00 names its own country;
 * a local one is the strip's country (`countryCode`, digits). Not knowing the view (loading, failed): yes — the server decides.
 */
export function servedHere(view: WhatsappHereView | null | undefined, phone: string | null | undefined, countryCode: string | null | undefined): boolean {
  if (!view) return true;
  if (!view.here) return false;
  if (view.only === null) return true;
  const raw = (phone ?? '').trim();
  const digits = raw.replace(/\D/g, '');
  const intl = raw.startsWith('+') ? digits : raw.startsWith('00') ? digits.slice(2) : '';
  const target = intl || (countryCode ?? '').replace(/\D/g, '');
  return !!target && view.only.some((code) => target.startsWith(code));
}
