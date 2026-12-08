/**
 * «فلتر منتجات ومتغيرات وأعداد وقطع» on «إنشاء شحنة» (the owner, 8/12: «يكون فلتر شامل كلشي»).
 *
 * Holds:
 *   1. product and variant are a `where` on the order's lines, and the product alone is the where it always was;
 *   2. pieces count the chosen variant, else the chosen product, else the whole parcel — gifts included;
 *   3. `one` / `many` count different products, not lines;
 *   4. the screen's choices are only what is in the tab, with how many orders each leaves;
 *   5. malformed parameters are «not asked», never an error;
 *   6. with neither pieces nor lines asked, no extra read is made; with one, the where is narrowed to the matching ids.
 */
import { describe, expect, it, vi } from 'vitest';
import {
  goodsFacets,
  goodsMatch,
  goodsWhere,
  narrowByGoods,
  piecesOf,
  readGoodsFilter,
  type GoodsFilter,
  type GoodsShape,
} from './shipment-goods-filter';
import { shipmentListWhere } from './batching-guard';

const v = (variantId: string | null, label: string, quantity: number, freeQuantity = 0) => ({ variantId, label, quantity, freeQuantity });

/** A shirt order: 2 black L + 1 navy M (gift), and a cream. */
const mixed: GoodsShape = {
  id: 'o1',
  items: [
    { productId: 'shirt', productName: 'قميص', quantity: 2, freeQuantity: 1, variants: [v('blackL', 'L · أسود', 2), v('navyM', 'M · كحلي', 0, 1)] },
    { productId: 'cream', productName: 'كريم', quantity: 1, freeQuantity: 0, variants: [] },
  ],
};
/** Two black L shirts, alone. */
const twoBlack: GoodsShape = {
  id: 'o2',
  items: [{ productId: 'shirt', productName: 'قميص', quantity: 2, freeQuantity: 0, variants: [v('blackL', 'L · أسود', 2)] }],
};
/** One cream. */
const oneCream: GoodsShape = { id: 'o3', items: [{ productId: 'cream', productName: 'كريم', quantity: 1, freeQuantity: 0, variants: [] }] };

const none: GoodsFilter = { productId: null, variantId: null, pieces: null, lines: null };
const f = (over: Partial<GoodsFilter>): GoodsFilter => ({ ...none, ...over });

describe('1. product and variant are a where on the lines', () => {
  it('the product alone is the where it always was', () => {
    expect(goodsWhere('p9', null)).toEqual({ items: { some: { productId: 'p9' } } });
    const base = { companyId: 'c1', storeId: 's1', held: false, now: new Date('2026-12-08') };
    expect(shipmentListWhere({ ...base, productId: 'p9' }).items).toEqual({ some: { productId: 'p9' } });
  });
  it('a variant is a piece of that combination on the same line as the product', () => {
    expect(goodsWhere('shirt', 'blackL')).toEqual({ items: { some: { productId: 'shirt', variants: { some: { variantId: 'blackL' } } } } });
    expect(goodsWhere(null, 'blackL')).toEqual({ items: { some: { variants: { some: { variantId: 'blackL' } } } } });
  });
  it('nothing asked adds nothing', () => {
    expect(goodsWhere(null, null)).toEqual({});
    const base = { companyId: 'c1', storeId: 's1', held: false, now: new Date('2026-12-08') };
    expect(shipmentListWhere(base).items).toBeUndefined();
  });
});

describe('2. pieces count what the other filters name', () => {
  it('the whole parcel, gifts included', () => {
    expect(piecesOf(mixed, none)).toBe(4);
  });
  it('of the product', () => {
    expect(piecesOf(mixed, { productId: 'shirt', variantId: null })).toBe(3);
    expect(piecesOf(mixed, { productId: 'cream', variantId: null })).toBe(1);
  });
  it('of the variant', () => {
    expect(piecesOf(mixed, { productId: 'shirt', variantId: 'blackL' })).toBe(2);
    expect(piecesOf(mixed, { productId: null, variantId: 'navyM' })).toBe(1);
  });
  it('exactly N, or N or more', () => {
    expect(goodsMatch(twoBlack, f({ variantId: 'blackL', pieces: { n: 2, orMore: false } }))).toBe(true);
    expect(goodsMatch(mixed, f({ pieces: { n: 4, orMore: false } }))).toBe(true);
    expect(goodsMatch(mixed, f({ pieces: { n: 3, orMore: false } }))).toBe(false);
    expect(goodsMatch(mixed, f({ pieces: { n: 3, orMore: true } }))).toBe(true);
    expect(goodsMatch(oneCream, f({ pieces: { n: 2, orMore: true } }))).toBe(false);
  });
});

