import { describe, expect, it } from 'vitest';
import { SUGGEST_MIN_CHARS, normalizeName, readMinChars, suggestProducts } from './campaign-product-suggest';

const P = [
  { id: 'p1', name: 'ماء الكمأة' },
  { id: 'p2', name: 'كريم الشعر' },
  { id: 'p3', name: 'كريم' },
  { id: 'p4', name: 'سيروم' },
];

describe('the number: «أقل عدد حروف للمطابقة»', () => {
  it('clamps to its limits and takes the default for anything that is not a whole number', () => {
    expect(readMinChars('6')).toBe(6);
    expect(readMinChars(1)).toBe(SUGGEST_MIN_CHARS.min);
    expect(readMinChars(99)).toBe(SUGGEST_MIN_CHARS.max);
    for (const bad of [undefined, null, '', 'abc', 2.5, NaN]) expect(readMinChars(bad)).toBe(SUGGEST_MIN_CHARS.default);
  });
});

describe('the names are compared by what they say, not by how they are spelt', () => {
  it('folds diacritics, tatweel, alef/ya/ta-marbuta variants, case and punctuation', () => {
    expect(normalizeName('  مَاءُ الكمأة — [Syria]_01 ')).toBe('ماء الكماه syria 01');
    expect(normalizeName('الكمأة')).toBe(normalizeName('الكمأه'));
    expect(normalizeName('أحمد')).toBe(normalizeName('احمد'));
    expect(normalizeName('ABC-def')).toBe('abc def');
  });
});

describe('the proposal', () => {
  it('proposes the product whose name sits in the campaign name, and the LONGEST one when several do', () => {
    const r = suggestProducts(
      [{ id: 'c1', name: 'SY | ماء الكمأة | مبيعات' }, { id: 'c2', name: 'كريم الشعر - فيديو 3' }, { id: 'c3', name: 'حملة عامة' }],
      P,
      4
    );
    expect(r).toEqual([
      { campaignId: 'c1', productId: 'p1', productName: 'ماء الكمأة' },
      { campaignId: 'c2', productId: 'p2', productName: 'كريم الشعر' },
    ]);
  });

  it('NEGATIVE: two different products of the same length are ambiguous — no proposal', () => {
    const r = suggestProducts([{ id: 'c1', name: 'سيرم و كريم' }], [{ id: 'a', name: 'سيرم' }, { id: 'b', name: 'كريم' }], 4);
    expect(r).toEqual([]);
  });

  it('NEGATIVE: a product name shorter than the number is never proposed; the number is the person’s', () => {
    expect(suggestProducts([{ id: 'c1', name: 'كريم الشعر' }], [{ id: 'x', name: 'كريم' }], 5)).toEqual([]);
    expect(suggestProducts([{ id: 'c1', name: 'كريم الشعر' }], [{ id: 'x', name: 'كريم' }], 4)).toEqual([{ campaignId: 'c1', productId: 'x', productName: 'كريم' }]);
  });

  it('NEGATIVE: a name is found as whole words only — never inside a longer word', () => {
    expect(suggestProducts([{ id: 'c1', name: 'كريمات متنوعة' }], [{ id: 'x', name: 'كريم' }], 4)).toEqual([]);
  });

  it('NEGATIVE: no campaigns or no products give nothing, and it never throws on odd names', () => {
    expect(suggestProducts([], P)).toEqual([]);
    expect(suggestProducts([{ id: 'c', name: '' }], [{ id: 'p', name: '' }, { id: 'q', name: '!!!' }])).toEqual([]);
  });
});
