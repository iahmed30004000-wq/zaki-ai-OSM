import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import { PrismaClient } from '@prisma/client';
import { recordErpEvent } from './outbox';
import { sequenceErpOutbox } from './sequencer';

/**
 * THE OUTBOX HAS NO HOLES — on a real PostgreSQL (S26a: staging + sequencer).
 *
 * Needs a scratch database: set `ERP_OUTBOX_TEST_DATABASE_URL` to a URL on localhost whose database name starts with `scratch_` and carries the word
 * `test`, migrations applied (`prisma migrate deploy`). Skipped otherwise (CI's kit database has no «test» in its name, by design; the shape
 * of every call is proved without a database in `the-erp-read-doors.test.ts`).
 *
 * A writer only STAGES its event (one insert, no lock on the company's counter row, so it never queues behind another writer's open
 * transaction). Only the sequencer numbers staged rows, in one short transaction of its own. What it proves, which no mock can:
 *   · a rolled-back writer leaves nothing staged, so there is nothing to number and no hole;
 *   · the staged rows are numbered 1, 2, 3 … in the order they were staged, with the key `oms:<type>:<seq>` when none was given;
 *   · fifty concurrent writers, and several sequencers running at once, give exactly 1..50, once each;
 *   · two writers of one company never wait for each other (the point of this step);
 *   · companies count apart; a natural key staged twice is refused, and one already numbered is silently dropped;
 *   · with the switch off not one row is written to any table.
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
  const staged = (companyId: string) => db.erpOutboxPending.count({ where: { companyId } });
  const lastSeq = async (companyId: string) => Number((await db.erpOutboxSeq.findUnique({ where: { companyId } }))?.lastSeq ?? 0);
  const ones = (n: number) => Array.from({ length: n }, (_, i) => i + 1);

  beforeAll(async () => {
    for (const c of [A, B]) await db.systemSetting.create({ data: { key: `erp.link:${c}`, value: '{"on":true}' } });
    await db.systemSetting.create({ data: { key: `erp.link:${OFF}`, value: '{"on":false}' } });
  });
  afterAll(async () => {
    for (const c of [A, B, OFF]) {
      await db.erpOutboxPending.deleteMany({ where: { companyId: c } });
      await db.erpOutbox.deleteMany({ where: { companyId: c } });
      await db.erpOutboxSeq.deleteMany({ where: { companyId: c } });
      await db.systemSetting.deleteMany({ where: { key: `erp.link:${c}` } });
    }
    await db.$disconnect();
  });

  it('a writer only stages: nothing is numbered until the sequencer runs, then 1, 2, 3 with keys oms:<type>:<seq>', async () => {
    for (let i = 1; i <= 3; i++) expect(await rec(db, A, i)).not.toBeNull();
    expect(await staged(A)).toBe(3);
    expect(await seqs(A)).toEqual([]);
    expect(await sequenceErpOutbox(A, db)).toBe(3);
    expect(await staged(A)).toBe(0);
    expect(await seqs(A)).toEqual([1, 2, 3]);
    expect((await db.erpOutbox.findMany({ where: { companyId: A }, orderBy: { seq: 'asc' } })).map((r) => r.key)).toEqual(['oms:store.changed:1', 'oms:store.changed:2', 'oms:store.changed:3']);
    expect((await db.erpOutbox.findMany({ where: { companyId: A }, orderBy: { seq: 'asc' } })).map((r) => (r.payload as { id: string }).id)).toEqual(['s1', 's2', 's3']);
    expect(await lastSeq(A)).toBe(3);
    expect(await sequenceErpOutbox(A, db)).toBe(0); // nothing left: a no-op
  });

  it('a rolled-back transaction leaves nothing staged: no hole, no burned number', async () => {
    await expect(
      db.$transaction(async (tx) => {
        expect(await rec(tx, A, 4)).not.toBeNull();
        throw new Error('the fact itself failed');
      })
    ).rejects.toThrow('the fact itself failed');
    expect(await staged(A)).toBe(0);
    expect(await sequenceErpOutbox(A, db)).toBe(0);
    expect(await rec(db, A, 4)).not.toBeNull();
    await sequenceErpOutbox(A, db);
    expect(await seqs(A)).toEqual([1, 2, 3, 4]);
  });

  it('two writers of one company never wait for each other: the second stages while the first transaction is still open', async () => {
    let releaseFirst!: () => void;
    const gate = new Promise<void>((r) => (releaseFirst = r));
    let firstHas!: () => void;
    const firstHolds = new Promise<void>((r) => (firstHas = r));
    const first = db.$transaction(async (tx) => {
      await rec(tx, A, 5);
      firstHas();
      await gate;
    });
    await firstHolds;
    // the first is open and holds its row; the second commits at once (it would have queued behind it before S26a)
    const started = Date.now();
    await rec(db, A, 6);
    expect(Date.now() - started).toBeLessThan(4000);
    // …and the sequencer, in the meantime, numbers what is committed without waiting for the open one
    expect(await sequenceErpOutbox(A, db)).toBe(1);
    expect(await seqs(A)).toEqual([1, 2, 3, 4, 5]);
    releaseFirst();
    await first;
    expect(await sequenceErpOutbox(A, db)).toBe(1);
    expect(await seqs(A)).toEqual([1, 2, 3, 4, 5, 6]);
    // the ids that were committed late are numbered late: the order is the order of NUMBERING (commit order within a pass), which the ERP reads
    const rows = await db.erpOutbox.findMany({ where: { companyId: A }, orderBy: { seq: 'asc' } });
    expect(rows.slice(-2).map((r) => (r.payload as { id: string }).id)).toEqual(['s6', 's5']);
  });

  it('fifty concurrent writers, then several sequencers at once: exactly the next fifty numbers, once each', async () => {
    const before = (await seqs(A)).length;
    await Promise.all(Array.from({ length: 50 }, (_, i) => rec(db, A, 100 + i)));
    const moved = await Promise.all(Array.from({ length: 6 }, () => sequenceErpOutbox(A, db)));
    expect(moved.reduce((a, b) => a + b, 0)).toBe(50);
    const all = await seqs(A);
    expect(all).toEqual(ones(before + 50));
    expect(await staged(A)).toBe(0);
    expect(await lastSeq(A)).toBe(before + 50);
  });

  it('writers and sequencers racing: every staged event is numbered exactly once, with no hole', async () => {
    const before = (await seqs(A)).length;
    const writers = Array.from({ length: 30 }, (_, i) => rec(db, A, 300 + i).then(() => sequenceErpOutbox(A, db)));
    await Promise.all(writers);
    await sequenceErpOutbox(A, db);
    expect(await seqs(A)).toEqual(ones(before + 30));
  });

  it('a batch limit numbers the oldest first and the next pass continues where it stopped', async () => {
    const before = (await seqs(B)).length;
    for (let i = 0; i < 5; i++) await rec(db, B, 500 + i);
    expect(await sequenceErpOutbox(B, db, 2)).toBe(5); // loops passes of 2 until nothing is left
    expect(await seqs(B)).toEqual(ones(before + 5));
    expect((await db.erpOutbox.findMany({ where: { companyId: B }, orderBy: { seq: 'asc' } })).map((r) => (r.payload as { id: string }).id)).toEqual(['s500', 's501', 's502', 's503', 's504']);
  });

  it('companies count apart', async () => {
    const b = await seqs(B);
    await rec(db, B, 1);
    await rec(db, B, 2);
    await sequenceErpOutbox(B, db);
    expect(await seqs(B)).toEqual(ones(b.length + 2));
    expect(await sequenceErpOutbox(`erp-never-${tag}`, db)).toBe(0);
  });

  it('an event built under the advisory lock that has nothing to say stages nothing', async () => {
    const before = await staged(B);
    expect(await recordErpEvent(db, { companyId: B, type: 'store.changed', build: async () => null })).toBeNull();
    expect(await staged(B)).toBe(before);
    expect(await recordErpEvent(db, { companyId: B, type: 'store.changed', build: async () => data(9) })).not.toBeNull();
    expect(await staged(B)).toBe(before + 1);
    await sequenceErpOutbox(B, db);
  });

  it('builders of one company are serialised: the second builder reads the state AFTER the first committed', async () => {
    let releaseFirst!: () => void;
    const gate = new Promise<void>((r) => (releaseFirst = r));
    let firstHas!: () => void;
    const firstHolds = new Promise<void>((r) => (firstHas = r));
    const order: string[] = [];
    const first = db.$transaction(async (tx) => {
      await recordErpEvent(tx, { companyId: A, type: 'store.changed', build: async () => { order.push('first built'); return data(700); } });
      firstHas();
      await gate;
      order.push('first commits');
    });
    await firstHolds;
    const second = db.$transaction(async (tx) => {
      await recordErpEvent(tx, { companyId: A, type: 'store.changed', build: async () => { order.push('second built'); return data(701); } });
    });
    await new Promise((r) => setTimeout(r, 300));
    expect(order).toEqual(['first built']); // the second is stuck behind the first's advisory lock
    releaseFirst();
    await Promise.all([first, second]);
    expect(order).toEqual(['first built', 'first commits', 'second built']);
    await sequenceErpOutbox(A, db);
  });

  it('a sequencer that finds the counter row held returns at once (nothing waits); the holder, or the next call, numbers the rows', async () => {
    await rec(db, A, 800);
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    let held!: () => void;
    const holds = new Promise<void>((r) => (held = r));
    const holder = db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "last_seq" FROM "erp_outbox_seq" WHERE "company_id" = ${A} FOR UPDATE`;
      held();
      await gate;
    });
    await holds;
    const started = Date.now();
    expect(await sequenceErpOutbox(A, db)).toBe(0);
    expect(Date.now() - started).toBeLessThan(2000); // not the 3 s lock timeout
    expect(await staged(A)).toBe(1);
    release();
    await holder;
    expect(await sequenceErpOutbox(A, db)).toBe(1);
  });

  it('a natural key staged twice is refused; one already numbered is silently dropped, never numbered twice', async () => {
    const base = (await seqs(B)).length;
    expect(await rec(db, B, 3, 'natural:1')).not.toBeNull();
    await expect(rec(db, B, 3, 'natural:1')).rejects.toThrow(); // still staged: unique violation
    expect(await sequenceErpOutbox(B, db)).toBe(1);
    expect(await seqs(B)).toEqual(ones(base + 1));
    // staged again after it was numbered: the sequencer drops the repeat and leaves no hole
    expect(await rec(db, B, 3, 'natural:1')).not.toBeNull();
    expect(await sequenceErpOutbox(B, db)).toBe(0);
    expect(await staged(B)).toBe(0);
    expect(await seqs(B)).toEqual(ones(base + 1));
    expect(await rec(db, B, 4)).not.toBeNull();
    await sequenceErpOutbox(B, db);
    expect(await seqs(B)).toEqual(ones(base + 2));
  });

  it('with the switch off (or never set) not one row is written to any table', async () => {
    expect(await rec(db, OFF)).toBeNull();
    expect(await rec(db, `erp-never-${tag}`)).toBeNull();
    expect(await seqs(OFF)).toEqual([]);
    expect(await staged(OFF)).toBe(0);
    expect(await db.erpOutboxPending.count({ where: { companyId: `erp-never-${tag}` } })).toBe(0);
    expect(await db.erpOutboxSeq.count({ where: { companyId: { in: [OFF, `erp-never-${tag}`] } } })).toBe(0);
  });

  it('a seq of 0 or less cannot be stored', async () => {
    await expect(db.$executeRaw`INSERT INTO "erp_outbox" ("company_id","seq","type","key","payload") VALUES (${A}, 0, 'store.changed', ${`zero-${tag}`}, '{}'::jsonb)`).rejects.toThrow();
  });
});
