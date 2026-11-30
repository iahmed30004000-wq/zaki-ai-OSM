import { db } from './db';
import { roundMinor } from './money';
import type { BulkCandidate, BulkQuote } from './winback-bulk';
import { allowedWinbackOffers, pickInitialOffer, pricingOf, readWinbackProductOffers } from './winback-offers';
import type { CenterWinback } from './confirmation-center/settings-model';

/**
 * THE PLAN'S PRICE UNDER A STORE'S NEW WIN-BACK RULES — what the bulk run's preview and the automatic drop say each candidate would be
 * raised at: the same offers, the same pricing and the same first offer as the creator (`offerOne`) writes. One read of the products'
 * offers for the whole page of candidates; the answer is then pure. `candidates[].unitCost` is what one piece of the new order costs.
 */
export async function offerQuoter(input: {
  companyId: string;
  storeId: string;
  policy: CenterWinback;
  candidates: readonly BulkCandidate[];
  minorUnit: number;
  currency: string;
  now?: Date;
}): Promise<(candidate: BulkCandidate) => BulkQuote> {
  const productIds = input.candidates.flatMap((c) => c.lines.map((l) => l.productId));
  const catalogue = await readWinbackProductOffers(db, { companyId: input.companyId, storeId: input.storeId, productIds, minorUnit: input.minorUnit, now: input.now });
  return (c) => {
    if (c.lines.length === 0) return { ok: false, code: 'NO_LINES' };
    if (new Set(c.lines.map((l) => l.productId)).size !== 1) return { ok: false, code: 'MIXED_PRODUCTS' };
    if (c.currency !== input.currency) return { ok: false, code: 'CURRENCY_MISMATCH' };
    const productId = c.lines[0].productId;
    const oldPieces = c.lines.reduce((n, l) => n + Math.max(0, l.quantity) + Math.max(0, l.freeQuantity), 0);
    const allowed = allowedWinbackOffers({
      offers: catalogue.offers.get(productId) ?? [],
      discounts: input.policy.discounts,
      pricing: pricingOf(input.policy, c.rejectionReason ?? null),
      minorUnit: input.minorUnit,
      unitCost: c.unitCost,
    });
    const first = pickInitialOffer(allowed, { offerId: c.offerId ?? null, units: oldPieces });
    return first ? { ok: true, price: roundMinor(first.price, input.minorUnit), pieces: first.units, oldPieces } : { ok: false, code: 'NO_WINBACK_OFFER' };
  };
}
