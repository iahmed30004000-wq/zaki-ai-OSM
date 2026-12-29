import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * ═════════════════════════════════════════════════════════════════
 * «جهّز العدّاد» — THE OWNER FILLS A COUNTRY'S COUNTERS FROM THE SITE, BEFORE «مراقبة» (STK-48)
 *
 *  · Owner only: anybody else gets 403 on both verbs, nothing read or written. Another company's country is «not found».
 *  · The preview is read only (its transaction starts READ ONLY), lists the problems in the owner's words (names and what to do, never ids) and writes nothing.
 *  · The press is refused while a problem is open; otherwise ONE transaction: the rows → the catch-up over the orders holding stock → the compare, which must be empty or nothing
 *    is kept (no mark, no audit). Success writes the mark and ONE audit row; a second press writes nothing and says so. Two presses at once: the second is told to wait.
 *  · The database is a stand-in that keeps a transaction's writes only when it commits; the backfill, the compare and the catch-up are spies (their own behaviour is proven on
 *    PostgreSQL in `scripts/erp/counter-prep.test.ts` and `backfill-counters.test.ts`).
 * ═════════════════════════════════════════════════════════════════
 */
const h = vi.hoisted(() => ({
  owner: true,
  settings: new Map<string, string>(),
  countries: [
    { id: 'k1', name: 'سوريا', companyId: 'c1', allowNegativeStock: false },
    { id: 'kx', name: 'بلد غريب', companyId: 'c2', allowNegativeStock: false },
  ],
  facts: [] as unknown[],
  lockFree: true,
  holding: ['o1', 'o2'],
  diffs: [] as unknown[],
  written: 1,
  moved: 1,
  left: 0,
  diffRowsAfter: 0,
  statements: [] as string[],
  upserts: 0,
  logAudit: vi.fn(),
  apply: vi.fn(),
  catchUp: vi.fn(),
  diff: vi.fn(),
}));

vi.mock('@/lib/auth', () => ({ requireCompanyTenant: async () => ({ user: { id: 'u1', role: 'ADMIN', status: 'ACTIVE' }, companyId: 'c1' }) }));
vi.mock('@/lib/authorization', () => ({ hasFullAccess: () => h.owner }));
vi.mock('@/lib/audit', () => ({ logAudit: (...a: unknown[]) => h.logAudit(...a) }));
vi.mock('@/lib/system-settings', () => ({
  // like the real one: the change function sees what is stored, under the lock; a throw stores nothing
  updateSystemSetting: async (key: string, change: (c: unknown) => unknown) => {
    const next = change(h.settings.has(key) ? JSON.parse(h.settings.get(key)!) : undefined);
    if (next === undefined) h.settings.delete(key);
    else h.settings.set(key, JSON.stringify(next));
  },
}));
vi.mock('@/lib/erp/backfill', async (importOriginal) => {
  const real = await importOriginal<typeof import('@/lib/erp/backfill')>();
  return {
    ...real,
    readBackfillFacts: async () => JSON.parse(JSON.stringify(h.facts)),
    applyBackfill: async (_tx: unknown, companyId: string, run: string, plan: unknown) => {
      h.apply(companyId, run, plan);
      return { written: h.written, alreadyThere: 0, differing: 0 };
    },
    diffAgainstCounters: async (_tx: unknown, companyId: string, plan: unknown, scope?: string[]) => {
      h.diff(companyId, plan, scope);
      return h.diffs;
    },
  };
});
vi.mock('@/lib/erp/shadow-shelf', () => {
  let writes = 0;
  return {
    SHELF_BUDGET_MS: 2500,
    shelfCatchUp: async (_tx: unknown, orders: Map<string, unknown>) => {
      h.catchUp([...orders.keys()], [...orders.values()]);
      writes += h.moved;
      return { walked: orders.size - h.left, left: h.left };
    },
    shadowWorkOf: () => ({ writes, stopped: false }),
  };
});
vi.mock('@/lib/db', () => {
  const settingsOf = (m: Map<string, string>) => ({
    findUnique: async ({ where }: { where: { key: string } }) => (m.has(where.key) ? { value: m.get(where.key) } : null),
    findMany: async ({ where }: { where: { key: { in: string[] } } }) => where.key.in.filter((k) => m.has(k)).map((key) => ({ key, value: m.get(key) })),
  });
  const db = {
    country: {
      findFirst: async ({ where }: { where: { id: string; companyId: string } }) => h.countries.find((c) => c.id === where.id && c.companyId === where.companyId) ?? null,
      findMany: async ({ where }: { where: { companyId: string } }) => h.countries.filter((c) => c.companyId === where.companyId).map(({ id, name }) => ({ id, name })),
    },
    systemSetting: settingsOf(h.settings),
    user: { findMany: async () => [{ id: 'u1', name: 'المالك' }] },
    // a transaction keeps its writes only when it commits
    $transaction: async (fn: (tx: unknown) => Promise<unknown>) => {
      const staged = new Map(h.settings);
      let upserts = 0;
      const tx = {
        $executeRawUnsafe: async (sql: string) => { h.statements.push(sql); },
        $queryRaw: async (strings: TemplateStringsArray) => {
          const sql = strings.join('?');
          h.statements.push(sql);
          if (sql.includes('pg_try_advisory_xact_lock')) return [{ locked: h.lockFree }];
          if (sql.includes('COUNT(DISTINCT')) return [{ n: 1 }];
          return [];
        },
        systemSetting: {
          ...settingsOf(staged),
          upsert: async ({ where, create }: { where: { key: string }; create: { value: string } }) => { upserts++; staged.set(where.key, create.value); },
        },
        warehouse: { findMany: async () => [{ id: 'W1', name: 'مخزن الشام', countryId: 'k1' }] },
        // SHADOW_DIFF rows: a catch-up that gave up on a move leaves one (counted before and after)
        auditLog: { count: async () => (h.catchUp.mock.calls.length ? h.diffRowsAfter : 0) },
        stockCounter: { findMany: async () => [] },
        store: { findMany: async () => [{ id: 's1' }] },
        product: { findMany: async () => [{ id: 'p1' }] },
        orderItem: { findMany: async () => h.holding.map((orderId) => ({ orderId })) },
        orderAddOn: { findMany: async () => [] },
        order: { findMany: async ({ where }: { where: { id: { in: string[] } } }) => where.id.in.map((id) => ({ id, orderNumber: `N-${id}`, storeId: 's1' })) },
      };
      const out = await fn(tx);
      for (const [k, v] of staged) h.settings.set(k, v);
      h.upserts += upserts;
      return out;
    },
  };
  return { db };
});

