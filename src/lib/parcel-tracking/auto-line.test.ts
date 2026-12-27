import { describe, expect, it, vi } from 'vitest';
/**
 * «تلقائي» ON THE TRACKING SCREEN (`auto-line.ts`): the mark is the sweep's own delivery row, and a delivery a person took back loses it.
 * And the line above the list never counts a parcel the sweep would not deliver (one that has not left us).
 */
import { autoDeliveredIds, autoDeliveryLine, autoProvidersOf } from './auto-line';
import { DELIVERY_UNDO_ACTION } from '../delivery-undo-words';
import { parseAutoDelivery } from '../auto-delivery';

describe('the mark', () => {
  it('is on a parcel the sweep delivered, and off once a person took the delivery back', async () => {
    const db = {
      orderActivity: {
        findMany: vi.fn(async () => [
          { orderId: 'a', action: 'PARTIAL_DELIVERY_RECORDED' },
          { orderId: 'b', action: 'PARTIAL_DELIVERY_RECORDED' },
          { orderId: 'b', action: DELIVERY_UNDO_ACTION },
        ]),
      },
    };
    const ids = await autoDeliveredIds(db as never, 'c1', ['a', 'b', 'c']);
    expect([...ids]).toEqual(['a']);
  });

  it('reads nothing for an empty page', async () => {
    const db = { orderActivity: { findMany: vi.fn() } };
    expect((await autoDeliveredIds(db as never, 'c1', [])).size).toBe(0);
    expect(db.orderActivity.findMany).not.toHaveBeenCalled();
  });
});

describe('the line', () => {
  const settings = parseAutoDelivery({ modes: { 'p1:s1': 'ON', 'p2:s1': 'TRIAL', 'p3:s2': 'ON' } });

  it('names the couriers of this store that are not off', () => {
    expect([...autoProvidersOf(settings, 's1')].sort()).toEqual(['p1', 'p2']);
  });

  it('counts held and would-deliver, and never a parcel that has not left us', async () => {
    const db = {
      order: { findMany: vi.fn(async () => [{ id: 'd1' }]) },
      orderActivity: { count: vi.fn(async () => 1), findMany: vi.fn(async () => [{ orderId: 'w2' }]) },
      orderChangeRequest: { findMany: vi.fn(async () => []) },
    };
    const saidAt = new Date('2026-12-27T09:00:00Z');
    const line = await autoDeliveryLine(db as never, {
      companyId: 'c1',
      storeId: 's1',
      timeZone: 'Africa/Cairo',
      now: new Date('2026-12-27T10:00:00Z'),
      settings,
      waiting: [
        { id: 'w1', shippingStatus: 'OUT_FOR_DELIVERY', deliveryProviderId: 'p1', saidAt },
        { id: 'w2', shippingStatus: 'OUT_FOR_DELIVERY', deliveryProviderId: 'p1', saidAt },
        { id: 'w3', shippingStatus: 'SHIPPED', deliveryProviderId: 'p2', saidAt },
        { id: 'w4', shippingStatus: 'READY_FOR_PICKUP', deliveryProviderId: 'p1', saidAt },
      ],
    });
    expect(line.deliveredToday).toBe(1);
    expect(line.held).toBe(2);
    expect(line.wouldDeliver).toBe(1);
    expect(line.reasons.reduce((n, r) => n + r.count, 0)).toBe(2);
  });
});
