import { NextResponse } from 'next/server';
import type { Prisma } from '@prisma/client';
import type { db as Db } from './db';
import { roundMinor, totalsBeforeDiscount } from './money';
import { toOfferView } from './offers';
import { hasWinbackTerms } from './winback-offers';

type Client = Prisma.TransactionClient | typeof Db;

/**
 * «السعر مش مطابق لأي عرض» — AN ORDER IS CONFIRMED AND SHIPPED ONLY AT A PRICE THE CATALOGUE CAN SAY (the owner, 6/12).
 *
 * Orders went out with a wrong collection amount four ways: a bundle's price divided by a changed quantity (25 ÷ 3 = 8.33), a
 * piece typed down in the discount box to the base price of 15 when its offer is 12, and three separate lines of one product
 * priced one by one (15 + 15 + 12 = 42, where the three-piece offer is 25). Each is a TOTAL that no offer of the product makes.
 *
 * THE QUESTION, ASKED OF AN ORDER'S LINES BEFORE THE ORDER'S OWN DISCOUNT: for each product, do the paid pieces and what they
 * cost come out of the product's offers — whole bundles of any of them, one after the other (1 + 3 = 4 pieces for the two
 * prices) — at the bundle's price or, for the manual door that keeps the reduction in the discount, its list price? A product
 * with NO offer at all is sold at its catalogue price, so there that is the answer. A product WITH offers is not: its base
 * price is the one that is stale (15 against offers of 12 and 25), and it is exactly the figure that slipped through.
 *
 * The discount box is not asked: a discount is the agent's, shown on the order's history (`ORDER_CONFIRMED_WITH_DISCOUNT`) and
 * limited by whoever may write it (`orders.change_price`) — this question is about the goods.
 *
 * NOT ASKED OF what has its own price gate or no price of its own: a win-back (`assertWinbackConfirmPrice`, the saved return
 * price in the store's settings) and a replacement of an order (`replacesOrderId`). No number lives here: the offers, the base
 * price and the currency's precision are all read.
 *
 * Pure below `priceMismatch`; the readers are further down.
 */

export const PRICE_MISMATCH_CODE = 'PRICE_NOT_AN_OFFER';
/** The history row a confirmation with a typed discount writes — the supervisor's sight of it. */
export const DISCOUNT_ON_CONFIRM_ACTION = 'ORDER_CONFIRMED_WITH_DISCOUNT';
export const PRICE_MISMATCH_AR = 'السعر مش مطابق لأي عرض — مجموع الطلب ما بيطلع من عروض المنتج. اختاري العرض من قائمة البنود، وبعدها أكّدي.';
export const PRICE_MISMATCH_SHIP_AR = 'السعر مش مطابق لأي عرض — الطلب ما بيدخل دفعة شحن قبل ما يتصلّح سعره.';
export const OFFER_QTY_LINES_AR = 'الطلب مسعَّر بعرض — سعر العرض ما بينقسم على الكمية. غيّري الكمية من قائمة البنود (بتختار العرض اللي كميته مثلها).';

export interface PriceLine {
  productId: string;
  /** The PAID pieces (a gift is not priced). */
  quantity: number;
  /** What the line costs BEFORE the order's own discount (`totalsBeforeDiscount`). */
  total: number;
}

export interface PriceOffer {
  productId: string;
  quantity: number;
  /** What the bundle costs after its own reduction. */
  price: number;
  /** Before it, when it has one. */
  listPrice: number | null;
}

export interface PriceMismatch {
  productId: string;
  quantity: number;
  total: number;
}

/** A bound on the sums the search keeps for one count of pieces: offers are a handful, and so is every honest basket. */
const SUMS_KEPT = 4096;

/**
 * Can `quantity` pieces cost `minor` (in minor units, within `slack`) if they are made of whole bundles of these offers?
 * The offers are small whole numbers of pieces, so this is a walk over the count of pieces, one bundle at a time.
 */
function madeOfBundles(
  offers: readonly PriceOffer[],
  quantity: number,
  minor: number,
  slack: number,
  minorUnit: number
): boolean {
  const scale = 10 ** Math.max(0, minorUnit);
  const prices = offers.flatMap((o) => {
    const q = o.quantity >= 1 ? o.quantity : 1;
    const forms = [o.price, ...(o.listPrice !== null ? [o.listPrice] : [])];
    return forms.map((p) => ({ q, minor: Math.round(p * scale) }));
  });
  const reach: Array<Set<number> | undefined> = new Array(quantity + 1);
  reach[0] = new Set([0]);
  for (let k = 1; k <= quantity; k++) {
    const here = new Set<number>();
    for (const o of prices) {
      if (o.q > k) continue;
      for (const t of reach[k - o.q] ?? []) {
        if (here.size >= SUMS_KEPT) break;
        here.add(t + o.minor);
      }
    }
    reach[k] = here;
  }
  for (const t of reach[quantity] ?? []) if (Math.abs(t - minor) <= slack) return true;
  return false;
}

/**
 * THE FIRST PRODUCT WHOSE TOTAL NO OFFER OF IT MAKES, or null when every product's does (or the order has nothing to price).
 *
 * `basePrices` answers for a product with no offer. The tolerance is one minor unit per line of the product: a total that
 * went through a division and a rounding on its way into the lines is not mistaken for a new price.
 */
