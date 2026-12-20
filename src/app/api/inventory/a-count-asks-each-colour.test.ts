import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SessionUser } from '@/types/auth';
import type { Row } from '@/lib/stock-transfers.memory-db.test';

/**
 * «جرد مخزون» ASKS EACH COLOUR (the owner, 20/12: «نفس الالية… تظهرلي بخانة الجرد»; a difference «بموافقة شخص تاني»).
 *
 * `POST /api/inventory` (action recount) over the shared in-memory database, whose transaction is all or nothing:
 *   - a placed store: a match is a match of the total AND of every colour, and writes nothing; a difference — of the total, or of two
 *     colours that cancel out — opens a count sheet with her figures, submitted, and moves no stock until ANOTHER person approves it;
 *   - a store that is not placed: the total and the colours are corrected together, on the AVAILABLE (without what open orders hold);
 *   - every colour must be counted: a missing one is refused, never read as zero;
 *   - a product without options is counted exactly as before.
 */

const S = vi.hoisted(() => ({
  user: { id: 'u1', role: 'CUSTOM', companyId: 'c1', name: 'العدّاد' } as unknown as SessionUser,
  keys: [] as string[],
  m: null as unknown as { db: Record<string, unknown>; data: Record<string, Row[]>; touched: string[]; locks: string[] },
  audit: [] as Row[],
  reach: ['wA', 'wB'],
}));

vi.mock('@/lib/db', () => ({ db: new Proxy({} as Row, { get: (_t, prop: string) => (S.m.db as Row)[prop] }) }));
vi.mock('@/lib/geo-context', async (orig) => ({
  ...(await orig<typeof import('@/lib/geo-context')>()),
  requireContext: async () => ({ user: S.user, companyId: 'c1', storeId: 's1' }),
}));
vi.mock('@/lib/authorization', async (orig) => ({
  ...(await orig<typeof import('@/lib/authorization')>()),
  requirePermission: async (k: string) => {
    if (!S.keys.includes(k)) throw new Error(`Forbidden: missing required permission ${k}`);
    return S.user;
  },
  can: (_u: unknown, k: string) => S.keys.includes(k),
}));
vi.mock('@/lib/warehouses', async (orig) => ({
  ...(await orig<typeof import('@/lib/warehouses')>()),
  reachesWarehouse: async (_u: unknown, _c: unknown, w: { id: string }) => S.reach.includes(w.id),
}));
vi.mock('@/lib/audit', () => ({ logAudit: async (e: Row) => void S.audit.push(e) }));

import { memoryDb } from '@/lib/stock-transfers.memory-db.test';
import { POST } from './route';
import { GET as OPTIONS } from './receive-options/route';
import { POST as APPROVE } from './counts/[id]/approve/route';

const HOODIE = 'product-hoodie';
const PLAIN = 'product-plain-1';
const options = JSON.stringify([{ id: 'o1', name: 'اللون', values: ['black', 'navy', 'grey'].map((id) => ({ id, label: id })) }]);
const variant = (id: string, label: string, onHand: number, over: Row = {}): Row => ({
  id, companyId: 'c1', productId: HOODIE, label, optionValues: JSON.stringify([id]), onHand, status: 'ACTIVE', sortOrder: 0, sku: null, priceDelta: 0, ...over,
});
const batch = (id: string, productId: string, n: number, warehouseId: string | null): Row => ({
  id, companyId: 'c1', storeId: 's1', productId, batchNumber: id, quantityProduced: n, quantitySold: 0, quantityRemaining: n, quantityMovedIn: 0, quantityMovedOut: 0,
  costPerUnit: 5, productionDate: new Date('2026-10-01'), createdAt: new Date('2026-10-01'), status: 'COMPLETED', warehouseId, inTransitTransferId: null, splitFromBatchId: null,
});

