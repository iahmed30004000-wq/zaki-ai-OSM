import type { Prisma } from '@prisma/client';
import type { db as Db } from './db';
import { activeOffersForProducts, type OfferView } from './offers';
import { computeCod, roundMinor } from './money';
import { fixedCostsOf } from './product-fixed-cost';
import { NEVER_WINBACK_REASONS, winbackCodes, WINBACK_RIDERS, type WinbackRule } from './winback';
import { winbackUnitCost } from './winback-prices';
import { CENTER_NEVER_WINBACK, type OfferPrice } from './confirmation-center/conflicts';
import type { CenterWinback, OfferDiscount, WinbackPricing } from './confirmation-center/settings-model';

type Client = Prisma.TransactionClient | typeof Db;

/**
 * ═══════════════════════════════════════════════════════════════════════
 * «استرجاع بعروض المنتج» (the confirmation centre, stage 6; the owner's decision 7) — WHAT A WIN-BACK ORDER MAY BE SOLD AT.
 *
 * Only under a store's NEW win-back rules (`winback-policy.ts`: the store saved them and its new agent flow is on). Everywhere else the
 * win-back is what it was: the company's rule, a typed discount held to its ceiling, and «أسعار الاسترجاع» at 1 or 3 pieces.
 *
 *  · THE OFFERS ARE THE PRODUCT'S OWN, read through the one reader of «what may be bought» (`activeOffersForProducts`: live, not
 *    finished, not the after-order bundle), of an ACTIVE product of this store. A stopped product has none.
 *  · THE PRICE IS THE SERVER'S: what the offer charges, less the store's discount for that offer (a percentage or a fixed amount) when the
 *    lost order's cancel reason is offered «with discount»; the offer's own price otherwise. Nothing is read from a browser.
 *  · FAIL CLOSED: a discounted price that is not above zero, that falls under what its pieces cost, or that makes a bigger offer no dearer
 *    than a smaller one is not offered at all.
 *  · NEVER: a duplicate, a wrong number, a fake order, an entry error, or out of coverage (`CENTER_NEVER_WINBACK`; a parcel the courier
 *    could not take to its area counts as out of coverage).
 * ═══════════════════════════════════════════════════════════════════════
 */

/* ───────────────────────── which lost orders drop, and how they are priced ───────────────────────── */

/** The courier's failure word that says the same as «خارج التغطية», on a parcel that came back. */
export const NEVER_WINBACK_DELIVERY_FAILURES: readonly string[] = ['AREA_NOT_SERVICED'];

export function neverDrops(lost: { rejectionReason: string | null; deliveryFailureReason?: string | null }): boolean {
  return (
    (!!lost.rejectionReason && CENTER_NEVER_WINBACK.includes(lost.rejectionReason)) ||
    (!!lost.deliveryFailureReason && NEVER_WINBACK_DELIVERY_FAILURES.includes(lost.deliveryFailureReason))
  );
}

/** The store's reasons as the shared rule reads them: never one that may not drop, whatever is stored. */
export const policyReasons = (policy: CenterWinback): string[] => policy.reasons.map((r) => r.code).filter((c) => !CENTER_NEVER_WINBACK.includes(c));

/**
 * THE RULE UNDER THE STORE'S NEW SETTINGS — the company's own rule with the store's reasons and its «after N days». The list, the views,
 * the verdict and the filters are the same functions as ever (`winback.ts`, `winback-filters.ts`): they are handed this value. The
 * look-back, «after shipping» and the typed-discount ceiling stay the company's; a look-back no longer than the wait is lifted past it.
 */
export function effectiveWinbackRule(company: WinbackRule, policy: CenterWinback): WinbackRule {
  const reasons = policyReasons(policy);
  const longest = Math.max(policy.afterDays, policy.returnsAfterDays ?? 0);
  return {
    ...company,
    reasons,
    coolingDays: policy.afterDays,
    // RET: a store that separated the returns gives them their own wait; absent, the key is not there and the rule is what it was.
    ...(policy.returnsAfterDays === undefined ? {} : { returnsCoolingDays: policy.returnsAfterDays }),
    lookbackDays: company.lookbackDays > longest ? company.lookbackDays : longest + 7,
    // Beside the four: out of coverage, however it was recorded — it binds a parcel that came back too, whose reasons gate nothing.
    alsoNever: {
      reasons: CENTER_NEVER_WINBACK.filter((r) => !(NEVER_WINBACK_REASONS as readonly string[]).includes(r)),
      deliveryFailures: NEVER_WINBACK_DELIVERY_FAILURES,
    },
  };
}

