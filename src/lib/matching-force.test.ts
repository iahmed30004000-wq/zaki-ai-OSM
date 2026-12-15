import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * «رفض عند الاستلام» AND «تسليم جزئي» FROM THE MATCHING CARD — NEVER REFUSED FOR THE ORDER'S OR THE MATCHING'S STATE (the owner, 15/12).
 *
 * Before: the card's door (`partial-from-matching.ts`) answered «مطابقة الكشف مغلقة…», «مذكور بكشف ثاني مطابقته مغلقة…» and «الطلب بحالة …»
 * and wrote nothing. These tests hold the new door against a fake transaction that records every write: a closed matching, an order
 * already delivered with money on it, an order of another state — each is changed, every press leaves its audit row in the same
 * transaction, no wallet / collected amount / statement row is written, and a closed matching is never matched again.
 */

vi.mock('./db', () => ({ db: {}, default: {} }));
const recorder = vi.hoisted(() => ({ recordPartialDelivery: vi.fn(async () => ({})), consume: vi.fn(async () => ({})), attempt: vi.fn(async () => ({})) }));
vi.mock('./partial-delivery', async (orig) => {
  const real = await orig<typeof import('./partial-delivery')>();
  return { ...real, recordPartialDelivery: recorder.recordPartialDelivery };
});
vi.mock('./stock-consumption', () => ({ consumeOrderStock: recorder.consume }));
vi.mock('./delivery-attempts', () => ({ appendDeliveryAttempt: recorder.attempt }));

import { FORCED_OUTCOME_ACTION, FORCE_AR, ForceRefused, forceMatchingOutcome, type ForceInput } from './matching-force';
import { RETURN_FEE_ACTION } from './return-fee';

type Row = Record<string, any>;

function fakeTx(over: { order?: Row; statement?: Row; linked?: boolean } = {}) {
  const writes: { model: string; op: string; data?: Row; where?: Row }[] = [];
  const order: Row = {
    id: 'o1', orderNumber: 'ORD-1', merchantRef: 'MR-1', trackingNumber: 'T-1', shippingStatus: 'DELIVERED', settlementStatus: 'PENDING_COLLECTION',
    collectedAmount: null, totalAmount: 50, deliveryFee: 5, customerId: 'cu1', deliveredAt: new Date('2026-12-01'), returnedAt: null,
    items: [
      { id: 'i1', productName: 'كريم', quantity: 2, freeQuantity: 0, deliveredQty: 2, returnedQty: 0 },
      { id: 'i2', productName: 'قطرة', quantity: 1, freeQuantity: 1, deliveredQty: 2, returnedQty: 0 },
    ],
    returnReceipt: null,
    ...over.order,
  };
  const statement: Row = { id: 'st1', matchingClosedAt: null, ...over.statement };
  const rec = (model: string, op: string) => async (arg: Row) => {
    writes.push({ model, op, data: arg?.data, where: arg?.where });
    return {};
  };
  const tx = {
    $queryRaw: async () => [],
    courierStatement: { findFirst: async () => statement },
    order: { findFirst: async () => order, update: rec('order', 'update') },
    settlementMatch: { findFirst: async () => (over.linked === false ? null : { id: 'm1' }) },
    statementLine: { findFirst: async () => null },
    orderItem: { update: rec('orderItem', 'update') },
    customer: { update: rec('customer', 'update'), updateMany: rec('customer', 'updateMany') },
    returnReceipt: { update: rec('returnReceipt', 'update') },
    orderActivity: { create: rec('orderActivity', 'create') },
    orderNote: { create: rec('orderNote', 'create') },
    auditLog: { create: rec('auditLog', 'create') },
  };
  return { tx: tx as never, writes, order };
}

const base: ForceInput = {
  mayUndo: true,
  scope: { companyId: 'c1', storeId: 's1' }, user: { id: 'u1' }, statementId: 'st1', orderId: 'o1', kind: 'REFUSE', reason: 'العميل رفض الاستلام عند الباب', minorUnit: 2, fee: 3,
};
const touched = (w: { model: string }[]) => w.map((x) => x.model);

beforeEach(() => vi.clearAllMocks());

