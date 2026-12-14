import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CO, STORE, world } from '@/lib/stock-buckets.memory-db.test';

/**
 * ═════════════════════════════════════════════════════════════════
 * THE COLOUR CARD'S SAVE KEEPS WHAT THE COURIER CARRIES (13/12 — the stock buckets, PR-4)
 *
 * The case that started it: the page said 284 and the shelf held 208, and the colours were off by +33 / −35 / −9. The stored count of a
 * combination goes down only when a delivery takes the piece, so the pieces with the courier (and the packed ones under a printed
 * waybill) are still in it — while the person at the shelf counts what is ON the shelf and types THAT. The save used to write the
 * typed number as the book, wiping those pieces out of it.
 *
 *   TODAY:   typed 82 over a shelf of 79 with 51 pieces off it → the book says 82; the 51 are gone from the books.
 *   CORRECT: the book is `typed + off the shelf` = 133 — in a store with no warehouses and, per warehouse, in a placed one.
 *
 * The orders are real rows read by the real readers (`offShelfOfVariants`, `placesOfVariants`, the count's own door) over an
 * in-memory database that judges a `where` the way Postgres does (relations, NOT IN, `is: null`) — a fake that read an unknown
 * relation filter as «matches» would agree with any code. A transaction that throws puts every row back, like the real one.
 * Every figure asserted is written here by hand from the rows, never taken from the function under test.
 * ═════════════════════════════════════════════════════════════════
 */

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- an in-memory row; every field is read by name
type Row = Record<string, any>;

const H = vi.hoisted(() => ({
  /** The tables of the stock buckets (orders, lines, pieces, batches, combinations) — the memory database's own. */
  t: {} as Record<string, Row[]>,
  /** Everything else the doors read or write (product, warehouses, ledger…). */
  extra: {} as Record<string, Row[]>,
  writes: [] as Row[],
  audit: [] as Row[],
  seq: 0,
  reaches: true,
}));

