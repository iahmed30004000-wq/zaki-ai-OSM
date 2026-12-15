import { afterEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { offShelfOfVariants, heldOfVariants, shippedOfVariants } from './product-variants';
import { JIT_MODE, PAGE_READ, PLAN_CACHE_MODE, SNAPSHOT_START, STATEMENT_TIMEOUT } from './stock-buckets-page';
import { ShelfBasisMissing, ShelfCountMoved, ShelfNoWarehouse, readVariantShelf, shelfCountOf } from './variant-shelf';
import { stripComments } from './guard-source';
import { CO, STORE, memoryDb, world, type Tables } from './stock-buckets.memory-db.test';

/**
 * ═════════════════════════════════════════════════════════════════
 * THE NUMBER ON THE COLOUR CARD IS THE SHELF (the owner's model of 13/12) — a count never wipes what the courier carries
 *
 *  Ⅰ `shelfCountOf`: what ONE typed number does to a stored count — the book is `typed + off the shelf`, an untouched box writes
 *    nothing, a moved shelf refuses, a caller with no basis is refused when pieces are off the shelf (never guessed);
 *  Ⅱ `offShelfOfVariants`: the pieces of the lines that still hold stock AND whose parcel is off the shelf — a printed waybill,
 *    shipped, or a batch the courier has (even a parcel that joined it after the press, with no waybill and no stamp);
 *  Ⅲ `readVariantShelf`: everything the card prints, through one read-only snapshot, and the identities the owner reads it by.
 *
 * Every figure asserted is written here by hand from the rows, never taken from the function under test.
 * ═════════════════════════════════════════════════════════════════
 */

const HOODIE = 'prod-hoodie';
const WA = 'wh-a';
const WB = 'wh-b';

describe('Ⅰ one typed number, one stored count', () => {
  it('the book is what she counted on the shelf plus what is off it: 40 on the shelf and 12 with the courier, she finds 43 → 55, never 43', () => {
    // stored 52 = 40 on the shelf + 12 off it; the box held 40
    expect(shelfCountOf({ typed: 43, was: 40, stored: 52, offShelf: 12 })).toEqual({ write: true, onHand: 55 });
  });

  it('a box she did not touch writes nothing — even when the shelf has moved under it', () => {
    expect(shelfCountOf({ typed: 40, was: 40, stored: 52, offShelf: 12 })).toEqual({ write: false });
    expect(shelfCountOf({ typed: 40, was: 40, stored: 99, offShelf: 3 })).toEqual({ write: false });
  });

  it('a changed box is refused when the shelf is not what she saw: a delivery, a press of «سُلّمت للشركة» or another count moved it', () => {
    // the press handed 5 more pieces over: off the shelf 12 → 17, so the shelf reads 35, not the 40 she saw
    expect(() => shelfCountOf({ typed: 43, was: 40, stored: 52, offShelf: 17 })).toThrow(ShelfCountMoved);
    try {
      shelfCountOf({ typed: 43, was: 40, stored: 52, offShelf: 17 });
    } catch (e) {
      expect(e).toMatchObject({ was: 40, now: 35 });
    }
    // a count written by somebody else
    expect(() => shelfCountOf({ typed: 41, was: 40, stored: 60, offShelf: 12 })).toThrow(ShelfCountMoved);
  });

  it('NEGATIVE: no basis and pieces off the shelf is refused — a page opened before this change would otherwise write the old book as the shelf', () => {
    expect(() => shelfCountOf({ typed: 52, was: undefined, stored: 52, offShelf: 12 })).toThrow(ShelfBasisMissing);
  });

  it('NEGATIVE (a placed store, the old parcels): a changed box of a combination with pieces off the shelf on orders that name NO warehouse is refused — a warehouse’s count cannot add them back, so writing it would drop them from the books', () => {
    // 40 on the shelf of the warehouse she counts, 12 off it from that warehouse, and 7 more with the courier on orders that name no warehouse
    expect(() => shelfCountOf({ typed: 43, was: 40, stored: 52, offShelf: 12, noWarehouse: 7 })).toThrow(ShelfNoWarehouse);
    try {
      shelfCountOf({ typed: 43, was: 40, stored: 52, offShelf: 12, noWarehouse: 7 });
    } catch (e) {
      expect(e).toMatchObject({ pieces: 7 });
    }
    // refused before «the shelf moved»: reloading would not make the count writable
    expect(() => shelfCountOf({ typed: 43, was: 40, stored: 99, offShelf: 12, noWarehouse: 7 })).toThrow(ShelfNoWarehouse);
    // a box with no basis: nothing off this warehouse's shelf, 7 off no warehouse's → refused; pieces off this shelf too → the missing basis is said first
    expect(() => shelfCountOf({ typed: 52, was: undefined, stored: 52, offShelf: 0, noWarehouse: 7 })).toThrow(ShelfNoWarehouse);
    expect(() => shelfCountOf({ typed: 52, was: undefined, stored: 52, offShelf: 12, noWarehouse: 7 })).toThrow(ShelfBasisMissing);
  });

  it('a box she did not touch still writes nothing when pieces are off no warehouse’s shelf, and none off it (0 or not asked) is exactly the rule above', () => {
    expect(shelfCountOf({ typed: 40, was: 40, stored: 52, offShelf: 12, noWarehouse: 7 })).toEqual({ write: false });
    expect(shelfCountOf({ typed: 43, was: 40, stored: 52, offShelf: 12, noWarehouse: 0 })).toEqual({ write: true, onHand: 55 });
    expect(shelfCountOf({ typed: 43, was: 40, stored: 52, offShelf: 12, noWarehouse: undefined })).toEqual({ write: true, onHand: 55 });
    expect(shelfCountOf({ typed: 7, was: undefined, stored: 0, offShelf: 0, noWarehouse: 0 })).toEqual({ write: true, onHand: 7 });
  });

  it('no basis and nothing off the shelf is written as typed — as it always was (a new combination, a script, a store with no shipments)', () => {
    expect(shelfCountOf({ typed: 7, was: undefined, stored: 0, offShelf: 0 })).toEqual({ write: true, onHand: 7 });
    expect(shelfCountOf({ typed: 7, was: 9, stored: 9, offShelf: 0 })).toEqual({ write: true, onHand: 7 });
  });

  it('a shelf that reads NEGATIVE (the book holds fewer than the orders took off it) is shown as it is, left alone untouched, and fixed by a count', () => {
    // stored 3, the courier carries 5: the shelf says −2
    expect(shelfCountOf({ typed: -2, was: -2, stored: 3, offShelf: 5 })).toEqual({ write: false });
    // she counts 0 on the shelf: the book becomes the 5 the courier carries
    expect(shelfCountOf({ typed: 0, was: -2, stored: 3, offShelf: 5 })).toEqual({ write: true, onHand: 5 });
  });

  it('PROPERTY (3,000 seeded counts): reading the shelf back after a write gives exactly what she typed, and what is off the shelf is untouched', () => {
    let seed = 20261213;
    const next = () => {
      seed = (seed * 1103515245 + 12345) & 0x7fffffff;
      return seed;
    };
    for (let i = 0; i < 3000; i++) {
      const offShelf = next() % 40;
      const shelf = next() % 200;
      const stored = shelf + offShelf;
      const typed = next() % 250;
      const answer = shelfCountOf({ typed, was: shelf, stored, offShelf });
      if (typed === shelf) expect(answer).toEqual({ write: false });
      else {
        expect(answer.write).toBe(true);
        if (answer.write) {
          expect(answer.onHand - offShelf).toBe(typed);
          expect(answer.onHand).toBeGreaterThanOrEqual(offShelf);
        }
      }
    }
  });
});

describe('Ⅱ the pieces that are off the shelf', () => {
  /** navy: 30 of them with the courier, 5 packed with the waybill on an open trolley, 4 booked, 6 on a handed batch with no paper at all. */
  function colours() {
    const w = world();
    w.shelf(HOODIE, 284);
    w.variant('v-navy', HOODIE, 120);
    w.variant('v-grey', HOODIE, 90);
    w.variant('v-red', HOODIE, 74);
    const open = w.trolley('READY');
    const handed = w.trolley('SHIPPED');
    // handed over by the press (stamped)
    w.order({ status: 'SHIPPED', stamped: true, warehouse: WA, lines: [{ product: HOODIE, qty: 40, variants: [{ variant: 'v-navy', qty: 30 }, { variant: 'v-grey', qty: 10 }] }] });
    // packed, waybill printed, still on an OPEN trolley: off the shelf, not the courier's
    w.order({ status: 'READY_FOR_PICKUP', labelled: true, trolley: open, warehouse: WA, lines: [{ product: HOODIE, qty: 5, variants: [{ variant: 'v-navy', qty: 5 }] }] });
    // confirmed, nothing printed, still in the building (an open trolley with no paper, and an order on no trolley)
    w.order({ status: 'READY_FOR_PICKUP', trolley: open, warehouse: WA, lines: [{ product: HOODIE, qty: 4, variants: [{ variant: 'v-navy', qty: 4 }] }] });
    w.order({ status: 'NOT_READY', warehouse: WA, lines: [{ product: HOODIE, qty: 3, variants: [{ variant: 'v-red', qty: 3 }] }] });
    // joined a batch AFTER the press: no stamp, no waybill, on a batch the courier has — with the courier, from the other warehouse
    w.order({ status: 'READY_FOR_SHIPPING', trolley: handed, warehouse: WB, lines: [{ product: HOODIE, qty: 8, variants: [{ variant: 'v-navy', qty: 6 }, { variant: 'v-red', qty: 1, free: 1 }] }] });
    return w;
  }
  const ask = { companyId: CO, productId: HOODIE, variantIds: ['v-navy', 'v-grey', 'v-red'], storeId: STORE };

  it('a printed waybill, a stamp and a batch the courier has each take the pieces off the shelf; an order still in the building does not', async () => {
    const off = await offShelfOfVariants(memoryDb(colours().t) as never, ask);
    // navy 30 (handed) + 5 (packed) + 6 (a handed batch, no paper); the 4 booked ones are still on the shelf
    expect(off.get('v-navy')).toBe(41);
    expect(off.get('v-grey')).toBe(10);
    // red: the 1 paid + 1 free piece of the handed batch; the 3 of the order in the building are not
    expect(off.get('v-red')).toBe(2);
  });

  it('PER WAREHOUSE: only the orders that joined a shipment out of THAT warehouse; «none» is the orders that name none', async () => {
    const db = memoryDb(colours().t) as never;
    const a = await offShelfOfVariants(db, { ...ask, sourceWarehouseId: WA });
    expect([a.get('v-navy'), a.get('v-grey'), a.get('v-red') ?? 0]).toEqual([35, 10, 0]);
    const b = await offShelfOfVariants(db, { ...ask, sourceWarehouseId: WB });
    expect([b.get('v-navy'), b.get('v-grey') ?? 0, b.get('v-red')]).toEqual([6, 0, 2]);
    expect((await offShelfOfVariants(db, { ...ask, sourceWarehouseId: null })).size).toBe(0);
  });

  it('the part that is not the courier’s is exactly the packed boxes: off the shelf = shipped + packed, from the same base as «held»', async () => {
    const db = memoryDb(colours().t) as never;
    const base = { companyId: CO, productId: HOODIE, variantIds: ask.variantIds, storeId: STORE };
    const [off, shipped, held] = await Promise.all([offShelfOfVariants(db, ask), shippedOfVariants(db, base), heldOfVariants(db, base)]);
    for (const v of ask.variantIds) {
      const courier = (shipped.get(v)?.withCourier ?? 0) + (shipped.get(v)?.returning ?? 0);
      expect(off.get(v) ?? 0, v).toBeGreaterThanOrEqual(courier);
      expect(held.get(v) ?? 0, v).toBeGreaterThanOrEqual(off.get(v) ?? 0);
    }
    // navy: 36 with the courier (30 stamped + 6 on the handed batch), 5 packed with a waybill → 41
    expect((shipped.get('v-navy')?.withCourier ?? 0) + 5).toBe(off.get('v-navy'));
  });

  it('NEGATIVE: a delivered order, a cancelled one, a consumed parcel and another product’s or another company’s pieces are never off the shelf', async () => {
    const w = world();
    w.variant('v-a', HOODIE, 50);
    w.order({ status: 'DELIVERED', stamped: true, consumed: true, lines: [{ product: HOODIE, qty: 9, variants: [{ variant: 'v-a', qty: 9 }] }] });
    w.order({ status: 'SHIPPED', stamped: true, confirmation: 'CANCELLED', lines: [{ product: HOODIE, qty: 8, variants: [{ variant: 'v-a', qty: 8 }] }] });
    w.order({ status: 'PARTIALLY_DELIVERED', stamped: true, consumed: true, lines: [{ product: HOODIE, qty: 7, variants: [{ variant: 'v-a', qty: 7 }] }] });
    w.order({ status: 'SHIPPED', stamped: true, company: 'co-other', lines: [{ product: HOODIE, qty: 6, variants: [{ variant: 'v-a', qty: 6 }] }] });
    w.order({ status: 'SHIPPED', stamped: true, store: 'store-other', lines: [{ product: HOODIE, qty: 5, variants: [{ variant: 'v-a', qty: 5 }] }] });
    w.order({ status: 'SHIPPED', stamped: true, lines: [{ product: 'prod-other', qty: 4, variants: [{ variant: 'v-a', qty: 4 }] }] });
    const off = await offShelfOfVariants(memoryDb(w.t) as never, { companyId: CO, productId: HOODIE, variantIds: ['v-a'], storeId: STORE });
    expect(off.size).toBe(0);
  });

  it('a RETURNED parcel that nobody here has counted is still held, so it is still off the shelf', async () => {
    const w = world();
    w.variant('v-a', HOODIE, 50);
    w.order({ status: 'RETURNED', stamped: true, lines: [{ product: HOODIE, qty: 11, variants: [{ variant: 'v-a', qty: 11 }] }] });
    const off = await offShelfOfVariants(memoryDb(w.t) as never, { companyId: CO, productId: HOODIE, variantIds: ['v-a'], storeId: STORE });
    expect(off.get('v-a')).toBe(11);
  });

  it('no combination asked, no statement sent', async () => {
    const spy = { statements: 0, wheres: [] };
    expect((await offShelfOfVariants(memoryDb(world().t, spy) as never, { ...ask, variantIds: [] })).size).toBe(0);
    expect(spy.statements).toBe(0);
  });

  it('one statement whatever the number of combinations', async () => {
    const spy = { statements: 0, wheres: [] };
    await offShelfOfVariants(memoryDb(colours().t, spy) as never, ask);
    expect(spy.statements).toBe(1);
  });
});

/** A client that is only a transaction door: if the reader touched the client itself (not the transaction), it would throw. */
function clientOver(t: Tables, o: { failOn?: 'begin' | 'statement'; code?: string } = {}) {
  const statements: string[] = [];
  const seen = { options: undefined as unknown };
  const tx = {
    ...memoryDb(t),
    $executeRawUnsafe: vi.fn(async (sql: string) => {
      statements.push(sql);
      return 0;
    }),
    $queryRaw: vi.fn(async (strings: TemplateStringsArray, ...values: unknown[]) => {
      statements.push(`${strings.join('?')} [${values.join(',')}]`);
      return [];
    }),
  };
  if (o.failOn === 'statement') {
    tx.productVariant.findMany = async () => {
      throw Object.assign(new Error('boom with a phone 0790000000'), { name: 'PrismaClientKnownRequestError', ...(o.code ? { code: o.code } : {}) });
    };
  }
  const $transaction = vi.fn(async (fn: (tx: unknown) => Promise<unknown>, options?: unknown) => {
    seen.options = options;
    if (o.failOn === 'begin') throw Object.assign(new Error('Transaction API error'), { name: 'PrismaClientKnownRequestError', ...(o.code ? { code: o.code } : {}) });
    return fn(tx);
  });
  return { client: { $transaction } as never, $transaction, tx, statements, seen };
}

afterEach(() => vi.restoreAllMocks());

describe('Ⅲ everything the card prints, read once', () => {
  /**
   * The hoodie's colours: the batches carry 284; the colours' own counts add up to 290 (the owner's «ألوان ≠ دفعات»). Navy has 40 with
   * the courier and 5 packed and 13 booked, grey has 17 coming back, red nothing.
   */
  function card() {
    const w = world();
    w.shelf(HOODIE, 284);
    w.variant('v-navy', HOODIE, 130);
    w.variant('v-grey', HOODIE, 100);
    w.variant('v-red', HOODIE, 60);
    const open = w.trolley('READY');
    w.order({ status: 'SHIPPED', stamped: true, warehouse: WA, lines: [{ product: HOODIE, qty: 40, variants: [{ variant: 'v-navy', qty: 40 }] }] });
    w.order({ status: 'RETURNED', stamped: true, warehouse: WA, lines: [{ product: HOODIE, qty: 17, variants: [{ variant: 'v-grey', qty: 17 }] }] });
    w.order({ status: 'READY_FOR_PICKUP', labelled: true, trolley: open, warehouse: WA, lines: [{ product: HOODIE, qty: 5, variants: [{ variant: 'v-navy', qty: 5 }] }] });
    w.order({ status: 'NOT_READY', warehouse: WA, lines: [{ product: HOODIE, qty: 13, variants: [{ variant: 'v-navy', qty: 13 }] }] });
    w.variantStock('v-navy', WA, 130);
    w.variantStock('v-grey', WA, 100);
    w.variantStock('v-red', WA, 60);
    return w;
  }

  it('each combination: the book, what is off the shelf, the shelf — and the buckets the product page names', async () => {
    const { client } = clientOver(card().t);
    const shelf = await readVariantShelf(client, { companyId: CO, productId: HOODIE, storeId: STORE, warehouseIds: [] });
    const navy = shelf!.combinations['v-navy'];
    // held 58 (40 + 5 + 13), shipped 40, packed 5 → off the shelf 45, on the shelf 85; free 72, booked 18 (13 + the 5 packed)
    expect([navy.onHand, navy.offShelf, navy.onShelf]).toEqual([130, 45, 85]);
    expect([navy.buckets.free, navy.buckets.booked, navy.buckets.shipped.total, navy.buckets.inWarehouse, navy.buckets.owned]).toEqual([72, 18, 40, 90, 130]);
    const grey = shelf!.combinations['v-grey'];
    expect([grey.onHand, grey.offShelf, grey.onShelf]).toEqual([100, 17, 83]);
    expect([grey.buckets.free, grey.buckets.booked, grey.buckets.shipped.total, grey.buckets.shipped.comingBack]).toEqual([83, 0, 17, 17]);
    const red = shelf!.combinations['v-red'];
    expect([red.onHand, red.offShelf, red.onShelf]).toEqual([60, 0, 60]);
  });

  it('IDENTITIES, for every combination: the shelf = in the warehouse − the packed boxes; free + booked + shipped = all of it; nothing negative', async () => {
    const { client } = clientOver(card().t);
    const shelf = (await readVariantShelf(client, { companyId: CO, productId: HOODIE, storeId: STORE, warehouseIds: [] }))!;
    const packed = { 'v-navy': 5, 'v-grey': 0, 'v-red': 0 } as Record<string, number>;
    for (const [id, c] of Object.entries(shelf.combinations)) {
      expect(c.onShelf, id).toBe(c.buckets.inWarehouse - packed[id]);
      expect(c.buckets.free + c.buckets.booked + c.buckets.shipped.total, id).toBe(c.buckets.owned);
      expect(c.buckets.booked, id).toBeGreaterThanOrEqual(0);
    }
  });

  it('«فرق الألوان عن الدفعات»: the product’s own buckets minus the colours’ — 284 in the batches against 290 in the colours is −6, never clipped', async () => {
    const shelf = (await readVariantShelf(clientOver(card().t).client, { companyId: CO, productId: HOODIE, storeId: STORE, warehouseIds: [] }))!;
    expect(shelf.gap).not.toBeNull();
    expect(shelf.gap!.owned).toBe(-6);
    // the colours add up to exactly the batches: no line at all
    const w = card();
    w.t.productVariant.find((r) => r.id === 'v-navy')!.onHand = 124;
    const even = (await readVariantShelf(clientOver(w.t).client, { companyId: CO, productId: HOODIE, storeId: STORE, warehouseIds: [] }))!;
    expect(even.gap).toBeNull();
  });

  it('a placed store: per warehouse the person may count in, what the warehouse holds of each combination, what is off ITS shelf, and its shelf', async () => {
    const w = card();
    // the navy that is packed on the open trolley belongs to wh-a; put 30 of the navy book in wh-b as well
    w.t.productVariantStock.find((r) => r.variantId === 'v-navy')!.onHand = 100;
    w.variantStock('v-navy', WB, 30);
    const shelf = (await readVariantShelf(clientOver(w.t).client, { companyId: CO, productId: HOODIE, storeId: STORE, warehouseIds: [WA, WB] }))!;
    expect(shelf.warehouses![WA]['v-navy']).toEqual({ onHand: 100, offShelf: 45, onShelf: 55 });
    expect(shelf.warehouses![WB]['v-navy']).toEqual({ onHand: 30, offShelf: 0, onShelf: 30 });
    expect(shelf.warehouses![WA]['v-grey']).toEqual({ onHand: 100, offShelf: 17, onShelf: 83 });
    // an unplaced store asks for no warehouse and gets none
    expect((await readVariantShelf(clientOver(w.t).client, { companyId: CO, productId: HOODIE, storeId: STORE, warehouseIds: [] }))!.warehouses).toBeUndefined();
  });

  it('a placed store: the pieces off the shelf on orders that name NO warehouse are said per combination (store-wide, only when there are some) and sit in no warehouse’s figure', async () => {
    const w = card();
    // 7 navy with the courier on an order that names no warehouse, and 4 packed grey under a printed waybill on one that names none either
    w.order({ status: 'SHIPPED', stamped: true, lines: [{ product: HOODIE, qty: 7, variants: [{ variant: 'v-navy', qty: 7 }] }] });
    w.order({ status: 'READY_FOR_PICKUP', labelled: true, lines: [{ product: HOODIE, qty: 4, variants: [{ variant: 'v-grey', qty: 4 }] }] });
    // a delivered one names no warehouse and is nobody's: not counted
    w.order({ status: 'DELIVERED', stamped: true, lines: [{ product: HOODIE, qty: 9, held: 0, variants: [{ variant: 'v-red', qty: 9 }] }] });
    const shelf = (await readVariantShelf(clientOver(w.t).client, { companyId: CO, productId: HOODIE, storeId: STORE, warehouseIds: [WA] }))!;
    expect(shelf.combinations['v-navy'].noWarehouse).toBe(7);
    expect(shelf.combinations['v-grey'].noWarehouse).toBe(4);
    expect(shelf.combinations['v-red'].noWarehouse).toBeUndefined();
    // the store-wide figure holds them (the book is not touched); the warehouse's own figure does not
    expect(shelf.combinations['v-navy'].offShelf).toBe(52);
    expect(shelf.warehouses![WA]['v-navy'].offShelf).toBe(45);
    // an unplaced store asks for no warehouse and says nothing about them: they are in its store-wide figure and its count adds them back
    const plain = (await readVariantShelf(clientOver(w.t).client, { companyId: CO, productId: HOODIE, storeId: STORE, warehouseIds: [] }))!;
    expect(plain.combinations['v-navy'].offShelf).toBe(52);
    expect('noWarehouse' in plain.combinations['v-navy']).toBe(false);
    // a placed store with none of them: no key at all
    const clean = (await readVariantShelf(clientOver(card().t).client, { companyId: CO, productId: HOODIE, storeId: STORE, warehouseIds: [WA] }))!;
    expect(Object.values(clean.combinations).some((c) => 'noWarehouse' in c)).toBe(false);
  });

  it('a product with no combinations: an empty card, no gap', async () => {
    const w = world();
    w.shelf(HOODIE, 10);
    expect(await readVariantShelf(clientOver(w.t).client, { companyId: CO, productId: HOODIE, storeId: STORE, warehouseIds: [] })).toEqual({ combinations: {}, gap: null });
  });

  it('ONE read-only snapshot with the page’s own settings and the product page’s ceiling, every statement through the transaction (STK-25)', async () => {
    const { client, $transaction, seen, statements, tx } = clientOver(card().t);
    await readVariantShelf(client, { companyId: CO, productId: HOODIE, storeId: STORE, warehouseIds: [WA] });
    expect($transaction).toHaveBeenCalledTimes(1);
    expect(seen.options).toEqual(PAGE_READ);
    expect(statements[0]).toBe(SNAPSHOT_START);
    expect(statements[1]).toContain(`[${STATEMENT_TIMEOUT},${PLAN_CACHE_MODE},${JIT_MODE}]`);
    expect(statements[1].match(/, true\)/g)).toHaveLength(3);
    expect(Object.keys(client as object)).toEqual(['$transaction']);
    expect(tx.$executeRawUnsafe).toHaveBeenCalledTimes(1);
  });

  it('it never throws: a transaction that cannot begin, or a statement that fails, is `null` — and the log names the KIND of error, its code and the time, never its message', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    expect(await readVariantShelf(clientOver(card().t, { failOn: 'begin', code: 'P2024' }).client, { companyId: CO, productId: HOODIE, storeId: STORE, warehouseIds: [] })).toBeNull();
    expect(await readVariantShelf(clientOver(card().t, { failOn: 'statement' }).client, { companyId: CO, productId: HOODIE, storeId: STORE, warehouseIds: [] })).toBeNull();
    const logged = JSON.stringify(warn.mock.calls);
    expect(warn).toHaveBeenCalledTimes(2);
    expect(logged).toContain('P2024');
    expect(logged).toMatch(/\d+ms/);
    expect(logged).not.toContain('0790000000');
  });

  it('it writes nothing: the source holds no create, update, delete or upsert, and the only raw statement it sends is the snapshot’s', () => {
    const source = stripComments(readFileSync(join(process.cwd(), 'src/lib/variant-shelf.ts'), 'utf8'));
    expect(source).not.toMatch(/\.(create|createMany|update|updateMany|upsert|delete|deleteMany)\s*\(/);
    expect([...source.matchAll(/\$executeRaw\w*\s*\(([^)]*)\)/g)].map((m) => m[1].trim())).toEqual(['SNAPSHOT_START']);
    expect([...source.matchAll(/\$queryRaw\w*/g)]).toHaveLength(1);
  });
});