describe('«رفض عند الاستلام»', () => {
  it('an order held as delivered, with money on it, under a CLOSED matching: becomes returned, the fee is the returns desk\'s, the audit is written, nothing matches again', async () => {
    const { tx, writes } = fakeTx({ order: { collectedAmount: 45, settlementStatus: 'SETTLED' }, statement: { matchingClosedAt: new Date('2026-12-10') } });
    const done = await forceMatchingOutcome(tx, base);
    expect(done).toMatchObject({ kind: 'REFUSE', status: 'RETURNED', was: 'DELIVERED', fee: 3, moneyKept: true, needsRematch: false });
    const order = writes.find((w) => w.model === 'order');
    expect(order?.data).toMatchObject({ shippingStatus: 'RETURNED', deliveredAt: null });
    expect(order?.data?.returnedAt).toBeInstanceOf(Date);
    // Every line goes back whole.
    expect(writes.filter((w) => w.model === 'orderItem').map((w) => w.data)).toEqual([
      { deliveredQty: 0, returnedQty: 2 },
      { deliveredQty: 0, returnedQty: 2 },
    ]);
    const actions = writes.filter((w) => w.model === 'orderActivity').map((w) => w.data?.action);
    expect(actions).toEqual([RETURN_FEE_ACTION, FORCED_OUTCOME_ACTION]);
    const audit = writes.find((w) => w.model === 'auditLog');
    expect(audit?.data).toMatchObject({ action: 'MATCHING_REFUSAL_FORCED', entity: 'Order', entityId: 'o1', userId: 'u1' });
    expect(JSON.parse(audit?.data?.previousData)).toMatchObject({ shippingStatus: 'DELIVERED', settlementStatus: 'SETTLED', collectedAmount: 45 });
    expect(JSON.parse(audit?.data?.newData)).toMatchObject({ fee: 3, moneyKept: true, matchingClosed: true });
    // The promise: no wallet, no collected amount, no statement row, and a closed matching is not run again.
    expect(order?.data).not.toHaveProperty('collectedAmount');
    expect(touched(writes)).not.toContain('courierStatement');
    expect(touched(writes)).not.toContain('settlementMatch');
    expect(recorder.recordPartialDelivery).not.toHaveBeenCalled();
  });

  it('the customer\'s delivered count goes down and the refusal counts', async () => {
    const { tx, writes } = fakeTx();
    await forceMatchingOutcome(tx, base);
    expect(writes.find((w) => w.model === 'customer' && w.op === 'updateMany')?.data).toEqual({ deliveredOrders: { decrement: 1 } });
    expect(writes.find((w) => w.model === 'customer' && w.op === 'update')?.data).toEqual({ cancelledOrders: { increment: 1 } });
  });

  it('a returned order whose receipt holds another fee: the fee on the receipt becomes the one typed (and the timeline says what it was)', async () => {
    const { tx, writes } = fakeTx({ order: { shippingStatus: 'RETURNED', deliveredAt: null, returnReceipt: { id: 'r1', courierFeeCharged: true, courierFeeAmount: 1 } } });
    await forceMatchingOutcome(tx, base);
    expect(writes.find((w) => w.model === 'returnReceipt')?.data).toEqual({ courierFeeCharged: true, courierFeeAmount: 3 });
    const row = writes.find((w) => w.data?.action === RETURN_FEE_ACTION);
    expect(JSON.parse(row?.data?.metadata)).toMatchObject({ fee: 3, was: 1, onReceipt: true });
  });

  it('an OPEN matching asks to be matched again (the door does it in its own transaction); an order on the road goes through the ordinary recorder with every line refused', async () => {
    const { tx } = fakeTx({ order: { shippingStatus: 'OUT_FOR_DELIVERY', deliveredAt: null } });
    const done = await forceMatchingOutcome(tx, base);
    expect(done.needsRematch).toBe(true);
    expect(recorder.recordPartialDelivery).toHaveBeenCalledTimes(1);
    const arg = (recorder.recordPartialDelivery.mock.calls[0] as unknown[])[1] as { lines: { deliveredQty: number }[] };
    expect(arg.lines.every((l) => l.deliveredQty === 0)).toBe(true);
  });

  it('an order already returned only takes the fee and the trail', async () => {
    const { tx, writes } = fakeTx({ order: { shippingStatus: 'RETURNED', deliveredAt: null, returnedAt: new Date() } });
    const done = await forceMatchingOutcome(tx, base);
    expect(done.status).toBe('RETURNED');
    expect(touched(writes)).not.toContain('order');
    expect(touched(writes)).not.toContain('orderItem');
    expect(writes.some((w) => w.data?.action === RETURN_FEE_ACTION)).toBe(true);
  });

  it('refuses a reason that says nothing, a fee below zero and a fee above what the parcel is worth — and writes nothing', async () => {
    for (const patch of [{ reason: 'xx' }, { fee: -1 }, { fee: 9999 }]) {
      const { tx, writes } = fakeTx();
      await expect(forceMatchingOutcome(tx, { ...base, ...patch })).rejects.toBeInstanceOf(ForceRefused);
      expect(writes).toEqual([]);
    }
    const { tx } = fakeTx();
    await expect(forceMatchingOutcome(tx, { ...base, reason: '' })).rejects.toMatchObject({ code: 'REASON' });
  });

  it('an order the statement does not name is the one refusal left', async () => {
    const { tx, writes } = fakeTx({ linked: false });
    await expect(forceMatchingOutcome(tx, base)).rejects.toMatchObject({ code: 'NOT_ON_THIS_STATEMENT', message: FORCE_AR.notOnThisStatement });
    expect(writes).toEqual([]);
  });
});