vi.mock('@/lib/db', async () => {
  const { memoryDb } = await import('@/lib/stock-buckets.memory-db.test');
  const mem = () => memoryDb(H.t as never) as unknown as Record<string, Record<string, (a: Row) => Promise<Row[] | Row>>>;
  const live = (name: string) => (H.t[name] ??= []);

  const increment = (cur: unknown, v: unknown) => (v && typeof v === 'object' && 'increment' in (v as Row) ? (cur as number) + (v as Row).increment : v);

  /** A table the memory database judges (reads), with the writes the doors make. */
  const judged = (name: string) => ({
    findMany: (a: Row) => mem()[name].findMany(a),
    groupBy: (a: Row) => mem()[name].groupBy(a),
    aggregate: (a: Row) => mem()[name].aggregate(a),
    findFirst: async (a: Row) => ((await mem()[name].findMany(a)) as Row[])[0] ?? null,
    findUnique: async (a: Row) => ((await mem()[name].findMany(a)) as Row[])[0] ?? null,
    create: async ({ data, select }: Row) => {
      H.writes.push({ table: name, op: 'create', data });
      const row = { id: `${name}-${String(++H.seq).padStart(4, '0')}`, ...(name === 'productVariant' ? { onHand: 0 } : {}), ...data };
      live(name).push(row);
      return select ? Object.fromEntries(Object.keys(select).map((k) => [k, row[k]])) : { ...row };
    },
    update: async ({ where, data }: Row) => {
      const hit = ((await mem()[name].findMany({ where })) as Row[])[0];
      if (!hit) throw new Error('No record was found for an update.');
      const r = live(name).find((x) => x.id === hit.id)!;
      H.writes.push({ table: name, op: 'update', id: r.id, data });
      for (const [k, v] of Object.entries(data as Row)) r[k] = increment(r[k], v);
      return { ...r };
    },
    updateMany: async ({ where, data }: Row) => {
      const hit = (await mem()[name].findMany({ where })) as Row[];
      H.writes.push({ table: name, op: 'updateMany', data });
      for (const h of hit) {
        const r = live(name).find((x) => x.id === h.id)!;
        for (const [k, v] of Object.entries(data as Row)) r[k] = increment(r[k], v);
      }
      return { count: hit.length };
    },
  });

  /** The tables nobody judges a relation on: plain equality / in / not, as the placed-store door's own test reads them. */
  const scalar = (v: unknown, c: unknown): boolean => {
    if (c === null) return v === null || v === undefined;
    if (c && typeof c === 'object' && !Array.isArray(c)) {
      const o = c as Row;
      if ('in' in o && !(o.in as unknown[]).includes(v)) return false;
      if ('not' in o && (o.not === null ? v === null || v === undefined : v === o.not)) return false;
      return true;
    }
    return v === c;
  };
  const matches = (r: Row, w: Row = {}): boolean => Object.entries(w).every(([k, c]) => c === undefined || scalar(r[k], c));
  const pick = (r: Row, select?: Row) => (select ? Object.fromEntries(Object.keys(select).filter((k) => select[k] === true).map((k) => [k, r[k]])) : { ...r });
  const plain = (name: string) => {
    const rows = () => (H.extra[name] ??= []);
    return {
      findMany: async ({ where, select }: Row = {}) => rows().filter((r) => matches(r, where)).map((r) => pick(r, select)),
      findFirst: async ({ where, select }: Row = {}) => {
        const r = rows().find((x) => matches(x, where));
        return r ? pick(r, select) : null;
      },
      findUnique: async ({ where, select }: Row) => {
        const r = rows().find((x) => matches(x, where));
        return r ? pick(r, select) : null;
      },
      groupBy: async () => [],
      aggregate: async ({ where, _sum }: Row) => {
        const hit = rows().filter((x) => matches(x, where));
        return { _sum: Object.fromEntries(Object.keys(_sum).map((k) => [k, hit.length ? hit.reduce((s, r) => s + r[k], 0) : null])) };
      },
      create: async ({ data, select }: Row) => {
        H.writes.push({ table: name, op: 'create', data });
        const row = { id: `${name}-${String(++H.seq).padStart(4, '0')}`, ...data };
        rows().push(row);
        return pick(row, select);
      },
      update: async ({ where, data }: Row) => {
        const r = rows().find((x) => matches(x, where));
        if (!r) throw new Error('No record was found for an update.');
        H.writes.push({ table: name, op: 'update', id: r.id, data });
        for (const [k, v] of Object.entries(data as Row)) r[k] = increment(r[k], v);
        return { ...r };
      },
      updateMany: async ({ where, data }: Row) => {
        const hit = rows().filter((x) => matches(x, where));
        H.writes.push({ table: name, op: 'updateMany', data });
        for (const r of hit) Object.assign(r, data);
        return { count: hit.length };
      },
    };
  };

  const db: Row = {
    ...Object.fromEntries(['order', 'orderItem', 'orderAddOn', 'orderItemVariant', 'inventoryMovement', 'productionBatch', 'productVariant', 'productVariantStock'].map((n) => [n, judged(n)])),
    ...Object.fromEntries(['product', 'store', 'warehouse', 'warehousePlacement', 'variantStockMovement', 'stockCount', 'userWarehouseAccess'].map((n) => [n, plain(n)])),
  };
  db.$executeRaw = async () => 1;
  db.$queryRaw = async (strings: TemplateStringsArray, ...values: unknown[]) => {
    const sql = strings.join('?');
    if (sql.includes('FROM "warehouses"')) return (H.extra.warehouse ?? []).filter((w) => w.id === values[0]);
    return [];
  };
  const tx = new Proxy(db, { has: (o, p) => p !== '$transaction' && p in o });
  db.$transaction = async (fn: (t: Row) => unknown) => {
    // A transaction that throws puts every row back, as the real one does: a refused save leaves nothing of itself behind.
    const before = structuredClone({ t: H.t, extra: H.extra });
    const writes = H.writes.length;
    try {
      return await fn(tx);
    } catch (e) {
      H.t = before.t;
      H.extra = before.extra;
      H.writes.length = writes;
      throw e;
    }
  };
  return { db };
});
vi.mock('@/lib/geo-context', () => ({
  requireContext: async () => ({ user: { id: 'u-1', name: 'أمين', companyId: 'co-1' }, companyId: 'co-1', storeId: 'store-1' }),
}));
vi.mock('@/lib/authorization', () => ({ authorize: () => ({ allowed: true }) }));
vi.mock('@/lib/audit', () => ({ logAudit: async (e: Row) => void H.audit.push(e) }));
vi.mock('@/lib/warehouses', () => ({
  reachesWarehouse: async () => H.reaches,
  warehousesOfStore: async (companyId: string, storeId: string) => {
    const country = (H.extra.store ?? []).find((x) => x.id === storeId)?.countryId;
    return (H.extra.warehouse ?? []).filter((w) => w.companyId === companyId && w.countryId === country && w.isActive).map((w) => ({ id: w.id, name: w.name ?? w.id, countryId: w.countryId }));
  },
  warehousesReachedBy: async (_u: unknown, _c: string, ws: { id: string }[]) => (H.reaches ? ws : []),
}));

