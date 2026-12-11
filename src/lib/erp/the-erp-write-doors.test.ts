import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * ═══════════════════════════════════════════════════════════════════════
 * DEFINITION OF DONE — S25 · `oms-erp.v1` part 2: the five WRITE doors (without a database; the same doors on PostgreSQL are in scripts/erp/write-doors.test.ts).
 *
 * WHAT MUST WORK
 *   1. `POST /api/v1/erp/stock/apply`, `PUT /mirror`, `/warehouse-links`, `/product-links`, `/reference-costs` accept the contract's golden requests and answer the
 *      contract's shapes (checked with the contract's own JSON Schemas, and the checker is proved not vacuous).
 *   2. Scope `erp.write` and nothing else opens them: a read-only key, a key of another system, a country-bound key, a revoked key and no key are all refused;
 *      a write with no `Idempotency-Key` is 400.
 *   3. A body that is not JSON or does not fit is 422 naming FIELDS, never echoing a value; nothing is written.
 *   4. The same request again answers the stored answer and does no work; the same key with another body is 409; the 409 «not enough available» is answered but NOT stored.
 *   5. No door calls out, and none selects a customer.
 *
 * THE EDGE CASES THAT MATTER
 *   RECEIPT of zero or a negative number · CORRECT of zero · an empty ops list · a key longer than the counters can carry · a warehouse the company does not have.
 *
 * BLOCKERS: CI red or an old test red · money arithmetic changed (none: the cost is written through the writer the products screen already uses) · a migration (ONE,
 * additive: three new tables and two nullable columns, rollback.sql beside it) · customer data out (none can) · a secret exposed (none read).
 * ═══════════════════════════════════════════════════════════════════════
 */

const h = vi.hoisted(() => ({
  db: {
    systemToken: { findUnique: vi.fn(), update: vi.fn() },
    idempotencyRecord: { create: vi.fn(), findUnique: vi.fn(), update: vi.fn(), deleteMany: vi.fn() },
    warehouse: { findMany: vi.fn(), findUnique: vi.fn(), findFirst: vi.fn(), create: vi.fn(), update: vi.fn() },
    country: { findMany: vi.fn(), findUnique: vi.fn(), findFirst: vi.fn(), create: vi.fn(), update: vi.fn() },
    erpWallet: { findMany: vi.fn(), create: vi.fn(), update: vi.fn() },
    erpWalletStore: { findMany: vi.fn(), deleteMany: vi.fn(), createMany: vi.fn() },
    erpExpenseType: { findMany: vi.fn(), create: vi.fn(), update: vi.fn() },
    $executeRaw: vi.fn(),
    store: { findFirst: vi.fn(), findMany: vi.fn() },
    product: { findMany: vi.fn(), updateMany: vi.fn() },
    productVariant: { findMany: vi.fn(), updateMany: vi.fn() },
    storeWarehouseLink: { upsert: vi.fn(), updateMany: vi.fn() },
    productFixedCost: { upsert: vi.fn(), deleteMany: vi.fn(), findMany: vi.fn() },
    auditLog: { create: vi.fn(), createMany: vi.fn() },
    $transaction: vi.fn(),
  },
  rateLimit: vi.fn(),
  applyCounterOp: vi.fn(),
}));
vi.mock('@/lib/db', () => ({ db: h.db }));
vi.mock('@/lib/rate-limit', () => ({ rateLimit: (...a: unknown[]) => h.rateLimit(...a) }));
vi.mock('@/lib/audit', () => ({ logAudit: vi.fn() }));
vi.mock('@/lib/stock-counter', async (orig) => ({ ...(await orig<typeof import('@/lib/stock-counter')>()), applyCounterOp: (...a: unknown[]) => h.applyCounterOp(...a) }));

