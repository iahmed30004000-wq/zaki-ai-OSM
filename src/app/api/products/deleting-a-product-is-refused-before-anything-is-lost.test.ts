import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * inventory audit — PROOF for «حذف المنتج» (`DELETE /api/products/[id]`).
 *
 * The route's only guard is `include: { orders: { take: 1 } }` — the orders whose HEAD product (`Order.productId`) is this
 * one. It then deletes every stored image file and only then asks the database to delete the row.
 *
 *   A. A product that is a second line of an order has no head order, but `order_items_productId_fkey` is
 *      ON DELETE RESTRICT (migration 20260920021500): the database refuses — after the image files are gone.
 *   B. A product with pieces on the shelf, or one sold as an add-on (`order_add_ons_productId_fkey` ON DELETE CASCADE,
 *      migration 20260910140000), has no head order either: the row is deleted and the batches, the movement ledger and the
 *      add-on lines of real orders go with it by cascade.
 *
 * CORRECT: the refusal comes before anything is removed, and a product with stock or with order lines is not deleted.
 *
 * Copied from the audit (`docs/audit/2026-12-oms-audit/proofs/inventory/`, branch `claude/oms-audit`) with the fix, F-22.
 * The three cases are the audit's, unchanged; the only addition is the mock of the six other tables the fixed guard counts
 * (each answering 0), so a case passes by the guard's answer and never by a missing table. It failed before F-22 with:
 *   × A  — AssertionError: expected [ Array(1) ] to deeply equal [] (+ "companies/c-1/products/p-1/a-main.webp")
 *   × B1 — AssertionError: expected [ 'p-1' ] to deeply equal []
 *   × B2 — AssertionError: expected [ 'p-1' ] to deeply equal []
 */

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- an in-memory row; every field is read by name
type Row = Record<string, any>;

const S = vi.hoisted(() => ({
  product: null as Row | null,
  deleted: [] as string[],
  removedFiles: [] as string[],
  refuseDelete: false,
  lines: 0,
  addOns: 0,
  unitsOnShelf: 0,
}));

vi.mock('@/lib/db', () => {
  const p2003 = () => Object.assign(new Error('Foreign key constraint violated: `order_items_productId_fkey (index)`'), { code: 'P2003' });
  const db: Row = {
    product: {
      findFirst: async () => (S.product ? { ...S.product } : null),
      delete: async ({ where }: Row) => {
        if (S.refuseDelete) throw p2003();
        S.deleted.push(where.id);
        return { id: where.id };
      },
    },
    // What a correct guard could ask. Today's route asks none of them.
    orderItem: { count: async () => S.lines, findFirst: async () => (S.lines > 0 ? { id: 'oi-1' } : null) },
    orderAddOn: { count: async () => S.addOns, findFirst: async () => (S.addOns > 0 ? { id: 'ad-1' } : null) },
    productionBatch: {
      count: async () => (S.unitsOnShelf > 0 ? 1 : 0),
      findFirst: async () => (S.unitsOnShelf > 0 ? { id: 'b-1' } : null),
      aggregate: async () => ({ _sum: { quantityRemaining: S.unitsOnShelf } }),
    },
    inventoryMovement: { count: async () => (S.unitsOnShelf > 0 ? 1 : 0), findFirst: async () => null },
    // F-22: the other tables the guard counts (`src/lib/product-traces.ts`) — none of them holds this product here.
    order: { count: async () => 0 },
    variantStockMovement: { count: async () => 0 },
    stockTransferLine: { count: async () => 0 },
    stockExitLine: { count: async () => 0 },
    stockCountLine: { count: async () => 0 },
    telegramUpsellProduct: { count: async () => 0 },
  };
  db.$transaction = async (fn: (t: Row) => unknown) => fn(db);
  return { db };
});
vi.mock('@/lib/geo-context', () => ({
  requireContext: async () => ({ user: { id: 'u-1', name: 'مدير تجريبي', companyId: 'c-1' }, companyId: 'c-1', storeId: 's-1' }),
}));
vi.mock('@/lib/authorization', () => ({ authorize: () => ({ allowed: true }), can: () => true }));
vi.mock('@/lib/audit', () => ({ logAudit: async () => undefined }));
vi.mock('@/lib/storage', () => ({ deleteStoredFile: async (key: string) => void S.removedFiles.push(key) }));
vi.mock('@/lib/landing-cache', () => ({ refreshLandingPages: async () => undefined }));

const call = async () => {
  const route = await import('@/app/api/products/[id]/route');
  return route.DELETE(new Request('http://x/api/products/p-1', { method: 'DELETE' }), { params: Promise.resolve({ id: 'p-1' }) });
};

beforeEach(() => {
  S.product = {
    id: 'p-1',
    companyId: 'c-1',
    storeId: 's-1',
    name: 'كريم تجريبي',
    sku: 'TEST-1',
    // No order has it as its HEAD product.
    orders: [],
    images: [{ id: 'img-1', storageKey: 'companies/c-1/products/p-1/a-main.webp' }],
  };
  S.deleted = [];
  S.removedFiles = [];
  S.refuseDelete = false;
  S.lines = 0;
  S.addOns = 0;
  S.unitsOnShelf = 0;
});

describe('«حذف المنتج» — DELETE /api/products/[id]', () => {
  it('A. a product the database will not let go (a second line of an order) keeps its image files', async () => {
    S.lines = 1;
    S.refuseDelete = true; // order_items_productId_fkey ON DELETE RESTRICT
    const res = await call();
    expect(res.status).toBeGreaterThanOrEqual(400);
    // CORRECT: the product is still there, so are its pictures.
    expect(S.removedFiles).toEqual([]);
  });

  it('B1. a product with pieces on the shelf is not deleted (its batches and ledger would cascade away)', async () => {
    S.unitsOnShelf = 40;
    const res = await call();
    expect(S.deleted).toEqual([]);
    expect(res.status).toBeGreaterThanOrEqual(400);
  });

  it('B2. a product sold as an add-on of an order is not deleted (the add-on line would cascade away)', async () => {
    S.addOns = 1;
    const res = await call();
    expect(S.deleted).toEqual([]);
    expect(res.status).toBeGreaterThanOrEqual(400);
  });
});
