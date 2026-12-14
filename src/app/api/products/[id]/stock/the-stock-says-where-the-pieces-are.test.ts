import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CO, STORE, memoryDb, world, type Tables } from '@/lib/stock-buckets.memory-db.test';

/**
 * ═════════════════════════════════════════════════════════════════
 * GET /api/products/[id]/stock — WHERE THE PIECES ARE (the owner, 13/12)
 *
 * «بالمستودع 284 · محجوز 125 · متاح 159» — and the shelf held 208. The door's old figures are word for word what they were; BESIDE
 * them it now says where each piece is (`buckets`):
 *
 *  · the hoodie: 284 on the books, 125 held (65 with the courier, 27 coming back, 33 confirmed and still in the building) → 159
 *    free · 33 booked · 92 shipped · 192 in the warehouse · 284 owned — the page reads this, and adds nothing up;
 *  · the old fields do not move (`onHand` 284, `reserved` 125, `available` 159 — other screens read them);
 *  · a read that fails leaves the key OUT, never zero, and the door still answers;
 *  · it is the STOCK key's, not the cost key's: a caller who may not see what goods cost still sees where the pieces are, and no cost.
 * ═════════════════════════════════════════════════════════════════
 */

const { db, requireContext, requirePermission, maySeeCost, productCost } = vi.hoisted(() => ({
  db: {} as Record<string, unknown>,
  requireContext: vi.fn(),
  requirePermission: vi.fn(),
  maySeeCost: vi.fn(),
  productCost: vi.fn(),
}));

vi.mock('@/lib/db', () => ({ db }));
vi.mock('@/lib/geo-context', () => ({ requireContext: (...a: unknown[]) => requireContext(...a) }));
vi.mock('@/lib/authorization', () => ({ requirePermission: (...a: unknown[]) => requirePermission(...a) }));
vi.mock('@/lib/cost-visibility', () => ({ maySeeCost: (...a: unknown[]) => maySeeCost(...a) }));
vi.mock('@/lib/product-cost', () => ({ productCost: (...a: unknown[]) => productCost(...a) }));

import { GET } from './route';

const HOODIE = 'prod-hoodie';

function hoodieTables(): Tables {
  const w = world();
  w.shelf(HOODIE, 284);
  w.order({ status: 'SHIPPED', stamped: true, lines: [{ product: HOODIE, qty: 65 }] });
  w.order({ status: 'RETURNED', stamped: true, lines: [{ product: HOODIE, qty: 27 }] });
  w.order({ lines: [{ product: HOODIE, qty: 33 }] });
  return w.t;
}

/** The database the door talks to: the in-memory tables, a `$transaction` that hands the same tables to its callback, and the product row. */
function plant(t: Tables, o: { failTransaction?: boolean } = {}) {
  for (const key of Object.keys(db)) delete db[key];
  const tables = memoryDb(t);
  const transaction = vi.fn(async (fn: (tx: unknown) => Promise<unknown>) => {
    if (o.failTransaction) throw new Error('P2028');
    return fn({ ...tables, $executeRawUnsafe: vi.fn(async () => 0), $queryRaw: vi.fn(async () => []) });
  });
  Object.assign(db, tables, {
    product: { findFirst: vi.fn(async () => ({ id: HOODIE, sourceType: 'PURCHASED' })) },
    productFixedCost: { findMany: vi.fn(async () => []) },
    $transaction: transaction,
  });
  return { transaction };
}

const ask = async (id = HOODIE) => {
  const res = await GET(new Request(`http://localhost/api/products/${id}/stock`), { params: Promise.resolve({ id }) });
  return { status: res.status, body: (await res.json()) as Record<string, unknown> };
};

beforeEach(() => {
  vi.clearAllMocks();
  requireContext.mockResolvedValue({ user: { id: 'u1', role: 'COMPANY_ADMIN' }, companyId: CO, storeId: STORE, country: { currencyCode: 'SYP' } });
  requirePermission.mockResolvedValue(undefined);
  maySeeCost.mockReturnValue(true);
  productCost.mockResolvedValue({ onHand: 284, average: 10, nextOut: 10, stockValue: 2840, batchCount: 3 });
});

describe('the hoodie of 13/12', () => {
  it('says where the 284 are: 159 free · 33 booked · 92 shipped (65 with the courier, 27 coming back) · 192 in the warehouse · 284 owned', async () => {
    plant(hoodieTables());
    const { status, body } = await ask();
    expect(status).toBe(200);
    expect(body.buckets).toEqual({
      free: 159,
      booked: 33,
      shipped: { total: 92, withCourier: 65, comingBack: 27 },
      inWarehouse: 192,
      owned: 284,
    });
  });

  it('the old figures are what they were, to the unit: 284 on hand · 125 reserved · 159 available — and `free` IS that «available»', async () => {
    plant(hoodieTables());
    const { body } = await ask();
    expect(body).toMatchObject({ onHand: 284, reserved: 125, available: 159, batchCount: 3, currencyCode: 'SYP', sourceType: 'PURCHASED' });
    expect((body.buckets as { free: number }).free).toBe(body.available);
  });

  it('it is ONE read-only transaction for the page', async () => {
    const { transaction } = plant(hoodieTables());
    await ask();
    expect(transaction).toHaveBeenCalledTimes(1);
  });
});

describe('a read that fails', () => {
  it('leaves `buckets` out — absent, not zero — and the door still answers with every figure it had', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    plant(hoodieTables(), { failTransaction: true });
    const { status, body } = await ask();
    expect(status).toBe(200);
    expect('buckets' in body).toBe(false);
    expect(body).toMatchObject({ onHand: 284, reserved: 125, available: 159, averageCost: 10, stockValue: 2840 });
  });
});

describe('whose it is', () => {
  it('a caller who may not see what goods cost still sees where the pieces are — and no cost field of any kind', async () => {
    maySeeCost.mockReturnValue(false);
    plant(hoodieTables());
    const { body } = await ask();
    expect(body.buckets).toMatchObject({ free: 159, inWarehouse: 192, owned: 284 });
    for (const key of ['averageCost', 'nextOutCost', 'stockValue', 'fixedCost', 'batchAverageCost']) expect(key in body, key).toBe(false);
  });

  it('nothing is read for a caller the stock key refuses', async () => {
    const { transaction } = plant(hoodieTables());
    requirePermission.mockRejectedValue(Object.assign(new Error('Forbidden'), { status: 403 }));
    const { status } = await ask();
    expect(status).toBeGreaterThanOrEqual(400);
    expect(transaction).not.toHaveBeenCalled();
  });

  it('a product that is not in this store is a 404, and nothing about its pieces is read', async () => {
    const { transaction } = plant(hoodieTables());
    (db.product as { findFirst: ReturnType<typeof vi.fn> }).findFirst.mockResolvedValue(null);
    const { status } = await ask();
    expect(status).toBe(404);
    expect(transaction).not.toHaveBeenCalled();
  });

  it('asks for THE PRODUCT THE DOOR FOUND (scoped to the caller’s company and store), whatever the address says', async () => {
    plant(hoodieTables());
    await ask('some-other-id');
    const where = (db.product as { findFirst: ReturnType<typeof vi.fn> }).findFirst.mock.calls[0][0].where;
    expect(where).toMatchObject({ id: 'some-other-id', companyId: CO });
  });
});
