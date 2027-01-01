import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * ═══════════════════════════════════════════════════════════════════════
 * DEFINITION OF DONE — «أرقام نظام الطلبات»: the order system's own figures can be READ by the ERP (owner, 1/1/2027).
 *
 * WHAT MUST WORK
 *   1. `GET /api/v1/erp/books`, `?store_id=` and `/movements` answer exactly the shapes of `contracts/oms-erp.v1`.
 *   2. Every figure is the one its own screen's function gave — passed through as text, never computed again here.
 *   3. Scope `erp.books.read`, its own: the key the ERP already holds (`erp.read` + `erp.write`) is 403 here, and nothing is read.
 *   4. The company is the KEY's; a store or wallet of another company is 404; a bench store is not business.
 *   5. A movement's party and note are never selected.
 *
 * THE EDGE CASES THAT MATTER
 *   a store with no profit start · shares that cannot be cut (null, never zero) · an expense dated after today · a product with nothing on hand is left
 *   out · a wallet in another currency keeps three decimals · a cursor of another wallet is 400 · minus zero is «0».
 *
 * BLOCKERS: a second calculation · a customer or an order number out · a write · an old key that gains money.
 * ═══════════════════════════════════════════════════════════════════════
 */

const h = vi.hoisted(() => ({
  db: {
    systemToken: { findUnique: vi.fn(), update: vi.fn() },
    store: { findMany: vi.fn(), findFirst: vi.fn() },
    wallet: { findMany: vi.fn(), findFirst: vi.fn() },
    walletMovement: { findMany: vi.fn(), findFirst: vi.fn() },
    product: { findMany: vi.fn() },
  },
  walletBalance: vi.fn(),
  profitEpoch: vi.fn(),
  profitToDate: vi.fn(),
  partnerStatement: vi.fn(),
  analytics: vi.fn(),
  buckets: vi.fn(),
  unitCosts: vi.fn(),
  rateLimit: vi.fn(),
}));

vi.mock('@/lib/db', () => ({ db: h.db }));
vi.mock('@/lib/rate-limit', () => ({ rateLimit: (...a: unknown[]) => h.rateLimit(...a) }));
vi.mock('@/lib/wallets', async (orig) => ({ ...(await orig<object>()), walletBalance: h.walletBalance }));
vi.mock('@/lib/profit-to-date', async (orig) => ({ ...(await orig<object>()), profitEpoch: h.profitEpoch, profitToDate: h.profitToDate }));
vi.mock('@/lib/partner-statement', () => ({ partnerStatement: h.partnerStatement }));
vi.mock('@/lib/analytics', async (orig) => ({ ...(await orig<object>()), getCompanyAnalytics: h.analytics }));
vi.mock('@/lib/stock-buckets', async (orig) => ({ ...(await orig<object>()), bucketsForProducts: h.buckets }));
vi.mock('@/lib/product-fixed-cost', async (orig) => ({ ...(await orig<object>()), unitCostsOf: h.unitCosts }));

import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import Ajv from 'ajv';
import { GET as getBooks } from '@/app/api/v1/erp/books/route';
import { GET as getMovements } from '@/app/api/v1/erp/books/movements/route';
import { ERP_SCOPES, V1_SCOPE_AR } from '../v1/system-token';
import { keyScopeLacks } from '../v1/token-granter';
import { customerKeysIn } from './pii-guard';
import { monthsBetween, readStoreBooks } from './books';
import type { SessionUser } from '@/types/auth';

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
  id: 'tok_erp', companyId: 'c1', system: 'erp', scopes: JSON.stringify(scopes), rateLimitPerMin: 120, expiresAt: new Date(Date.now() + 86_400_000),
  revokedAt: null, lastUsedAt: new Date(), countryId: null, storeId: null, ...over,
});
const call = (path: string) => new Request(`https://oms.test${path}`, { headers: { authorization: 'Bearer zk1_test', 'x-request-id': 'erp_1' } });
const summary = (n: number) => ({
  totalRevenue: 1000 * n, totalCOGS: 300 * n, totalShipping: 50 * n, totalCommissions: 20 * n, shippingAndCommissions: 70 * n, totalOperationalExpenses: 700 * n,
  netProfit: -70 * n, profitMargin: -7,
});
const NOW = new Date('2026-12-10T12:00:00Z');
const expense = (category: string, amount: number, day: string) => ({ category, amount, expenseDate: new Date(`${day}T12:00:00Z`) });
const movement = (id: string, over: Record<string, unknown> = {}) => ({
  id, direction: 'IN', amount: '10.5', category: 'OTHER', createdAt: new Date('2026-12-01T10:00:00Z'), occurredAt: null, reversalOfId: null, ...over,
});

