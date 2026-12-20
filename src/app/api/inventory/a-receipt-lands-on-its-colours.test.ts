import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SessionUser } from '@/types/auth';
import type { Row } from '@/lib/stock-transfers.memory-db.test';

/**
 * A RECEIPT LANDS ON ITS COLOURS (the owner, 20/12: «جدول يظهرلي كل لون… وتلقائيا رح يدخلهم للمخزن بناءً على صنف اللون»).
 *
 * `POST /api/inventory` (action receive) over the shared in-memory database, whose transaction is all or nothing:
 *   - a placed store: each named colour rises in THAT warehouse, the colour's total is the sum of its places, one `RECEIPT`
 *     line per colour carries the batch's id; the batch and the product's ledger line rise by the sum, as before;
 *   - a store that is not placed: the colour's own count rises;
 *   - what is refused writes nothing at all;
 *   - a product without options is received exactly as before — its combinations are not even asked about.
 * `GET /api/inventory/receive-options` says the rows of the window under the receive door's own key.
 */

const S = vi.hoisted(() => ({
  user: { id: 'u1', role: 'CUSTOM', companyId: 'c1' } as unknown as SessionUser,
  keys: ['inventory.adjust'] as string[],
  m: null as unknown as { db: Record<string, unknown>; data: Record<string, Row[]>; touched: string[]; locks: string[] },
  audit: [] as Row[],
  shelf: null as Row | null,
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
  warehousesReachedBy: async (_u: unknown, _c: unknown, ws: { id: string }[]) => ws.filter((w) => S.reach.includes(w.id)),
}));
vi.mock('@/lib/variant-shelf', async (orig) => ({ ...(await orig<typeof import('@/lib/variant-shelf')>()), readVariantShelf: async () => S.shelf }));
vi.mock('@/lib/audit', () => ({ logAudit: async (e: Row) => void S.audit.push(e) }));

import { memoryDb } from '@/lib/stock-transfers.memory-db.test';
import { POST } from './route';
import { GET as OPTIONS } from './receive-options/route';

const HOODIE = 'product-hoodie';
const PLAIN = 'product-plain-1';
const options = JSON.stringify([{ id: 'o1', name: 'اللون', values: ['black', 'navy', 'grey'].map((id) => ({ id, label: id })) }]);
const variant = (id: string, label: string, onHand: number, over: Row = {}): Row => ({
  id, companyId: 'c1', productId: HOODIE, label, optionValues: JSON.stringify([id]), onHand, status: 'ACTIVE', sortOrder: 0, sku: null, priceDelta: 0, ...over,
});

function world(placed: boolean) {
  S.m = memoryDb({
    country: [{ id: 'k1', companyId: 'c1', isActive: true, minorUnit: 2 }],
    store: [{ id: 's1', companyId: 'c1', countryId: 'k1', name: 'المتجر' }],
    warehouse: [
      { id: 'wA', companyId: 'c1', countryId: 'k1', name: 'أ', isActive: true },
      { id: 'wB', companyId: 'c1', countryId: 'k1', name: 'ب', isActive: true },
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
          { id: 'p3', companyId: 'c1', variantId: 'v-navy', warehouseId: 'wB', onHand: 4, inTransitTransferId: null },
        ]
      : [],
    productionBatch: [
      {
        id: 'b1', companyId: 'c1', storeId: 's1', productId: HOODIE, batchNumber: 'OLD-1', quantityProduced: 14, quantitySold: 0, quantityRemaining: 14,
        quantityMovedIn: 0, quantityMovedOut: 0, costPerUnit: 5, productionDate: new Date('2026-10-01'), createdAt: new Date('2026-10-01'), status: 'COMPLETED',
        warehouseId: placed ? 'wA' : null, inTransitTransferId: null, splitFromBatchId: null,
      },
    ],
  }) as never;
}