import { GET, PUT } from './route';

/* ── the product: one option, three colours ── */

const P = 'p-1';
const NAVY = 'v-navy';
const GREY = 'v-grey';
const RED = 'v-red';
const OPTIONS = [
  {
    id: 'colour',
    name: 'اللون',
    values: [
      { id: 'navy', label: 'كحلي', swatch: null },
      { id: 'grey', label: 'رمادي', swatch: null },
      { id: 'red', label: 'أحمر', swatch: null },
    ],
  },
];
const ctx = { params: Promise.resolve({ id: P }) };

type World = ReturnType<typeof world>;

/**
 * An UNPLACED store (no warehouse placement): the book says navy 130, grey 60, red 20.
 *   navy — 45 pieces with the courier (shipped), 6 packed under a printed waybill, 18 confirmed and still on the shelf
 *          → off the shelf 51, on the shelf 79 (the 18 are still there: they are booked, not gone)
 *   grey — 10 pieces out for delivery → on the shelf 50
 *   red  — nothing off the shelf → on the shelf 20
 */
function seed(opts: { placed?: boolean } = {}): World {
  const w = world();
  H.t = w.t as never;
  H.extra = {
    product: [{ id: P, companyId: CO, storeId: STORE, categoryId: null, name: 'هودي', basePrice: 10, variantOptions: JSON.stringify(OPTIONS) }],
    store: [{ id: STORE, companyId: CO, countryId: 'k-1' }],
    warehouse: [
      { id: 'w-1', companyId: CO, countryId: 'k-1', isActive: true, name: 'المخزن الأول' },
      { id: 'w-2', companyId: CO, countryId: 'k-1', isActive: true, name: 'المخزن التاني' },
    ],
    warehousePlacement: opts.placed ? [{ id: 'placing-1', storeId: STORE }] : [],
    userWarehouseAccess: [],
    variantStockMovement: [],
    stockCount: [],
  };
  H.writes = [];
  H.audit = [];
  H.seq = 0;
  H.reaches = true;
  const row = (id: string, value: string, label: string, onHand: number, sortOrder: number) => ({
    id,
    companyId: CO,
    productId: P,
    optionValues: JSON.stringify([value]),
    label,
    sku: null,
    priceDelta: 0,
    onHand,
    status: 'ACTIVE',
    sortOrder,
  });
  w.t.productVariant.push(row(NAVY, 'navy', 'كحلي', 130, 0), row(GREY, 'grey', 'رمادي', 60, 1), row(RED, 'red', 'أحمر', 20, 2));
  return w;
}

const piece = (variant: string, qty: number) => ({ product: P, qty, variants: [{ variant, qty }] });
/** The orders of the unplaced store (see `seed`). `warehouse` names where they left from (a placed store). */
function orders(w: World, o: { warehouse?: string | null } = {}) {
  const warehouse = o.warehouse ?? null;
  w.order({ status: 'SHIPPED', stamped: true, warehouse, lines: [piece(NAVY, 45)] });
  w.order({ labelled: true, warehouse, lines: [piece(NAVY, 6)] });
  w.order({ warehouse, lines: [piece(NAVY, 18)] });
  w.order({ status: 'OUT_FOR_DELIVERY', stamped: true, warehouse, lines: [piece(GREY, 10)] });
}

