import { describe, expect, it, vi } from 'vitest';
import {
  PRICE_MISMATCH_CODE,
  PriceMismatchRefusal,
  answerPriceMismatch,
  assertPriceMatches,
  priceMismatch,
  priceMismatches,
  type PriceOffer,
} from './order-price-match';

/**
 * ═══════════════════════════════════════════════════════════════════════
 * «السعر مش مطابق لأي عرض» — AN ORDER IS CONFIRMED AND SHIPPED ONLY AT A PRICE AN OFFER MAKES (the owner, 6/12).
 *
 * SY1-2026-1112 · 1034 · 0843: the landing page swapped the order to the three-piece offer (25$), the agent made the quantity
 * one and took the difference off in the DISCOUNT box — 15$ where the offer of one piece is 12$. The box is allowed; what it
 * hides is not: the goods before the discount were «one piece for 25», which no offer makes.
 *
 * The store's numbers: 12 for one, 25 for three, a catalogue price of 15 that nobody has updated. None of them is in the code.
 * ═══════════════════════════════════════════════════════════════════════
 */

const P = 'prod-truffle-1';
const OFFERS: PriceOffer[] = [
  { productId: P, quantity: 1, price: 12, listPrice: null },
  { productId: P, quantity: 3, price: 25, listPrice: null },
];
const BASES = new Map([[P, 15]]);
const check = (lines: Array<{ quantity: number; total: number }>, offers = OFFERS) =>
  priceMismatch({ lines: lines.map((l) => ({ productId: P, ...l })), offers, basePrices: BASES, minorUnit: 2 });

describe('SY1-2026-1112 · the discount box does not make the goods an offer', () => {
  it('one piece for 25 before a 10 discount is no offer — the order stops, whatever the box brought it down to', () => {
    // 25 − 10 = 15 collected, which is also the stale base price: both roads lead to the same stop.
    expect(check([{ quantity: 1, total: 25 }])).toEqual({ productId: P, quantity: 1, total: 25 });
  });

  it('one piece at the catalogue price (15) is no offer either while the product HAS offers — the base price is the stale one', () => {
    expect(check([{ quantity: 1, total: 15 }])).toEqual({ productId: P, quantity: 1, total: 15 });
  });

  it('one piece at its offer (12) passes — and so does a discount typed on top of it, which is not asked', () => {
    expect(check([{ quantity: 1, total: 12 }])).toBeNull();
  });
});

describe('an ordinary single piece, nothing changed', () => {
  it('12 for one and 25 for three pass; so do whole bundles and bundles side by side', () => {
    expect(check([{ quantity: 1, total: 12 }])).toBeNull();
    expect(check([{ quantity: 3, total: 25 }])).toBeNull();
    expect(check([{ quantity: 6, total: 50 }])).toBeNull();
    // 1 + 3 = four pieces at 12 + 25
    expect(check([{ quantity: 4, total: 37 }])).toBeNull();
  });

  it('the same product on two lines is asked as one: 1 + 2 pieces at 12 + 13 make the price of three (25); at 15 + 27 they make 42', () => {
    expect(check([{ quantity: 1, total: 12 }, { quantity: 2, total: 13 }])).toBeNull(); // 12 + 13 = 25 for three pieces
    expect(check([{ quantity: 1, total: 15 }, { quantity: 2, total: 27 }])).not.toBeNull(); // 42 for three
  });

  it('a product with NO offer is held to its catalogue price; with neither it is not held to anything', () => {
    expect(check([{ quantity: 2, total: 30 }], [])).toBeNull();
    expect(check([{ quantity: 2, total: 28 }], [])).not.toBeNull();
    expect(priceMismatch({ lines: [{ productId: P, quantity: 2, total: 28 }], offers: [], basePrices: new Map(), minorUnit: 2 })).toBeNull();
  });

  it('a bundle sold with its own reduction is matched at its price or at its list price (the manual door keeps the reduction in the discount)', () => {
    const reduced: PriceOffer[] = [{ productId: P, quantity: 3, price: 25, listPrice: 28 }];
    expect(check([{ quantity: 3, total: 25 }], reduced)).toBeNull();
    expect(check([{ quantity: 3, total: 28 }], reduced)).toBeNull();
    expect(check([{ quantity: 3, total: 26 }], reduced)).not.toBeNull();
  });

  it('a rounding on the way into the lines (one minor unit per line) is not a new price', () => {
    expect(check([{ quantity: 3, total: 25.01 }])).toBeNull();
    expect(check([{ quantity: 3, total: 25.02 }])).not.toBeNull();
  });
});