const receive = async (body: Row) => {
  const res = await POST(new Request('http://x/api/inventory', { method: 'POST', body: JSON.stringify({ action: 'receive', productId: HOODIE, unitCost: 6, ...body }) }));
  return { status: res.status, body: await res.json() };
};
const counts = () => Object.fromEntries(S.m.data.productVariant.map((v) => [v.id, v.onHand]));
const places = () => S.m.data.productVariantStock.map((p) => [p.variantId, p.warehouseId, p.onHand]);
const three = [{ variantId: 'v-black', quantity: 5 }, { variantId: 'v-grey', quantity: 2 }];
/** Everything a receipt could write, as it stands. */
const book = () => JSON.stringify([S.m.data.productionBatch, S.m.data.inventoryMovement, S.m.data.productVariant, S.m.data.productVariantStock, S.m.data.variantStockMovement]);

beforeEach(() => {
  S.keys = ['inventory.adjust'];
  S.audit = [];
  S.shelf = null;
  S.reach = ['wA', 'wB'];
  world(true);
});

describe('a store placed in warehouses', () => {
  it('each colour rises in the warehouse the goods landed in, and only there; the product rises by the sum', async () => {
    const r = await receive({ quantity: 7, warehouseId: 'wA', variants: three });
    expect(r).toMatchObject({ status: 200, body: { success: true, balanceAfter: 21 } });
    expect(counts()).toMatchObject({ 'v-black': 15, 'v-navy': 4, 'v-grey': 2 });
    expect(places()).toEqual([['v-black', 'wA', 12], ['v-black', 'wB', 3], ['v-navy', 'wB', 4], ['v-grey', 'wA', 2]]);
    const batch = S.m.data.productionBatch.at(-1)!;
    expect(batch).toMatchObject({ productId: HOODIE, quantityRemaining: 7, costPerUnit: 6, warehouseId: 'wA' });
  });

  it('who, when, how many of each: a RECEIPT line per colour with the batch’s id, and the product’s line names them', async () => {
    await receive({ quantity: 7, warehouseId: 'wA', note: 'من المورّد', variants: three });
    const batch = S.m.data.productionBatch.at(-1)!;
    expect(S.m.data.variantStockMovement.map((l) => [l.variantId, l.type, l.quantity, l.warehouseId, l.referenceId, l.createdById])).toEqual([
      ['v-black', 'RECEIPT', 5, 'wA', batch.id, 'u1'],
      ['v-grey', 'RECEIPT', 2, 'wA', batch.id, 'u1'],
    ]);
    expect(S.m.data.inventoryMovement).toHaveLength(1);
    expect(S.m.data.inventoryMovement[0]).toMatchObject({ type: 'PRODUCTION', quantity: 7, warehouseId: 'wA', reason: 'من المورّد — أسود 5 · رمادي 2' });
    // The batch keeps the person's own note, without the list.
    expect(batch.notes).toBe('من المورّد');
    expect(S.audit[0].newData).toMatchObject({ quantity: 7, variants: [{ label: 'أسود', quantity: 5 }, { label: 'رمادي', quantity: 2 }] });
  });

  it('no note: the line says «استلام بضاعة» and the colours', async () => {
    await receive({ quantity: 7, warehouseId: 'wA', variants: three });
    expect(S.m.data.inventoryMovement[0].reason).toBe('استلام بضاعة — أسود 5 · رمادي 2');
  });

  it('a colour counted before the store was placed keeps its old pieces «بلا مكان» and adds the new ones to the warehouse', async () => {
    S.m.data.productVariantStock.splice(2, 1);
    await receive({ quantity: 3, warehouseId: 'wA', variants: [{ variantId: 'v-navy', quantity: 3 }] });
    expect(counts()['v-navy']).toBe(7);
    expect(places().filter(([v]) => v === 'v-navy')).toEqual([['v-navy', null, 4], ['v-navy', 'wA', 3]]);
  });

  it('the combination rows are locked after the product’s stock lock', async () => {
    await receive({ quantity: 7, warehouseId: 'wA', variants: three });
    const stock = S.m.locks.findIndex((l) => /advisory/i.test(l));
    const rows = S.m.locks.findIndex((l) => /product_variants/.test(l));
    expect(stock).toBeGreaterThanOrEqual(0);
    expect(rows).toBeGreaterThan(stock);
  });
});