import { GET, POST } from './route';
import { PUT } from '../route';
import { FIX_AR, prepSentences } from '@/lib/erp/counter-prep';

const product = (over: Record<string, unknown> = {}) => ({ productId: 'p1', name: 'كريم الورد', erpItemId: 'item-1', onHand: { W1: 10 }, unplaced: 0, inTransit: 0, pending: {}, held: { onShelf: { W1: 2 }, offShelf: {} }, heldWithoutVariant: 0, variants: [], ...over });
const READY = [{ storeId: 's1', name: 'متجر الشام', isTest: false, placed: true, home: 'W1', products: [product()] }];
const BLOCKED = [...READY, { storeId: 's2', name: 'متجر حلب', isTest: false, placed: false, home: null, products: [] }, { storeId: 's3', name: 'متجر حمص', isTest: false, placed: true, home: 'W1', products: [product({ productId: 'p9', name: 'صابون الغار', erpItemId: null })] }];

const get = (countryId: string) => GET(new Request(`https://x.test/api/settings/erp-link/counter-prep?countryId=${countryId}`));
const post = (body: unknown) => POST(new Request('https://x.test/api/settings/erp-link/counter-prep', { method: 'POST', body: JSON.stringify(body) }));
const json = async (r: Response) => (await r.json()) as Record<string, any>;
const MARK = 'erp.counter.prepared:k1';

beforeEach(() => {
  h.owner = true;
  h.settings.clear();
  h.facts = READY;
  h.lockFree = true;
  h.diffs = [];
  h.written = 1;
  h.moved = 1;
  h.left = 0;
  h.diffRowsAfter = 0;
  h.statements.length = 0;
  h.upserts = 0;
  for (const f of [h.logAudit, h.apply, h.catchUp, h.diff]) f.mockClear();
});

describe('who may', () => {
  it('anybody but the owner: 403 on both verbs, nothing read or written', async () => {
    h.owner = false;
    expect((await get('k1')).status).toBe(403);
    expect((await post({ countryId: 'k1' })).status).toBe(403);
    expect(h.statements).toEqual([]);
    expect(h.apply).not.toHaveBeenCalled();
    expect(h.logAudit).not.toHaveBeenCalled();
  });

  it('another company’s country is not found on both verbs; a missing id is refused', async () => {
    expect((await get('kx')).status).toBe(404);
    expect((await post({ countryId: 'kx' })).status).toBe(404);
    expect((await get('')).status).toBe(400);
    expect((await post({})).status).toBe(400);
    expect(h.statements).toEqual([]);
    expect(h.apply).not.toHaveBeenCalled();
  });
});

