import { describe, expect, it, vi, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';

/**
 * DEFINITION OF DONE — «الاستلام كان غلط» (matching fix 4 of 4, 13/12).
 *
 * What must work: an order RETURNED whose whole parcel the warehouse received (a clean receipt, every unit back on the shelf) while the company says part was
 * delivered is reopened by ONE operation under the statement's lock: the kept units leave the `RET-` batches by reversing movements, the receipt is corrected to what
 * really came back, the order goes back on the road (and the ordinary recorder then writes the partial delivery).
 * Edge cases: a part already sold on · a damaged/missing receipt · an order with money · an open request · variants/pieces · a split that is not partial ·
 * the second of two presses · a gift line · an add-on · another store's order.
 * Blockers: no migration · no wallet/amount/commission · nothing deleted.
 */

vi.mock('./erp/shadow', () => ({ shadowOrderOf: vi.fn(async () => null) }));
vi.mock('./erp/shadow-shelf', () => ({ shadowShelf: vi.fn(async () => undefined) }));
import { shadowOrderOf } from './erp/shadow';
import { reopenReceivedReturn, ReceiptCorrectionRefused } from './return-receipt-correction';

type Batch = { id: string; quantityRemaining: number; quantitySold: number };
interface World {
  order: any;
  batches: Batch[];
  movements: any[];
  writes: string[];
  claimCount: number;
  openRequests: number;
  mayUse: boolean;
}
let w: World;

const baseOrder = () => ({
  id: 'o1', orderNumber: 'SY1-2026-1062', shippingStatus: 'RETURNED', settlementStatus: 'NOT_APPLICABLE', collectedAmount: null, version: 4, deliveredAt: null, customerId: 'cu1',
  returnReceipt: { id: 'r1', expectedQty: 4, receivedQty: 4, damagedQty: 0, missingQty: 0 },
  // 2 paid + 1 gift of A, 1 of B  →  4 units back.
  items: [
    { id: 'i1', productId: 'A', productName: 'منتج أ', quantity: 2, freeQuantity: 1, variantSummary: null, deliveredQty: null, returnedQty: null, product: { pieceCorrection: false } },
    { id: 'i2', productId: 'B', productName: 'منتج ب', quantity: 1, freeQuantity: 0, variantSummary: null, deliveredQty: null, returnedQty: null, product: { pieceCorrection: false } },
  ],
  addOns: [] as any[],
});

function tx(): any {
  return {
    order: {
      findFirst: vi.fn(async ({ where }: any) => (where.companyId === 'c1' && where.storeId === 's1' ? w.order : null)),
      updateMany: vi.fn(async () => { w.writes.push('order.claim'); return { count: w.claimCount }; }),
    },
    orderChangeRequest: { count: vi.fn(async () => w.openRequests) },
    inventoryMovement: {
      findMany: vi.fn(async () => w.movements.filter((m) => m.quantity > 0)),
      count: vi.fn(async () => w.movements.filter((m) => m.quantity < 0).length),
      create: vi.fn(async ({ data }: any) => { w.writes.push('movement'); w.movements.push({ ...data, id: `m${w.movements.length}` }); return data; }),
    },
    productionBatch: {
      updateMany: vi.fn(async ({ where, data }: any) => {
        const b = w.batches.find((x) => x.id === where.id);
        if (!b || b.quantityRemaining < where.quantityRemaining.gte) return { count: 0 };
        b.quantityRemaining -= data.quantityRemaining.decrement;
        b.quantitySold += data.quantitySold.increment;
        w.writes.push('batch');
        return { count: 1 };
      }),
      aggregate: vi.fn(async () => ({ _sum: { quantityRemaining: w.batches.reduce((s, b) => s + b.quantityRemaining, 0) } })),
    },
    warehouse: { findMany: vi.fn(async () => [{ id: 'w1', companyId: 'c1', countryId: 'k1' }]) },
    orderItem: { updateMany: vi.fn(async () => { w.writes.push('items.clear'); return { count: 1 }; }) },
    customer: { update: vi.fn(async () => { w.writes.push('customer.dec'); }), updateMany: vi.fn(async () => ({ count: 0 })) },
    returnReceipt: { updateMany: vi.fn(async ({ data }: any) => { w.writes.push('receipt'); w.order.returnReceipt = { ...w.order.returnReceipt, ...data }; return { count: 1 }; }) },
    orderStatusLog: { create: vi.fn(async () => { w.writes.push('log'); }) },
    orderActivity: { create: vi.fn(async ({ data }: any) => { w.writes.push(`activity:${data.action}`); }) },
    orderNote: { create: vi.fn(async () => { w.writes.push('note'); }) },
  };
}

beforeEach(() => {
  w = {
    order: baseOrder(),
    // the receipt made one RET batch per line: A took 3, B took 1.
    batches: [
      { id: 'bA', quantityRemaining: 3, quantitySold: 0 },
      { id: 'bB', quantityRemaining: 1, quantitySold: 0 },
    ],
    movements: [
      { id: 'm-a', productId: 'A', batchId: 'bA', quantity: 3, storeId: 's1', warehouseId: 'w1', type: 'RETURN' },
      { id: 'm-b', productId: 'B', batchId: 'bB', quantity: 1, storeId: 's1', warehouseId: 'w1', type: 'RETURN' },
    ],
    writes: [],
    claimCount: 1,
    openRequests: 0,
    mayUse: true,
  };
  vi.mocked(shadowOrderOf).mockResolvedValue(null);
});

const run = (lines: { itemId: string; deliveredQty: number }[], over: Partial<{ companyId: string; storeId: string }> = {}) =>
  reopenReceivedReturn(tx(), {
    scope: { companyId: over.companyId ?? 'c1', storeId: over.storeId ?? 's1' },
    user: { id: 'u1', role: 'ADMIN' },
    orderId: 'o1',
    lines,
    reason: 'الشركة سلّمت قطعتين',
    mayUse: async () => w.mayUse,
  });
const refused = async (p: Promise<unknown>) => {
  const e = await p.then(() => null, (x) => x);
  expect(e).toBeInstanceOf(ReceiptCorrectionRefused);
  return e as ReceiptCorrectionRefused;
};

describe('a received return is reopened when the company says part was delivered', () => {
  it('takes the kept units off the receipt batches by reversing movements, corrects the receipt, puts the order back on the road', async () => {
    // The customer kept the 2 paid + 1 gift of A (3 units); B came back.
    const done = await run([{ itemId: 'i1', deliveredQty: 3 }]);
    expect(done).toEqual({ receipt: { from: 4, to: 1 }, takenOff: 3, movements: 1 });
    expect(w.batches.find((b) => b.id === 'bA')).toEqual({ id: 'bA', quantityRemaining: 0, quantitySold: 3 });
    // the part that really came back STAYS on the shelf
    expect(w.batches.find((b) => b.id === 'bB')).toEqual({ id: 'bB', quantityRemaining: 1, quantitySold: 0 });
    const rev = w.movements.at(-1);
    expect(rev).toMatchObject({ type: 'RETURN', quantity: -3, batchId: 'bA', warehouseId: 'w1', productId: 'A', referenceId: 'o1', createdById: 'u1' });
    expect(w.order.returnReceipt).toMatchObject({ expectedQty: 1, receivedQty: 1, stockRestored: true });
    expect(w.writes).toEqual(['order.claim', 'batch', 'movement', 'receipt', 'log', 'activity:RETURN_RECEIPT_CORRECTED', 'note']);
  });

  it('the order claim is conditional on the version read and goes back to the road with no money', async () => {
    const t = tx();
    await reopenReceivedReturn(t, { scope: { companyId: 'c1', storeId: 's1' }, user: { id: 'u1', role: 'ADMIN' }, orderId: 'o1', lines: [{ itemId: 'i1', deliveredQty: 1 }], reason: 'سبب كافي', mayUse: async () => true });
    const call = t.order.updateMany.mock.calls[0][0];
    expect(call.where).toMatchObject({ id: 'o1', version: 4, shippingStatus: 'RETURNED', collectedAmount: null, companyId: 'c1', storeId: 's1' });
    expect(call.data).toMatchObject({ shippingStatus: 'SHIPPED', status: 'SHIPPED', returnedAt: null, returnReason: null, settlementStatus: 'PENDING_COLLECTION' });
    expect(JSON.stringify(call.data)).not.toMatch(/collectedAmount/);
  });

  it('a return the DOOR recorded (nothing taken) is put right before the recorder writes: the lines cleared and the customer\'s refusal taken back', async () => {
    w.order.items[0].deliveredQty = 0;
    w.order.items[0].returnedQty = 3;
    await run([{ itemId: 'i1', deliveredQty: 3 }]);
    expect(w.writes.slice(0, 3)).toEqual(['order.claim', 'items.clear', 'customer.dec']);
  });

  it('an add-on travels with what is kept: its units leave too', async () => {
    w.order.addOns = [{ productId: 'B', productName: 'منتج ب', quantity: 1 }];
    w.order.returnReceipt = { ...w.order.returnReceipt, expectedQty: 5, receivedQty: 5 };
    w.batches.push({ id: 'bB2', quantityRemaining: 1, quantitySold: 0 });
    w.movements.push({ id: 'm-b2', productId: 'B', batchId: 'bB2', quantity: 1, storeId: 's1', warehouseId: 'w1', type: 'RETURN' });
    const done = await run([{ itemId: 'i1', deliveredQty: 3 }]);
    expect(done.takenOff).toBe(4); // 3 of A + the add-on's 1 of B
    expect(w.batches.find((b) => b.id === 'bB')!.quantityRemaining + w.batches.find((b) => b.id === 'bB2')!.quantityRemaining).toBe(1);
  });

  it('nothing is deleted: no delete call exists in the file, and no wallet, amount or commission is named', () => {
    const src = readFileSync('src/lib/return-receipt-correction.ts', 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
    expect(src).not.toMatch(/\.delete(Many)?\(/);
    expect(src).not.toMatch(/wallet|reverseForOrder/i);
    // `collectedAmount` is only ever ASKED (null in a where), never written.
    expect(src.match(/collectedAmount[^\n]*/g)!.filter((l) => !/collectedAmount: null|collectedAmount: true|order\.collectedAmount|collectedAmount != null/.test(l))).toEqual([]);
  });
});

describe('what it refuses — and writes nothing before it does', () => {
  const nothingWritten = () => expect(w.writes).toEqual([]);

  it('units already sold on from the batch', async () => {
    w.batches[0].quantityRemaining = 1;
    const e = await refused(run([{ itemId: 'i1', deliveredQty: 3 }]));
    expect(e.code).toBe('STOCK_MOVED_ON');
    expect(e.message).toContain('منتج أ');
  });

  it('a receipt that charged the courier a return fee, one already corrected, a warehouse the person cannot reach', async () => {
    w.order.returnReceipt = { ...w.order.returnReceipt, courierFeeCharged: true };
    expect((await refused(run([{ itemId: 'i1', deliveredQty: 3 }]))).code).toBe('FEE_CHARGED');
    w.order.returnReceipt = { ...w.order.returnReceipt, courierFeeCharged: false };
    w.mayUse = false;
    expect((await refused(run([{ itemId: 'i1', deliveredQty: 3 }]))).code).toBe('WAREHOUSE_FORBIDDEN');
    w.mayUse = true;
    w.movements.push({ id: 'm-neg', productId: 'A', batchId: 'bA', quantity: -1, type: 'RETURN' });
    expect((await refused(run([{ itemId: 'i1', deliveredQty: 3 }]))).code).toBe('ALREADY_CORRECTED');
    // both of these are found after the claim: the caller's transaction takes it back with everything else.
    expect(w.writes).toEqual(['order.claim', 'order.claim']);
  });

  it('a delivered date, a parcel that never left the shelf, a shelf that does not match the receipt', async () => {
    w.order.deliveredAt = new Date();
    expect((await refused(run([{ itemId: 'i1', deliveredQty: 3 }]))).code).toBe('ALREADY_DELIVERED');
    w.order.deliveredAt = null;
    const keep = w.movements;
    w.movements = [];
    expect((await refused(run([{ itemId: 'i1', deliveredQty: 3 }]))).code).toBe('NEVER_ON_SHELF');
    w.movements = keep.map((m) => ({ ...m, quantity: m.productId === 'B' ? 0 + 2 : m.quantity }));
    expect((await refused(run([{ itemId: 'i1', deliveredQty: 3 }]))).code).toBe('RECEIPT_STOCK_MISMATCH');
  });

  it('a receipt with a damaged or missing unit', async () => {
    w.order.returnReceipt = { ...w.order.returnReceipt, damagedQty: 1, receivedQty: 3 };
    expect((await refused(run([{ itemId: 'i1', deliveredQty: 1 }]))).code).toBe('RECEIPT_NOT_CLEAN');
    nothingWritten();
  });

  it('money on the order, a settled order, an open request', async () => {
    w.order.collectedAmount = 10;
    expect((await refused(run([{ itemId: 'i1', deliveredQty: 1 }]))).code).toBe('MONEY_RECORDED');
    w.order.collectedAmount = null;
    w.order.settlementStatus = 'SETTLED';
    expect((await refused(run([{ itemId: 'i1', deliveredQty: 1 }]))).code).toBe('MONEY_RECORDED');
    w.order.settlementStatus = 'NOT_APPLICABLE';
    w.openRequests = 1;
    expect((await refused(run([{ itemId: 'i1', deliveredQty: 1 }]))).code).toBe('OPEN_REQUEST');
    nothingWritten();
  });

  it('not RETURNED (the second of two presses), no receipt, another store', async () => {
    w.order.shippingStatus = 'SHIPPED';
    expect((await refused(run([{ itemId: 'i1', deliveredQty: 1 }]))).code).toBe('NOT_RETURNED');
    w.order.shippingStatus = 'RETURNED';
    w.order.returnReceipt = null;
    expect((await refused(run([{ itemId: 'i1', deliveredQty: 1 }]))).code).toBe('NO_RECEIPT');
    w.order.returnReceipt = { id: 'r1', expectedQty: 4, receivedQty: 4, damagedQty: 0, missingQty: 0 };
    expect((await refused(run([{ itemId: 'i1', deliveredQty: 1 }], { storeId: 's2' }))).code).toBe('NOT_FOUND');
    nothingWritten();
  });

  it('a variant line, a piece-by-piece product, a SHADOW country', async () => {
    w.order.items[0].variantSummary = 'أحمر';
    expect((await refused(run([{ itemId: 'i1', deliveredQty: 1 }]))).code).toBe('VARIANTS');
    w.order.items[0].variantSummary = null;
    w.order.items[1].product.pieceCorrection = true;
    expect((await refused(run([{ itemId: 'i1', deliveredQty: 1 }]))).code).toBe('PIECES');
    w.order.items[1].product.pieceCorrection = false;
    vi.mocked(shadowOrderOf).mockResolvedValue({} as never);
    expect((await refused(run([{ itemId: 'i1', deliveredQty: 1 }]))).code).toBe('SHADOW');
    nothingWritten();
  });

  it('a split that is not partial: nothing kept, everything kept, more than shipped', async () => {
    expect((await refused(run([]))).code).toBe('NOT_PARTIAL');
    expect((await refused(run([{ itemId: 'i1', deliveredQty: 3 }, { itemId: 'i2', deliveredQty: 1 }]))).code).toBe('NOT_PARTIAL');
    expect((await refused(run([{ itemId: 'i1', deliveredQty: 4 }]))).code).toBe('QUANTITY_OUT_OF_RANGE');
    nothingWritten();
  });

  it('the claim lost to a concurrent press: the whole thing is refused (the caller rolls back)', async () => {
    w.claimCount = 0;
    expect((await refused(run([{ itemId: 'i1', deliveredQty: 1 }]))).code).toBe('CHANGED');
    expect(w.writes).toEqual(['order.claim']);
  });
});
