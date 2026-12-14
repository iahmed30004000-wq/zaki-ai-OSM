import { afterEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { bucketsOf } from './stock-buckets';
import { JIT_MODE, LIST_READ, PAGE_READ, PLAN_CACHE_MODE, SNAPSHOT_START, STATEMENT_TIMEOUT, pageBucketsOf, readPageBuckets } from './stock-buckets-page';
import { availableStock } from './reservation';
import { stripComments } from './guard-source';
import { CO, memoryDb, world, type Tables } from './stock-buckets.memory-db.test';

/**
 * ═════════════════════════════════════════════════════════════════
 * THE BUCKETS AS A PAGE ASKS THEM (`stock-buckets-page.ts`) — the owner's hoodie of 13/12, through the one door both screens use
 *
 *  Ⅰ `pageBucketsOf`: «راجع» is added up here, once, so no screen does arithmetic on stock;
 *  Ⅱ the hoodie — 284 on the shelf, 125 held (65 with the courier, 27 coming back, 33 booked) — comes out as 159 · 33 · 92 · 192 · 284,
 *    and `free` is the number `availableStock` has always said;
 *  Ⅲ ONE read-only snapshot with explicit waits, every statement through it;
 *  Ⅳ it never throws and never writes: a read that fails is `null` (the screens leave the figure out), and the log has the error's
 *    NAME only.
 * ═════════════════════════════════════════════════════════════════
 */

const HOODIE = 'prod-hoodie';
const NOTHING = 'prod-nothing';

/** The case that started it: 284 on the shelf, 65 with the courier, 27 coming back (no receipt), 33 confirmed and still in the building. */
function hoodie() {
  const w = world();
  w.shelf(HOODIE, 284);
  w.order({ status: 'SHIPPED', stamped: true, lines: [{ product: HOODIE, qty: 65 }] });
  w.order({ status: 'RETURNED', stamped: true, lines: [{ product: HOODIE, qty: 27 }] });
  w.order({ lines: [{ product: HOODIE, qty: 33 }] });
  return w;
}

/** A client that is only a transaction door: if the reader touched the client itself (not the transaction), it would throw. */
function clientOver(t: Tables, o: { failOn?: 'begin' | 'statement'; message?: string; code?: string } = {}) {
  const statements: string[] = [];
  const seen = { options: undefined as unknown };
  const tx = {
    ...memoryDb(t),
    $executeRawUnsafe: vi.fn(async (sql: string) => {
      statements.push(sql);
      return 0;
    }),
    $queryRaw: vi.fn(async (strings: TemplateStringsArray, ...values: unknown[]) => {
      statements.push(`${strings.join('?')} [${values.join(',')}]`);
      return [];
    }),
  };
  if (o.failOn === 'statement') {
    tx.productionBatch.groupBy = async () => {
      throw Object.assign(new Error(o.message ?? 'boom'), { name: 'PrismaClientKnownRequestError', ...(o.code ? { code: o.code } : {}) });
    };
  }
  const $transaction = vi.fn(async (fn: (tx: unknown) => Promise<unknown>, options?: unknown) => {
    seen.options = options;
    if (o.failOn === 'begin') {
      throw Object.assign(new Error(o.message ?? 'Transaction API error'), { name: 'PrismaClientKnownRequestError', ...(o.code ? { code: o.code } : {}) });
    }
    return fn(tx);
  });
  return { client: { $transaction } as never, $transaction, tx, statements, seen };
}

afterEach(() => vi.restoreAllMocks());

describe('Ⅰ the page shape: «راجع» is added up once, here', () => {
  it('«راجع» is what the courier says is coming back plus what a consumed parcel still owes — the rest passes through untouched', () => {
    const b = bucketsOf({ onHand: 284, held: 125, shipped: { withCourier: 65, returning: 27 }, owedBack: 6 });
    expect(pageBucketsOf(b)).toEqual({
      free: 159,
      booked: 33,
      shipped: { total: 98, withCourier: 65, comingBack: 33 },
      inWarehouse: 192,
      owned: 290,
    });
  });

  it('carries no figure the reader did not say: «مسلَّم» is not in it, and nothing is rounded or clipped (an oversold shelf stays negative)', () => {
    const page = pageBucketsOf(bucketsOf({ onHand: 2, held: 5, shipped: { withCourier: 1 } }));
    // owned = onHand + owedBack = 2 (free −3 + booked 4 + shipped 1): the shelf holds 2, five are promised, one of those is with the courier
    expect(page).toEqual({ free: -3, booked: 4, shipped: { total: 1, withCourier: 1, comingBack: 0 }, inWarehouse: 1, owned: 2 });
    expect(Object.keys(page).sort()).toEqual(['booked', 'free', 'inWarehouse', 'owned', 'shipped']);
  });
});

describe('Ⅱ the hoodie of 13/12, through the real reader', () => {
  it('284 on the shelf · 125 held (65 with the courier, 27 coming back) → 159 free · 33 booked · 92 shipped · 192 in the warehouse · 284 owned', async () => {
    const w = hoodie();
    const { client } = clientOver(w.t);
    const answer = await readPageBuckets(client, { companyId: CO, options: PAGE_READ, productIds: [HOODIE] });
    expect(answer?.get(HOODIE)).toEqual({
      free: 159,
      booked: 33,
      shipped: { total: 92, withCourier: 65, comingBack: 27 },
      inWarehouse: 192,
      owned: 284,
    });
  });

  it('`free` is the very number the old page called «متاح»: availableStock, to the unit — and `booked + shipped` is what it called «محجوز»', async () => {
    const w = hoodie();
    const { client, tx } = clientOver(w.t);
    const page = (await readPageBuckets(client, { companyId: CO, options: PAGE_READ, productIds: [HOODIE] }))!.get(HOODIE)!;
    expect(page.free).toBe(await availableStock(tx as never, CO, HOODIE));
    expect(page.booked + page.shipped.total).toBe(125);
  });

  it('every product asked is in the answer, a product nothing touches with zeros — and one asked twice is asked once', async () => {
    const w = hoodie();
    const { client, tx } = clientOver(w.t);
    const answer = await readPageBuckets(client, { companyId: CO, options: PAGE_READ, productIds: [HOODIE, NOTHING, HOODIE] });
    expect([...answer!.keys()].sort()).toEqual([HOODIE, NOTHING].sort());
    expect(answer!.get(NOTHING)).toEqual({ free: 0, booked: 0, shipped: { total: 0, withCourier: 0, comingBack: 0 }, inWarehouse: 0, owned: 0 });
    expect(tx.$executeRawUnsafe).toHaveBeenCalledTimes(1);
  });

  it('another company’s orders and shelf are not in the answer', async () => {
    const w = hoodie();
    w.shelf(HOODIE, 1000, { company: 'co-other' });
    w.order({ company: 'co-other', status: 'SHIPPED', stamped: true, lines: [{ product: HOODIE, qty: 40 }] });
    const { client } = clientOver(w.t);
    const answer = await readPageBuckets(client, { companyId: CO, options: PAGE_READ, productIds: [HOODIE] });
    expect(answer!.get(HOODIE)).toMatchObject({ free: 159, shipped: { total: 92 }, owned: 284 });
  });
});

describe('Ⅲ one read-only snapshot, with explicit waits', () => {
  it('opens ONE transaction, with an explicit timeout and an explicit wait for a connection — the product’s page waits less than the list', async () => {
    const { client, $transaction, seen } = clientOver(hoodie().t);
    await readPageBuckets(client, { companyId: CO, options: PAGE_READ, productIds: [HOODIE] });
    expect($transaction).toHaveBeenCalledTimes(1);
    expect(seen.options).toEqual(PAGE_READ);
    await readPageBuckets(client, { companyId: CO, options: LIST_READ, productIds: [HOODIE] });
    expect(seen.options).toEqual(LIST_READ);
    for (const o of [PAGE_READ, LIST_READ]) {
      expect(o.timeout).toBeGreaterThan(0);
      expect(o.maxWait).toBeGreaterThan(0);
      expect(o.maxWait).toBeLessThan(o.timeout);
    }
    // The answer waits for the read: the page's ceiling is short, the list's longer, and neither is longer than the statement limit plus a few seconds.
    expect(PAGE_READ.timeout).toBeLessThan(LIST_READ.timeout);
    expect(PAGE_READ.timeout).toBeLessThanOrEqual(3_000);
    expect(LIST_READ.timeout).toBeLessThanOrEqual(5_000);
  });

  it('its first statement says «read only, repeatable read» (the baseline’s own words), then the local statement timeout, the plan-per-run setting and no JIT — all three local to the transaction', async () => {
    const { client, statements } = clientOver(hoodie().t);
    await readPageBuckets(client, { companyId: CO, options: PAGE_READ, productIds: [HOODIE] });
    expect(statements[0]).toBe(SNAPSHOT_START);
    expect(statements[1]).toContain("set_config('statement_timeout'");
    expect(statements[1]).toContain("set_config('plan_cache_mode'");
    expect(statements[1]).toContain("set_config('jit'");
    expect(statements[1]).toContain(`[${STATEMENT_TIMEOUT},${PLAN_CACHE_MODE},${JIT_MODE}]`);
    // `true` = local to the transaction: nothing outlives it, so a pooled connection goes back to the pool as it came.
    expect(statements[1].match(/, true\)/g)).toHaveLength(3);
    // Measured (STK-9): a generic plan is 50–100× slower on the ledger's long list, and compiling the one big statement costs more than running it.
    expect(PLAN_CACHE_MODE).toBe('force_custom_plan');
    expect(JIT_MODE).toBe('off');
    const baseline = readFileSync(join(process.cwd(), 'scripts/erp/baseline.ts'), 'utf8');
    expect(baseline).toContain(`READ_ONLY_START = '${SNAPSHOT_START}'`);
  });

  it('asks the reader through the transaction, never through the client (the client here has no table to ask)', async () => {
    const { client, tx } = clientOver(hoodie().t);
    const answer = await readPageBuckets(client, { companyId: CO, options: PAGE_READ, productIds: [HOODIE] });
    expect(answer).not.toBeNull();
    expect(Object.keys(client as object)).toEqual(['$transaction']);
    expect(tx.$executeRawUnsafe).toHaveBeenCalledTimes(1);
  });

  it('no products: no transaction at all', async () => {
    const { client, $transaction } = clientOver(hoodie().t);
    expect(await readPageBuckets(client, { companyId: CO, options: PAGE_READ, productIds: [] })).toEqual(new Map());
    expect($transaction).not.toHaveBeenCalled();
  });
});

