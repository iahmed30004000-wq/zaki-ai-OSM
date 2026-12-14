import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CO, STORE, memoryDb, world, type Tables } from '@/lib/stock-buckets.memory-db.test';

/**
 * ═════════════════════════════════════════════════════════════════
 * THE LIST AND THE PAGE SAY WHERE THE PIECES ARE — ONE READING, TWO DOORS (the owner, 13/12)
 *
 * «بالمستودع 284 … والجرد 208»: `unitsOnHand` is the batches' units, which stay on the books until a delivery takes them off — so
 * they include what the courier holds. The catalogue's door (`GET /api/products/stats`) and the product's own (`GET …/[id]/stock`)
 * now both say where each piece is, from the same reader (`stock-buckets-page.ts`), and:
 *
 *  · for the hoodie — 284 on the books, 125 held (65 with the courier, 27 coming back, 33 booked) — the list's row says 192 in the
 *    warehouse and 92 shipped, the page's tiles say the very same, and the card says the sum;
 *  · `unitsOnHand` and the value of the stock do not move (the goods with the courier are still ours);
 *  · every product of the catalogue is in `stock`, zeros included, or the whole key is out (the buckets could not be read) — never
 *    the old number in the new one's place;
 *  · the per-product figures travel with the units (everybody who may see the catalogue); the cards stay behind `insights.view`;
 *  · ONE read for the whole catalogue, not one per product; nothing is read for a caller who is refused.
 * ═════════════════════════════════════════════════════════════════
 */

const { db, requireContext, requirePermission, getPermissionScope, maySeeCost, productCost, productCosts, mayReadInsights, deliveredUnitsByProduct } =
  vi.hoisted(() => ({
    db: {} as Record<string, unknown>,
    requireContext: vi.fn(),
    requirePermission: vi.fn(),
    getPermissionScope: vi.fn(),
    maySeeCost: vi.fn(),
    productCost: vi.fn(),
    productCosts: vi.fn(),
    mayReadInsights: vi.fn(),
    deliveredUnitsByProduct: vi.fn(),
  }));

vi.mock('@/lib/db', () => ({ db }));
vi.mock('@/lib/geo-context', () => ({ requireContext: (...a: unknown[]) => requireContext(...a) }));
vi.mock('@/lib/authorization', () => ({
  requirePermission: (...a: unknown[]) => requirePermission(...a),
  getPermissionScope: (...a: unknown[]) => getPermissionScope(...a),
}));
vi.mock('@/lib/cost-visibility', () => ({ maySeeCost: (...a: unknown[]) => maySeeCost(...a), withoutCost: (b: unknown) => b }));
vi.mock('@/lib/insights-key', () => ({ mayReadInsights: (...a: unknown[]) => mayReadInsights(...a) }));
vi.mock('@/lib/product-cost', () => ({
  productCost: (...a: unknown[]) => productCost(...a),
  productCosts: (...a: unknown[]) => productCosts(...a),
}));
vi.mock('@/lib/product-sold', () => ({ deliveredUnitsByProduct: (...a: unknown[]) => deliveredUnitsByProduct(...a) }));

import { GET as STATS } from './stats/route';
import { GET as STOCK } from './[id]/stock/route';

const HOODIE = 'prod-hoodie';
const MUG = 'prod-mug';
const CAP = 'prod-cap';

/**
 * The shop: a hoodie (the owner's case), a mug whose 40 pieces are ALL with the courier (nothing left in the building), and a cap
 * nobody ever stocked.
 */
function shop(): Tables {
  const w = world();
  w.shelf(HOODIE, 284);
  w.order({ status: 'SHIPPED', stamped: true, lines: [{ product: HOODIE, qty: 65 }] });
  w.order({ status: 'RETURNED', stamped: true, lines: [{ product: HOODIE, qty: 27 }] });
  w.order({ lines: [{ product: HOODIE, qty: 33 }] });
  w.shelf(MUG, 40);
  w.order({ status: 'OUT_FOR_DELIVERY', stamped: true, lines: [{ product: MUG, qty: 40 }] });
  return w.t;
}

const PRODUCTS = [
  { id: HOODIE, status: 'ACTIVE', categoryId: 'c1' },
  { id: MUG, status: 'ACTIVE', categoryId: null },
  { id: CAP, status: 'ACTIVE', categoryId: 'c1' },
];

function plant(t: Tables, o: { failTransaction?: boolean } = {}) {
  for (const key of Object.keys(db)) delete db[key];
  const tables = memoryDb(t);
  const transaction = vi.fn(async (fn: (tx: unknown) => Promise<unknown>) => {
    if (o.failTransaction) throw new Error('P2028');
    return fn({ ...tables, $executeRawUnsafe: vi.fn(async () => 0), $queryRaw: vi.fn(async () => []) });
  });
  Object.assign(db, tables, {
    // The catalogue's own scope filter is honoured (`where.id.in` of a SPECIFIC grant), so a test can tell who was left out.
    product: {
      findMany: vi.fn(async (args?: { where?: { id?: { in?: string[] } } }) => {
        const only = args?.where?.id?.in;
        return only ? PRODUCTS.filter((p) => only.includes(p.id)) : PRODUCTS;
      }),
      findFirst: vi.fn(async () => ({ id: HOODIE, sourceType: 'PURCHASED' })),
    },
    productFixedCost: { findMany: vi.fn(async () => []) },
    $transaction: transaction,
  });
  return { transaction };
}

const stats = async () => {
  const res = await STATS();
  return { status: res.status, body: (await res.json()) as any };
};
const page = async (id = HOODIE) => {
  const res = await STOCK(new Request(`http://localhost/api/products/${id}/stock`), { params: Promise.resolve({ id }) });
  return (await res.json()) as any;
};