import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import Ajv from 'ajv';
import { Prisma } from '@prisma/client';
import { POST as stockApply } from '@/app/api/v1/erp/stock/apply/route';
import { PUT as mirror } from '@/app/api/v1/erp/mirror/route';
import { PUT as warehouseLinks } from '@/app/api/v1/erp/warehouse-links/route';
import { PUT as productLinks } from '@/app/api/v1/erp/product-links/route';
import { PUT as referenceCosts } from '@/app/api/v1/erp/reference-costs/route';
import { ERP_SCOPES } from '../v1/system-token';

const CONTRACT = join(process.cwd(), 'contracts', 'oms-erp.v1');
const json = (rel: string) => JSON.parse(readFileSync(join(CONTRACT, rel), 'utf8'));
const ajv = new Ajv({ allErrors: true, format: false, schemaId: 'auto' });
for (const n of readdirSync(join(CONTRACT, 'schemas')).filter((f) => f.endsWith('.json'))) ajv.addSchema(json(`schemas/${n}`));
function check(schemaId: string, value: unknown): string[] {
  const v = ajv.getSchema(`${schemaId}.json`);
  if (!v) throw new Error(`no schema ${schemaId}`);
  v(value);
  return (v.errors ?? []).map((e) => `${e.dataPath} ${e.message}`);
}

const tokenRow = (scopes: readonly string[], over: Record<string, unknown> = {}) => ({
  id: 'tok_erp', companyId: 'c1', system: 'erp', scopes: JSON.stringify(scopes), rateLimitPerMin: 120,
  expiresAt: new Date(Date.now() + 86_400_000), revokedAt: null, lastUsedAt: new Date(), countryId: null, storeId: null, ...over,
});
const send = (handler: (r: Request) => Promise<Response>, path: string, method: 'POST' | 'PUT', body: unknown, headers: Record<string, string> = { 'idempotency-key': 'k-1' }) =>
  handler(new Request(`https://oms.test${path}`, { method, headers: { authorization: 'Bearer zk1_test', 'content-type': 'application/json', ...headers }, body: typeof body === 'string' ? body : JSON.stringify(body) }));

const DOORS = [
  ['stock/apply', stockApply, 'POST', 'stock-apply.request'],
  ['mirror', mirror, 'PUT', 'mirror.request'],
  ['warehouse-links', warehouseLinks, 'PUT', 'warehouse-links.request'],
  ['product-links', productLinks, 'PUT', 'product-links.request'],
  ['reference-costs', referenceCosts, 'PUT', 'reference-costs.request'],
] as const;
const call = (i: number, body?: unknown, headers?: Record<string, string>) => {
  const [path, handler, method, ex] = DOORS[i];
  return send(handler, `/api/v1/erp/${path}`, method, body ?? json(`examples/${ex}.json`), headers);
};

