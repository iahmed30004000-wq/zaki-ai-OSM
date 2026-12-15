import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { figureOf, warehouseHolds } from './warehouse-figures';
import { shownPlaces } from './stock-places';
import { stripComments } from './guard-source';
import { CO, STORE, memoryDb, world, type Spy } from './stock-buckets.memory-db.test';

/**
 * ═════════════════════════════════════════════════════════════════
 * A PLACED STORE'S BALANCES SAY WHAT THE COURIER HAS (13/12 — the stock buckets, PR-4)
 *
 * «على الرف» of a warehouse is the book: it goes down only at delivery, so what the courier carries is still in it. Asked
 * (`withShipped`), the same warehouse also says — in the owner's words — what of its books is with the courier (مشحون), what is packed
 * and waiting (مغلّف), what is in the building (بالمستودع = متاح + محجوز) and what is booked (محجوز = held − مشحون).
 *
 * The orders are real rows over the in-memory database that judges a `where` the way Postgres does; every figure asserted is written
 * here by hand from the rows, never taken from the function under test.
 * ═════════════════════════════════════════════════════════════════
 */

const P = 'p-hoodie';
const Q = 'p-other';
const W1 = 'wh-1';
const W2 = 'wh-2';

/** The warehouse's other reads (exits and transfers waiting for approval) — none here: the figures under test are the orders'. */
const withNoPending = (db: ReturnType<typeof memoryDb>) =>
  ({ ...db, stockExitLine: { groupBy: async () => [] }, stockTransferLine: { groupBy: async () => [] } }) as never;

function build() {
  const w = world();
  // wh-1 · P: 45 shipped (stamped) + 2 of an add-on · 6 packed under a printed waybill · 18 confirmed on an open trolley (booked)
  const shipped = w.order({ status: 'SHIPPED', stamped: true, warehouse: W1, lines: [{ product: P, qty: 45 }], addOns: [{ product: P, qty: 2 }] });
  w.order({ labelled: true, warehouse: W1, lines: [{ product: P, qty: 6 }] });
  w.order({ trolley: w.trolley('READY_FOR_PICKUP'), warehouse: W1, lines: [{ product: P, qty: 18 }] });
  // wh-2 · P: 4 on a trolley the courier already has — no waybill, no stamp · Q: 10 out for delivery
  w.order({ trolley: w.trolley('SHIPPED'), warehouse: W2, lines: [{ product: P, qty: 4 }] });
  w.order({ status: 'OUT_FOR_DELIVERY', stamped: true, warehouse: W2, lines: [{ product: Q, qty: 10 }] });
  // never counted: a delivered parcel holds nothing, another store's order is another store's, an order that names no warehouse is nobody's yet
  w.order({ status: 'DELIVERED', stamped: true, consumed: true, warehouse: W1, lines: [{ product: P, qty: 9 }] });
  w.order({ store: 'store-9', status: 'SHIPPED', stamped: true, warehouse: W1, lines: [{ product: P, qty: 7 }] });
  w.order({ status: 'SHIPPED', stamped: true, lines: [{ product: P, qty: 3 }] });
  return { w, shipped };
}

const ask = async (w: ReturnType<typeof world>, withShipped: boolean, spy?: Spy) =>
  warehouseHolds(withNoPending(memoryDb(w.t, spy)), { companyId: CO, storeId: STORE, warehouseIds: [W1, W2], productIds: [P, Q], ...(withShipped ? { withShipped } : {}) });