/** The hoodie: 14 on the books — black 10, navy 4, grey 0. Placed: wA holds black 7 and navy 3; wB black 3 and navy 1. */
function world(placed: boolean) {
  S.m = memoryDb({
    country: [{ id: 'k1', companyId: 'c1', isActive: true, minorUnit: 2 }],
    store: [{ id: 's1', companyId: 'c1', countryId: 'k1', name: 'المتجر' }],
    warehouse: [
      { id: 'wA', companyId: 'c1', countryId: 'k1', name: 'عين ترما', isActive: true },
      { id: 'wB', companyId: 'c1', countryId: 'k1', name: 'قدسيا', isActive: true },
    ],
    warehousePlacement: placed ? [{ id: 'pl1', companyId: 'c1', storeId: 's1' }] : [],
    product: [
      { id: HOODIE, companyId: 'c1', storeId: 's1', name: 'هودي', sku: 'H', sourceType: 'PURCHASED', variantOptions: options },
      { id: PLAIN, companyId: 'c1', storeId: 's1', name: 'كريم', sku: 'P', sourceType: 'PURCHASED', variantOptions: null },
    ],
    productVariant: [
      variant('v-black', 'أسود', 10, { sortOrder: 0 }),
      variant('v-navy', 'كحلي', 4, { sortOrder: 1 }),
      variant('v-grey', 'رمادي', 0, { sortOrder: 2 }),
      variant('v-old', 'زهري', 0, { sortOrder: 3, status: 'ARCHIVED' }),
      variant('v-other', 'لون منتج تاني', 0, { productId: 'product-other-1' }),
    ],
    productVariantStock: placed
      ? [
          { id: 'p1', companyId: 'c1', variantId: 'v-black', warehouseId: 'wA', onHand: 7, inTransitTransferId: null },
          { id: 'p2', companyId: 'c1', variantId: 'v-black', warehouseId: 'wB', onHand: 3, inTransitTransferId: null },
          { id: 'p3', companyId: 'c1', variantId: 'v-navy', warehouseId: 'wA', onHand: 3, inTransitTransferId: null },
          { id: 'p4', companyId: 'c1', variantId: 'v-navy', warehouseId: 'wB', onHand: 1, inTransitTransferId: null },
        ]
      : [],
    productionBatch: placed
      ? [batch('bA', HOODIE, 10, 'wA'), batch('bB', HOODIE, 4, 'wB'), batch('bP', PLAIN, 6, 'wA')]
      : [batch('b1', HOODIE, 14, null), batch('bP', PLAIN, 6, null)],
  }) as never;
}

const line = (black: number, navy: number, grey: number) => [
  { variantId: 'v-black', quantity: black },
  { variantId: 'v-navy', quantity: navy },
  { variantId: 'v-grey', quantity: grey },
];
const recount = async (body: Row) => {
  const res = await POST(new Request('http://x/api/inventory', { method: 'POST', body: JSON.stringify({ action: 'recount', productId: HOODIE, reason: 'جرد نهاية الشهر', ...body }) }));
  return { status: res.status, body: await res.json() };
};
const approve = async (id: string) => {
  const res = await APPROVE(new Request('http://x', { method: 'POST' }), { params: Promise.resolve({ id }) });
  return { status: res.status, body: await res.json() };
};
const counts = () => Object.fromEntries(S.m.data.productVariant.map((v) => [v.id, v.onHand]));
const total = () => S.m.data.productionBatch.filter((b) => b.productId === HOODIE).reduce((s, b) => s + b.quantityRemaining, 0);
const inA = () => Object.fromEntries(S.m.data.productVariantStock.filter((p) => p.warehouseId === 'wA').map((p) => [p.variantId, p.onHand]));
/** Everything a count could write to the stock, as it stands. */
const book = () => JSON.stringify([S.m.data.productionBatch, S.m.data.inventoryMovement, S.m.data.productVariant, S.m.data.productVariantStock, S.m.data.variantStockMovement]);
const actions = () => S.audit.map((a) => a.action);