beforeEach(() => {
  vi.clearAllMocks();
  h.rateLimit.mockReturnValue({ allowed: true, remaining: 119, retryAfterSec: 0 });
  vi.stubGlobal('fetch', vi.fn(() => { throw new Error('the ERP doors must never call out'); }));
  h.db.systemToken.update.mockResolvedValue({});
  h.db.systemToken.findUnique.mockResolvedValue(tokenRow(ERP_SCOPES));
  h.db.store.findMany.mockResolvedValue([{ id: 'store-a1', name: 'متجر تجريبي أ', countryId: 'ctry-a', country: { currencyCode: 'XAA' } }]);
  h.db.store.findFirst.mockResolvedValue({ id: 'store-a1', name: 'متجر تجريبي أ', countryId: 'ctry-a', country: { currencyCode: 'XAA', minorUnit: 3, timezone: 'UTC' } });
  h.db.wallet.findMany.mockResolvedValue([
    { id: 'w1', name: 'صندوق', currencyCode: 'XAA', storeId: 'store-a1', isActive: true, country: { minorUnit: 3 } },
    { id: 'w2', name: 'رقمية', currencyCode: 'USDT', storeId: null, isActive: false, country: { minorUnit: 2 } },
  ]);
  h.db.wallet.findFirst.mockResolvedValue({ id: 'w1', name: 'صندوق', currencyCode: 'XAA' });
  h.walletBalance.mockImplementation(async (_db: unknown, id: string) =>
    id === 'w1' ? { opening: 100, in: 60.5, out: 20, balance: 140.5, movements: 3 } : { opening: 0, in: 5, out: 5, balance: -0, movements: 2 });
  h.db.walletMovement.findMany.mockResolvedValue([]);
  h.db.walletMovement.findFirst.mockResolvedValue({ id: 'm1' });
  h.profitEpoch.mockResolvedValue({ at: new Date('2026-10-28T00:00:00Z'), day: '2026-10-28' });
  h.profitToDate.mockImplementation(async (_s: unknown, window: unknown) =>
    window
      ? { summary: summary(1), deliveredOrders: [{}, {}], expenses: [], liveExpenses: [] }
      : { summary: summary(3), deliveredOrders: [{}, {}, {}], expenses: [], liveExpenses: [expense('MARKETING', 600, '2026-11-02'), expense('OTHER', 40, '2026-11-03'), expense('MARKETING', 60, '2027-01-24')] });
  h.partnerStatement.mockResolvedValue({
    state: 'OK', uncounted: 1,
    lines: [{ id: 'pt-1', name: 'شريك', sharePercent: 60, isActive: true, entitlement: 0, draws: 90, balance: -90, broken: 90 }],
  });
  h.analytics.mockResolvedValue({ ordersCount: { total: 40, confirmed: 30, delivered: 22 } });
  h.db.product.findMany.mockResolvedValue([
    { id: 'p1', name: 'منتج 1', sku: 'SKU-1', erpItemId: 'item-1' },
    { id: 'p2', name: 'منتج 2', sku: '', erpItemId: null },
    { id: 'p3', name: 'منتج فاضي', sku: null, erpItemId: null },
  ]);
  h.buckets.mockResolvedValue(new Map([
    ['p1', { free: 75, booked: 5, inWarehouse: 80, shipped: { total: 14 }, owned: 94 }],
    ['p2', { free: 30, booked: 0, inWarehouse: 30, shipped: { total: 0 }, owned: 30 }],
    ['p3', { free: 0, booked: 0, inWarehouse: 0, shipped: { total: 0 }, owned: 0 }],
  ]));
  h.unitCosts.mockResolvedValue(new Map([['p1', 2.5], ['p2', 1.25], ['p3', 9]]));
});
afterEach(() => vi.unstubAllGlobals());

