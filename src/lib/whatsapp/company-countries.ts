import type { Prisma } from '@prisma/client';
import { updateCompanySettings } from '../company-settings';
import type { db } from '../db';
import { ruleFor } from '../phone-rules';

type Client = Prisma.TransactionClient | typeof db;

/**
 * ═══════════════════════════════════════════════════════════════════════
 * «دول رقم الشركة» — WHICH COUNTRIES THE COMPANY'S WHATSAPP NUMBER SERVES (the owner, 08/12: «افصل واتساب الحالي عن متجر
 * سوريا وخليه متاح للأردن بس»).
 *
 * The connected Cloud API number is one number for the whole company. Until now every door that sends from it — the call
 * sheet's template, «قايمة الاسترجاع», «واتساب OMS» on an order or a customer, «محادثة جديدة», the inbox's replies and
 * template, the order bot, the shop's «زر واتساب» in API mode — reached any country. This setting names the countries it
 * serves; a customer outside them is refused at the door, in Arabic, and the agent writes from her own WhatsApp instead.
 *
 * Stored in `Company.settings.whatsappCompanyCountries` as `{ only: ["962"] }` (calling codes, digits). No key — today's
 * behaviour, every country — so nothing changes for a company until its owner picks.
 *
 * ── WHAT CANNOT BE TOLD ──
 *
 * Once a list is saved, a number whose country cannot be told (no calling code, an unknown one) is outside it. A read of the
 * settings document that fails is today's behaviour — every country — as a failed read of «بعد لا يرد» is today's screen:
 * an error changes nothing either way. (And Meta does not deliver business messages to Syria in any case.)
 * ═══════════════════════════════════════════════════════════════════════
 */
export const COMPANY_COUNTRIES_KEY = 'whatsappCompanyCountries';
export const COMPANY_COUNTRIES_CACHE_MS = 10_000;

const DIAL_CODE = /^[1-9][0-9]{0,3}$/;

export interface CompanyCountries {
  /** Calling codes the number serves; `null` = every country (no choice saved). */
  only: string[] | null;
}

export const COMPANY_COUNTRIES_ALL: CompanyCountries = Object.freeze({ only: null });

/** The refusal every door says. */
export const COUNTRY_NOT_SERVED_AR = 'رقم واتساب الشركة مش متاح لهالدولة — ابعتي من واتسابك.';
export const COUNTRY_NOT_SERVED_CODE = 'COUNTRY_NOT_SERVED';

const plain = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {});

/** A stored value as this build understands it. No key, or no list in it: every country. */
export function parseCompanyCountries(raw: unknown): CompanyCountries {
  if (raw === undefined || raw === null) return COMPANY_COUNTRIES_ALL;
  const list = plain(raw).only;
  if (!Array.isArray(list)) return COMPANY_COUNTRIES_ALL;
  return { only: [...new Set(list.filter((c): c is string => typeof c === 'string' && DIAL_CODE.test(c)))] };
}

/** Does the number serve the country with this calling code? */
export function servesDialCode(setting: CompanyCountries, dialCode: string | null | undefined): boolean {
  if (setting.only === null) return true;
  return !!dialCode && setting.only.includes(dialCode);
}

/**
 * Does the number serve this WhatsApp number (full international digits, as a conversation keys it)? Calling codes are a
 * prefix code — no code is the start of another — so the first digits name the country.
 */
export function servesNumber(setting: CompanyCountries, digits: string | null | undefined): boolean {
  if (setting.only === null) return true;
  const d = (digits ?? '').replace(/\D/g, '');
  return !!d && setting.only.some((code) => d.startsWith(code));
}

/** A save is checked whole and refused in Arabic. `only: null` is «every country» (the key is removed). */
export function validateCompanyCountries(raw: unknown): { ok: true; value: CompanyCountries } | { ok: false; errorAr: string } {
  const o = plain(raw);
  if (!raw || typeof raw !== 'object' || Object.keys(o).some((k) => k !== 'only') || !('only' in o)) {
    return { ok: false, errorAr: 'الإعداد غير مفهوم — أرسل الدول فقط.' };
  }
  if (o.only === null) return { ok: true, value: COMPANY_COUNTRIES_ALL };
  if (!Array.isArray(o.only)) return { ok: false, errorAr: 'الدول قائمة رموز اتصال.' };
  for (const c of o.only) {
    if (typeof c !== 'string' || !DIAL_CODE.test(c)) return { ok: false, errorAr: `رمز الدولة «${String(c)}» غير صالح.` };
  }
  return { ok: true, value: { only: [...new Set(o.only as string[])] } };
}

/** The company's own countries by calling code (its Country rows), one row per code — what the card offers. */
export async function companyDialCountries(client: Client, companyId: string): Promise<Array<{ dialCode: string; name: string }>> {
  const rows = await client.country.findMany({ where: { companyId }, select: { code: true, name: true }, orderBy: { name: 'asc' } });
  const seen = new Set<string>();
  const out: Array<{ dialCode: string; name: string }> = [];
  for (const r of rows) {
    const dialCode = ruleFor(r.code)?.dialCode;
    if (!dialCode || seen.has(dialCode)) continue;
    seen.add(dialCode);
    out.push({ dialCode, name: r.name });
  }
  return out;
}

const cache = new Map<string, { value: CompanyCountries; at: number }>();

/** This company's choice — cached; on a failed read, every country (see the head of this file). */
export async function companyCountries(client: Client, companyId: string, nowMs: number = Date.now()): Promise<CompanyCountries> {
  const hit = cache.get(companyId);
  if (hit && nowMs - hit.at < COMPANY_COUNTRIES_CACHE_MS) return hit.value;
  let value: CompanyCountries;
  try {
    const company = await client.company.findUnique({ where: { id: companyId }, select: { settings: true } });
    value = parseCompanyCountries((company?.settings ? JSON.parse(company.settings) : {})[COMPANY_COUNTRIES_KEY]);
  } catch {
    value = COMPANY_COUNTRIES_ALL;
  }
  cache.set(companyId, { value, at: nowMs });
  return value;
}

/** Forget what was read — a save does it, and so may a test. */
export function forgetCompanyCountries(companyId?: string): void {
  if (companyId) cache.delete(companyId);
  else cache.clear();
}

/** Save (already validated); only this key of the document is touched. Every country removes the key. */
export async function saveCompanyCountries(companyId: string, value: CompanyCountries): Promise<CompanyCountries> {
  const stored = await updateCompanySettings<{ only: string[] }>(companyId, COMPANY_COUNTRIES_KEY, () =>
    value.only === null ? undefined : { only: value.only }
  );
  const saved = parseCompanyCountries(stored);
  cache.set(companyId, { value: saved, at: Date.now() });
  return saved;
}