describe('the warehouse says what the courier has, what is packed, what is booked', () => {
  it('wh-1 · hoodie: 71 held (45 + 2 + 6 + 18); 47 with the courier; 6 packed; 24 booked — written by hand from the rows', async () => {
    const { w } = build();
    const holds = await ask(w, true);
    expect(holds.get(W1)!.get(P)).toEqual({ reserved: 71, pending: 0, shipped: 47, wrapped: 6 });
    // a parcel on a trolley the courier has, with no waybill and no stamp, is the courier's (the press handed it over)
    expect(holds.get(W2)!.get(P)).toEqual({ reserved: 4, pending: 0, shipped: 4, wrapped: 0 });
    expect(holds.get(W2)!.get(Q)).toEqual({ reserved: 10, pending: 0, shipped: 10, wrapped: 0 });
  });

  it('the figures of a warehouse that holds 100 of the hoodie: 29 free, 24 booked, 47 with the courier, 53 in the building — and they add up', async () => {
    const { w } = build();
    const holds = await ask(w, true);
    const f = figureOf(100, holds.get(W1)!.get(P));
    expect(f).toEqual({ onHand: 100, held: 71, free: 29, pending: 0, shipped: 47, wrapped: 6, inWarehouse: 53, booked: 24 });
    expect(f.free! + f.booked!).toBe(f.inWarehouse);
    expect(f.shipped! + f.inWarehouse!).toBe(f.onHand);
  });

  it('with a pending exit or a transfer waiting: it is booked too — the building has already promised the pieces', () => {
    const f = figureOf(100, { reserved: 71, pending: 5, shipped: 47, wrapped: 6 });
    expect(f).toMatchObject({ held: 76, free: 24, booked: 29, inWarehouse: 53 });
  });

  it('NOT ASKED: the figure is exactly what it was — no new key, and the same statements', async () => {
    const { w } = build();
    const spy: Spy = { statements: 0, wheres: [] };
    const holds = await ask(w, false, spy);
    expect(holds.get(W1)!.get(P)).toEqual({ reserved: 71, pending: 0 });
    expect(figureOf(100, holds.get(W1)!.get(P))).toEqual({ onHand: 100, held: 71, free: 29, pending: 0 });
    // two grouped reads of orders per warehouse (lines, add-ons) — the exits and the transfers are other tables
    expect(spy.statements).toBe(4);
    const asked: Spy = { statements: 0, wheres: [] };
    await ask(w, true, asked);
    // + the handed and the off-the-shelf ones, for the lines and the add-ons: four more per warehouse (2 + 4 = 6 each), never one per product
    expect(asked.statements).toBe(12);
  });

  it('a warehouse nothing is held in answers its zeros, so every warehouse of a product draws one shape', () => {
    expect(figureOf(30, undefined, true)).toEqual({ onHand: 30, held: 0, free: 30, pending: 0, shipped: 0, wrapped: 0, inWarehouse: 30, booked: 0 });
    expect(figureOf(30, undefined)).toEqual({ onHand: 30, held: 0, free: 30, pending: 0 });
  });

  it('the places of a product carry the new figures only when they were asked; the rest of the answer is the same', async () => {
    const { w } = build();
    const holdsAsked = await ask(w, true);
    const holdsPlain = await ask(w, false);
    const place = { warehouses: [{ id: W1, onHand: 100 }, { id: W2, onHand: 30 }], inTransit: 0, unplaced: 0 };
    const common = { order: [W1, W2], productId: P, reserved: 78, unsourced: 3 };
    const asked = shownPlaces(place, 50, { ...common, holds: holdsAsked, withShipped: true });
    const plain = shownPlaces(place, 50, { ...common, holds: holdsPlain });
    expect(asked.warehouses.map((x) => [x.id, x.shipped, x.wrapped, x.inWarehouse, x.booked])).toEqual([
      [W1, 47, 6, 53, 24],
      [W2, 4, 0, 26, 0],
    ]);
    expect(plain.warehouses.every((x) => !('shipped' in x) && !('inWarehouse' in x))).toBe(true);
    // the old three figures of every warehouse are the same either way
    const old = (r: typeof asked) => r.warehouses.map((x) => [x.id, x.onHand, x.held, x.free, x.pending]);
    expect(old(asked)).toEqual(old(plain));
    expect(asked.unassigned).toBe(plain.unassigned);
  });
});

describe('it is a reading function', () => {
  it('writes nothing', () => {
    const code = stripComments(readFileSync(join(process.cwd(), 'src/lib/warehouse-figures.ts'), 'utf8'));
    expect(code).not.toMatch(/\.(create|createMany|update|updateMany|upsert|delete|deleteMany)\s*\(/);
    expect(code).not.toMatch(/\$executeRaw|\$queryRaw/);
  });
});
