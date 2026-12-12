import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

/**
 * THE INDEXES THE COMMISSION WINDOWS READ BY.
 *
 * Every period metric reads «this store's orders whose confirmedAt / deliveredAt falls in the span». None of the orders' indexes started with (companyId, storeId) and then
 * the date, so each read walked a whole store (measured on 120,000 orders: 60,000 rows → 300 for the daily prize's read of one person, 38,000 → 100 for «delivered in the span»;
 * 22.6 ms → 1.6 ms and 28.7 ms → 0.15 ms). The daily prize runs that read once PER PERSON of a role, every hour.
 *
 * This holds the pieces together: the schema names the indexes, the migration builds exactly those (additive only), and the metric readers still ask by exactly those columns —
 * so a change to the query shape cannot silently leave the index unused.
 */
const read = (f: string) => readFileSync(f, 'utf8');
const orderModel = (() => {
  const s = read('prisma/schema.prisma');
  const i = s.indexOf('model Order {');
  return s.slice(i, s.indexOf('\n}\n', i));
})();
const DIR = 'prisma/migrations/20261212150000_orders_commission_window_indexes';

describe('the order windows the commission metrics read', () => {
  it('the schema names both indexes on the order, store first', () => {
    expect(orderModel).toMatch(/@@index\(\[companyId, storeId, confirmedAt\]\)/);
    expect(orderModel).toMatch(/@@index\(\[companyId, storeId, deliveredAt\]\)/);
  });

  it('the migration builds exactly those two, under the names Prisma gives them, and nothing else (additive; no column, no data, no drop)', () => {
    const sql = read(`${DIR}/migration.sql`);
    expect(sql).toMatch(/CREATE INDEX IF NOT EXISTS "orders_companyId_storeId_confirmedAt_idx" ON "orders" \("companyId", "storeId", "confirmedAt"\);/);
    expect(sql).toMatch(/CREATE INDEX IF NOT EXISTS "orders_companyId_storeId_deliveredAt_idx" ON "orders" \("companyId", "storeId", "deliveredAt"\);/);
    expect(sql.match(/CREATE /g)).toHaveLength(2);
    const code = sql.split('\n').filter((l) => !l.startsWith('--')).join('\n');
    expect(code).not.toMatch(/\bDROP\b|\bALTER\b|\bDELETE\b|\bUPDATE\b|\bTRUNCATE\b|\bINSERT\b/i);
    // it gives up after five seconds rather than queue behind a long write
    expect(sql).toMatch(/SET lock_timeout = '5s';/);
  });

  it('the rollback drops those two indexes and nothing else', () => {
    const code = read(`${DIR}/rollback.sql`).split('\n').filter((l) => !l.startsWith('--')).join('\n');
    expect(code.match(/DROP INDEX IF EXISTS "[^"]+"/g)).toEqual([
      'DROP INDEX IF EXISTS "orders_companyId_storeId_confirmedAt_idx"',
      'DROP INDEX IF EXISTS "orders_companyId_storeId_deliveredAt_idx"',
    ]);
    expect(code).not.toMatch(/\bDROP (TABLE|COLUMN)\b|\bDELETE\b/i);
  });

  it('the metric readers still ask by company + store + that date, the shape the indexes serve', () => {
    const src = read('src/lib/commission-metrics.ts');
    // confirmed: companyId + storeId + confirmedAt window
    expect(src).toMatch(/companyId: scope\.companyId,\s*storeId: scope\.storeId,\s*confirmedById: scope\.userId,\s*confirmationStatus: 'CONFIRMED',\s*confirmedAt: \{ gte: scope\.start, lt: scope\.end \}/);
    // delivered: companyId + storeId + deliveredAt window
    expect(src).toMatch(/companyId: scope\.companyId,\s*storeId: scope\.storeId,\s*shippingStatus: \{ in: \[\.\.\.DELIVERED_SHIPPING\] \},\s*deliveredAt: \{ gte: scope\.start, lt: scope\.end \}/);
  });
});