// ───────────────────────────── 1 · the key ─────────────────────────────

describe('the scope erp.books.read', () => {
  it('is named in Arabic, offered to the ERP, and asks its minter for every money screen it opens', () => {
    expect(ERP_SCOPES).toContain('erp.books.read');
    expect(V1_SCOPE_AR['erp.books.read']).toMatch(/[؀-ۿ]/);
    const holds = (...keys: string[]) => ({ id: 'u', companyId: 'c1', role: 'AGENT', permissions: keys.map((key) => ({ key, scope: 'ALL_COMPANY' })) }) as unknown as SessionUser;
    expect(keyScopeLacks(holds(), 'erp.books.read')).toBe('orders.view');
  });

  it.each([['books', '/api/v1/erp/books', getBooks], ['movements', '/api/v1/erp/books/movements?wallet_id=w1', getMovements]] as const)(
    '%s: the key the ERP holds today (erp.read + erp.write) is 403 and nothing is read; no key is 401; a country-bound key is 403',
    async (_n, path, GET) => {
      h.db.systemToken.findUnique.mockResolvedValue(tokenRow(['erp.read', 'erp.write']));
      const r = await GET(call(path));
      expect(r.status).toBe(403);
      expect((await r.json()).error.code).toBe('SCOPE_MISSING');
      expect(h.db.wallet.findMany).not.toHaveBeenCalled();
      expect(h.db.wallet.findFirst).not.toHaveBeenCalled();
      expect((await GET(new Request(`https://oms.test${path}`))).status).toBe(401);
      h.db.systemToken.findUnique.mockResolvedValue(tokenRow(ERP_SCOPES, { countryId: 'ctry-a' }));
      expect((await GET(call(path))).status).toBe(403);
    }
  );
});

// ───────────────────────────── 2 · the wallets ─────────────────────────────

describe('GET /api/v1/erp/books', () => {
  it('answers the contract with each wallet’s balance as `walletBalance` gave it', async () => {
    const body = await (await getBooks(call('/api/v1/erp/books'))).json();
    expect(check('books.response', body)).toEqual([]);
    expect(check('books.response', { ...body, data: { ...body.data, wallets: [{ id: 'x', balance: 5 }] } }).length).toBeGreaterThan(0);
    expect(body.data.wallets[0]).toEqual({ id: 'w1', name: 'صندوق', currency: 'XAA', store_id: 'store-a1', is_active: true, opening: '100.000', in: '60.500', out: '20.000', balance: '140.500', movements: 3 });
    expect(body.data.wallets[1]).toMatchObject({ currency: 'USDT', store_id: null, is_active: false, balance: '0.000' });
    expect(customerKeysIn(body)).toEqual([]);
  });

  it('asks only for the key’s company, and only its real stores', async () => {
    h.db.systemToken.findUnique.mockResolvedValue(tokenRow(ERP_SCOPES, { companyId: 'c-other' }));
    await getBooks(call('/api/v1/erp/books'));
    expect(h.db.store.findMany.mock.calls[0][0].where).toEqual({ companyId: 'c-other', isTest: false });
    expect(h.db.wallet.findMany.mock.calls[0][0].where).toEqual({ companyId: 'c-other' });
  });
});

// ───────────────────────────── 3 · one store ─────────────────────────────

