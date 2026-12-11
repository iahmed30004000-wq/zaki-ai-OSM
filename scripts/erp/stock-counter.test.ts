/**
 * THE COUNTER'S WRITER ON A REAL POSTGRESQL (step S24) — `applyCounterOp`.
 *
 * Database tests run only against a scratch PostgreSQL: `BASELINE_TEST_DATABASE_URL` (what the kit's `verify-on-postgres` job sets) or
 * `ERP_OUTBOX_TEST_DATABASE_URL`, a URL on localhost whose database name starts with `scratch_`, migrations applied. Without one they are skipped, so the
 * vitest job of CI (no PostgreSQL) stays green; the kit's job runs them (`scripts/verify-on-postgres/baseline.mjs` runs everything under `scripts/erp`).
 *
 * What no mock can prove, and this does:
 *   · two transactions racing for the last unit: exactly one RESERVE wins; N racing for M units: exactly M win;
 *   · the same call replayed (also at the same instant) writes once and answers the same;
 *   · three steps with the third refused change nothing, and leave no zero row behind;
 *   · the sum of a row's event deltas IS the row, after a mixed day;
 *   · opposite lock orders do not deadlock (rows are locked in key order);
 *   · the outbox row stands or falls with the counter write, and appears only while the company's link is on;
 *   · the database itself refuses an UPDATE or DELETE of an event, and a negative reserved or shipped.
 */
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PrismaClient } from '@prisma/client';
import { applyCounterOp, NotInTransaction, type ApplyCounterInput } from '../../src/lib/stock-counter';
import { sequenceErpOutbox } from '../../src/lib/erp/sequencer';

// ───────────────────────── without a database ─────────────────────────

describe('applyCounterOp — refuses before it touches anything', () => {
  const noDb = {} as never; // no `$transaction`, so it counts as a transaction; a bad call never reaches a query
  const base: ApplyCounterInput = { companyId: 'c', key: 'k', source: 'ERP', steps: [{ op: 'RECEIPT', warehouseId: 'w', itemKey: 'i', qty: 1 }] };
  it('on the root client (it must be given a transaction)', async () => {
    await expect(applyCounterOp({ $transaction: () => undefined } as never, base)).rejects.toBeInstanceOf(NotInTransaction);
  });
  it('an ERP op sent as the order system, and the other way round', async () => {
    expect(await applyCounterOp(noDb, { ...base, source: 'OMS' })).toMatchObject({ ok: false, code: 'BAD_INPUT', step: 0 });
    expect(await applyCounterOp(noDb, { ...base, steps: [{ op: 'RESERVE', warehouseId: 'w', itemKey: 'i', qty: 1 }] })).toMatchObject({ ok: false, code: 'BAD_INPUT' });
  });
  it('an order-system op the ERP is told about, with no order named', async () => {
    const r = await applyCounterOp(noDb, { ...base, source: 'OMS', steps: [{ op: 'RESERVE', warehouseId: 'w', itemKey: 'i', qty: 1 }] });
    expect(r).toMatchObject({ ok: false, code: 'BAD_INPUT', step: 0 });
  });
  it('no key, no steps, a key too long, a step with no warehouse', async () => {
    expect(await applyCounterOp(noDb, { ...base, key: '' })).toMatchObject({ ok: false, code: 'BAD_INPUT' });
    expect(await applyCounterOp(noDb, { ...base, steps: [] })).toMatchObject({ ok: false, code: 'BAD_INPUT' });
    expect(await applyCounterOp(noDb, { ...base, key: 'x'.repeat(201) })).toMatchObject({ ok: false, code: 'BAD_INPUT' });
    expect(await applyCounterOp(noDb, { ...base, steps: [{ op: 'RECEIPT', warehouseId: '', itemKey: 'i', qty: 1 }] })).toMatchObject({ ok: false, code: 'BAD_INPUT' });
  });
});

// ───────────────────────── on a scratch PostgreSQL ─────────────────────────

const URL_ = process.env.BASELINE_TEST_DATABASE_URL || process.env.ERP_OUTBOX_TEST_DATABASE_URL;
const scratch = (() => {
  if (!URL_) return false;
  const u = new URL(URL_);
  return ['localhost', '127.0.0.1'].includes(u.hostname) && decodeURIComponent(u.pathname.slice(1)).startsWith('scratch_');
})();
if (URL_ && !scratch) throw new Error('the test database must be on localhost with a name starting scratch_');

