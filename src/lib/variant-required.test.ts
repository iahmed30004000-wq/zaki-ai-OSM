import { describe, expect, it } from 'vitest';
import {
  VARIANT_REQUIRED_CODE,
  missingPiecesOf,
  variantRefusalOf,
  variantRefusalsOf,
  variantRequiredSentence,
  type VariantLineFacts,
} from './variant-required';
import { firstPieces } from './product-variants';

/**
 * ═══════════════════════════════════════════════════════════════════════
 * NO YES UNLESS EVERY PIECE HAS EVERY VARIANT DIMENSION CHOSEN (the owner, 7/12).
 *
 * DEFINITION OF DONE for this file:
 *   · a product WITHOUT variants is never asked anything (the rule reads the product's own definition);
 *   · a 3-piece line with 2 pieces chosen owes piece 3, in the product's own words («حددي اللون للقطعة 3»);
 *   · gift pieces of an old row (`quantity + freeQuantity`) count as pieces;
 *   · a product with two dimensions names both, and a new dimension is covered the day the owner adds it;
 *   · many lines: only the lines that owe are named (with the product's name once there is more than one);
 *   · the reads are flat and the pieces are read ONLY when some product has variants.
 * Nothing here names a product, a colour or a size from the shop: the fixtures are made up in this file.
 * ═══════════════════════════════════════════════════════════════════════
 */

const COLOUR = JSON.stringify([{ id: 'o-colour', name: 'اللون', values: [{ id: 'v-a', label: 'لون أ' }, { id: 'v-b', label: 'لون ب' }] }]);
const COLOUR_AND_SIZE = JSON.stringify([
  { id: 'o-colour', name: 'اللون', values: [{ id: 'v-a', label: 'لون أ' }] },
  { id: 'o-size', name: 'المقاس', values: [{ id: 'v-s', label: 'S' }, { id: 'v-m', label: 'M' }] },
]);
const NEW_DIMENSION = JSON.stringify([
  { id: 'o-colour', name: 'اللون', values: [{ id: 'v-a', label: 'لون أ' }] },
  { id: 'o-fabric', name: 'القماش', values: [{ id: 'v-f', label: 'قطن' }] },
]);

const line = (over: Partial<VariantLineFacts>): VariantLineFacts => ({
  productName: 'منتج تجريبي', variantOptions: COLOUR, quantity: 3, freeQuantity: 0, chosen: 3, ...over,
});

describe('missingPiecesOf — the rule, pure', () => {
  it('every piece chosen ⇒ nothing owed', () => {
    expect(missingPiecesOf([line({})])).toEqual([]);
  });

  it('a 3-piece line with 2 chosen owes piece 3, and says it in the product’s own word', () => {
    const missing = missingPiecesOf([line({ chosen: 2 })]);
    expect(missing).toEqual([{ productName: 'منتج تجريبي', dimensions: ['اللون'], pieces: [3] }]);
    expect(variantRequiredSentence(missing)).toBe('حددي اللون للقطعة 3');
  });

  it('nothing chosen on 3 pieces owes all three', () => {
    expect(variantRequiredSentence(missingPiecesOf([line({ chosen: 0 })]))).toBe('حددي اللون للقطع 1، 2، 3');
  });

  it('NEGATIVE: a product WITHOUT variants owes nothing, whatever its count', () => {
    expect(missingPiecesOf([line({ variantOptions: null, chosen: 0 })])).toEqual([]);
    expect(missingPiecesOf([line({ variantOptions: '', chosen: 0 })])).toEqual([]);
    expect(missingPiecesOf([line({ variantOptions: '[]', chosen: 0 })])).toEqual([]);
    expect(missingPiecesOf([line({ variantOptions: 'not json', chosen: 0 })])).toEqual([]);
  });

  it('an old row’s gift pieces are pieces: 2 + 1 with 2 chosen owes piece 3', () => {
    const missing = missingPiecesOf([line({ quantity: 2, freeQuantity: 1, chosen: 2 })]);
    expect(missing[0].pieces).toEqual([3]);
  });

  it('two dimensions are both named, in the order the product defines them', () => {
    const missing = missingPiecesOf([line({ variantOptions: COLOUR_AND_SIZE, chosen: 2 })]);
    expect(variantRequiredSentence(missing)).toBe('حددي اللون والمقاس للقطعة 3');
  });

  it('a dimension the owner adds tomorrow is covered with no code change: the sentence reads the product’s definition', () => {
    expect(variantRequiredSentence(missingPiecesOf([line({ variantOptions: NEW_DIMENSION, chosen: 1 })]))).toBe('حددي اللون والقماش للقطع 2، 3');
  });

  it('only the lines that owe are named, and the product is named once there is more than one', () => {
    const missing = missingPiecesOf([
      line({ productName: 'منتج أ', chosen: 3 }),
      line({ productName: 'منتج ب', quantity: 2, chosen: 1 }),
      line({ productName: 'منتج ج', variantOptions: null, chosen: 0 }),
      line({ productName: 'منتج د', quantity: 4, chosen: 3 }),
    ]);
    expect(missing.map((m) => m.productName)).toEqual(['منتج ب', 'منتج د']);
    expect(variantRequiredSentence(missing)).toBe('حددي اللون للقطعة 2 (منتج ب) · حددي اللون للقطعة 4 (منتج د)');
  });

  it('more pieces named than the line has is not a debt', () => {
    expect(missingPiecesOf([line({ quantity: 2, chosen: 5 })])).toEqual([]);
  });

  it('the code is the one the doors answer with', () => {
    expect(VARIANT_REQUIRED_CODE).toBe('VARIANT_REQUIRED');
  });
});

