import { describe, expect, it } from 'vitest';
import {
  adoptedOfferFor, backToBase, pricesUnconfirmed, priceCheckedOf, withOffer, withPriceConfirmed, withProduct, withQuantity,
  withTypedPrice, type DraftLine,
} from './ProductLinesEditor';

/**
 * THE OWNER'S RULE (6/12, revised 7/12), item by item, on the editor's own functions (a STORED order's editor: `forcePrice`):
 *  1 · nothing changed → the price stays;
 *  2 · choosing an offer → its price goes in by itself;
 *  3 · the count changes (+ − typed, or the offer taken off and pieces put by hand) → a VISIBLE offer of exactly that count puts
 *      its price (the default one, else the first) with nothing to confirm; none → the box is emptied and «تأكدت من السعر» asked;
 *  4 · a hidden offer never lands by itself — the editor is only ever given the visible ones (`liveOffers`);
 *  5 · anything but the count leaves the price alone.
 */
type Product = Parameters<typeof withProduct>[2] & object;
const PRODUCT = {
  id: 'p1', name: 'مقشر', basePrice: 25,
  // Visible only: the hidden «3 بـ20» is not here — `/api/products` never sends a hidden offer in `liveOffers`.
  liveOffers: [
    { id: 'o3', name: '٣ بـ٦٠', quantity: 3, price: 60, freeQuantity: 0, isDefault: true },
    { id: 'o3b', name: '٣ بـ٦٥', quantity: 3, price: 65, freeQuantity: 0 },
    { id: 'o2', name: '٢ بـ٤٥', quantity: 2, price: 45, freeQuantity: 0 },
  ],
} as unknown as Product;

/** The order opened with 3 pieces at 60 (the offer's own price), as the card builds its draft line. */
const stored = (over: Partial<DraftLine> = {}): DraftLine =>
  ({ key: 'k', productId: 'p1', quantity: 3, offerId: null, price: '60', pricing: 'saved', opened: { quantity: 3, price: '60' }, ...over }) as DraftLine;
const q = (line: DraftLine, n: number) => withQuantity(line, n, PRODUCT, 2, true);

describe('1 · nothing changed → the price stays', () => {
  it('the same count changes nothing at all', () => {
    const l = stored();
    expect(q(l, 3)).toBe(l);
  });
  it('an untouched line says nothing for the door to read', () => {
    expect(priceCheckedOf(stored())).toBe(false);
    expect(pricesUnconfirmed([stored()])).toBe(false);
  });
});

describe('2 · an offer picked puts its price by itself', () => {
  it('choosing an offer on a stored line', () => {
    const l = withOffer(stored({ price: '55' }), 'o2', PRODUCT, 2, true);
    expect(l).toMatchObject({ offerId: 'o2', quantity: 2, price: '45' });
    expect(pricesUnconfirmed([l])).toBe(false);
  });
  it('swapping offer for offer — even after the count had asked', () => {
    const asked = q(stored(), 4);
    expect(asked.confirm).toBe('needed');
    const l = withOffer(asked, 'o3', PRODUCT, 2, true);
    expect(l).toMatchObject({ offerId: 'o3', quantity: 3, price: '60' });
    expect(l.confirm).toBeUndefined();
  });
});

