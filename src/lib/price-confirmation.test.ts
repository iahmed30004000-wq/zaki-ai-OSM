import { describe, expect, it } from 'vitest';
import { unconfirmedCountChanges } from './price-confirmation';

/** «تأكدت من السعر» (6/12): the server holds the screen to it — a new count never arrives with a price nobody looked at. */
describe('unconfirmedCountChanges', () => {
  const stored = [{ productId: 'a', quantity: 3 }, { productId: 'b', quantity: 1 }];

  it('a count that moved, with no word that she checked the price, is named', () => {
    expect(unconfirmedCountChanges(stored, [{ productId: 'a', quantity: 1 }, { productId: 'b', quantity: 1 }])).toEqual([0]);
  });

  it('the same count needs nothing — a colour, a size or an address never asks', () => {
    expect(unconfirmedCountChanges(stored, [{ productId: 'a', quantity: 3 }, { productId: 'b', quantity: 1 }])).toEqual([]);
  });

  it('a moved count with the word is fine', () => {
    expect(unconfirmedCountChanges(stored, [{ productId: 'a', quantity: 4, priceChecked: true }, { productId: 'b', quantity: 1 }])).toEqual([]);
  });

  it('priceChecked:false is not the word', () => {
    expect(unconfirmedCountChanges(stored, [{ productId: 'a', quantity: 4, priceChecked: false }])).toEqual([0]);
  });

  it('a product she added is priced by the catalogue — not a count change', () => {
    expect(unconfirmedCountChanges(stored, [{ productId: 'a', quantity: 3 }, { productId: 'c', quantity: 2 }])).toEqual([]);
  });

  it('two lines of one product answer each for its own count', () => {
    const two = [{ productId: 'a', quantity: 1 }, { productId: 'a', quantity: 2 }];
    expect(unconfirmedCountChanges(two, [{ productId: 'a', quantity: 1 }, { productId: 'a', quantity: 3 }])).toEqual([1]);
  });
});
