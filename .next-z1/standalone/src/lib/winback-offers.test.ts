import { describe, expect, it, vi } from 'vitest';
import {
  allowedWinbackOffers, effectiveWinbackRule, neverDrops, orderMatchesOffer, parseWinbackTerms, pickInitialOffer, pricingOf,
  winbackOfferPrice, winbackSiblingConflicts, type AllowedOffer, type OrderMoneyFacts,
} from './winback-offers';
import { DEFAULT_WINBACK_RULE, winbackVerdict, type WinbackSource } from './winback';
import { viewWhere } from './winback-filters';
import { dealEvenly } from './winback-takers';
import type { CenterWinback } from './confirmation-center/settings-model';

vi.mock('./db', () => ({ db: {} }));
vi.mock('./winback-bulk', () => ({ bulkAgents: vi.fn() }));
vi.mock('./confirmation-center/desk-context', () => ({ readDeskAgents: vi.fn() }));

/**
 * STAGE 6 — what a win-back order under a store's new rules may be sold at, which lost orders drop, and the even split. Pure; every
 * figure is written by hand.
 */

const offer = (id: string, quantity: number, price: number, over: Partial<{ freeQuantity: number; isDefault: boolean; deliveryIncluded: boolean }> = {}) => ({
  id, name: `عرض ${id}`, quantity, freeQuantity: 0, price, isDefault: false, deliveryIncluded: true, ...over,
});
const ONE = offer('o1', 1, 15);
const THREE = offer('o3', 3, 30, { isDefault: true });

const policy: CenterWinback = {
  afterDays: 3,
  reasons: [
    { code: 'PRICE_TOO_HIGH', pricing: 'DISCOUNT' },
    { code: 'CUSTOMER_CHANGED_MIND', pricing: 'NORMAL' },
    { code: 'NO_ANSWER_3_ATTEMPTS', pricing: 'DISCOUNT' },
    // A stored document that carries one that may never drop (the save refuses it): it still never drops.
    { code: 'OUT_OF_SERVICE_AREA', pricing: 'DISCOUNT' },
  ],
  discounts: [
    { offerId: 'o1', kind: 'PERCENT', value: 20 },
    { offerId: 'o3', kind: 'AMOUNT', value: 5 },
  ],
};

const allow = (pricing: 'DISCOUNT' | 'NORMAL', offers = [THREE, ONE], extra: { unitCost?: number; minorUnit?: number; discounts?: CenterWinback['discounts'] } = {}) =>
  allowedWinbackOffers({ offers, discounts: extra.discounts ?? policy.discounts, pricing, minorUnit: extra.minorUnit ?? 2, unitCost: extra.unitCost ?? 1 });

