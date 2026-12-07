import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * 7/12 (the gift is wording): the moderator's «more than one piece» commission reads the pieces of an order as
 * `quantity + freeQuantity`, so an order written as 3 + 0 (what the doors write now) and the same order written as
 * 2 + 1 (what an old row holds) are the same order to the commission: same count, same sale, same ids.
 */

const { db } = vi.hoisted(() => ({
  db: {
    order: { findMany: vi.fn(), count: vi.fn() },
    orderItem: { findMany: vi.fn() },
  },
}));
vi.mock('./db', () => ({ db }));

import { measure } from './commission-metrics';

const scope = {
  companyId: 'c1', storeId: 's1', userId: 'u1',
  start: new Date('2026-09-01T00:00:00Z'), end: new Date('2026-10-01T00:00:00Z'),
};

const orderOf = (id: string, items: Array<{ quantity: number; freeQuantity: number }>) => ({
  id, totalAmount: 60, deliveryFee: 0, items,
});

beforeEach(() => {
  vi.clearAllMocks();
  db.order.count.mockResolvedValue(0);
  db.orderItem.findMany.mockResolvedValue([]);
});

describe('«أكثر من قطعة» pays the same for 3 + 0 as for 2 + 1', () => {
  it('a three-piece order and an old 2 + 1 order give the same count, sale and the same kind of id', async () => {
    db.order.findMany.mockResolvedValueOnce([orderOf('new3', [{ quantity: 3, freeQuantity: 0 }])]);
    const asThree = await measure(db as never, 'MULTI_UNIT_ORDERS', scope);

    db.order.findMany.mockResolvedValueOnce([orderOf('old21', [{ quantity: 2, freeQuantity: 1 }])]);
    const asTwoPlusOne = await measure(db as never, 'MULTI_UNIT_ORDERS', scope);

    expect({ count: asThree.count, amount: asThree.amount }).toEqual({ count: asTwoPlusOne.count, amount: asTwoPlusOne.amount });
    expect(asThree.count).toBe(1);
    expect(asThree.orderIds).toEqual(['new3']);
    expect(asTwoPlusOne.orderIds).toEqual(['old21']);
  });

  it('a one-piece order is still not «more than one piece», in either encoding', async () => {
    db.order.findMany.mockResolvedValueOnce([orderOf('one', [{ quantity: 1, freeQuantity: 0 }])]);
    expect((await measure(db as never, 'MULTI_UNIT_ORDERS', scope)).count).toBe(0);
  });

  it('two lines of one piece each are more than one piece: the order is counted once', async () => {
    db.order.findMany.mockResolvedValueOnce([orderOf('two-lines', [{ quantity: 1, freeQuantity: 0 }, { quantity: 1, freeQuantity: 0 }])]);
    expect((await measure(db as never, 'MULTI_UNIT_ORDERS', scope)).count).toBe(1);
  });
});