/**
 * «بخصم أو بالسعر العادي» of a lost order's reason, from the store's table AS IT IS NOW. A reason the table does not list — and a parcel
 * that came back with no cancel reason — is the normal price: no discount is ever given without a rule that names it.
 */
export function pricingOf(policy: CenterWinback, reason: string | null): WinbackPricing {
  if (!reason || CENTER_NEVER_WINBACK.includes(reason)) return 'NORMAL';
  const own = policy.reasons.find((r) => r.code === reason);
  if (own) return own.pricing;
  // A close that rides on another («خمس محاولات» on «ثلاث») is priced as the one it rides on.
  const host = WINBACK_RIDERS[reason];
  return policy.reasons.find((r) => r.code === host)?.pricing ?? 'NORMAL';
}

/** Whether this reason drops under the store's table (a parcel that came back is not gated by reasons — the courier records none). */
export const reasonDrops = (policy: CenterWinback, reason: string): boolean => winbackCodes(policyReasons(policy)).includes(reason);

/* ───────────────────────── the allowed offers ───────────────────────── */

export interface AllowedOffer {
  offerId: string;
  name: string;
  /** Paid pieces. */
  quantity: number;
  freeQuantity: number;
  /** Pieces the customer gets: paid and free. */
  units: number;
  /** What the customer pays for the whole offer. Computed here and nowhere else. */
  price: number;
  /** What the offer charges without the win-back discount. */
  listPrice: number;
  discounted: boolean;
  deliveryIncluded: boolean;
  isDefault: boolean;
}

type OfferRow = Pick<OfferView, 'id' | 'name' | 'quantity' | 'freeQuantity' | 'price' | 'isDefault' | 'deliveryIncluded'>;

/** What an offer is offered back at: from the offer's own price and the store's stored discount, rounded by the order's currency. */
export function winbackOfferPrice(price: number, discount: Pick<OfferDiscount, 'kind' | 'value'> | undefined, minorUnit: number): number {
  if (!discount) return roundMinor(price, minorUnit);
  const raw = discount.kind === 'PERCENT' ? price * (1 - discount.value / 100) : price - discount.value;
  return raw > 0 ? roundMinor(raw, minorUnit) : 0;
}

/** THE OFFERS ONE WIN-BACK ORDER MAY BE SOLD ON — pure. Fewest pieces first. */
export function allowedWinbackOffers(input: {
  offers: readonly OfferRow[];
  discounts: readonly OfferDiscount[];
  pricing: WinbackPricing;
  minorUnit: number;
  /** What one piece costs: a discounted offer is never sold under the cost of its pieces. */
  unitCost: number;
}): AllowedOffer[] {
  const priced: AllowedOffer[] = [];
  for (const offer of input.offers) {
    const listPrice = roundMinor(offer.price, input.minorUnit);
    const discount = input.pricing === 'DISCOUNT' ? input.discounts.find((d) => d.offerId === offer.id) : undefined;
    const price = winbackOfferPrice(listPrice, discount, input.minorUnit);
    const units = offer.quantity + offer.freeQuantity;
    const discounted = price < listPrice;
    if (!(price > 0)) continue;
    if (discounted && price < roundMinor(input.unitCost * units, input.minorUnit)) continue;
    priced.push({
      offerId: offer.id,
      name: offer.name,
      quantity: offer.quantity,
      freeQuantity: offer.freeQuantity,
      units,
      price,
      listPrice,
      discounted,
      deliveryIncluded: offer.deliveryIncluded,
      isDefault: offer.isDefault,
    });
  }
  priced.sort((a, b) => a.units - b.units || a.price - b.price || a.offerId.localeCompare(b.offerId));
  // «العرض الأكبر لازم يكون أغلى»: a DISCOUNT that makes a bigger offer no dearer than a smaller one takes that offer out.
  const kept: AllowedOffer[] = [];
  for (const o of priced) {
    if (o.discounted && kept.some((s) => s.units < o.units && s.price >= o.price)) continue;
    kept.push(o);
  }
  return kept;
}

/** The offer a new win-back order is first written on: the original's own, else the same pieces, else the product's default, else the first. */
export function pickInitialOffer(allowed: readonly AllowedOffer[], original: { offerId: string | null; units: number }): AllowedOffer | null {
  return (
    allowed.find((o) => o.offerId === original.offerId) ??
    allowed.find((o) => o.units === original.units) ??
    allowed.find((o) => o.isDefault) ??
    allowed[0] ??
    null
  );
}

