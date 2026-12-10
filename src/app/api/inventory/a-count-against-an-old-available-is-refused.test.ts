import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * F-21 · A-058 — «جرد مخزون» is judged by the available the counter SAW, read under the product's stock lock, in the transaction that writes.
 *
 * (The scaffold is the one of `the-count-is-of-the-available.test.ts`.) «الجرد بدي اياه للمتاح وليس على الرف» (the owner, 8/11) — a stock count is of the AVAILABLE.
 *
 * The shelf figure is what the batches hold, and the batches still hold the units of an order that has left in a courier's bag
 * and not been delivered (`reservation.ts`: delivery consumes them) — nobody standing at the shelf can count those. What a
 * counter counts is the free stock: the available = the shelf minus what open orders hold (`reservedElsewhere`). The door takes
 * that count, derives the difference from the AVAILABLE, and moves the shelf by it, so the available afterwards is what was
 * counted. A shelf that holds less than what is promised is refused by name: counting by the available would add units to cover
 * promises, stock nobody found, entering at a cost.
 *
 * Every number below is invented.
 */
const { db, requireContext, requirePermission, logAudit, receiveStock, drawDownStock, onHandTotal, reservedElsewhere, lockProductsStock } = vi.hoisted(() => ({
  db: {
    product: { findFirst: vi.fn() },
    productionBatch: { findFirst: vi.fn() },
    inventoryMovement: { create: vi.fn() },
    $transaction: vi.fn(),
    // 19/11 (W2a): a receipt asks «is this store placed in warehouses?» (`warehouse-intake.storeIsPlaced`) — never, here.
    warehousePlacement: { findUnique: vi.fn(async () => null) },
  },
  requireContext: vi.fn(),
  requirePermission: vi.fn(),
  logAudit: vi.fn(),
  receiveStock: vi.fn(),
  drawDownStock: vi.fn(),
  onHandTotal: vi.fn(),
  reservedElsewhere: vi.fn(),
  lockProductsStock: vi.fn(),
}));

vi.mock('@/lib/db', () => ({ db }));
vi.mock('@/lib/geo-context', () => ({ requireContext: (...a: unknown[]) => requireContext(...a) }));
vi.mock('@/lib/authorization', () => ({ requirePermission: (...a: unknown[]) => requirePermission(...a) }));
vi.mock('@/lib/audit', () => ({ logAudit: (...a: unknown[]) => logAudit(...a) }));
vi.mock('@/lib/reservation', () => ({ reservedElsewhere: (...a: unknown[]) => reservedElsewhere(...a), lockProductsStock: (...a: unknown[]) => lockProductsStock(...a) }));
vi.mock('@/lib/receiving', () => ({
  receiveStock: (...a: unknown[]) => receiveStock(...a),
  drawDownStock: (...a: unknown[]) => drawDownStock(...a),
  onHandTotal: (...a: unknown[]) => onHandTotal(...a),
}));

import { POST } from './route';

const PRODUCT_ID = 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee';
const count = (countedQuantity: number, reason = 'جرد نهاية الشهر', extra: Record<string, unknown> = {}) =>
  POST(
    new Request('http://localhost/api/inventory', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'recount', productId: PRODUCT_ID, countedQuantity, reason, ...extra }),
    })
  );

/** A shelf of `shelf` units with `held` of them held by open orders. */
const stock = (shelf: number, held: number) => {
  onHandTotal.mockResolvedValue(shelf);
  reservedElsewhere.mockResolvedValue(held);
};

beforeEach(() => {
  vi.clearAllMocks();
  requireContext.mockResolvedValue({ user: { id: 'u1' }, companyId: 'c1', storeId: 's1' });
  requirePermission.mockResolvedValue({});
  db.product.findFirst.mockResolvedValue({ id: PRODUCT_ID, name: 'ماء الكمأ', sourceType: 'PURCHASED' });
  db.$transaction.mockImplementation(async (fn: (tx: typeof db) => unknown) => fn(db));
  db.inventoryMovement.create.mockImplementation(async ({ data }: { data: Record<string, unknown> }) => ({ ...data, balanceAfter: 777 }));
  db.productionBatch.findFirst.mockResolvedValue({ costPerUnit: 6 });
  receiveStock.mockResolvedValue({ batch: { batchNumber: 'ADJ-1' }, movement: {}, balanceAfter: 0 });
  drawDownStock.mockResolvedValue(undefined);
});

describe('a count carries the available it was made against (F-21 · A-058)', () => {
  it('counted 39 against a shown 40 when the available became 38: refused 409 COUNT_BASIS_MOVED with both numbers, and no batch, no line, no audit', async () => {
    stock(50, 12); // the live available is 38
    const res = await count(39, 'قطعة تالفة', { shownAvailable: 40 });
    expect(res.status).toBe(409);
    const j = await res.json();
    expect(j).toMatchObject({ code: 'COUNT_BASIS_MOVED', shownAvailable: 40, available: 38 });
    expect(j.error).toContain('40');
    expect(j.error).toContain('38');
    expect(receiveStock).not.toHaveBeenCalled();
    expect(drawDownStock).not.toHaveBeenCalled();
    expect(db.inventoryMovement.create).not.toHaveBeenCalled();
    expect(logAudit).not.toHaveBeenCalled();
  });

  it('counted against a shown figure that still holds: written as before', async () => {
    stock(50, 10); // available 40
    const res = await count(39, 'قطعة تالفة', { shownAvailable: 40 });
    expect(res.status).toBe(200);
    expect((await res.json()).difference).toBe(-1);
    expect(drawDownStock).toHaveBeenCalledTimes(1);
  });

  it('the lock is taken before the shelf is read, and both reads run in the transaction (not on the bare client)', async () => {
    const order: string[] = [];
    lockProductsStock.mockImplementation(async () => void order.push('lock'));
    onHandTotal.mockImplementation(async (client: unknown) => {
      order.push(client === db ? 'read-in-tx' : 'read-outside');
      return 50;
    });
    reservedElsewhere.mockImplementation(async (client: unknown) => {
      order.push(client === db ? 'reserved-in-tx' : 'reserved-outside');
      return 10;
    });
    await count(40);
    expect(order.slice(0, 3)).toEqual(['lock', 'read-in-tx', 'reserved-in-tx']);
    expect(lockProductsStock).toHaveBeenCalledWith(db, 'c1', [PRODUCT_ID]);
  });
});