const put = (body: Row) => PUT(new Request('http://x/api/products/p-1/variants', { method: 'PUT', body: JSON.stringify(body) }), ctx);
const combos = (rows: { v: 'navy' | 'grey' | 'red'; onHand: number; was?: number; sku?: string; delta?: number }[]) =>
  rows.map((r) => ({ values: [r.v], sku: r.sku ?? null, priceDelta: r.delta ?? 0, onHand: r.onHand, ...(r.was === undefined ? {} : { onHandWas: r.was }), active: true }));
const stored = (id: string) => H.t.productVariant.find((v) => v.id === id)!.onHand as number;
const countWrites = () => H.writes.filter((x) => x.table === 'productVariant' && x.data && 'onHand' in x.data);

let W: World;

describe('a store with no warehouses: the number on the card is the shelf', () => {
  beforeEach(() => {
    W = seed();
    orders(W);
  });

  it('she counts the shelf, finds 82 of navy where the page said 79: the book becomes 133 (82 + the 51 off the shelf), never 82', async () => {
    const res = await put({ options: OPTIONS, combinations: combos([{ v: 'navy', onHand: 82, was: 79 }, { v: 'grey', onHand: 50, was: 50 }, { v: 'red', onHand: 20, was: 20 }]) });
    expect(res.status).toBe(200);
    expect(stored(NAVY)).toBe(133);
    // the only count written is navy's — and it is written as the book
    expect(countWrites().map((x) => [x.id, x.data.onHand])).toEqual([[NAVY, 133]]);
  });

  it('the orders of this store name no warehouse, and the count still adds every one of their 51 pieces back — only a PLACED store refuses what it cannot place (below)', async () => {
    expect(H.t.order.every((o) => o.sourceWarehouseId === null)).toBe(true);
    const res = await put({ options: OPTIONS, combinations: combos([{ v: 'navy', onHand: 80, was: 79 }, { v: 'grey', onHand: 50, was: 50 }, { v: 'red', onHand: 20, was: 20 }]) });
    expect(res.status).toBe(200);
    expect(stored(NAVY)).toBe(131);
  });

  it('a box she did not touch is not written at all: grey (10 with the courier) stays 60, red stays 20, whatever else she saves', async () => {
    const res = await put({ options: OPTIONS, combinations: combos([{ v: 'navy', onHand: 79, was: 79, sku: 'HD-N' }, { v: 'grey', onHand: 50, was: 50 }, { v: 'red', onHand: 20, was: 20 }]) });
    expect(res.status).toBe(200);
    expect([stored(NAVY), stored(GREY), stored(RED)]).toEqual([130, 60, 20]);
    expect(countWrites()).toEqual([]);
    expect(H.t.productVariant.find((v) => v.id === NAVY)!.sku).toBe('HD-N');
  });

  it('the shelf she typed is the SHELF even when it is lower: 70 found where the page said 79 → the book is 121 (70 + 51)', async () => {
    const res = await put({ options: OPTIONS, combinations: combos([{ v: 'navy', onHand: 70, was: 79 }, { v: 'grey', onHand: 50, was: 50 }, { v: 'red', onHand: 20, was: 20 }]) });
    expect(res.status).toBe(200);
    expect(stored(NAVY)).toBe(121);
  });

  it('a parcel that joined a batch the courier already has (no waybill, no stamp) is off the shelf too: the book keeps it', async () => {
    // 4 more navy pieces on a trolley that was closed «سُلّمت للشركة» — the order itself carries neither a waybill nor `shippedAt`
    W.order({ trolley: W.trolley('SHIPPED'), lines: [piece(NAVY, 4)] });
    const res = await put({ options: OPTIONS, combinations: combos([{ v: 'navy', onHand: 80, was: 75 }, { v: 'grey', onHand: 50, was: 50 }, { v: 'red', onHand: 20, was: 20 }]) });
    expect(res.status).toBe(200);
    // the shelf is 130 − (45 + 6 + 4) = 75; she found 80 → the book is 80 + 55
    expect(stored(NAVY)).toBe(135);
  });

  it('the press of «سُلّمت للشركة» handed more pieces over since she loaded the page: refused (409), both numbers named, NOTHING of the save written', async () => {
    // 5 more navy pieces were on an open trolley (still on the shelf) when she loaded the page — the press shipped them meanwhile
    const late = W.order({ trolley: W.trolley('READY_FOR_PICKUP'), lines: [piece(NAVY, 5)] });
    W.edit(late, { shippingStatus: 'SHIPPED', shippedAt: new Date('2026-12-13') });
    const res = await put({ options: OPTIONS, combinations: combos([{ v: 'navy', onHand: 82, was: 79 }, { v: 'grey', onHand: 50, was: 50, sku: 'HD-G' }, { v: 'red', onHand: 20, was: 20 }]) });
    expect(res.status).toBe(409);
    const json = await res.json();
    expect(json.code).toBe('VARIANT_COUNT_MOVED');
    expect(json.error).toContain('«كحلي»');
    expect(json.error).toContain('79');
    expect(json.error).toContain('74');
    // the whole save is refused — the neighbour's sku is not written either
    expect(stored(NAVY)).toBe(130);
    expect(H.t.productVariant.find((v) => v.id === GREY)!.sku).toBeNull();
  });

  it('NEGATIVE: a combination with pieces off the shelf and no `onHandWas` is refused (409) — an old page would write the old book as the shelf', async () => {
    const res = await put({ options: OPTIONS, combinations: combos([{ v: 'navy', onHand: 130 }, { v: 'grey', onHand: 50, was: 50, sku: 'HD-G' }, { v: 'red', onHand: 20, was: 20 }]) });
    expect(res.status).toBe(409);
    const json = await res.json();
    expect(json.code).toBe('VARIANT_COUNT_BASIS_MISSING');
    expect(json.error).toContain('«كحلي»');
    expect(stored(NAVY)).toBe(130);
    expect(H.t.productVariant.find((v) => v.id === GREY)!.sku).toBeNull();
  });

  it('no basis and nothing off the shelf is written as typed — what a script, a new store or a new combination has always done', async () => {
    const res = await put({ options: OPTIONS, combinations: combos([{ v: 'navy', onHand: 79, was: 79 }, { v: 'grey', onHand: 50, was: 50 }, { v: 'red', onHand: 25 }]) });
    expect(res.status).toBe(200);
    expect(stored(RED)).toBe(25);
    expect(countWrites().map((x) => [x.id, x.data.onHand])).toEqual([[RED, 25]]);
  });

  it('a number she typed is never negative (400), and nothing is written', async () => {
    const res = await put({ options: OPTIONS, combinations: combos([{ v: 'navy', onHand: -3, was: 79 }, { v: 'grey', onHand: 50, was: 50 }, { v: 'red', onHand: 20, was: 20 }]) });
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe('العدد ما بيكون بالسالب.');
    expect(countWrites()).toEqual([]);
    expect(stored(NAVY)).toBe(130);
  });

  it('a shelf that reads NEGATIVE (the book holds fewer than the orders took off it) is sent back as it is and writes nothing — a count is what fixes it', async () => {
    H.t.productVariant.find((v) => v.id === NAVY)!.onHand = 40; // 40 − 51 off the shelf = −11
    const untouched = await put({ options: OPTIONS, combinations: combos([{ v: 'navy', onHand: -11, was: -11, sku: 'HD-N' }, { v: 'grey', onHand: 50, was: 50 }, { v: 'red', onHand: 20, was: 20 }]) });
    expect(untouched.status).toBe(200);
    expect(stored(NAVY)).toBe(40);
    expect(countWrites()).toEqual([]);
    const counted = await put({ options: OPTIONS, combinations: combos([{ v: 'navy', onHand: 10, was: -11 }, { v: 'grey', onHand: 50, was: 50 }, { v: 'red', onHand: 20, was: 20 }]) });
    expect(counted.status).toBe(200);
    expect(stored(NAVY)).toBe(61);
  });

  it('the old door GET is unchanged: the same keys, `onHand` is still the BOOK (130), and nothing about the shelf rides in it', async () => {
    const res = await GET(new Request('http://x/api/products/p-1/variants'), ctx);
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(Object.keys(json)).toEqual(['options', 'combinations']);
    expect(Object.keys(json.combinations[0])).toEqual(['id', 'values', 'label', 'sku', 'priceDelta', 'onHand', 'held', 'free', 'status']);
    expect(json.combinations.map((c: Row) => [c.id, c.onHand, c.held, c.free])).toEqual([
      [NAVY, 130, 69, 61],
      [GREY, 60, 10, 50],
      [RED, 20, 0, 20],
    ]);
    expect(JSON.stringify(json)).not.toMatch(/onShelf|offShelf|shipped/);
  });
});