beforeEach(() => {
  vi.clearAllMocks();
  requireContext.mockResolvedValue({ user: { id: 'u1', role: 'MODERATOR' }, companyId: CO, storeId: STORE, country: { currencyCode: 'SYP' } });
  requirePermission.mockResolvedValue(undefined);
  getPermissionScope.mockReturnValue({ scope: 'ALL_COMPANY' });
  maySeeCost.mockReturnValue(false);
  mayReadInsights.mockReturnValue(true);
  // the batches' units: the hoodie's 284 and the mug's 40 — the courier's pieces are still on the books
  productCosts.mockResolvedValue(
    new Map([
      [HOODIE, { onHand: 284, average: 10, nextOut: 10, stockValue: 2840, batchCount: 3 }],
      [MUG, { onHand: 40, average: 2, nextOut: 2, stockValue: 80, batchCount: 1 }],
    ])
  );
  productCost.mockResolvedValue({ onHand: 284, average: 10, nextOut: 10, stockValue: 2840, batchCount: 3 });
  deliveredUnitsByProduct.mockResolvedValue(new Map([[HOODIE, 22]]));
});

describe('the hoodie, read by both doors', () => {
  it('the list’s row says 192 in the warehouse and 92 shipped — and the page’s tiles say the very same', async () => {
    plant(shop());
    const { body } = await stats();
    const buckets = (await page()).buckets;
    expect(body.stock[HOODIE]).toEqual({ inWarehouse: 192, shipped: 92 });
    expect(buckets).toMatchObject({ inWarehouse: body.stock[HOODIE].inWarehouse, shipped: { total: body.stock[HOODIE].shipped } });
  });

  it('EVERY product of the catalogue is in `stock`, zeros included: a mug that is all with the courier, a cap nobody stocked', async () => {
    plant(shop());
    const { body } = await stats();
    expect(Object.keys(body.stock).sort()).toEqual([CAP, HOODIE, MUG].sort());
    expect(body.stock[MUG]).toEqual({ inWarehouse: 0, shipped: 40 });
    expect(body.stock[CAP]).toEqual({ inWarehouse: 0, shipped: 0 });
  });

  it('the cards add them up: 192 in the warehouse (the positive ones), 132 with the couriers — and «نافد» is «nothing in the building»: the mug and the cap', async () => {
    plant(shop());
    const { body } = await stats();
    expect(body.totals).toMatchObject({ unitsInWarehouse: 192, unitsShipped: 132, outOfStock: 2 });
  });

  it('`unitsOnHand` is what it always was — the batches’ units, the courier’s included — and so is the value of the stock', async () => {
    maySeeCost.mockReturnValue(true);
    plant(shop());
    const { body } = await stats();
    expect(body.totals).toMatchObject({ unitsOnHand: 324, stockValue: 2920, unitsSold: 22 });
  });
});

describe('who is told what', () => {
  it('the per-product figures travel with the units, to a caller who may see the catalogue; the cards (`totals`, `top`) stay behind `insights.view`', async () => {
    mayReadInsights.mockReturnValue(false);
    plant(shop());
    const { body } = await stats();
    expect(Object.keys(body).sort()).toEqual(['stock', 'unitsSold']);
    expect(body.stock[HOODIE]).toEqual({ inWarehouse: 192, shipped: 92 });
  });

  it('a grant for ONE product (SPECIFIC) is told that product only — the sums, the units sold and the reader all stay inside the grant', async () => {
    getPermissionScope.mockReturnValue({ scope: 'SPECIFIC', scopeIds: [MUG] });
    plant(shop());
    const { status, body } = await stats();
    expect(status).toBe(200);
    expect(Object.keys(body.stock)).toEqual([MUG]);
    expect(body.stock[MUG]).toEqual({ inWarehouse: 0, shipped: 40 });
    // the hoodie's 192 and 92 are in nobody's sum here
    expect(body.totals).toMatchObject({ unitsInWarehouse: 0, unitsShipped: 40, outOfStock: 1 });
    expect(deliveredUnitsByProduct).toHaveBeenCalledWith(db, expect.objectContaining({ productIds: [MUG] }));
  });

  it('a caller the catalogue refuses is told in Arabic, and nothing is read', async () => {
    getPermissionScope.mockReturnValue(null);
    const { transaction } = plant(shop());
    const { status, body } = await stats();
    expect(status).toBe(403);
    expect(body.errorAr).toBeTruthy();
    expect(transaction).not.toHaveBeenCalled();
  });
});

describe('the buckets could not be read', () => {
  it('`stock` and its sums are LEFT OUT — not zero, not the old number — and the rest of the answer is what it was', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    plant(shop(), { failTransaction: true });
    const { status, body } = await stats();
    expect(status).toBe(200);
    expect('stock' in body).toBe(false);
    expect('unitsInWarehouse' in body.totals).toBe(false);
    expect('unitsShipped' in body.totals).toBe(false);
    // with no buckets «out of stock» is the old rule — nothing on hand (the cap): the mug still has 40 on the books
    expect(body.totals).toMatchObject({ unitsOnHand: 324, outOfStock: 1, unitsSold: 22 });
    expect(body.unitsSold).toEqual({ [HOODIE]: 22 });
  });

  it('and the page’s door goes on without `buckets`, with the figures it had', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    plant(shop(), { failTransaction: true });
    const body = await page();
    expect('buckets' in body).toBe(false);
    expect(body).toMatchObject({ onHand: 284, reserved: 125, available: 159 });
  });
});

describe('what it costs', () => {
  it('ONE read-only transaction for the whole catalogue — not one per product', async () => {
    const { transaction } = plant(shop());
    await stats();
    expect(transaction).toHaveBeenCalledTimes(1);
  });
});
