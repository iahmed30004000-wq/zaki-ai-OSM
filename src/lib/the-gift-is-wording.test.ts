import { describe, expect, it } from 'vitest';
import { foldOfferGift, giftUnits } from './offer-gift';
import { foldOfferBody, offerInputSchema, toOfferView } from './offers';
import { offerBoundToLine } from './offer-line-price';
import { orderMatchesOffer } from './winback-offers';
import { suggestPrice } from './order-line-edit';

/**
 * ═══════════════════════════════════════════════════════════════════════
 * THE GIFT IS MARKETING WORDING, NOT A SECOND NUMBER (the owner, 7/12).
 *
 * An offer is the text the customer reads, the number of PIECES it hands over and its price. «قطعتين + قطعة هدية» is three
 * pieces. Rows written before that decision still carry `quantity` 2 and `freeQuantity` 1; every reader folds them, so an
 * old row and a converted one are the same offer to every door — before and after the data step runs.
 *
 * DEFINITION OF DONE for this file:
 *   · `foldOfferGift` turns 2 + 1 into 3 + 0 and touches nothing else; a row with no gift is returned as it is;
 *   · the offer VIEW every door prices from says 3 and 0 for an old 2 + 1 row — so a new order carries quantity 3, free 0;
 *   · the offer's door takes no free field: a body that still sends one is FOLDED (2 + 1 → 3), never ignored, never refused;
 *   · a stored row that still carries a gift leaves any edit already folded;
 *   · an OLD order line (quantity 2, freeQuantity 1) still finds its offer, on the total pieces — nothing of it is rewritten;
 *   · `giftUnits` (what the old edit paths read) gives 0 for a folded offer, so no new gift appears.
 * ═══════════════════════════════════════════════════════════════════════
 */

describe('foldOfferGift', () => {
  it('2 + 1 is 3 + 0, and every other field is the offer’s own', () => {
    const offer = { id: 'of1', name: 'قطعتين + قطعة هدية', quantity: 2, freeQuantity: 1, sellingPrice: 30, hidden: true };
    expect(foldOfferGift(offer)).toEqual({ id: 'of1', name: 'قطعتين + قطعة هدية', quantity: 3, freeQuantity: 0, sellingPrice: 30, hidden: true });
  });

  it('a row with no gift is the very same object', () => {
    const offer = { quantity: 3, freeQuantity: 0 };
    expect(foldOfferGift(offer)).toBe(offer);
  });

  it('folding twice changes nothing more (idempotent)', () => {
    const once = foldOfferGift({ quantity: 2, freeQuantity: 1 });
    expect(foldOfferGift(once)).toEqual({ quantity: 3, freeQuantity: 0 });
  });

  it('no new gift can come from a folded offer', () => {
    expect(giftUnits(foldOfferGift({ quantity: 2, freeQuantity: 1 }), 3)).toBe(0);
    expect(giftUnits(foldOfferGift({ quantity: 2, freeQuantity: 1 }), 6)).toBe(0);
  });
});

describe('the offer view every door prices from', () => {
  const view = (over: Record<string, unknown>) =>
    toOfferView({ id: 'of1', name: 'عرض', quantity: 2, freeQuantity: 1, sellingPrice: 30, discount: 0, compareAtPrice: null, isDefault: false, ...over } as never, 2);

  it('an old 2 + 1 row is three pieces with no gift, at the same price', () => {
    expect(view({})).toMatchObject({ id: 'of1', name: 'عرض', quantity: 3, freeQuantity: 0, price: 30 });
  });

  it('a converted row (3 + 0) reads exactly the same: the data step changes nothing a door sees', () => {
    expect(view({ quantity: 3, freeQuantity: 0 })).toEqual(view({}));
  });
});

describe('the offer door: a free field is folded into the pieces, never ignored and never refused', () => {
  it('a body of 2 + 1 becomes 3', () => {
    expect(foldOfferBody({ name: 'x', quantity: 2, freeQuantity: 1, sellingPrice: 30 })).toEqual({ name: 'x', quantity: 3, sellingPrice: 30 });
  });

  it('the numbers may arrive as the characters typed', () => {
    expect(foldOfferBody({ quantity: '2', freeQuantity: '1' })).toEqual({ quantity: 3 });
  });

  it('a quantity left out is one piece, and the gift goes on it', () => {
    expect(foldOfferBody({ freeQuantity: 1 })).toEqual({ quantity: 2 });
  });

  it('a body with no gift, or a gift of 0, is the body without the field', () => {
    expect(foldOfferBody({ quantity: 3, freeQuantity: 0 })).toEqual({ quantity: 3 });
    expect(foldOfferBody({ quantity: 3 })).toEqual({ quantity: 3 });
  });

  it('an edit of a stored 2 + 1 that does not name the quantity folds the stored gift', () => {
    expect(foldOfferBody({ name: 'اسم جديد' }, { quantity: 2, freeQuantity: 1 })).toEqual({ name: 'اسم جديد', quantity: 3 });
  });

  it('an edit that names the quantity (the screen sends the folded 3) is not folded twice', () => {
    expect(foldOfferBody({ quantity: 3 }, { quantity: 2, freeQuantity: 1 })).toEqual({ quantity: 3 });
  });

  it('what is not an object is left for the schema to refuse', () => {
    expect(foldOfferBody(null)).toBeNull();
    expect(foldOfferBody('x')).toBe('x');
  });

  it('the schema has no free field: it parses without one, and the parsed offer carries none', () => {
    const parsed = offerInputSchema.parse({ name: 'ثلاث قطع', quantity: 3, sellingPrice: 60 });
    expect('freeQuantity' in parsed).toBe(false);
  });

  it('a post-order offer may now be saved whatever its wording: there is no gift to refuse', () => {
    const r = offerInputSchema.safeParse({ name: 'زيد علبة وخذ هدية', quantity: 2, sellingPrice: 15, postOrderOffer: true });
    expect(r.success).toBe(true);
  });
});