beforeEach(() => {
  S.user = { id: 'u1', role: 'CUSTOM', companyId: 'c1', name: 'العدّاد' } as unknown as SessionUser;
  S.keys = ['inventory.adjust', 'inventory.count'];
  S.audit = [];
  S.reach = ['wA', 'wB'];
  world(true);
});

describe('a store placed in warehouses', () => {
  it('every colour is what the warehouse should hold: a match is recorded, no sheet opens, nothing moves', async () => {
    const before = book();
    const r = await recount({ countedQuantity: 10, warehouseId: 'wA', variants: line(7, 3, 0) });
    expect(r).toMatchObject({ status: 200, body: { success: true, difference: 0 } });
    expect(r.body.waits).toBeUndefined();
    expect(S.m.data.stockCount).toEqual([]);
    expect(book()).toBe(before);
    expect(S.audit[0]).toMatchObject({ action: 'STOCK_RECOUNTED', newData: { written: false, variants: [{ label: 'أسود', counted: 7 }, { label: 'كحلي', counted: 3 }, { label: 'رمادي', counted: 0 }] } });
  });

  it('a difference opens the sheet of this product in this warehouse with her figures, submitted — and no stock moves', async () => {
    const before = book();
    const r = await recount({ countedQuantity: 9, warehouseId: 'wA', variants: line(5, 3, 1) });
    expect(r).toMatchObject({ status: 200, body: { success: true, waits: true, warehouseId: 'wA' } });
    expect(book()).toBe(before);
    expect(S.m.data.stockCount).toHaveLength(1);
    expect(S.m.data.stockCount[0]).toMatchObject({ id: r.body.countId, warehouseId: 'wA', status: 'SUBMITTED', scope: 'CHOSEN', note: 'جرد نهاية الشهر', openedById: 'u1', submittedById: 'u1' });
    expect(S.m.data.stockCountLine).toHaveLength(1);
    expect(S.m.data.stockCountLine[0]).toMatchObject({ productId: HOODIE, counted: 9, expected: 10, countedById: 'u1' });
    expect(S.m.data.stockCountLineVariant.map((v) => [v.variantId, v.counted, v.expected])).toEqual([['v-black', 5, 7], ['v-navy', 3, 3], ['v-grey', 1, 0]]);
    expect(actions()).toEqual(['STOCK_RECOUNTED', 'STOCK_COUNT_OPENED', 'STOCK_COUNT_SUBMITTED']);
  });

  it('the counter is told there is a difference and never how much', async () => {
    const { body } = await recount({ countedQuantity: 9, warehouseId: 'wA', variants: line(5, 3, 1) });
    expect(body.message).toContain('اعتماد شخص تاني');
    expect('difference' in body).toBe(false);
    expect(body.message).not.toMatch(/\d/);
    // Nor does the audit line say it: the book's figures are on the sheet, for its approver.
    expect(JSON.stringify(S.audit)).not.toMatch(/"(expected|book|difference)"/);
  });

  it('two colours that cancel out are a difference, though the total matches', async () => {
    const r = await recount({ countedQuantity: 10, warehouseId: 'wA', variants: line(6, 4, 0) });
    expect(r.body.waits).toBe(true);
    expect(S.m.data.stockCount).toHaveLength(1);
  });

  it('the counter cannot approve; another person does, and each colour and the product’s total land on what was counted', async () => {
    const { body } = await recount({ countedQuantity: 9, warehouseId: 'wA', variants: line(5, 3, 1) });
    S.keys = ['inventory.count', 'inventory.count_approve'];
    expect(await approve(body.countId)).toMatchObject({ status: 403, body: { code: 'COUNTER_CANNOT_APPROVE' } });
    S.user = { ...S.user, id: 'u2' } as SessionUser;
    expect((await approve(body.countId)).status).toBe(200);
    expect(inA()).toEqual({ 'v-black': 5, 'v-navy': 3, 'v-grey': 1 });
    expect(counts()).toMatchObject({ 'v-black': 8, 'v-navy': 4, 'v-grey': 1 });
    expect(total()).toBe(13);
  });

  it('a parcel already with the courier is not expected on the shelf, of its colour', async () => {
    const left = { companyId: 'c1', storeId: 's1', status: 'SHIPPED', shippedAt: new Date(), sourceWarehouseId: 'wA', stockReservedAt: new Date(), stockConsumedAt: null };
    S.m.data.order = [{ id: 'o1', ...left }];
    S.m.data.orderItem = [{ id: 'i1', companyId: 'c1', orderId: 'o1', productId: HOODIE, quantity: 2, reservedQty: 2 }];
    S.m.data.orderItemVariant = [{ id: 'iv1', companyId: 'c1', orderItemId: 'i1', variantId: 'v-black', quantity: 2, freeQuantity: 0 }];
    expect((await recount({ countedQuantity: 8, warehouseId: 'wA', variants: line(5, 3, 0) })).body).toMatchObject({ success: true, difference: 0 });
  });

  it('NEGATIVE: without the count sheet’s key no sheet opens — she is told so, without a figure, and nothing is written', async () => {
    S.keys = ['inventory.adjust'];
    const before = book();
    const r = await recount({ countedQuantity: 9, warehouseId: 'wA', variants: line(5, 3, 1) });
    expect(r).toMatchObject({ status: 409, body: { code: 'COUNT_DIFFERENCE_NEEDS_SECOND_HAND' } });
    expect(r.body.error).not.toMatch(/\d/);
    expect('difference' in r.body).toBe(false);
    expect(S.m.data.stockCount).toEqual([]);
    expect(book()).toBe(before);
    // A match asks nothing more than the count itself.
    expect((await recount({ countedQuantity: 10, warehouseId: 'wA', variants: line(7, 3, 0) })).status).toBe(200);
  });

  it('NEGATIVE: while that sheet waits, the same warehouse is not counted again', async () => {
    await recount({ countedQuantity: 9, warehouseId: 'wA', variants: line(5, 3, 1) });
    expect((await recount({ countedQuantity: 9, warehouseId: 'wA', variants: line(5, 3, 1) })).body.code).toBe('WAREHOUSE_COUNTING');
    expect(S.m.data.stockCount).toHaveLength(1);
    expect((await recount({ countedQuantity: 4, warehouseId: 'wB', variants: line(3, 1, 0) })).body).toMatchObject({ difference: 0 });
  });

  it('the submit asks for one snapshot, and one that loses to a delivery is asked once more', async () => {
    const real = S.m.db.$transaction as (fn: unknown, o?: Row) => Promise<unknown>;
    const asked: Row[] = [];
    S.m.db.$transaction = async (fn: unknown, o?: Row) => {
      if (o?.isolationLevel) {
        asked.push(o);
        if (asked.length === 1) throw new Error('could not serialize access');
      }
      return real(fn, o);
    };
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => {});
    await recount({ countedQuantity: 9, warehouseId: 'wA', variants: line(5, 3, 1) });
    quiet.mockRestore();
    expect(asked.map((o) => o.isolationLevel)).toEqual(['RepeatableRead', 'RepeatableRead']);
    expect(S.m.data.stockCount.map((c) => c.status)).toEqual(['SUBMITTED']);
  });

  it('figures that could not be written leave no open sheet behind: the warehouse is not held', async () => {
    (S.m.db as Row).stockCountLineVariant.create = async () => {
      throw new Error('the connection dropped');
    };
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => {});
    expect((await recount({ countedQuantity: 9, warehouseId: 'wA', variants: line(5, 3, 1) })).status).toBe(500);
    quiet.mockRestore();
    expect(S.m.data.stockCount.map((c) => c.status)).toEqual(['VOIDED']);
    expect((await recount({ countedQuantity: 10, warehouseId: 'wA', variants: line(7, 3, 0) })).status).toBe(200);
  });

  it('a submit that does not go through leaves her figures on an open sheet, and says where to press', async () => {
    const t = (S.m.db as Row).stockCount;
    const real = t.update;
    t.update = async (a: Row) => {
      if (a.data.status === 'SUBMITTED') throw new Error('the connection dropped');
      return real(a);
    };
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => {});
    const r = await recount({ countedQuantity: 9, warehouseId: 'wA', variants: line(5, 3, 1) });
    quiet.mockRestore();
    expect(r).toMatchObject({ status: 200, body: { waits: true } });
    expect(r.body.message).toContain('سلّم الجرد');
    expect(S.m.data.stockCount[0].status).toBe('OPEN');
    expect(S.m.data.stockCountLine[0].counted).toBe(9);
    expect(actions()).not.toContain('STOCK_COUNT_SUBMITTED');
  });
});

