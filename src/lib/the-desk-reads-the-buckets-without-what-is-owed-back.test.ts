import { describe, expect, it } from 'vitest';
import { bucketsForProducts, bucketsForVariants } from './stock-buckets';
import { CO, STORE, memoryDb, world, type Spy } from './stock-buckets.memory-db.test';

/**
 * `withoutOwedBack` (16/12, the returns desk) — the buckets' readers asked to skip «راجع من طرد مستهلَك», the heaviest read.
 *
 *   · the figures the desk prints (`inWarehouse · booked · free`) are the very same with and without it;
 *   · with it, `owedBack` is not read (fewer statements) and reads 0;
 *   · without it, the call is exactly what it always was (the same statements, the same answer).
 */

const P = 'prod-hoodie';
type Tx = Parameters<typeof bucketsForProducts>[0];

const shop = () => {
  const w = world();
  w.shelf(P, 40);
  w.variant('V', P, 40);
  // held, in the building
  w.order({ status: 'CONFIRMED', lines: [{ product: P, qty: 3, variants: [{ variant: 'V', qty: 3 }] }] });
  // with the courier
  w.order({ status: 'SHIPPED', stamped: true, lines: [{ product: P, qty: 4, variants: [{ variant: 'V', qty: 4 }] }] });
  // a parcel the books consumed that is coming back: 2 owed back
  w.order({ status: 'PARTIALLY_DELIVERED', stamped: true, consumed: true, lines: [{ product: P, qty: 5, delivered: 3, variants: [{ variant: 'V', qty: 5 }] }] });
  return w;
};
const pick = (b: { inWarehouse: number; booked: number; free: number }) => ({ inWarehouse: b.inWarehouse, booked: b.booked, free: b.free });

describe('the buckets without what is owed back', () => {
  it('a product: the same three figures, owedBack not read', async () => {
    const w = shop();
    const plain: Spy = { statements: 0, wheres: [] };
    const light: Spy = { statements: 0, wheres: [] };
    const full = (await bucketsForProducts(memoryDb(w.t, plain) as unknown as Tx, { companyId: CO, storeId: STORE, productIds: [P] })).get(P)!;
    const desk = (await bucketsForProducts(memoryDb(w.t, light) as unknown as Tx, { companyId: CO, storeId: STORE, productIds: [P], withoutOwedBack: true })).get(P)!;
    expect(full.shipped.owedBack).toBe(2);
    expect(desk.shipped.owedBack).toBe(0);
    expect(pick(desk)).toEqual(pick(full));
    expect(light.statements).toBeLessThan(plain.statements);
  });

  it('a colour: the same three figures, owedBack not read', async () => {
    const w = shop();
    const plain: Spy = { statements: 0, wheres: [] };
    const light: Spy = { statements: 0, wheres: [] };
    const ask = { companyId: CO, productId: P, storeId: STORE, variants: [{ id: 'V', onHand: 40 }] };
    const full = (await bucketsForVariants(memoryDb(w.t, plain) as unknown as Tx, ask)).get('V')!;
    const desk = (await bucketsForVariants(memoryDb(w.t, light) as unknown as Tx, { ...ask, withoutOwedBack: true })).get('V')!;
    expect(full.shipped.owedBack).toBe(2);
    expect(desk.shipped.owedBack).toBe(0);
    expect(pick(desk)).toEqual(pick(full));
    expect(light.statements).toBeLessThan(plain.statements);
  });

  it('left out, the call is what it always was: the same statements, the same answer', async () => {
    const w = shop();
    const a: Spy = { statements: 0, wheres: [] };
    const b: Spy = { statements: 0, wheres: [] };
    const one = await bucketsForProducts(memoryDb(w.t, a) as unknown as Tx, { companyId: CO, storeId: STORE, productIds: [P] });
    const two = await bucketsForProducts(memoryDb(w.t, b) as unknown as Tx, { companyId: CO, storeId: STORE, productIds: [P], withoutOwedBack: false });
    expect(two).toEqual(one);
    expect(JSON.stringify(b.wheres)).toBe(JSON.stringify(a.wheres));
  });
});
