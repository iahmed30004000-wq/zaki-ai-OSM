import { describe, expect, it } from 'vitest';
import { EMPTY_LIST_FILTERS, activeFilterCount, anyFilter, filtersFromQuery, filtersToQuery, nextStepAr } from './model';

describe('D4-list · filters as a query string', () => {
  it('rests as an empty string and comes back as the same filters', () => {
    expect(filtersToQuery(EMPTY_LIST_FILTERS)).toBe('');
    const f = { ...EMPTY_LIST_FILTERS, q: 'كريم', bucket: 'NO_ANSWER' as const, smart: 'MANUAL' as const, productId: 'p1', from: '2026-11-01', to: '2026-11-30' };
    expect(filtersFromQuery(filtersToQuery(f))).toEqual(f);
  });

  it('an unknown bucket or smart name in a stored view falls back to «all», never throws', () => {
    expect(filtersFromQuery('bucket=NOPE&smart=NOPE')).toEqual(EMPTY_LIST_FILTERS);
  });

  it('the count is what sits under «فلاتر»: not the search, not the chip', () => {
    expect(activeFilterCount({ ...EMPTY_LIST_FILTERS, q: 'x', bucket: 'NEW' })).toBe(0);
    expect(anyFilter({ ...EMPTY_LIST_FILTERS, bucket: 'NEW' })).toBe(true);
    expect(activeFilterCount({ ...EMPTY_LIST_FILTERS, smart: 'IN_QUEUE', source: 'Landing Page', from: '2026-11-01' })).toBe(3);
  });

  it('says the next step in words', () => {
    expect(nextStepAr({ holder: { id: 'a', name: 'سلمى' }, next: { kind: 'NO_ANSWER', attempt: 2, of: 3, at: null } })).toBe('محاولة 2 من 3 · عند سلمى');
    expect(nextStepAr({ holder: null, next: { kind: 'QUEUE' } })).toBe('بالطابور — ينتظر السحب');
  });
});