describe('the preview', () => {
  it('lists what stops the press in the owner’s words — names and what to do, never ids — and writes nothing', async () => {
    h.facts = BLOCKED;
    const r = await get('k1');
    expect(r.status).toBe(200);
    const v = await json(r);
    expect(h.statements[0]).toContain('READ ONLY'); // read only by the database itself
    expect(v.canPrepare).toBe(false);
    const text = v.problems.join('\n');
    expect(text).toContain('«متجر حلب»');
    expect(text).toContain(FIX_AR.STORE_NOT_PLACED);
    expect(text).toContain('«صابون الغار»');
    expect(text).not.toMatch(/\b(s2|s3|p9)\b/);
    expect(v.holding).toEqual({ orders: 2, withCounterLines: 1 });
    expect(h.apply).not.toHaveBeenCalled();
    expect(h.upserts).toBe(0);
    expect(h.settings.size).toBe(0);
    expect(h.logAudit).not.toHaveBeenCalled();
  });

  it('a ready country: the counts in sentences, the press open', async () => {
    const v = await json(await get('k1'));
    expect(v).toMatchObject({ canPrepare: true, blockedBecause: null, problems: [], plan: { rows: 1, available: 8, reserved: 2, shipped: 0 }, write: { newRows: 1, alreadyThere: 0 } });
    expect(v.summary.join(' ')).toContain('رح ينكتب 1 صف جديد');
    expect(h.upserts).toBe(0);
  });
});

describe('the press', () => {
  it('is refused while a problem is open: 409 with the problems, nothing applied, no mark, no audit', async () => {
    h.facts = BLOCKED;
    const r = await post({ countryId: 'k1' });
    expect(r.status).toBe(409);
    const v = await json(r);
    expect(v.code).toBe('PREP_BLOCKED');
    expect(v.problems.join('\n')).toContain('«متجر حلب»');
    expect(h.apply).not.toHaveBeenCalled();
    expect(h.catchUp).not.toHaveBeenCalled();
    expect(h.settings.has(MARK)).toBe(false);
    expect(h.logAudit).not.toHaveBeenCalled();
  });

  it('applies the plan, catches up the holding orders, compares this country’s warehouses, marks it and audits once; «مراقبة» opens', async () => {
    const r = await post({ countryId: 'k1' });
    expect(r.status).toBe(200);
    const v = await json(r);
    expect(v.result).toMatchObject({ already: false, written: 1, caughtUp: 1, holding: 2 });
    expect(h.apply).toHaveBeenCalledTimes(1);
    expect(h.apply.mock.calls[0][2].rows).toHaveLength(1);
    expect(h.catchUp).toHaveBeenCalledTimes(1);
    expect(h.catchUp.mock.calls[0][0]).toEqual(['o1', 'o2']);
    expect(h.catchUp.mock.calls[0][1][0]).toEqual({ companyId: 'c1', orderNumber: 'N-o1', store: { id: 's1', countryId: 'k1', country: { allowNegativeStock: false } } });
    expect(h.diff.mock.calls[0][2]).toEqual(['W1']); // the country's warehouses, not the whole company
    // the order: the lock, then the rows, then the catch-up, then the compare
    expect(h.apply.mock.invocationCallOrder[0]).toBeLessThan(h.catchUp.mock.invocationCallOrder[0]);
    expect(h.catchUp.mock.invocationCallOrder[0]).toBeLessThan(h.diff.mock.invocationCallOrder[0]);
    expect(h.statements[0]).toContain('pg_try_advisory_xact_lock');
    expect(JSON.parse(h.settings.get(MARK)!)).toMatchObject({ byId: 'u1', written: 1, caughtUp: 1, holding: 2, rows: 1 });
    expect(h.logAudit).toHaveBeenCalledTimes(1);
    expect(h.logAudit).toHaveBeenCalledWith(expect.objectContaining({ companyId: 'c1', userId: 'u1', action: 'ERP_COUNTER_PREPARED', entity: 'Country', entityId: 'k1' }));
    expect(v.view.countries.find((c: any) => c.id === 'k1')).toMatchObject({ shadowAllowed: true, shadowReason: null, prepared: { by: 'المالك' } });
  });

  it('a compare that is not zero rolls everything back with an Arabic sentence: no mark, no audit', async () => {
    h.diffs = [{ kind: 'DIFFERS', warehouseId: 'W1', itemKey: 'item-1', variantKey: '', plan: { available: 8, reserved: 2, shipped: 0 }, counter: { available: 9, reserved: 1, shipped: 0 } }];
    const r = await post({ countryId: 'k1' });
    expect(r.status).toBe(409);
    const v = await json(r);
    expect(v.code).toBe('COUNTERS_DIFFER');
    expect(v.error).toContain('ما انكتب شي');
    expect(v.problems[0]).toContain('«كريم الورد» بـ«مخزن الشام»');
    expect(h.settings.has(MARK)).toBe(false);
    expect(h.logAudit).not.toHaveBeenCalled();
  });

  it('a catch-up its budget cut short is not a success: rolled back, said', async () => {
    h.left = 1;
    const r = await post({ countryId: 'k1' });
    expect(r.status).toBe(409);
    expect((await json(r)).code).toBe('CATCH_UP_TOO_BIG');
    expect(h.diff).not.toHaveBeenCalled();
    expect(h.settings.has(MARK)).toBe(false);
  });

  it('a move the catch-up gave up on (a new SHADOW_DIFF) is not a success, whatever the compare says: rolled back', async () => {
    h.diffRowsAfter = 1;
    const r = await post({ countryId: 'k1' });
    expect(r.status).toBe(409);
    expect((await json(r)).code).toBe('CATCH_UP_FAILED');
    expect(h.settings.has(MARK)).toBe(false);
    expect(h.logAudit).not.toHaveBeenCalled();
  });

  it('only an OFF country is prepared: in SHADOW the press is refused and the preview says why', async () => {
    h.settings.set('erp.counter.mode:k1', '{"mode":"SHADOW"}');
    expect(await json(await get('k1'))).toMatchObject({ canPrepare: false, blockedBecause: expect.stringContaining('مطفي') });
    const r = await post({ countryId: 'k1' });
    expect(r.status).toBe(409);
    expect((await json(r)).code).toBe('MODE_NOT_OFF');
    expect(h.apply).not.toHaveBeenCalled();
  });

  it('a compare UNEXPECTED row in another country’s warehouse is not this country’s to judge', async () => {
    h.diffs = [{ kind: 'UNEXPECTED', warehouseId: 'W-elsewhere', itemKey: 'item-9', variantKey: '', counter: { available: 1, reserved: 0, shipped: 0 } }];
    expect((await post({ countryId: 'k1' })).status).toBe(200);
  });

  it('a second press writes nothing and says so (no new mark, no audit)', async () => {
    expect((await post({ countryId: 'k1' })).status).toBe(200);
    const mark = h.settings.get(MARK);
    h.written = 0;
    h.moved = 0;
    h.logAudit.mockClear();
    const v = await json(await post({ countryId: 'k1' }));
    expect(v.result).toMatchObject({ already: true, written: 0, caughtUp: 0 });
    expect(v.result.message).toContain('ما انكتب شي');
    expect(h.settings.get(MARK)).toBe(mark);
    expect(h.logAudit).not.toHaveBeenCalled();
  });

  it('two presses at once: the second is told to wait and applies nothing', async () => {
    h.lockFree = false;
    const r = await post({ countryId: 'k1' });
    expect(r.status).toBe(409);
    expect((await json(r)).code).toBe('BUSY');
    expect(h.apply).not.toHaveBeenCalled();
  });
});

