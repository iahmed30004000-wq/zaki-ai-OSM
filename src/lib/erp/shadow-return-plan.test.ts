import { describe, expect, it } from 'vitest';
import { planReturn, type CounterRow, type OwedLine } from './shadow-return-plan';

/** The arithmetic of a return, with no database (the real-Postgres proof is `scripts/erp/shadow-return.test.ts`). */
const who = { orderId: 'o1', orderNumber: 'N1', storeId: 's1' };
const row = (line: string, over: Partial<CounterRow> = {}): CounterRow => ({
  order_item_id: line, warehouse_id: 'W1', item_key: `i-${line}`, variant_key: '', reserved: 0, shipped: 0, sound_from: 0, sound_to: 0, lost: 0, ...over,
});
const owe = (...pairs: [string, number][]): OwedLine[] => pairs.map(([id, back]) => ({ id, back }));
const brief = (steps: ReturnType<typeof planReturn>['steps']) => steps.map((s) => `${s.op}${s.side ? `:${s.side}` : ''} ${s.itemKey}@${s.warehouseId} ${s.qty}`);

describe('what a return moves on the counters', () => {
  it('all sound: the units leave `shipped` on the row they left and land on the receiving row', () => {
    const p = planReturn(owe(['a', 2]), [row('a', { shipped: 2 })], { sound: 2 }, who);
    expect(brief(p.steps)).toEqual(['RETURN_SOUND:FROM i-a@W1 2', 'RETURN_SOUND:TO i-a@W1 2']);
    expect(p.unmovable).toBe(0);
  });

  it('sound 1 of 3: one goes back, two are lost', () => {
    const p = planReturn(owe(['a', 3]), [row('a', { shipped: 3 })], { sound: 1 }, who);
    expect(brief(p.steps)).toEqual(['RETURN_SOUND:FROM i-a@W1 1', 'RETURN_SOUND:TO i-a@W1 1', 'RETURN_LOST i-a@W1 2']);
  });

  it('the sound units are shared over the lines in the legacy order (3 of 2+2)', () => {
    const p = planReturn(owe(['a', 2], ['b', 2]), [row('a', { shipped: 2 }), row('b', { shipped: 2 })], { sound: 3 }, who);
    expect(brief(p.steps)).toEqual(['RETURN_SOUND:FROM i-a@W1 2', 'RETURN_SOUND:TO i-a@W1 2', 'RETURN_SOUND:FROM i-b@W1 1', 'RETURN_SOUND:TO i-b@W1 1', 'RETURN_LOST i-b@W1 1']);
  });

  it('a line the counter never held still takes its share of the sound units (the next line must not inherit them)', () => {
    const p = planReturn(owe(['c', 2], ['a', 2]), [row('a', { shipped: 2 })], { sound: 2 }, who);
    expect(brief(p.steps)).toEqual(['RETURN_LOST i-a@W1 2']);
  });

  it('a unit only reserved is shipped first, in the same call', () => {
    const p = planReturn(owe(['a', 2]), [row('a', { reserved: 2 })], { sound: 2 }, who);
    expect(brief(p.steps)).toEqual(['SHIP i-a@W1 2', 'RETURN_SOUND:FROM i-a@W1 2', 'RETURN_SOUND:TO i-a@W1 2']);
  });

  it('asked again, it moves nothing (what was taken is subtracted)', () => {
    const rows = [row('a', { shipped: 0, sound_from: 1, sound_to: 1, lost: 2 })];
    const p = planReturn(owe(['a', 3]), rows, { sound: 1 }, who);
    expect(p.steps).toEqual([]);
    expect(p.unmovable).toBe(0);
  });

  it('a line on two warehouses is filled in key order: sound first, then lost', () => {
    const p = planReturn(owe(['a', 2]), [row('a', { shipped: 1 }), row('a', { warehouse_id: 'W2', shipped: 1 })], { sound: 1 }, who);
    expect(brief(p.steps)).toEqual(['RETURN_SOUND:FROM i-a@W1 1', 'RETURN_SOUND:TO i-a@W1 1', 'RETURN_LOST i-a@W2 1']);
  });

  it('the receiving warehouse is the one the desk named', () => {
    const p = planReturn(owe(['a', 1]), [row('a', { shipped: 1 })], { sound: 1, receiverWarehouseId: 'W9' }, who);
    expect(brief(p.steps)).toEqual(['RETURN_SOUND:FROM i-a@W1 1', 'RETURN_SOUND:TO i-a@W9 1']);
  });

  it('a write-off (sound 0) loses everything still owed back', () => {
    const p = planReturn(owe(['a', 2], ['b', 1]), [row('a', { shipped: 2 }), row('b', { shipped: 1 })], { sound: 0 }, who);
    expect(brief(p.steps)).toEqual(['RETURN_LOST i-a@W1 2', 'RETURN_LOST i-b@W1 1']);
  });

  it('owed back that no row can give (already delivered on the counter) is counted, not invented', () => {
    const p = planReturn(owe(['a', 2]), [row('a', { shipped: 0, reserved: 0 })], { sound: 2 }, who);
    expect(p.steps).toEqual([]);
    expect(p.unmovable).toBe(2);
  });

  describe('a receipt that completes a write-off', () => {
    const lostRow = (over: Partial<CounterRow> = {}) => row('a', { lost: 2, ...over });

    it('puts the sound units on the receiving shelf only, on the row that lost them', () => {
      const p = planReturn(owe(['a', 2]), [row('a', { sound_to: 0 }), lostRow({ warehouse_id: 'W2' })], { sound: 2, completing: true, receiverWarehouseId: 'W9' }, who);
      expect(brief(p.steps)).toEqual(['RETURN_SOUND:TO i-a@W9 2']);
      expect(p.steps[0]).toMatchObject({ orderItemId: 'a', itemKey: 'i-a' });
    });

    it('a partial find is found once; the rest can still be found; asked again, nothing moves', () => {
      expect(brief(planReturn(owe(['a', 2]), [lostRow()], { sound: 1, completing: true }, who).steps)).toEqual(['RETURN_SOUND:TO i-a@W1 1']);
      expect(brief(planReturn(owe(['a', 2]), [lostRow({ sound_to: 1 })], { sound: 2, completing: true }, who).steps)).toEqual(['RETURN_SOUND:TO i-a@W1 1']);
      expect(planReturn(owe(['a', 2]), [lostRow({ sound_to: 2 })], { sound: 2, completing: true }, who).steps).toEqual([]);
    });

    it('with no loss on the counter (written while the country was OFF) it is said, not guessed', () => {
      const p = planReturn(owe(['a', 2]), [row('a', { shipped: 2 })], { sound: 2, completing: true }, who);
      expect(p.steps).toEqual([]);
      expect(p.unmovable).toBe(2);
    });
  });
});