describe('GET /api/v1/erp/books?store_id=', () => {
  const read = async () => (await readStoreBooks('c1', 'store-a1', NOW))!;

  it('answers the contract', async () => {
    const body = await (await getBooks(call('/api/v1/erp/books?store_id=store-a1'))).json();
    expect(check('books-store.response', body)).toEqual([]);
    expect(check('books-store.response', { ...body, data: { ...body.data, profit: { net: -70 } } }).length).toBeGreaterThan(0);
    expect(customerKeysIn(body)).toEqual([]);
  });

  it('passes the profit screen’s figures through, whole and per month, up to the month of an expense dated later', async () => {
    const { data } = await read();
    expect(data.since).toBe('2026-10-28');
    expect(data.profit).toEqual({ revenue: '3000.000', goods_cost: '900.000', shipping: '150.000', commissions: '60.000', expenses: '2100.000', net: '-210.000' });
    expect((data.months as { month: string }[]).map((m) => m.month)).toEqual(['2026-10', '2026-11', '2026-12', '2027-01']);
    expect((data.months as unknown[])[0]).toEqual({ month: '2026-10', delivered: 2, revenue: '1000.000', goods_cost: '300.000', shipping: '50.000', commissions: '20.000', expenses: '700.000', net: '-70.000' });
    // the whole with no window, then each month with its own; always from the store's own start
    expect(h.profitToDate.mock.calls[0][1]).toBeNull();
    expect(h.profitToDate.mock.calls.slice(1).every((c) => c[1] && c[2].epoch.day === '2026-10-28')).toBe(true);
    expect(h.profitToDate).toHaveBeenCalledTimes(5);
  });

  it('groups the live expenses by type, biggest first', async () => {
    const { data } = await read();
    expect((data.expense_types as { code: string; amount: string; count: number }[]).map((t) => [t.code, t.amount, t.count])).toEqual([['MARKETING', '660.000', 2], ['OTHER', '40.000', 1]]);
  });

  it('carries the partners’ statement; when the shares cannot be cut the entitlement is null, never zero', async () => {
    expect((await read()).data.partners).toEqual({
      split: true, uncounted: 1, rows: [{ id: 'pt-1', name: 'شريك', share_percent: '60.00', is_active: true, draws: '90.000', entitlement: '0.000', balance: '-90.000' }],
    });
    h.partnerStatement.mockResolvedValue({ state: 'SHARES_NOT_100', uncounted: 0, lines: [{ id: 'pt-1', name: 'شريك', sharePercent: 60, isActive: true, entitlement: null, draws: 90, balance: null, broken: null }] });
    const { data } = await read();
    expect(data.partners).toMatchObject({ split: false, rows: [{ entitlement: null, balance: null }] });
  });

  it('the goods: what the buckets hold at the unit cost; a product with nothing is left out', async () => {
    const { data } = await read();
    expect(data.goods).toMatchObject({ pieces_in_warehouse: 110, pieces_on_road: 14, value_in_warehouse: '237.500', value_on_road: '35.000' });
    expect((data.goods.rows as { product_id: string }[]).map((g) => g.product_id)).toEqual(['p1', 'p2']);
    expect(data.goods.rows[1]).toMatchObject({ sku: null, erp_item_id: null, in_warehouse: 30, reserved: 0, on_road: 0, cost: '1.2500' });
  });

  it('a store with no start of its own shows the last twelve months at most and says «since» is null', async () => {
    h.profitEpoch.mockResolvedValue(null);
    h.profitToDate.mockResolvedValue({ summary: summary(1), deliveredOrders: [], expenses: [], liveExpenses: [] });
    const { data } = await read();
    expect(data.since).toBeNull();
    expect(data.months).toHaveLength(12);
    expect((data.months as { month: string }[])[11].month).toBe('2026-12');
  });

  it('a store of another company, or a bench store, is 404 and nothing of it is read; a broken id is 400', async () => {
    h.db.store.findFirst.mockResolvedValue(null);
    expect((await getBooks(call('/api/v1/erp/books?store_id=other'))).status).toBe(404);
    expect(h.db.store.findFirst.mock.calls[0][0].where).toEqual({ id: 'other', companyId: 'c1', isTest: false });
    expect(h.profitToDate).not.toHaveBeenCalled();
    expect((await getBooks(call('/api/v1/erp/books?store_id='))).status).toBe(400);
    expect((await getBooks(call(`/api/v1/erp/books?store_id=${'x'.repeat(81)}`))).status).toBe(400);
  });
});