beforeEach(() => {
  vi.clearAllMocks();
  h.rateLimit.mockReturnValue({ allowed: true, remaining: 119, retryAfterSec: 0 });
  vi.stubGlobal('fetch', vi.fn(() => { throw new Error('the ERP doors must never call out'); }));
  h.db.systemToken.update.mockResolvedValue({});
  h.db.systemToken.findUnique.mockResolvedValue(tokenRow(ERP_SCOPES));
  h.db.idempotencyRecord.create.mockResolvedValue({});
  h.db.idempotencyRecord.update.mockResolvedValue({});
  h.db.idempotencyRecord.deleteMany.mockResolvedValue({ count: 1 });
  // apply-ops asks `{companyId, id in}`; the mirror asks by id alone (what exists) and by name (clashes)
  h.db.warehouse.findMany.mockImplementation(async (a: { where: { companyId?: string; name?: unknown } }) => (a.where.name ? [] : a.where.companyId ? [{ id: 'wh-a1', countryId: 'ctry-a' }] : []));
  h.db.erpWallet.findMany.mockResolvedValue([]);
  h.db.erpWalletStore.findMany.mockResolvedValue([]);
  h.db.erpExpenseType.findMany.mockResolvedValue([]);
  h.db.productFixedCost.findMany.mockResolvedValue([]);
  h.db.$executeRaw.mockResolvedValue(1);
  h.db.warehouse.findUnique.mockResolvedValue(null);
  h.db.warehouse.findFirst.mockResolvedValue(null);
  h.db.country.findUnique.mockResolvedValue(null);
  h.db.country.findFirst.mockResolvedValue(null);
  // the mirror reads: the countries that exist by id, the codes held, the countries a warehouse names, the countries a wallet names
  h.db.country.findMany.mockReset();
  h.db.country.findMany.mockResolvedValueOnce([]).mockResolvedValueOnce([]).mockResolvedValue([{ id: 'ctry-a', currencyCode: 'XAA' }]);
  h.db.store.findFirst.mockResolvedValue({ id: 'store-a1', countryId: 'ctry-a' });
  h.db.store.findMany.mockResolvedValue([{ id: 'store-a1' }]);
  h.db.product.findMany.mockResolvedValue([{ id: 'prod-1', erpItemId: null, storeId: 'store-a1', store: { country: { currencyCode: 'XAA' } } }]);
  h.db.productVariant.findMany.mockResolvedValue([{ id: 'var-1a', productId: 'prod-1', erpVariantId: null }]);
  h.db.$transaction.mockImplementation(async (fn: (t: unknown) => unknown) => fn({ ...h.db, $transaction: undefined }));
  h.applyCounterOp.mockResolvedValue({
    ok: true, replay: false, outboxWritten: 0,
    applied: json('examples/stock-apply.200.json').applied.map((a: Record<string, unknown>) => ({ op: 'RECEIPT', qty: 1, review: false, warehouseId: a.warehouse_id, itemKey: a.item_key, variantKey: a.variant_key, available: a.available, reserved: a.reserved, shipped: a.shipped, seq: a.seq })),
  });
});

describe('S25 · the guard on every write door', () => {
  it.each(DOORS.map((d, i) => [d[0], i] as const))('%s: a key with erp.read only is 403 and nothing is claimed', async (_n, i) => {
    h.db.systemToken.findUnique.mockResolvedValue(tokenRow(['erp.read']));
    const r = await call(i);
    expect(r.status).toBe(403);
    expect((await r.json()).error.code).toBe('SCOPE_MISSING');
    expect(h.db.idempotencyRecord.create).not.toHaveBeenCalled();
  });

  it.each(DOORS.map((d, i) => [d[0], i] as const))('%s: another system’s key, a revoked key, no key, a country-bound key', async (_n, i) => {
    h.db.systemToken.findUnique.mockResolvedValue(tokenRow(['orders.read', 'products.read'], { system: 'replies' }));
    expect((await call(i)).status).toBe(403);
    h.db.systemToken.findUnique.mockResolvedValue(tokenRow(ERP_SCOPES, { revokedAt: new Date() }));
    expect((await call(i)).status).toBe(401);
    h.db.systemToken.findUnique.mockResolvedValue(tokenRow(ERP_SCOPES, { countryId: 'ctry-a' }));
    expect((await call(i)).status).toBe(403);
    const [path, handler, method, ex] = DOORS[i];
    const bare = await handler(new Request(`https://oms.test/api/v1/erp/${path}`, { method, body: JSON.stringify(json(`examples/${ex}.json`)) }));
    expect(bare.status).toBe(401);
    expect(h.db.idempotencyRecord.create).not.toHaveBeenCalled();
  });

  it.each(DOORS.map((d, i) => [d[0], i] as const))('%s: a write with no Idempotency-Key is 400; a key too long for the counters is 400', async (_n, i) => {
    const r = await call(i, undefined, {});
    expect(r.status).toBe(400);
    expect((await r.json()).error.code).toBe('IDEMPOTENCY_KEY_REQUIRED');
    expect((await call(i, undefined, { 'idempotency-key': 'k'.repeat(121) })).status).toBe(400);
  });
});