describe('the reads — flat, and the pieces only for a product with variants', () => {
  type Row = Record<string, unknown>;
  const fakeTx = (lines: Row[], products: Row[], pieces: Row[]) => {
    const asked: string[] = [];
    return {
      asked,
      tx: {
        orderItem: { findMany: async () => (asked.push('orderItem'), lines) },
        product: { findMany: async () => (asked.push('product'), products) },
        orderItemVariant: { findMany: async () => (asked.push('orderItemVariant'), pieces) },
      } as never,
    };
  };

  it('an order of products without variants never reads the pieces', async () => {
    const { tx, asked } = fakeTx(
      [{ id: 'l1', orderId: 'o1', productId: 'p1', productName: 'عادي', quantity: 3, freeQuantity: 0 }],
      [{ id: 'p1', variantOptions: null }],
      []
    );
    expect(await variantRefusalOf(tx, 'c1', 'o1')).toBeNull();
    expect(asked).toEqual(['orderItem', 'product']);
  });

  it('an order with no lines asks nothing more', async () => {
    const { tx, asked } = fakeTx([], [], []);
    expect(await variantRefusalOf(tx, 'c1', 'o1')).toBeNull();
    expect(asked).toEqual(['orderItem']);
  });

  it('3 pieces, 2 named ⇒ the sentence; 3 named ⇒ null', async () => {
    const lines = [{ id: 'l1', orderId: 'o1', productId: 'p1', productName: 'ذو ألوان', quantity: 3, freeQuantity: 0 }];
    const products = [{ id: 'p1', variantOptions: COLOUR }];
    const two = fakeTx(lines, products, [
      { orderItemId: 'l1', quantity: 1, freeQuantity: 0 },
      { orderItemId: 'l1', quantity: 1, freeQuantity: 0 },
    ]);
    expect(await variantRefusalOf(two.tx, 'c1', 'o1')).toBe('حددي اللون للقطعة 3');
    const three = fakeTx(lines, products, [
      { orderItemId: 'l1', quantity: 2, freeQuantity: 0 },
      { orderItemId: 'l1', quantity: 1, freeQuantity: 0 },
    ]);
    expect(await variantRefusalOf(three.tx, 'c1', 'o1')).toBeNull();
  });

  it('many orders in one read: only the ones that owe are in the map', async () => {
    const { tx } = fakeTx(
      [
        { id: 'l1', orderId: 'o1', productId: 'p1', productName: 'ذو ألوان', quantity: 2, freeQuantity: 0 },
        { id: 'l2', orderId: 'o2', productId: 'p1', productName: 'ذو ألوان', quantity: 1, freeQuantity: 0 },
        { id: 'l3', orderId: 'o3', productId: 'p2', productName: 'عادي', quantity: 5, freeQuantity: 0 },
      ],
      [{ id: 'p1', variantOptions: COLOUR }, { id: 'p2', variantOptions: null }],
      [{ orderItemId: 'l1', quantity: 1, freeQuantity: 0 }, { orderItemId: 'l2', quantity: 1, freeQuantity: 0 }]
    );
    const owed = await variantRefusalsOf(tx, 'c1', ['o1', 'o2', 'o3']);
    expect([...owed.keys()]).toEqual(['o1']);
    expect(owed.get('o1')).toBe('حددي اللون للقطعة 2');
  });
});

describe('firstPieces — a line that got smaller keeps the first pieces it had', () => {
  const groups = [
    { variantId: 'va', label: 'لون أ', quantity: 2, freeQuantity: 0, priceDelta: 0 },
    { variantId: 'vb', label: 'لون ب', quantity: 1, freeQuantity: 1, priceDelta: 2 },
  ];
  it('keeps the first N, paid first', () => {
    expect(firstPieces(groups, 3, 0)).toEqual([
      { variantId: 'va', label: 'لون أ', quantity: 2, freeQuantity: 0, priceDelta: 0 },
      { variantId: 'vb', label: 'لون ب', quantity: 1, freeQuantity: 0, priceDelta: 2 },
    ]);
  });
  it('a bigger line keeps what it had and is short of the rest', () => {
    const kept = firstPieces(groups, 6, 0);
    expect(kept.reduce((n, g) => n + g.quantity + g.freeQuantity, 0)).toBe(4);
  });
  it('a smaller line of two keeps only two', () => {
    expect(firstPieces(groups, 2, 0)).toEqual([{ variantId: 'va', label: 'لون أ', quantity: 2, freeQuantity: 0, priceDelta: 0 }]);
  });
});