describe.skipIf(!scratch)('on a scratch PostgreSQL', () => {
  const db = new PrismaClient({ datasourceUrl: URL_ });
  const tag = randomUUID().slice(0, 8);
  const C = `s24-c-${tag}`;
  const LINKED = `s24-linked-${tag}`;
  const W1 = `w1-${tag}`;
  const W2 = `w2-${tag}`;
  let n = 0;
  const key = (p = 'k') => `${p}-${tag}-${++n}`;
  const apply = (input: Omit<ApplyCounterInput, 'companyId'> & { companyId?: string }) => db.$transaction((tx) => applyCounterOp(tx, { companyId: C, ...input }));
  const row = (w: string, item: string, v = '', companyId = C) => db.stockCounter.findUnique({ where: { companyId_warehouseId_itemKey_variantKey: { companyId, warehouseId: w, itemKey: item, variantKey: v } } });
  const receipt = (item: string, qty: number, w = W1) =>
    apply({ key: key('rc'), source: 'ERP', steps: [{ op: 'RECEIPT', warehouseId: w, itemKey: item, qty }] });
  const order = { orderId: 'o1', orderItemId: 'oi1', orderNumber: 'T-1', storeId: 'st1' };
  const reserve = (item: string, qty = 1, k = key('rs'), companyId = C) =>
    db.$transaction((tx) => applyCounterOp(tx, { companyId, key: k, source: 'OMS', steps: [{ op: 'RESERVE', warehouseId: W1, itemKey: item, qty, ...order }] }));

  beforeAll(async () => {
    await db.systemSetting.create({ data: { key: `erp.link:${LINKED}`, value: '{"on":true}' } });
  });
  afterAll(async () => {
    // The events are append-only on purpose: the test's own rows are cleared with the trigger off, inside one transaction.
    await db.$transaction(async (tx) => {
      await tx.$executeRawUnsafe('ALTER TABLE "stock_counter_events" DISABLE TRIGGER stock_counter_events_no_delete');
      await tx.$executeRaw`DELETE FROM "stock_counter_events" WHERE "company_id" IN (${C}, ${LINKED})`;
      await tx.$executeRawUnsafe('ALTER TABLE "stock_counter_events" ENABLE TRIGGER stock_counter_events_no_delete');
    });
    await db.stockCounter.deleteMany({ where: { companyId: { in: [C, LINKED] } } });
    await db.erpOutbox.deleteMany({ where: { companyId: LINKED } });
    await db.erpOutboxSeq.deleteMany({ where: { companyId: LINKED } });
    await db.systemSetting.deleteMany({ where: { key: `erp.link:${LINKED}` } });
    await db.$disconnect();
  });

  it('a day of ops: receive, reserve, ship, deliver — the figures after each, and the row is the sum of its events', async () => {
    const item = key('day');
    expect(await receipt(item, 10)).toMatchObject({ ok: true, applied: [{ available: 10, reserved: 0, shipped: 0 }] });
    expect(await reserve(item, 4)).toMatchObject({ ok: true, applied: [{ available: 6, reserved: 4, shipped: 0 }] });
    const ship = await db.$transaction((tx) => applyCounterOp(tx, { companyId: C, key: key('sh'), source: 'OMS', steps: [{ op: 'SHIP', warehouseId: W1, itemKey: item, qty: 3, ...order }] }));
    expect(ship).toMatchObject({ ok: true, applied: [{ available: 6, reserved: 1, shipped: 3 }] });
    const del = await db.$transaction((tx) => applyCounterOp(tx, { companyId: C, key: key('dl'), source: 'OMS', steps: [{ op: 'DELIVER', warehouseId: W1, itemKey: item, qty: 3, ...order }] }));
    expect(del).toMatchObject({ ok: true, applied: [{ available: 6, reserved: 1, shipped: 0, review: false }] });
    expect(await row(W1, item)).toMatchObject({ available: 6, reserved: 1, shipped: 0 });
    const sums = await db.$queryRaw<{ a: bigint; r: bigint; s: bigint; last: bigint }[]>`
      SELECT SUM("d_available") AS a, SUM("d_reserved") AS r, SUM("d_shipped") AS s, MAX("seq") AS last FROM "stock_counter_events" WHERE "company_id" = ${C} AND "item_key" = ${item}`;
    expect([Number(sums[0].a), Number(sums[0].r), Number(sums[0].s)]).toEqual([6, 1, 0]);
    expect(Number((await row(W1, item))!.lastSeq)).toBe(Number(sums[0].last));
  });

  it('three steps with the third refused: nothing changes, and no zero row is left behind', async () => {
    const have = key('have');
    const fresh = key('fresh');
    await receipt(have, 5);
    const r = await apply({
      key: key('multi'),
      source: 'ERP',
      steps: [
        { op: 'RECEIPT', warehouseId: W1, itemKey: have, qty: 2 },
        { op: 'RECEIPT', warehouseId: W2, itemKey: fresh, qty: 7 },
        { op: 'ISSUE', warehouseId: W1, itemKey: have, qty: 99 },
      ],
    });
    expect(r).toMatchObject({ ok: false, code: 'NOT_ENOUGH_AVAILABLE', step: 2, rows: [{ itemKey: have, available: 7 }] }); // 7 = 5 + the first step of THIS call: the figure the caller shows
    expect(await row(W1, have)).toMatchObject({ available: 5 });
    expect(await row(W2, fresh)).toBeNull();
    expect(await db.stockCounterEvent.count({ where: { companyId: C, itemKey: { in: [have, fresh] } } })).toBe(1); // only the first receipt of `have`
  });

  it('an ISSUE on an item that was never received is refused and creates no row', async () => {
    const ghost = key('ghost');
    expect(await apply({ key: key('is'), source: 'ERP', steps: [{ op: 'ISSUE', warehouseId: W1, itemKey: ghost, qty: 1 }] })).toMatchObject({ ok: false, code: 'NOT_ENOUGH_AVAILABLE', rows: [{ available: 0 }] });
    expect(await row(W1, ghost)).toBeNull();
  });

  it('two steps on one row see each other (receive 3, then issue 3, in one call)', async () => {
    const item = key('pair');
    const r = await apply({ key: key('pr'), source: 'ERP', steps: [{ op: 'RECEIPT', warehouseId: W1, itemKey: item, qty: 3 }, { op: 'ISSUE', warehouseId: W1, itemKey: item, qty: 3 }] });
    expect(r).toMatchObject({ ok: true, applied: [{ available: 3 }, { available: 0 }] });
  });

  it('the same call replayed writes nothing and answers the first answer', async () => {
    const item = key('rp');
    const k = key('replayed');
    const first = await apply({ key: k, source: 'ERP', steps: [{ op: 'RECEIPT', warehouseId: W1, itemKey: item, qty: 4 }] });
    const again = await apply({ key: k, source: 'ERP', steps: [{ op: 'RECEIPT', warehouseId: W1, itemKey: item, qty: 4 }] });
    expect(first).toMatchObject({ ok: true, replay: false });
    expect(again).toMatchObject({ ok: true, replay: true, applied: (first as { applied: unknown[] }).applied });
    expect(await row(W1, item)).toMatchObject({ available: 4 });
    expect(await db.stockCounterEvent.count({ where: { companyId: C, itemKey: item } })).toBe(1);
  });

  it('the same call at the same instant: one writes, the other replays', async () => {
    const item = key('rp2');
    const k = key('both');
    const call = () => apply({ key: k, source: 'ERP', steps: [{ op: 'RECEIPT', warehouseId: W1, itemKey: item, qty: 5 }] });
    const [a, b] = await Promise.all([call(), call()]);
    expect([a, b].filter((x) => x.ok && !x.replay)).toHaveLength(1);
    expect([a, b].filter((x) => x.ok && x.replay)).toHaveLength(1);
    expect(await row(W1, item)).toMatchObject({ available: 5 });
  });

  it('a key that is only the start of another call’s key is not a replay; another company may use the same key; the same key with other steps is refused', async () => {
    const item = key('kk');
    const long = key('doc');
    await apply({ key: `${long}:line-2`, source: 'ERP', steps: [{ op: 'RECEIPT', warehouseId: W1, itemKey: item, qty: 3 }] });
    expect(await apply({ key: long, source: 'ERP', steps: [{ op: 'RECEIPT', warehouseId: W1, itemKey: item, qty: 4 }] })).toMatchObject({ ok: true, replay: false });
    expect(await row(W1, item)).toMatchObject({ available: 7 });
    expect(await apply({ key: long, source: 'ERP', steps: [{ op: 'RECEIPT', warehouseId: W1, itemKey: item, qty: 9 }] })).toMatchObject({ ok: false, code: 'KEY_REUSED' });
    expect(await row(W1, item)).toMatchObject({ available: 7 });
    // the same key in another company is a different call, not a collision and not a replay
    expect(await apply({ companyId: LINKED, key: long, source: 'ERP', steps: [{ op: 'RECEIPT', warehouseId: W1, itemKey: item, qty: 1 }] })).toMatchObject({ ok: true, replay: false });
    expect(await row(W1, item, '', LINKED)).toMatchObject({ available: 1 });
  });

  it('two transactions racing for the last unit: exactly one RESERVE wins', async () => {
    const item = key('last');
    await receipt(item, 1);
    const [a, b] = await Promise.all([reserve(item), reserve(item)]);
    expect([a, b].filter((x) => x.ok)).toHaveLength(1);
    expect([a, b].filter((x) => !x.ok)).toMatchObject([{ code: 'NOT_ENOUGH_AVAILABLE', rows: [{ available: 0, reserved: 1 }] }]);
    expect(await row(W1, item)).toMatchObject({ available: 0, reserved: 1 });
  });

  it('twelve racing for five units: exactly five win', async () => {
    const item = key('five');
    await receipt(item, 5);
    const results = await Promise.all(Array.from({ length: 12 }, () => reserve(item)));
    expect(results.filter((x) => x.ok)).toHaveLength(5);
    expect(await row(W1, item)).toMatchObject({ available: 0, reserved: 5 });
  });

  it('opposite lock orders over the same two rows do not deadlock', async () => {
    const x = key('x');
    const y = key('y');
    await receipt(x, 50);
    await receipt(y, 50);
    const pair = (a: string, b: string) => apply({ key: key('lo'), source: 'ERP', steps: [{ op: 'RECEIPT', warehouseId: W1, itemKey: a, qty: 1 }, { op: 'RECEIPT', warehouseId: W1, itemKey: b, qty: 1 }] });
    const results = await Promise.all(Array.from({ length: 20 }, (_, i) => (i % 2 ? pair(x, y) : pair(y, x))));
    expect(results.every((r) => r.ok)).toBe(true);
    expect(await row(W1, x)).toMatchObject({ available: 70 });
    expect(await row(W1, y)).toMatchObject({ available: 70 });
  });

  it('variants are rows of their own', async () => {
    const item = key('var');
    await apply({ key: key('v'), source: 'ERP', steps: [{ op: 'RECEIPT', warehouseId: W1, itemKey: item, variantKey: 'a', qty: 3 }, { op: 'RECEIPT', warehouseId: W1, itemKey: item, variantKey: 'b', qty: 8 }] });
    expect(await row(W1, item, 'a')).toMatchObject({ available: 3 });
    expect(await row(W1, item, 'b')).toMatchObject({ available: 8 });
    expect(await row(W1, item, '')).toBeNull();
  });

  it('a parcel delivered with no waybill: the fallback is flagged for review', async () => {
    const item = key('nowb');
    await receipt(item, 3);
    await reserve(item, 2);
    const r = await db.$transaction((tx) => applyCounterOp(tx, { companyId: C, key: key('dl'), source: 'OMS', steps: [{ op: 'DELIVER', warehouseId: W1, itemKey: item, qty: 2, ...order }] }));
    expect(r).toMatchObject({ ok: true, applied: [{ available: 1, reserved: 0, shipped: 0, review: true }] });
    expect(await db.stockCounterEvent.count({ where: { companyId: C, itemKey: item, review: true } })).toBe(1);
  });

  describe('the outbox', () => {
    it('with the link off an order-system op writes its counter event and no outbox row', async () => {
      const item = key('off');
      await receipt(item, 2);
      const r = await reserve(item);
      expect(r).toMatchObject({ ok: true, outboxWritten: 0 });
      expect(await db.erpOutbox.count({ where: { companyId: C } })).toBe(0);
      expect(await db.erpOutboxPending.count({ where: { companyId: C } })).toBe(0);
    });

    it('with the link on a RESERVE writes `stock.reserved` carrying the counter event’s seq; the ERP’s own ops write none', async () => {
      const item = key('on');
      await apply({ companyId: LINKED, key: key('rc'), source: 'ERP', steps: [{ op: 'RECEIPT', warehouseId: W1, itemKey: item, qty: 3 }] });
      await sequenceErpOutbox(LINKED, db);
      expect(await db.erpOutbox.count({ where: { companyId: LINKED } })).toBe(0);
      expect(await db.erpOutboxPending.count({ where: { companyId: LINKED } })).toBe(0);
      const r = await reserve(item, 2, key('rs'), LINKED);
      expect(r).toMatchObject({ ok: true, outboxWritten: 1 });
      expect(await db.erpOutboxPending.count({ where: { companyId: LINKED } })).toBe(1); // staged by the writer, numbered by the sequencer
      await sequenceErpOutbox(LINKED, db);
      const [ev] = await db.erpOutbox.findMany({ where: { companyId: LINKED } });
      expect(ev).toMatchObject({ type: 'stock.reserved', seq: BigInt(1) });
      expect(ev.payload).toEqual({ ...{ order_id: 'o1', order_number: 'T-1', store_id: 'st1', order_item_id: 'oi1' }, warehouse_id: W1, item_key: item, variant_key: '', qty: 2, counter_seq: (r as { applied: { seq: number }[] }).applied[0].seq });
    });

    it('a rolled-back transaction takes the counter write and the staged outbox row with it', async () => {
      const item = key('rb');
      await apply({ companyId: LINKED, key: key('rc'), source: 'ERP', steps: [{ op: 'RECEIPT', warehouseId: W1, itemKey: item, qty: 3 }] });
      await sequenceErpOutbox(LINKED, db);
      const before = await db.erpOutbox.count({ where: { companyId: LINKED } });
      await expect(
        db.$transaction(async (tx) => {
          const r = await applyCounterOp(tx, { companyId: LINKED, key: key('rs'), source: 'OMS', steps: [{ op: 'RESERVE', warehouseId: W1, itemKey: item, qty: 1, ...order }] });
          expect(r.ok).toBe(true);
          throw new Error('the order failed to save');
        })
      ).rejects.toThrow('the order failed to save');
      expect(await row(W1, item, '', LINKED)).toMatchObject({ available: 3, reserved: 0 });
      expect(await db.erpOutboxPending.count({ where: { companyId: LINKED } })).toBe(0);
      await sequenceErpOutbox(LINKED, db);
      expect(await db.erpOutbox.count({ where: { companyId: LINKED } })).toBe(before);
    });
  });

  describe('the database itself', () => {
    it('refuses to update or delete an event', async () => {
      const [e] = await db.stockCounterEvent.findMany({ where: { companyId: C }, take: 1 });
      await expect(db.$executeRaw`UPDATE "stock_counter_events" SET "qty" = 99 WHERE "seq" = ${e.seq}`).rejects.toThrow(/append-only/);
      await expect(db.$executeRaw`DELETE FROM "stock_counter_events" WHERE "seq" = ${e.seq}`).rejects.toThrow(/append-only/);
    });
    it('refuses TRUNCATE of the events too', async () => {
      await expect(db.$executeRawUnsafe('TRUNCATE "stock_counter_events"')).rejects.toThrow(/append-only/);
    });
    it('refuses a negative reserved or shipped, and a repeated key', async () => {
      const item = key('chk');
      await receipt(item, 1);
      await expect(db.$executeRaw`UPDATE "stock_counters" SET "reserved" = -1 WHERE "company_id" = ${C} AND "item_key" = ${item}`).rejects.toThrow();
      await expect(db.$executeRaw`UPDATE "stock_counters" SET "shipped" = -1 WHERE "company_id" = ${C} AND "item_key" = ${item}`).rejects.toThrow();
      const [e] = await db.stockCounterEvent.findMany({ where: { companyId: C, itemKey: item } });
      await expect(
        db.$executeRaw`INSERT INTO "stock_counter_events" ("company_id","warehouse_id","item_key","op","qty","d_available","d_reserved","d_shipped","available_after","reserved_after","shipped_after","source","key")
          VALUES (${C}, ${W1}, ${item}, 'RECEIPT', 1, 1, 0, 0, 1, 0, 0, 'ERP', ${e.key})`
      ).rejects.toThrow();
    });
  });
});
