import { describe, expect, it } from 'vitest';
import { SHIPPING_ESTIMATE_KEY, SHIPPING_ESTIMATE_MAX, estimateOfStore, estimateShipping, readEstimateNumbers } from './shipping-estimate';

describe('the two numbers', () => {
  it('are read when both are plain numbers from 0 to the limit, rounded to three decimals', () => {
    expect(readEstimateNumbers({ perDelivered: 3.81, perReturned: 0.13 })).toEqual({ perDelivered: 3.81, perReturned: 0.13 });
    expect(readEstimateNumbers({ perDelivered: 0, perReturned: SHIPPING_ESTIMATE_MAX })).toEqual({ perDelivered: 0, perReturned: SHIPPING_ESTIMATE_MAX });
    expect(readEstimateNumbers({ perDelivered: 1.23456, perReturned: 2 })).toEqual({ perDelivered: 1.235, perReturned: 2 });
  });

  it('NEGATIVE: a missing, negative, huge, text or non-finite number is none — never a default', () => {
    for (const bad of [null, undefined, {}, { perDelivered: 1 }, { perDelivered: -1, perReturned: 1 }, { perDelivered: 1, perReturned: SHIPPING_ESTIMATE_MAX + 1 }, { perDelivered: '3', perReturned: 1 }, { perDelivered: NaN, perReturned: 1 }, { perDelivered: Infinity, perReturned: 1 }, 'x']) {
      expect(readEstimateNumbers(bad)).toBeNull();
    }
  });
});

describe('what a store has saved', () => {
  const settings = { [SHIPPING_ESTIMATE_KEY]: { s1: { perDelivered: 3.81, perReturned: 0.13, updatedAt: '2026-12-26T10:00:00.000Z', updatedById: 'u1' }, s2: { perDelivered: 'x', perReturned: 1 } } };
  it('is the store’s own entry, and only that one', () => {
    expect(estimateOfStore(settings, 's1')).toEqual({ perDelivered: 3.81, perReturned: 0.13, updatedAt: '2026-12-26T10:00:00.000Z', updatedById: 'u1' });
    expect(estimateOfStore(settings, 's3')).toBeNull();
  });
  it('NEGATIVE: an unreadable entry or document is «nothing saved»', () => {
    expect(estimateOfStore(settings, 's2')).toBeNull();
    for (const bad of [null, undefined, 'x', 3, [], { [SHIPPING_ESTIMATE_KEY]: 'x' }]) expect(estimateOfStore(bad, 's1')).toBeNull();
  });
});

describe('the estimate', () => {
  it('is delivered × a + returned × b — the owner’s worked example: 100 delivered at 3.81 and 40 returned at 0.13', () => {
    expect(estimateShipping({ delivered: 100, returned: 40 }, { perDelivered: 3.81, perReturned: 0.13 })).toBe(386.2);
  });
  it('counts that are not whole non-negative numbers count as zero', () => {
    expect(estimateShipping({ delivered: -5, returned: 2.5 }, { perDelivered: 3, perReturned: 1 })).toBe(0);
    expect(estimateShipping({ delivered: NaN, returned: 3 }, { perDelivered: 3, perReturned: 1 })).toBe(3);
  });
});