export function priceMismatch(input: {
  lines: readonly PriceLine[];
  offers: readonly PriceOffer[];
  basePrices: ReadonlyMap<string, number>;
  minorUnit: number;
}): PriceMismatch | null {
  const scale = 10 ** Math.max(0, input.minorUnit);
  const groups = new Map<string, { quantity: number; total: number; lines: number }>();
  for (const l of input.lines) {
    if (!(l.quantity > 0)) continue;
    const g = groups.get(l.productId) ?? { quantity: 0, total: 0, lines: 0 };
    g.quantity += l.quantity;
    g.total += l.total;
    g.lines += 1;
    groups.set(l.productId, g);
  }
  for (const [productId, g] of groups) {
    const minor = Math.round(roundMinor(g.total, input.minorUnit) * scale);
    const slack = g.lines;
    const offers = input.offers.filter((o) => o.productId === productId);
    if (offers.length === 0) {
      const base = input.basePrices.get(productId);
      // No offer and no catalogue price: nothing to hold the order to — the gate has no figure to be wrong against.
      if (base === undefined || !(base > 0)) continue;
      if (Math.abs(Math.round(base * g.quantity * scale) - minor) <= slack) continue;
      return { productId, quantity: g.quantity, total: roundMinor(g.total, input.minorUnit) };
    }
    if (!madeOfBundles(offers, g.quantity, minor, slack, input.minorUnit)) {
      return { productId, quantity: g.quantity, total: roundMinor(g.total, input.minorUnit) };
    }
  }
  return null;
}

/* ═══════════════════════════ the readers ═══════════════════════════ */

const ORDER_SELECT = {
  id: true,
  offerId: true,
  discountAmount: true,
  replacesOrderId: true,
  winbackTerms: true,
  items: { select: { productId: true, quantity: true, lineTotal: true, discountShare: true } },
} satisfies Prisma.OrderSelect;

/**
 * THE ORDERS AMONG THESE WHOSE PRICE NO OFFER MAKES — three reads for the whole list (orders, offers, products), however long.
 *
 * Offers are every ACTIVE offer of the products, hidden and after-order ones included (an order may have been taken on either),
 * ended or not — plus the offer an order was TAKEN on, whatever has become of it: the price the customer was quoted stays honest
 * after its clock runs out. The result holds only the orders that fail; an order not in it passed or is not asked.
 */
export async function priceMismatches(
  client: Client,
  input: { companyId: string; orderIds: readonly string[]; minorUnit: number }
): Promise<Map<string, PriceMismatch>> {
  const out = new Map<string, PriceMismatch>();
  if (input.orderIds.length === 0) return out;
  const orders = await client.order.findMany({
    where: { companyId: input.companyId, id: { in: [...input.orderIds] } },
    select: ORDER_SELECT,
  });
  const asked = orders.filter((o) => !o.replacesOrderId && !hasWinbackTerms(o) && o.items.length > 0);
  if (asked.length === 0) return out;

  const productIds = [...new Set(asked.flatMap((o) => o.items.map((i) => i.productId)))];
  const ownOffers = [...new Set(asked.map((o) => o.offerId).filter((v): v is string => !!v))];
  const [offerRows, productRows] = await Promise.all([
    client.offer.findMany({
      where: {
        companyId: input.companyId,
        productId: { in: productIds },
        OR: [{ status: 'ACTIVE' }, ...(ownOffers.length ? [{ id: { in: ownOffers } }] : [])],
      },
      select: { id: true, productId: true, name: true, quantity: true, freeQuantity: true, sellingPrice: true, discount: true, compareAtPrice: true, isDefault: true },
    }),
    client.product.findMany({ where: { companyId: input.companyId, id: { in: productIds } }, select: { id: true, basePrice: true } }),
  ]);
  const offers: PriceOffer[] = offerRows.map((o) => {
    const view = toOfferView(o, input.minorUnit);
    return { productId: o.productId, quantity: view.quantity, price: view.price, listPrice: view.listPrice };
  });
  const basePrices = new Map(productRows.map((p) => [p.id, Number(p.basePrice)]));

  for (const o of asked) {
    const before = totalsBeforeDiscount(o.items, Number(o.discountAmount ?? 0), input.minorUnit);
    const wrong = priceMismatch({
      lines: o.items.map((i, k) => ({ productId: i.productId, quantity: i.quantity, total: before[k] })),
      offers,
      basePrices,
      minorUnit: input.minorUnit,
    });
    if (wrong) out.set(o.id, wrong);
  }
  return out;
}

/** The refusal of a confirmation whose price no offer makes — thrown inside the confirming transaction, nothing written. */
export class PriceMismatchRefusal extends Error {
  constructor(readonly mismatch: PriceMismatch) {
    super(PRICE_MISMATCH_CODE);
    this.name = 'PriceMismatchRefusal';
  }
}

/** Throws `PriceMismatchRefusal` unless the order's goods are priced by its product's offers. Call inside the confirming transaction. */
export async function assertPriceMatches(client: Client, input: { companyId: string; orderId: string; minorUnit: number }): Promise<void> {
  const wrong = (await priceMismatches(client, { companyId: input.companyId, orderIds: [input.orderId], minorUnit: input.minorUnit })).get(input.orderId);
  if (wrong) throw new PriceMismatchRefusal(wrong);
}

export function answerPriceMismatch(error: unknown): NextResponse | null {
  if (!(error instanceof PriceMismatchRefusal)) return null;
  return NextResponse.json(
    { error: PRICE_MISMATCH_AR, errorAr: PRICE_MISMATCH_AR, code: PRICE_MISMATCH_CODE, detail: error.mismatch },
    { status: 409 }
  );
}
