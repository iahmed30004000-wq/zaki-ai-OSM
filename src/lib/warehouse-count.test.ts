import { describe, expect, it } from 'vitest';
import { COUNT_MATCHES_AR, differenceWaitsAr, expectedInWarehouse, offShelfHoldingWhere, offTheShelfOrHandedWhere, quickCountVerdict } from './warehouse-count';
import { offTheShelfWhere } from './order-state';
import { repoFile, stripComments } from './guard-source';

/**
 * THE QUICK COUNT OF ONE WAREHOUSE — what a person standing in it should find (the warehouse plan, W2b; the owner's
 * decision 4, 20/11): the count is what is PHYSICALLY there.
 *
 *   expected = Σ remaining of the product's rows in that warehouse (never the road, never another store)
 *            − units of this store's orders that LEFT that warehouse with the courier (a waybill exists, or past it) and are
 *              still held (not delivered, not received back, not cancelled)
 *
 * A confirmed order still on the shelf (no waybill) is COUNTED: its units are in the rows and nothing takes them off.
 * The database below applies the `where` it is handed, nested relations included; the figures expected are written here
 * by hand from the rows, never through the function under test.
 */

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- an in-memory row; every field is read by name
type Row = Record<string, any>;

function scalar(v: unknown, c: unknown): boolean {
  if (c === null) return v === null || v === undefined;
  if (c && typeof c === 'object' && !Array.isArray(c) && !(c instanceof Date)) {
    const o = c as Row;
    if ('in' in o && !(o.in as unknown[]).includes(v)) return false;
    if ('notIn' in o && (o.notIn as unknown[]).includes(v)) return false;
    if ('not' in o && (o.not === null ? v === null || v === undefined : v === o.not)) return false;
    if ('gt' in o && !((v as number) > o.gt)) return false;
    return true;
  }
  return v === c;
}

function fakeDb(data: Record<string, Row[]>) {
  const matches = (r: Row, w: Row = {}): boolean =>
    Object.entries(w).every(([k, c]) => {
      if (c === undefined) return true;
      if (k === 'OR') return (c as Row[]).some((x) => matches(r, x));
      if (k === 'AND') return (c as Row[]).every((x) => matches(r, x));
      if (k === 'order') {
        const o = data.order.find((x) => x.id === r.orderId);
        return !!o && matches(o, c as Row);
      }
      // 13/12: the batch the order rides (`handedToCourierWhere`); an order with no `shippingBatchId` rides none.
      if (k === 'shippingBatch') {
        const b = (data.shippingBatch ?? []).find((x) => x.id === r.shippingBatchId);
        const is = (c as Row).is;
        return is === null ? !b : !!b && matches(b, is as Row);
      }
      return scalar(r[k], c);
    });
  const t = (name: string) => ({
    aggregate: async ({ where, _sum }: Row) => {
      const hit = (data[name] ?? []).filter((x) => matches(x, where));
      return { _sum: Object.fromEntries(Object.keys(_sum).map((k) => [k, hit.length ? hit.reduce((s, r) => s + r[k], 0) : null])) };
    },
  });
  return { productionBatch: t('productionBatch'), orderItem: t('orderItem'), orderAddOn: t('orderAddOn') } as never;
}

const C = 'c1';
const S = 's1';
const P = 'p1';
const W = 'w1';

const batch = (remaining: number, extra: Row = {}): Row => ({ companyId: C, storeId: S, productId: P, warehouseId: W, inTransitTransferId: null, quantityRemaining: remaining, ...extra });
let n = 0;
function order(state: Row, units: number, extra: { addOn?: number; productId?: string } = {}) {
  const id = `o${++n}`;
  const o = { id, companyId: C, storeId: S, sourceWarehouseId: W, confirmationStatus: 'CONFIRMED', shippingStatus: 'PENDING', shippedAt: null, labelPrintedAt: null, ...state };
  const items = [{ orderId: id, companyId: C, productId: extra.productId ?? P, reservedQty: units }];
  const addOns = extra.addOn ? [{ orderId: id, companyId: C, productId: P, reservedQty: extra.addOn }] : [];
  return { o, items, addOns };
}

function world(batches: Row[], orders: ReturnType<typeof order>[]) {
  return fakeDb({
    productionBatch: batches,
    order: orders.map((x) => x.o),
    orderItem: orders.flatMap((x) => x.items),
    orderAddOn: orders.flatMap((x) => x.addOns),
  });
}

const ask = (db: never) => expectedInWarehouse(db, { companyId: C, storeId: S, productId: P, warehouseId: W });

