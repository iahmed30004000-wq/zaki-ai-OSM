import { describe, expect, it } from 'vitest';
import { shelfSteps, type ShelfRead } from './shadow-shelf';
import type { ShadowOrder } from './shadow';

/** What the shelf follower decides, from the facts alone (S26c-4: the same function serves one order and a whole press). */
const order: ShadowOrder = { companyId: 'c', orderNumber: 'N-1', store: { id: 's', countryId: 'k', country: { allowNegativeStock: false } } };
const row = (item: string, reserved: number, shipped: number, wh = 'w1') => ({ order_item_id: item, warehouse_id: wh, item_key: 'i-' + item, variant_key: '', reserved: BigInt(reserved), shipped: BigInt(shipped) });
const read = (over: Partial<ShelfRead>): ShelfRead => ({ off: false, held: [], rows: [], ...over });
const ops = (r: ShelfRead) => shelfSteps('o1', order, r).map((s) => [s.op, s.orderItemId, s.qty]);

describe('shelfSteps', () => {
  it('off the shelf: the units still reserved are SHIPped, never more than the legacy still holds', () => {
    expect(ops(read({ off: true, held: [{ id: 'a', productId: 'p', qty: 2 }], rows: [row('a', 3, 0)] }))).toEqual([['SHIP', 'a', 2]]);
  });
  it('off the shelf with some units already shipped: only the rest', () => {
    expect(ops(read({ off: true, held: [{ id: 'a', productId: 'p', qty: 3 }], rows: [row('a', 2, 1)] }))).toEqual([['SHIP', 'a', 2]]);
    expect(ops(read({ off: true, held: [{ id: 'a', productId: 'p', qty: 3 }], rows: [row('a', 2, 3)] }))).toEqual([]);
  });
  it('back on the shelf: the shipped units are UNSHIPped, capped by the hold', () => {
    expect(ops(read({ off: false, held: [{ id: 'a', productId: 'p', qty: 1 }], rows: [row('a', 0, 2)] }))).toEqual([['UNSHIP', 'a', 1]]);
  });
  it('nothing held, or nothing on the counter: nothing to move (a press opens no savepoint for it)', () => {
    expect(ops(read({ off: true, held: [], rows: [row('a', 2, 0)] }))).toEqual([]);
    expect(ops(read({ off: true, held: [{ id: 'a', productId: 'p', qty: 2 }], rows: [] }))).toEqual([]);
  });
  it('two lines, two warehouses: one step per counter row, in the rows’ order', () => {
    const r = read({ off: true, held: [{ id: 'a', productId: 'p', qty: 2 }, { id: 'b', productId: 'q', qty: 1 }], rows: [row('a', 2, 0, 'w1'), row('b', 1, 0, 'w2')] });
    expect(shelfSteps('o1', order, r).map((s) => [s.op, s.warehouseId, s.orderItemId])).toEqual([['SHIP', 'w1', 'a'], ['SHIP', 'w2', 'b']]);
  });
});
