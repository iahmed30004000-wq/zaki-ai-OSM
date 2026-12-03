import { whatsappLink } from './message-templates';

/**
 * «رابط التأكيد» — THE MESSAGE THE AGENT SENDS FROM HER OWN WHATSAPP (2/12).
 *
 * Meta does not deliver a business WhatsApp to +963, so nothing here sends anything: the words are built on her screen and
 * handed to HER WhatsApp (`wa.me`, through `whatsappLink` — the one place a message link is built, with the one number
 * normaliser), and she presses send herself. The company's number is never used for it.
 *
 * Pure and client-safe: the screen calls it with what `GET /api/orders/[id]/confirm-link` answered and its own origin.
 * The words are the owner's, in Syrian, with the order's real values.
 */

export interface ConfirmLinkGoods {
  name: string;
  quantity: number;
  freeQuantity: number;
}

export interface ConfirmLinkFacts {
  storeName: string;
  items: ConfirmLinkGoods[];
  /** The total as the customer reads it, already in the store's currency and decimals (`moneyText`). */
  totalText: string;
  /** The delivery region — null when the order has none yet (the clause is left out, never «لـnull»). */
  region: string | null;
}

/** «كريم × 2 (+1 هدية)» — the same way the desk's card writes a line. */
export function goodsWords(items: readonly ConfirmLinkGoods[]): string {
  return items
    .map((i) => `${i.name} × ${i.quantity}${i.freeQuantity > 0 ? ` (+${i.freeQuantity} هدية)` : ''}`)
    .join(' و');
}

/** The owner's message, filled. `link` is absolute: the customer taps it inside WhatsApp. */
export function confirmLinkMessage(f: ConfirmLinkFacts, link: string): string {
  const region = f.region?.trim() ? `، والتوصيل لـ${f.region.trim()}` : '';
  return (
    `مرحبا 🌷 معك ${f.storeName}. وصلنا طلبك: ${goodsWords(f.items)}، المجموع ${f.totalText}${region}. ` +
    `لتأكيده أو تعديله بكبسة: ${link}. ` +
    `وهلّق رح نرنّلك عالواتساب من نفس الرقم. ` +
    `وإذا الطلب مش إلك اكبس «مش أنا» وما رح نزعجك 🙏`
  );
}

/** Her own WhatsApp, on the customer's number, with the message written. Empty when the number has no country (see `waNumber`). */
export function confirmLinkWhatsapp(phone: string, dialCode: string | null | undefined, text: string): string {
  return whatsappLink(phone, dialCode, text);
}

/**
 * «رنّة واتساب» — THERE IS NO API FOR A WHATSAPP CALL, so this opens her WhatsApp on the customer's chat with nothing
 * written, and she presses the call button there herself. The screen says so beside the button.
 */
export function ringOnWhatsapp(phone: string, dialCode: string | null | undefined): string {
  return whatsappLink(phone, dialCode);
}

/** The line written in the order's contact log when she sends it (`MESSAGE_SENT` on WhatsApp, like the strip's own). */
export const CONFIRM_LINK_SENT_NOTE = 'انبعت رابط التأكيد';

/** How long «بدي عدّل» may be: a sentence, not a letter. */
export const CHANGE_NOTE_MAX_CHARS = 500;

/** The customer's answer on the page, as stored in `orders.confirm_link_answer` (`confirm-link.ts` writes it). */
export type LinkAnswer = 'CONFIRMED' | 'CONFIRM_HELD' | 'CHANGE' | 'NOT_MINE';

/** The owner's words for «مش أنا», on the order's history. */
export const NOT_MINE_WORDS = 'الزبون قال مش طلبه من رابط التأكيد';

/** The answer in the agent's words — the order screen's line. */
export const LINK_ANSWER_AR: Record<LinkAnswer, string> = {
  CONFIRMED: 'الزبون أكّد الطلب من رابط التأكيد',
  CONFIRM_HELD: 'الزبون كبس «أكّد» من الرابط — بس بدو موظفة تكمّل التأكيد',
  CHANGE: 'الزبون بدو يعدّل من رابط التأكيد — اتصلي فيه',
  NOT_MINE: `${NOT_MINE_WORDS} — ما انلغى شي وما انحظر الرقم، قرّري بعد الاتصال`,
};
