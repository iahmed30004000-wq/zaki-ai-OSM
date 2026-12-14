import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { stripComments } from '@/lib/guard-source';
import { CO, STORE, world } from '@/lib/stock-buckets.memory-db.test';

/**
 * ═════════════════════════════════════════════════════════════════
 * GET /api/products/[id]/variants/stock — WHAT THE COLOUR CARD PRINTS ABOUT STOCK (13/12 — the stock buckets, PR-4)
 *
 * A read-only door beside `GET …/variants` (which answers exactly what it always answered). Per combination: the book, the pieces
 * off the shelf, the shelf (`onShelf` — the box's starting number and the basis of the save), and the owner's buckets; for a placed
 * store the same shelf figure per warehouse the person may count in; the line «فرق الألوان عن الدفعات» when the colours do not add up.
 *
 * The orders are real rows over an in-memory database that judges a `where` the way Postgres does (relations, NOT IN, `is: null`);
 * every figure asserted is written here by hand from the rows, never taken from the function under test.
 * ═════════════════════════════════════════════════════════════════
 */

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- an in-memory row; every field is read by name
type Row = Record<string, any>;

const H = vi.hoisted(() => ({
  t: {} as Record<string, Row[]>,
  products: [] as Row[],
  /** What `placedWarehouseChoices` answers: null for a store that is not placed. */
  choices: null as null | { warehouses: { id: string; name: string }[]; defaultWarehouseId: string | null },
  allowed: true,
  asked: [] as [string, string][],
  failRead: false,
}));

vi.mock('@/lib/db', async () => {
  const { memoryDb } = await import('@/lib/stock-buckets.memory-db.test');
  const mem = () => memoryDb(H.t as never) as unknown as Record<string, Record<string, (a: Row) => Promise<Row[] | Row>>>;
  // READ ONLY: no table here has a write method, so a door that wrote would throw instead of passing.
  const reads = (name: string) => ({
    findMany: (a: Row) => mem()[name].findMany(a),
    groupBy: (a: Row) => mem()[name].groupBy(a),
    aggregate: (a: Row) => mem()[name].aggregate(a),
    findFirst: async (a: Row) => ((await mem()[name].findMany(a)) as Row[])[0] ?? null,
  });
  const db: Row = Object.fromEntries(
    ['order', 'orderItem', 'orderAddOn', 'orderItemVariant', 'inventoryMovement', 'productionBatch', 'productVariant', 'productVariantStock'].map((n) => [n, reads(n)])
  );
  db.product = {
    findFirst: async ({ where, select }: Row) => {
      const r = H.products.find((p) => Object.entries(where as Row).every(([k, c]) => p[k] === c));
      return r ? Object.fromEntries(Object.keys(select as Row).map((k) => [k, r[k]])) : null;
    },
  };
  db.$executeRawUnsafe = async () => 0;
  db.$queryRaw = async () => [];
  db.$transaction = async (fn: (t: Row) => unknown) => {
    if (H.failRead) throw Object.assign(new Error('canceling statement due to statement timeout'), { code: '57014' });
    return fn(db);
  };
  return { db };
});
vi.mock('@/lib/geo-context', () => ({
  requireContext: async () => ({ user: { id: 'u-1', name: 'أمين', companyId: 'co-1' }, companyId: 'co-1', storeId: 'store-1' }),
}));
vi.mock('@/lib/authorization', () => ({
  authorize: (_u: unknown, key: string, product: { id: string }) => {
    H.asked.push([key, product.id]);
    return { allowed: H.allowed };
  },
}));
vi.mock('@/lib/placed-warehouse-choices', () => ({ placedWarehouseChoices: async () => H.choices }));

import { GET } from './route';

const P = 'p-1';
const NAVY = 'v-navy';
const GREY = 'v-grey';
const RED = 'v-red';
const ctx = { params: Promise.resolve({ id: P }) };
const get = () => GET(new Request('http://x/api/products/p-1/variants/stock'), ctx);

type World = ReturnType<typeof world>;
const piece = (variant: string, qty: number) => ({ product: P, qty, variants: [{ variant, qty }] });

/**
 * The colour card of the hoodie of 13/12, in small numbers. The book: navy 130, grey 60, red 20 (210) — and the product's own
 * batches hold the same 210, so the colours add up. Navy: 45 shipped, 6 packed under a waybill, 18 confirmed on the shelf. Grey:
 * 10 out for delivery. Red: nothing.
 */