/*
 * A PLACED store: a count is a WAREHOUSE's, with a reason. What she types is that warehouse's shelf: what the warehouse holds,
 * less the pieces of the orders that LEFT THAT WAREHOUSE and are still off its shelf — another warehouse's courier pieces are
 * none of its business.
 *
 *   navy — w-1 holds 100, 45 of them shipped from w-1 (shelf 55) · w-2 holds 30, 6 of them packed under a waybill from w-2 (shelf 24)
 *   grey — w-1 holds 60, 10 out for delivery from w-1 (shelf 50)
 *   red  — w-1 holds 20 (shelf 20)
 *   and 18 confirmed navy pieces no batch has taken yet: booked, on a shelf, no warehouse named
 */
describe('a store placed in warehouses: the number is that warehouse\'s shelf', () => {
  const stock = (id: string) => H.t.productVariantStock.filter((p) => p.variantId === id).map((p) => [p.warehouseId, p.onHand]).sort((a, b) => (a[0] === null ? 1 : b[0] === null ? -1 : String(a[0]).localeCompare(String(b[0]))));
  const ledger = (id: string) => H.extra.variantStockMovement.filter((l) => l.variantId === id && l.type === 'COUNT').map((l) => l.quantity);
  const inWarehouse = (variantId: string, warehouseId: string, onHand: number) =>
    W.variantStock(variantId, warehouseId, onHand);

  beforeEach(() => {
    W = seed({ placed: true });
    inWarehouse(NAVY, 'w-1', 100);
    inWarehouse(NAVY, 'w-2', 30);
    inWarehouse(GREY, 'w-1', 60);
    inWarehouse(RED, 'w-1', 20);
    W.order({ status: 'SHIPPED', stamped: true, warehouse: 'w-1', lines: [piece(NAVY, 45)] });
    W.order({ labelled: true, warehouse: 'w-2', lines: [piece(NAVY, 6)] });
    W.order({ lines: [piece(NAVY, 18)] });
    W.order({ status: 'OUT_FOR_DELIVERY', stamped: true, warehouse: 'w-1', lines: [piece(GREY, 10)] });
  });

  it('counted in w-1: navy 58 found where the page said 55 → w-1 holds 103 (58 + its 45 shipped), the ledger says +3, the total is 133; w-2 is not touched', async () => {
    const res = await put({
      options: OPTIONS,
      warehouseId: 'w-1',
      reason: 'جرد',
      combinations: combos([{ v: 'navy', onHand: 58, was: 55 }, { v: 'grey', onHand: 50, was: 50 }, { v: 'red', onHand: 20, was: 20 }]),
    });
    expect(res.status).toBe(200);
    expect(stock(NAVY)).toEqual([['w-1', 103], ['w-2', 30]]);
    expect(stored(NAVY)).toBe(133);
    expect(ledger(NAVY)).toEqual([3]);
    // the untouched boxes moved nothing: no line, no change — grey's courier pieces are still in its book
    expect(H.extra.variantStockMovement.filter((l) => l.variantId !== NAVY)).toEqual([]);
    expect([stored(GREY), stored(RED)]).toEqual([60, 20]);
    expect(H.audit.at(-1)!.newData.count).toEqual({ warehouseId: 'w-1', reason: 'جرد', changed: 1 });
  });

  it("counted in w-2: its own 6 packed are added back, w-1's courier pieces are not (27 found over 24 → 33; w-1 stays 100)", async () => {
    const res = await put({
      options: OPTIONS,
      warehouseId: 'w-2',
      reason: 'جرد',
      combinations: combos([{ v: 'navy', onHand: 27, was: 24 }, { v: 'grey', onHand: 0, was: 0 }, { v: 'red', onHand: 0, was: 0 }]),
    });
    expect(res.status).toBe(200);
    expect(stock(NAVY)).toEqual([['w-1', 100], ['w-2', 33]]);
    expect(ledger(NAVY)).toEqual([3]);
  });

  it('every box untouched: no reason needed, nothing written, no ledger line', async () => {
    const res = await put({
      options: OPTIONS,
      warehouseId: 'w-1',
      combinations: combos([{ v: 'navy', onHand: 55, was: 55, sku: 'HD-N' }, { v: 'grey', onHand: 50, was: 50 }, { v: 'red', onHand: 20, was: 20 }]),
    });
    expect(res.status).toBe(200);
    expect(H.extra.variantStockMovement).toEqual([]);
    expect(stock(NAVY)).toEqual([['w-1', 100], ['w-2', 30]]);
    expect(H.t.productVariant.find((v) => v.id === NAVY)!.sku).toBe('HD-N');
  });

  it('a changed box with no reason is still refused (400 REASON_REQUIRED) — before anything is written', async () => {
    const res = await put({ options: OPTIONS, warehouseId: 'w-1', combinations: combos([{ v: 'navy', onHand: 58, was: 55 }, { v: 'grey', onHand: 50, was: 50 }, { v: 'red', onHand: 20, was: 20 }]) });
    expect(res.status).toBe(400);
    expect((await res.json()).code).toBe('REASON_REQUIRED');
    expect(stock(NAVY)).toEqual([['w-1', 100], ['w-2', 30]]);
  });

  it("w-1's shelf moved since she loaded the page (5 more navy pieces shipped from it): refused (409), 55 → 50, nothing written", async () => {
    const late = W.order({ trolley: W.trolley('READY_FOR_PICKUP'), warehouse: 'w-1', lines: [piece(NAVY, 5)] });
    W.edit(late, { shippingStatus: 'SHIPPED', shippedAt: new Date('2026-12-13') });
    const res = await put({
      options: OPTIONS,
      warehouseId: 'w-1',
      reason: 'جرد',
      combinations: combos([{ v: 'navy', onHand: 58, was: 55 }, { v: 'grey', onHand: 50, was: 50 }, { v: 'red', onHand: 20, was: 20 }]),
    });
    expect(res.status).toBe(409);
    const json = await res.json();
    expect(json.code).toBe('VARIANT_COUNT_MOVED');
    expect(json.error).toMatch(/55/);
    expect(json.error).toMatch(/50/);
    expect(stock(NAVY)).toEqual([['w-1', 100], ['w-2', 30]]);
    expect(H.extra.variantStockMovement).toEqual([]);
  });

  it('NEGATIVE: no basis for a combination with pieces off THAT warehouse\'s shelf is refused (409); no basis where nothing is off the shelf is written as typed', async () => {
    const refused = await put({
      options: OPTIONS,
      warehouseId: 'w-1',
      reason: 'جرد',
      combinations: combos([{ v: 'navy', onHand: 100 }, { v: 'grey', onHand: 50, was: 50 }, { v: 'red', onHand: 20, was: 20 }]),
    });
    expect(refused.status).toBe(409);
    expect((await refused.json()).code).toBe('VARIANT_COUNT_BASIS_MISSING');
    expect(stock(NAVY)).toEqual([['w-1', 100], ['w-2', 30]]);
    // red has nothing off w-1's shelf: the old page's number is the shelf, written as it always was
    const ok = await put({
      options: OPTIONS,
      warehouseId: 'w-1',
      reason: 'جرد',
      combinations: combos([{ v: 'navy', onHand: 55, was: 55 }, { v: 'grey', onHand: 50, was: 50 }, { v: 'red', onHand: 24 }]),
    });
    expect(ok.status).toBe(200);
    expect(stock(RED)).toEqual([['w-1', 24]]);
    expect(ledger(RED)).toEqual([4]);
  });

  it('NEGATIVE (the old parcels): 7 navy pieces are with the courier on an order that names NO warehouse — a changed navy count is refused (409), nothing of the save is written; an untouched navy box and the other colours still save', async () => {
    W.order({ status: 'SHIPPED', stamped: true, lines: [piece(NAVY, 7)] }); // names no warehouse: it is in no warehouse's figure, so no count of a warehouse can add it back
    const refused = await put({
      options: OPTIONS,
      warehouseId: 'w-1',
      reason: 'جرد',
      combinations: combos([{ v: 'navy', onHand: 58, was: 55 }, { v: 'grey', onHand: 50, was: 50 }, { v: 'red', onHand: 24, was: 20 }]),
    });
    expect(refused.status).toBe(409);
    const json = await refused.json();
    expect(json.code).toBe('VARIANT_OFF_SHELF_NO_WAREHOUSE');
    expect(json.error).toMatch(/كحلي/);
    expect(json.error).toMatch(/7/);
    expect(json.error).toMatch(/ورقة الجرد/);
    // the save is one transaction: red's own change is not written either, and no ledger line
    expect(stock(NAVY)).toEqual([['w-1', 100], ['w-2', 30]]);
    expect(stock(RED)).toEqual([['w-1', 20]]);
    expect(H.extra.variantStockMovement).toEqual([]);
    // the same save with navy left as it was: red is counted, navy is not touched
    const ok = await put({
      options: OPTIONS,
      warehouseId: 'w-1',
      reason: 'جرد',
      combinations: combos([{ v: 'navy', onHand: 55, was: 55 }, { v: 'grey', onHand: 50, was: 50 }, { v: 'red', onHand: 24, was: 20 }]),
    });
    expect(ok.status).toBe(200);
    expect(stock(RED)).toEqual([['w-1', 24]]);
    expect(stock(NAVY)).toEqual([['w-1', 100], ['w-2', 30]]);
    expect(ledger(RED)).toEqual([4]);
  });

  it('NEGATIVE: the same for a count that came with no basis (an old page) when what is off no warehouse’s shelf is all there is — written as typed before, refused now', async () => {
    W.order({ status: 'OUT_FOR_DELIVERY', stamped: true, lines: [piece(RED, 4)] }); // red: 4 with the courier, on an order that names no warehouse
    const refused = await put({
      options: OPTIONS,
      warehouseId: 'w-1',
      reason: 'جرد',
      combinations: combos([{ v: 'navy', onHand: 55, was: 55 }, { v: 'grey', onHand: 50, was: 50 }, { v: 'red', onHand: 20 }]),
    });
    expect(refused.status).toBe(409);
    expect((await refused.json()).code).toBe('VARIANT_OFF_SHELF_NO_WAREHOUSE');
    expect(stock(RED)).toEqual([['w-1', 20]]);
  });

  it('GET of a placed store is unchanged: `places` and the choices as before, the book as `onHand`', async () => {
    const json = await (await GET(new Request('http://x/api/products/p-1/variants'), ctx)).json();
    expect(json.placed).toBe(true);
    expect(json.combinations.map((c: Row) => [c.id, c.onHand, c.places.map((p: Row) => [p.warehouseId, p.onHand])])).toEqual([
      [NAVY, 130, [['w-1', 100], ['w-2', 30]]],
      [GREY, 60, [['w-1', 60]]],
      [RED, 20, [['w-1', 20]]],
    ]);
    expect(JSON.stringify(json)).not.toMatch(/onShelf|offShelf/);
  });
});
