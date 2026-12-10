import { foldArabic } from './address';

/**
 * «قايمة المناطق» — A STORE'S OWN LIST OF AREAS, «المحافظة | المنطقة» ONE PER LINE (card v2, Part 5).
 *
 * Jordan has no courier list in this repository yet, so the owner can paste his own. When a store has a list, only the areas on it are accepted for an order of that store
 * (inside the order's governorate); a store with no list takes free text (and suggests the areas its earlier orders used). Pure: parsing, folding and matching live here,
 * the setting door and the order door read them.
 */

export interface ListedArea {
  governorate: string;
  area: string;
}

export const MAX_LISTED_AREAS = 5000;
export const MAX_AREA_NAME = 80;

export type AreaListParse = { ok: true; entries: ListedArea[] } | { ok: false; errorAr: string; line?: number };

/** The text the owner pasted or uploaded: blank lines are skipped, every other line must be «المحافظة | المنطقة». */
export function parseAreaLines(text: unknown): AreaListParse {
  if (typeof text !== 'string') return { ok: false, errorAr: 'القايمة لازم تكون نص: كل سطر «المحافظة | المنطقة».' };
  const entries: ListedArea[] = [];
  const seen = new Set<string>();
  const lines = text.split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i].trim();
    if (!raw) continue;
    const parts = raw.split('|').map((p) => p.trim());
    if (parts.length !== 2 || !parts[0] || !parts[1]) {
      return { ok: false, line: i + 1, errorAr: `السطر ${i + 1} مش بالشكل «المحافظة | المنطقة».` };
    }
    if (parts[0].length > MAX_AREA_NAME || parts[1].length > MAX_AREA_NAME) {
      return { ok: false, line: i + 1, errorAr: `السطر ${i + 1}: الاسم أطول من ${MAX_AREA_NAME} حرف.` };
    }
    const key = `${foldArabic(parts[0])}|${foldArabic(parts[1])}`;
    if (seen.has(key)) continue;
    seen.add(key);
    entries.push({ governorate: parts[0], area: parts[1] });
    if (entries.length > MAX_LISTED_AREAS) return { ok: false, errorAr: `القايمة أكبر من ${MAX_LISTED_AREAS} منطقة.` };
  }
  return { ok: true, entries };
}

/** A stored list as this build understands it — anything broken is «no list». */
export function parseStoredAreaList(raw: unknown): ListedArea[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((e): e is ListedArea => !!e && typeof (e as ListedArea).governorate === 'string' && typeof (e as ListedArea).area === 'string')
    .slice(0, MAX_LISTED_AREAS)
    .map((e) => ({ governorate: e.governorate, area: e.area }));
}

/** The text form of a list, to show it back in the box. */
export function areaListText(entries: readonly ListedArea[]): string {
  return entries.map((e) => `${e.governorate} | ${e.area}`).join('\n');
}

/** The reference a listed area carries on the order: its folded governorate and name — stable when the list is re-uploaded in another order. */
export function areaListRef(entry: ListedArea): string {
  return `store:${foldArabic(entry.governorate)}|${foldArabic(entry.area)}`;
}

/** The areas of one governorate (exact equality after folding — never «contains» on the governorate). */
export function listedIn(entries: readonly ListedArea[], governorate: string): ListedArea[] {
  const g = foldArabic(governorate);
  return entries.filter((e) => foldArabic(e.governorate) === g);
}
