import { describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

vi.mock('./db', () => ({ db: {} }));

import { DELIVERED_SHIPPING, RETURNED_SHIPPING, SHIPPING_GONE } from './order-state';
import { handedToCourier } from './order-seal';
import { deliveredUnitsByProduct } from './product-sold';
import { lineUnitsBack } from './returning-units';
import {
  bucketsForProducts,
  bucketsForVariants,
  bucketsOf,
  deliveredOfVariants,
  owedBackOfVariants,
  splitPieces,
  unattributedBuckets,
  type StockBuckets,
} from './stock-buckets';
import { CO, STORE, memoryDb, world, type LineSpec, type Spy } from './stock-buckets.memory-db.test';
import { stripComments } from './guard-source';

/**
 * THE FOUR BUCKETS OF EVERY COMBINATION — the owner's requirement of 13/12 (19:58).
 *
 * A product with options (size × colour) has متاح · محجوز · مشحون · مسلَّم for EACH combination, per warehouse; the product's
 * figures are the sum of its combinations plus «غير موزّع» (what only the product knows). This file holds the part
 * `the-stock-buckets-follow-the-owners-model.test.ts` could not: the share of a COMBINATION in the two figures the courier's
 * parcels split by colour — what a consumed parcel owes back, and what a delivery took.
 *
 * ── THE CONVENTION UNDER TEST ──
 * Where nobody wrote down which colour of a partly delivered line came back, the books use the one `restoreVariants` lays them
 * back by: the FIRST `quantity + freeQuantity − deliveredQty` pieces of the line, in the order the rows were written. The
 * rest were kept. One rule for the shelf and for the books, so a combination's «مسلَّم» is exactly what left its count for good.
 *
 *  Ⅰ the cut (`splitPieces`) and the gap (`unattributedBuckets`), pure;
 *  Ⅱ what a consumed parcel owes back, by colour;
 *  Ⅲ what a delivery took, by colour — and it is the very number `deliveredUnitsByProduct` says for the product;
 *  Ⅳ the sum rule: Σ combinations + «غير موزّع» = the product, in every bucket;
 *  Ⅴ any world: the readers agree with an oracle that expands every piece into a unit and counts them one by one.
 */

const tx = (db: ReturnType<typeof memoryDb>) => db as unknown as Parameters<typeof bucketsForProducts>[0];
const P = 'prod-hoodie';
const FOREIGN = 'co-2';

const combos = (
  w: ReturnType<typeof world>,
  ids: string[],
  extra: { warehouse?: string | null; onHand?: number; withDelivered?: boolean; spy?: Spy } = {}
) =>
  bucketsForVariants(tx(memoryDb(w.t, extra.spy)), {
    companyId: CO,
    productId: P,
    storeId: STORE,
    ...(extra.warehouse === undefined ? {} : { sourceWarehouseId: extra.warehouse }),
    variants: ids.map((id) => ({ id, onHand: extra.onHand ?? 100 })),
    withDelivered: extra.withDelivered ?? true,
  });

/** The product's own figure, with `onHand` pieces put on its shelf first. */
const product = async (w: ReturnType<typeof world>, onHand: number, withDelivered = true) => {
  w.shelf(P, onHand);
  return (await bucketsForProducts(tx(memoryDb(w.t)), { companyId: CO, storeId: STORE, productIds: [P], withDelivered })).get(P)!;
};

/* ───────────────────────────── Ⅰ · the cut and the gap ───────────────────────────── */

describe('Ⅰ · `splitPieces` cuts a line where its returned part ends; `unattributedBuckets` is what only the product knows', () => {
  const rows = [
    { variantId: 'A', units: 3 },
    { variantId: 'B', units: 2 },
  ];

  it('the FIRST n units go to the front, the rest stay; a row is cut where n falls inside it', () => {
    const { front, rest } = splitPieces(rows, 4);
    expect([...front]).toEqual([['A', 3], ['B', 1]]);
    expect([...rest]).toEqual([['B', 1]]);
  });

  it('nothing taken, everything taken, more than there is, and a negative count (read as none)', () => {
    expect([...splitPieces(rows, 0).front]).toEqual([]);
    expect([...splitPieces(rows, 0).rest]).toEqual([['A', 3], ['B', 2]]);
    expect([...splitPieces(rows, 5).rest]).toEqual([]);
    expect([...splitPieces(rows, 99).front]).toEqual([['A', 3], ['B', 2]]);
    expect([...splitPieces(rows, -3).front]).toEqual([]);
  });

  it('the same combination written twice is one figure, and an empty or negative row is nothing', () => {
    const { front, rest } = splitPieces(
      [{ variantId: 'A', units: 1 }, { variantId: 'B', units: 0 }, { variantId: 'A', units: 2 }, { variantId: 'C', units: -4 }],
      2
    );
    expect([...front]).toEqual([['A', 2]]);
    expect([...rest]).toEqual([['A', 1]]);
  });

  it('whatever n: front and rest are the line, unit for unit', () => {
    for (let n = -1; n <= 7; n++) {
      const { front, rest } = splitPieces(rows, n);
      const back = new Map<string, number>();
      for (const m of [front, rest]) for (const [k, v] of m) back.set(k, (back.get(k) ?? 0) + v);
      expect([...back].sort()).toEqual([['A', 3], ['B', 2]]);
      expect([...front.values()].reduce((a, b) => a + b, 0)).toBe(Math.min(Math.max(0, n), 5));
    }
  });

  it('the gap is `product − Σ combinations` in every bucket, never clipped: the colour counts may add up to MORE than the batches', () => {
    const colours = [bucketsOf({ onHand: 60, held: 4, shipped: { withCourier: 3 } }), bucketsOf({ onHand: 40, held: 5, shipped: { withCourier: 1, returning: 2 } })];
    expect(unattributedBuckets(bucketsOf({ onHand: 90, held: 9, shipped: { withCourier: 4, returning: 2 } }), colours)).toEqual({
      free: -10,
      booked: 0,
      shipped: { total: 0, withCourier: 0, returning: 0, owedBack: 0 },
      inWarehouse: -10,
      owned: -10,
    });
  });

  it('the gap of a product that its combinations say everything about is zero — and `delivered` is in it only when everyone carries it', () => {
    const one = bucketsOf({ onHand: 10, held: 2, shipped: { withCourier: 1 }, delivered: 6 });
    expect(unattributedBuckets(one, [one])).toEqual(bucketsOf({ onHand: 0, held: 0, delivered: 0 }));
    expect('delivered' in unattributedBuckets(one, [{ ...one, delivered: undefined }])).toBe(false);
    expect('delivered' in unattributedBuckets({ ...one, delivered: undefined }, [one])).toBe(false);
  });
});

/* ───────────────────────────── Ⅱ · what a consumed parcel owes back, by colour ───────────────────────────── */

describe('Ⅱ · «راجع من طرد مستهلَك», by combination — the first pieces of the line', () => {
  const owedOf = async (w: ReturnType<typeof world>, ids: string[], extra: { warehouse?: string | null } = {}) =>
    owedBackOfVariants(tx(memoryDb(w.t)), { companyId: CO, storeId: STORE, productId: P, variantIds: ids, ...(extra.warehouse === undefined ? {} : { sourceWarehouseId: extra.warehouse }) });

  it('a partial delivery of two colours: the refused units are the line\'s FIRST pieces, so the first colour comes back', async () => {
    const w = world();
    // 5 left (3 navy, 2 grey), the customer kept 3 → 2 come back: the first two pieces, both navy
    w.order({ status: 'PARTIALLY_DELIVERED', stamped: true, consumed: true, lines: [{ product: P, qty: 5, delivered: 3, variants: [{ variant: 'navy', qty: 3 }, { variant: 'grey', qty: 2 }] }] });
    const owed = await owedOf(w, ['navy', 'grey']);
    expect([...owed]).toEqual([['navy', 2]]);
    const got = await combos(w, ['navy', 'grey'], { onHand: 10 });
    expect(got.get('navy')).toMatchObject({ free: 10, owned: 12, shipped: { total: 2, owedBack: 2, withCourier: 0, returning: 0 } });
    expect(got.get('grey')).toMatchObject({ free: 10, owned: 10, shipped: { total: 0, owedBack: 0 } });
  });

  it('the first pieces are the rows written first — NOT the table\'s physical order', async () => {
    const w = world();
    w.order({ status: 'PARTIALLY_DELIVERED', stamped: true, consumed: true, lines: [{ product: P, qty: 5, delivered: 3, variants: [{ variant: 'navy', qty: 3 }, { variant: 'grey', qty: 2 }] }] });
    // Postgres owes no order without an ORDER BY: the same rows, stored the other way round, must read the same
    w.t.orderItemVariant.reverse();
    expect([...(await owedOf(w, ['navy', 'grey']))]).toEqual([['navy', 2]]);
  });

  it('a line that comes back across two rows takes the rest from the next: 1 navy then 4 grey, 3 back → 1 navy, 2 grey', async () => {
    const w = world();
    w.order({ status: 'PARTIALLY_DELIVERED', stamped: true, consumed: true, lines: [{ product: P, qty: 5, delivered: 2, variants: [{ variant: 'navy', qty: 1 }, { variant: 'grey', qty: 4 }] }] });
    expect([...(await owedOf(w, ['navy', 'grey']))].sort()).toEqual([['grey', 2], ['navy', 1]]);
  });

  it('a delivery that was undone owes the WHOLE parcel back, by colour — gift pieces included', async () => {
    const w = world();
    w.order({ status: 'SHIPPED', stamped: true, consumed: true, lines: [{ product: P, qty: 4, free: 1, variants: [{ variant: 'navy', qty: 3 }, { variant: 'grey', qty: 1, free: 1 }] }] });
    expect([...(await owedOf(w, ['navy', 'grey']))].sort()).toEqual([['grey', 2], ['navy', 3]]);
  });

  it('a combination that was not asked about still holds its place in the line: asking for grey alone does not make it the first', async () => {
    const w = world();
    w.order({ status: 'PARTIALLY_DELIVERED', stamped: true, consumed: true, lines: [{ product: P, qty: 5, delivered: 1, variants: [{ variant: 'navy', qty: 3 }, { variant: 'grey', qty: 2 }] }] });
    // 4 back: navy 3 then grey 1
    expect([...(await owedOf(w, ['grey']))]).toEqual([['grey', 1]]);
    expect((await owedOf(w, ['x'])).size).toBe(0);
    expect((await owedOf(w, [])).size).toBe(0);
  });

  it('the part nobody wrote down stays at the product: a line with no pieces, or fewer pieces than units, an add-on', async () => {
    const w = world();
    w.shelf(P, 50);
    w.order({ status: 'SHIPPED', stamped: true, consumed: true, lines: [{ product: P, qty: 3 }] });
    w.order({ status: 'PARTIALLY_DELIVERED', stamped: true, consumed: true, lines: [{ product: P, qty: 5, delivered: 1, variants: [{ variant: 'navy', qty: 2 }] }] });
    w.order({ status: 'PARTIALLY_DELIVERED', stamped: true, consumed: true, lines: [{ product: 'other', qty: 2, delivered: 0 }], addOns: [{ product: P, qty: 4 }] });
    const owed = await owedOf(w, ['navy', 'grey']);
    expect([...owed]).toEqual([['navy', 2]]);
    const productFigure = (await bucketsForProducts(tx(memoryDb(w.t)), { companyId: CO, storeId: STORE, productIds: [P] })).get(P)!;
    expect(productFigure.shipped.owedBack).toBe(3 + 4 + 4);
    const gap = unattributedBuckets(productFigure, (await combos(w, ['navy', 'grey'], { onHand: 0 })).values());
    // 11 owed in all, 2 of them have a colour: 9 are only the product's — and none of that is a colour's `free`
    expect(gap.shipped.owedBack).toBe(9);
  });

  it('a receipt closes it for the combination exactly as it does for the product', async () => {
    const w = world();
    w.order({ status: 'PARTIALLY_DELIVERED', stamped: true, consumed: true, receipt: true, lines: [{ product: P, qty: 5, delivered: 3, variants: [{ variant: 'navy', qty: 5 }] }] });
    expect((await owedOf(w, ['navy'])).size).toBe(0);
  });

  it('what the books never took is owed nothing: no SALE, no pieces on the way back', async () => {
    const w = world();
    w.order({ status: 'SHIPPED', stamped: true, source: 'Legacy import', lines: [{ product: P, qty: 6, held: 0, variants: [{ variant: 'navy', qty: 6 }] }] });
    expect((await owedOf(w, ['navy'])).size).toBe(0);
  });

  it('a warehouse reads only the parcels that left from it; the orders that name none are their own', async () => {
    const w = world();
    w.order({ status: 'SHIPPED', stamped: true, consumed: true, warehouse: 'W1', lines: [{ product: P, qty: 2, variants: [{ variant: 'navy', qty: 2 }] }] });
    w.order({ status: 'SHIPPED', stamped: true, consumed: true, warehouse: 'W2', lines: [{ product: P, qty: 3, variants: [{ variant: 'navy', qty: 3 }] }] });
    w.order({ status: 'SHIPPED', stamped: true, consumed: true, lines: [{ product: P, qty: 4, variants: [{ variant: 'navy', qty: 4 }] }] });
    expect((await owedOf(w, ['navy'])).get('navy')).toBe(9);
    expect((await owedOf(w, ['navy'], { warehouse: 'W1' })).get('navy')).toBe(2);
    expect((await owedOf(w, ['navy'], { warehouse: 'W2' })).get('navy')).toBe(3);
    expect((await owedOf(w, ['navy'], { warehouse: null })).get('navy')).toBe(4);
  });

  it('another company\'s pieces are never read — the same product, store and colour ids on purpose', async () => {
    const w = world();
    w.order({ company: FOREIGN, status: 'SHIPPED', stamped: true, consumed: true, lines: [{ product: P, qty: 6, variants: [{ variant: 'navy', qty: 6 }] }] });
    w.order({ company: FOREIGN, status: 'DELIVERED', stamped: true, consumed: true, lines: [{ product: P, qty: 8, variants: [{ variant: 'navy', qty: 8 }] }] });
    expect((await owedOf(w, ['navy'])).size).toBe(0);
    expect((await deliveredOfVariants(tx(memoryDb(w.t)), { companyId: CO, storeId: STORE, productId: P, variantIds: ['navy'] })).size).toBe(0);
    const theirs = await owedBackOfVariants(tx(memoryDb(w.t)), { companyId: FOREIGN, storeId: STORE, productId: P, variantIds: ['navy'] });
    expect(theirs.get('navy')).toBe(6);
  });
});

/* ───────────────────────────── Ⅲ · what a delivery took, by colour ───────────────────────────── */

describe('Ⅲ · «مسلَّم», by combination — and for the product it is the very number `deliveredUnitsByProduct` has always said', () => {
  const deliveredOf = async (w: ReturnType<typeof world>, ids: string[], extra: { warehouse?: string | null } = {}) =>
    deliveredOfVariants(tx(memoryDb(w.t)), { companyId: CO, storeId: STORE, productId: P, variantIds: ids, ...(extra.warehouse === undefined ? {} : { sourceWarehouseId: extra.warehouse }) });

  it('a delivered parcel the door did not settle is every piece of it, by colour', async () => {
    const w = world();
    w.order({ status: 'DELIVERED', stamped: true, consumed: true, lines: [{ product: P, qty: 4, free: 1, variants: [{ variant: 'navy', qty: 3 }, { variant: 'grey', qty: 1, free: 1 }] }] });
    expect([...(await deliveredOf(w, ['navy', 'grey']))].sort()).toEqual([['grey', 2], ['navy', 3]]);
  });

  it('a parcel the door settled is cut where the refused units end: the customer kept what comes AFTER the first pieces', async () => {
    const w = world();
    w.order({ status: 'PARTIALLY_DELIVERED', stamped: true, consumed: true, lines: [{ product: P, qty: 5, delivered: 3, variants: [{ variant: 'navy', qty: 3 }, { variant: 'grey', qty: 2 }] }] });
    // 2 refused (navy, navy); kept: navy 1 + grey 2 — exactly the complement of what is owed back
    expect([...(await deliveredOf(w, ['navy', 'grey']))].sort()).toEqual([['grey', 2], ['navy', 1]]);
    expect((await owedBackOfVariants(tx(memoryDb(w.t)), { companyId: CO, storeId: STORE, productId: P, variantIds: ['navy', 'grey'] })).get('navy')).toBe(2);
  });

  it('one parcel with a settled line and an unsettled one: each by its own rule, and the product says the sum', async () => {
    const w = world();
    w.order({
      status: 'PARTIALLY_DELIVERED',
      stamped: true,
      consumed: true,
      lines: [
        { product: P, qty: 5, delivered: 3, variants: [{ variant: 'navy', qty: 3 }, { variant: 'grey', qty: 2 }] },
        { product: P, qty: 2, variants: [{ variant: 'grey', qty: 2 }] },
      ],
    });
    expect([...(await deliveredOf(w, ['navy', 'grey']))].sort()).toEqual([['grey', 4], ['navy', 1]]);
    const total = await deliveredUnitsByProduct(tx(memoryDb(w.t)) as never, { companyId: CO, storeId: STORE, productIds: [P] });
    expect(total.get(P)).toBe(5);
  });

  it('a fully DELIVERED parcel took every piece, whether or not the door wrote `deliveredQty` — its pieces are ONE grouped statement, none of its lines or pieces is read row by row', async () => {
    const w = world();
    w.order({ status: 'DELIVERED', stamped: true, consumed: true, lines: [{ product: P, qty: 4, delivered: 4, variants: [{ variant: 'navy', qty: 3 }, { variant: 'grey', qty: 1 }] }] });
    w.order({ status: 'DELIVERED', stamped: true, consumed: true, lines: [{ product: P, qty: 2, variants: [{ variant: 'grey', qty: 2 }] }] });
    const spy: Spy = { statements: 0, wheres: [] };
    const got = await deliveredOfVariants(tx(memoryDb(w.t, spy)), { companyId: CO, storeId: STORE, productId: P, variantIds: ['navy', 'grey'] });
    expect([...got].sort()).toEqual([['grey', 3], ['navy', 3]]);
    // the grouped pieces, and the (empty) list of partly delivered lines the door settled: nothing more is read
    expect(spy.wheres.map((x) => `${x.table}.${x.op}`).sort()).toEqual(['orderItem.findMany', 'orderItemVariant.groupBy']);
  });

  it('if the door ever wrote a SMALLER `deliveredQty` on a DELIVERED parcel, the product (which follows it) says fewer than its colours — the gap is negative, never hidden', async () => {
    const w = world();
    w.shelf(P, 10);
    w.order({ status: 'DELIVERED', stamped: true, consumed: true, lines: [{ product: P, qty: 4, delivered: 3, variants: [{ variant: 'navy', qty: 4 }] }] });
    const whole = (await bucketsForProducts(tx(memoryDb(w.t)), { companyId: CO, storeId: STORE, productIds: [P], withDelivered: true })).get(P)!;
    expect(whole.delivered).toBe(3);
    const byColour = await combos(w, ['navy']);
    expect(byColour.get('navy')!.delivered).toBe(4);
    expect(unattributedBuckets(whole, byColour.values()).delivered).toBe(-1);
  });

  it('a parcel on its way (or coming back, or cancelled) has delivered nothing', async () => {
    const w = world();
    for (const status of ['SHIPPED', 'OUT_FOR_DELIVERY', 'FAILED_DELIVERY', 'RETURNED', 'RETURN_REQUESTED', 'CANCELLED', 'NOT_READY']) {
      w.order({ status, stamped: true, lines: [{ product: P, qty: 2, variants: [{ variant: 'navy', qty: 2 }] }] });
    }
    expect((await deliveredOf(w, ['navy'])).size).toBe(0);
  });

  it('a warehouse reads the deliveries that left from it', async () => {
    const w = world();
    w.order({ status: 'DELIVERED', stamped: true, consumed: true, warehouse: 'W1', lines: [{ product: P, qty: 2, variants: [{ variant: 'navy', qty: 2 }] }] });
    w.order({ status: 'DELIVERED', stamped: true, consumed: true, warehouse: 'W2', lines: [{ product: P, qty: 5, variants: [{ variant: 'navy', qty: 5 }] }] });
    w.order({ status: 'DELIVERED', stamped: true, consumed: true, lines: [{ product: P, qty: 7, variants: [{ variant: 'navy', qty: 7 }] }] });
    expect((await deliveredOf(w, ['navy'])).get('navy')).toBe(14);
    expect((await deliveredOf(w, ['navy'], { warehouse: 'W1' })).get('navy')).toBe(2);
    expect((await deliveredOf(w, ['navy'], { warehouse: null })).get('navy')).toBe(7);
    const forProducts = (warehouse?: string | null) =>
      deliveredUnitsByProduct(tx(memoryDb(w.t)) as never, { companyId: CO, storeId: STORE, productIds: [P], ...(warehouse === undefined ? {} : { sourceWarehouseId: warehouse }) });
    expect((await forProducts()).get(P)).toBe(14);
    expect((await forProducts('W2')).get(P)).toBe(5);
    expect((await forProducts(null)).get(P)).toBe(7);
  });

  it('«مسلَّم» is there only when asked for, and is never part of what the shop owns', async () => {
    const w = world();
    w.shelf(P, 30);
    w.order({ status: 'DELIVERED', stamped: true, consumed: true, lines: [{ product: P, qty: 6, variants: [{ variant: 'navy', qty: 6 }] }] });
    const asked = await product(w, 0, true);
    expect(asked.delivered).toBe(6);
    expect(asked.owned).toBe(30);
    const quiet = (await bucketsForProducts(tx(memoryDb(w.t)), { companyId: CO, storeId: STORE, productIds: [P] })).get(P)!;
    expect('delivered' in quiet).toBe(false);
    expect((await combos(w, ['navy'], { withDelivered: false })).get('navy')).not.toHaveProperty('delivered');
    expect((await combos(w, ['navy', 'grey'])).get('grey')!.delivered).toBe(0);
  });
});

/* ───────────────────────────── Ⅳ · the sum rule ───────────────────────────── */

describe('Ⅳ · the sum rule: Σ combinations + «غير موزّع» = the product, in every bucket', () => {
  /** A product whose every line says its colours: navy 60 + grey 40 = the 100 pieces in the batches. */
  function completeWorld() {
    const w = world();
    w.order({ status: 'SHIPPED', stamped: true, lines: [{ product: P, qty: 4, variants: [{ variant: 'navy', qty: 3 }, { variant: 'grey', qty: 1 }] }] });
    w.order({ status: 'RETURNED', stamped: true, lines: [{ product: P, qty: 2, variants: [{ variant: 'grey', qty: 2 }] }] });
    w.order({ lines: [{ product: P, qty: 3, variants: [{ variant: 'navy', qty: 1 }, { variant: 'grey', qty: 2 }] }] });
    w.order({ status: 'PARTIALLY_DELIVERED', stamped: true, consumed: true, lines: [{ product: P, qty: 5, delivered: 3, variants: [{ variant: 'navy', qty: 3 }, { variant: 'grey', qty: 2 }] }] });
    w.order({ status: 'DELIVERED', stamped: true, consumed: true, lines: [{ product: P, qty: 4, variants: [{ variant: 'navy', qty: 2 }, { variant: 'grey', qty: 2 }] }] });
    return w;
  }
  const withColours = async (w: ReturnType<typeof world>) => {
    const whole = await product(w, 100);
    const byColour = new Map<string, StockBuckets>();
    const read = await bucketsForVariants(tx(memoryDb(w.t)), {
      companyId: CO,
      productId: P,
      storeId: STORE,
      variants: [{ id: 'navy', onHand: 60 }, { id: 'grey', onHand: 40 }],
      withDelivered: true,
    });
    for (const [k, v] of read) byColour.set(k, v);
    return { whole, byColour };
  };

  it('every line says its colours → the colours add up to the product in every bucket, and the gap is zero', async () => {
    const { whole, byColour } = await withColours(completeWorld());
    expect(whole).toMatchObject({ free: 91, booked: 3, inWarehouse: 94, owned: 102, delivered: 7 });
    expect(whole.shipped).toEqual({ total: 8, withCourier: 4, returning: 2, owedBack: 2 });
    const navy = byColour.get('navy')!;
    const grey = byColour.get('grey')!;
    expect(navy).toMatchObject({ free: 56, booked: 1, delivered: 3, shipped: { withCourier: 3, returning: 0, owedBack: 2, total: 5 } });
    expect(grey).toMatchObject({ free: 35, booked: 2, delivered: 4, shipped: { withCourier: 1, returning: 2, owedBack: 0, total: 3 } });
    expect(unattributedBuckets(whole, byColour.values())).toEqual(bucketsOf({ onHand: 0, held: 0, delivered: 0 }));
  });

  it('a shipped line that names no colour shows up as exactly that gap: «غير موزّع» holds it, no colour does', async () => {
    const w = completeWorld();
    w.order({ status: 'SHIPPED', stamped: true, lines: [{ product: P, qty: 6 }] });
    const { whole, byColour } = await withColours(w);
    const gap = unattributedBuckets(whole, byColour.values());
    // 6 more pieces are the courier's and no colour knows it: they sit inside the colours' counts (100) but not in the product's «free»
    expect(gap).toEqual({ free: -6, booked: 0, shipped: { total: 6, withCourier: 6, returning: 0, owedBack: 0 }, inWarehouse: -6, owned: 0, delivered: 0 });
  });

  it('the colour counts may add up to more than the batches (the colour card typed save): the gap says so, as a negative «بالمستودع»', async () => {
    const w = completeWorld();
    const whole = await product(w, 90);
    const read = await combos(w, ['navy', 'grey'], { onHand: 50 });
    // 100 pieces on the colour card against 90 in the batches
    expect(unattributedBuckets(whole, read.values())).toMatchObject({ free: -10, inWarehouse: -10, owned: -10 });
  });

  it('a delivery with no colour on it is `delivered` at the product and the gap says how much', async () => {
    const w = completeWorld();
    w.order({ status: 'DELIVERED', stamped: true, consumed: true, lines: [{ product: P, qty: 5 }] });
    const { whole, byColour } = await withColours(w);
    expect(unattributedBuckets(whole, byColour.values()).delivered).toBe(5);
  });
});

/* ───────────────────────────── the number of statements ───────────────────────────── */

describe('the statements: a fixed number, however many combinations — never one per colour', () => {
  const count = async (n: number) => {
    const w = world();
    const ids = Array.from({ length: n }, (_, i) => `c${i}`);
    for (const id of ids) {
      w.order({ status: 'SHIPPED', stamped: true, lines: [{ product: P, qty: 1, variants: [{ variant: id, qty: 1 }] }] });
      w.order({ status: 'PARTIALLY_DELIVERED', stamped: true, consumed: true, lines: [{ product: P, qty: 2, delivered: 1, variants: [{ variant: id, qty: 2 }] }] });
    }
    const spy: Spy = { statements: 0, wheres: [] };
    const got = await combos(w, ids, { spy });
    expect(got.size).toBe(n);
    return spy.statements;
  };

  it('1 combination or 30: the same number', async () => {
    const one = await count(1);
    expect(await count(30)).toBe(one);
    // held (1) · shipped (2) · owed back: orders, ledger, pieces (3) · delivered: pieces grouped, settled lines, their pieces (3)
    expect(one).toBe(9);
  });

  it('no combination asked, nothing asked of the database', async () => {
    const spy: Spy = { statements: 0, wheres: [] };
    const db = tx(memoryDb(world().t, spy));
    expect((await bucketsForVariants(db, { companyId: CO, productId: P, storeId: STORE, variants: [] })).size).toBe(0);
    expect((await owedBackOfVariants(db, { companyId: CO, storeId: STORE, productId: P, variantIds: [] })).size).toBe(0);
    expect((await deliveredOfVariants(db, { companyId: CO, storeId: STORE, productId: P, variantIds: [] })).size).toBe(0);
    expect(spy.statements).toBe(0);
  });

  it('a very long list of returns is asked of the ledger in pieces, never in one `IN` of tens of thousands', async () => {
    const w = world();
    for (let i = 0; i < 2001; i++) w.order({ status: 'SHIPPED', stamped: true, consumed: true, lines: [{ product: P, qty: 1 }] });
    const spy: Spy = { statements: 0, wheres: [] };
    const owed = await bucketsForProducts(tx(memoryDb(w.t, spy)), { companyId: CO, storeId: STORE, productIds: [P] });
    expect(owed.get(P)!.shipped.owedBack).toBe(2001);
    const ledger = spy.wheres.filter((s) => s.table === 'inventoryMovement');
    expect(ledger.length).toBe(2);
    for (const s of ledger) expect(((s.where as { referenceId: { in: string[] } }).referenceId.in).length).toBeLessThanOrEqual(2000);
  });
});

/* ───────────────────────────── the source ───────────────────────────── */

describe('the readers say their scope out loud', () => {
  it('`storeId` is REQUIRED on every new reader — `null` means «the company\'s whole shelf», never «I forgot»', () => {
    const buckets = stripComments(readFileSync(join(process.cwd(), 'src/lib/stock-buckets.ts'), 'utf8'));
    expect(buckets).not.toMatch(/storeId\?:/);
    expect(buckets).toMatch(/storeId: string \| null;/);
    expect(stripComments(readFileSync(join(process.cwd(), 'src/lib/reservation.ts'), 'utf8'))).toMatch(
      /export async function shippedForProducts\(\s*tx: Tx,\s*p: \{ companyId: string; storeId: string \| null;/
    );
    expect(stripComments(readFileSync(join(process.cwd(), 'src/lib/product-variants.ts'), 'utf8'))).toMatch(
      /export async function shippedOfVariants\(\s*client: Tx,\s*p: \{ companyId: string; productId: string; variantIds: string\[\]; storeId: string \| null;/
    );
  });

  it('the combination readers write nothing and read no money', () => {
    const source = stripComments(readFileSync(join(process.cwd(), 'src/lib/stock-buckets.ts'), 'utf8'));
    expect(source).not.toMatch(/\.(create|createMany|update|updateMany|upsert|delete|deleteMany)\(/);
    expect(source).not.toMatch(/\$(queryRaw|executeRaw|transaction)/);
    expect(source).not.toMatch(/\bprice|unitCost|estimatedCostOfGoods|profit|commission|wallet|payout|expense/i);
  });
});

/* ───────────────────────────── Ⅴ · any world ───────────────────────────── */

describe('Ⅴ · for ANY world, every combination agrees with an oracle that counts the pieces one unit at a time', () => {
  const STATUSES = ['NOT_READY', 'READY_FOR_PICKUP', 'CANCELLED', ...SHIPPING_GONE];
  const COLOURS = ['A', 'B', 'C'] as const;
  const num = (r: unknown) => (r as number | null | undefined) ?? 0;

  interface Figures {
    held: number;
    withCourier: number;
    returning: number;
    owedBack: number;
    delivered: number;
  }
  const zero = (): Figures => ({ held: 0, withCourier: 0, returning: 0, owedBack: 0, delivered: 0 });

  /** The pieces of a line, one unit per element, in the order the rows were written (by `createdAt`) — no `splitPieces`, no `where`. */
  function units(t: ReturnType<typeof world>['t'], itemId: unknown): string[] {
    return t.orderItemVariant
      .filter((p) => p.orderItemId === itemId && p.variantId !== null)
      .sort((a, b) => (a.createdAt as Date).getTime() - (b.createdAt as Date).getTime())
      .flatMap((p) => Array.from({ length: num(p.quantity) + num(p.freeQuantity) }, () => p.variantId as string));
  }

  function oracle(t: ReturnType<typeof world>['t'], product: string, warehouse?: string | null): Map<string, Figures> {
    const out = new Map<string, Figures>(COLOURS.map((c) => [c, zero()]));
    for (const o of t.order) {
      if (o.storeId !== STORE) continue;
      if (warehouse !== undefined && (o.sourceWarehouseId ?? null) !== warehouse) continue;
      const trolley = t.shippingBatch.find((b) => b.id === o.shippingBatchId);
      const handed = handedToCourier({ shippingStatus: o.shippingStatus as string, shippedAt: o.shippedAt as Date | null, batchStatus: (trolley?.status as string) ?? null });
      const aliveHold = !['REJECTED', 'CANCELLED'].includes(o.confirmationStatus as string) && !['DELIVERED', 'CANCELLED'].includes(o.shippingStatus as string);
      const all = t.orderItem.filter((i) => i.orderId === o.id);
      const addOns = t.orderAddOn.filter((a) => a.orderId === o.id);
      const comingBack = (SHIPPING_GONE as readonly string[]).includes(o.shippingStatus as string) && o.shippingStatus !== 'DELIVERED';
      const noHold = [...all, ...addOns].every((x) => num(x.reservedQty) === 0);
      const receipt = t.returnReceipt.some((r) => r.orderId === o.id);
      const isDelivered = (DELIVERED_SHIPPING as readonly string[]).includes(o.shippingStatus as string);
      for (const item of all.filter((i) => i.productId === product)) {
        const pieces = units(t, item.id);
        if (aliveHold && num(item.reservedQty) > 0) {
          for (const c of pieces) {
            out.get(c)!.held++;
            if (!handed) continue;
            if ((RETURNED_SHIPPING as readonly string[]).includes(o.shippingStatus as string)) out.get(c)!.returning++;
            else out.get(c)!.withCourier++;
          }
        }
        const back = lineUnitsBack({ quantity: num(item.quantity), freeQuantity: num(item.freeQuantity), deliveredQty: item.deliveredQty as number | null });
        // a fully delivered parcel took every piece; only a partly delivered one the door settled has refused ones — its first `back` pieces
        if (isDelivered) for (const c of pieces.slice(o.shippingStatus === 'PARTIALLY_DELIVERED' && item.deliveredQty !== null ? back : 0)) out.get(c)!.delivered++;
        const sold = t.inventoryMovement.some((m) => m.referenceId === o.id && m.productId === product && m.type === 'SALE');
        if (comingBack && noHold && !receipt && sold) for (const c of pieces.slice(0, back)) out.get(c)!.owedBack++;
      }
    }
    return out;
  }

  it('300 random worlds, store-wide and per warehouse: each colour is the oracle\'s, and the colours never say more than the product', async () => {
    let seed = 13122026;
    const next = (max: number) => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed % max;
    };
    const pick = <T,>(xs: readonly T[]): T => xs[next(xs.length)];
    /** The colours of a line: whole (60%), short (20%) or none (20%) — and never MORE pieces than units. */
    const pieces = (qty: number, free: number): LineSpec['variants'] => {
      const mode = next(10);
      if (mode >= 8) return undefined;
      let left = mode >= 6 && qty + free > 1 ? qty + free - 1 - next(qty + free - 1) : qty + free;
      const rows: NonNullable<LineSpec['variants']> = [];
      while (left > 0) {
        const take = 1 + next(left);
        const gift = next(3) === 0 ? 1 : 0;
        rows.push({ variant: pick(COLOURS), qty: take - Math.min(gift, take), free: Math.min(gift, take) });
        left -= take;
      }
      return rows;
    };
    for (let n = 0; n < 300; n++) {
      const w = world();
      const trolleys = [w.trolley('READY'), w.trolley('SHIPPED'), w.trolley('CLOSED'), null, null];
      for (let i = 0; i < 4 + next(10); i++) {
        const status = pick(STATUSES);
        const consumed = status === 'DELIVERED' || next(3) === 0;
        const qty = 1 + next(6);
        const free = next(2);
        // what the doors write: a fully DELIVERED parcel says every unit (or nothing); the others may say any number
        const settled = status === 'DELIVERED' ? (next(2) === 0 ? null : qty + free) : consumed && next(2) === 0 ? next(qty + 1) : null;
        const line: LineSpec = { product: pick([P, P, 'other']), qty, free, delivered: settled, variants: pieces(qty, free) };
        w.order({
          status,
          confirmation: next(8) === 0 ? 'REJECTED' : 'CONFIRMED',
          stamped: next(3) === 0,
          trolley: pick(trolleys),
          warehouse: pick(['W1', 'W2', null]),
          receipt: next(6) === 0,
          consumed,
          lines: [line, ...(next(4) === 0 ? [{ product: P, qty: 1 + next(3), variants: pieces(1, 0) } as LineSpec] : [])],
          addOns: next(4) === 0 ? [{ product: P, qty: 1 + next(3) }] : [],
        });
      }
      // half the worlds store their rows the other way round: only an ORDER BY can tell which piece was written first
      if (n % 2 === 1) w.t.orderItemVariant.reverse();
      w.shelf(P, 1000);

      for (const warehouse of [undefined, 'W1', 'W2', null] as const) {
        const want = oracle(w.t, P, warehouse);
        const scope = warehouse === undefined ? {} : { sourceWarehouseId: warehouse };
        const got = await bucketsForVariants(tx(memoryDb(w.t)), {
          companyId: CO,
          productId: P,
          storeId: STORE,
          ...scope,
          variants: COLOURS.map((id) => ({ id, onHand: 1000 })),
          withDelivered: true,
        });
        for (const c of COLOURS) {
          const f = want.get(c)!;
          expect(got.get(c), `world ${n} ${String(warehouse)} ${c}`).toEqual(
            bucketsOf({ onHand: 1000, held: f.held, shipped: { withCourier: f.withCourier, returning: f.returning }, owedBack: f.owedBack, delivered: f.delivered })
          );
        }
        // the colours never say MORE than the product: a piece belongs to a line, and a line to the product
        const ask = { companyId: CO, storeId: STORE, productIds: [P], withDelivered: true };
        const whole = (
          await bucketsForProducts(tx(memoryDb(w.t)), warehouse === undefined ? ask : { ...ask, sourceWarehouseId: warehouse, onHandOf: new Map([[P, 1000]]) })
        ).get(P)!;
        const gap = unattributedBuckets(whole, got.values());
        const at = `world ${n} ${String(warehouse)}`;
        expect(gap.shipped.withCourier, at).toBeGreaterThanOrEqual(0);
        expect(gap.shipped.returning, at).toBeGreaterThanOrEqual(0);
        expect(gap.shipped.owedBack, at).toBeGreaterThanOrEqual(0);
        expect(gap.delivered, at).toBeGreaterThanOrEqual(0);
        // …and «مسلَّم» of the product is the number `deliveredUnitsByProduct` has always said, warehouse or not
        const sold = await deliveredUnitsByProduct(tx(memoryDb(w.t)) as never, { companyId: CO, storeId: STORE, productIds: [P], ...scope });
        expect(whole.delivered, at).toBe(sold.get(P) ?? 0);
      }
    }
  });
});