/** A database that answers the three reads and nothing else. */
function fake(orders: unknown[], offers: unknown[], products: unknown[]) {
  return {
    order: { findMany: vi.fn(async () => orders) },
    offer: { findMany: vi.fn(async () => offers) },
    product: { findMany: vi.fn(async () => products) },
  };
}
const OFFER_ROWS = [
  { id: 'o1', productId: P, name: 'قطعة', quantity: 1, freeQuantity: 0, sellingPrice: 12, discount: 0, compareAtPrice: null, isDefault: false },
  { id: 'o3', productId: P, name: 'ثلاث', quantity: 3, freeQuantity: 0, sellingPrice: 25, discount: 0, compareAtPrice: null, isDefault: true },
];
const PRODUCT_ROWS = [{ id: P, basePrice: 15 }];
const ORDER = (over: Record<string, unknown>) => ({ id: 'ord-1', offerId: null, discountAmount: 0, replacesOrderId: null, winbackTerms: null, ...over });

describe('the reader — three reads for the whole list, the discount taken back off the lines', () => {
  it('1112 as the database holds it: one piece, 25 − 10 discount = 15 collected — stopped, by the goods before the discount', async () => {
    const db = fake(
      [ORDER({ discountAmount: 10, items: [{ productId: P, quantity: 1, lineTotal: 15, discountShare: 10 }] })],
      OFFER_ROWS,
      PRODUCT_ROWS
    );
    const wrong = await priceMismatches(db as never, { companyId: 'c1', orderIds: ['ord-1'], minorUnit: 2 });
    expect(wrong.get('ord-1')).toEqual({ productId: P, quantity: 1, total: 25 });
  });

  it('the same order with the offer of one piece restored, and a discount of 2 typed on top, passes', async () => {
    const db = fake(
      [ORDER({ discountAmount: 2, items: [{ productId: P, quantity: 1, lineTotal: 10, discountShare: 2 }] })],
      OFFER_ROWS,
      PRODUCT_ROWS
    );
    expect((await priceMismatches(db as never, { companyId: 'c1', orderIds: ['ord-1'], minorUnit: 2 })).size).toBe(0);
  });

  it('three reads however many orders are asked, and none for an empty list', async () => {
    const db = fake(
      [ORDER({ id: 'a', items: [{ productId: P, quantity: 1, lineTotal: 12, discountShare: 0 }] }), ORDER({ id: 'b', items: [{ productId: P, quantity: 3, lineTotal: 25, discountShare: 0 }] })],
      OFFER_ROWS,
      PRODUCT_ROWS
    );
    await priceMismatches(db as never, { companyId: 'c1', orderIds: ['a', 'b'], minorUnit: 2 });
    expect([db.order.findMany, db.offer.findMany, db.product.findMany].map((f) => f.mock.calls.length)).toEqual([1, 1, 1]);
    const none = fake([], [], []);
    await priceMismatches(none as never, { companyId: 'c1', orderIds: [], minorUnit: 2 });
    expect(none.order.findMany).not.toHaveBeenCalled();
  });

  it('a win-back and a replacement are not asked here: they have their own price gate or none', async () => {
    const db = fake(
      [
        ORDER({ id: 'wb', winbackTerms: { productId: P }, items: [{ productId: P, quantity: 1, lineTotal: 9, discountShare: 0 }] }),
        ORDER({ id: 'rp', replacesOrderId: 'old', items: [{ productId: P, quantity: 1, lineTotal: 0, discountShare: 0 }] }),
      ],
      OFFER_ROWS,
      PRODUCT_ROWS
    );
    expect((await priceMismatches(db as never, { companyId: 'c1', orderIds: ['wb', 'rp'], minorUnit: 2 })).size).toBe(0);
  });

  it('the yes is refused with the code and the sentence the agent reads — and writes nothing (it throws inside the transaction)', async () => {
    const db = fake([ORDER({ items: [{ productId: P, quantity: 1, lineTotal: 15, discountShare: 0 }] })], OFFER_ROWS, PRODUCT_ROWS);
    const refused = await assertPriceMatches(db as never, { companyId: 'c1', orderId: 'ord-1', minorUnit: 2 }).catch((e) => e);
    expect(refused).toBeInstanceOf(PriceMismatchRefusal);
    const answer = answerPriceMismatch(refused)!;
    expect(answer.status).toBe(409);
    const body = await answer.json();
    expect(body.code).toBe(PRICE_MISMATCH_CODE);
    expect(body.errorAr).toContain('السعر مش مطابق لأي عرض');
    // …and an order at its offer's price is let through.
    const ok = fake([ORDER({ items: [{ productId: P, quantity: 1, lineTotal: 12, discountShare: 0 }] })], OFFER_ROWS, PRODUCT_ROWS);
    await expect(assertPriceMatches(ok as never, { companyId: 'c1', orderId: 'ord-1', minorUnit: 2 })).resolves.toBeUndefined();
    expect(answerPriceMismatch(new Error('x'))).toBeNull();
  });
});
