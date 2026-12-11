import { describe, expect, it } from 'vitest';
import { repoFile, stripComments } from '../guard-source';

/**
 * THE DOORS THAT RESERVE TWICE LOCK THEIR PRODUCTS FIRST (S26c; the owner agreed 11/12).
 *
 * A transaction that releases and reserves again — a box reshape, an order edit that reserves for a postponed order — writes counter rows beside each call (`erp/shadow.ts`).
 * The convention is product locks FIRST, counter rows after, never the reverse: so such a door takes the locks of every product it touches, in key order, before its first
 * release or reservation. These pins read the two doors' sources; the behaviour itself (one transaction, release then reserve, consistent counters) is
 * `scripts/erp/shadow.test.ts › a transaction that releases and then reserves again`.
 */
describe('the doors that release and reserve in one transaction', () => {
  it('reshapeToBox locks the products of the old and the new lines before it releases', () => {
    const src = stripComments(repoFile('src/lib/replacement-order.ts'));
    const body = src.slice(src.indexOf('export async function reshapeToBox'));
    const lock = body.indexOf('lockProductsStock(');
    expect(lock).toBeGreaterThan(-1);
    expect(lock).toBeLessThan(body.indexOf('releaseOrderLines('));
    expect(lock).toBeLessThan(body.indexOf('reserveOrderLines('));
  });

  it('the order edit locks the products of the stored and the new lines before it deletes the lines and reserves', () => {
    const src = stripComments(repoFile('src/app/api/orders/[id]/route.ts'));
    const lock = src.indexOf('lockProductsStock(tx, companyId');
    expect(lock).toBeGreaterThan(-1);
    expect(lock).toBeLessThan(src.indexOf('await tx.orderItem.deleteMany({ where: { orderId: id } })'));
    expect(lock).toBeLessThan(src.indexOf('const held = await reserveOrderLines(tx, id'));
  });
});