describe('a store that is not placed', () => {
  it('each colour’s own count rises; no place and no place-ledger row is written', async () => {
    world(false);
    const r = await receive({ quantity: 7, variants: three });
    expect(r).toMatchObject({ status: 200, body: { balanceAfter: 21 } });
    expect(counts()).toMatchObject({ 'v-black': 15, 'v-navy': 4, 'v-grey': 2 });
    expect(S.m.data.productVariantStock).toEqual([]);
    expect(S.m.data.variantStockMovement).toEqual([]);
    expect(S.m.data.inventoryMovement[0].reason).toBe('استلام بضاعة — أسود 5 · رمادي 2');
  });
});

describe('NEGATIVE: what is refused writes nothing', () => {
  it.each([
    ['no colours at all (a page opened before the table)', { quantity: 7 }, 400, 'VARIANTS_REQUIRED'],
    ['an empty list', { quantity: 7, variants: [] }, 400, 'VARIANTS_REQUIRED'],
    ['a sum that is not the quantity', { quantity: 8, variants: three }, 400, 'VARIANTS_SUM'],
    ['a colour twice', { quantity: 7, variants: [{ variantId: 'v-black', quantity: 5 }, { variantId: 'v-black', quantity: 2 }] }, 400, 'VARIANT_TWICE'],
    ['another product’s colour', { quantity: 7, variants: [{ variantId: 'v-other', quantity: 7 }] }, 400, 'VARIANT_NOT_FOUND'],
    ['a colour that is switched off', { quantity: 7, variants: [{ variantId: 'v-old', quantity: 7 }] }, 400, 'VARIANT_NOT_FOUND'],
    ['a zero', { quantity: 5, variants: [{ variantId: 'v-black', quantity: 5 }, { variantId: 'v-grey', quantity: 0 }] }, 400, undefined],
    ['half a piece', { quantity: 5, variants: [{ variantId: 'v-black', quantity: 5.5 }] }, 400, undefined],
  ] as [string, Row, number, string | undefined][])('%s', async (_what, body, status, code) => {
    const before = book();
    const r = await receive({ warehouseId: 'wA', ...body });
    expect([r.status, r.body.code]).toEqual([status, code]);
    expect(r.body.error).toMatch(/[؀-ۿ]/);
    expect(book()).toBe(before);
    expect(S.audit).toEqual([]);
  });

  it('a page opened before the table is told to refresh', async () => {
    expect((await receive({ quantity: 7, warehouseId: 'wA' })).body.error).toContain('حدّث الصفحة');
  });

  it('a warehouse she does not reach, and no warehouse: the colours do not move either', async () => {
    S.reach = ['wB'];
    const before = book();
    expect((await receive({ quantity: 7, warehouseId: 'wA', variants: three })).body.code).toBe('WAREHOUSE_NOT_REACHED');
    expect((await receive({ quantity: 7, variants: three })).body.code).toBe('WAREHOUSE_REQUIRED');
    expect(book()).toBe(before);
  });

  it('a failure while the colours are being written takes the batch back with it', async () => {
    const before = book();
    const table = (S.m.db as Row).variantStockMovement;
    const real = table.create;
    let n = 0;
    table.create = async (a: Row) => {
      if (++n === 2) throw new Error('the connection dropped');
      return real(a);
    };
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => {});
    expect((await receive({ quantity: 7, warehouseId: 'wA', variants: three })).status).toBe(500);
    quiet.mockRestore();
    expect(book()).toBe(before);
  });
});