describe('the price is the offer’s own, less the store’s discount — and only the server’s', () => {
  it('a percentage and a fixed amount, fewest pieces first', () => {
    expect(allow('DISCOUNT').map((o) => [o.offerId, o.listPrice, o.price, o.discounted])).toEqual([
      ['o1', 15, 12, true],
      ['o3', 30, 25, true],
    ]);
  });

  it('a reason offered at the normal price gets no discount at all', () => {
    expect(allow('NORMAL').map((o) => [o.offerId, o.price, o.discounted])).toEqual([
      ['o1', 15, false],
      ['o3', 30, false],
    ]);
  });

  it('an offer with no discount of its own is offered at its price', () => {
    expect(allow('DISCOUNT', [ONE, THREE], { discounts: [policy.discounts[0]] }).map((o) => o.price)).toEqual([12, 30]);
  });

  it('rounded by the currency: three places for the dinar', () => {
    expect(winbackOfferPrice(9.999, { kind: 'PERCENT', value: 15 }, 3)).toBe(8.499);
    expect(winbackOfferPrice(9.999, { kind: 'PERCENT', value: 15 }, 2)).toBe(8.5);
  });

  it('NEGATIVE: a price of zero or less is never offered', () => {
    const got = allow('DISCOUNT', [ONE, THREE], { discounts: [{ offerId: 'o1', kind: 'AMOUNT', value: 15 }] });
    expect(got.map((o) => o.offerId)).toEqual(['o3']);
  });

  it('NEGATIVE: a discounted price under what its pieces cost is never offered (the gift is a piece too)', () => {
    const gift = offer('o3', 2, 30, { freeQuantity: 1 });
    // 3 pieces cost 27 > 25; the single at 12 covers its 9
    expect(allow('DISCOUNT', [ONE, gift], { unitCost: 9 }).map((o) => o.offerId)).toEqual(['o1']);
  });

  it('NEGATIVE: a discount that makes the bigger offer no dearer than a smaller one takes the bigger out', () => {
    const got = allow('DISCOUNT', [ONE, THREE], { discounts: [{ offerId: 'o3', kind: 'AMOUNT', value: 15 }] });
    expect(got.map((o) => o.offerId)).toEqual(['o1']);
  });

  it('…and 2.6 judges it against EVERY offer of the product, a smaller one at its normal price included', () => {
    const all = [
      { offerId: 'o1', productId: 'p', productName: 'ألف', offerName: 'قطعة', units: 1, price: 15 },
      { offerId: 'o3', productId: 'p', productName: 'ألف', offerName: 'تلات', units: 3, price: 30 },
      { offerId: 'x1', productId: 'q', productName: 'باء', offerName: 'قطعة', units: 1, price: 40 },
    ];
    const found = winbackSiblingConflicts([{ offerId: 'o3', kind: 'AMOUNT', value: 16 }], all);
    expect(found.map((f) => [f.bigger.offerId, f.smaller.offerId, f.bigger.winbackPrice])).toEqual([['o3', 'o1', 14]]);
    expect(winbackSiblingConflicts([{ offerId: 'o3', kind: 'AMOUNT', value: 5 }], all)).toEqual([]);
  });

  it('the first offer a new order is written on: the original’s, else the same pieces, else the default', () => {
    const list = allow('NORMAL');
    expect(pickInitialOffer(list, { offerId: 'o1', units: 3 })?.offerId).toBe('o1');
    expect(pickInitialOffer(list, { offerId: 'gone', units: 3 })?.offerId).toBe('o3');
    expect(pickInitialOffer(list, { offerId: null, units: 7 })?.offerId).toBe('o3');
    expect(pickInitialOffer([], { offerId: null, units: 1 })).toBeNull();
  });
});

describe('which lost orders drop, and how they are priced', () => {
  it.each(['DUPLICATE_ORDER', 'WRONG_NUMBER', 'FAKE_ORDER', 'MODERATOR_DATA_ERROR', 'OUT_OF_SERVICE_AREA'])('NEGATIVE: %s never drops, whatever is stored', (code) => {
    expect(neverDrops({ rejectionReason: code })).toBe(true);
    expect(effectiveWinbackRule({ ...DEFAULT_WINBACK_RULE }, policy).reasons).not.toContain(code);
    expect(pricingOf(policy, code)).toBe('NORMAL');
  });

  const now = new Date('2026-11-30T09:00:00Z');
  const back: WinbackSource = {
    confirmationStatus: 'CONFIRMED', rejectionReason: null, rejectedAt: null, shippedAt: new Date('2026-11-01'), shippingStatus: 'RETURNED',
    returnReceivedAt: new Date('2026-11-10'), replacedByOrderNumber: null, replacesOrderNumber: null, sellingPrice: 30, discountAmount: 0,
  };
  const rule = effectiveWinbackRule({ ...DEFAULT_WINBACK_RULE }, policy);

  it('NEGATIVE: a parcel the courier could not take to its area, or one cancelled as out of coverage, never drops — by the verdict', () => {
    for (const lost of [{ deliveryFailureReason: 'AREA_NOT_SERVICED' }, { rejectionReason: 'OUT_OF_SERVICE_AREA' }]) {
      const v = winbackVerdict({ ...back, ...lost }, now, rule);
      expect(v.eligible).toBe(false);
      if (!v.eligible) expect(v.code).toBe('REASON_NOT_WINBACK');
    }
    expect(winbackVerdict(back, now, rule).eligible).toBe(true);
    // The company rule alone (a store with no new rules) is what it was.
    expect(winbackVerdict({ ...back, deliveryFailureReason: 'AREA_NOT_SERVICED' }, now, DEFAULT_WINBACK_RULE).eligible).toBe(true);
  });

  it('…and by the database’s question too; without new rules the return clause is the one it was', () => {
    const asked = JSON.stringify(viewWhere('ready', rule, now));
    expect(asked).toContain('"deliveryFailureReason":{"notIn":["AREA_NOT_SERVICED"]}');
    expect(asked).toContain('"deliveryFailureReason":null');
    expect(asked).toContain('"OUT_OF_SERVICE_AREA"');
    const today = JSON.stringify(viewWhere('ready', DEFAULT_WINBACK_RULE, now));
    expect(today).not.toContain('deliveryFailureReason');
    expect(today).not.toContain('OUT_OF_SERVICE_AREA');
  });

  it('«بعد N يوم» is the store’s, and a look-back shorter than it is lifted past it', () => {
    expect(rule.coolingDays).toBe(3);
    expect(effectiveWinbackRule({ ...DEFAULT_WINBACK_RULE, lookbackDays: 30 }, { ...policy, afterDays: 60 }).lookbackDays).toBe(67);
  });

  it('the reason’s own word: discount or normal; a ride follows its host; unlisted and a bare return get no discount', () => {
    expect(pricingOf(policy, 'PRICE_TOO_HIGH')).toBe('DISCOUNT');
    expect(pricingOf(policy, 'CUSTOMER_CHANGED_MIND')).toBe('NORMAL');
    expect(pricingOf(policy, 'NO_ANSWER_5_ATTEMPTS')).toBe('DISCOUNT');
    expect(pricingOf(policy, 'OTHER')).toBe('NORMAL');
    expect(pricingOf(policy, null)).toBe('NORMAL');
  });
});

