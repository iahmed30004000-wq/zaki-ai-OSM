import { describe, expect, it } from 'vitest';
import {
  ADDRESS_MIN_CHARS, DEFAULT_REQUIRED, REQUIRED_FIELDS, addressIsValid, confirmButtonWords, missingBody, missingOf, missingSentence, parseRequired,
  type ConfirmFacts, type RequiredField,
} from './required-before-confirm';

/**
 * DEFINITION OF DONE — «لازم قبل التأكيد»: the five fields; a store that wrote nothing gets what the doors always asked (call · governorate · pieces); only the fields on the list can be missing;
 * the refusal says every missing field once, in the card's order; the button says the same words.
 */
const ALL_DONE: ConfirmFacts = { hasCall: true, regionId: 'r1', area: 'منطقة', address: 'شارع الجامعة، عمارة 4', piecesMissing: false };

describe('the list', () => {
  it('no stored list is today’s three', () => {
    expect(parseRequired(undefined)).toEqual(['CALL', 'GOVERNORATE', 'PIECES']);
    expect(parseRequired('nonsense')).toEqual([...DEFAULT_REQUIRED]);
  });
  it('keeps known names once each, in the card’s order, and drops the rest', () => {
    expect(parseRequired(['ADDRESS', 'CALL', 'CALL', 'WHATEVER', 7])).toEqual(['CALL', 'ADDRESS']);
    expect(parseRequired([])).toEqual([]);
  });
});

describe('what is missing — one test per field', () => {
  const cases: [RequiredField, Partial<ConfirmFacts>][] = [
    ['CALL', { hasCall: false }],
    ['GOVERNORATE', { regionId: null }],
    ['AREA', { area: '  ' }],
    ['ADDRESS', { address: 'شارع' }],
    ['PIECES', { piecesMissing: true }],
  ];
  for (const [field, lacking] of cases) {
    it(`${field}: named when it is on the list and lacking, silent when off the list, and gone when it is there`, () => {
      expect(missingOf(REQUIRED_FIELDS, { ...ALL_DONE, ...lacking })).toEqual([field]);
      expect(missingOf(REQUIRED_FIELDS.filter((f) => f !== field), { ...ALL_DONE, ...lacking })).toEqual([]);
      expect(missingOf(REQUIRED_FIELDS, ALL_DONE)).toEqual([]);
    });
  }
  it('the address is valid at five characters after trimming', () => {
    expect(addressIsValid('1234')).toBe(false);
    expect(addressIsValid('  12345  ')).toBe(true);
    expect(ADDRESS_MIN_CHARS).toBe(5);
    expect(addressIsValid(null)).toBe(false);
  });
});

describe('the words', () => {
  const missing: RequiredField[] = ['AREA', 'ADDRESS'];
  it('the server says «ما بينأكد — ناقص: A، B» and the button «أكّدت — ناقص A وB»', () => {
    expect(missingSentence(missing)).toBe('ما بينأكد — ناقص: المنطقة، العنوان');
    expect(confirmButtonWords(missing)).toBe('أكّدت — ناقص المنطقة والعنوان');
    expect(confirmButtonWords([])).toBe('أكّدت');
  });
  it('the refusal body carries the sentence and the codes', () => {
    expect(missingBody(missing)).toEqual({ error: 'ما بينأكد — ناقص: المنطقة، العنوان', errorAr: 'ما بينأكد — ناقص: المنطقة، العنوان', code: 'REQUIRED_MISSING', missing });
  });
});