describe('what the door still refuses, and why', () => {
  it('an order the warehouse already counted back: the whole parcel rewritten under that count is refused (the returns desk\'s «تصحيح الاستلام» is the door), and nothing is written', async () => {
    const receipt = { id: 'r1', courierFeeCharged: false, courierFeeAmount: 0 };
    const partialCase: ForceInput = { ...base, kind: 'PARTIAL', fee: undefined, receivedAmount: 5, lines: [{ itemId: 'i1', deliveredQty: 1 }, { itemId: 'i2', deliveredQty: 0 }] };
    const a = fakeTx({ order: { shippingStatus: 'RETURNED', returnReceipt: receipt, deliveredAt: null } });
    await expect(forceMatchingOutcome(a.tx, partialCase)).rejects.toMatchObject({ code: 'RECEIPT_COUNTED' });
    expect(a.writes).toEqual([]);
    const b = fakeTx({ order: { shippingStatus: 'PARTIALLY_DELIVERED', returnReceipt: receipt } });
    await expect(forceMatchingOutcome(b.tx, base)).rejects.toMatchObject({ code: 'RECEIPT_COUNTED' });
    expect(b.writes).toEqual([]);
    expect(recorder.consume).not.toHaveBeenCalled();
  });

  it('an order that never left the warehouse is not a refusal or a delivery', async () => {
    for (const st of ['PENDING', 'CONFIRMED', 'CANCELLED', 'NOT_READY']) {
      const { tx, writes } = fakeTx({ order: { shippingStatus: st } });
      await expect(forceMatchingOutcome(tx, base)).rejects.toMatchObject({ code: 'NEVER_SHIPPED' });
      expect(writes).toEqual([]);
    }
  });

  it('a RECORDED delivery turned into a refusal or a partial needs the undo key, like the card\'s own button; an order on the road does not', async () => {
    const delivered = fakeTx();
    await expect(forceMatchingOutcome(delivered.tx, { ...base, mayUndo: false })).rejects.toMatchObject({ status: 403, code: 'UNDO_FORBIDDEN' });
    expect(delivered.writes).toEqual([]);
    const road = fakeTx({ order: { shippingStatus: 'SHIPPED', deliveredAt: null } });
    await expect(forceMatchingOutcome(road.tx, { ...base, mayUndo: false })).resolves.toMatchObject({ status: 'RETURNED' });
  });

  it('an order on the road that still carries a stale date has it cleared first, so the ordinary recorder does not answer «already settled»', async () => {
    const { tx, writes } = fakeTx({ order: { shippingStatus: 'FAILED_DELIVERY', deliveredAt: new Date('2026-11-01') } });
    await forceMatchingOutcome(tx, base);
    const first = writes.find((w) => w.model === 'order');
    expect(first?.data).toEqual({ deliveredAt: null, returnedAt: null });
    expect(recorder.recordPartialDelivery).toHaveBeenCalledTimes(1);
  });

  it('the order\'s own row is locked, and a repeat press with the fee the receipt already holds writes no second fee row', async () => {
    const { tx, writes } = fakeTx({ order: { shippingStatus: 'RETURNED', deliveredAt: null, returnReceipt: { id: 'r1', courierFeeCharged: true, courierFeeAmount: 3 } } });
    await forceMatchingOutcome(tx, base);
    expect(writes.some((w) => w.data?.action === RETURN_FEE_ACTION)).toBe(false);
    expect(writes.some((w) => w.model === 'returnReceipt')).toBe(false);
    // …and a missing fee is no fee at all (it never defaults to zero over an existing one).
    await expect(forceMatchingOutcome(fakeTx().tx, { ...base, fee: undefined })).rejects.toMatchObject({ code: 'FEE' });
  });

  it('a received amount above the parcel\'s value is refused', async () => {
    const { tx, writes } = fakeTx();
    await expect(
      forceMatchingOutcome(tx, { ...base, kind: 'PARTIAL', fee: undefined, receivedAmount: 9999, lines: [{ itemId: 'i1', deliveredQty: 1 }, { itemId: 'i2', deliveredQty: 0 }] })
    ).rejects.toMatchObject({ code: 'AMOUNT_TOO_BIG' });
    expect(writes).toEqual([]);
  });
});