function seed(o: { batches?: number; placed?: boolean } = {}): World {
  const w = world();
  H.t = w.t as never;
  H.products = [{ id: P, companyId: CO, storeId: STORE, categoryId: null }];
  H.choices = o.placed ? { warehouses: [{ id: 'w-1', name: 'المخزن الأول' }, { id: 'w-2', name: 'المخزن التاني' }], defaultWarehouseId: null } : null;
  H.allowed = true;
  H.asked = [];
  H.failRead = false;
  const row = (id: string, onHand: number) => ({ id, companyId: CO, productId: P, onHand, status: 'ACTIVE' });
  w.t.productVariant.push(row(NAVY, 130), row(GREY, 60), row(RED, 20));
  w.shelf(P, o.batches ?? 210);
  if (o.placed) {
    w.variantStock(NAVY, 'w-1', 100);
    w.variantStock(NAVY, 'w-2', 30);
    w.variantStock(GREY, 'w-1', 60);
    w.variantStock(RED, 'w-1', 20);
    w.order({ status: 'SHIPPED', stamped: true, warehouse: 'w-1', lines: [piece(NAVY, 45)] });
    w.order({ labelled: true, warehouse: 'w-2', lines: [piece(NAVY, 6)] });
    w.order({ lines: [piece(NAVY, 18)] });
    w.order({ status: 'OUT_FOR_DELIVERY', stamped: true, warehouse: 'w-1', lines: [piece(GREY, 10)] });
  } else {
    w.order({ status: 'SHIPPED', stamped: true, lines: [piece(NAVY, 45)] });
    w.order({ labelled: true, lines: [piece(NAVY, 6)] });
    w.order({ lines: [piece(NAVY, 18)] });
    w.order({ status: 'OUT_FOR_DELIVERY', stamped: true, lines: [piece(GREY, 10)] });
  }
  return w;
}

afterEach(() => vi.restoreAllMocks());

describe('the door answers what the colour card prints', () => {
  beforeEach(() => {
    seed();
  });

  it('per combination: the book, the pieces off the shelf, the shelf, and the owner’s buckets — written by hand from the rows', async () => {
    const res = await get();
    expect(res.status).toBe(200);
    const { shelf } = await res.json();
    expect(Object.keys(shelf).sort()).toEqual(['combinations', 'gap']);
    // navy: 45 with the courier + 6 packed = 51 off the shelf; 130 − 51 = 79 on it. held 45+6+18 = 69 → free 61; booked 69−45 = 24
    expect(shelf.combinations[NAVY]).toEqual({
      onHand: 130,
      offShelf: 51,
      onShelf: 79,
      buckets: { free: 61, booked: 24, shipped: { total: 45, withCourier: 45, comingBack: 0 }, inWarehouse: 85, owned: 130 },
    });
    expect(shelf.combinations[GREY]).toEqual({
      onHand: 60,
      offShelf: 10,
      onShelf: 50,
      buckets: { free: 50, booked: 0, shipped: { total: 10, withCourier: 10, comingBack: 0 }, inWarehouse: 50, owned: 60 },
    });
    expect(shelf.combinations[RED]).toEqual({
      onHand: 20,
      offShelf: 0,
      onShelf: 20,
      buckets: { free: 20, booked: 0, shipped: { total: 0, withCourier: 0, comingBack: 0 }, inWarehouse: 20, owned: 20 },
    });
    // the colours (210) add up to the product's batches (210): no gap line
    expect(shelf.gap).toBeNull();
  });

  it('a store with no warehouses has no per-warehouse figures — the key is not there at all', async () => {
    const { shelf } = await (await get()).json();
    expect('warehouses' in shelf).toBe(false);
  });

  it('the colours do not add up to the batches (204 in the batches against 210 in the colours): the gap says −6, by bucket', async () => {
    seed({ batches: 204 });
    const { shelf } = await (await get()).json();
    expect(shelf.gap).toEqual({ free: -6, booked: 0, shipped: { total: 0, withCourier: 0, comingBack: 0 }, inWarehouse: -6, owned: -6 });
  });

  it('a product with no colours answers an empty card, not an error', async () => {
    H.t.productVariant.length = 0;
    const res = await get();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ shelf: { combinations: {}, gap: null } });
  });
});

