import { db } from './db';
import { REJECTION_REASONS, REJECTION_REASON_AR } from './confirmation-workflow';
import { SELECTABLE_WINBACK_REASONS } from './winback';
import { winbackRule } from './winback-rule';
import { readWinbackProductOffers, winbackOfferPrice, winbackProductWhere, winbackSiblingConflicts } from './winback-offers';
import { CENTER_NEVER_WINBACK, type OfferPrice } from './confirmation-center/conflicts';
import { CENTER_RANGES, DISCOUNT_KINDS, type OfferDiscount } from './confirmation-center/settings-model';

/** WHAT THE EDITOR OF A STORE'S NEW WIN-BACK RULES READS (stage 6). Read only: products, offers and prices come from the system. */

export interface CatalogueCtx {
  companyId: string;
  storeId?: string | null;
  country: { minorUnit: number; currencyCode: string };
}

const PRODUCTS_MAX = 500;

async function storeOffers(ctx: CatalogueCtx) {
  if (!ctx.storeId) return [];
  const products = await db.product.findMany({
    where: winbackProductWhere(ctx.companyId, ctx.storeId),
    select: { id: true, name: true },
    orderBy: { name: 'asc' },
    take: PRODUCTS_MAX,
  });
  const { offers } = await readWinbackProductOffers(db, { companyId: ctx.companyId, storeId: ctx.storeId, productIds: products.map((p) => p.id), minorUnit: ctx.country.minorUnit });
  // A product with no live offer has nothing to discount: it is not listed. A stopped product never reaches the list at all.
  return products
    .map((p) => ({
      id: p.id,
      name: p.name,
      offers: (offers.get(p.id) ?? []).map((o) => ({ offerId: o.id, name: o.name, quantity: o.quantity, freeQuantity: o.freeQuantity, price: o.price })),
    }))
    .filter((p) => p.offers.length > 0);
}

export async function readWinbackCatalogue(ctx: CatalogueCtx) {
  const [products, company] = await Promise.all([storeOffers(ctx), winbackRule(ctx.companyId)]);
  const reasons = REJECTION_REASONS.filter((code) => SELECTABLE_WINBACK_REASONS.includes(code) || CENTER_NEVER_WINBACK.includes(code)).map((code) => ({
    code: code as string,
    label: REJECTION_REASON_AR[code] ?? code,
    never: CENTER_NEVER_WINBACK.includes(code),
  }));
  return {
    currency: ctx.country.currencyCode,
    minorUnit: ctx.country.minorUnit,
    products,
    reasons,
    ranges: { afterDays: CENTER_RANGES.winbackAfterDays },
    // Where a store's own rules start from: the company's wait, and its ticked reasons less the ones that may never drop.
    fromCompany: {
      afterDays: company.coolingDays,
      reasons: company.reasons.filter((code) => !CENTER_NEVER_WINBACK.includes(code)).map((code) => ({ code, pricing: 'DISCOUNT' as const })),
    },
  };
}

export function validDiscounts(raw: unknown): OfferDiscount[] | null {
  if (!Array.isArray(raw) || raw.length > CENTER_RANGES.winbackDiscounts.max) return null;
  const ok = raw.every(
    (d) =>
      !!d && typeof d === 'object' && typeof (d as OfferDiscount).offerId === 'string' &&
      (DISCOUNT_KINDS as readonly string[]).includes((d as OfferDiscount).kind) &&
      typeof (d as OfferDiscount).value === 'number' && Number.isFinite((d as OfferDiscount).value) && (d as OfferDiscount).value > 0
  );
  return ok ? (raw as OfferDiscount[]) : null;
}

/** Each named offer's price after its discount, and every «bigger offer no dearer than a smaller one» the discounts make. */
export async function previewWinbackPrices(ctx: CatalogueCtx, discounts: readonly OfferDiscount[]) {
  const products = await storeOffers(ctx);
  const all: OfferPrice[] = products.flatMap((p) =>
    p.offers.map((o) => ({ offerId: o.offerId, productId: p.id, productName: p.name, offerName: o.name, units: o.quantity + o.freeQuantity, price: o.price }))
  );
  const prices = discounts.map((d) => {
    const offer = all.find((o) => o.offerId === d.offerId);
    return { offerId: d.offerId, price: offer ? winbackOfferPrice(offer.price, d, ctx.country.minorUnit) : null };
  });
  const warnings = winbackSiblingConflicts(discounts, all).map(
    ({ bigger, smaller }) => `${bigger.productName}: «${bigger.offerName}» بعد الخصم مو أغلى من «${smaller.offerName}» — العرض الأكبر ما بينعرض هيك.`
  );
  return { prices, warnings };
}
