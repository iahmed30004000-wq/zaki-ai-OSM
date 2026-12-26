import bostaDistricts from '../../../reference/couriers/bosta-districts.json';
import { foldArabic } from '../address';

/**
 * BOSTA'S OWN LIST OF PLACES (EGYPT) — WHAT «المنطقة» OFFERS FOR AN EGYPTIAN ORDER, AND WHAT A PARCEL IS ADDRESSED TO.
 *
 * Bosta refuses a parcel without a district of THEIR list: `dropOffAddress` needs `districtId` (or `cityId` with a
 * `districtName` they recognise — their own docs, `AddressCreateDelivery`, «oneOf districtId | districtName + cityId»).
 * A typed street is not enough. So an Egyptian order's area is picked from this list, the order keeps the district's id
 * (`bosta:<districtId>` in `deliveryAreaRef`), and the press sends that id — never a name matched at send time.
 *
 * ── WHERE THE LIST COMES FROM ──
 *
 * `reference/couriers/bosta-districts.json` is a snapshot of their PUBLIC endpoint `GET /api/v2/cities/getAllDistricts`
 * (no key needed), kept to the districts they deliver to (`dropOffAvailability`). To refresh it, see the README of this
 * folder. A district they add later is simply not offered until the snapshot is refreshed; one they drop is refused by
 * them with their own words (error 3003), which the press shows.
 *
 * ── GOVERNORATE → THEIR CITIES ──
 *
 * Their «city» is our governorate, by their own code (EG-01 … EG-28). One exception: «الساحل الشمالي» (EG-03) is a city
 * of theirs and no governorate of ours; its districts (El Alamein, Sidi Abdel Rahman…) are offered under «مطروح». Their
 * «شمال سيناء» (EG-27) has no district they deliver to, so it offers nothing and an order there cannot be sent with Bosta.
 * The table is keyed by the governorate's FOLDED name (`foldArabic`): «بورسعيد» and «بور سعيد», «الإسكندرية» and
 * «الاسكندريه» are one place; equality only, never «contains».
 *
 * SERVER ONLY: the list is ~3000 rows. The confirmation box asks the server (`fill-hints`), it is never sent whole.
 */

interface RawDistrict {
  id: string;
  name: string;
  nameAr: string;
  zoneAr: string;
}

interface RawCity {
  id: string;
  code: string;
  name: string;
  nameAr: string;
  districts: RawDistrict[];
}

const CITIES = bostaDistricts as RawCity[];

/** Our governorate (as written on the regions screen) → Bosta's city codes. */
const GOVERNORATE_CODES: Record<string, string[]> = {
  'القاهرة': ['EG-01'],
  'الإسكندرية': ['EG-02'],
  'البحيرة': ['EG-04'],
  'الدقهلية': ['EG-05'],
  'القليوبية': ['EG-06'],
  'الغربية': ['EG-07'],
  'كفر الشيخ': ['EG-08'],
  'المنوفية': ['EG-09'],
  'الشرقية': ['EG-10'],
  'الإسماعيلية': ['EG-11'],
  'السويس': ['EG-12'],
  'بورسعيد': ['EG-13'],
  'دمياط': ['EG-14'],
  'الفيوم': ['EG-15'],
  'بني سويف': ['EG-16'],
  'أسيوط': ['EG-17'],
  'سوهاج': ['EG-18'],
  'المنيا': ['EG-19'],
  'قنا': ['EG-20'],
  'أسوان': ['EG-21'],
  'الأقصر': ['EG-22'],
  'البحر الأحمر': ['EG-23'],
  'الوادي الجديد': ['EG-24'],
  'الجيزة': ['EG-25'],
  'جنوب سيناء': ['EG-26'],
  'شمال سيناء': ['EG-27'],
  'مطروح': ['EG-28', 'EG-03'],
};

/** The spelling every lookup here uses: «بور سعيد» = «بورسعيد». */
const key = (governorate: string): string => foldArabic(governorate).replace(/\s+/g, '');

const CODES_BY_GOVERNORATE = new Map<string, string[]>(
  Object.entries(GOVERNORATE_CODES).map(([g, codes]) => [key(g), codes]),
);

/** A district as the press needs it: their city (name + id) and their district id. */
export interface BostaDistrict {
  districtId: string;
  /** The name the order shows («مدينة نصر»), Arabic where they have it. */
  name: string;
  cityId: string;
  /** Their city's English name — what `dropOffAddress.city` is written with in their own examples («Helwan», «Cairo»). */
  cityName: string;
}

/** An area the box offers: the name shown, and the reference the order keeps. */
export interface BostaArea {
  name: string;
  ref: string;
}

export const BOSTA_REF_PREFIX = 'bosta:';

const BY_ID = new Map<string, BostaDistrict>();
for (const c of CITIES) {
  for (const d of c.districts) {
    BY_ID.set(d.id, { districtId: d.id, name: d.nameAr || d.name, cityId: c.id, cityName: c.name });
  }
}

const AREAS = new Map<string, BostaArea[]>();

/**
 * THE AREAS OF ONE GOVERNORATE: every district Bosta delivers to under its cities, Arabic name first.
 *
 * A name the list holds twice in one governorate (their «الحي الأول» exists in several zones) is told apart by its zone
 * («الحي الأول (الشيخ زايد)»), and by the English name when the zone does not tell either — two districts must never
 * read as one, or the girl's pick could send the parcel to the other one. A governorate we have no table entry for, or
 * one where they deliver nowhere, answers nothing.
 */
export function bostaAreasIn(governorate: string): BostaArea[] {
  const k = key(governorate ?? '');
  if (!k) return [];
  const cached = AREAS.get(k);
  if (cached) return cached;

  const codes = CODES_BY_GOVERNORATE.get(k) ?? [];
  const rows = CITIES.filter((c) => codes.includes(c.code)).flatMap((c) => c.districts);

  const count = new Map<string, number>();
  for (const d of rows) {
    const f = foldArabic(d.nameAr || d.name);
    count.set(f, (count.get(f) ?? 0) + 1);
  }
  const withZone = (d: RawDistrict) => {
    const base = d.nameAr || d.name;
    return d.zoneAr && foldArabic(d.zoneAr) !== foldArabic(base) ? `${base} (${d.zoneAr})` : base;
  };
  const zoned = rows.map((d) => ({ d, name: count.get(foldArabic(d.nameAr || d.name))! > 1 ? withZone(d) : d.nameAr || d.name }));

  const again = new Map<string, number>();
  for (const z of zoned) again.set(foldArabic(z.name), (again.get(foldArabic(z.name)) ?? 0) + 1);

  const out: BostaArea[] = zoned.map(({ d, name }) => ({
    name: again.get(foldArabic(name))! > 1 ? `${name} — ${d.name}` : name,
    ref: `${BOSTA_REF_PREFIX}${d.id}`,
  }));
  AREAS.set(k, out);
  return out;
}

/** The district an order's `deliveryAreaRef` names, or null when it is not one of Bosta's (free text, another list). */
export function bostaDistrictOf(ref: string | null | undefined): BostaDistrict | null {
  if (!ref || !ref.startsWith(BOSTA_REF_PREFIX)) return null;
  return BY_ID.get(ref.slice(BOSTA_REF_PREFIX.length)) ?? null;
}

/** True when the governorate maps to one of their cities (used by the tests to hold the table to the regions we made). */
export function bostaKnowsGovernorate(governorate: string): boolean {
  return CODES_BY_GOVERNORATE.has(key(governorate));
}
