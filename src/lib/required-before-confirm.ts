/**
 * «لازم قبل التأكيد» — WHAT A STORE WANTS ON AN ORDER BEFORE A GIRL MAY PRESS «أكّدت» (card v2, Part 5).
 *
 * Five things an order can be asked to carry: the call, the governorate, the area, the address, the pieces (colour/size). Each store keeps its own list
 * (`required-before-confirm-settings.ts`). A store that never wrote one gets `DEFAULT_REQUIRED` — exactly what the doors already refused before this
 * file existed (a logged call, a governorate, every piece chosen), so no store behaves differently until its owner adds the area or the address.
 *
 * PURE and client-safe: the card draws its chips and its button from the same functions the server refuses with, so the screen and the door cannot disagree.
 */

export const REQUIRED_FIELDS = ['CALL', 'GOVERNORATE', 'AREA', 'ADDRESS', 'PIECES'] as const;
export type RequiredField = (typeof REQUIRED_FIELDS)[number];

/** The owner's words for each, as the chips and the refusal say them. */
export const FIELD_WORDS_AR: Record<RequiredField, string> = {
  CALL: 'مكالمة',
  GOVERNORATE: 'المحافظة',
  AREA: 'المنطقة',
  ADDRESS: 'العنوان',
  PIECES: 'القطع',
};

/** What the doors asked before this list existed: the call, the governorate, the pieces. */
export const DEFAULT_REQUIRED: readonly RequiredField[] = ['CALL', 'GOVERNORATE', 'PIECES'];

/** The address is valid with five characters after trimming. */
export const ADDRESS_MIN_CHARS = 5;

export const REQUIRED_MISSING_CODE = 'REQUIRED_MISSING';

/** A stored value as this build understands it: known names only, once each, in the card's order. A missing or broken value is the default. */
export function parseRequired(raw: unknown): RequiredField[] {
  if (!Array.isArray(raw)) return [...DEFAULT_REQUIRED];
  const wanted = new Set(raw.filter((x): x is string => typeof x === 'string'));
  return REQUIRED_FIELDS.filter((f) => wanted.has(f));
}

export function addressIsValid(address: string | null | undefined): boolean {
  return (address ?? '').trim().length >= ADDRESS_MIN_CHARS;
}

/** What the order has now, as far as the list asks. */
export interface ConfirmFacts {
  /** She logged a call (or WhatsApp, or «الزبون ع الخط») on this order — the one the contact guards read. */
  hasCall: boolean;
  regionId: string | null | undefined;
  area: string | null | undefined;
  address: string | null | undefined;
  /** Some piece has no colour/size chosen (`variantRequired` is non-empty). */
  piecesMissing: boolean;
}

/** The fields of the list that the order still lacks, in the card's order. */
export function missingOf(required: readonly RequiredField[], facts: ConfirmFacts): RequiredField[] {
  const lacks: Record<RequiredField, boolean> = {
    CALL: !facts.hasCall,
    GOVERNORATE: !facts.regionId,
    AREA: (facts.area ?? '').trim() === '',
    ADDRESS: !addressIsValid(facts.address),
    PIECES: facts.piecesMissing,
  };
  return REQUIRED_FIELDS.filter((f) => required.includes(f) && lacks[f]);
}

/** «ما بينأكد — ناقص: المنطقة، العنوان» — the server's refusal. */
export function missingSentence(missing: readonly RequiredField[]): string {
  return `ما بينأكد — ناقص: ${missing.map((f) => FIELD_WORDS_AR[f]).join('، ')}`;
}

/** The yes button's own words: «أكّدت — ناقص المنطقة والعنوان», or «أكّدت» (drawn with the check icon, solid green) when nothing is missing. */
export function confirmButtonWords(missing: readonly RequiredField[]): string {
  return missing.length === 0 ? 'أكّدت' : `أكّدت — ناقص ${missing.map((f) => FIELD_WORDS_AR[f]).join(' و')}`;
}

/** The body a door answers with: the sentence, and the codes of what is missing (additive — a screen may draw chips from it). */
export function missingBody(missing: readonly RequiredField[]) {
  const sentence = missingSentence(missing);
  return { error: sentence, errorAr: sentence, code: REQUIRED_MISSING_CODE, missing: [...missing] };
}