/** An ACTIVE product of this store (or of the company, not placed yet) — a stopped one has no offers to give. */
export const winbackProductWhere = (companyId: string, storeId: string) =>
  ({ companyId, status: 'ACTIVE', OR: [{ storeId }, { storeId: null }] }) satisfies Prisma.ProductWhereInput;

/** The live offers of these products of this store, as every door reads them. A stopped product's list is empty. */
export async function readWinbackProductOffers(
  client: Client,
  input: { companyId: string; storeId: string; productIds: readonly string[]; minorUnit: number; now?: Date }
): Promise<{ active: Set<string>; offers: Map<string, OfferView[]> }> {
  const ids = [...new Set(input.productIds)];
  if (ids.length === 0) return { active: new Set(), offers: new Map() };
  const rows = await client.product.findMany({ where: { id: { in: ids }, ...winbackProductWhere(input.companyId, input.storeId) }, select: { id: true } });
  const active = new Set(rows.map((r) => r.id));
  const offers = await activeOffersForProducts(client, input.companyId, [...active], input.minorUnit, input.now ?? new Date(), { withEvidence: false });
  return { active, offers };
}

/** The old order's pieces (paid and free) and cost, from its own lines or its single-product columns. */
export interface OriginalGoods {
  estimatedCostOfGoods: number | null;
  quantity: number | null;
  freeQuantity: number | null;
  items: ReadonlyArray<{ quantity: number; freeQuantity: number | null }>;
}

export const originalUnits = (o: OriginalGoods): number =>
  o.items.length ? o.items.reduce((n, l) => n + l.quantity + (l.freeQuantity ?? 0), 0) : (o.quantity ?? 0) + (o.freeQuantity ?? 0);

/** What one piece of the product costs a win-back order: the fixed figure, else the original's own cost over its own pieces. */
export async function winbackPieceCost(client: Client, companyId: string, productId: string, original: OriginalGoods | null): Promise<number> {
  const figure = (await fixedCostsOf(client, companyId, [productId])).get(productId);
  return winbackUnitCost(figure, Number(original?.estimatedCostOfGoods ?? 0), original ? originalUnits(original) : 0).unit;
}

/* ───────────────────────── what is stored on the order ───────────────────────── */

export interface WinbackSelection {
  offerId: string;
  price: number;
  at: string;
  byId: string | null;
}

export interface WinbackTerms {
  v: 1;
  /** Why the original was lost — its cancel reason; null for a parcel that came back with none. */
  reason: string | null;
  returned: boolean;
  productId: string;
  /** The offer she picked. Null until she picks: a win-back is not confirmed without it. */
  selected: WinbackSelection | null;
}

const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);

/** The stored value, or null for anything that is not wholly ours. */
export function parseWinbackTerms(raw: unknown): WinbackTerms | null {
  if (!isObject(raw) || raw.v !== 1 || typeof raw.productId !== 'string' || raw.productId.length === 0) return null;
  const reason = typeof raw.reason === 'string' ? raw.reason : null;
  const s = raw.selected;
  const selected =
    isObject(s) && typeof s.offerId === 'string' && typeof s.price === 'number' && Number.isFinite(s.price)
      ? { offerId: s.offerId, price: s.price, at: typeof s.at === 'string' ? s.at : '', byId: typeof s.byId === 'string' ? s.byId : null }
      : null;
  return { v: 1, reason, returned: raw.returned === true, productId: raw.productId, selected };
}

/** Whether a stored value is present at all — an unreadable one still marks the order as a new-rules win-back (and is refused, not skipped). */
export const hasWinbackTerms = (order: { winbackTerms?: unknown } | null | undefined): boolean =>
  order?.winbackTerms !== null && order?.winbackTerms !== undefined;

/* ───────────────────────── does the order say what the offer says ───────────────────────── */

export interface OrderMoneyFacts {
  discountAmount: number | null;
  totalAmount: number | null;
  deliveryFee: number | null;
  shippingCost: number | null;
  priceIncludesDelivery: boolean | null;
  items: ReadonlyArray<{ productId: string; quantity: number; freeQuantity: number | null; lineTotal: unknown }>;
}

