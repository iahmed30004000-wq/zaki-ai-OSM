import { describe, expect, it } from 'vitest';
import { returnStateOf } from './return-state';

const AT = new Date('2026-12-03T10:00:00Z');
const came = { receivedQty: 1, damagedQty: 0, missingQty: 0, inspectedAt: AT };
const loss = { receivedQty: 0, damagedQty: 0, missingQty: 1, inspectedAt: AT };

describe('where an order cancelled after shipping is', () => {
  it('on the way back: shipped and return requested, or returned with no receipt yet', () => {
    expect(returnStateOf({ shippingStatus: 'RETURN_REQUESTED', shippedAt: AT, receipt: null }).kind).toBe('ON_THE_WAY');
    expect(returnStateOf({ shippingStatus: 'RETURNED', shippedAt: AT, receipt: null }).kind).toBe('ON_THE_WAY');
  });
  it('received at the warehouse: a receipt where something came back, with its date', () => {
    expect(returnStateOf({ shippingStatus: 'RETURNED', shippedAt: AT, receipt: came })).toEqual({ kind: 'RECEIVED', receivedAt: AT.toISOString() });
  });
  it('a loss receipt is not an arrival', () => {
    expect(returnStateOf({ shippingStatus: 'RETURNED', shippedAt: AT, receipt: loss }).kind).toBe('NONE');
  });
  it('cancelled before it shipped, delivered, or normal: nothing', () => {
    expect(returnStateOf({ shippingStatus: 'CANCELLED', shippedAt: null, receipt: null }).kind).toBe('NONE');
    expect(returnStateOf({ shippingStatus: 'RETURNED', shippedAt: null, receipt: null }).kind).toBe('NONE');
    expect(returnStateOf({ shippingStatus: 'DELIVERED', shippedAt: AT, receipt: null }).kind).toBe('NONE');
    expect(returnStateOf({ shippingStatus: 'SHIPPED', shippedAt: AT, receipt: null }).kind).toBe('NONE');
  });
});