describe('«تسليم جزئي» بالقوة', () => {
  const partial: ForceInput = { ...base, kind: 'PARTIAL', fee: undefined, receivedAmount: 20, lines: [{ itemId: 'i1', deliveredQty: 2 }, { itemId: 'i2', deliveredQty: 0 }] };

  it('an order returned whole, under a closed matching, becomes partially delivered with the pieces typed and the amount kept on its timeline', async () => {
    const { tx, writes } = fakeTx({ order: { shippingStatus: 'RETURNED', deliveredAt: null, returnedAt: new Date() }, statement: { matchingClosedAt: new Date() } });
    const done = await forceMatchingOutcome(tx, partial);
    expect(done).toMatchObject({ kind: 'PARTIAL', status: 'PARTIALLY_DELIVERED', was: 'RETURNED', receivedAmount: 20, deliveredUnits: 2, returnedUnits: 2, needsRematch: false });
    expect(writes.find((w) => w.model === 'order')?.data).toMatchObject({ shippingStatus: 'PARTIALLY_DELIVERED', returnedAt: null });
    expect(writes.filter((w) => w.model === 'orderItem').map((w) => w.data)).toEqual([
      { deliveredQty: 2, returnedQty: 0 },
      { deliveredQty: 0, returnedQty: 2 },
    ]);
    // A parcel that came back whole was never consumed: the part taken leaves the shelf now (idempotent), and the customer's record follows.
    expect(recorder.consume).toHaveBeenCalledTimes(1);
    expect(writes.find((w) => w.model === 'customer' && w.op === 'update')?.data).toEqual({ deliveredOrders: { increment: 1 } });
    const forced = writes.find((w) => w.data?.action === FORCED_OUTCOME_ACTION);
    expect(JSON.parse(forced?.data?.metadata)).toMatchObject({ kind: 'PARTIAL', receivedAmount: 20, deliveredUnits: 2, returnedUnits: 2 });
    expect(writes.find((w) => w.model === 'auditLog')?.data).toMatchObject({ action: 'MATCHING_PARTIAL_FORCED', userId: 'u1' });
    expect(writes.some((w) => w.data?.action === RETURN_FEE_ACTION)).toBe(false);
  });

  it('a delivered order with money on it: the pieces are rewritten, the money is kept and said so', async () => {
    const { tx, writes } = fakeTx({ order: { collectedAmount: 45, settlementStatus: 'SETTLED' } });
    const done = await forceMatchingOutcome(tx, partial);
    expect(done.moneyKept).toBe(true);
    expect(writes.find((w) => w.model === 'order')?.data).not.toHaveProperty('collectedAmount');
  });

  it('on the road it goes through the ordinary recorder with the typed pieces', async () => {
    const { tx } = fakeTx({ order: { shippingStatus: 'SHIPPED', deliveredAt: null } });
    await forceMatchingOutcome(tx, partial);
    const arg = (recorder.recordPartialDelivery.mock.calls[0] as unknown[])[1] as { lines: { itemId: string; deliveredQty: number }[] };
    expect(arg.lines).toEqual([{ itemId: 'i1', deliveredQty: 2 }, { itemId: 'i2', deliveredQty: 0 }]);
  });

  it('refuses nothing taken (that is a refusal), everything taken (that is a delivery), a quantity out of range, an unknown line and a bad amount', async () => {
    const cases: [Partial<ForceInput>, string][] = [
      [{ lines: [{ itemId: 'i1', deliveredQty: 0 }, { itemId: 'i2', deliveredQty: 0 }] }, 'NOTHING_TAKEN'],
      [{ lines: [{ itemId: 'i1', deliveredQty: 2 }, { itemId: 'i2', deliveredQty: 2 }] }, 'ALL_TAKEN'],
      [{ lines: [{ itemId: 'i1', deliveredQty: 3 }, { itemId: 'i2', deliveredQty: 0 }] }, 'QUANTITY_OUT_OF_RANGE'],
      [{ lines: [{ itemId: 'zz', deliveredQty: 1 }] }, 'UNKNOWN_LINE'],
      [{ receivedAmount: -5 }, 'AMOUNT'],
      [{ receivedAmount: undefined }, 'AMOUNT'],
    ];
    for (const [patch, code] of cases) {
      const { tx, writes } = fakeTx();
      await expect(forceMatchingOutcome(tx, { ...partial, ...patch })).rejects.toMatchObject({ code });
      expect(writes).toEqual([]);
    }
  });
});
