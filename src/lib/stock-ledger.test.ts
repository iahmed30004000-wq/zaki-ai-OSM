import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * F48-A063-4 — `deliveredPerProduct` is ONE grouped statement, not every delivered line read and added in the process.
 * What the statement means (the COALESCE, the line that delivered nothing, the inclusive edge) is held to the old read, number for number, on a real
 * PostgreSQL by `scripts/verify-on-postgres/delivered-per-product.mjs`; here the door's own part: what it binds, what it does with the answer.
 */
const { db } = vi.hoisted(() => ({ db: { $queryRaw: vi.fn(), orderItem: { findMany: vi.fn() }, order: { findFirst: vi.fn() } } }));
vi.mock('./db', () => ({ db }));

import { deliveredPerProduct } from './stock-ledger';

const since = new Date('2026-11-01T00:00:00Z');
beforeEach(() => vi.clearAllMocks());

describe('deliveredPerProduct', () => {
  it('asks once, bound by the company, the store and the window’s start — and reads no order line', async () => {
    db.$queryRaw.mockResolvedValue([]);
    await deliveredPerProduct('c1', 's1', since);
    expect(db.$queryRaw).toHaveBeenCalledTimes(1);
    const [strings, ...values] = db.$queryRaw.mock.calls[0];
    // the start is bound as an ISO instant and compared in UTC (a raw Date would be cast through the session's zone)
    expect(values).toEqual(['c1', 's1', since.toISOString()]);
    const sql = (strings as string[]).join('?');
    expect(sql).toMatch(/COALESCE\(oi\."deliveredQty", oi\."quantity" \+ oi\."freeQuantity"\)/);
    expect(sql).toMatch(/o\."shippingStatus" = 'DELIVERED'/);
    expect(sql).toMatch(/o\."deliveredAt" >= \(\?::timestamptz AT TIME ZONE 'UTC'\)/);
    expect(sql.trimStart()).toMatch(/^SELECT/i); // a read, only
    expect(db.orderItem.findMany).not.toHaveBeenCalled();
  });

  it('turns the counts the database sends (bigint) into numbers, per product, and keeps the latest date', async () => {
    const lastAt = new Date('2026-11-20T10:00:00Z');
    db.$queryRaw.mockResolvedValue([
      { productId: 'p1', units: BigInt(210), lines: BigInt(3), lastAt },
      { productId: 'p2', units: 4, lines: 1, lastAt: since },
    ]);
    const got = await deliveredPerProduct('c1', 's1', since);
    expect(got.get('p1')).toEqual({ units: 210, lines: 3, lastAt });
    expect(got.get('p2')).toEqual({ units: 4, lines: 1, lastAt: since });
    expect(got.size).toBe(2);
  });

  it('with no store chosen it answers empty without asking (`inStore` matches nothing for no store — never the whole company)', async () => {
    expect((await deliveredPerProduct('c1', null, since)).size).toBe(0);
    expect(db.$queryRaw).not.toHaveBeenCalled();
  });
});
