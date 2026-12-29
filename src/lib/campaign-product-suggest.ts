/**
 * «اقتراح منتج للحملة» — A SUGGESTION THE OWNER CONFIRMS, NEVER A GUESS THAT IS WRITTEN (26/12).
 *
 * The campaigns import creates a row for each platform campaign with NO product, on purpose: `import.ts` never guesses a product
 * from a name. A store with hundreds of them then has «بلا منتج» on every card. This reads the NAMES the store already has — the
 * campaign's and each product's — and proposes the product whose name sits inside the campaign's name. It writes nothing: the
 * screen shows the proposals, the person ticks the ones that are right (and may change the product), and only then the bulk door
 * writes `Campaign.productId`.
 *
 * THE RULE, and its one number (the screen's, editable): a product is proposed for a campaign when its normalised name — at least
 * `minChars` characters long — is a substring of the campaign's normalised name. When several products match, the LONGEST name
 * wins; two different products of the same length are ambiguous and NO proposal is made (the person picks).
 * Normalising = lower case · no diacritics or tatweel · alef/ya/ta-marbuta variants folded · every run of other punctuation a single space.
 */

export const SUGGEST_MIN_CHARS = { min: 2, max: 20, default: 4 } as const;

/** The editable number, clamped to what the rule allows; anything that is not a whole number is the default. */
export function readMinChars(raw: unknown): number {
  const n = typeof raw === 'string' ? (raw.trim() === '' ? NaN : Number(raw)) : typeof raw === 'number' ? raw : NaN;
  if (!Number.isInteger(n)) return SUGGEST_MIN_CHARS.default;
  return Math.min(SUGGEST_MIN_CHARS.max, Math.max(SUGGEST_MIN_CHARS.min, n));
}

export function normalizeName(s: string): string {
  return s
    .toLocaleLowerCase('ar')
    .normalize('NFKC')
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

export interface SuggestCampaign { id: string; name: string }
export interface SuggestProduct { id: string; name: string }
export interface ProductSuggestion { campaignId: string; productId: string; productName: string }

export function suggestProducts(campaigns: readonly SuggestCampaign[], products: readonly SuggestProduct[], minChars: number = SUGGEST_MIN_CHARS.default): ProductSuggestion[] {
  const need = readMinChars(minChars);
  const named = products
    .map((p) => ({ ...p, key: normalizeName(p.name) }))
    .filter((p) => p.key.length >= need)
    .sort((a, b) => b.key.length - a.key.length || (a.id < b.id ? -1 : 1));
  const out: ProductSuggestion[] = [];
  for (const c of campaigns) {
    // Whole words, so a short product name is not found inside a longer word: the name is padded with spaces on both sides.
    const hay = ` ${normalizeName(c.name)} `;
    const hits = named.filter((p) => hay.includes(` ${p.key} `));
    if (hits.length === 0) continue;
    const longest = hits[0].key.length;
    const top = hits.filter((p) => p.key.length === longest);
    if (new Set(top.map((p) => p.id)).size !== 1) continue; // ambiguous: the person chooses
    out.push({ campaignId: c.id, productId: top[0].id, productName: top[0].name });
  }
  return out;
}