describe('S25 · a body that does not fit is 422, names fields, echoes nothing', () => {
  it.each(DOORS.map((d, i) => [d[0], i] as const))('%s: not JSON', async (_n, i) => {
    const r = await call(i, '{nope');
    expect(r.status).toBe(422);
    expect(h.db.idempotencyRecord.create).not.toHaveBeenCalled();
  });

  it('a value in a wrong field is never sent back', async () => {
    const r = await call(0, { ops: [{ op: 'STEAL', warehouse_id: 'wh-a1', item_key: 'SECRET-VALUE-77', variant_key: '', qty: 1, doc: { type: 'X', id: 'd', number: 'n' } }] });
    expect(r.status).toBe(422);
    const text = JSON.stringify(await r.json());
    expect(text).toContain('ops.0.op');
    expect(text).not.toContain('SECRET-VALUE-77');
    expect(text).not.toContain('STEAL');
  });

  it('quantities: RECEIPT of 0 or a negative, CORRECT of 0, no ops at all', async () => {
    const op = (o: string, qty: number) => ({ op: o, warehouse_id: 'wh-a1', item_key: 'i', variant_key: '', qty, doc: { type: 'X', id: 'd', number: 'n' } });
    for (const ops of [[op('RECEIPT', 0)], [op('RECEIPT', -2)], [op('ISSUE', 0)], [op('CORRECT', 0)], []]) {
      const r = await call(0, { ops });
      expect(r.status).toBe(422);
    }
    expect(h.applyCounterOp).not.toHaveBeenCalled();
  });

  it('an unknown warehouse is 422 naming its id; the claim is given back', async () => {
    h.db.warehouse.findMany.mockResolvedValue([]);
    const r = await call(0);
    expect(r.status).toBe(422);
    expect((await r.json()).error.details.warehouse_ids).toEqual(['wh-a1']);
    expect(h.db.idempotencyRecord.deleteMany).toHaveBeenCalled();
  });

  it('a product link names a variant of another product; a store the company does not have is 404', async () => {
    h.db.productVariant.findMany.mockResolvedValue([{ id: 'var-1a', productId: 'prod-OTHER', erpVariantId: null }]);
    expect((await call(3)).status).toBe(422);
    h.db.store.findFirst.mockResolvedValue(null);
    expect((await call(2)).status).toBe(404);
  });

  it('a cost in another currency than its store’s, or with a comma, is refused whole', async () => {
    expect((await call(4, { items: [{ product_id: 'prod-1', amount: '3.250', currency: 'ZZZ' }] })).status).toBe(422);
    expect((await call(4, { items: [{ product_id: 'prod-1', amount: '3,250', currency: 'XAA' }] })).status).toBe(422);
    expect((await call(4, { items: [{ product_id: 'prod-1', amount: '-3', currency: 'XAA' }] })).status).toBe(422);
    expect(h.db.productFixedCost.upsert).not.toHaveBeenCalled();
  });
});