describe('a store that is not placed', () => {
  beforeEach(() => world(false));

  it('the total and every colour are corrected together, at once', async () => {
    const r = await recount({ countedQuantity: 13, shownAvailable: 14, variants: line(8, 4, 1) });
    expect(r).toMatchObject({ status: 200, body: { success: true, difference: -1, balanceAfter: 13 } });
    expect(r.body.message).toContain('أسود من 10 إلى 8');
    expect(counts()).toMatchObject({ 'v-black': 8, 'v-navy': 4, 'v-grey': 1 });
    expect(total()).toBe(13);
    expect(S.m.data.inventoryMovement).toHaveLength(1);
    expect(S.m.data.inventoryMovement[0]).toMatchObject({ type: 'MANUAL_ADJUSTMENT', quantity: -1 });
    expect(S.m.data.inventoryMovement[0].reason).toContain('الألوان: أسود من 10 إلى 8 · رمادي من 0 إلى 1');
    expect(S.audit[0].newData.variants).toEqual([{ variantId: 'v-black', label: 'أسود', available: 10, counted: 8 }, { variantId: 'v-grey', label: 'رمادي', available: 0, counted: 1 }]);
    expect(S.m.data.stockCount).toEqual([]);
  });

  it('the total matches and the colours do not: only the colours move, and the audit says it', async () => {
    const r = await recount({ countedQuantity: 14, variants: line(9, 5, 0) });
    expect(r).toMatchObject({ status: 200, body: { difference: 0, balanceAfter: 14 } });
    expect(counts()).toMatchObject({ 'v-black': 9, 'v-navy': 5, 'v-grey': 0 });
    expect(total()).toBe(14);
    expect(S.m.data.inventoryMovement).toEqual([]);
    expect(S.audit).toHaveLength(1);
  });

  it('the colours’ rows are locked last, after the product’s stock lock', async () => {
    await recount({ countedQuantity: 13, variants: line(9, 4, 0) });
    const stock = S.m.locks.findIndex((l) => /advisory/i.test(l));
    const rows = S.m.locks.findIndex((l) => /product_variants/.test(l));
    expect(stock).toBeGreaterThanOrEqual(0);
    expect(rows).toBeGreaterThan(stock);
  });

  it('a full match writes nothing at all', async () => {
    const before = book();
    expect((await recount({ countedQuantity: 14, variants: line(10, 4, 0) })).body.message).toContain('مطابق');
    expect(book()).toBe(before);
    expect(S.audit).toEqual([]);
  });

  it('what open orders hold of a colour stays on its count: the available is what was typed', async () => {
    S.m.data.order = [{ id: 'o1', companyId: 'c1', storeId: 's1', status: 'CONFIRMED', stockReservedAt: new Date(), stockConsumedAt: null }];
    S.m.data.orderItem = [{ id: 'i1', companyId: 'c1', orderId: 'o1', productId: HOODIE, quantity: 3, reservedQty: 3 }];
    S.m.data.orderItemVariant = [{ id: 'iv1', companyId: 'c1', orderItemId: 'i1', variantId: 'v-black', quantity: 3, freeQuantity: 0 }];
    // Available: 14 − 3 = 11 — black 7, navy 4, grey 0.
    expect((await recount({ countedQuantity: 11, shownAvailable: 11, variants: line(7, 4, 0) })).body).toMatchObject({ difference: 0 });
    expect(counts()['v-black']).toBe(10);
    await recount({ countedQuantity: 10, shownAvailable: 11, variants: line(6, 4, 0) });
    expect(counts()['v-black']).toBe(9);
    expect(total()).toBe(13);
  });

  it('a failure while the colours are written takes the product’s correction back with it', async () => {
    const before = book();
    const t = (S.m.db as Row).productVariant;
    t.updateMany = async () => {
      throw new Error('the connection dropped');
    };
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => {});
    expect((await recount({ countedQuantity: 13, variants: line(9, 4, 0) })).status).toBe(500);
    quiet.mockRestore();
    expect(book()).toBe(before);
  });

  it('the store is placed between the question and the lock: one person writes nothing', async () => {
    const t = (S.m.db as Row).warehousePlacement;
    const real = t.findUnique;
    let asked = 0;
    t.findUnique = async (a: Row) => (++asked === 1 ? real(a) : { id: 'pl1' });
    const before = book();
    expect(await recount({ countedQuantity: 13, variants: line(9, 4, 0) })).toMatchObject({ status: 409, body: { code: 'WAREHOUSE_REQUIRED' } });
    expect(book()).toBe(before);
  });

  it('a surplus never costed is refused in words, and no colour moves', async () => {
    S.m.data.productionBatch = [];
    const before = counts();
    expect((await recount({ countedQuantity: 3, variants: line(3, 0, 0) })).body.code).toBe('UNIT_COST_REQUIRED');
    expect(counts()).toEqual(before);
  });
});