describe('an order written before the decision still finds its offer — on the total pieces', () => {
  const offer = { id: 'of1', name: 'عرض', quantity: 3, freeQuantity: 0, price: 30, listPrice: null, compareAtPrice: null, isDefault: false, deliveryIncluded: true };

  it('the stored line 2 + 1 for 30 is bound to the converted three-piece offer', () => {
    const bound = offerBoundToLine({ quantity: 2, freeQuantity: 1, total: 30 }, [offer], 2);
    expect(bound?.offer.id).toBe('of1');
    // what the row says is kept: nothing is rewritten, the gift stays one.
    expect(bound?.gift).toBe(1);
  });

  it('a new line of 3 for 30 is bound as it always was', () => {
    expect(offerBoundToLine({ quantity: 3, freeQuantity: 0, total: 30 }, [offer], 2)?.offer.id).toBe('of1');
  });

  it('NEGATIVE: a line of another total pieces or another price is not bound', () => {
    expect(offerBoundToLine({ quantity: 2, freeQuantity: 0, total: 30 }, [offer], 2)).toBeNull();
    expect(offerBoundToLine({ quantity: 2, freeQuantity: 1, total: 25 }, [offer], 2)).toBeNull();
  });

  it('a win-back order of 2 + 1 at the offer’s price still matches the converted offer', () => {
    const order = {
      discountAmount: 0, totalAmount: 30, deliveryFee: 0, shippingCost: 0, priceIncludesDelivery: true,
      items: [{ productId: 'p1', quantity: 2, freeQuantity: 1, lineTotal: 30 }],
    };
    const allowed = { offerId: 'of1', name: 'عرض', quantity: 3, freeQuantity: 0, units: 3, price: 30, listPrice: 30, discounted: false, deliveryIncluded: true };
    expect(orderMatchesOffer(order as never, 'p1', allowed as never, 2)).toBe(true);
  });
});

describe('the order-edit door still recognises an old line as its own offer’s (7/12)', () => {
  const folded = { id: 'of1', productId: 'p1', name: 'عرض', quantity: 4, freeQuantity: 0, listPrice: 40, price: 40, live: true };
  const ctx = (orderOffer: typeof folded) => ({
    minorUnit: 2,
    products: new Map([['p1', { id: 'p1', name: 'منتج', basePrice: 15, status: 'ACTIVE' }]]),
    offers: [orderOffer],
    orderOffer,
    orderDiscount: 0,
  });
  const defaultOf = (line: Parameters<typeof suggestPrice>[0]) =>
    suggestPrice(line, { productId: 'p1', quantity: 8 }, ctx(folded)).find((o) => o.isDefault);

  it('an OLD line of 3 paid + 1 gift for 40 on the folded four-piece offer: the offer is the default for eight', () => {
    const old = { id: 'l', productId: 'p1', productName: 'منتج', quantity: 3, freeQuantity: 1, lineTotal: 40, reservedQty: 4, deliveredQty: null, returnedQty: null };
    expect(defaultOf(old)).toMatchObject({ basis: 'OFFER', offerId: 'of1', lineTotal: 80 });
  });

  it('a NEW line of 4 + 0 for 40 gives the same answer', () => {
    const fresh = { id: 'l', productId: 'p1', productName: 'منتج', quantity: 4, freeQuantity: 0, lineTotal: 40, reservedQty: 4, deliveredQty: null, returnedQty: null };
    expect(defaultOf(fresh)).toMatchObject({ basis: 'OFFER', offerId: 'of1', lineTotal: 80 });
  });

  it('NEGATIVE: a line of 3 + 1 at some other figure is not taken for the offer’s', () => {
    const other = { id: 'l', productId: 'p1', productName: 'منتج', quantity: 3, freeQuantity: 1, lineTotal: 33, reservedQty: 4, deliveredQty: null, returnedQty: null };
    expect(defaultOf(other)?.basis).toBe('KEEP_UNIT');
  });
});
