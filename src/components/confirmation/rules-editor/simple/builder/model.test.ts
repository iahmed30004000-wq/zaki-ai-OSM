import { describe, expect, it } from 'vitest';
import type { Selection } from '@/lib/confirmation-center/rules-engine/model';
import { ageCondition, conditionOf, daysOf, filterOffers, filterSaid, inCondition, quotaOf, rangeCondition, rangeOf, setCondition, setQuota, valuesOf } from './model';

describe('the filters row', () => {
  it('sets, replaces and takes out one condition, keeping the others; none left means no filter', () => {
    const a = setCondition(null, 'order.source', inCondition('order.source', ['fb']));
    const b = setCondition(a, 'order.age', ageCondition(3));
    expect(b?.items).toHaveLength(2);
    expect(conditionOf(setCondition(b, 'order.source', inCondition('order.source', ['tt'])), 'order.source')?.value).toEqual(['tt']);
    const cleared = setCondition(setCondition(b, 'order.source', null), 'order.age', null);
    expect(cleared).toBeNull();
  });
  it('writes the age in minutes and reads it back in days; an empty or zero age is no condition', () => {
    const f: Selection | null = setCondition(null, 'order.age', ageCondition(3));
    expect(conditionOf(f, 'order.age')).toEqual({ field: 'order.age', operator: 'gte', value: 4320 });
    expect(daysOf(f)).toBe(3);
    expect(ageCondition(0)).toBeNull();
    expect(ageCondition(Number.NaN)).toBeNull();
  });
  it('a value range needs both ends and from ≤ to', () => {
    expect(rangeCondition(10, 5)).toBeNull();
    expect(rangeCondition(Number.NaN, 5)).toBeNull();
    expect(rangeOf(setCondition(null, 'order.value', rangeCondition(10, 50)))).toEqual([10, 50]);
  });
  it('says each chip in the owner’s words', () => {
    const offers = filterOffers({ storeId: 's', fields: [{ key: 'order.source', noun: 'ORDER', labelAr: 'المصدر', type: 'text', operators: ['in'], source: 'LIVE', options: [{ value: 'fb', labelAr: 'فيسبوك' }] }] });
    const f = setCondition(null, 'order.source', inCondition('order.source', ['fb']));
    expect(filterSaid(offers.find((o) => o.field === 'order.source')!, f)).toBe('المصدر: فيسبوك');
    expect(valuesOf(f, 'order.source')).toEqual(['fb']);
    expect(filterSaid(offers.find((o) => o.field === 'order.age')!, f)).toBeNull();
  });
  it('offers only wired order fields, and never the bucket (the chips choose it)', () => {
    expect(filterOffers(null).map((o) => o.field)).toEqual(['order.age', 'order.value']);
  });
});

describe('the quotas row', () => {
  it('sets a bucket quota, a period quota and «بلا حد», and takes one away', () => {
    let l = setQuota({}, 'bucket:NEW', 100);
    l = setQuota(l, 'bucket:WINBACK_NEW', 20);
    l = setQuota(l, 'perHour', 'UNLIMITED');
    expect(l).toEqual({ perBucket: { NEW: 100, WINBACK_NEW: 20 }, perHour: 'UNLIMITED' });
    expect(quotaOf(l, 'bucket:NEW')).toBe(100);
    expect(setQuota(setQuota(l, 'bucket:NEW', undefined), 'bucket:WINBACK_NEW', undefined)).toEqual({ perHour: 'UNLIMITED' });
    expect(setQuota(l, 'perHour', undefined)).toEqual({ perBucket: { NEW: 100, WINBACK_NEW: 20 } });
  });
  it('keeps what it does not edit (the rule’s own count)', () => {
    expect(setQuota({ count: 20 }, 'perDay', 5)).toEqual({ count: 20, perDay: 5 });
  });
});