describe.each([true, false])('NEGATIVE: what is refused writes nothing (placed: %s)', (placed) => {
  it.each([
    ['no colours at all (a page opened before the table)', { countedQuantity: 9 }, 'VARIANTS_REQUIRED'],
    ['an empty list', { countedQuantity: 9, variants: [] }, 'VARIANTS_REQUIRED'],
    ['a colour left out — «ما انعدّ» is not zero', { countedQuantity: 9, variants: line(6, 3, 0).slice(0, 2) }, 'VARIANTS_REQUIRED'],
    ['a sum that is not the quantity', { countedQuantity: 8, variants: line(6, 3, 0) }, 'VARIANTS_SUM'],
    ['a colour twice', { countedQuantity: 9, variants: [...line(6, 3, 0), { variantId: 'v-grey', quantity: 0 }] }, 'VARIANT_TWICE'],
    ['another product’s colour', { countedQuantity: 9, variants: [...line(6, 3, 0), { variantId: 'v-other', quantity: 0 }] }, 'VARIANT_NOT_FOUND'],
    ['half a piece', { countedQuantity: 9, variants: line(5.5, 3.5, 0) }, undefined],
  ] as [string, Row, string | undefined][])('%s', async (_what, body, code) => {
    world(placed);
    const before = book();
    const r = await recount({ ...(placed ? { warehouseId: 'wA' } : {}), ...body });
    expect([r.status, r.body.code]).toEqual([400, code]);
    expect(r.body.error).toMatch(/[؀-ۿ]/);
    expect(book()).toBe(before);
    expect(S.m.data.stockCount).toEqual([]);
    expect(S.audit).toEqual([]);
  });
});