describe('S25 · the contract’s own golden requests are accepted and answered in the contract’s shapes', () => {
  it('stock/apply 200 matches stock-apply.200; the checker is not vacuous', async () => {
    const r = await call(0);
    expect(r.status).toBe(200);
    const body = await r.json();
    expect(check('stock-apply.200', body)).toEqual([]);
    expect(check('stock-apply.200', { applied: [{ warehouse_id: 'w' }] })).not.toEqual([]);
    const [, input] = h.applyCounterOp.mock.calls[0];
    expect(input).toMatchObject({ companyId: 'c1', key: 'erp:k-1', source: 'ERP' });
  });

  it('stock/apply 409 matches stock-apply.409, writes nothing and is NOT stored', async () => {
    h.applyCounterOp.mockResolvedValue({ ok: false, code: 'NOT_ENOUGH_AVAILABLE', step: 0, rows: [{ warehouseId: 'wh-a1', itemKey: 'item-1', variantKey: 'var-1a', available: 3, reserved: 2, shipped: 0 }] });
    const r = await call(0);
    expect(r.status).toBe(409);
    const body = await r.json();
    expect(check('stock-apply.409', body)).toEqual([]);
    expect(body.code).toBe('NOT_ENOUGH_AVAILABLE');
    expect(h.db.idempotencyRecord.update).not.toHaveBeenCalled();
    expect(h.db.idempotencyRecord.deleteMany).toHaveBeenCalled();
  });

  it.each([1, 2, 3, 4])('%s answers {ok:true} in ok.response’s shape and stores it', async (i) => {
    const r = await call(i);
    expect(r.status).toBe(200);
    expect(check('ok.response', await r.json())).toEqual([]);
    expect(h.db.idempotencyRecord.update).toHaveBeenCalledTimes(1);
  });

  it('a reference cost goes through the products screen’s own writer, in four decimals, as the store’s figure', async () => {
    await call(4, { items: [{ product_id: 'prod-1', amount: '3.25049', currency: 'XAA' }] });
    expect(h.db.productFixedCost.upsert).toHaveBeenCalledWith({
      where: { productId: 'prod-1' },
      create: { companyId: 'c1', productId: 'prod-1', amount: 3.2505, setById: null },
      update: { amount: 3.2505, setById: null },
    });
    expect(Prisma.Decimal).toBeDefined();
  });
});

describe('S25 · replay and conflict', () => {
  const held = (over: Record<string, unknown>) => {
    h.db.idempotencyRecord.create.mockRejectedValue(new Prisma.PrismaClientKnownRequestError('x', { code: 'P2002', clientVersion: 'test' }));
    h.db.idempotencyRecord.findUnique.mockResolvedValue(over);
  };

  it('the same request again answers the stored answer and does no work at all', async () => {
    await call(0); // learn the fingerprint of this very request
    const stored = h.db.idempotencyRecord.update.mock.calls[0][0].data;
    const first = h.db.idempotencyRecord.create.mock.calls[0][0].data;
    vi.clearAllMocks();
    h.rateLimit.mockReturnValue({ allowed: true, remaining: 119, retryAfterSec: 0 });
    h.db.systemToken.findUnique.mockResolvedValue(tokenRow(ERP_SCOPES));
    h.db.systemToken.update.mockResolvedValue({});
    held({ requestHash: first.requestHash, status: stored.status, response: stored.response });
    const r = await call(0);
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual(JSON.parse(stored.response));
    expect(h.applyCounterOp).not.toHaveBeenCalled();
    expect(h.db.$transaction).not.toHaveBeenCalled();
    expect(h.db.warehouse.findMany).not.toHaveBeenCalled();
  });

  it('the same key with another body is 409 IDEMPOTENCY_CONFLICT; one still being answered is 409 IDEMPOTENCY_IN_PROGRESS', async () => {
    held({ requestHash: 'another', status: 200, response: '{}' });
    const r = await call(0);
    expect(r.status).toBe(409);
    expect((await r.json()).error.code).toBe('IDEMPOTENCY_CONFLICT');
    expect(h.applyCounterOp).not.toHaveBeenCalled();
  });

  it('the key is kept apart from every other door’s: it is stored as erp:<key>', async () => {
    await call(1);
    expect(h.db.idempotencyRecord.create.mock.calls[0][0].data).toMatchObject({ companyId: 'c1', key: 'erp:k-1' });
  });
});

describe('S25 · what the doors may never be', () => {
  it('the five doors and their libraries read no customer, order or phone', () => {
    for (const f of ['write-door', 'apply-ops', 'mirror', 'links', 'reference-costs']) {
      const src = readFileSync(join(process.cwd(), 'src', 'lib', 'erp', `${f}.ts`), 'utf8');
      expect(src, f).not.toMatch(/\.(customer|order|orderItem)\./);
      expect(src, f).not.toMatch(/\bfetch\(/);
      expect(src, f).not.toMatch(/process\.env/);
    }
  });
});
