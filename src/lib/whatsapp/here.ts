import { cookies } from 'next/headers';
import { db } from '../db';
import { CONTEXT_COOKIE, readSelection } from '../geo-context';
import { ruleFor } from '../phone-rules';
import { companyCountries, servesDialCode, type CompanyCountries } from './company-countries';

/**
 * ═══════════════════════════════════════════════════════════════════════
 * «الواتساب للأردن بس، وما يشتغل بسوريا» (the owner, 09/12) — IS THE COMPANY'S WHATSAPP HERE, IN THE STORE I AM STANDING IN?
 *
 * `company-countries.ts` (#683) stopped every SEND from the company's number to a country it does not serve. This is the
 * other half: what a person SEES. Standing in a store of a country the number does not serve (Syria), the inbox shows no
 * conversation and says why, a single thread is not found, and «واتساب OMS» is not offered. Standing in a store of a served
 * country (Jordan), the inbox lists only the conversations of the served countries' numbers.
 *
 * The store comes from the person's own context cookie (the same signed selection `requireContext` reads); only its
 * country is looked up, once a minute per country — the inbox polls every few seconds and this must stay one cheap read.
 *
 * No choice saved (`only: null`) is today's behaviour: everywhere, every conversation, and no cookie or country is read.
 * With a choice saved, a person whose store cannot be told (no cookie, a cookie not theirs) is not «here».
 * ═══════════════════════════════════════════════════════════════════════
 */
export interface WhatsappHere {
  /** May this person use the company's WhatsApp in the store they are standing in? */
  here: boolean;
  /** The served calling codes; `null` = every country. */
  only: CompanyCountries['only'];
}

const CODE_TTL_MS = 60_000;
const codes = new Map<string, { code: string | null; at: number }>();

async function countryCodeOf(companyId: string, countryId: string, nowMs: number): Promise<string | null> {
  const key = `${companyId}:${countryId}`;
  const hit = codes.get(key);
  if (hit && nowMs - hit.at < CODE_TTL_MS) return hit.code;
  const row = await db.country.findFirst({ where: { id: countryId, companyId }, select: { code: true } });
  const code = row?.code ?? null;
  codes.set(key, { code, at: nowMs });
  return code;
}

export async function whatsappHere(userId: string, companyId: string, nowMs: number = Date.now()): Promise<WhatsappHere> {
  const setting = await companyCountries(db, companyId);
  if (setting.only === null) return { here: true, only: null };
  try {
    const jar = await cookies();
    const sel = await readSelection(userId, jar.get(CONTEXT_COOKIE)?.value);
    if (!sel?.countryId) return { here: false, only: setting.only };
    const code = await countryCodeOf(companyId, sel.countryId, nowMs);
    return { here: servesDialCode(setting, ruleFor(code ?? '')?.dialCode ?? null), only: setting.only };
  } catch {
    return { here: false, only: setting.only };
  }
}

/**
 * The inbox's filter for the served countries' numbers — `null` when every country is served (no filter at all). An empty
 * list matches nothing.
 */
export function servedPhonesWhere(only: CompanyCountries['only']): { OR: Array<{ customerPhone: { startsWith: string } }> } | { id: { in: string[] } } | null {
  if (only === null) return null;
  if (only.length === 0) return { id: { in: [] } };
  return { OR: only.map((code) => ({ customerPhone: { startsWith: code } })) };
}

/** The words every screen says in a store the number does not serve. */
export const NOT_HERE_AR = 'واتساب الشركة مش متاح بهالدولة — بس بالدول المعلّمة بـ«دول رقم الشركة».';
