/* eslint-disable @typescript-eslint/no-explicit-any */
import { beforeEach, describe, expect, it, vi } from 'vitest';
/**
 * THE DOOR «استلم المحدد» WITH `outcome: 'NONE'` — the sweep's «مرتجع تلقائي» (item أ).
 *
 * The same door, every check of it, with two differences only: it stands on the company's «راجع» (by its CODE — the driver's note never
 * decides), and every unit is recorded as refused (deliveredQty 0), which is what the single door's «رفض / ملغى» sends. A failed try
 * («فشل التوصيل») is at the door for a return although it has no «استلم» box. Without `outcome` nothing changes.
 */
const { recordPartialDelivery } = vi.hoisted(() => ({ recordPartialDelivery: vi.fn(async () => ({ status: 'RETURNED' })) }));
vi.mock('../db', () => ({ db: {} }));
vi.mock('../partial-delivery', async (orig) => ({ ...(await orig<typeof import('../partial-delivery')>()), recordPartialDelivery }));
import { deliverMany } from './deliver-many';
import { wordLine } from '../couriers/courier-said-lines.fixture';

const NOW = new Date('2026-12-27T12:00:00.000Z');
let order: any;
let newest: any;
let pending: any;
const tx = {
  $queryRaw: vi.fn(async () => []),
  order: { findFirst: vi.fn(async () => order) },
  orderActivity: { findFirst: vi.fn(async () => newest) },
  orderChangeRequest: { findFirst: vi.fn(async () => pending) },
};
const door = { $transaction: (fn: (t: any) => Promise<any>) => fn(tx) } as never;
const run = (over: Record<string, unknown> = {}) =>
  deliverMany(door, { companyId: 'c1', storeId: 's1', userId: 'u1', minorUnit: 2, orderIds: ['o1'], now: NOW, ...over });
const said = (code: string) => wordLine({ orderId: 'o1', code, at: new Date(NOW.getTime() - 3_600_000) });

beforeEach(() => {
  vi.clearAllMocks();
  order = {
    id: 'o1', orderNumber: 'X-1', shippingStatus: 'OUT_FOR_DELIVERY', deliveredAt: null, returnedAt: null,
    items: [{ id: 'i1', quantity: 2, freeQuantity: 1 }, { id: 'i2', quantity: 1, freeQuantity: 0 }],
  };
  newest = said('RETURNED_BY_RECIPIENT');
  pending = null;
});

describe('«مرتجع تلقائي» through the door', () => {
  it('«راجع» → every unit refused, through the one recorder', async () => {
    const r = await run({ outcome: 'NONE', automatedBy: 'AUTO_RETURN', note: 'مرتجع تلقائي' });
    expect(r.delivered).toBe(1);
    expect(recordPartialDelivery).toHaveBeenCalledTimes(1);
    const input = (recordPartialDelivery.mock.calls[0] as any[])[1];
    expect(input.lines).toEqual([{ itemId: 'i1', deliveredQty: 0 }, { itemId: 'i2', deliveredQty: 0 }]);
    expect(input).toMatchObject({ automatedBy: 'AUTO_RETURN', note: 'مرتجع تلقائي' });
  });

  it('«DELIVERED_TO_SENDER» is «راجع» too', async () => {
    newest = said('DELIVERED_TO_SENDER');
    expect((await run({ outcome: 'NONE' })).delivered).toBe(1);
  });

  it('a failed try is at the door for a return — not for «استلم»', async () => {
    order.shippingStatus = 'FAILED_DELIVERY';
    expect((await run({ outcome: 'NONE' })).delivered).toBe(1);
    newest = said('DELIVERED_TO_RECIPIENT');
    expect((await run()).delivered).toBe(0);
  });

  it('a «تم التوصيل» is not a return, and a «راجع» is not a delivery', async () => {
    newest = said('DELIVERED_TO_RECIPIENT');
    const back = await run({ outcome: 'NONE' });
    expect(back.results[0]).toMatchObject({ ok: false });
    expect(back.results[0].reason).toContain('«راجع»');
    newest = said('RETURNED_BY_RECIPIENT');
    expect((await run()).results[0]).toMatchObject({ ok: false });
    expect(recordPartialDelivery).not.toHaveBeenCalled();
  });

  it('the driver\'s note never decides', async () => {
    newest = wordLine({ orderId: 'o1', code: 'DELIVERED_TO_RECIPIENT', at: new Date(NOW.getTime() - 3_600_000), notes: 'راجع — الزبون رفض' });
    expect((await run({ outcome: 'NONE' })).delivered).toBe(0);
  });

  it('an unanswered request, a recorded date, a parcel that never left: each refused', async () => {
    pending = { id: 'r1' };
    expect((await run({ outcome: 'NONE' })).delivered).toBe(0);
    pending = null;
    order.returnedAt = new Date();
    expect((await run({ outcome: 'NONE' })).delivered).toBe(0);
    order.returnedAt = null;
    order.shippingStatus = 'PROCESSING';
    expect((await run({ outcome: 'NONE' })).delivered).toBe(0);
    expect(recordPartialDelivery).not.toHaveBeenCalled();
  });

  it('without `outcome`: «استلم» as it always was — every unit taken', async () => {
    newest = said('DELIVERED_TO_RECIPIENT');
    expect((await run()).delivered).toBe(1);
    const input = (recordPartialDelivery.mock.calls[0] as any[])[1];
    expect(input.lines).toEqual([{ itemId: 'i1', deliveredQty: 3 }, { itemId: 'i2', deliveredQty: 1 }]);
  });
});