/**
 * THE ORDER IS THE OFFER, TO THE MINOR UNIT: the product alone, the offer's pieces (paid and free together), goods worth exactly its price with no
 * discount of its own, the offer's delivery policy, and a total that is that price (plus the delivery fee only when it is not inside).
 */
export function orderMatchesOffer(order: OrderMoneyFacts, productId: string, offer: AllowedOffer, minorUnit: number): boolean {
  if (order.items.length === 0 || order.items.some((l) => l.productId !== productId)) return false;
  const paid = order.items.reduce((n, l) => n + l.quantity, 0);
  const free = order.items.reduce((n, l) => n + (l.freeQuantity ?? 0), 0);
  // TOTAL PIECES (the gift is wording, 2026-12-07): an old order «2 + 1» is the converted offer's three pieces.
  if (paid + free !== offer.quantity + offer.freeQuantity) return false;
  const same = (a: number, b: number) => roundMinor(a, minorUnit) === roundMinor(b, minorUnit);
  const goods = order.items.reduce((n, l) => n + Number(l.lineTotal), 0);
  if (!same(goods, offer.price) || !same(Number(order.discountAmount ?? 0), 0)) return false;
  if ((order.priceIncludesDelivery === true) !== offer.deliveryIncluded) return false;
  const total = Number(order.totalAmount ?? 0);
  if (same(total, offer.price)) return true;
  return !offer.deliveryIncluded && same(total, offer.price + Number(order.deliveryFee ?? order.shippingCost ?? 0));
}

/**
 * THE ORDER WRITTEN AS ONE OFFER, to the minor unit — the money columns and the one line. A fee already on the order stays beside an offer whose price does not include
 * it. Null when the arithmetic cannot reach the offer's price: nothing is written then. Pure; the card's pick and the pull's pricing both write through it.
 */
export function offerOrderWrite(order: { deliveryFee: unknown; shippingCost: unknown }, offer: AllowedOffer, unitCost: number, minorUnit: number) {
  const money = computeCod({
    lines: [{ quantity: offer.quantity, unitPrice: offer.price / offer.quantity }],
    discount: 0,
    deliveryFee: Number(order.deliveryFee ?? order.shippingCost ?? 0),
    priceIncludesDelivery: offer.deliveryIncluded,
    minorUnit,
  });
  if (money.subtotal !== roundMinor(offer.price, minorUnit)) return null;
  return {
    data: {
      offerId: offer.offerId,
      quantity: offer.quantity,
      freeQuantity: offer.freeQuantity,
      sellingPrice: money.subtotal,
      discountAmount: 0,
      totalAmount: money.cod,
      priceIncludesDelivery: offer.deliveryIncluded,
      estimatedCostOfGoods: roundMinor(unitCost * offer.units, minorUnit),
    },
    line: { quantity: offer.quantity, freeQuantity: offer.freeQuantity, unitPrice: offer.price / offer.quantity, discountShare: 0, lineTotal: money.lineTotals[0] ?? money.subtotal },
  };
}

/* ───────────────────────── 2.6 — the sibling offers ───────────────────────── */

/**
 * «العرض الأكبر سعره أقل من أو بقد الأصغر» (2.6), judged against EVERY offer of the product, not only the discounted ones: a bigger offer
 * discounted under a smaller one sold at its normal price is the same contradiction. `offers` is every live offer of the products the
 * discounts name, priced as the product charges it. Pure; the conflict check calls it (see the stage's lock request).
 */
export function winbackSiblingConflicts(
  discounts: readonly OfferDiscount[],
  offers: readonly OfferPrice[]
): { bigger: OfferPrice & { winbackPrice: number }; smaller: OfferPrice & { winbackPrice: number } }[] {
  const named = new Set(discounts.map((d) => d.offerId));
  const priced = offers
    .map((o) => ({ ...o, winbackPrice: winbackOfferPrice(o.price, discounts.find((d) => d.offerId === o.offerId), 3) }))
    .filter((o) => o.winbackPrice > 0);
  const out: ReturnType<typeof winbackSiblingConflicts> = [];
  for (const smaller of priced) {
    for (const bigger of priced) {
      if (smaller.productId !== bigger.productId || bigger.units <= smaller.units || bigger.winbackPrice > smaller.winbackPrice) continue;
      // A contradiction the discounts made — the product's own price list is not a win-back rule.
      if (named.has(bigger.offerId) || named.has(smaller.offerId)) out.push({ bigger, smaller });
    }
  }
  return out;
}
