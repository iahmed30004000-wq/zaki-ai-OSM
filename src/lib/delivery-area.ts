import { foldArabic } from './address';
import { courierAreasIn } from './couriers/places';
import { bostaAreasIn } from './couriers/bosta-places';
import { AREA_SUGGESTION_MIN_CHARS, PICK_GOVERNORATE_FIRST_AR } from './delivery-area-words';
import { areaListRef, listedIn, type ListedArea } from './area-list';

/**
 * «المنطقة» OF AN ORDER — WHERE IT COMES FROM AND WHAT IS ACCEPTED (card v2, Part 5). Pure; the doors hand it the facts they read.
 *
 *   · SY — Basha's list: the cities and villages under the region that matches the order's governorate (`courierAreasIn`: exact equality after folding). Only those names are accepted.
 *   · JO — no courier list yet. With a store list («قايمة المناطق», `area-list.ts`): only its areas for the governorate. Without one: any text, saved with no reference, and the
 *     suggestions are the areas the store's earlier orders used in the same governorate, most used first.
 *   · EG — Bosta's list (`couriers/bosta-places`): the districts they deliver to under the order's governorate. Only those names are accepted, and the order
 *     keeps the district's id (`bosta:<id>`) — Bosta refuses a parcel without one of its own districts.
 *   · any other country — any text, no reference.
 *
 * A typed name is matched by FOLDED «contains» inside the governorate's own places (never across governorates).
 */

// The two the browser box needs live in a file of their own, so the box does not carry the courier lists (see there).
export { AREA_SUGGESTION_MIN_CHARS, PICK_GOVERNORATE_FIRST_AR };
export const AREA_SUGGESTION_MAX_ROWS = 8;
export const NO_AREA_BY_THAT_NAME_AR = 'ما في منطقة بهالاسم عند شركة الشحن';
export const AREA_MAX_CHARS = 120;

export interface AreaScope {
  /** `Country.code` of the order's country. */
  countryCode: string;
  /** The order's governorate (`Region.name`), or null when it has none. */
  governorate: string | null;
  /** The store's own list; empty = none. */
  storeList: readonly ListedArea[];
  /** The areas the store's earlier orders used in this governorate, most used first. */
  used: readonly string[];
}

export interface AreaRow {
  name: string;
  /** The list entry it came from; null for a free text. */
  ref: string | null;
}

export type AreaSuggestions = { rows: AreaRow[]; notice: 'PICK_GOVERNORATE' | 'NO_MATCH' | null };

const SY = 'SY';
const JO = 'JO';
const EG = 'EG';

/** The places the order's list offers for its governorate — null when this order has no list at all (free text is accepted). */
function listedPlaces(scope: AreaScope): AreaRow[] | null {
  const g = scope.governorate ?? '';
  if (scope.countryCode === SY) return courierAreasIn('BASHA', g).map((a) => ({ name: a.name, ref: a.ref }));
  if (scope.countryCode === EG) return bostaAreasIn(g);
  if (scope.countryCode === JO && scope.storeList.length > 0) return listedIn(scope.storeList, g).map((e) => ({ name: e.area, ref: areaListRef(e) }));
  return null;
}

/** What a girl sees under the box after she typed `q`. */
export function areaSuggestions(scope: AreaScope, q: string): AreaSuggestions {
  if (!scope.governorate) return { rows: [], notice: 'PICK_GOVERNORATE' };
  const typed = foldArabic(q);
  if (typed.length < AREA_SUGGESTION_MIN_CHARS) return { rows: [], notice: null };
  const listed = listedPlaces(scope);
  const pool: AreaRow[] = listed ?? scope.used.map((name) => ({ name, ref: null }));
  const starts: AreaRow[] = [];
  const inside: AreaRow[] = [];
  for (const row of pool) {
    const f = foldArabic(row.name);
    if (f.startsWith(typed)) starts.push(row);
    else if (f.includes(typed)) inside.push(row);
  }
  const rows = [...starts, ...inside].slice(0, AREA_SUGGESTION_MAX_ROWS);
  // «ما في منطقة بهالاسم» is for a LIST that does not hold the text; free text with no history is simply allowed.
  return { rows, notice: rows.length === 0 && listed ? 'NO_MATCH' : null };
}

export type AreaCheck = { ok: true; name: string; ref: string | null } | { ok: false; errorAr: string; code: 'AREA_NEEDS_GOVERNORATE' | 'AREA_NOT_IN_LIST' | 'AREA_TOO_LONG' };

/** May this text be the order's area? On a list it must be one of its names (and then carries its reference); free text is saved with no reference. */
export function checkArea(scope: AreaScope, area: string): AreaCheck {
  const name = area.trim().replace(/\s+/g, ' ');
  if (name.length > AREA_MAX_CHARS) return { ok: false, code: 'AREA_TOO_LONG', errorAr: 'اسم المنطقة طويل.' };
  if (!scope.governorate) return { ok: false, code: 'AREA_NEEDS_GOVERNORATE', errorAr: PICK_GOVERNORATE_FIRST_AR };
  const listed = listedPlaces(scope);
  if (!listed) return { ok: true, name, ref: null };
  const f = foldArabic(name);
  const hit = listed.find((r) => foldArabic(r.name) === f);
  if (!hit) return { ok: false, code: 'AREA_NOT_IN_LIST', errorAr: NO_AREA_BY_THAT_NAME_AR };
  return { ok: true, name: hit.name, ref: hit.ref };
}