describe('«مراقبة» waits for the press', () => {
  const put = (body: unknown) => PUT(new Request('https://x.test/api/settings/erp-link', { method: 'PUT', body: JSON.stringify(body) }));
  it('refused before (409, the reason), allowed after', async () => {
    const r = await put({ kind: 'country', countryId: 'k1', mode: 'SHADOW' });
    expect(r.status).toBe(409);
    expect(await json(r)).toMatchObject({ code: 'COUNTER_NOT_PREPARED' });
    expect(h.settings.has('erp.counter.mode:k1')).toBe(false);
    // the door's own GET says so too: «مراقبة» shut, with its reason
    expect((await json(await (await import('../route')).GET())).countries[0]).toMatchObject({ shadowAllowed: false, prepared: null });
    expect((await post({ countryId: 'k1' })).status).toBe(200);
    expect((await put({ kind: 'country', countryId: 'k1', mode: 'SHADOW' })).status).toBe(200);
  });
});

describe('the sentences', () => {
  it('group by kind, show at most three names and count the rest', () => {
    const names = { stores: new Map([['a', 'أ'], ['b', 'ب'], ['c', 'ج'], ['d', 'د']]), products: new Map(), variants: new Map(), warehouses: new Map(), items: new Map() };
    const s = prepSentences({ problems: ['a', 'b', 'c', 'd'].map((storeId) => ({ code: 'STORE_NOT_PLACED' as const, storeId })), notes: [] }, names);
    expect(s.problems).toHaveLength(1);
    expect(s.problems[0]).toContain('«أ»، «ب»، «ج» و1 غيرهم');
  });
});

describe('the source', () => {
  it('names no customer column and writes no order, batch or product', () => {
    const src = readFileSync(join(__dirname, '../../../../../lib/erp/counter-prep.ts'), 'utf8');
    for (const col of ['fullName', 'phone', 'rawPhone', 'address', 'customer:', 'customerId', 'city']) expect(src).not.toMatch(new RegExp(`\\b${col}\\b`));
    expect(src).not.toMatch(/\.(order|orderItem|orderAddOn|productionBatch|product)\.(update|updateMany|create|delete|deleteMany|upsert)\(/);
  });
});
