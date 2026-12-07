import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * 7/12 — the WhatsApp bot confirms only on the customer’s clear yes, and never an order whose pieces have no
 * colour/size chosen: the bot cannot set them, so it is told to hand over to a person. Nothing is written.
 */

const h = vi.hoisted(() => ({
  db: {
    order: { findFirst: vi.fn(), updateMany: vi.fn(), update: vi.fn() },
    orderItem: { findMany: vi.fn() },
    product: { findMany: vi.fn() },
    orderItemVariant: { findMany: vi.fn() },
    $transaction: vi.fn(),
  },
}));
vi.mock('@/lib/db', () => ({ db: h.db }));

import { realDoor } from './order-door';

const row = {
  id: 'o1', companyId: 'c1', orderNumber: 'ORD-9', confirmationStatus: 'IN_PROGRESS', shippingBatchId: null, trackingNumber: null,
  labelPrintedAt: null, shippingStatus: 'NOT_READY', regionId: 'r1', productId: 'p1', product: { variantOptions: null }, items: [], customerId: 'cu1',
};

beforeEach(() => {
  vi.clearAllMocks();
  h.db.order.findFirst.mockResolvedValue(row);
  h.db.orderItem.findMany.mockResolvedValue([{ id: 'l1', orderId: 'o1', productId: 'p1', productName: 'هودي', quantity: 3, freeQuantity: 0 }]);
  h.db.product.findMany.mockResolvedValue([{ id: 'p1', variantOptions: JSON.stringify([{ id: 'o-c', name: 'اللون', values: [{ id: 'v-a', label: 'أحمر' }, { id: 'v-b', label: 'أسود' }] }]) }]);
});

describe('the bot’s «confirm» on an order whose pieces are not all chosen', () => {
  it('is refused with a hand-over instruction, and nothing is written', async () => {
    h.db.orderItemVariant.findMany.mockResolvedValue([{ orderItemId: 'l1', quantity: 2, freeQuantity: 0 }]); // 2 of 3 chosen
    const door = realDoor({ companyId: 'c1', customerId: 'cu1' } as never);

    const answer = await door.confirm('ORD-9');

    expect(answer.ok).toBe(false);
    expect(JSON.stringify(answer)).toContain('transfer_to_human');
    expect(JSON.stringify(answer)).toContain('no size/colour chosen');
    expect(h.db.$transaction).not.toHaveBeenCalled();
    expect(h.db.order.updateMany).not.toHaveBeenCalled();
    expect(h.db.order.update).not.toHaveBeenCalled();
  });

  it('nothing chosen at all is refused the same way', async () => {
    h.db.orderItemVariant.findMany.mockResolvedValue([]);
    const answer = await realDoor({ companyId: 'c1', customerId: 'cu1' } as never).confirm('ORD-9');
    expect(answer.ok).toBe(false);
    expect(h.db.$transaction).not.toHaveBeenCalled();
  });
});