describe('a product without options', () => {
  it('is received with one number, its ledger line as always, and its combinations are not touched', async () => {
    const r = await receive({ productId: PLAIN, quantity: 9, warehouseId: 'wA' });
    expect(r).toMatchObject({ status: 200, body: { balanceAfter: 9 } });
    expect(S.m.data.inventoryMovement[0].reason).toBe('استلام بضاعة');
    expect(S.m.touched.filter((t) => /ariant/.test(t))).toEqual([]);
    expect('variants' in S.audit[0].newData).toBe(false);
  });

  it('NEGATIVE: naming a colour on it is refused', async () => {
    expect((await receive({ productId: PLAIN, quantity: 9, warehouseId: 'wA', variants: [{ variantId: 'v-black', quantity: 9 }] })).body.code).toBe('VARIANTS_NOT_ALLOWED');
  });

  it('options whose colours are all switched off: one number, like any other', async () => {
    for (const v of S.m.data.productVariant) v.status = 'ARCHIVED';
    expect((await receive({ quantity: 9, warehouseId: 'wA' })).status).toBe(200);
  });
});

describe('GET /api/inventory/receive-options — the rows of the window', () => {
  const ask = async (id: string) => {
    const res = await OPTIONS(new Request(`http://x/api/inventory/receive-options?product=${id}`));
    return { status: res.status, body: await res.json() };
  };

  it('the colours on sale in their order, with the shelf of each warehouse she reaches — never the count with the courier’s pieces', async () => {
    S.reach = ['wA'];
    const f = (onHand: number, offShelf: number) => ({ onHand, offShelf, onShelf: onHand - offShelf });
    S.shelf = { combinations: { 'v-black': f(10, 3), 'v-navy': f(4, 0), 'v-grey': f(0, 0) }, warehouses: { wA: { 'v-black': f(7, 2), 'v-navy': f(0, 0), 'v-grey': f(0, 0) } }, gap: null };
    expect(await ask(HOODIE)).toEqual({
      status: 200,
      body: {
        combinations: [
          { variantId: 'v-black', label: 'أسود', warehouses: { wA: 5 } },
          { variantId: 'v-navy', label: 'كحلي', warehouses: { wA: 0 } },
          { variantId: 'v-grey', label: 'رمادي', warehouses: { wA: 0 } },
        ],
      },
    });
  });

  it('figures that could not be read are null, not zero — and the rows still come', async () => {
    const r = await ask(HOODIE);
    expect(r.body.combinations[0]).toEqual({ variantId: 'v-black', label: 'أسود', warehouses: { wA: null, wB: null } });
  });

  it('a warehouse under count tells no figure to who counts blind — only to who approves counts', async () => {
    const f = (n: number) => ({ onHand: n, offShelf: 0, onShelf: n });
    S.shelf = { combinations: { 'v-black': f(10) }, warehouses: { wA: { 'v-black': f(7) }, wB: { 'v-black': f(3) } }, gap: null };
    S.m.data.stockCount = [{ id: 'sc1', companyId: 'c1', storeId: 's1', warehouseId: 'wA', status: 'OPEN' }];
    S.keys = ['inventory.adjust', 'inventory.count'];
    // And no whole-store figure beside them: 10 − 3 would say the hidden 7.
    expect((await ask(HOODIE)).body.combinations[0]).toEqual({ variantId: 'v-black', label: 'أسود', warehouses: { wA: null, wB: 3 } });
    S.keys = ['inventory.adjust', 'inventory.count_approve'];
    expect((await ask(HOODIE)).body.combinations[0].warehouses).toEqual({ wA: 7, wB: 3 });
  });

  it('a store that is not placed answers no warehouses', async () => {
    world(false);
    S.shelf = { combinations: { 'v-black': { onHand: 10, offShelf: 3, onShelf: 7 } }, warehouses: {}, gap: null };
    expect((await ask(HOODIE)).body.combinations[0]).toEqual({ variantId: 'v-black', label: 'أسود', onShelf: 7 });
  });

  it('NEGATIVE: without «inventory.adjust» nothing is said; a product of another store is not found', async () => {
    expect((await ask('product-nowhere')).status).toBe(404);
    expect((await ask('')).status).toBe(404);
    S.keys = ['inventory.view', 'products.view'];
    expect((await ask(HOODIE)).status).toBe(403);
  });
});
