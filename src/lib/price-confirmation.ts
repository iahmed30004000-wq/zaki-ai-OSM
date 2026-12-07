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
 * send a new count with a price nobody looked at: a line whose quantity differs from the stored one must arrive with its
 * price and with the word that she checked it. Pure, no database: the doors read the stored lines and pass them in.
 */

export const PRICE_NOT_CONFIRMED_CODE = 'PRICE_NOT_CONFIRMED';

export const PRICE_NOT_CONFIRMED_AR =
  'غيّرتِ عدد القطع — اكتبي السعر الجديد للسطر وكبّسي «تأكدت من السعر» قبل ما ينحفظ الطلب.';

/** The raising of a change request with a new count and no price of its own. */
export const PRICE_NOT_TYPED_AR =
  'غيّرتِ عدد القطع بطلب تعديل مؤكَّد — لازم السعر الجديد للسطر ينكتب معه ويتأكد («تأكدت من السعر»)، ما بنحسبه عنك.';

/**
 * The incoming lines (by position) whose count differs from the stored line of the same product and whose price was not
 * checked. A line with no stored counterpart is a product she ADDED — priced by the catalogue when she picked it, so it is not
 * a count change; the stored lines are matched to the incoming ones product by product, in order, so two lines of one
 * product are two lines and each answers for its own count.
 */
export function unconfirmedCountChanges(
  stored: ReadonlyArray<{ productId: string; quantity: number }>,
  incoming: ReadonlyArray<{ productId: string; quantity: number; priceChecked?: boolean }>
): number[] {
  const free = [...stored];
  const out: number[] = [];
  incoming.forEach((line, i) => {
    const at = free.findIndex((s) => s.productId === line.productId);
    if (at < 0) return;
    const [was] = free.splice(at, 1);
    if (was.quantity !== line.quantity && line.priceChecked !== true) out.push(i);
  });
  return out;
}
