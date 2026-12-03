import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * «كل متجر بيعدّ طلباته» (the owner, 3/12/2026): «تفصل رقم الـORD-2026-10034 بين المتاجر بحيث انو اي متجر جديد يبدا
 * يعد الطلبات من جديد».
 *
 * The counter is per PREFIX: `nextOrderNumber` continues from the highest number issued under a prefix this year. The
 * prefix was the country's («ORD» for both), so every store shared one counter. Now it is the store's own (SY1, JO1),
 * and these pin the three things that make that true:
 *   1. a store's prefix starts its own count at 0001, and the old «ORD» numbers are left exactly as they are;
 *   2. every door that makes an order numbers it under the STORE's prefix, not the country's;
 *   3. the migration that gives the existing stores theirs only adds — no order is renumbered.
 */

const { db } = vi.hoisted(() => ({ db: { $queryRaw: vi.fn() } }));
vi.mock('./db', () => ({ db }));

import { ORDER_NUMBER_RE, freeStorePrefix, nextOrderNumber } from './order-ref';
import { orderPrefixOf } from './order-prefix';

const AT = new Date('2026-12-03T10:00:00Z');
const root = process.cwd();

/** The company's order numbers, answering the highest-number query as Postgres does (see order-ref.test.ts). */
function holding(numbers: string[]) {
  db.$queryRaw.mockImplementation(async (_s: string[], from: number, _companyId: string, stem: string) => {
    const suffixes = numbers
      .filter((n) => n.startsWith(stem))
      .map((n) => n.slice(from - 1))
      .filter((s) => /^[0-9]{1,8}$/.test(s))
      .map(Number);
    return [{ highest: suffixes.length ? Math.max(...suffixes) : null }];
  });
}

beforeEach(() => vi.clearAllMocks());

describe('1. each prefix is its own counter', () => {
  const company = ['ORD-2026-10034', 'ORD-2026-10033', 'SY1-2026-0004', 'SY1-2026-0002'];

  it('a store that never had an order starts at 0001, whatever the company counted before', async () => {
    holding(company);
    expect(await nextOrderNumber(db as never, 'c1', 'JO1', 0, AT)).toBe('JO1-2026-0001');
  });

  it('a store continues from ITS highest, not the company’s', async () => {
    holding(company);
    expect(await nextOrderNumber(db as never, 'c1', 'SY1', 0, AT)).toBe('SY1-2026-0005');
  });

  it('«SY1» and «SY10» are different counters (the stem carries the dash)', async () => {
    holding([...company, 'SY10-2026-0090']);
    expect(await nextOrderNumber(db as never, 'c1', 'SY1', 0, AT)).toBe('SY1-2026-0005');
    expect(await nextOrderNumber(db as never, 'c1', 'SY10', 0, AT)).toBe('SY10-2026-0091');
  });

  it('the old shared counter is untouched: «ORD» would continue at 10035', async () => {
    holding(company);
    expect(await nextOrderNumber(db as never, 'c1', 'ORD', 0, AT)).toBe('ORD-2026-10035');
  });

  it('a store number is a valid order number everywhere that checks one', () => {
    for (const n of ['SY1-2026-0001', 'JO1-2026-0001', 'KAMA-2026-0042', 'ORD-2026-10034']) expect(n).toMatch(ORDER_NUMBER_RE);
  });

  it('the store’s prefix wins; the country’s is only for a store without one', () => {
    expect(orderPrefixOf('SY1', 'ORD')).toBe('SY1');
    expect(orderPrefixOf(null, 'ORD')).toBe('ORD');
    expect(orderPrefixOf(undefined, 'ORD')).toBe('ORD');
    expect(orderPrefixOf('', 'ORD')).toBe('ORD');
  });

  it('a new store’s prefix: the country code and the first free number, in the company', async () => {
    const tx = { store: { findMany: vi.fn(async () => [{ orderPrefix: 'SY1' }, { orderPrefix: 'SY2' }, { orderPrefix: 'SY10' }]) } };
    expect(await freeStorePrefix(tx as never, 'c1', 'sy')).toBe('SY3');
    expect(tx.store.findMany).toHaveBeenCalledWith({ where: { companyId: 'c1', orderPrefix: { startsWith: 'SY' } }, select: { orderPrefix: true } });
    tx.store.findMany.mockResolvedValueOnce([]);
    expect(await freeStorePrefix(tx as never, 'c1', 'JO')).toBe('JO1');
  });
});

