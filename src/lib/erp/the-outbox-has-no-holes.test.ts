import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import { PrismaClient } from '@prisma/client';
import { recordErpEvent } from './outbox';

/**
 * THE OUTBOX HAS NO HOLES — on a real PostgreSQL.
 *
 * Needs a scratch database: set `ERP_OUTBOX_TEST_DATABASE_URL` to a URL on localhost whose database name starts with `scratch_` and carries the word
 * `test`, migrations applied (`prisma migrate deploy`). Skipped otherwise (CI's kit database has no «test» in its name, by design; the shape
 * of every call is proved without a database in `the-erp-read-doors.test.ts`).
 *
 * What it proves, which no mock can:
 *   · a rolled-back event gives its number back (the ERP stops at a hole and never skips one, so a burned number would stop it for good);
 *   · two writers of one company queue on the counter row: commit order is seq order;
 *   · fifty concurrent writers get exactly 1..50;
 *   · companies count apart; a repeated natural key is refused (and that refusal rolls its number back too);
 *   · with the switch off not one row is written to either table.
 */
const URL_ = process.env.ERP_OUTBOX_TEST_DATABASE_URL;
const scratch = (() => {
  if (!URL_) return false;
  const u = new URL(URL_);
  const name = decodeURIComponent(u.pathname.slice(1));
  return ['localhost', '127.0.0.1'].includes(u.hostname) && name.startsWith('scratch_') && /(^|[_-])test($|[_-])/i.test(name);
})();
if (URL_ && !scratch) throw new Error('ERP_OUTBOX_TEST_DATABASE_URL must be on localhost with a database named scratch_*test*');

