/**
 * «تأكدت من السعر» — A CHANGED COUNT OF PIECES NEVER CARRIES THE OLD PRICE ALONG (the owner, 6/12).
 *
 * Orders shipped with the wrong amount to collect because the number of pieces moved and the price of the line stayed, or was
 * divided: «٣ بـ٢٥» made one piece and read 8.33 (SY1-2026-0980); a piece typed down in the discount box to 15 when its offer is 12
 * (1112 · 1034 · 0843). The rule is the agent's, not a gate on the order:
 *
 *   · choosing an offer (or swapping one for another) puts the price from the offer, nothing to confirm;
 *   · changing the count — the +, the −, a number typed in the count box, or taking the offer off and putting a piece by hand —
 *     empties the line's price box, and the line is saved only when she has typed the price AND pressed «تأكدت من السعر»;
 *   · anything else (a colour, a size, the address, a note) does not touch the price; the discount box stays free.
 *
 * The screen does the asking. This file is what the SERVER holds the screen to — so an old client, or another one, cannot
 * send a new count with a price nobody looked at: a line whose quantity differs from the stored one must arrive with an
 * OFFER's price for that count, or with a typed price and the word that she checked it.
 *
 * REVISED 7/12 (the owner): a changed count first looks for a VISIBLE offer with exactly that many pieces — found, its price goes in
 * by itself, nothing to confirm (the default one if several); not found, the price is emptied and «تأكدت من السعر» is asked. A
 * hidden offer never lands by itself. The price of a count with no offer is that count's price, not a price edit: a person without
 * `orders.change_price` may type it, and the audit line says who, how many, what price. Pure, no database: the doors read the stored lines and pass them in.
 */

export const PRICE_NOT_CONFIRMED_CODE = 'PRICE_NOT_CONFIRMED';

export const PRICE_NOT_CONFIRMED_AR =
  'غيّرتِ عدد القطع — اكتبي السعر الجديد للسطر وكبّسي «تأكدت من السعر» قبل ما ينحفظ الطلب.';

/** The raising of a change request with a new count and no price of its own. */
export const PRICE_NOT_TYPED_AR =
  'غيّرتِ عدد القطع بطلب تعديل مؤكَّد — لازم السعر الجديد للسطر ينكتب معه ويتأكد («تأكدت من السعر»)، ما بنحسبه عنك.';

/**
 * A VISIBLE OFFER, as the door reads it (`activeOffersForProducts`, hidden ones excluded): the paid pieces it is for and the
 * price the line's box holds for it (`listPrice ?? price` — the same figure the editor puts). Listed in the product's saved order.
 */
export interface VisibleOffer {
  productId: string;
  quantity: number;
  price: number;
  isDefault?: boolean;
}

/**
 * THE PRICE A COUNT TAKES BY ITSELF (the owner, 7/12): the visible offer of the product with exactly that many pieces — the
 * default one if several, else the first in the saved order — or none. A hidden offer is never in the list, so it never lands
 * on a line by itself (it is for the manual discount only).
 */
export function offerPriceForCount(offers: readonly VisibleOffer[], productId: string, quantity: number): number | null {
  const same = offers.filter((o) => o.productId === productId && o.quantity === quantity);
  const pick = same.find((o) => o.isDefault) ?? same[0];
  return pick ? pick.price : null;
}

/**
 * WHAT A LINE WHOSE COUNT CHANGED IS, on the door:
 *   · `OFFER`       — its price is a visible offer's price for that count: the system's price, nothing to confirm;
 *   · `TYPED`       — no visible offer has that count and she typed the price AND pressed «تأكدت من السعر» (the price of the
 *                     new count, not a price edit: needs no `orders.change_price`, and the audit line says who, count, price);
 *   · `OVERRIDE`    — a visible offer has that count but she typed another price and pressed: a price change (`change_price`);
 *   · `UNCONFIRMED` — no price, or a price nobody pressed for: refused.
 */
export type CountVerdict = 'OFFER' | 'TYPED' | 'OVERRIDE' | 'UNCONFIRMED';

export function countLineVerdict(
  line: { productId: string; quantity: number; unitPrice?: number | null; priceChecked?: boolean },
  offers: readonly VisibleOffer[],
  minorUnit: number
): CountVerdict {
  const unit = 1 / 10 ** Math.max(0, minorUnit);
  const same = offers.filter((o) => o.productId === line.productId && o.quantity === line.quantity);
  const typed = typeof line.unitPrice === 'number' && Number.isFinite(line.unitPrice) ? line.unitPrice : null;
  if (typed !== null && same.some((o) => Math.abs(o.price - typed) <= unit / 2)) return 'OFFER';
  if (line.priceChecked !== true || typed === null) return 'UNCONFIRMED';
  return same.length === 0 ? 'TYPED' : 'OVERRIDE';
}

/**
 * The verdict of every incoming line whose count differs from the stored line of the same product (matched product by product,
 * in order, so two lines of one product answer each for its own count). A line with no stored counterpart is a product she
 * ADDED — priced by the catalogue when she picked it — and an unchanged count is not asked: neither appears.
 */
export function countVerdicts(
  stored: ReadonlyArray<{ productId: string; quantity: number }>,
  incoming: ReadonlyArray<{ productId: string; quantity: number; unitPrice?: number | null; priceChecked?: boolean }>,
  offers: readonly VisibleOffer[],
  minorUnit: number
): Map<number, CountVerdict> {
  const free = [...stored];
  const out = new Map<number, CountVerdict>();
  incoming.forEach((line, i) => {
    const at = free.findIndex((s) => s.productId === line.productId);
    if (at < 0) return;
    const [was] = free.splice(at, 1);
    if (was.quantity !== line.quantity) out.set(i, countLineVerdict(line, offers, minorUnit));
  });
  return out;
}

/** The incoming lines (by position) whose new count has neither an offer's price nor a typed, pressed one. */
export function unconfirmedCountChanges(
  stored: ReadonlyArray<{ productId: string; quantity: number }>,
  incoming: ReadonlyArray<{ productId: string; quantity: number; unitPrice?: number | null; priceChecked?: boolean }>,
  offers: readonly VisibleOffer[] = [],
  minorUnit = 2
): number[] {
  return [...countVerdicts(stored, incoming, offers, minorUnit)].filter(([, v]) => v === 'UNCONFIRMED').map(([i]) => i);
}