it('a colour left out is named in the refusal', async () => {
  expect((await recount({ countedQuantity: 9, warehouseId: 'wA', variants: line(6, 3, 0).slice(0, 2) })).body.error).toContain('رمادي');
});

describe('a colour switched off while pieces of it are still there', () => {
  it('is asked too — leaving it out would write its pieces off', async () => {
    world(false);
    S.m.data.productVariant.find((v) => v.id === 'v-old')!.onHand = 2;
    expect((await recount({ countedQuantity: 14, variants: line(10, 4, 0) })).body).toMatchObject({ code: 'VARIANTS_REQUIRED' });
    expect((await recount({ countedQuantity: 14, variants: [...line(10, 4, 0), { variantId: 'v-old', quantity: 0 }] })).status).toBe(200);
    expect(counts()['v-old']).toBe(0);
  });
});

describe('a product without options', () => {
  it.each([true, false])('is counted with one number, and its combinations are not touched (placed: %s)', async (placed) => {
    world(placed);
    const r = await recount({ productId: PLAIN, countedQuantity: 6, ...(placed ? { warehouseId: 'wA' } : {}) });
    expect(r).toMatchObject({ status: 200, body: { difference: 0 } });
    expect(S.m.touched.filter((t) => /ariant/.test(t))).toEqual([]);
  });

  it('a difference in a store that is not placed is written without its combinations ever being read', async () => {
    world(false);
    const never = async () => {
      throw new Error('a product without options asked about combinations');
    };
    Object.assign((S.m.db as Row).productVariant, { findMany: never, findFirst: never, updateMany: never });
    Object.assign((S.m.db as Row).orderItemVariant, { groupBy: never });
    const r = await recount({ productId: PLAIN, countedQuantity: 4 });
    expect(r).toEqual({ status: 200, body: { success: true, difference: -2, balanceAfter: 4 } });
    expect(S.m.data.inventoryMovement[0].reason).toBe('جرد المتاح: عُدّ 4 والنظام 6 (الرف 6، محجوز 0) — جرد نهاية الشهر');
    expect('variants' in S.audit[0].newData).toBe(false);
  });

  it('a difference in a placed store answers as it always did: nothing written, no sheet', async () => {
    const r = await recount({ productId: PLAIN, countedQuantity: 5, warehouseId: 'wA' });
    expect(r).toMatchObject({ status: 409, body: { code: 'COUNT_DIFFERENCE_NEEDS_SECOND_HAND', difference: -1 } });
    expect(S.m.data.stockCount).toEqual([]);
  });

  it('NEGATIVE: naming a colour on it is refused', async () => {
    expect((await recount({ productId: PLAIN, countedQuantity: 6, warehouseId: 'wA', variants: [{ variantId: 'v-black', quantity: 6 }] })).body.code).toBe('VARIANTS_NOT_ALLOWED');
  });
});