describe('a store placed in warehouses: the shelf of each warehouse this person may count in', () => {
  beforeEach(() => {
    seed({ placed: true });
  });

  it("w-1: navy 100 held, 45 shipped from it → shelf 55; w-2: 30 held, 6 packed there → 24 — the other warehouse's courier pieces are none of its business", async () => {
    const { shelf } = await (await get()).json();
    expect(shelf.warehouses).toEqual({
      'w-1': {
        [NAVY]: { onHand: 100, offShelf: 45, onShelf: 55 },
        [GREY]: { onHand: 60, offShelf: 10, onShelf: 50 },
        [RED]: { onHand: 20, offShelf: 0, onShelf: 20 },
      },
      'w-2': {
        [NAVY]: { onHand: 30, offShelf: 6, onShelf: 24 },
        [GREY]: { onHand: 0, offShelf: 0, onShelf: 0 },
        [RED]: { onHand: 0, offShelf: 0, onShelf: 0 },
      },
    });
    // the store-wide figures are still there, unchanged
    expect(shelf.combinations[NAVY].onShelf).toBe(79);
  });

  it('the old parcels: pieces off the shelf on orders that name NO warehouse are said per combination (7 navy, 4 red) — in the store-wide figure, in no warehouse’s — and the 18 navy still on the shelf, and the other colours, carry none', async () => {
    const w = seed({ placed: true });
    w.order({ status: 'SHIPPED', stamped: true, lines: [piece(NAVY, 7)] }); // with the courier, names no warehouse
    w.order({ labelled: true, lines: [piece(RED, 4)] }); // packed under a printed waybill, names none either
    const { shelf } = await (await get()).json();
    expect(shelf.combinations[NAVY].noWarehouse).toBe(7);
    expect(shelf.combinations[RED].noWarehouse).toBe(4);
    expect('noWarehouse' in shelf.combinations[GREY]).toBe(false);
    // store-wide: navy 45 + 6 + 7 = 58 off the shelf; per warehouse: only what left THAT warehouse
    expect([shelf.combinations[NAVY].offShelf, shelf.combinations[RED].offShelf]).toEqual([58, 4]);
    expect(shelf.warehouses['w-1'][NAVY]).toEqual({ onHand: 100, offShelf: 45, onShelf: 55 });
    expect(shelf.warehouses['w-1'][RED]).toEqual({ onHand: 20, offShelf: 0, onShelf: 20 });
  });

  it('a store with no pieces off no warehouse’s shelf has no such key anywhere', async () => {
    const { shelf } = await (await get()).json();
    expect(Object.values(shelf.combinations).some((c) => 'noWarehouse' in (c as Row))).toBe(false);
  });

  it('only the warehouses the person reaches are read: a person with none gets the store-wide figures and no warehouse key', async () => {
    H.choices = { warehouses: [], defaultWarehouseId: null };
    const { shelf } = await (await get()).json();
    expect('warehouses' in shelf).toBe(false);
    expect(shelf.combinations[NAVY].onShelf).toBe(79);
  });
});

describe('who and which product', () => {
  beforeEach(() => {
    seed();
  });

  it('is the card’s own key — `products.view` — asked of THIS product, and a person without it is refused (403) with nothing read', async () => {
    H.allowed = false;
    const res = await get();
    expect(res.status).toBe(403);
    expect(H.asked).toEqual([['products.view', P]]);
    expect(JSON.stringify(await res.json())).not.toMatch(/onShelf|combinations/);
  });

  it("another store's product is not found (404)", async () => {
    H.products = [{ id: P, companyId: CO, storeId: 'store-9', categoryId: null }];
    expect((await get()).status).toBe(404);
    expect(H.asked).toEqual([]);
  });

  it('a product of another company is not found either', async () => {
    H.products = [{ id: P, companyId: 'co-9', storeId: STORE, categoryId: null }];
    expect((await get()).status).toBe(404);
  });
});

describe('when the read cannot be made, the card goes on with what it has', () => {
  it('a read that fails (the statement ceiling) is `{ shelf: null }` with status 200 — never an error page — and the log carries no message', async () => {
    seed();
    H.failRead = true;
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const res = await get();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ shelf: null });
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls[0].join(' ')).not.toMatch(/statement timeout/);
  });
});

describe('it is a reading door and nothing else', () => {
  it('the route and the library it reads through write nothing', () => {
    for (const file of ['src/app/api/products/[id]/variants/stock/route.ts', 'src/lib/variant-shelf.ts']) {
      const code = stripComments(readFileSync(join(process.cwd(), file), 'utf8'));
      expect(code, file).not.toMatch(/\.(create|createMany|update|updateMany|upsert|delete|deleteMany)\s*\(/);
      expect(code, file).not.toMatch(/\$executeRaw\s*`/);
    }
  });
});
