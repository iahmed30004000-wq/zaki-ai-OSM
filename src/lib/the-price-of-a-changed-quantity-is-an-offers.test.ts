import { describe, expect, it } from 'vitest';
import { flatGoodsEdit } from './order-line-apply';
import {
  proportionalForbidden,
  resolveLineEdits,
  type OfferFact,
  type PricingContext,
  type StoredLine,
} from './order-line-edit';

/**
 * ═══════════════════════════════════════════════════════════════════════
 * A CHANGED QUANTITY IS PRICED FROM THE OFFER WHOSE QUANTITY IS THE NEW ONE — NEVER BY DIVIDING THE BUNDLE'S PRICE
 * (the owner, 6/12 — SY1-2026-0980).
 *
 * The customer ordered one truffle (12$). The landing page swapped the order to the three-piece offer (25$). Then the agent put
 * the quantity back from 3 to 1 — and the system priced one piece at 25 ÷ 3 = 8.33. The right price of one piece is the offer
 * of one piece. Where NO offer has the new quantity there is no price, and the draft is refused with a sentence.
 *
 * The numbers are the store's: 12 for one, 25 for three. None of them is written in the code under test.
 * ═══════════════════════════════════════════════════════════════════════
 */

const TRUFFLE = 'prod-truffle-1';

const ONE: OfferFact = { id: 'offer-one', productId: TRUFFLE, name: 'قطعة واحدة', quantity: 1, freeQuantity: 0, listPrice: 12, price: 12, live: true };
const THREE: OfferFact = { id: 'offer-three', productId: TRUFFLE, name: 'قطعتين + قطعة هدية', quantity: 3, freeQuantity: 0, listPrice: 25, price: 25, live: true };
const TWO_PLUS_ONE: OfferFact = { id: 'offer-2p1', productId: TRUFFLE, name: 'قطعتين + قطعة', quantity: 2, freeQuantity: 1, listPrice: 25, price: 25, live: true };

const line = (over: Partial<StoredLine> = {}): StoredLine => ({
  id: 'line-1',
  productId: TRUFFLE,
  productName: 'كمأة',
  quantity: 3,
  freeQuantity: 0,
  lineTotal: 25,
  reservedQty: 0,
  deliveredQty: null,
  returnedQty: null,
  ...over,
});

const ctx = (orderOffer: OfferFact | null, offers: OfferFact[]): PricingContext => ({
  minorUnit: 2,
  products: new Map([[TRUFFLE, { id: TRUFFLE, name: 'كمأة', basePrice: 15, status: 'ACTIVE' }]]),
  offers,
  orderOffer,
  orderDiscount: 0,
});

describe('SY1-2026-0980 · three pieces for 25, the agent makes it one', () => {
  it('one piece costs the offer of one piece — 12, never 25 ÷ 3 = 8.33', () => {
    const stored = line();
    // The way the approved-request door writes «quantity 1» with no price (the shorthand), and the way a draft asks.
    for (const edit of [flatGoodsEdit(stored, { quantity: 1 }), { lineId: stored.id, quantity: 1 }]) {
      const r = resolveLineEdits([stored], [edit], ctx(THREE, [ONE, THREE]));
      expect(r.lines[0].lineTotal.to).toBe(12);
      expect(r.lines[0]).toMatchObject({ basis: 'OFFER', offerId: ONE.id });
      expect(r.problems.filter((p) => p.blocking)).toEqual([]);
    }
  });

  it('the bundle is on the line as «قطعتين + قطعة»: one piece is still 12, and the gift of the old bundle does not follow', () => {
    const stored = line({ quantity: 2, freeQuantity: 1 });
    const r = resolveLineEdits([stored], [flatGoodsEdit(stored, { quantity: 1 })], ctx(TWO_PLUS_ONE, [ONE, TWO_PLUS_ONE]));
    expect(r.lines[0].lineTotal.to).toBe(12);
    expect(r.lines[0].freeQuantity.to).toBe(0);
  });

  it('with no offer of two pieces, two pieces have NO price — refused, and the line keeps the figure it had', () => {
    const stored = line();
    const r = resolveLineEdits([stored], [flatGoodsEdit(stored, { quantity: 2 })], ctx(THREE, [ONE, THREE]));
    const stop = r.problems.find((p) => p.code === 'OFFER_QTY_NO_MATCH');
    expect(stop?.blocking).toBe(true);
    expect(r.lines[0].lineTotal.to).toBe(25);
  });

  it('the offer is looked for by quantity, in the order the catalogue lists them — not the nearest, not the cheapest', () => {
    const stored = line({ quantity: 1, lineTotal: 12 });
    const r = resolveLineEdits([stored], [{ lineId: stored.id, quantity: 3 }], ctx(ONE, [ONE, THREE]));
    expect(r.lines[0].lineTotal.to).toBe(25);
    expect(r.lines[0]).toMatchObject({ basis: 'OFFER', offerId: THREE.id });
  });

  it('proportional division is forbidden exactly where a bundle priced the line, and nowhere else', () => {
    const c = ctx(THREE, [ONE, THREE]);
    expect(proportionalForbidden(line(), { productId: TRUFFLE, quantity: 1 }, c)).toBe(true);
    expect(proportionalForbidden(line(), { productId: TRUFFLE, quantity: 4 }, c)).toBe(true);
    // two whole bundles of «٣ بـ٢٥» are 50: the offer's own arithmetic, not a division
    expect(proportionalForbidden(line(), { productId: TRUFFLE, quantity: 6 }, c)).toBe(false);
    // an order taken on no offer keeps the multiplication of its piece price
    expect(proportionalForbidden(line({ quantity: 1, lineTotal: 15 }), { productId: TRUFFLE, quantity: 2 }, ctx(null, [ONE, THREE]))).toBe(false);
  });
});

describe('an ordinary single piece, nothing changed', () => {
  it('stays at 12 and no problem is raised — a line whose quantity does not move is not re-priced', () => {
    const stored = line({ quantity: 1, lineTotal: 12 });
    const r = resolveLineEdits([stored], [{ lineId: stored.id }], ctx(ONE, [ONE, THREE]));
    expect(r.lines[0]).toMatchObject({ changed: false, lineTotal: { from: 12, to: 12 } });
    expect(r.problems).toEqual([]);
  });

  it('and asking for the quantity it already has changes nothing either', () => {
    const stored = line({ quantity: 1, lineTotal: 12 });
    const r = resolveLineEdits([stored], [flatGoodsEdit(stored, { quantity: 1 })], ctx(ONE, [ONE, THREE]));
    expect(r.lines[0].changed).toBe(false);
    expect(r.problems.filter((p) => p.blocking)).toEqual([]);
  });
});