describe('monthsBetween', () => {
  it('runs across a year end, keeps the newest, and is empty when the end is before the start', () => {
    expect(monthsBetween('2026-11-30', '2027-02-01')).toEqual(['2026-11', '2026-12', '2027-01', '2027-02']);
    expect(monthsBetween('2024-01-01', '2026-03-09')).toHaveLength(12);
    expect(monthsBetween('2024-01-01', '2026-03-09')[0]).toBe('2025-04');
    expect(monthsBetween('2026-05-01', '2026-04-30')).toEqual([]);
  });
});

// ───────────────────────────── 4 · the movements ─────────────────────────────

describe('GET /api/v1/erp/books/movements', () => {
  const path = '/api/v1/erp/books/movements?wallet_id=w1';

  it('answers the contract, marks what was reversed, and never asks for the party or the note', async () => {
    h.db.walletMovement.findMany
      .mockResolvedValueOnce([
        movement('m3', { category: 'REVERSAL', reversalOfId: 'm2' }),
        movement('m2', { direction: 'OUT', category: 'EXPENSE', occurredAt: new Date('2026-11-20T10:00:00Z') }),
        movement('m1', { category: 'SOMETHING_NEW' }),
      ])
      .mockResolvedValueOnce([{ reversalOfId: 'm2' }]);
    const body = await (await getMovements(call(path))).json();
    expect(check('books-movements.response', body)).toEqual([]);
    expect(body.data.movements.map((m: { id: string; reversed: boolean; is_reversal: boolean }) => [m.id, m.reversed, m.is_reversal])).toEqual([['m3', false, true], ['m2', true, false], ['m1', false, false]]);
    expect(body.data.movements[1]).toMatchObject({ direction: 'OUT', amount: '10.500', at: '2026-11-20T10:00:00.000Z', recorded_at: '2026-12-01T10:00:00.000Z' });
    expect(body.data.movements[2].label).toMatch(/[؀-ۿ]/); // a kind this list does not name still gets an Arabic word
    const select = h.db.walletMovement.findMany.mock.calls[0][0].select;
    expect(Object.keys(select).sort()).toEqual(['amount', 'category', 'createdAt', 'direction', 'id', 'occurredAt', 'reversalOfId']);
    expect(h.db.walletMovement.findMany.mock.calls.every((c) => c[0].where.companyId === 'c1')).toBe(true);
  });

  it('pages: one more than asked is read to know whether there is a next page', async () => {
    h.db.walletMovement.findMany.mockResolvedValueOnce([movement('m5'), movement('m4'), movement('m3')]).mockResolvedValueOnce([]);
    const { data } = await (await getMovements(call(`${path}&limit=2&after=m6`))).json();
    expect(data.movements.map((m: { id: string }) => m.id)).toEqual(['m5', 'm4']);
    expect(data.next_after).toBe('m4');
    expect(h.db.walletMovement.findMany.mock.calls[0][0]).toMatchObject({ take: 3, cursor: { id: 'm6' }, skip: 1, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }] });
  });

  it('no wallet named is 400, another company’s wallet is 404, a cursor of another wallet is 400', async () => {
    expect((await getMovements(call('/api/v1/erp/books/movements'))).status).toBe(400);
    h.db.walletMovement.findFirst.mockResolvedValue(null);
    expect((await getMovements(call(`${path}&after=elsewhere`))).status).toBe(400);
    expect(h.db.walletMovement.findFirst.mock.calls[0][0].where).toEqual({ id: 'elsewhere', walletId: 'w1', companyId: 'c1' });
    h.db.wallet.findFirst.mockResolvedValue(null);
    expect((await getMovements(call(path))).status).toBe(404);
    expect(h.db.walletMovement.findMany).not.toHaveBeenCalled();
  });
});

describe('the contract’s examples', () => {
  it.each(['books.response', 'books-store.response', 'books-movements.response'])('%s passes its own schema', (name) => {
    expect(check(name, json(`examples/${name}.json`))).toEqual([]);
  });
});
