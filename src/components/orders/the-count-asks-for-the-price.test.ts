import { describe, expect, it } from 'vitest';
import {
  backToBase, pricesUnconfirmed, priceCheckedOf, withOffer, withPriceConfirmed, withProduct, withQuantity, withTypedPrice,
  type DraftLine,
} from './ProductLinesEditor';

type ProductOption = Parameters<typeof withProduct>[2] & object;

/**
 * THE OWNER'S RULE (6/12), item by item, on the editor's own functions:
 *  1 · choosing an offer (or swapping one for another) puts the price from the offer — nothing to confirm;
 *  2 · changing the count (+ − typed, or the offer taken off) empties the price and asks «تأكدت من السعر»;
 *  3 · anything else leaves the price alone;  4 · the discount box is not in the editor at all (free, as before).
 */
const PRODUCT = {
  id: 'p1', name: 'مقشر', basePrice: 25,
  liveOffers: [
    { id: 'o3', name: '٣ بـ٦٠', quantity: 3, price: 60, freeQuantity: 0 },
    { id: 'o2', name: '٢ بـ٤٥', quantity: 2, price: 45, freeQuantity: 0 },
  ],
} as unknown as ProductOption;

const stored = (over: Partial<DraftLine> = {}): DraftLine =>
  ({ key: 'k', productId: 'p1', quantity: 3, offerId: null, price: '60', pricing: 'saved', ...over }) as DraftLine;

describe('1 · an offer puts its own price, with nothing to confirm', () => {
  it('choosing an offer on a stored line', () => {
    const l = withOffer(stored(), 'o2', PRODUCT, 2, true);
    expect(l).toMatchObject({ offerId: 'o2', quantity: 2, price: '45' });
    expect(pricesUnconfirmed([l])).toBe(false);
  });
  it('swapping offer for offer — even after the count had asked', () => {
    const asked = withQuantity(stored(), 5, PRODUCT, 2, true);
    expect(asked.confirm).toBe('needed');
    const l = withOffer(asked, 'o3', PRODUCT, 2, true);
    expect(l).toMatchObject({ offerId: 'o3', quantity: 3, price: '60' });
    expect(l.confirm).toBeUndefined();
  });
});

describe('2 · a changed count empties the price and asks', () => {
  it.each([[4], [2], [1]])('count %i: the box is empty and the line waits', (q) => {
    const l = withQuantity(stored(), q, PRODUCT, 2, true);
    expect(l.price).toBeUndefined();
    expect(l.confirm).toBe('needed');
    expect(pricesUnconfirmed([l])).toBe(true);
    expect(priceCheckedOf(l)).toBe(false);
  });
  it('taking the offer off asks too', () => {
    const l = withOffer(stored({ offerId: 'o3', pricing: 'follows' }), 'none', PRODUCT, 2, true);
    expect(l.price).toBeUndefined();
    expect(l.confirm).toBe('needed');
  });
  it('the press needs a typed price, and typing again asks again', () => {
    const asked = withQuantity(stored(), 4, PRODUCT, 2, true);
    expect(withPriceConfirmed(asked).confirm).toBe('needed'); // empty box: nothing to confirm
    const typed = withTypedPrice(asked, '70');
    const done = withPriceConfirmed(typed);
    expect(done.confirm).toBe('done');
    expect(priceCheckedOf(done)).toBe(true);
    expect(withTypedPrice(done, '71').confirm).toBe('needed');
  });
  it('a screen that is not a stored order (no forcePrice) behaves as before: the price follows the catalogue', () => {
    const l = withQuantity(stored({ pricing: 'follows' }), 4, PRODUCT, 2);
    expect(l.price).toBe('100');
    expect(l.confirm).toBeUndefined();
  });
});

describe('3 · anything but the count leaves the price alone', () => {
  it('the same count changes nothing', () => {
    const l = stored();
    expect(withQuantity(l, 3, PRODUCT, 2, true)).toBe(l);
  });
  it('a product swap drops any question and prices from the catalogue', () => {
    const l = withProduct(withQuantity(stored(), 4, PRODUCT, 2, true), 'p1', PRODUCT, 2);
    expect(l.confirm).toBeUndefined();
  });
  it('an untouched line says the word true — the server compares the count itself', () => {
    expect(priceCheckedOf(stored())).toBe(true);
  });
  it('restoring the catalogue price on an asked line still waits for the press', () => {
    const l = backToBase(withQuantity(stored(), 4, PRODUCT, 2, true), PRODUCT, 2);
    expect(l.price).toBe('100');
    expect(l.confirm).toBe('needed');
  });
});
