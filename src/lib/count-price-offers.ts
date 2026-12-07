import { activeOffersForProducts } from '@/lib/offers';
import type { VisibleOffer } from '@/lib/price-confirmation';

/**
 * THE VISIBLE OFFERS OF THE PRODUCTS A CHANGED COUNT TOUCHES — read through the one reader every door uses
 * (`activeOffersForProducts`: on sale today, hidden ones and the post-order offer excluded), never a second query of its own.
 * Each offer carries the figure a line's price box holds for it (`listPrice ?? price`, the editor's own), in the product's saved order.
 */
export async function visibleOffersFor(
  client: Parameters<typeof activeOffersForProducts>[0],
  companyId: string,
  productIds: readonly string[],
  minorUnit: number
): Promise<VisibleOffer[]> {
  // FAIL CLOSED: when the offers cannot be read, no offer is known — the count then needs its typed price and the press, as for any
  // count with no offer. An unreadable catalogue never lets a price through unasked.
  let byProduct: Awaited<ReturnType<typeof activeOffersForProducts>>;
  try {
    byProduct = await activeOffersForProducts(client, companyId, productIds, minorUnit, new Date(), { withEvidence: false });
  } catch {
    return [];
  }
  const out: VisibleOffer[] = [];
  for (const [productId, views] of byProduct) {
    for (const v of views) out.push({ productId, quantity: v.quantity, price: v.listPrice ?? v.price, isDefault: v.isDefault });
  }
  return out;
}
