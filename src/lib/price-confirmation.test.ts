import { describe, expect, it } from 'vitest';
import { countLineVerdict, countVerdicts, offerPriceForCount, unconfirmedCountChanges, type VisibleOffer } from './price-confirmation';

/**
 * «تأكدت من السعر» (6/12) and the visible offer (7/12): the door holds the screen to it — a new count arrives with a visible
 * offer's price for that count, or with a typed price and the word that she pressed.
 */
const OFFERS: VisibleOffer[] = [
  { productId: 'a', quantity: 3, price: 60 },
  { productId: 'a', quantity: 5, price: 90, isDefault: true },
  { productId: 'a', quantity: 5, price: 95 },
];

describe('offerPriceForCount — what a count takes by itself', () => {
  it('the visible offer of exactly that many pieces', () => {
    expect(offerPriceForCount(OFFERS, 'a', 3)).toBe(60);
  });
  it('several of one count: the default one, else the first in the saved order', () => {
    expect(offerPriceForCount(OFFERS, 'a', 5)).toBe(90);
    expect(offerPriceForCount([{ productId: 'a', quantity: 5, price: 95 }, { productId: 'a', quantity: 5, price: 99 }], 'a', 5)).toBe(95);
  });
  it('no offer of that count (4), or another product’s: nothing', () => {
    expect(offerPriceForCount(OFFERS, 'a', 4)).toBeNull();
    expect(offerPriceForCount(OFFERS, 'b', 3)).toBeNull();
  });
  it('a hidden offer is not in the list the door reads, so it never lands by itself', () => {
    // the door passes only the visible ones: the hidden «3 بـ20» is simply absent
    expect(offerPriceForCount([{ productId: 'a', quantity: 3, price: 25 }], 'a', 3)).toBe(25);
  });
});

describe('countLineVerdict', () => {
  const line = (over: object) => ({ productId: 'a', quantity: 3, ...over });
  it('the offer’s own price, no word: OFFER', () => {
    expect(countLineVerdict(line({ unitPrice: 60 }), OFFERS, 2)).toBe('OFFER');
  });
  it('any visible offer of the count counts as the system’s price (95 beside the default 90)', () => {
    expect(countLineVerdict(line({ quantity: 5, unitPrice: 95 }), OFFERS, 2)).toBe('OFFER');
  });
  it('a count with no offer: the typed price and the press → TYPED; without the press → UNCONFIRMED', () => {
    expect(countLineVerdict(line({ quantity: 4, unitPrice: 70, priceChecked: true }), OFFERS, 2)).toBe('TYPED');
    expect(countLineVerdict(line({ quantity: 4, unitPrice: 70 }), OFFERS, 2)).toBe('UNCONFIRMED');
    expect(countLineVerdict(line({ quantity: 4, unitPrice: 70, priceChecked: false }), OFFERS, 2)).toBe('UNCONFIRMED');
  });
  it('a count with no offer and no price at all is UNCONFIRMED even with the word', () => {
    expect(countLineVerdict(line({ quantity: 4, priceChecked: true }), OFFERS, 2)).toBe('UNCONFIRMED');
  });
  it('another price against an existing offer: pressed → OVERRIDE (a price change), unpressed → UNCONFIRMED', () => {
    expect(countLineVerdict(line({ unitPrice: 55, priceChecked: true }), OFFERS, 2)).toBe('OVERRIDE');
    expect(countLineVerdict(line({ unitPrice: 55 }), OFFERS, 2)).toBe('UNCONFIRMED');
  });
  it('the offer’s price is compared to the currency’s decimals, not exactly', () => {
    expect(countLineVerdict(line({ unitPrice: 60.0004 }), OFFERS, 3)).toBe('OFFER');
    expect(countLineVerdict(line({ unitPrice: 60.001 }), OFFERS, 3)).toBe('UNCONFIRMED');
  });
});

describe('countVerdicts / unconfirmedCountChanges', () => {
  const stored = [{ productId: 'a', quantity: 3 }, { productId: 'b', quantity: 1 }];

  it('a moved count with no price and no word is named', () => {
    expect(unconfirmedCountChanges(stored, [{ productId: 'a', quantity: 4 }, { productId: 'b', quantity: 1 }], OFFERS, 2)).toEqual([0]);
  });
  it('the same count needs nothing — a colour, a size or an address never asks', () => {
    expect(unconfirmedCountChanges(stored, [{ productId: 'a', quantity: 3 }, { productId: 'b', quantity: 1 }], OFFERS, 2)).toEqual([]);
    expect(countVerdicts(stored, [{ productId: 'a', quantity: 3 }], OFFERS, 2).size).toBe(0);
  });
  it('the offer’s price without the word is fine; a typed price with the word is fine; without it is not', () => {
    expect(unconfirmedCountChanges(stored, [{ productId: 'a', quantity: 5, unitPrice: 90 }], OFFERS, 2)).toEqual([]);
    expect(unconfirmedCountChanges(stored, [{ productId: 'a', quantity: 4, unitPrice: 70, priceChecked: true }], OFFERS, 2)).toEqual([]);
    expect(unconfirmedCountChanges(stored, [{ productId: 'a', quantity: 4, unitPrice: 70 }], OFFERS, 2)).toEqual([0]);
  });
  it('a product she added is priced by the catalogue — not a count change', () => {
    expect(unconfirmedCountChanges(stored, [{ productId: 'a', quantity: 3 }, { productId: 'c', quantity: 2 }], OFFERS, 2)).toEqual([]);
  });
  it('two lines of one product answer each for its own count', () => {
    const two = [{ productId: 'a', quantity: 1 }, { productId: 'a', quantity: 2 }];
    expect(unconfirmedCountChanges(two, [{ productId: 'a', quantity: 1 }, { productId: 'a', quantity: 3, unitPrice: 60 }], OFFERS, 2)).toEqual([]);
    expect(unconfirmedCountChanges(two, [{ productId: 'a', quantity: 1 }, { productId: 'a', quantity: 4 }], OFFERS, 2)).toEqual([1]);
  });
  it('no offers known (the catalogue could not be read): every moved count needs its price and the press — fail closed', () => {
    expect(unconfirmedCountChanges(stored, [{ productId: 'a', quantity: 5, unitPrice: 90 }], [], 2)).toEqual([0]);
  });
});