describe('Ⅳ it never throws and never writes', () => {
  it('a transaction that cannot begin (a pool that is full, a timeout) is `null`, not an error — and the log says what KIND of error, its code and how long it took, nothing else', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const { client } = clientOver(hoodie().t, { failOn: 'begin', code: 'P2024', message: 'SELECT … WHERE phone = 0790000000 AND name = Sami' });
    expect(await readPageBuckets(client, { companyId: CO, options: PAGE_READ, productIds: [HOODIE] })).toBeNull();
    expect(warn).toHaveBeenCalledTimes(1);
    const logged = JSON.stringify(warn.mock.calls);
    expect(logged).toContain('PrismaClientKnownRequestError');
    // a full pool, a transaction past its time and a statement cancelled by its limit must not look alike in the log
    expect(logged).toContain('P2024');
    expect(logged).toMatch(/\d+ms/);
    expect(logged).not.toContain('0790000000');
    expect(logged).not.toContain('Sami');
  });

  it('a code that is not a short code is not logged (it could carry anything)', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const { client } = clientOver(hoodie().t, { failOn: 'begin', code: 'phone 0790000000 name Sami' });
    expect(await readPageBuckets(client, { companyId: CO, options: PAGE_READ, productIds: [HOODIE] })).toBeNull();
    const logged = JSON.stringify(warn.mock.calls);
    expect(logged).not.toContain('0790000000');
    expect(logged).not.toContain('Sami');
  });

  it('a statement that fails inside the reader is `null` too', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const { client } = clientOver(hoodie().t, { failOn: 'statement' });
    expect(await readPageBuckets(client, { companyId: CO, options: PAGE_READ, productIds: [HOODIE] })).toBeNull();
    expect(warn).toHaveBeenCalledTimes(1);
  });

  it('writes nothing: the source holds no create, update, delete or upsert, and the only raw statement it sends is the snapshot’s', () => {
    const source = stripComments(readFileSync(join(process.cwd(), 'src/lib/stock-buckets-page.ts'), 'utf8'));
    expect(source).not.toMatch(/\.(create|createMany|update|updateMany|upsert|delete|deleteMany)\s*\(/);
    expect([...source.matchAll(/\$executeRaw\w*\s*\(([^)]*)\)/g)].map((m) => m[1].trim())).toEqual(['SNAPSHOT_START']);
    expect([...source.matchAll(/\$queryRaw\w*/g)]).toHaveLength(1);
  });
});