describe('3 · the count changes → a visible offer of that count, or the press', () => {
  it('a count with a visible offer takes its price by itself, nothing to confirm', () => {
    const l = q(stored({ quantity: 4, price: undefined, confirm: 'needed' }), 2);
    expect(l).toMatchObject({ quantity: 2, price: '45', offerId: 'o2' });
    expect(l.confirm).toBeUndefined();
    expect(pricesUnconfirmed([l])).toBe(false);
  });
  it('several visible offers of one count: the default one (60), else the first in the saved order', () => {
    expect(adoptedOfferFor(PRODUCT, 3)?.sellingPrice).toBe(60);
    const noDefault = { ...(PRODUCT as object), liveOffers: [{ id: 'x', name: 'x', quantity: 3, price: 65 }, { id: 'y', name: 'y', quantity: 3, price: 70 }] } as unknown as Product;
    expect(adoptedOfferFor(noDefault, 3)?.sellingPrice).toBe(65);
  });
  it.each([[4], [1], [6]])('count %i has no visible offer: the box is emptied and the line waits for the press', (n) => {
    const l = q(stored(), n);
    expect(l.price).toBeUndefined();
    expect(l.confirm).toBe('needed');
    expect(pricesUnconfirmed([l])).toBe(true);
    expect(priceCheckedOf(l)).toBe(false);
  });
  it('THE OWNER’S EXAMPLE: 4 (no offer) → type its price; back to 3 → the offer’s price by itself; +1 and back → the offer’s price again', () => {
    let l = q(stored(), 4);
    expect(l.price).toBeUndefined();
    l = withPriceConfirmed(withTypedPrice(l, '70'));
    expect(l).toMatchObject({ price: '70', confirm: 'done' });
    expect(priceCheckedOf(l)).toBe(true);

    l = q(l, 3);
    expect(l.price).toBe('60'); // by itself, never muddled by the 70 she typed for 4
    expect(l.confirm).toBeUndefined();

    l = q(q(l, 4), 3);
    expect(l.price).toBe('60');
    expect(pricesUnconfirmed([l])).toBe(false);
  });
  it('a count with no offer that comes home to the count the order opened with puts the saved price back', () => {
    const noOffers = { ...(PRODUCT as object), liveOffers: [] } as unknown as Product;
    const opened = stored({ price: '40', opened: { quantity: 3, price: '40' } });
    const moved = withQuantity(opened, 4, noOffers, 2, true);
    expect(moved.price).toBeUndefined();
    const home = withQuantity(moved, 3, noOffers, 2, true);
    expect(home.price).toBe('40');
    expect(home.confirm).toBeUndefined();
  });
  it('taking the offer off moves no count: the price stays; the next count change asks as always', () => {
    const l = withOffer(stored({ offerId: 'o3', pricing: 'follows' }), '', PRODUCT, 2, true);
    expect(l.offerId).toBeNull();
    expect(l.price).toBe('60');
    expect(q(l, 4).confirm).toBe('needed');
  });
  it('the press needs a typed price; typing again asks again — and so does overwriting an offer’s price on a moved count', () => {
    const asked = q(stored(), 4);
    expect(withPriceConfirmed(asked).confirm).toBe('needed'); // empty box: nothing to confirm
    const done = withPriceConfirmed(withTypedPrice(asked, '70'));
    expect(done.confirm).toBe('done');
    expect(withTypedPrice(done, '71').confirm).toBe('needed');

    const onOffer = q(stored(), 2); // 45 by itself
    expect(withTypedPrice(onOffer, '40').confirm).toBe('needed');
  });
  it('a screen that is not a stored order (no forcePrice) behaves as before: the price follows the catalogue', () => {
    const l = withQuantity(stored({ pricing: 'follows' }), 4, PRODUCT, 2);
    expect(l.price).toBe('100');
    expect(l.confirm).toBeUndefined();
  });
});

describe('4 · a hidden offer never lands by itself', () => {
  it('3 pieces → the visible 60, never the hidden 20 (the editor only holds the visible offers)', () => {
    expect(q(stored({ quantity: 5, price: undefined, opened: { quantity: 5, price: '90' } }), 3).price).toBe('60');
  });
  it('a count whose only offer is hidden (7) is a count with no offer: it asks', () => {
    expect(q(stored(), 7).confirm).toBe('needed');
  });
});

describe('5 · anything but the count leaves the price alone', () => {
  it('a product swap drops any question and prices from the catalogue', () => {
    const l = withProduct(q(stored(), 4), 'p1', PRODUCT, 2);
    expect(l.confirm).toBeUndefined();
  });
  it('restoring the catalogue price on a moved line still waits for the press', () => {
    const l = backToBase(q(stored(), 4), PRODUCT, 2);
    expect(l.price).toBe('100');
    expect(l.confirm).toBe('needed');
  });
});
