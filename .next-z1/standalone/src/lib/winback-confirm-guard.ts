import { NextResponse } from 'next/server';
import type { Prisma } from '@prisma/client';
import type { db as Db } from './db';
import { winbackPolicy } from './winback-policy';
import {
  allowedWinbackOffers, hasWinbackTerms, orderMatchesOffer, parseWinbackTerms, pricingOf, readWinbackProductOffers, winbackPieceCost,
  type AllowedOffer, type WinbackTerms,
} from './winback-offers';
import type { CenterWinback, WinbackPricing } from './confirmation-center/settings-model';

type Client = Prisma.TransactionClient | typeof Db;

/**
 * ═══════════════════════════════════════════════════════════════════════
 * «ما بينأكّد استرجاع إلا على سعر عرض حسبه الخادم» (the confirmation centre, stage 6 — the quality gate).
 *
 * A win-back order made under its store's new rules (`Order.winbackTerms`), while those rules are acting (`winbackPolicy`), is confirmed
 * only when BOTH hold, asked inside the confirming transaction:
 *   1. she picked an offer (`terms.selected`, written by the card's selection door alone);
 *   2. the order IS that offer at the price the server computes NOW from the product's own offers and the store's discounts
 *      (`orderMatchesOffer`): a price typed on the order sheet, a line edited, a discount changed since she picked, an offer stopped or a
 *      product stopped — each is a refusal, and she picks again.
 * Every other order, and every order while the rules are not acting, is confirmed as it always was: this file is not asked.
 * ═══════════════════════════════════════════════════════════════════════
 */

export type WinbackRefusalCode = 'WINBACK_OFFER_REQUIRED' | 'WINBACK_PRICE_MISMATCH' | 'WINBACK_TERMS_UNREADABLE';

export const WINBACK_REFUSAL_AR: Record<WinbackRefusalCode, string> = {
  WINBACK_OFFER_REQUIRED: 'هاد طلب استرجاع: اختاري العرض من كرت الاسترجاع قبل التأكيد.',
  WINBACK_PRICE_MISMATCH: 'سعر الطلب مو سعر عرض من العروض المسموحة هلّق. ارجعي اختاري العرض من كرت الاسترجاع وبعدها أكّدي.',
  WINBACK_TERMS_UNREADABLE: 'شروط الاسترجاع المحفوظة على الطلب مش مفهومة، فما بينأكّد. بلّغي المشرفة.',
};

/** Where she is sent for the confirmation of such an order by a door that cannot show the offers. */
export const WINBACK_CONFIRM_ELSEWHERE_AR = 'طلب استرجاع بينأكّد من باب التأكيد بعد اختيار العرض بس.';

/** «لا يرد» on such an order is final and goes through the contact attempt alone (the contact door ends it in the same write). */
export const WINBACK_NO_ANSWER_ATTEMPT_AR = 'طلب استرجاع: «لا يرد» إلغاء نهائي وبينسجّل كمحاولة اتصال. وإذا طلب موعد، حدّدي الموعد.';

export class WinbackPriceRefusal extends Error {
  constructor(readonly code: WinbackRefusalCode) {
    super(code);
    this.name = 'WinbackPriceRefusal';
  }
}

export function answerWinbackPriceRefusal(error: unknown): NextResponse | null {
  if (!(error instanceof WinbackPriceRefusal)) return null;
  const errorAr = WINBACK_REFUSAL_AR[error.code];
  return NextResponse.json({ error: errorAr, errorAr, code: error.code }, { status: 409 });
}

/** The rules a door must hold this order to — or null: an ordinary order, or a store not acting under new rules. No read for an ordinary order. */
export async function winbackRulesFor(
  client: Client,
  companyId: string,
  order: { winbackTerms?: unknown; storeId?: string | null },
  now: Date = new Date()
): Promise<CenterWinback | null> {
  if (!hasWinbackTerms(order)) return null;
  return winbackPolicy(client, companyId, order.storeId ?? null, now);
}

/** What the offers of one order are read from. */
export const WINBACK_ORDER_SELECT = {
  id: true,
  storeId: true,
  currency: true,
  winbackTerms: true,
  discountAmount: true,
  totalAmount: true,
  deliveryFee: true,
  shippingCost: true,
  priceIncludesDelivery: true,
  items: { select: { productId: true, quantity: true, freeQuantity: true, lineTotal: true } },
  replaces: { select: { estimatedCostOfGoods: true, quantity: true, freeQuantity: true, items: { select: { quantity: true, freeQuantity: true } } } },
} satisfies Prisma.OrderSelect;

export type WinbackOrderRow = Prisma.OrderGetPayload<{ select: typeof WINBACK_ORDER_SELECT }>;

export interface OrderOffers {
  terms: WinbackTerms;
  pricing: WinbackPricing;
  /** False: the product is stopped (or gone), and it has no offer to give. */
  productActive: boolean;
  offers: AllowedOffer[];
  unitCost: number;
}

/** THE ALLOWED OFFERS OF ONE ORDER, AS THE SERVER PRICES THEM NOW. Null when the stored terms cannot be read. */
export async function offersOfOrder(
  client: Client,
  input: { companyId: string; order: WinbackOrderRow; policy: CenterWinback; minorUnit: number; currencyCode?: string | null; now?: Date }
): Promise<OrderOffers | null> {
  const terms = parseWinbackTerms(input.order.winbackTerms);
  if (!terms || !input.order.storeId) return null;
  const pricing = pricingOf(input.policy, terms.reason);
  const unitCost = await winbackPieceCost(client, input.companyId, terms.productId, input.order.replaces);
  const catalogue = await readWinbackProductOffers(client, {
    companyId: input.companyId,
    storeId: input.order.storeId,
    productIds: [terms.productId],
    minorUnit: input.minorUnit,
    now: input.now,
  });
  // An offer carries no currency: it is the store's. An order in another one has no price from it.
  const sameCurrency = !input.currencyCode || input.order.currency === input.currencyCode;
  const offers = sameCurrency
    ? allowedWinbackOffers({ offers: catalogue.offers.get(terms.productId) ?? [], discounts: input.policy.discounts, pricing, minorUnit: input.minorUnit, unitCost })
    : [];
  return { terms, pricing, productActive: catalogue.active.has(terms.productId), offers, unitCost };
}

/** Throws `WinbackPriceRefusal` unless the order is the offer she picked at the server's price. Call inside the confirming transaction. */
export async function assertWinbackConfirmPrice(
  client: Client,
  input: { companyId: string; orderId: string; policy: CenterWinback; minorUnit: number; currencyCode?: string | null; now?: Date }
): Promise<void> {
  const order = await client.order.findFirst({ where: { id: input.orderId, companyId: input.companyId }, select: WINBACK_ORDER_SELECT });
  if (!order) throw new WinbackPriceRefusal('WINBACK_TERMS_UNREADABLE');
  const read = await offersOfOrder(client, { ...input, order });
  if (!read) throw new WinbackPriceRefusal('WINBACK_TERMS_UNREADABLE');
  const picked = read.terms.selected;
  if (!picked) throw new WinbackPriceRefusal('WINBACK_OFFER_REQUIRED');
  const offer = read.offers.find((o) => o.offerId === picked.offerId);
  // The price she picked must still be the server's price of that offer, and the order must still say it.
  if (!offer || offer.price !== picked.price || !orderMatchesOffer(order, read.terms.productId, offer, input.minorUnit)) {
    throw new WinbackPriceRefusal('WINBACK_PRICE_MISMATCH');
  }
}