describe('GET /api/inventory/receive-options?for=count — the rows of the window', () => {
  const ask = async (id: string) => {
    const res = await OPTIONS(new Request(`http://x/api/inventory/receive-options?product=${id}&for=count`));
    return { status: res.status, body: await res.json() };
  };

  it('the colours and NO figure of what the system holds — for anybody, the approver too', async () => {
    S.keys = ['inventory.adjust', 'inventory.count_approve'];
    S.m.data.productVariant.find((v) => v.id === 'v-old')!.onHand = 2;
    expect(await ask(HOODIE)).toEqual({
      status: 200,
      body: {
        combinations: [
          { variantId: 'v-black', label: 'أسود' },
          { variantId: 'v-navy', label: 'كحلي' },
          { variantId: 'v-grey', label: 'رمادي' },
          { variantId: 'v-old', label: 'زهري' },
        ],
      },
    });
  });

  it('every colour switched off: no rows — one box, like any other product', async () => {
    for (const v of S.m.data.productVariant) v.status = 'ARCHIVED';
    expect((await ask(HOODIE)).body.combinations).toEqual([]);
  });

  it('NEGATIVE: without «inventory.adjust» nothing is said; a product of another store is not found', async () => {
    expect((await ask('product-nowhere')).status).toBe(404);
    S.keys = ['inventory.view', 'inventory.count'];
    expect((await ask(HOODIE)).status).toBe(403);
  });
});
