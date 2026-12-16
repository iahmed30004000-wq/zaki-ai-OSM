import { NextResponse } from 'next/server';
import { erpBaseOf } from './erp-base';
import { moneyModeOf, type MoneyModeClient } from './money-mode';

/**
 * THE PARTNERS CARD LEAVES THE ORDER SYSTEM (S31) — for a country whose money mode is ON, the partners and their draws live in the ERP.
 *
 *   · a WRITE on the partners doors (save the list, a draw, the backfill of old draws' equivalents, the standing amounts) answers `409 MOVED_TO_ERP` with a plain Arabic sentence, the link's
 *     words and — when the owner has saved the ERP's address on «الربط» — the link; nothing is written;
 *   · a READ (the list, the statement the profit screen prints, the withdrawals dashboard) keeps answering exactly what it answered and only ADDS `movedToErp: { … }`, so the screens that depend on
 *     those figures do not break and the two screens of the partners (`PartnersCard`, `PartnersSection`) can draw the banner «انتقلت للإدارة العامة»;
 *   · OFF and SHADOW, and anything unreadable: nothing is read but the mode, nothing is added, every door is today's.
 *
 * The link is the ERP's address from the sealed site setting (`ERP_BASE_URL`), accepted only if `erpBaseOf` says it is a name a server may dial; with none the link is `null` and the screens say it in plain words.
 * No wallet, no figure of the ERP is read here.
 */
export const MOVED_TO_ERP = 'MOVED_TO_ERP';
export const MOVED_TO_ERP_BANNER_AR = 'انتقلت للإدارة العامة';
export const MOVED_TO_ERP_LINK_AR = 'افتح الإدارة العامة';
const MOVED_SENTENCE_AR = 'الشركاء وسحوباتهم انتقلوا للإدارة العامة — سجّلها من هناك. هون بتقدر تشوف بس.';

export interface MovedToErp {
  code: typeof MOVED_TO_ERP;
  /** The sentence a refused write answers and a screen may show under the banner. */
  error: string;
  banner: string;
  /** The words of the link. */
  linkText: string;
  /** The ERP's address, or `null` when none is saved (the screens then show the words only). */
  link: string | null;
}

/** `null` unless the country's money mode is ON. Never throws; the address is read only when the country is ON. */
export async function partnersMovedToErp(client: MoneyModeClient, countryId: string | null | undefined): Promise<MovedToErp | null> {
  if ((await moneyModeOf(client, countryId)) !== 'ON') return null;
  let link: string | null = null;
  try {
    // loaded here: an OFF country (every country today) must not pull the settings store into the partners doors
    const { getSiteSetting } = await import('../integration-settings');
    link = erpBaseOf(await getSiteSetting('ERP_BASE_URL'));
  } catch {
    link = null;
  }
  return { code: MOVED_TO_ERP, error: MOVED_SENTENCE_AR, banner: MOVED_TO_ERP_BANNER_AR, linkText: MOVED_TO_ERP_LINK_AR, link };
}

/** The refusal of a WRITE on a country that is ON: 409, the code, the sentence, the link. Nothing was written. */
export const movedToErpResponse = (m: MovedToErp) => NextResponse.json({ error: m.error, code: m.code, movedToErp: m }, { status: 409 });

/** A READ's own answer, with the marker added only when the country is ON (an object answer is spread, never mutated). */
export const withMovedToErp = <T extends object>(answer: T, m: MovedToErp | null): T | (T & { movedToErp: MovedToErp }) => (m ? { ...answer, movedToErp: m } : answer);