describe('what a person standing in the warehouse should find', () => {
  it('a confirmed order still on the shelf (no waybill) IS counted; a parcel that left with the courier is NOT', async () => {
    const onShelf = order({}, 3);
    const labelled = order({ labelPrintedAt: new Date('2026-11-01') }, 2);
    const pickupLabelled = order({ shippingStatus: 'READY_FOR_PICKUP', labelPrintedAt: new Date('2026-11-01') }, 1, { addOn: 1 });
    const shipped = order({ shippingStatus: 'SHIPPED', shippedAt: new Date('2026-11-02') }, 4);
    const back = order({ shippingStatus: 'RETURNED', shippedAt: new Date('2026-11-02') }, 5);
    const facts = await ask(world([batch(20), batch(7)], [onShelf, labelled, pickupLabelled, shipped, back]));
    // 27 on the book; with the courier: 2 (waybill) + 1 + 1 add-on (waybill, waiting for pickup) + 4 (shipped) + 5 (returned, not yet received).
    expect(facts).toEqual({ book: 27, withCourier: 13, expected: 14 });
  });

  // The owner, 29/11: an order leaves the shelf the moment its waybill is printed. A parcel that joined a shipment is
  // READY_FOR_PICKUP before any paper exists, and its units are still on the keeper's shelf.
  it('«جاهز للاستلام» with NO waybill is still on the shelf — its lines and add-ons are counted', async () => {
    const pickupNoLabel = order({ shippingStatus: 'READY_FOR_PICKUP' }, 3, { addOn: 2 });
    expect(await ask(world([batch(10)], [pickupNoLabel]))).toEqual({ book: 10, withCourier: 0, expected: 10 });
  });

  it('the waybill is the line: the same parcel is off the shelf from the moment it is printed, in any state before shipping', async () => {
    for (const shippingStatus of ['PENDING', 'PACKING', 'READY_FOR_SHIPPING', 'READY_FOR_PICKUP']) {
      const before = await ask(world([batch(10)], [order({ shippingStatus }, 3)]));
      const after = await ask(world([batch(10)], [order({ shippingStatus, labelPrintedAt: new Date('2026-11-01') }, 3)]));
      expect([shippingStatus, before.expected, after.expected]).toEqual([shippingStatus, 10, 7]);
    }
  });

  it('a delivered, cancelled, rejected or received-back order holds nothing any more — nothing is taken off for it', async () => {
    const delivered = order({ shippingStatus: 'DELIVERED', shippedAt: new Date() }, 4);
    const cancelled = order({ shippingStatus: 'CANCELLED', labelPrintedAt: new Date() }, 4);
    const rejected = order({ confirmationStatus: 'REJECTED', labelPrintedAt: new Date() }, 4);
    const received = order({ shippingStatus: 'RETURNED', shippedAt: new Date() }, 0); // the desk released it: reservedQty 0
    expect(await ask(world([batch(10)], [delivered, cancelled, rejected, received]))).toEqual({ book: 10, withCourier: 0, expected: 10 });
  });

  it('only THIS warehouse, THIS store, THIS product, and never the road', async () => {
    const elsewhere = order({ sourceWarehouseId: 'w2', shippedAt: new Date(), shippingStatus: 'SHIPPED' }, 6);
    const legacy = order({ sourceWarehouseId: null, shippedAt: new Date(), shippingStatus: 'SHIPPED' }, 6);
    const otherStore = order({ storeId: 's2', shippedAt: new Date(), shippingStatus: 'SHIPPED' }, 6);
    const otherProduct = order({ shippedAt: new Date(), shippingStatus: 'SHIPPED' }, 6, { productId: 'p2' });
    const facts = await ask(
      world(
        [
          batch(9),
          batch(5, { warehouseId: 'w2' }),
          batch(5, { warehouseId: null }),
          batch(5, { warehouseId: null, inTransitTransferId: 't1' }),
          batch(5, { storeId: 's2' }),
          batch(5, { productId: 'p2' }),
          batch(5, { companyId: 'c2' }),
        ],
        [elsewhere, legacy, otherStore, otherProduct]
      )
    );
    expect(facts).toEqual({ book: 9, withCourier: 0, expected: 9 });
  });

  it('an empty warehouse with parcels still out reads below zero — the shelf owes them; the number is not hidden', async () => {
    const shipped = order({ shippingStatus: 'OUT_FOR_DELIVERY', shippedAt: new Date() }, 3);
    expect(await ask(world([], [shipped]))).toEqual({ book: 0, withCourier: 3, expected: -3 });
  });
});