describe('the order must BE the offer', () => {
  const three: AllowedOffer = {
    offerId: 'o3', name: 'تلات', quantity: 3, freeQuantity: 0, units: 3, price: 20, listPrice: 30, discounted: true, deliveryIncluded: true, isDefault: true,
  };
  const order: OrderMoneyFacts = {
    discountAmount: 0, totalAmount: 20, deliveryFee: null, shippingCost: 0, priceIncludesDelivery: true,
    items: [{ productId: 'p', quantity: 3, freeQuantity: 0, lineTotal: '20.000' }],
  };
  const is = (over: Partial<OrderMoneyFacts>, o: AllowedOffer = three) => orderMatchesOffer({ ...order, ...over }, 'p', o, 2);

  it('the offer as written', () => expect(is({})).toBe(true));

  it.each([
    ['a typed total', { totalAmount: 19 }],
    ['a typed line', { items: [{ productId: 'p', quantity: 3, freeQuantity: 0, lineTotal: 19 }] }],
    ['a discount on top', { discountAmount: 1 }],
    ['one piece fewer', { items: [{ productId: 'p', quantity: 2, freeQuantity: 0, lineTotal: 20 }] }],
    ['a gift added', { items: [{ productId: 'p', quantity: 3, freeQuantity: 1, lineTotal: 20 }] }],
    ['another product on the order', { items: [...order.items, { productId: 'q', quantity: 1, freeQuantity: 0, lineTotal: 0 }] }],
    ['the delivery policy flipped', { priceIncludesDelivery: false }],
    ['no lines at all', { items: [] }],
  ])('NEGATIVE: %s', (_name, over) => expect(is(over as Partial<OrderMoneyFacts>)).toBe(false));

  it('a price without delivery may carry the order’s fee on top, and nothing else', () => {
    const outside = { ...three, deliveryIncluded: false };
    expect(is({ priceIncludesDelivery: false, deliveryFee: 3, totalAmount: 23 }, outside)).toBe(true);
    expect(is({ priceIncludesDelivery: false, deliveryFee: 3, totalAmount: 20 }, outside)).toBe(true);
    expect(is({ priceIncludesDelivery: false, deliveryFee: 3, totalAmount: 22 }, outside)).toBe(false);
  });

  it('the stored terms: ours whole, or nothing', () => {
    expect(parseWinbackTerms({ v: 1, productId: 'p', reason: null, returned: true, selected: null })).toMatchObject({ productId: 'p', returned: true, selected: null });
    expect(parseWinbackTerms({ v: 2, productId: 'p' })).toBeNull();
    expect(parseWinbackTerms('x')).toBeNull();
    expect(parseWinbackTerms({ v: 1, productId: 'p', selected: { offerId: 'o', price: '20' } })?.selected).toBeNull();
  });
});

describe('the even split', () => {
  it('each to whoever has the fewest open rows at that moment; what she holds now counts', () => {
    const dealt = dealEvenly(['a', 'b', 'c', 'd', 'e'], [{ id: 'ألف', listOpen: 3 }, { id: 'باء', listOpen: 0 }]);
    expect(dealt.map((d) => d.agentId)).toEqual(['باء', 'باء', 'باء', 'ألف', 'باء']);
  });
  it('nobody takes win-back: nothing is dealt', () => expect(dealEvenly(['a'], [])).toEqual([]));
});
