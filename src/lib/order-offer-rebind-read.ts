import type { Prisma } from '@prisma/client';
import type { db } from './db';
import { activeOffersForProducts } from './offers';
import type { RebindOffer, RebindOrderOffer } from './order-offer-rebind';

type Client = Prisma.TransactionClient | typeof db;

/**
 * WHAT THE RE-BIND STANDS ON (F-10 · A-007), READ ONCE — by the lines save (`PATCH /api/orders/[id]`) and by every preview of a lines
 * edit (`readOrderEditFacts`: the screen's preview, the raising of a request, the decider's preview, the apply plan), so the total a
 * person is shown and the total the door writes come from the same facts and the same pure plan (`order-offer-rebind.ts`).
 *
 * Read only while «تعديل السطور بيربط الطلب بالعرض الجديد» is ON. Reads only: the live offers of the products involved (a hidden
 * rescue bundle only when it is the order's own, as the window reads it), the order's own offer row (live or not — an offer that
 * ended still carries the line it was sold on), and the store's «السعر شامل التوصيل» policy. A failed read throws: nothing honest
 * can be said about which offer the order is sold on.
 */
export interface RebindFacts {
  offersByProduct: Map<string, RebindOffer[]>;
  orderOffer: RebindOrderOffer | null;
  orderOfferId: string | null;
  /** The store's policy (`Store.priceIncludesDelivery`), as `priceIncludesDeliveryFor` reads it. */
  storeIncludes: boolean;
}

export async function readRebindFacts(
  client: Client,
  args: { companyId: string; storeId: string | null; productIds: readonly string[]; orderOfferId: string | null; minorUnit: number; now?: Date }
): Promise<RebindFacts> {
  const orderOfferId = args.orderOfferId ?? null;
  const live = await activeOffersForProducts(client, args.companyId, [...new Set(args.productIds)], args.minorUnit, args.now ?? new Date(), {
    withEvidence: false,
    includeHidden: true,
  });
  const offersByProduct = new Map<string, RebindOffer[]>(
    [...live].map(([productId, list]) => [productId, list.filter((o) => o.hidden !== true || o.id === orderOfferId)])
  );

  let orderOffer: RebindOrderOffer | null = null;
  if (orderOfferId) {
    for (const [productId, list] of offersByProduct) {
      const hit = list.find((o) => o.id === orderOfferId);
      if (hit) orderOffer = { id: hit.id, productId, deliveryIncluded: hit.deliveryIncluded === true };
    }
    if (!orderOffer) {
      const row = await client.offer.findFirst({
        where: { id: orderOfferId, companyId: args.companyId },
        select: { id: true, productId: true, deliveryIncluded: true },
      });
      if (row) orderOffer = { id: row.id, productId: row.productId, deliveryIncluded: row.deliveryIncluded === true };
    }
  }

  const store = args.storeId
    ? await client.store.findFirst({ where: { id: args.storeId, companyId: args.companyId }, select: { priceIncludesDelivery: true } })
    : null;
  return { offersByProduct, orderOffer, orderOfferId, storeIncludes: store?.priceIncludesDelivery === true };
}