// 13/12, the owner's model (PR-4): «off the shelf» hears the courier as well as the waybill. It is ONE question — the quick count, the count
// sheet, the opening placement, the balances' «مع الشحن» and the colour card all ask it through `offShelfHoldingWhere` — and a parcel on a
// trolley the press «إغلاق الشحنة — سُلّمت للشركة» handed over is with the courier whether or not a waybill or a stamp was ever written on it
// (it joined the trolley after the press, or the transfer door put it there). The figures below are written by hand from the rows.
const trolley = (id: string, status: string): Row => ({ id, companyId: C, status });
function worldOn(batches: Row[], orders: ReturnType<typeof order>[], trolleys: Row[]) {
  return fakeDb({
    productionBatch: batches,
    order: orders.map((x) => x.o),
    orderItem: orders.flatMap((x) => x.items),
    orderAddOn: orders.flatMap((x) => x.addOns),
    shippingBatch: trolleys,
  });
}

describe('the shelf hears the courier too (13/12)', () => {
  it('a parcel on a trolley the press handed over is off the shelf — with no waybill and no stamp, lines and add-ons alike', async () => {
    for (const status of ['SHIPPED', 'CLOSED']) {
      const joinedAfterThePress = order({ shippingBatchId: 't1', shippingStatus: 'READY_FOR_SHIPPING' }, 3, { addOn: 1 });
      const facts = await ask(worldOn([batch(10)], [joinedAfterThePress], [trolley('t1', status)]));
      expect([status, facts]).toEqual([status, { book: 10, withCourier: 4, expected: 6 }]);
    }
  });

  it('the same parcel on a trolley still being filled is on the shelf — until its waybill is printed', async () => {
    const open = order({ shippingBatchId: 't1', shippingStatus: 'READY_FOR_PICKUP' }, 3);
    expect(await ask(worldOn([batch(10)], [open], [trolley('t1', 'READY')]))).toEqual({ book: 10, withCourier: 0, expected: 10 });
    const labelled = order({ shippingBatchId: 't1', shippingStatus: 'READY_FOR_PICKUP', labelPrintedAt: new Date('2026-11-01') }, 3);
    expect(await ask(worldOn([batch(10)], [labelled], [trolley('t1', 'READY')]))).toEqual({ book: 10, withCourier: 3, expected: 7 });
  });

  it('an order that names a trolley nobody can read is not handed over — it stays where its own facts put it', async () => {
    const lost = order({ shippingBatchId: 'gone', shippingStatus: 'READY_FOR_SHIPPING' }, 3);
    expect(await ask(worldOn([batch(10)], [lost], [trolley('t1', 'SHIPPED')]))).toEqual({ book: 10, withCourier: 0, expected: 10 });
  });

  it('a handed trolley takes off only its own parcels, and only the ones still held — a delivered one holds nothing', async () => {
    const mine = order({ shippingBatchId: 't1', shippingStatus: 'READY_FOR_SHIPPING' }, 2);
    const delivered = order({ shippingBatchId: 't1', shippingStatus: 'DELIVERED' }, 5);
    const onAnother = order({ shippingBatchId: 't2', shippingStatus: 'READY_FOR_SHIPPING' }, 4);
    const noTrolley = order({ shippingStatus: 'READY_FOR_SHIPPING' }, 6);
    const facts = await ask(worldOn([batch(20)], [mine, delivered, onAnother, noTrolley], [trolley('t1', 'CLOSED'), trolley('t2', 'READY')]));
    expect(facts).toEqual({ book: 20, withCourier: 2, expected: 18 });
  });

  it('the union is the old line plus the courier — nothing else moves, for every combination of the facts', () => {
    const GONE = ['SHIPPED', 'OUT_FOR_DELIVERY', 'DELIVERED', 'PARTIALLY_DELIVERED', 'FAILED_DELIVERY', 'RETURN_REQUESTED', 'RETURNED'];
    const STATES = ['PENDING', 'PACKING', 'READY_FOR_SHIPPING', 'READY_FOR_PICKUP', 'CANCELLED', ...GONE];
    const TROLLEYS = [null, 'READY', 'SHIPPED', 'CLOSED', 'NOT-A-ROW'];
    const stamp = new Date('2026-11-02');
    // Reads a `where` fragment the way the database would — the scalar operators of `scalar` and the one relation the courier's term names.
    const reads = (w: { OR: Row[] }, o: Row, status: string | null): boolean =>
      w.OR.some((term) =>
        Object.entries(term).every(([k, c]) => {
          if (k !== 'shippingBatch') return scalar(o[k], c);
          const is = (c as Row).is as Row;
          return status !== null && status !== 'NOT-A-ROW' && scalar(status, is.status);
        })
      );
    let combos = 0;
    for (const shippedAt of [null, stamp]) {
      for (const labelPrintedAt of [null, stamp]) {
        for (const shippingStatus of STATES) {
          for (const status of TROLLEYS) {
            const o = { shippedAt, labelPrintedAt, shippingStatus, shippingBatchId: status === null ? null : 't1' };
            // The old line, written out by hand (the owner's 29/11 ruling), and the courier's (13/12).
            const old = shippedAt !== null || GONE.includes(shippingStatus) || labelPrintedAt !== null;
            const handed = status === 'SHIPPED' || status === 'CLOSED';
            expect({ o, status, now: reads(offTheShelfOrHandedWhere(), o, status) }).toEqual({ o, status, now: old || handed });
            // …and the old fragment, asked of the same rows, still says what it said (with no trolley it is the union to the unit).
            expect(reads(offTheShelfWhere(), o, null)).toBe(old);
            combos++;
          }
        }
      }
    }
    expect(combos).toBe(2 * 2 * STATES.length * TROLLEYS.length);
  });

  it('the courier\'s terms are written once: the shared shipped / gone terms are not repeated in the union', () => {
    const terms = offTheShelfOrHandedWhere().OR.map((t) => JSON.stringify(t));
    expect(new Set(terms).size).toBe(terms.length);
    expect(terms).toHaveLength(4);
    expect(terms.some((t) => t.includes('shippingBatch'))).toBe(true);
    expect(terms.some((t) => t.includes('labelPrintedAt'))).toBe(true);
  });

  it('asked of one warehouse: its own orders only (`null` = the ones that name none yet); left out = every warehouse, as it always was', () => {
    const ids = { companyId: C, storeId: S, productIds: [P] };
    const every = offShelfHoldingWhere(ids);
    expect('sourceWarehouseId' in every.order).toBe(false);
    expect(offShelfHoldingWhere({ ...ids, sourceWarehouseId: 'w2' }).order.sourceWarehouseId).toBe('w2');
    const unnamed = offShelfHoldingWhere({ ...ids, sourceWarehouseId: null });
    expect('sourceWarehouseId' in unnamed.order).toBe(true);
    expect(unnamed.order.sourceWarehouseId).toBeNull();
    // The holding rule's own terms ride along untouched, whichever warehouse is asked.
    for (const w of [every, unnamed]) expect(Object.keys(w.order)).toEqual(expect.arrayContaining(['OR', 'confirmationStatus', 'shippingStatus']));
    // A fresh object every time (a module-level `where` spread into a query is shared mutable state).
    expect(offTheShelfOrHandedWhere()).not.toBe(offTheShelfOrHandedWhere());
  });
});

