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
  type PieceOfLine,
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
 * Where the rows themselves cannot say (one `createMany` stamps every piece of a line with the same `createdAt`, so the database's
 * order among them is anybody's), the reader attributes only what EVERY order agrees on and leaves the rest to «غير موزّع» — the
 * tests below check it against a brute-force oracle that tries every order.
 *
 *  Ⅰ the cut (`splitPieces`) and the gap (`unattributedBuckets`), pure — and the cut over rows that tie;
 *  Ⅱ what a consumed parcel owes back, by colour;
 *  Ⅲ what a delivery took, by colour — and for the product it is `deliveredUnitsByProduct`'s number less the partial parcels'
 *     unsettled lines, which are «راجع» only (BACKLOG STK-14, the coordinator's ruling of 13/12);
 *  Ⅳ the sum rule: Σ combinations + «غير موزّع» = the product, in every bucket;
 *  Ⅴ any world: the readers agree with an oracle written apart from `splitPieces` — it reads each line's rows in every order a tie
 *     allows (`guaranteed`, `cutInOrder`) and keeps only what all of them agree on.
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

/* ── the oracle for the rows that tie: try EVERY order the database could read them in ── */

/** Every ordering of a short list (a line has a handful of rows). */
function orderings<T>(xs: readonly T[]): T[][] {
  if (xs.length <= 1) return [[...xs]];
  return xs.flatMap((x, i) => orderings([...xs.slice(0, i), ...xs.slice(i + 1)]).map((rest) => [x, ...rest]));
}

/** The writer's rule, to the letter (`restoreVariants`): the rows in THIS order, the first `n` units are the front, a row is cut where `n` falls inside it. */
function cutInOrder(rows: readonly PieceOfLine[], n: number) {
  const front = new Map<string, number>();
  const rest = new Map<string, number>();
  let left = Math.max(0, n);
  for (const r of rows) {
    const units = Math.max(0, r.units);
    const back = Math.min(left, units);
    left -= back;
    front.set(r.variantId, (front.get(r.variantId) ?? 0) + back);
    rest.set(r.variantId, (rest.get(r.variantId) ?? 0) + units - back);
  }
  return { front, rest };
}

/**
 * What the writer does in EVERY order the tied rows could be read in, per colour: the least of it that is in front (came back)
 * and the least that is in the rest (was kept). The rows are in the order read; rows with one stamp are a tie group and are
 * tried in every order, groups stay in place, a row with no stamp is a group of its own.
 */
function guaranteed(rows: readonly PieceOfLine[], n: number) {
  const groups: PieceOfLine[][] = [];
  for (const r of rows) {
    const last = groups[groups.length - 1];
    if (last && r.at != null && last[0].at === r.at) last.push(r);
    else groups.push([r]);
  }
  const colours = [...new Set(rows.map((r) => r.variantId))];
  const front = new Map<string, number>();
  const rest = new Map<string, number>();
  let first = true;
  const walk = (i: number, soFar: PieceOfLine[]): void => {
    if (i === groups.length) {
      const cut = cutInOrder(soFar, n);
      for (const c of colours) {
        const f = cut.front.get(c) ?? 0;
        const r = cut.rest.get(c) ?? 0;
        front.set(c, first ? f : Math.min(front.get(c)!, f));
        rest.set(c, first ? r : Math.min(rest.get(c)!, r));
      }
      first = false;
      return;
    }
    for (const order of orderings(groups[i])) walk(i + 1, [...soFar, ...order]);
  };
  walk(0, []);
  for (const m of [front, rest]) for (const [k, v] of m) if (v === 0) m.delete(k);
  return { front, rest };
}

const entries = (m: Map<string, number>) => [...m].sort();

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
      // The negative row comes FIRST: it must not eat the budget of the rows after it (STK-17 ب).
      [{ variantId: 'C', units: -4 }, { variantId: 'A', units: 1 }, { variantId: 'B', units: 0 }, { variantId: 'A', units: 2 }],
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

/* ───────────────────────────── Ⅰ-b · rows that tie ───────────────────────────── */

describe('Ⅰ-b · rows stamped with one time have no order — the reader keeps to what every order agrees on, and leaves the rest to «غير موزّع»', () => {
  const at = 1_000;
  const two: PieceOfLine[] = [
    { variantId: 'navy', units: 3, at },
    { variantId: 'grey', units: 2, at },
  ];

  it('a cut INSIDE a tie group gives a colour only what no order can take away', () => {
    // 5 pieces, 2 back: the first two could both be navy, or both grey — no colour is certain to be in front; 1 navy is certain to stay
    const cut = splitPieces(two, 2);
    expect(entries(cut.front)).toEqual([]);
    expect(entries(cut.rest)).toEqual([['navy', 1]]);
    // 4 back of 5: only one piece stays, so at least 2 navy and 1 grey are back, and nothing is certain to stay
    const most = splitPieces(two, 4);
    expect(entries(most.front)).toEqual([['grey', 1], ['navy', 2]]);
    expect(entries(most.rest)).toEqual([]);
  });

  it('the order the rows are handed in does not matter inside a tie — only the stamps do', () => {
    const flipped = splitPieces([...two].reverse(), 2);
    expect(entries(flipped.front)).toEqual(entries(splitPieces(two, 2).front));
    expect(entries(flipped.rest)).toEqual(entries(splitPieces(two, 2).rest));
  });

  it('a cut over the whole group, or over none of it, is exact — a tie matters only where the cut falls; one colour has nothing to guess', () => {
    expect(entries(splitPieces(two, 5).front)).toEqual([['grey', 2], ['navy', 3]]);
    expect(entries(splitPieces(two, 0).rest)).toEqual([['grey', 2], ['navy', 3]]);
    expect(entries(splitPieces([{ variantId: 'navy', units: 5, at }], 2).front)).toEqual([['navy', 2]]);
    expect(entries(splitPieces([{ variantId: 'navy', units: 5, at }], 2).rest)).toEqual([['navy', 3]]);
  });

  it('groups keep their place: a row stamped earlier is in front of a tie group whatever that group holds', () => {
    // t1: 1 navy · t2 (tied): 2 grey + 2 navy. 2 back = the t1 navy, then ONE of the four tied pieces — which one, nobody can say
    const rows: PieceOfLine[] = [
      { variantId: 'navy', units: 1, at: 1 },
      { variantId: 'grey', units: 2, at: 2 },
      { variantId: 'navy', units: 2, at: 2 },
    ];
    const cut = splitPieces(rows, 2);
    expect(entries(cut.front)).toEqual([['navy', 1]]);
    expect(entries(cut.rest)).toEqual([['grey', 1], ['navy', 1]]);
  });

  it('a row with no stamp is a group of its own and the order it is handed in is its order (what the readers did before the stamps were read)', () => {
    const rows: PieceOfLine[] = [{ variantId: 'navy', units: 3 }, { variantId: 'grey', units: 2, at: null }];
    expect(entries(splitPieces(rows, 2).front)).toEqual([['navy', 2]]);
    expect(entries(splitPieces(rows, 4).front)).toEqual([['grey', 1], ['navy', 3]]);
  });

  it('for ANY rows and ANY cut it is EXACTLY what every order of every tie group agrees on — brute force over all of them', () => {
    let seed = 20261213;
    const next = (max: number) => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed % max;
    };
    const colours = ['A', 'B', 'C'];
    for (let i = 0; i < 400; i++) {
      let stamp = 1;
      const rows: PieceOfLine[] = Array.from({ length: 1 + next(6) }, () => {
        if (next(3) === 0) stamp++;
        return { variantId: colours[next(3)], units: next(5), at: next(8) === 0 ? null : stamp };
      });
      const total = rows.reduce((a, r) => a + r.units, 0);
      const n = next(total + 4) - 1;
      const got = splitPieces(rows, n);
      const want = guaranteed(rows, n);
      const at = `${JSON.stringify(rows)} n=${n}`;
      expect(entries(got.front), at).toEqual(entries(want.front));
      expect(entries(got.rest), at).toEqual(entries(want.rest));
      // …and so it never says more than the line has, nor more than was cut
      const sum = (m: Map<string, number>) => [...m.values()].reduce((a, b) => a + b, 0);
      expect(sum(got.front) + sum(got.rest), at).toBeLessThanOrEqual(total);
      expect(sum(got.front), at).toBeLessThanOrEqual(Math.max(0, n));
    }
  });

  it('with every row stamped apart there is nothing to guess: the cut is the sequential one, unit for unit', () => {
    for (let n = -1; n <= 8; n++) {
      const rows: PieceOfLine[] = [
        { variantId: 'A', units: 2, at: 1 },
        { variantId: 'B', units: 3, at: 2 },
        { variantId: 'A', units: 1, at: 3 },
      ];
      const got = splitPieces(rows, n);
      const want = cutInOrder(rows, n);
      for (const c of ['A', 'B']) {
        expect(got.front.get(c) ?? 0).toBe(want.front.get(c) ?? 0);
        expect(got.rest.get(c) ?? 0).toBe(want.rest.get(c) ?? 0);
      }
    }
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

describe('Ⅲ · «مسلَّم», by combination — and for the product it is the sold count less the partial parcels\' unsettled lines (STK-14)', () => {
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

  it('one parcel with a settled line and an unsettled one: the settled line by what the customer kept, the unsettled one is «راجع» only (STK-14) — and the product says the sum', async () => {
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
    // the settled line kept navy 1 + grey 2; the unsettled line (grey 2) has no kept unit on record — it is all «راجع»
    expect([...(await deliveredOf(w, ['navy', 'grey']))].sort()).toEqual([['grey', 2], ['navy', 1]]);
    const owed = await owedBackOfVariants(tx(memoryDb(w.t)), { companyId: CO, storeId: STORE, productId: P, variantIds: ['navy', 'grey'] });
    expect([...owed].sort()).toEqual([['grey', 2], ['navy', 2]]);
    // the product: the same three kept units — never the sold count's 5, which counts the unsettled line too
    expect((await product(w, 0, true)).delivered).toBe(3);
    // …and the sold count of the other screens keeps its own rule, untouched
    const total = await deliveredUnitsByProduct(tx(memoryDb(w.t)) as never, { companyId: CO, storeId: STORE, productIds: [P] });
    expect(total.get(P)).toBe(5);
  });

  it('asked for some colours, the answer holds only those colours — whatever else the lines carry (settled, unsettled or delivered)', async () => {
    const w = world();
    w.order({ status: 'DELIVERED', stamped: true, consumed: true, lines: [{ product: P, qty: 4, variants: [{ variant: 'navy', qty: 3 }, { variant: 'grey', qty: 1 }] }] });
    w.order({ status: 'PARTIALLY_DELIVERED', stamped: true, consumed: true, lines: [{ product: P, qty: 5, delivered: 3, variants: [{ variant: 'navy', qty: 3 }, { variant: 'grey', qty: 2 }] }] });
    w.order({ status: 'PARTIALLY_DELIVERED', stamped: true, consumed: true, lines: [{ product: P, qty: 2, variants: [{ variant: 'grey', qty: 1 }, { variant: 'navy', qty: 1 }] }] });
    expect([...(await deliveredOf(w, ['navy']))].map(([id]) => id)).toEqual(['navy']);
    expect([...(await deliveredOf(w, ['grey']))].map(([id]) => id)).toEqual(['grey']);
    // …and what they say is what the whole question says of them: navy 3 + 1, grey 1 + 2 (the unsettled line has none kept)
    expect([...(await deliveredOf(w, ['navy', 'grey']))].sort()).toEqual([['grey', 3], ['navy', 4]]);
  });

  it('a fully DELIVERED parcel took every piece, whether or not the door wrote `deliveredQty` — its pieces are ONE grouped statement, none of its lines or pieces is read row by row', async () => {
    const w = world();
    w.order({ status: 'DELIVERED', stamped: true, consumed: true, lines: [{ product: P, qty: 4, delivered: 4, variants: [{ variant: 'navy', qty: 3 }, { variant: 'grey', qty: 1 }] }] });
    w.order({ status: 'DELIVERED', stamped: true, consumed: true, lines: [{ product: P, qty: 2, variants: [{ variant: 'grey', qty: 2 }] }] });
    const spy: Spy = { statements: 0, wheres: [] };
    const got = await deliveredOfVariants(tx(memoryDb(w.t, spy)), { companyId: CO, storeId: STORE, productId: P, variantIds: ['navy', 'grey'] });
    expect([...got].sort()).toEqual([['grey', 3], ['navy', 3]]);
    // the grouped pieces, and the (empty) list of partly delivered lines: nothing more is read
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

/* ───────────────────────────── Ⅵ · a line whose pieces tie, through the readers ───────────────────────────── */

describe('Ⅵ · a line whose pieces carry ONE stamp (what `writeLineVariants` writes) — through the readers', () => {
  const tiedLine = (extra: Partial<LineSpec> = {}): LineSpec => ({
    product: P,
    qty: 5,
    delivered: 3,
    tied: true,
    variants: [{ variant: 'navy', qty: 3 }, { variant: 'grey', qty: 2 }],
    ...extra,
  });

  it('«راجع» and «مسلَّم» attribute only what no order can change; the rest of the line is «غير موزّع» and nothing is lost', async () => {
    const w = world();
    // 5 left (3 navy, 2 grey in one `createMany`), the customer kept 3 → 2 come back. Which two? The rows cannot say.
    w.order({ status: 'PARTIALLY_DELIVERED', stamped: true, consumed: true, lines: [tiedLine()] });
    const whole = await product(w, 20);
    const read = await combos(w, ['navy', 'grey'], { onHand: 10 });
    // surely kept: 1 navy (3 navy, at most 2 of them refused). Surely refused: nothing.
    expect(read.get('navy')).toMatchObject({ delivered: 1, shipped: { owedBack: 0 } });
    expect(read.get('grey')).toMatchObject({ delivered: 0, shipped: { owedBack: 0 } });
    const gap = unattributedBuckets(whole, read.values());
    expect(gap.shipped.owedBack).toBe(2);
    expect(gap.delivered).toBe(2);
    // the line's 5 pieces: 1 has a colour, 4 are the product's own — 2 that came back and 2 that were kept
    expect(gap.shipped.owedBack + (gap.delivered ?? 0) + (read.get('navy')!.delivered ?? 0) + (read.get('grey')!.delivered ?? 0)).toBe(5);
  });

  it('the answer leans on neither the table\'s physical order nor the random ids — only on the stamps', async () => {
    const w = world();
    w.order({ status: 'PARTIALLY_DELIVERED', stamped: true, consumed: true, lines: [tiedLine()] });
    const first = await combos(w, ['navy', 'grey']);
    w.t.orderItemVariant.reverse();
    w.t.orderItemVariant.forEach((r, i) => (r.id = `zz-${9 - i}`));
    expect(await combos(w, ['navy', 'grey'])).toEqual(first);
  });

  it('the reader never claims what the real writer might not do: every way the rows could come back is within what it says', async () => {
    const w = world();
    w.order({ status: 'PARTIALLY_DELIVERED', stamped: true, consumed: true, lines: [tiedLine()] });
    const read = await combos(w, ['navy', 'grey']);
    for (const order of [['navy', 'grey'], ['grey', 'navy']]) {
      const rows = order.map((variantId) => ({ variantId, units: variantId === 'navy' ? 3 : 2, at: 1 }));
      const cut = cutInOrder(rows, 2);
      for (const c of ['navy', 'grey']) {
        expect(read.get(c)!.shipped.owedBack).toBeLessThanOrEqual(cut.front.get(c) ?? 0);
        expect(read.get(c)!.delivered).toBeLessThanOrEqual(cut.rest.get(c) ?? 0);
      }
    }
  });

  it('a tie matters only where the cut falls: a parcel wholly back, wholly kept, or of one colour is exact', async () => {
    const w = world();
    // wholly back (the delivery was undone): navy 3 + grey 2
    w.order({ status: 'SHIPPED', stamped: true, consumed: true, lines: [tiedLine({ delivered: null })] });
    // wholly kept (the door settled every unit): navy 1 + grey 3
    w.order({ status: 'PARTIALLY_DELIVERED', stamped: true, consumed: true, lines: [tiedLine({ qty: 4, delivered: 4, variants: [{ variant: 'navy', qty: 1 }, { variant: 'grey', qty: 3 }] })] });
    // one colour: 3 of the 4 came back, 1 was kept
    w.order({ status: 'PARTIALLY_DELIVERED', stamped: true, consumed: true, lines: [tiedLine({ qty: 4, delivered: 1, variants: [{ variant: 'navy', qty: 4 }] })] });
    const got = await combos(w, ['navy', 'grey']);
    expect(got.get('navy')).toMatchObject({ delivered: 2, shipped: { owedBack: 6 } });
    expect(got.get('grey')).toMatchObject({ delivered: 3, shipped: { owedBack: 2 } });
  });
});

/* ───────────────────────────── Ⅶ · every condition of «راجع» and «مسلَّم» is load-bearing ───────────────────────────── */

describe('Ⅶ · each condition that makes a parcel count is checked on its own — drop any one and a parcel that must not count does', () => {
  const OTHER = 'prod-other';
  const wholeAt = async (w: ReturnType<typeof world>, store: string | null, productIds: string[] = [P]) =>
    bucketsForProducts(tx(memoryDb(w.t)), { companyId: CO, storeId: store, productIds, withDelivered: true });
  const coloursAt = async (w: ReturnType<typeof world>, store: string | null) =>
    bucketsForVariants(tx(memoryDb(w.t)), { companyId: CO, productId: P, storeId: store, variants: [{ id: 'navy', onHand: 0 }], withDelivered: true });

  it('another store of the same company: its parcel coming back is not owed here and its delivery is not «مسلَّم» here — the company-wide question sees both', async () => {
    const w = world();
    w.order({ store: 'store-2', status: 'SHIPPED', stamped: true, consumed: true, lines: [{ product: P, qty: 4, variants: [{ variant: 'navy', qty: 4 }] }] });
    w.order({ store: 'store-2', status: 'DELIVERED', stamped: true, consumed: true, lines: [{ product: P, qty: 6, variants: [{ variant: 'navy', qty: 6 }] }] });
    const here = (await wholeAt(w, STORE)).get(P)!;
    expect(here.shipped.owedBack).toBe(0);
    expect(here.delivered).toBe(0);
    const navyHere = (await coloursAt(w, STORE)).get('navy')!;
    expect(navyHere.shipped.owedBack).toBe(0);
    expect(navyHere.delivered).toBe(0);
    // the same rows, asked for the whole company: not an empty world
    const everywhere = (await wholeAt(w, null)).get(P)!;
    expect(everywhere.shipped.owedBack).toBe(4);
    expect(everywhere.delivered).toBe(6);
    const navyEverywhere = (await coloursAt(w, null)).get('navy')!;
    expect(navyEverywhere.shipped.owedBack).toBe(4);
    expect(navyEverywhere.delivered).toBe(6);
  });

  it('a parcel that still HOLDS a unit is the courier\'s «مشحون» held, never also «راجع من طرد مستهلَك» — a line, or an add-on', async () => {
    const w = world();
    w.order({ status: 'SHIPPED', stamped: true, consumed: true, lines: [{ product: P, qty: 3, held: 3, variants: [{ variant: 'navy', qty: 3 }] }] });
    // …and a parcel whose LINES hold nothing but whose add-on still does
    w.order({ status: 'SHIPPED', stamped: true, consumed: true, lines: [{ product: P, qty: 2, held: 0, variants: [{ variant: 'navy', qty: 2 }] }], addOns: [{ product: P, qty: 1, held: 1 }] });
    const whole = (await wholeAt(w, STORE)).get(P)!;
    // 3 held by the first line + 1 by the add-on (which has no colour): the second order's lines hold nothing, yet they are not owed back
    expect(whole.shipped).toMatchObject({ withCourier: 4, owedBack: 0 });
    const navy = (await coloursAt(w, STORE)).get('navy')!;
    expect(navy.shipped).toMatchObject({ withCourier: 3, owedBack: 0 });
  });

  it('a ledger line that is not a SALE does not make a parcel «consumed»', async () => {
    const w = world();
    const id = w.order({ status: 'SHIPPED', stamped: true, lines: [{ product: P, qty: 2, held: 0, variants: [{ variant: 'navy', qty: 2 }] }] });
    for (const type of ['RETURN', 'ADJUSTMENT', 'TRANSFER_OUT']) {
      w.t.inventoryMovement.push({ id: `mv-${type}`, companyId: CO, productId: P, type, referenceId: id, quantity: -2 });
    }
    expect((await wholeAt(w, STORE)).get(P)!.shipped.owedBack).toBe(0);
    expect((await coloursAt(w, STORE)).get('navy')!.shipped.owedBack).toBe(0);
  });

  it('«consumed» is asked per PRODUCT: a SALE of the order\'s other product does not consume this one', async () => {
    const w = world();
    const id = w.order({
      status: 'SHIPPED',
      stamped: true,
      lines: [
        { product: P, qty: 2, held: 0, variants: [{ variant: 'navy', qty: 2 }] },
        { product: OTHER, qty: 3, held: 0 },
      ],
    });
    w.t.inventoryMovement.push({ id: 'mv-other', companyId: CO, productId: OTHER, type: 'SALE', referenceId: id, quantity: -3 });
    const both = await wholeAt(w, STORE, [P, OTHER]);
    expect(both.get(OTHER)!.shipped.owedBack).toBe(3);
    expect(both.get(P)!.shipped.owedBack).toBe(0);
    expect((await coloursAt(w, STORE)).get('navy')!.shipped.owedBack).toBe(0);
  });

  it('the odd parcel is counted ONCE, as the coordinator ruled (BACKLOG STK-14): PARTIALLY_DELIVERED with no `deliveredQty` is «راجع» only — never also «مسلَّم»', async () => {
    const w = world();
    w.shelf(P, 10);
    w.order({ status: 'PARTIALLY_DELIVERED', stamped: true, consumed: true, lines: [{ product: P, qty: 4, variants: [{ variant: 'navy', qty: 3 }, { variant: 'grey', qty: 1 }] }] });
    const whole = (await wholeAt(w, STORE)).get(P)!;
    expect(whole.shipped.owedBack).toBe(4);
    expect(whole.delivered).toBe(0);
    expect(whole.owned).toBe(14);
    const read = await combos(w, ['navy', 'grey'], { onHand: 5 });
    expect(read.get('navy')).toMatchObject({ delivered: 0, shipped: { owedBack: 3 } });
    expect(read.get('grey')).toMatchObject({ delivered: 0, shipped: { owedBack: 1 } });
    // the colours and the product agree: nothing is left over in «غير موزّع»
    expect(unattributedBuckets(whole, read.values()).delivered).toBe(0);
    // the sold count of the other screens (RV87) is not this reader's to change: it still says 4
    const sold = await deliveredUnitsByProduct(tx(memoryDb(w.t)) as never, { companyId: CO, storeId: STORE, productIds: [P] });
    expect(sold.get(P)).toBe(4);
  });

  it('…and only the odd parcel: a DELIVERED parcel with no `deliveredQty` is every unit «مسلَّم» as always, and a settled partial parcel is what the customer kept', async () => {
    const w = world();
    w.shelf(P, 10);
    w.order({ status: 'DELIVERED', stamped: true, consumed: true, lines: [{ product: P, qty: 3, variants: [{ variant: 'navy', qty: 3 }] }] });
    w.order({ status: 'PARTIALLY_DELIVERED', stamped: true, consumed: true, lines: [{ product: P, qty: 5, delivered: 2, variants: [{ variant: 'grey', qty: 5 }] }] });
    w.order({ status: 'PARTIALLY_DELIVERED', stamped: true, consumed: true, lines: [{ product: P, qty: 2, variants: [{ variant: 'navy', qty: 2 }] }] });
    const whole = (await wholeAt(w, STORE)).get(P)!;
    expect(whole.delivered).toBe(3 + 2);
    expect(whole.shipped.owedBack).toBe(3 + 2);
    const read = await combos(w, ['navy', 'grey'], { onHand: 5 });
    expect(read.get('navy')).toMatchObject({ delivered: 3, shipped: { owedBack: 2 } });
    expect(read.get('grey')).toMatchObject({ delivered: 2, shipped: { owedBack: 3 } });
  });

  it('the odd parcel the desk already counted: the units are on the shelf again, so it is not «راجع» any more — and still not «مسلَّم»', async () => {
    const w = world();
    w.shelf(P, 10);
    w.order({ status: 'PARTIALLY_DELIVERED', stamped: true, consumed: true, receipt: true, lines: [{ product: P, qty: 4, variants: [{ variant: 'navy', qty: 4 }] }] });
    const whole = (await wholeAt(w, STORE)).get(P)!;
    expect(whole.shipped.owedBack).toBe(0);
    expect(whole.delivered).toBe(0);
    expect(whole.owned).toBe(10);
    expect((await combos(w, ['navy'], { onHand: 4 })).get('navy')).toMatchObject({ delivered: 0, shipped: { owedBack: 0 } });
  });

  it('the odd parcel belongs to its own warehouse and its own store, like every other figure', async () => {
    const w = world();
    w.shelf(P, 10);
    w.order({ status: 'PARTIALLY_DELIVERED', stamped: true, consumed: true, warehouse: 'W1', lines: [{ product: P, qty: 4, variants: [{ variant: 'navy', qty: 4 }] }] });
    w.order({ status: 'DELIVERED', stamped: true, consumed: true, warehouse: 'W2', lines: [{ product: P, qty: 6, variants: [{ variant: 'navy', qty: 6 }] }] });
    const at = async (sourceWarehouseId: string | null | undefined, store: string | null = STORE) => {
      const ask = { companyId: CO, storeId: store, productIds: [P], withDelivered: true };
      return (await bucketsForProducts(tx(memoryDb(w.t)), sourceWarehouseId === undefined ? ask : { ...ask, sourceWarehouseId, onHandOf: new Map([[P, 0]]) })).get(P)!.delivered;
    };
    expect(await at(undefined)).toBe(6);
    expect(await at('W1')).toBe(0);
    expect(await at('W2')).toBe(6);
    expect(await at(null)).toBe(0);
    expect(await at(undefined, 'another-store')).toBe(0);
  });

  it('every statement says its company — also inside the relations it filters by (so the index can use it)', async () => {
    const w = world();
    w.order({ status: 'SHIPPED', stamped: true, consumed: true, lines: [{ product: P, qty: 2, variants: [{ variant: 'navy', qty: 2 }] }] });
    w.order({ status: 'PARTIALLY_DELIVERED', stamped: true, consumed: true, lines: [{ product: P, qty: 3, delivered: 1, variants: [{ variant: 'navy', qty: 3 }] }] });
    const spy: Spy = { statements: 0, wheres: [] };
    await combos(w, ['navy'], { spy });
    for (const s of spy.wheres) expect(JSON.stringify(s.where), `${s.table}.${s.op}`).toContain(`"companyId":"${CO}"`);
    const orders = spy.wheres.find((s) => s.table === 'order' && JSON.stringify(s.where).includes('"returnReceipt"'))!;
    const where = orders.where as { items: { none: Record<string, unknown> }; addOns: { none: Record<string, unknown> } };
    expect(where.items.none.companyId).toBe(CO);
    expect(where.addOns.none.companyId).toBe(CO);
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
    // held (1) · shipped (2) · owed back: orders, ledger, pieces (3) · delivered: pieces grouped, the partial parcels' lines, their pieces (3)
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

  /** The rows of a line in the order the database reads them (`createdAt`), each with its stamp — no `splitPieces`, no `where`. */
  function rowsOf(t: ReturnType<typeof world>['t'], itemId: unknown): PieceOfLine[] {
    return t.orderItemVariant
      .filter((p) => p.orderItemId === itemId && p.variantId !== null)
      .sort((a, b) => (a.createdAt as Date).getTime() - (b.createdAt as Date).getTime())
      .map((p) => ({ variantId: p.variantId as string, units: num(p.quantity) + num(p.freeQuantity), at: (p.createdAt as Date).getTime() }));
  }

  /** `cuts` remembers the brute force of a line (it does not depend on the warehouse asked about). */
  function oracle(t: ReturnType<typeof world>['t'], product: string, warehouse: string | null | undefined, cuts: Map<string, ReturnType<typeof guaranteed>>): Map<string, Figures> {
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
        const rows = rowsOf(t, item.id);
        const total = new Map<string, number>();
        for (const r of rows) total.set(r.variantId, (total.get(r.variantId) ?? 0) + r.units);
        if (aliveHold && num(item.reservedQty) > 0) {
          for (const [c, u] of total) {
            out.get(c)!.held += u;
            if (!handed) continue;
            if ((RETURNED_SHIPPING as readonly string[]).includes(o.shippingStatus as string)) out.get(c)!.returning += u;
            else out.get(c)!.withCourier += u;
          }
        }
        const back = lineUnitsBack({ quantity: num(item.quantity), freeQuantity: num(item.freeQuantity), deliveredQty: item.deliveredQty as number | null });
        const key = `${String(item.id)}|${back}`;
        if (!cuts.has(key)) cuts.set(key, guaranteed(rows, back));
        const cut = cuts.get(key)!;
        // a fully delivered parcel took every piece; a partly delivered one has refused ones (all of them, if the door never settled it) — what is SURELY kept is in the rest
        // (an unsettled line has `back` = the whole line, so its rest is empty: it is «راجع» only — STK-14)
        if (isDelivered) for (const [c, u] of o.shippingStatus === 'PARTIALLY_DELIVERED' ? cut.rest : total) out.get(c)!.delivered += u;
        const sold = t.inventoryMovement.some((m) => m.referenceId === o.id && m.productId === product && m.type === 'SALE');
        // what is SURELY back is in the front, whatever order the tied rows are read in
        if (comingBack && noHold && !receipt && sold) for (const [c, u] of cut.front) out.get(c)!.owedBack += u;
      }
    }
    return out;
  }

  it('300 random worlds (a third of the lines tied), store-wide and per warehouse: each colour is the oracle\'s, and the colours never say more than the product', async () => {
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
        const variants = pieces(qty, free);
        // a third of the lines are written the way `writeLineVariants` does: one stamp for every row (few rows, so every order can be tried)
        const line: LineSpec = { product: pick([P, P, 'other']), qty, free, delivered: settled, variants, tied: (variants?.length ?? 0) <= 5 && next(3) === 0 };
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

      const cuts = new Map<string, ReturnType<typeof guaranteed>>();
      for (const warehouse of [undefined, 'W1', 'W2', null] as const) {
        const want = oracle(w.t, P, warehouse, cuts);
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
        // …and «مسلَّم» of the product is the number `deliveredUnitsByProduct` has always said, warehouse or not, less the units of the
        // partial parcels' unsettled lines (counted «راجع» only — STK-14), summed here straight from the rows
        const sold = await deliveredUnitsByProduct(tx(memoryDb(w.t)) as never, { companyId: CO, storeId: STORE, productIds: [P], ...scope });
        let unsettled = 0;
        for (const o of w.t.order) {
          if (o.storeId !== STORE || o.shippingStatus !== 'PARTIALLY_DELIVERED') continue;
          if (warehouse !== undefined && (o.sourceWarehouseId ?? null) !== warehouse) continue;
          for (const i of w.t.orderItem) if (i.orderId === o.id && i.productId === P && i.deliveredQty === null) unsettled += num(i.quantity) + num(i.freeQuantity);
        }
        expect(whole.delivered, at).toBe((sold.get(P) ?? 0) - unsettled);
      }
    }
  });
});