describe.skipIf(!scratch)('on a scratch PostgreSQL', () => {
  const db = new PrismaClient({ datasourceUrl: URL_ });
  const tag = randomUUID().slice(0, 8);
  const A = `erp-a-${tag}`;
  const B = `erp-b-${tag}`;
  const OFF = `erp-off-${tag}`;
  const data = (n: number) => ({ id: `s${n}`, name: 'متجر', country_id: 'c', currency: 'XAA', is_test: false, status: 'ACTIVE' });
  const rec = (client: Parameters<typeof recordErpEvent>[0], companyId: string, n = 1, key?: string) =>
    recordErpEvent(client, { companyId, type: 'store.changed', data: data(n), key });
  const seqs = async (companyId: string) => (await db.erpOutbox.findMany({ where: { companyId }, orderBy: { seq: 'asc' }, select: { seq: true } })).map((r) => Number(r.seq));

  beforeAll(async () => {
    for (const c of [A, B]) await db.systemSetting.create({ data: { key: `erp.link:${c}`, value: '{"on":true}' } });
    await db.systemSetting.create({ data: { key: `erp.link:${OFF}`, value: '{"on":false}' } });
  });
  afterAll(async () => {
    for (const c of [A, B, OFF]) {
      await db.erpOutbox.deleteMany({ where: { companyId: c } });
      await db.erpOutboxSeq.deleteMany({ where: { companyId: c } });
      await db.systemSetting.deleteMany({ where: { key: `erp.link:${c}` } });
    }
    await db.$disconnect();
  });

  it('the first events are 1, 2, 3 with keys oms:<type>:<seq>', async () => {
    for (let i = 1; i <= 3; i++) expect(await rec(db, A, i)).toBe(BigInt(i));
    expect(await seqs(A)).toEqual([1, 2, 3]);
    expect((await db.erpOutbox.findMany({ where: { companyId: A }, orderBy: { seq: 'asc' } })).map((r) => r.key)).toEqual(['oms:store.changed:1', 'oms:store.changed:2', 'oms:store.changed:3']);
    expect(Number((await db.erpOutboxSeq.findUniqueOrThrow({ where: { companyId: A } })).lastSeq)).toBe(3);
  });

  it('a rolled-back transaction gives its number back: no hole', async () => {
    await expect(
      db.$transaction(async (tx) => {
        expect(await rec(tx, A, 4)).toBe(BigInt(4));
        throw new Error('the fact itself failed');
      })
    ).rejects.toThrow('the fact itself failed');
    expect(await seqs(A)).toEqual([1, 2, 3]);
    expect(await rec(db, A, 4)).toBe(BigInt(4));
    expect(await seqs(A)).toEqual([1, 2, 3, 4]);
  });

  it('two writers of one company queue: the second waits for the first to commit, and takes the next number', async () => {
    let releaseFirst!: () => void;
    const gate = new Promise<void>((r) => (releaseFirst = r));
    let firstHas!: () => void;
    const firstHolds = new Promise<void>((r) => (firstHas = r));
    const order: string[] = [];
    const first = db.$transaction(async (tx) => {
      const s = await rec(tx, A, 5);
      firstHas();
      await gate;
      order.push('first commits');
      return s;
    });
    await firstHolds;
    const second = db.$transaction(async (tx) => {
      const s = await rec(tx, A, 6);
      order.push('second got its number');
      return s;
    });
    await new Promise((r) => setTimeout(r, 300));
    expect(order).toEqual([]); // the second is stuck behind the first's lock
    releaseFirst();
    const [a, b] = await Promise.all([first, second]);
    expect([a, b]).toEqual([BigInt(5), BigInt(6)]);
    expect(order).toEqual(['first commits', 'second got its number']);
  });

  it('fifty concurrent writers get exactly the next fifty numbers, once each', async () => {
    const before = (await seqs(A)).length;
    await Promise.all(Array.from({ length: 50 }, (_, i) => rec(db, A, 100 + i)));
    const all = await seqs(A);
    expect(all.length).toBe(before + 50);
    expect(all).toEqual(Array.from({ length: all.length }, (_, i) => i + 1));
  });

  it('companies count apart', async () => {
    expect(await rec(db, B, 1)).toBe(BigInt(1));
    expect(await rec(db, B, 2)).toBe(BigInt(2));
    expect(await seqs(B)).toEqual([1, 2]);
  });

  it('an event built under the lock that has nothing to say gives its number back', async () => {
    const before = Number((await db.erpOutboxSeq.findUniqueOrThrow({ where: { companyId: B } })).lastSeq);
    expect(await recordErpEvent(db, { companyId: B, type: 'store.changed', build: async () => null })).toBeNull();
    expect(Number((await db.erpOutboxSeq.findUniqueOrThrow({ where: { companyId: B } })).lastSeq)).toBe(before);
    expect(await seqs(B)).toEqual(Array.from({ length: before }, (_, i) => i + 1));
  });

  it('a natural key written twice is refused, and the refused write gives its number back too', async () => {
    const last = (await seqs(B)).length;
    expect(await rec(db, B, 3, 'natural:1')).toBe(BigInt(last + 1));
    await expect(rec(db, B, 3, 'natural:1')).rejects.toThrow();
    expect(await seqs(B)).toEqual(Array.from({ length: last + 1 }, (_, i) => i + 1));
    expect(await rec(db, B, 4)).toBe(BigInt(last + 2));
  });

  it('with the switch off (or never set) not one row is written to either table', async () => {
    expect(await rec(db, OFF)).toBeNull();
    expect(await rec(db, `erp-never-${tag}`)).toBeNull();
    expect(await seqs(OFF)).toEqual([]);
    expect(await db.erpOutboxSeq.count({ where: { companyId: { in: [OFF, `erp-never-${tag}`] } } })).toBe(0);
  });

  it('a seq of 0 or less cannot be stored', async () => {
    await expect(db.$executeRaw`INSERT INTO "erp_outbox" ("company_id","seq","type","key","payload") VALUES (${A}, 0, 'store.changed', ${`zero-${tag}`}, '{}'::jsonb)`).rejects.toThrow();
  });
});
