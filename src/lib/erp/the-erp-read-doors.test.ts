import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * ═══════════════════════════════════════════════════════════════════════
 * DEFINITION OF DONE — S23 · `oms-erp.v1` part 1: the order system can be READ.
 *
 * WHAT MUST WORK
 *   1. `GET /api/v1/erp/registry`, `/events` and `/counters` answer exactly the shapes of `contracts/oms-erp.v1` (validated here with the
 *      contract's own JSON Schemas, and the checker is proved not vacuous by feeding it a wrong answer).
 *   2. Scope `erp.read`: a key of another system is 403, a key minted before the scope exists is 403, a country-bound key is refused, a
 *      revoked/expired/unknown key is 401, over the allowance is 429.
 *   3. The company is the KEY's: every query carries it; no query selects a customer, an order, a price or a credential.
 *   4. `recordErpEvent` writes nothing while the company's link switch is off (and reads only the one settings row); on, it writes one
 *      row with the next seq; only the three events of this step; a payload naming a customer is refused.
 *   5. The poke `erp.events_available` goes to installed apps that registered for it, at most once per two seconds each, with `latest_seq` only.
 *   6. The three save doors (product, store, courier) announce what they saved, after it committed, and never fail the save.
 *
 * THE EDGE CASES THAT MATTER
 *   a product without a store is not announced · an archived variant is not listed · a courier with no store is listed in every country ·
 *   products paged by id with every other list on every page · `after` that is not a number is 400, never a 500 · a garbled switch row is OFF.
 *
 * BLOCKERS: CI red or an old test red · money arithmetic changed (none) · order creation changed (none) · customer data out (none can) · a
 * secret exposed (credentials are never selected) · a migration (ONE, additive: two new tables, rollback.sql beside it).
 * ═══════════════════════════════════════════════════════════════════════
 */

const h = vi.hoisted(() => ({
  db: {
    systemToken: { findUnique: vi.fn(), update: vi.fn() },
    systemSetting: { findUnique: vi.fn(), findMany: vi.fn() },
    country: { findMany: vi.fn() },
    store: { findMany: vi.fn(), findFirst: vi.fn() },
    warehouse: { findMany: vi.fn() },
    deliveryProvider: { findMany: vi.fn(), findFirst: vi.fn() },
    product: { findMany: vi.fn(), findFirst: vi.fn() },
    campaign: { findMany: vi.fn() },
    productPair: { findMany: vi.fn() },
    erpOutbox: { findMany: vi.fn() },
    erpOutboxSeq: { findUnique: vi.fn() },
    stockCounter: { findMany: vi.fn() },
    appInstall: { findMany: vi.fn() },
    appDelivery: { findMany: vi.fn(), createMany: vi.fn() },
    $transaction: vi.fn(),
    $queryRaw: vi.fn(),
    $executeRaw: vi.fn(),
  },
  rateLimit: vi.fn(),
}));

vi.mock('@/lib/db', () => ({ db: h.db }));
// The sequencer (S26a) has its own tests on a real PostgreSQL (`the-outbox-has-no-holes.test.ts`); the doors here only call it.
vi.mock('./sequencer', () => ({ sequenceErpOutbox: vi.fn(async () => 0) }));
vi.mock('@/lib/rate-limit', () => ({ rateLimit: (...a: unknown[]) => h.rateLimit(...a) }));

import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import Ajv from 'ajv';
import { GET as getRegistry } from '@/app/api/v1/erp/registry/route';
import { GET as getEvents } from '@/app/api/v1/erp/events/route';
import { GET as getCounters } from '@/app/api/v1/erp/counters/route';
import {
  COMMAND_SCOPES, ERP_SCOPES, MEDIABUYER_SCOPES, REPLIES_SCOPES, V1_SCOPES, V1_SCOPE_AR, V1_SYSTEMS, parseScopes,
} from '../v1/system-token';
import { keyScopeLacks } from '../v1/token-granter';
import { ERP_POKE_EVENT, EXTRA_APP_EVENTS, APP_EVENTS, emitErpPoke } from '../apps/events';
import { sequenceErpOutbox } from './sequencer';
import { pokeErp } from './outbox';
import { readEventsPage } from './events-page';
import { ERP_EVENT_TYPES_S23, recordAndPoke, recordErpEvent } from './outbox';
import { assertNoCustomer, customerKeysIn } from './pii-guard';
import { erpLinkKey, erpLinkSwitch, isOn } from './switch';
import { announceCourier, announceProduct, announceStore } from './announce';
import type { SessionUser } from '@/types/auth';

// ───────────────────────────── the contract's own schemas ─────────────────────────────

const CONTRACT = join(process.cwd(), 'contracts', 'oms-erp.v1');
const json = (rel: string) => JSON.parse(readFileSync(join(CONTRACT, rel), 'utf8'));
function makeAjv() {
  const ajv = new Ajv({ allErrors: true, format: false, schemaId: 'auto' });
  for (const n of readdirSync(join(CONTRACT, 'schemas')).filter((f) => f.endsWith('.json'))) ajv.addSchema(json(`schemas/${n}`));
  return ajv;
}
const ajv = makeAjv();
function check(schemaId: string, value: unknown): string[] {
  const v = ajv.getSchema(`${schemaId}.json`);
  if (!v) throw new Error(`no schema ${schemaId}`);
  v(value);
  return (v.errors ?? []).map((e) => `${e.dataPath} ${e.message}`);
}

// ───────────────────────────── the book ─────────────────────────────

const tokenRow = (scopes: readonly string[], over: Record<string, unknown> = {}) => ({
  id: 'tok_erp',
  companyId: 'c1',
  system: 'erp',
  scopes: JSON.stringify(scopes),
  rateLimitPerMin: 120,
  expiresAt: new Date(Date.now() + 86_400_000),
  revokedAt: null,
  lastUsedAt: new Date(),
  countryId: null,
  storeId: null,
  ...over,
});
const call = (path: string) => new Request(`https://oms.test${path}`, { headers: { authorization: 'Bearer zk1_test', 'x-request-id': 'erp_1' } });

const COUNTRIES = [
  { id: 'ctry-a', code: 'XA', name: 'بلد تجريبي أ', currencyCode: 'XAA', minorUnit: 3, timezone: 'UTC', isActive: true },
  { id: 'ctry-b', code: 'XB', name: 'بلد تجريبي ب', currencyCode: 'XBB', minorUnit: 0, timezone: 'UTC', isActive: true },
];
const STORES = [
  { id: 'store-a1', name: 'متجر تجريبي أ', countryId: 'ctry-a', isTest: false, status: 'ACTIVE' },
  { id: 'store-bench', name: 'متجر اختبار', countryId: 'ctry-a', isTest: true, status: 'ACTIVE' },
];
const PRODUCTS = ['p1', 'p2', 'p3'].map((id, i) => ({
  id,
  storeId: 'store-a1',
  sku: `SKU-${i + 1}`,
  name: `منتج تجريبي ${i + 1}`,
  sourceType: i === 0 ? 'MANUFACTURED' : i === 1 ? 'PURCHASED' : null,
  variantOptions: JSON.stringify([{ id: 'o1', name: 'اللون', values: [{ id: 'v-blue', label: 'أزرق' }, { id: 'v-red', label: 'أحمر' }] }]),
  variants: [
    { id: `${id}-a`, label: 'أزرق', optionValues: JSON.stringify(['v-blue']) },
    { id: `${id}-b`, label: 'أحمر', optionValues: JSON.stringify(['v-red']) },
  ],
}));

function book() {
  h.db.systemToken.update.mockResolvedValue({});
  h.db.systemToken.findUnique.mockResolvedValue(tokenRow(ERP_SCOPES));
  h.db.country.findMany.mockResolvedValue(COUNTRIES);
  h.db.store.findMany.mockResolvedValue(STORES);
  h.db.warehouse.findMany.mockResolvedValue([{ id: 'wh-a1', countryId: 'ctry-a', name: 'مخزن تجريبي أ', isActive: true }]);
  h.db.deliveryProvider.findMany.mockResolvedValue([
    { code: 'COUR1', name: 'شركة شحن أ', store: { countryId: 'ctry-a' } },
    { code: 'COUR2', name: 'شركة شحن لكل البلاد', store: null },
  ]);
  h.db.product.findMany.mockImplementation(async (args: { where?: { id?: { gt?: string } }; take?: number }) => {
    const rows = PRODUCTS.filter((p) => !args.where?.id?.gt || p.id > args.where.id.gt);
    return rows.slice(0, args.take ?? rows.length);
  });
  h.db.campaign.findMany.mockResolvedValue([
    { id: 'camp-1', code: 'C1', externalId: null, storeId: 'store-a1', productId: 'p1', platform: 'META', adAccountId: null },
  ]);
  h.db.stockCounter.findMany.mockResolvedValue([]);
  h.db.productPair.findMany.mockResolvedValue([{ productAId: 'p1', productBId: 'p2' }]);
  h.db.erpOutbox.findMany.mockResolvedValue([]);
  h.db.erpOutboxSeq.findUnique.mockResolvedValue(null);
  h.db.systemSetting.findUnique.mockResolvedValue(null);
  h.db.systemSetting.findMany.mockResolvedValue([]);
  h.db.appInstall.findMany.mockResolvedValue([]);
  h.db.appDelivery.findMany.mockResolvedValue([]);
  h.db.appDelivery.createMany.mockResolvedValue({ count: 0 });
  // a transaction client has no `$transaction` of its own: that is how the writer tells it from the root client
  h.db.$transaction.mockImplementation(async (fn: (t: unknown) => unknown) => fn({ ...h.db, $transaction: undefined }));
  h.db.$queryRaw.mockResolvedValue([{ id: BigInt(1), last_seq: BigInt(1) }]);
  h.db.$executeRaw.mockResolvedValue(1);
}

beforeEach(() => {
  vi.clearAllMocks();
  h.rateLimit.mockReturnValue({ allowed: true, remaining: 119, retryAfterSec: 0 });
  vi.stubGlobal('fetch', vi.fn(() => { throw new Error('the ERP doors must never call out'); }));
  book();
});
afterEach(() => vi.unstubAllGlobals());

// ───────────────────────────── 1 · the scopes ─────────────────────────────

describe('S23 · the scopes', () => {
  it('erp.read and erp.write exist, are named in Arabic, and the «الإدارة العامة» system is offered with both', () => {
    for (const s of ['erp.read', 'erp.write'] as const) {
      expect(V1_SCOPES).toContain(s);
      expect(V1_SCOPE_AR[s]).toMatch(/[؀-ۿ]/);
    }
    const erp = V1_SYSTEMS.find((s) => s.key === 'erp');
    expect(erp?.scopes).toEqual(ERP_SCOPES);
    expect(erp?.ar).toBe('الإدارة العامة');
  });

  it('no other system gains them: a key minted before keeps exactly what it had', () => {
    for (const set of [REPLIES_SCOPES, MEDIABUYER_SCOPES, COMMAND_SCOPES]) {
      expect(set).not.toContain('erp.read');
      expect(set).not.toContain('erp.write');
    }
    const old = ['products.read', 'orders.read'];
    expect(parseScopes(JSON.stringify(old))).toEqual(old);
  });

  it('whoever mints one must hold what it opens', () => {
    const none = { id: 'u', companyId: 'c1', role: 'AGENT', permissions: [] } as unknown as SessionUser;
    expect(keyScopeLacks(none, 'erp.read')).toBe('products.view');
    expect(keyScopeLacks(none, 'erp.write')).toBe('products.view');
  });
});

// ───────────────────────────── 2 · the key guard on every door ─────────────────────────────

const DOORS = [
  ['registry', '/api/v1/erp/registry', getRegistry],
  ['events', '/api/v1/erp/events', getEvents],
  ['counters', '/api/v1/erp/counters', getCounters],
] as const;

describe.each(DOORS)('S23 · %s — the key guard', (_name, path, GET) => {
  it('answers 200 to a key with erp.read', async () => {
    expect((await GET(call(path))).status).toBe(200);
  });

  it('no header → 401 TOKEN_MISSING; unknown, revoked or expired → 401 TOKEN_INVALID, all alike', async () => {
    const bare = await GET(new Request(`https://oms.test${path}`));
    expect(bare.status).toBe(401);
    expect((await bare.json()).error.code).toBe('TOKEN_MISSING');
    for (const row of [null, tokenRow(ERP_SCOPES, { revokedAt: new Date() }), tokenRow(ERP_SCOPES, { expiresAt: new Date(Date.now() - 1000) })]) {
      h.db.systemToken.findUnique.mockResolvedValue(row);
      const r = await GET(call(path));
      expect(r.status).toBe(401);
      expect((await r.json()).error.code).toBe('TOKEN_INVALID');
    }
  });

  it('a key of the replies system, the media buyer or Command, and a key without erp.read → 403 SCOPE_MISSING, and nothing is read', async () => {
    for (const scopes of [REPLIES_SCOPES, MEDIABUYER_SCOPES, COMMAND_SCOPES, ['erp.write']]) {
      h.db.systemToken.findUnique.mockResolvedValue(tokenRow(scopes));
      const r = await GET(call(path));
      expect(r.status).toBe(403);
      expect((await r.json()).error.code).toBe('SCOPE_MISSING');
    }
    expect(h.db.country.findMany).not.toHaveBeenCalled();
    expect(h.db.erpOutbox.findMany).not.toHaveBeenCalled();
  });

  it('a country-bound or store-bound key is refused', async () => {
    h.db.systemToken.findUnique.mockResolvedValue(tokenRow(ERP_SCOPES, { countryId: 'ctry-a' }));
    expect((await GET(call(path))).status).toBe(403);
    h.db.systemToken.findUnique.mockResolvedValue(tokenRow(ERP_SCOPES, { storeId: 'store-a1' }));
    expect((await GET(call(path))).status).toBe(403);
  });

  it('over its allowance → 429 with Retry-After', async () => {
    h.rateLimit.mockReturnValue({ allowed: false, remaining: 0, retryAfterSec: 17 });
    const r = await GET(call(path));
    expect(r.status).toBe(429);
    expect(r.headers.get('retry-after')).toBe('17');
  });

  it('echoes the request id', async () => {
    expect((await GET(call(path))).headers.get('x-request-id')).toBe('erp_1');
  });
});

// ───────────────────────────── 3 · the registry ─────────────────────────────

describe('S23 · GET /api/v1/erp/registry', () => {
  it('answers the contract, and the checker is not vacuous', async () => {
    const res = await getRegistry(call('/api/v1/erp/registry'));
    const body = await res.json();
    expect(check('registry.response', body)).toEqual([]);
    expect(check('registry.response', { ...body, data: { ...body.data, stores: [{ id: 'x' }] } }).length).toBeGreaterThan(0);
    expect(body.system).toBe('oms');
    expect(body.version).toBe('1');
  });

  it('lists the stores (with the bench flagged), warehouses, couriers per country, variants with their option labels, twins', async () => {
    const { data } = await (await getRegistry(call('/api/v1/erp/registry'))).json();
    expect(data.countries.map((c: { code: string }) => c.code)).toEqual(['XA', 'XB']);
    expect(data.stores.find((s: { id: string }) => s.id === 'store-bench').is_test).toBe(true);
    expect(data.stores[0].currency).toBe('XAA');
    expect(data.warehouses).toHaveLength(1);
    // a courier with no store works in every country
    expect(data.couriers.filter((c: { code: string }) => c.code === 'COUR2').map((c: { country_id: string }) => c.country_id)).toEqual(['ctry-a', 'ctry-b']);
    expect(data.couriers.filter((c: { code: string }) => c.code === 'COUR1')).toHaveLength(1);
    expect(data.products[0].variants).toEqual([
      { id: 'p1-a', label: 'أزرق', option_values: ['أزرق'], erp_variant_id: null },
      { id: 'p1-b', label: 'أحمر', option_values: ['أحمر'], erp_variant_id: null },
    ]);
    expect(data.products[0].erp_item_id).toBeNull();
    expect(data.products.map((p: { source_type: string | null }) => p.source_type)).toEqual(['MANUFACTURED', 'PURCHASED', null]);
    expect(data.pairs).toEqual([{ product_a_id: 'p1', product_b_id: 'p2' }]);
    expect(data.expense_categories.map((c: { code: string }) => c.code)).toContain('MARKETING');
  });

  it('pages the products by id and carries every other list on every page', async () => {
    const first = (await (await getRegistry(call('/api/v1/erp/registry?products_limit=2'))).json()).data;
    expect(first.products.map((p: { id: string }) => p.id)).toEqual(['p1', 'p2']);
    expect(first.next_products_after).toBe('p2');
    const second = (await (await getRegistry(call('/api/v1/erp/registry?products_limit=2&products_after=p2'))).json()).data;
    expect(second.products.map((p: { id: string }) => p.id)).toEqual(['p3']);
    expect(second.next_products_after).toBeNull();
    expect(second.countries).toHaveLength(2);
    expect(check('registry.response', { system: 'oms', version: '1', generated_at: 'x', data: second })).toEqual([]);
  });

  it('says per country what the hourly comparison of the counters last found, and the contract checks it', async () => {
    h.db.systemSetting.findMany.mockResolvedValue([
      { key: 'erp.counter.mode:ctry-a', value: '{"mode":"SHADOW"}' },
      { key: 'erp.counter.watch:ctry-a', value: '{"checkedAt":"2027-01-02T10:00:00.000Z","cleanSince":"2027-01-01T10:00:00.000Z","differences":0,"problems":0}' },
    ]);
    const body = await (await getRegistry(call('/api/v1/erp/registry'))).json();
    expect(body.data.stock_watch).toEqual([
      { country_id: 'ctry-a', mode: 'SHADOW', checked_at: '2027-01-02T10:00:00.000Z', clean_since: '2027-01-01T10:00:00.000Z', differences: 0, problems: 0 },
      { country_id: 'ctry-b', mode: 'OFF', checked_at: null, clean_since: null, differences: null, problems: null },
    ]);
    expect(check('registry.response', body)).toEqual([]);
    expect(check('registry.response', { ...body, data: { ...body.data, stock_watch: [{ country_id: 'ctry-a', mode: 'MAYBE' }] } }).length).toBeGreaterThan(0);
  });

  it('a product without a store is not announced', async () => {
    h.db.product.findMany.mockResolvedValue([{ ...PRODUCTS[0], storeId: null }, PRODUCTS[1]]);
    const { data } = await (await getRegistry(call('/api/v1/erp/registry'))).json();
    expect(data.products.map((p: { id: string }) => p.id)).toEqual(['p2']);
  });

  it('every query is the key\'s company\'s, and none selects a customer, an order, a price or a credential', async () => {
    h.db.systemToken.findUnique.mockResolvedValue(tokenRow(ERP_SCOPES, { companyId: 'c-other' }));
    await getRegistry(call('/api/v1/erp/registry'));
    for (const t of ['country', 'store', 'warehouse', 'deliveryProvider', 'product', 'campaign', 'productPair'] as const) {
      const calls = h.db[t].findMany.mock.calls;
      expect(calls.length, t).toBeGreaterThan(0);
      for (const [args] of calls) expect(args.where.companyId, t).toBe('c-other');
    }
    const keys = (v: unknown): string[] =>
      Array.isArray(v) ? v.flatMap(keys) : v && typeof v === 'object' ? Object.entries(v).flatMap(([k, x]) => [k.toLowerCase(), ...keys(x)]) : [];
    const asked = (['country', 'store', 'warehouse', 'deliveryProvider', 'product', 'campaign', 'productPair'] as const).flatMap((t) =>
      h.db[t].findMany.mock.calls.flatMap(([a]) => keys(a.select))
    );
    expect(asked.length).toBeGreaterThan(20);
    for (const bad of ['customer', 'customers', 'order', 'orders', 'phone', 'address', 'email', 'fullname', 'baseprice', 'price', 'cost', 'notes']) {
      expect(asked, bad).not.toContain(bad);
    }
    for (const part of ['credential', 'secret', 'token', 'apiconfig', 'password']) expect(asked.filter((k) => k.includes(part)), part).toEqual([]);
  });
});

// ───────────────────────────── 4 · the events ─────────────────────────────

describe('S23 · GET /api/v1/erp/events', () => {
  const row = (seq: number, type: string, payload: unknown) => ({ seq: BigInt(seq), type, key: `oms:${type}:${seq}`, payload, createdAt: new Date(`2026-12-10T08:0${seq}:00.000Z`) });
  const STORE_FACT = { id: 'store-a1', name: 'متجر تجريبي أ', country_id: 'ctry-a', currency: 'XAA', is_test: false, status: 'ACTIVE' };
  const PRODUCT_FACT = { id: 'p1', store_id: 'store-a1', sku: 'S', name: 'منتج', erp_item_id: null, variants: [{ id: 'v', label: 'أزرق', option_values: ['أزرق'], erp_variant_id: null }], source_type: 'MANUFACTURED' };
  const COURIER_FACT = { code: 'COUR1', name: 'شركة', country_id: 'ctry-a' };

  it('an empty outbox is an empty page, valid, with next_after = after', async () => {
    const body = await (await getEvents(call('/api/v1/erp/events?after=0'))).json();
    expect(body).toEqual({ items: [], next_after: 0, latest_seq: 0 });
    expect(check('events.response', body)).toEqual([]);
  });

  it('answers the rows above `after`, in order, and every `data` passes its own event schema', async () => {
    h.db.erpOutbox.findMany.mockResolvedValue([row(1, 'store.changed', STORE_FACT), row(2, 'product.changed', PRODUCT_FACT), row(3, 'courier.changed', COURIER_FACT)]);
    h.db.erpOutboxSeq.findUnique.mockResolvedValue({ lastSeq: BigInt(5) });
    const body = await (await getEvents(call('/api/v1/erp/events?after=0&limit=3'))).json();
    expect(check('events.response', body)).toEqual([]);
    expect(body.items.map((i: { seq: number }) => i.seq)).toEqual([1, 2, 3]);
    expect(body.next_after).toBe(3);
    expect(body.latest_seq).toBe(5);
    for (const i of body.items) expect(check(`event.${i.type}`, i.data), i.type).toEqual([]);
    expect(check('event.product.changed', { ...PRODUCT_FACT, variants: [{ id: 'v' }] }).length).toBeGreaterThan(0);
    const args = h.db.erpOutbox.findMany.mock.calls[0][0];
    expect(args.where).toEqual({ companyId: 'c1', seq: { gt: BigInt(0) } });
    expect(args.orderBy).toEqual({ seq: 'asc' });
    expect(args.take).toBe(3);
  });

  it('`after` and `limit` are read strictly: a non-number is a 400, never a 500; limit is capped', async () => {
    for (const bad of ['abc', '-1', '1.5', '1e3', '99999999999999999999']) {
      const r = await getEvents(call(`/api/v1/erp/events?after=${bad}`));
      expect(r.status, bad).toBe(400);
      expect((await r.json()).error.code).toBe('VALIDATION_FAILED');
    }
    await getEvents(call('/api/v1/erp/events?limit=100000'));
    expect(h.db.erpOutbox.findMany.mock.calls.at(-1)![0].take).toBe(500);
  });

  it('refuses to answer a row whose payload names a customer (nothing leaves)', async () => {
    h.db.erpOutbox.findMany.mockResolvedValue([row(1, 'store.changed', { ...STORE_FACT, customer_phone: '0000' })]);
    const r = await getEvents(call('/api/v1/erp/events'));
    expect(r.status).toBe(500);
    expect(JSON.stringify(await r.json())).not.toContain('0000');
  });

  it('the contract example is one the schema accepts', () => {
    expect(check('events.response', json('examples/events.response.json'))).toEqual([]);
  });
});

describe('S23 · GET /api/v1/erp/counters', () => {
  it('answers an empty, valid page while no counter row exists, bound to the key’s company', async () => {
    h.db.stockCounter.findMany.mockResolvedValue([]);
    const body = await (await getCounters(call('/api/v1/erp/counters?warehouse_id=wh-a1'))).json();
    expect(body).toEqual({ items: [], next_after_key: null });
    expect(check('counters.response', body)).toEqual([]);
    expect(h.db.country.findMany).not.toHaveBeenCalled();
    expect(h.db.stockCounter.findMany.mock.calls[0][0].where).toMatchObject({ companyId: 'c1', warehouseId: 'wh-a1' });
  });
});

// ───────────────────────────── 5 · the outbox writer ─────────────────────────────

function fakeTx(settingValue: string | null, lastSeq = 0) {
  const queries: string[] = [];
  let seq = lastSeq;
  const tx = {
    systemSetting: { findUnique: vi.fn(async () => (settingValue === null ? null : { value: settingValue })) },
    $queryRaw: vi.fn(async (strings: TemplateStringsArray, ...values: unknown[]) => {
      queries.push(strings.join('?') + '|' + JSON.stringify(values.map((v) => (typeof v === 'bigint' ? v.toString() : v))));
      seq += 1;
      return [{ id: BigInt(seq), last_seq: BigInt(seq) }];
    }),
    $executeRaw: vi.fn(async (strings: TemplateStringsArray, ...values: unknown[]) => {
      queries.push(strings.join('?') + '|' + JSON.stringify(values.map((v) => (typeof v === 'bigint' ? v.toString() : v))));
      return 1;
    }),
  };
  return { tx, queries };
}
const FACT = { id: 'store-a1', name: 'متجر', country_id: 'ctry-a', currency: 'XAA', is_test: false, status: 'ACTIVE' };

describe('S23 · the switch', () => {
  it('only {"on":true} is on; anything else is off', () => {
    expect(isOn('{"on":true}')).toBe(true);
    for (const raw of [null, undefined, '', '{}', '{"on":false}', '{"on":"yes"}', '{"on":1}', 'on', '[true]', 'null', '{']) expect(isOn(raw as string), String(raw)).toBe(false);
  });

  it('is per company, and a database that cannot be read is OFF', async () => {
    const { tx } = fakeTx('{"on":true}');
    expect(await erpLinkSwitch(tx as never, 'c1')).toBe(true);
    expect(tx.systemSetting.findUnique).toHaveBeenCalledWith({ where: { key: erpLinkKey('c1') }, select: { value: true } });
    expect(erpLinkKey('c1')).not.toBe(erpLinkKey('c2'));
    tx.systemSetting.findUnique.mockRejectedValueOnce(new Error('connection lost'));
    expect(await erpLinkSwitch(tx as never, 'c1')).toBe(false);
    expect(await erpLinkSwitch(tx as never, '')).toBe(false);
  });
});

describe('S23 · recordErpEvent', () => {
  it('with the switch OFF it reads one settings row and writes nothing', async () => {
    for (const setting of [null, '{"on":false}', 'garbage']) {
      const { tx, queries } = fakeTx(setting);
      expect(await recordErpEvent(tx as never, { companyId: 'c1', type: 'store.changed', data: FACT })).toBeNull();
      expect(queries).toEqual([]);
      expect(tx.$queryRaw).not.toHaveBeenCalled();
      expect(tx.$executeRaw).not.toHaveBeenCalled();
    }
  });

  it('ON: stages the event with ONE insert — no counter row, no lock, the default key left for the sequencer', async () => {
    const { tx, queries } = fakeTx('{"on":true}', 6);
    expect(await recordErpEvent(tx as never, { companyId: 'c1', type: 'store.changed', data: FACT })).toBe(BigInt(7));
    expect(queries).toHaveLength(1);
    expect(queries[0]).toContain('INSERT INTO "erp_outbox_pending"');
    expect(queries[0]).not.toContain('erp_outbox_seq');
    expect(queries[0]).toContain('"c1","store.changed",null,');
  });

  it('a natural key travels with the event', async () => {
    const { tx, queries } = fakeTx('{"on":true}');
    await recordErpEvent(tx as never, { companyId: 'c1', type: 'store.changed', data: FACT, key: 'stock:k:0' });
    expect(queries[0]).toContain('"c1","store.changed","stock:k:0",');
  });

  it('given the root client it opens ONE transaction of its own', async () => {
    const { tx } = fakeTx('{"on":true}');
    const root = { ...tx, $transaction: vi.fn(async (fn: (t: unknown) => unknown) => fn(tx)) };
    await recordErpEvent(root as never, { companyId: 'c1', type: 'courier.changed', data: { code: 'A', name: 'ب', country_id: 'c' } });
    expect(root.$transaction).toHaveBeenCalledTimes(1);
  });

  it('build: the writers are serialised first (per-company advisory lock), the data is built under it; data events take no lock at all; exactly one of data / build must be given', async () => {
    const { tx } = fakeTx('{"on":true}', 2);
    const order: string[] = [];
    const build = vi.fn(async () => { order.push('built'); return FACT; });
    tx.$executeRaw.mockImplementationOnce(async () => { order.push('locked'); return 1; });
    expect(await recordErpEvent(tx as never, { companyId: 'c1', type: 'store.changed', build })).toBe(BigInt(3));
    expect(order).toEqual(['locked', 'built']);
    const plain = fakeTx('{"on":true}', 0);
    await recordErpEvent(plain.tx as never, { companyId: 'c1', type: 'store.changed', data: FACT });
    expect(plain.tx.$executeRaw).not.toHaveBeenCalled();
    await expect(recordErpEvent(tx as never, { companyId: 'c1', type: 'store.changed' })).rejects.toThrow(/either data or build/);
    await expect(recordErpEvent(tx as never, { companyId: 'c1', type: 'store.changed', data: FACT, build })).rejects.toThrow(/either data or build/);
    // nothing to say any more: nothing is staged (there is no number to give back — none was taken)
    const nothing = fakeTx('{"on":true}', 4);
    expect(await recordErpEvent(nothing.tx as never, { companyId: 'c1', type: 'store.changed', build: async () => null })).toBeNull();
    expect(nothing.queries.some((q) => q.includes('INSERT INTO "erp_outbox_pending"'))).toBe(false);
  });

  it('only the three events of this step; a payload naming a customer is refused before any write', async () => {
    const { tx } = fakeTx('{"on":true}');
    expect([...ERP_EVENT_TYPES_S23]).toEqual(['product.changed', 'store.changed', 'courier.changed']);
    await expect(recordErpEvent(tx as never, { companyId: 'c1', type: 'order.facts' as never, data: {} })).rejects.toThrow(/not an event of this step/); // a contract type no writer emits yet
    await expect(recordErpEvent(tx as never, { companyId: 'c1', type: 'store.changed', data: { ...FACT, customerName: 'x' } })).rejects.toThrow(/customer field/);
    await expect(recordErpEvent(tx as never, { companyId: 'c1', type: 'store.changed', data: { ...FACT, nested: [{ phone: '1' }] } })).rejects.toThrow(/nested\[0\]\.phone/);
    expect(tx.$queryRaw).not.toHaveBeenCalled();
  });

  it('recordAndPoke never throws: a failing write is logged by name and the save stands', async () => {
    const root = { systemSetting: { findUnique: vi.fn(async () => ({ value: '{"on":true}' })) }, $queryRaw: vi.fn(), $executeRaw: vi.fn(), $transaction: vi.fn(async () => { throw new Error('boom: secret 0991234567'); }) };
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    await expect(recordAndPoke(root as never, { companyId: 'c1', type: 'store.changed', data: FACT })).resolves.toBeUndefined();
    expect(JSON.stringify(log.mock.calls)).not.toContain('0991234567');
    log.mockRestore();
  });
});

describe('S23 · pii-guard', () => {
  it('names the paths of customer keys, in any spelling, and lets the shop\'s own names through', () => {
    expect(customerKeysIn({ a: { customerName: 1, b: [{ 'phone-number': 2 }] }, receiver_address: 3, ClientEmail: 4 })).toEqual(['a.customerName', 'a.b[0].phone-number', 'receiver_address', 'ClientEmail']);
    expect(customerKeysIn({ name: 'متجر', store_id: 's', country_id: 'c', currency: 'USD', is_test: false, sku: 'x', ad_account_id: null, option_values: [], erp_item_id: null })).toEqual([]);
    expect(() => assertNoCustomer({ ok: 1 })).not.toThrow();
    expect(() => assertNoCustomer({ customer_id: 1 })).toThrow(/customer_id/);
  });
});

describe('S26a · the events door numbers what is staged before it answers', () => {
  it('calls the sequencer for the key\'s company before it reads the outbox, and still answers if the sequencer fails', async () => {
    const seq = vi.fn(async () => 0);
    const reader = { erpOutbox: { findMany: vi.fn(async () => []) }, erpOutboxSeq: { findUnique: vi.fn(async () => ({ lastSeq: BigInt(0) })) } };
    await readEventsPage('c1', 0, 10, reader as never, seq);
    expect(seq).toHaveBeenCalledWith('c1');
    expect(seq.mock.invocationCallOrder[0]).toBeLessThan(reader.erpOutbox.findMany.mock.invocationCallOrder[0]);
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const page = await readEventsPage('c1', 0, 10, reader as never, async () => { throw new Error('boom'); });
    expect(page.items).toEqual([]);
    log.mockRestore();
  });

  it('only outbox.ts and the sequencer ever write the two outbox tables', () => {
    const offenders: string[] = [];
    const walk = (dir: string) => {
      for (const e of readdirSync(join(process.cwd(), dir), { withFileTypes: true })) {
        const rel = `${dir}/${e.name}`;
        if (e.isDirectory()) walk(rel);
        else if (/\.(ts|tsx)$/.test(e.name) && !/\.test\.tsx?$/.test(e.name) && /INSERT INTO "erp_outbox(_pending)?"|erpOutbox(Pending)?\.(create|createMany|update|updateMany|upsert|delete|deleteMany)\(/.test(readFileSync(join(process.cwd(), rel), 'utf8'))) offenders.push(rel);
      }
    };
    walk('src');
    expect(offenders.sort()).toEqual(['src/lib/erp/outbox.ts', 'src/lib/erp/sequencer.ts']);
  });
});

// ───────────────────────────── 6 · the poke ─────────────────────────────

describe('S23 · the poke erp.events_available', () => {
  const install = (id: string, events: string[]) => ({ id, app: { events: JSON.stringify(events), webhookUrl: `https://erp.test/hook/${id}` } });

  it('is a registerable app event of its own, and the six replies events are still exactly six', () => {
    expect(EXTRA_APP_EVENTS).toContain(ERP_POKE_EVENT);
    expect(APP_EVENTS).toHaveLength(6);
    expect((APP_EVENTS as readonly string[]).includes(ERP_POKE_EVENT)).toBe(false);
  });

  it('queues one delivery per listening app, with latest_seq and nothing else', async () => {
    h.db.appInstall.findMany.mockResolvedValue([install('i1', [ERP_POKE_EVENT]), install('i2', ['order.created']), install('i3', ['bad'])]);
    h.db.erpOutboxSeq.findUnique.mockResolvedValue({ lastSeq: BigInt(42) });
    expect(await emitErpPoke('c1')).toBe(1);
    const { data } = h.db.appDelivery.createMany.mock.calls[0][0];
    expect(data).toHaveLength(1);
    expect(data[0]).toMatchObject({ companyId: 'c1', installId: 'i1', event: ERP_POKE_EVENT, status: 'PENDING', url: 'https://erp.test/hook/i1' });
    const body = JSON.parse(data[0].payload);
    expect(Object.keys(body).sort()).toEqual(['at', 'data', 'event']);
    expect(body.data).toEqual({ latest_seq: 42 });
    expect(check('event.erp.events_available', body.data)).toEqual([]);
  });

  it('at most once per two seconds per app: a recent poke makes the next one nothing', async () => {
    h.db.appInstall.findMany.mockResolvedValue([install('i1', [ERP_POKE_EVENT]), install('i2', [ERP_POKE_EVENT])]);
    h.db.appDelivery.findMany.mockResolvedValue([{ installId: 'i1' }]);
    expect(await emitErpPoke('c1')).toBe(1);
    expect(h.db.appDelivery.createMany.mock.calls[0][0].data.map((d: { installId: string }) => d.installId)).toEqual(['i2']);
    const where = h.db.appDelivery.findMany.mock.calls[0][0].where;
    expect(where.event).toBe(ERP_POKE_EVENT);
    expect(Date.now() - where.createdAt.gte.getTime()).toBeLessThan(2500);
    h.db.appDelivery.findMany.mockResolvedValue([{ installId: 'i1' }, { installId: 'i2' }]);
    h.db.appDelivery.createMany.mockClear();
    expect(await emitErpPoke('c1')).toBe(0);
    expect(h.db.appDelivery.createMany).not.toHaveBeenCalled();
  });

  it('numbers what is staged first — but only when it will really poke (once per two seconds per app), and before reading latest_seq', async () => {
    const seq = vi.mocked(sequenceErpOutbox);
    seq.mockClear();
    h.db.appInstall.findMany.mockResolvedValue([install('i1', [ERP_POKE_EVENT])]);
    h.db.appDelivery.findMany.mockResolvedValue([]);
    h.db.erpOutboxSeq.findUnique.mockClear();
    expect(await pokeErp('c1')).toBe(1);
    expect(seq).toHaveBeenCalledWith('c1');
    expect(seq.mock.invocationCallOrder[0]).toBeLessThan(h.db.erpOutboxSeq.findUnique.mock.invocationCallOrder[0]);
    // a coalesced poke costs no sequencer pass at all
    seq.mockClear();
    h.db.appDelivery.findMany.mockResolvedValue([{ installId: 'i1' }]);
    expect(await pokeErp('c1')).toBe(0);
    expect(seq).not.toHaveBeenCalled();
    // nobody listening: none either
    h.db.appInstall.findMany.mockResolvedValue([]);
    expect(await pokeErp('c1')).toBe(0);
    expect(seq).not.toHaveBeenCalled();
  });

  it('a failing sequencer never stops the poke, and logs only an error name', async () => {
    h.db.appInstall.findMany.mockResolvedValue([install('i1', [ERP_POKE_EVENT])]);
    h.db.appDelivery.findMany.mockResolvedValue([]);
    vi.mocked(sequenceErpOutbox).mockRejectedValueOnce(Object.assign(new Error('Key (company_id, key)=(c1, secret) already exists'), { name: 'PrismaClientKnownRequestError' }));
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(await pokeErp('c1')).toBe(1);
    expect(log.mock.calls.flat().join(' ')).not.toContain('secret');
    log.mockRestore();
  });

  it('nobody listening → nothing; a failure is swallowed', async () => {
    expect(await emitErpPoke('c1')).toBe(0);
    h.db.appInstall.findMany.mockRejectedValue(new Error('down'));
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(await emitErpPoke('c1')).toBe(0);
    log.mockRestore();
  });
});

// ───────────────────────────── 7 · the three save doors ─────────────────────────────

describe('S23 · the save doors announce, and cost nothing with the link off', () => {
  it('with the switch off the helpers read the one settings row and nothing else', async () => {
    await announceProduct('c1', 'p1');
    await announceStore('c1', 'store-a1');
    await announceCourier('c1', 'courier-1');
    expect(h.db.systemSetting.findUnique).toHaveBeenCalledTimes(3);
    expect(h.db.product.findFirst).not.toHaveBeenCalled();
    expect(h.db.store.findFirst).not.toHaveBeenCalled();
    expect(h.db.deliveryProvider.findFirst).not.toHaveBeenCalled();
  });

  it('with the switch ON each helper writes ONE event built under the lock, and pokes; a thing deleted meanwhile stages nothing', async () => {
    h.db.systemSetting.findUnique.mockResolvedValue({ value: '{"on":true}' });
    h.db.product.findFirst.mockResolvedValue(PRODUCTS[0]);
    h.db.store.findFirst.mockResolvedValue({ ...STORES[0], country: { currencyCode: 'XAA' } });
    h.db.deliveryProvider.findFirst.mockResolvedValue({ code: 'COUR2', name: 'شركة', store: null });
    await announceProduct('c1', 'p1');
    await announceStore('c1', 'store-a1');
    const written = () => h.db.$queryRaw.mock.calls.filter((c: unknown[]) => (c[0] as TemplateStringsArray).join('?').includes('INSERT INTO "erp_outbox_pending"')).map((c: unknown[]) => c[2]);
    expect(written()).toEqual(['product.changed', 'store.changed']);
    // the writers are serialised BEFORE the fact is read (the order is what keeps two saves of one thing in commit order)
    expect(h.db.$executeRaw.mock.invocationCallOrder[0]).toBeLessThan(h.db.product.findFirst.mock.invocationCallOrder[0]);
    h.db.$queryRaw.mockClear();
    // a courier with no store: one event per country, ONE transaction
    h.db.$transaction.mockClear();
    await announceCourier('c1', 'courier-1');
    expect(written()).toEqual(['courier.changed', 'courier.changed']);
    expect(h.db.$transaction).toHaveBeenCalledTimes(1);
    // the product vanished between the save and the announcement: nothing is staged
    h.db.$queryRaw.mockClear();
    h.db.product.findFirst.mockResolvedValue(null);
    await announceProduct('c1', 'gone');
    expect(written()).toEqual([]);
  });

  it('they never throw, whatever fails', async () => {
    h.db.systemSetting.findUnique.mockResolvedValue({ value: '{"on":true}' });
    h.db.product.findFirst.mockRejectedValue(new Error('down'));
    h.db.store.findFirst.mockRejectedValue(new Error('down'));
    h.db.deliveryProvider.findFirst.mockRejectedValue(new Error('down'));
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    await expect(announceProduct('c1', 'p1')).resolves.toBeUndefined();
    await expect(announceStore('c1', 's')).resolves.toBeUndefined();
    await expect(announceCourier('c1', 'x')).resolves.toBeUndefined();
    log.mockRestore();
  });

  const src = (rel: string) => readFileSync(join(process.cwd(), rel), 'utf8');
  it('each door that saves calls its announcer AFTER the audit line, before it answers', () => {
    const doors: [string, string, string][] = [
      ['src/app/api/products/route.ts', 'announceProduct(companyId, product.id)', "return NextResponse.json({ success: true, product })"],
      ['src/app/api/products/[id]/route.ts', 'announceProduct(companyId, id)', 'return NextResponse.json({ success: true, product: updated })'],
      ['src/app/api/products/[id]/variants/route.ts', 'announceProduct(companyId, id)', 'return NextResponse.json(await view(companyId, fresh ?? product, user))'],
      ['src/app/api/geo/stores/route.ts', 'announceStore(companyId, store.id)', 'return NextResponse.json({ store }, { status: 201 })'],
      ['src/app/api/geo/stores/[id]/route.ts', 'announceStore(companyId, id)', 'return NextResponse.json({ store })'],
      ['src/app/api/delivery-providers/route.ts', 'announceCourier(companyId, provider.id)', 'return NextResponse.json({ success: true, provider })'],
      ['src/app/api/delivery-providers/[id]/route.ts', 'announceCourier(companyId, id)', 'return NextResponse.json({ success: true, provider: updated })'],
    ];
    for (const [file, announce, answer] of doors) {
      const s = src(file);
      expect(s.indexOf(announce), file).toBeGreaterThan(-1);
      // the variants door saves down two paths (counted and plain): both announce
      if (file.endsWith('variants/route.ts')) expect(s.split(announce).length - 1, file).toBe(2);
      expect(s.indexOf(announce), file).toBeLessThan(s.indexOf(answer, s.indexOf(announce)));
      expect(s.slice(0, s.indexOf(announce)), file).toMatch(/logAudit|\$transaction/);
    }
  });
});
