import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * F-48 / A-061 — the ledger can be read to its beginning. The door pages by (createdAt, id): two lines written in the same instant (a return writes one per item,
 * in one transaction) are neither skipped nor repeated at a page edge, and a bad cursor is a refusal, not a 500.
 */
const { db, requireContext, requirePermission } = vi.hoisted(() => ({
  db: {
    inventoryMovement: { findMany: vi.fn(), groupBy: vi.fn() },
    user: { findMany: vi.fn() },
    stockTransfer: { findMany: vi.fn() },
    warehouse: { findMany: vi.fn() },
    store: { findUnique: vi.fn() },
  },
  requireContext: vi.fn(),
  requirePermission: vi.fn(),
}));
vi.mock('@/lib/db', () => ({ db }));
vi.mock('@/lib/geo-context', () => ({ requireContext: (...a: unknown[]) => requireContext(...a) }));
vi.mock('@/lib/authorization', () => ({ requirePermission: (...a: unknown[]) => requirePermission(...a) }));
vi.mock('@/lib/warehouse-intake', () => ({ storeIsPlaced: vi.fn().mockResolvedValue(false) }));
vi.mock('@/lib/stock-transfers', () => ({ HIDDEN_ON_ROAD_AR: 'x', transfersBlindTo: vi.fn().mockResolvedValue(new Set()) }));

import { GET } from './route';

const get = (qs: string) => GET(new Request(`http://localhost/api/inventory/movements?${qs}`));
const line = (id: string, at: string) => ({ id, type: 'SALE', quantity: -1, balanceAfter: 1, reason: null, createdAt: new Date(at), createdById: null, product: null, batch: null });

beforeEach(() => {
  vi.resetAllMocks();
  requireContext.mockResolvedValue({ user: { id: 'u1' }, companyId: 'c1', storeId: 's1' });
  requirePermission.mockResolvedValue(undefined);
  db.inventoryMovement.findMany.mockResolvedValue([]);
  db.inventoryMovement.groupBy.mockResolvedValue([]);
  db.user.findMany.mockResolvedValue([]);
});

describe('older pages of the ledger', () => {
  it('a cursor of (time|id) asks for «older than that time, or the same instant with a smaller id» — never skipping a line written in the same instant', async () => {
    await get('before=2026-12-01T10:00:00.000Z|m-50');
    const args = db.inventoryMovement.findMany.mock.calls[0][0];
    const t = new Date('2026-12-01T10:00:00.000Z');
    // a range the index can start from, and a residual that trims only the lines tied at that very instant
    expect(args.where.AND).toEqual([{ createdAt: { lte: t } }, { NOT: { createdAt: t, id: { gte: 'm-50' } } }]);
    expect(args.orderBy).toEqual([{ createdAt: 'desc' }, { id: 'desc' }]);
  });

  it('a bare time (the old cursor) still reads «older than it»', async () => {
    await get('before=2026-12-01T10:00:00.000Z');
    expect(db.inventoryMovement.findMany.mock.calls[0][0].where.AND).toEqual([{ createdAt: { lt: new Date('2026-12-01T10:00:00.000Z') } }]);
  });

  it('no cursor = the newest page, as before (no AND at all)', async () => {
    await get('');
    expect(db.inventoryMovement.findMany.mock.calls[0][0].where.AND).toBeUndefined();
  });

  it('a cursor that is no date is refused with a sentence — nothing is read', async () => {
    const res = await get('before=yesterday|m1');
    expect(res.status).toBe(400);
    expect(db.inventoryMovement.findMany).not.toHaveBeenCalled();
  });

  it('a time that only JavaScript would read («1», a far-future year) is refused before the database sees it', async () => {
    expect((await get('before=1|m1')).status).toBe(400);
    expect((await get('before=%2B275760-09-13T00:00:00.000Z|m1')).status).toBe(400);
  });

  it('the search and the cursor do not overwrite each other (two OR keys would)', async () => {
    await get('q=كريم&before=2026-12-01T10:00:00.000Z|m-50');
    const where = db.inventoryMovement.findMany.mock.calls[0][0].where;
    expect(where.OR).toHaveLength(4);
    expect(where.AND).toHaveLength(2);
  });

  it('an older page does not recompute the store-wide tallies the screen already holds; the first page does', async () => {
    await get('before=2026-12-01T10:00:00.000Z|m-50');
    expect(db.inventoryMovement.groupBy).not.toHaveBeenCalled();
    await get('');
    expect(db.inventoryMovement.groupBy).toHaveBeenCalledTimes(1);
  });

  it('a product filter is read from ?product= (the product page\'s link)', async () => {
    await get('product=p9');
    expect(db.inventoryMovement.findMany.mock.calls[0][0].where.productId).toBe('p9');
  });

  it('a full page says there is more; the answer\'s shape is unchanged', async () => {
    db.inventoryMovement.findMany.mockResolvedValue([line('m2', '2026-12-01T10:00:00Z'), line('m1', '2026-12-01T10:00:00Z')]);
    const body = await (await get('limit=2')).json();
    expect(body.hasMore).toBe(true);
    expect(Object.keys(body).sort()).toEqual(['hasMore', 'movements', 'types']);
    expect(Object.keys(body.movements[0]).sort()).toEqual(['balanceAfter', 'batchNumber', 'createdAt', 'createdByName', 'id', 'product', 'quantity', 'reason', 'type']);
  });
});
