import { describe, expect, it } from 'vitest';
import { toOfferView } from '@/lib/offers';
import { adoptedOfferFor, withQuantity, type DraftLine } from './ProductLinesEditor';

/**
 * 7/12 — #673 (the price follows the VISIBLE offer of exactly that many pieces) meets «the gift is wording».
 *
 * An offer stored the old way, «قطعتين + قطعة» = quantity 2 + freeQuantity 1, is three pieces to every door: `toOfferView`
 * folds it. So the editor — which only ever sees those views as `liveOffers` — must pick it when the count becomes 3, take
 * ITS price, and never pick a hidden offer of the same count. A converted row (3 + 0) must give the very same answer.
 */
const row = (over: Record<string, unknown>) => ({
  id: 'o', name: 'عرض', quantity: 3, freeQuantity: 0, sellingPrice: 60, compareAtPrice: null, isDefault: false, deliveryIncluded: true, ...over,
});
// The shape `/api/products` hands the screen: only the views of VISIBLE offers (a hidden one is never in `liveOffers`).
const viewOf = (o: ReturnType<typeof row>) => {
  const v = toOfferView(o as never, 2);
  return { id: v.id, name: v.name, quantity: v.quantity, freeQuantity: v.freeQuantity, price: v.price, listPrice: v.listPrice, isDefault: v.isDefault };
};
const productOf = (offers: ReturnType<typeof row>[]) =>
  ({ id: 'p1', name: 'منتج', basePrice: 25, liveOffers: offers.map(viewOf) }) as never;
const line = (over: Partial<DraftLine> = {}): DraftLine =>
  ({ key: 'k', productId: 'p1', quantity: 2, offerId: null, price: '45', pricing: 'saved', opened: { quantity: 2, price: '45' }, ...over }) as DraftLine;

describe('the count meets the offer of that many pieces — whichever way the offer is stored', () => {
  it('an old «2 + 1» row is the three-piece offer: count 3 takes its price by itself', () => {
    const product = productOf([row({ id: 'old', name: 'قطعتين + قطعة هدية', quantity: 2, freeQuantity: 1, sellingPrice: 60 })]);
    expect(adoptedOfferFor(product, 3)).toMatchObject({ id: 'old', quantity: 3, freeQuantity: 0, sellingPrice: 60 });
    const moved = withQuantity(line(), 3, product, 2, true);
    expect(moved).toMatchObject({ quantity: 3, price: '60' });
    expect(moved.confirm).toBeUndefined();
  });

  it('a converted row (3 + 0) answers exactly the same', () => {
    const product = productOf([row({ id: 'conv', quantity: 3, freeQuantity: 0, sellingPrice: 60 })]);
    expect(adoptedOfferFor(product, 3)).toMatchObject({ id: 'conv', quantity: 3, sellingPrice: 60 });
    expect(withQuantity(line(), 3, product, 2, true)).toMatchObject({ quantity: 3, price: '60' });
  });

  it('count 2 no longer finds the old «2 + 1» offer: it is three pieces now, so the price is asked for', () => {
    const product = productOf([row({ id: 'old', quantity: 2, freeQuantity: 1, sellingPrice: 60 })]);
    expect(adoptedOfferFor(product, 2)).toBeUndefined();
    const moved = withQuantity(line({ quantity: 3, price: '60', opened: { quantity: 3, price: '60' } }), 2, product, 2, true);
    expect(moved.confirm).toBe('needed');
  });

  it('two visible three-piece offers (one stored 2 + 1, one 3 + 0): the default one wins, else the first', () => {
    const a = row({ id: 'a', quantity: 2, freeQuantity: 1, sellingPrice: 65 });
    const b = row({ id: 'b', quantity: 3, freeQuantity: 0, sellingPrice: 60, isDefault: true });
    expect(adoptedOfferFor(productOf([a, b]), 3)?.id).toBe('b');
    expect(adoptedOfferFor(productOf([a, { ...b, isDefault: false }]), 3)?.id).toBe('a');
  });

  it('a hidden offer is not in liveOffers, so it is never picked by the count (the screen is only given the visible ones)', () => {
    const visible = row({ id: 'vis', quantity: 3, sellingPrice: 60 });
    const product = productOf([visible]); // the hidden «3 بـ20» was filtered out by the door before the screen
    expect(adoptedOfferFor(product, 3)).toMatchObject({ id: 'vis', sellingPrice: 60 });
  });
});
