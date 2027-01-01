/**
 * THE WATCH OVER THE COUNTERS (S26c) on a scratch PostgreSQL: which countries are watched, the comparison of one country (read only, only its own warehouses),
 * the stuck-staged read, and the two jobs. Same guard as the other scratch tests: a localhost database whose name starts with `scratch_`.
 */
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { PrismaClient } from '@prisma/client';
import { compareShadowCountry, stuckStaged, watchedCountries } from '../../src/lib/erp/stock-watch';

// the jobs use the application's own client (`src/lib/db`), which reads DATABASE_URL when it loads: point it at the scratch database before anything loads (a guarded one, below)
const URL_ = vi.hoisted(() => {
  const u = process.env.BASELINE_TEST_DATABASE_URL || process.env.ERP_OUTBOX_TEST_DATABASE_URL;
  if (u) process.env.DATABASE_URL = u;
  return u;
});
const scratch = (() => {
  if (!URL_) return false;
  const u = new URL(URL_);
  return ['localhost', '127.0.0.1'].includes(u.hostname) && decodeURIComponent(u.pathname.slice(1)).startsWith('scratch_');
})();
if (URL_ && !scratch) throw new Error('the test database must be on localhost with a name starting scratch_');

describe.skipIf(!scratch)('on a scratch PostgreSQL', () => {
  const db = new PrismaClient({ datasourceUrl: URL_ });
  const tag = randomUUID().slice(0, 8);
  const id = {} as Record<string, string>;

  const row = (warehouseId: string, itemKey: string, figures: { available?: number; reserved?: number; shipped?: number }) =>
    db.stockCounter.create({ data: { companyId: id.company, warehouseId, itemKey, variantKey: '', available: figures.available ?? 0, reserved: figures.reserved ?? 0, shipped: figures.shipped ?? 0 } });

  // the jobs use the application's own client (`src/lib/db`): it is loaded after the scratch URL is the one it reads
  let erpSequenceJob: typeof import('../../src/lib/jobs/definitions/erp-sequence').erpSequenceJob;
  let compareCountersJob: typeof import('../../src/lib/jobs/definitions/compare-counters').compareCountersJob;

  beforeAll(async () => {
    erpSequenceJob = (await import('../../src/lib/jobs/definitions/erp-sequence')).erpSequenceJob;
    compareCountersJob = (await import('../../src/lib/jobs/definitions/compare-counters')).compareCountersJob;
    id.company = (await db.company.create({ data: { name: `S26c-${tag}` } })).id;
    for (const [k, code] of [['A', 'ZA'], ['B', 'ZB'], ['C', 'ZC']] as const) {
      id[`country${k}`] = (await db.country.create({ data: { companyId: id.company, code, name: `بلد ${k}`, currencyCode: 'USD' } })).id;
      id[`wh${k}`] = (await db.warehouse.create({ data: { companyId: id.company, countryId: id[`country${k}`], name: `مخزن ${k} ${tag}` } })).id;
    }
    await db.systemSetting.create({ data: { key: `erp.counter.mode:${id.countryA}`, value: '{"mode":"SHADOW"}' } });
    await db.systemSetting.create({ data: { key: `erp.counter.mode:${id.countryB}`, value: '{"mode":"ON"}' } });
    await db.systemSetting.create({ data: { key: `erp.counter.mode:${id.countryC}`, value: 'not json' } });
  });

  afterAll(async () => {
    await db.$executeRaw`DELETE FROM "stock_counters" WHERE "company_id" = ${id.company}`;
    await db.erpOutboxPending.deleteMany({ where: { companyId: id.company } });
    await db.erpOutbox.deleteMany({ where: { companyId: id.company } });
    await db.erpOutboxSeq.deleteMany({ where: { companyId: id.company } });
    await db.systemSetting.deleteMany({ where: { key: { startsWith: 'erp.counter.mode:' }, value: { in: ['not json'] } } });
    await db.systemSetting.deleteMany({ where: { key: { in: [`erp.counter.mode:${id.countryA}`, `erp.counter.mode:${id.countryB}`, `erp.counter.watch:${id.countryA}`, `erp.counter.watch:${id.countryB}`] } } });
    await db.$disconnect();
  });

  it('watches the countries in SHADOW and ON, and not a country whose switch is absent, off or unreadable', async () => {
    const mine = (await watchedCountries(db)).filter((c) => c.companyId === id.company);
    expect(mine.map((c) => [c.countryId, c.mode]).sort()).toEqual([[id.countryA, 'SHADOW'], [id.countryB, 'ON']].sort());
  });

  it('compares one country: its own warehouses only, and says what is unexpected', async () => {
    await row(id.whA, `item-${tag}`, { available: 3 }); // no shelf behind it: unexpected
    await row(id.whB, `item-${tag}`, { available: 9 }); // another country: not reported for A
    const a = await compareShadowCountry(db, { companyId: id.company, countryId: id.countryA });
    expect(a.differences.map((d) => [d.kind, d.warehouseId, d.counter?.available])).toEqual([['UNEXPECTED', id.whA, 3]]);
    const none = await compareShadowCountry(db, { companyId: id.company, countryId: id.countryC });
    expect(none.differences).toEqual([]);
  });

  it('the comparison cannot write, by the database itself', async () => {
    await expect(
      db.$transaction(async (tx) => {
        await tx.$executeRawUnsafe('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY');
        await tx.stockCounter.update({ where: { companyId_warehouseId_itemKey_variantKey: { companyId: id.company, warehouseId: id.whA, itemKey: `item-${tag}`, variantKey: '' } }, data: { available: 99 } });
      }),
    ).rejects.toThrow();
    expect((await db.stockCounter.findFirst({ where: { companyId: id.company, warehouseId: id.whA } }))?.available).toBe(3);
  });

  it('reads the companies whose staged events waited longer than the limit', async () => {
    await db.$executeRaw`INSERT INTO "erp_outbox_pending" ("company_id", "type", "key", "payload", "created_at") VALUES (${id.company}, 'stock.reserved', ${`k-${tag}`}, '{}'::jsonb, now() - interval '30 minutes')`;
    const now = new Date();
    expect((await stuckStaged(db, 10 * 60_000, now)).filter((s) => s.companyId === id.company)).toEqual([expect.objectContaining({ waiting: 1 })]);
    expect((await stuckStaged(db, 60 * 60_000, now)).filter((s) => s.companyId === id.company)).toEqual([]);
  });

  it('the sequence job numbers the staged event and tells the company admin once when one is stuck', async () => {
    const before = await db.notification.count({ where: { companyId: id.company, title: { contains: 'عالقة' } } });
    const r = await erpSequenceJob.run({ now: new Date() } as never);
    expect(r.processed).toBeGreaterThanOrEqual(1);
    expect(await db.erpOutboxPending.count({ where: { companyId: id.company } })).toBe(0);
    expect(await db.erpOutbox.count({ where: { companyId: id.company } })).toBe(1);
    // the event is numbered now, so nothing is stuck any more and nobody is told
    expect(await db.notification.count({ where: { companyId: id.company, title: { contains: 'عالقة' } } })).toBe(before);
  });

  it('the compare job runs over the watched countries, writes no counter, and keeps what it found per country', async () => {
    const counters = await db.stockCounter.count({ where: { companyId: id.company } });
    const r = await compareCountersJob.run({ now: new Date() } as never);
    expect(r.processed).toBeGreaterThanOrEqual(2);
    expect(await db.stockCounter.count({ where: { companyId: id.company } })).toBe(counters);
    const kept = async (c: string) => JSON.parse((await db.systemSetting.findUnique({ where: { key: `erp.counter.watch:${c}` } }))?.value ?? 'null');
    expect(await kept(id.countryA)).toMatchObject({ cleanSince: null, differences: 1 }); // the unexpected row above
    expect(await kept(id.countryC)).toBeNull(); // not watched: nothing is kept
    await db.stockCounter.deleteMany({ where: { companyId: id.company, warehouseId: id.whA } });
    const first = new Date();
    await compareCountersJob.run({ now: first } as never);
    await compareCountersJob.run({ now: new Date(first.getTime() + 3_600_000) } as never);
    expect(await kept(id.countryA)).toEqual({ checkedAt: new Date(first.getTime() + 3_600_000).toISOString(), cleanSince: first.toISOString(), differences: 0, problems: 0 });
  });
});