describe('the verdict and its sentences', () => {
  it('a match is a match; any difference is said with its sign', () => {
    const facts = { book: 10, withCourier: 2, expected: 8 };
    expect(quickCountVerdict(8, facts)).toEqual({ difference: 0, matches: true });
    expect(quickCountVerdict(5, facts)).toEqual({ difference: -3, matches: false });
    expect(quickCountVerdict(9, facts)).toEqual({ difference: 1, matches: false });
  });

  it('the sentences are Arabic, name the warehouse, and say that nothing was written', () => {
    expect(differenceWaitsAr('مخزن 1', 5, -3)).toMatch(/^بمخزن «مخزن 1» انعدّ 5 وطلع نقص 3 عن الدفتر\./);
    expect(differenceWaitsAr('مخزن 1', 9, 1)).toMatch(/زيادة 1/);
    expect(differenceWaitsAr('مخزن 1', 9, 1)).toMatch(/ما انكتب على المخزون شي/);
    expect(differenceWaitsAr('مخزن 1', 9, 1)).toMatch(/اعتماد شخص تاني/);
    expect(COUNT_MATCHES_AR('مخزن 1')).toBe('الجرد مطابق بمخزن «مخزن 1» — ما انكتب شي.');
    for (const s of [differenceWaitsAr('x', 1, 1), COUNT_MATCHES_AR('x')]) expect(s.replace(/«[^»]*»/g, '')).not.toMatch(/[A-Za-z]/);
  });
});

describe('the module writes nothing and touches no money', () => {
  const src = stripComments(repoFile('src/lib/warehouse-count.ts'));
  it('pure reads: no create, update, delete or raw write', () => {
    expect(src).not.toMatch(/\.(create|createMany|update|updateMany|upsert|delete|deleteMany)\(|\$executeRaw/);
  });
  it('imports nothing from wallets, expenses, profit or money', () => {
    const imports = [...src.matchAll(/from '([^']+)'/g)].map((m) => m[1]);
    expect(imports.filter((i) => /wallet|expense|profit|money|finance|commission/i.test(i))).toEqual([]);
  });
});