/** Every .ts under src/, tests left out. */
function sourceFiles(dir = join(root, 'src')): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) out.push(...sourceFiles(p));
    else if (/\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name)) out.push(relative(root, p).replace(/\\/g, '/'));
  }
  return out;
}

describe('2. every order door numbers under the store’s prefix', () => {
  const files = sourceFiles();
  const read = (f: string) => readFileSync(join(root, f), 'utf8');

  it('no door hands the country’s prefix straight to the number', () => {
    const straight = files.filter((f) => /orderRefFields\([^;]*country\.orderPrefix/.test(read(f)) || /orderPrefix:\s*country\.orderPrefix\b/.test(read(f)));
    expect(straight, `أبواب ترقّم ببادئة البلد بدل بادئة المتجر:\n${straight.join('\n')}`).toEqual([]);
  });

  it('every door that makes the number itself reads the store’s prefix', () => {
    // The plans (parcel swap, replacement, sheet migration) take the prefix their door resolved; order-ref.ts is the definition.
    const handed = ['src/lib/order-ref.ts', 'src/lib/order-migration.ts', 'src/lib/replacement-order.ts', 'src/lib/parcel-swap.ts'];
    const doors = files.filter((f) => !handed.includes(f) && /orderRefFields\(/.test(read(f)));
    // Typed, pasted (AI), sales page / store / product page, Telegram, other systems, win-back, sheet import.
    expect(doors.length).toBeGreaterThanOrEqual(7);
    const blind = doors.filter((f) => !read(f).includes('orderPrefixOf('));
    expect(blind, `أبواب ما بتقرأ بادئة المتجر:\n${blind.join('\n')}`).toEqual([]);
  });

  it('the doors that resolve a plan’s prefix resolve the store’s too', () => {
    for (const f of [
      'src/app/api/finance/statements/[id]/matches/[matchId]/swap/route.ts',
      'src/app/api/ops/tracking/transfer/route.ts',
      'src/app/api/orders/[id]/reorder/route.ts',
      'src/app/api/orders/import/migrate/route.ts',
    ]) {
      expect(read(f), f).toMatch(/orderPrefix:\s*orderPrefixOf\(storeOrderPrefix, country\.orderPrefix\)/);
    }
  });

  it('the store’s prefix reaches every public door', () => {
    expect(read('src/app/api/public/landing-pages/[slug]/orders/route.ts')).toMatch(/orderPrefix: lp\.store\.orderPrefix/);
    expect(read('src/app/api/public/stores/[store]/orders/route.ts')).toMatch(/orderPrefix: own\?\.orderPrefix/);
    expect(read('src/app/api/public/stores/[store]/products/[sku]/orders/route.ts')).toMatch(/orderPrefix: own\?\.orderPrefix/);
    expect(read('src/lib/v1/landing-door.ts').match(/orderPrefix: store\.orderPrefix/g)?.length).toBe(2);
  });
});

describe('3. the migration only adds', () => {
  const dir = join(root, 'prisma/migrations/20261203120000_store_order_prefix');
  const up = readFileSync(join(dir, 'migration.sql'), 'utf8');
  const code = up.replace(/--.*$/gm, '');

  it('touches no order and drops nothing', () => {
    expect(code).not.toMatch(/"orders"/);
    expect(code).not.toMatch(/\b(DROP|DELETE|TRUNCATE)\b/i);
  });

  it('is idempotent and fills only stores that have no prefix yet', () => {
    expect(code).toMatch(/ADD COLUMN IF NOT EXISTS "orderPrefix"/);
    expect(code).toMatch(/CREATE UNIQUE INDEX IF NOT EXISTS "stores_companyId_orderPrefix_key"/);
    expect(code).toMatch(/"orderPrefix" IS NULL/);
  });

  it('numbers a country’s stores oldest first, per company', () => {
    expect(code).toMatch(/PARTITION BY st\."companyId", st\."countryId" ORDER BY st\."createdAt", st\."id"/);
  });

  it('has its rollback', () => {
    const down = readFileSync(join(dir, 'rollback.sql'), 'utf8');
    expect(down).toMatch(/DROP COLUMN IF EXISTS "orderPrefix"/);
  });
});
