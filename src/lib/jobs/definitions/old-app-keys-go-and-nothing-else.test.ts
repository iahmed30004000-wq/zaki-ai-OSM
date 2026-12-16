import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * «مفاتيح الطلب» — THE APP DOORS' KEPT ANSWERS GO AFTER 7 DAYS, AND NOTHING ELSE IN THE LEDGER DOES (F-04 review · AU-F04-1).
 *
 * `prune-app-keys` deletes the `app:` rows of `idempotency_records` older than `APP_KEY_KEEP_DAYS`, company by company (the
 * table's `[companyId, createdAt]` index). A newer `app:` row stays (a phone may still send its queued order again), and the
 * system API's keys, the notices' (`notify:`) and the ERP door's (`erp:`) are never touched, however old.
 */

type Row = { companyId: string; key: string; createdAt: Date };
const { rows, db } = vi.hoisted(() => {
  const rows: Row[] = [];
  const db = {
    company: { findMany: vi.fn(async () => [{ id: 'c1' }, { id: 'c2' }]) },
    idempotencyRecord: {
      deleteMany: vi.fn(async ({ where }: { where: { companyId: string; createdAt: { lt: Date }; key: { startsWith: string } } }) => {
        const gone = rows.filter(
          (r) => r.companyId === where.companyId && r.createdAt < where.createdAt.lt && r.key.startsWith(where.key.startsWith)
        );
        for (const r of gone) rows.splice(rows.indexOf(r), 1);
        return { count: gone.length };
      }),
    },
  };
  return { rows, db };
});
vi.mock('../../db', () => ({ db, default: db }));

import { pruneAppKeys, APP_KEY_KEEP_DAYS } from './prune-app-keys';

const NOW = new Date('2026-12-16T12:00:00Z');
const daysAgo = (d: number) => new Date(NOW.getTime() - d * 86_400_000);

beforeEach(() => {
  vi.clearAllMocks();
  rows.length = 0;
  rows.push(
    { companyId: 'c1', key: 'app:u1:old', createdAt: daysAgo(8) },
    { companyId: 'c2', key: 'app:u9:old', createdAt: daysAgo(30) },
    { companyId: 'c1', key: 'app:u1:new', createdAt: daysAgo(6) },
    { companyId: 'c1', key: 'zk1_system-order-1', createdAt: daysAgo(90) },
    { companyId: 'c1', key: 'notify:digest-1', createdAt: daysAgo(90) },
    { companyId: 'c2', key: 'erp:stock-1', createdAt: daysAgo(90) },
  );
});

describe('prune-app-keys', () => {
  it('keeps answers 7 days — a named technical constant', () => {
    expect(APP_KEY_KEEP_DAYS).toBe(7);
  });

  it('the old app rows go; a new app row and every other kind of key stay', async () => {
    const result = await pruneAppKeys.run({ now: NOW } as Parameters<typeof pruneAppKeys.run>[0]);
    expect(result.processed).toBe(2);
    expect(rows.map((r) => r.key).sort()).toEqual(['app:u1:new', 'erp:stock-1', 'notify:digest-1', 'zk1_system-order-1']);
  });

  it('asks company by company, by creation time and the app prefix only', async () => {
    await pruneAppKeys.run({ now: NOW } as Parameters<typeof pruneAppKeys.run>[0]);
    for (const [arg] of db.idempotencyRecord.deleteMany.mock.calls) {
      expect(Object.keys(arg.where).sort()).toEqual(['companyId', 'createdAt', 'key']);
      expect(arg.where.key).toEqual({ startsWith: 'app:' });
      expect(arg.where.createdAt.lt).toEqual(daysAgo(APP_KEY_KEEP_DAYS));
    }
    expect(db.idempotencyRecord.deleteMany.mock.calls.map(([a]) => a.where.companyId)).toEqual(['c1', 'c2']);
  });

  it('a second run the same day finds nothing', async () => {
    await pruneAppKeys.run({ now: NOW } as Parameters<typeof pruneAppKeys.run>[0]);
    expect((await pruneAppKeys.run({ now: NOW } as Parameters<typeof pruneAppKeys.run>[0])).processed).toBe(0);
  });
});