describe('3. one product or many', () => {
  it('counts products, not lines', () => {
    const twoLinesOneProduct: GoodsShape = { id: 'o4', items: [twoBlack.items[0], { ...twoBlack.items[0] }] };
    expect(goodsMatch(twoLinesOneProduct, f({ lines: 'one' }))).toBe(true);
    expect(goodsMatch(mixed, f({ lines: 'one' }))).toBe(false);
    expect(goodsMatch(mixed, f({ lines: 'many' }))).toBe(true);
    expect(goodsMatch(oneCream, f({ lines: 'many' }))).toBe(false);
  });
  it('a variant of another product does not match', () => {
    expect(goodsMatch(mixed, f({ productId: 'cream', variantId: 'blackL' }))).toBe(false);
  });
});

describe('4. the choices are what is in the tab', () => {
  const facets = goodsFacets([mixed, twoBlack, oneCream], { productId: null, variantId: null });
  it('products by how many orders they leave, with their combinations', () => {
    // Two orders each: then by name, in Arabic order (قميص before كريم).
    expect(facets.products.map((p) => [p.id, p.orders])).toEqual([
      ['shirt', 2],
      ['cream', 2],
    ]);
    const shirt = facets.products.find((p) => p.id === 'shirt')!;
    expect(shirt.variants).toEqual([
      { id: 'blackL', label: 'L · أسود', orders: 2 },
      { id: 'navyM', label: 'M · كحلي', orders: 1 },
    ]);
  });
  it('pieces counted the way the filter counts them, and one-or-many', () => {
    expect(facets.pieces).toEqual([
      { n: 1, orders: 1 },
      { n: 2, orders: 1 },
      { n: 4, orders: 1 },
    ]);
    expect(facets.lines).toEqual({ one: 2, many: 1 });
    const ofBlack = goodsFacets([mixed, twoBlack, oneCream], { productId: 'shirt', variantId: 'blackL' });
    expect(ofBlack.pieces).toEqual([{ n: 2, orders: 2 }]);
  });
  it('a combination deleted since (no id) is not offered', () => {
    const gone: GoodsShape = { id: 'o5', items: [{ productId: 'shirt', productName: 'قميص', quantity: 1, freeQuantity: 0, variants: [v(null, 'XL · أحمر', 1)] }] };
    const shirt = goodsFacets([gone], { productId: null, variantId: null }).products[0];
    expect(shirt.variants).toEqual([]);
  });
});

describe('5. the parameters as the screen sends them', () => {
  const read = (s: string) => readGoodsFilter(new URLSearchParams(s));
  it('reads all four', () => {
    expect(read('product=p&variant=v&pieces=3%2B&lines=many')).toEqual({ productId: 'p', variantId: 'v', pieces: { n: 3, orMore: true }, lines: 'many' });
    expect(read('pieces=2')).toMatchObject({ pieces: { n: 2, orMore: false } });
  });
  it('NEGATIVE: anything malformed is not asked', () => {
    for (const bad of ['pieces=0', 'pieces=-1', 'pieces=abc', 'pieces=2.5', 'pieces=10000', 'lines=all']) {
      const got = read(bad);
      expect(got.pieces).toBeNull();
      expect(got.lines).toBeNull();
    }
    expect(read('product=%20%20')).toMatchObject({ productId: null });
  });
});

describe('6. the narrowing read', () => {
  const where = { companyId: 'c1' };
  it('no pieces and no lines: the where unchanged, no read', async () => {
    const db = { order: { findMany: vi.fn() } };
    expect(await narrowByGoods(db, where, f({ productId: 'shirt' }))).toBe(where);
    expect(db.order.findMany).not.toHaveBeenCalled();
  });
  it('pieces asked: the candidates under the same where, narrowed to the ids that answer', async () => {
    const db = { order: { findMany: vi.fn().mockResolvedValue([mixed, twoBlack, oneCream]) } };
    const got = await narrowByGoods(db, where, f({ pieces: { n: 2, orMore: true } }));
    expect(db.order.findMany.mock.calls[0][0].where).toBe(where);
    expect(got).toEqual({ AND: [where, { id: { in: ['o1', 'o2'] } }] });
  });
  it('nothing answers: an empty id list, never the whole tab', async () => {
    const db = { order: { findMany: vi.fn().mockResolvedValue([oneCream]) } };
    expect(await narrowByGoods(db, where, f({ lines: 'many' }))).toEqual({ AND: [where, { id: { in: [] } }] });
  });
});
