/**
 * THE FIVE WRITE DOORS OF `oms-erp.v1` ON A REAL POSTGRESQL (step S25) — `stock/apply`, `mirror`, `warehouse-links`, `product-links`, `reference-costs`.
 *
 * Database tests run only against a scratch PostgreSQL: `BASELINE_TEST_DATABASE_URL` (what the kit's `verify-on-postgres` job sets) or
 * `ERP_OUTBOX_TEST_DATABASE_URL`, a URL on localhost whose database name starts with `scratch_`, migrations applied. Without one they are skipped (the doors without a
 * database are proved in `src/lib/erp/the-erp-write-doors.test.ts`). The key check is stood in for here (scope, rate and binding are proved there); everything else is
 * the real route, the real idempotency table and the real writers.
 *
 * What no mock can prove, and this does:
 *   · a replayed call answers the stored body and writes nothing (one event, not two);
 *   · ISSUE above `available` is 409, no row changed, and the SAME key sent again after the goods came applies;
 *   · three ops whose third fails change nothing, and leave no zero row behind;
 *   · a mirror that leaves a wallet out does not delete it; a refused mirror writes none of its rows; a currency is never changed;
 *   · the store's warehouse list is replaced without deleting a row; the links and the cost land where the order system reads them;
 *   · the cost goes through the products screen's writer: one audit row, none for the same figure again.
 */
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { PrismaClient } from '@prisma/client';

const who = vi.hoisted(() => ({ companyId: '' }));
const URL_ = process.env.BASELINE_TEST_DATABASE_URL || process.env.ERP_OUTBOX_TEST_DATABASE_URL;
const scratch = (() => {
  if (!URL_) return false;
  const u = new URL(URL_);
  return ['localhost', '127.0.0.1'].includes(u.hostname) && decodeURIComponent(u.pathname.slice(1)).startsWith('scratch_');
})();
if (URL_ && !scratch) throw new Error('the test database must be on localhost with a name starting scratch_');

vi.mock('@/lib/db', async () => {
  const { PrismaClient: P } = await import('@prisma/client');
  return { db: new P({ datasourceUrl: process.env.BASELINE_TEST_DATABASE_URL || process.env.ERP_OUTBOX_TEST_DATABASE_URL }) };
});
vi.mock('@/lib/v1/system-token', async (orig) => ({
  ...(await orig<typeof import('@/lib/v1/system-token')>()),
  requireSystemToken: async () => ({ tokenId: 't', companyId: who.companyId, system: 'erp', scopes: ['erp.write'], countryId: null, storeId: null }),
}));

import { POST as stockApply } from '../../src/app/api/v1/erp/stock/apply/route';
import { PUT as mirror } from '../../src/app/api/v1/erp/mirror/route';
import { PUT as warehouseLinks } from '../../src/app/api/v1/erp/warehouse-links/route';
import { PUT as productLinks } from '../../src/app/api/v1/erp/product-links/route';
import { PUT as referenceCosts } from '../../src/app/api/v1/erp/reference-costs/route';

describe.skipIf(!scratch)('on a scratch PostgreSQL', () => {
  const db = new PrismaClient({ datasourceUrl: URL_ });
  const tag = randomUUID().slice(0, 8);
  const id = {} as Record<string, string>;
  let n = 0;
  const send = async (h: (r: Request) => Promise<Response>, path: string, method: string, body: unknown, key = `k-${tag}-${++n}`) => {
    const r = await h(new Request(`https://oms.test/api/v1/erp/${path}`, { method, headers: { 'content-type': 'application/json', 'idempotency-key': key, authorization: 'Bearer x' }, body: JSON.stringify(body) }));
    return { status: r.status, body: await r.json(), key };
  };
  const apply = (ops: unknown[], key?: string) => send(stockApply, 'stock/apply', 'POST', { ops }, key);
  const op = (o: string, item: string, qty: number, w = id.W1, v = '') => ({ op: o, warehouse_id: w, item_key: item, variant_key: v, qty, doc: { type: 'PURCHASE', id: 'd1', number: 'B-1' } });
  const row = (item: string, w = id.W1, v = '') => db.stockCounter.findUnique({ where: { companyId_warehouseId_itemKey_variantKey: { companyId: id.company, warehouseId: w, itemKey: item, variantKey: v } } });
  const events = (item: string) => db.stockCounterEvent.count({ where: { companyId: id.company, itemKey: item } });

  beforeAll(async () => {
    const company = await db.company.create({ data: { name: `S25-${tag}` } });
    id.company = who.companyId = company.id;
    const country = await db.country.create({ data: { companyId: company.id, code: 'ZA', name: 'بلد اختبار', currencyCode: 'XAA', minorUnit: 3 } });
    id.country = country.id;
    const other = await db.country.create({ data: { companyId: company.id, code: 'ZB', name: 'بلد آخر', currencyCode: 'XBB', minorUnit: 0 } });
    id.other = other.id;
    id.store = (await db.store.create({ data: { companyId: company.id, countryId: country.id, name: `متجر ${tag}`, slug: `s25-${tag}` } })).id;
    id.W1 = (await db.warehouse.create({ data: { companyId: company.id, countryId: country.id, name: `مخزن أ ${tag}` } })).id;
    id.W2 = (await db.warehouse.create({ data: { companyId: company.id, countryId: country.id, name: `مخزن ب ${tag}` } })).id;
    id.WX = (await db.warehouse.create({ data: { companyId: company.id, countryId: other.id, name: `مخزن بلد آخر ${tag}` } })).id;
    id.P = (await db.product.create({ data: { companyId: company.id, storeId: id.store, name: 'منتج', sku: `S25-${tag}`, basePrice: 20, status: 'ACTIVE' } })).id;
    id.V = (await db.productVariant.create({ data: { companyId: company.id, productId: id.P, optionValues: '["a"]', label: 'أ' } })).id;
    id.P2 = (await db.product.create({ data: { companyId: company.id, storeId: id.store, name: 'منتج ٢', sku: `S25B-${tag}`, basePrice: 20, status: 'ACTIVE' } })).id;
  });
  afterAll(() => db.$disconnect());

  describe('stock/apply', () => {
    it('RECEIPT raises available; the same call again answers the stored body and writes no second event', async () => {
      const a = await apply([op('RECEIPT', `i-a-${tag}`, 10)]);
      expect(a.status).toBe(200);
      expect(a.body.applied[0]).toMatchObject({ warehouse_id: id.W1, item_key: `i-a-${tag}`, available: 10, reserved: 0, shipped: 0 });
      const again = await apply([op('RECEIPT', `i-a-${tag}`, 10)], a.key);
      expect(again.status).toBe(200);
      expect(again.body).toEqual(a.body);
      expect((await row(`i-a-${tag}`))?.available).toBe(10);
      expect(await events(`i-a-${tag}`)).toBe(1);
    });

    it('the same key with another body is 409 and writes nothing', async () => {
      const a = await apply([op('RECEIPT', `i-b-${tag}`, 3)]);
      const b = await apply([op('RECEIPT', `i-b-${tag}`, 4)], a.key);
      expect(b.status).toBe(409);
      expect(b.body.error.code).toBe('IDEMPOTENCY_CONFLICT');
      expect((await row(`i-b-${tag}`))?.available).toBe(3);
    });

    it('ISSUE above available is 409 with the figure and changes nothing; the same key after the goods came applies', async () => {
      const item = `i-c-${tag}`;
      await apply([op('RECEIPT', item, 2)]);
      const issue = await apply([op('ISSUE', item, 5)]);
      expect(issue.status).toBe(409);
      expect(issue.body).toMatchObject({ code: 'NOT_ENOUGH_AVAILABLE', rows: [{ warehouse_id: id.W1, item_key: item, available: 2 }] });
      expect((await row(item))?.available).toBe(2);
      expect(await events(item)).toBe(1);
      await apply([op('RECEIPT', item, 10)]);
      const retry = await apply([op('ISSUE', item, 5)], issue.key);
      expect(retry.status).toBe(200);
      expect(retry.body.applied[0].available).toBe(7);
    });

    it('three ops where the third fails change nothing, and leave no zero row behind', async () => {
      const [x, y, z] = [`i-x-${tag}`, `i-y-${tag}`, `i-z-${tag}`];
      const r = await apply([op('RECEIPT', x, 5), op('RECEIPT', y, 5), op('ISSUE', z, 1)]);
      expect(r.status).toBe(409);
      expect(await row(x)).toBeNull();
      expect(await row(y)).toBeNull();
      expect(await row(z)).toBeNull();
      expect(await db.stockCounterEvent.count({ where: { companyId: id.company, itemKey: { in: [x, y, z] } } })).toBe(0);
    });

    it('a CORRECT of minus one lowers by one; a warehouse the company does not have is 422 and burns no key', async () => {
      const item = `i-d-${tag}`;
      await apply([op('RECEIPT', item, 4)]);
      expect((await apply([op('CORRECT', item, -1)])).body.applied[0].available).toBe(3);
      const bad = await apply([op('RECEIPT', item, 1, 'no-such-warehouse')]);
      expect(bad.status).toBe(422);
      const fixed = await apply([op('RECEIPT', item, 1)], bad.key);
      expect(fixed.status).toBe(200); // the refused call gave its key back, so the corrected call may use it
      expect(fixed.body.applied[0].available).toBe(4);
    });

    it('writes no outbox row (the ERP’s own ops are not announced back) and touches no order', async () => {
      expect(await db.erpOutbox.count({ where: { companyId: id.company } })).toBe(0);
      expect(await db.order.count({ where: { companyId: id.company } })).toBe(0);
    });

    it('the ERP’s source is stored as ERP, whatever the body says', async () => {
      const item = `i-e-${tag}`;
      await apply([op('RECEIPT', item, 1)]);
      expect((await db.stockCounterEvent.findFirst({ where: { companyId: id.company, itemKey: item } }))?.source).toBe('ERP');
    });
  });

  describe('mirror', () => {
    const body = (over: Record<string, unknown> = {}) => ({
      countries: [{ id: `mc-${tag}`, code: 'ZM', name: 'بلد مرايا', currency: 'XMM', minor_unit: 2, timezone: 'UTC', is_active: true }],
      warehouses: [{ id: `mw-${tag}`, country_id: `mc-${tag}`, name: `مخزن مرايا ${tag}`, is_active: true }],
      wallets: [
        { id: `wa-${tag}`, name: 'محفظة أ', currency: 'XMM', kind: 'CASH', country_id: `mc-${tag}`, store_ids: [id.store], is_active: true },
        { id: `wb-${tag}`, name: 'محفظة ب', currency: 'XMM', kind: 'BANK', country_id: null, store_ids: [], is_active: true },
      ],
      expense_types: [{ id: `et-${tag}`, name: 'إيجار', group: 'المكان', is_active: true }],
      ...over,
    });

    it('creates a country, a warehouse, wallets and an expense type, stamps the rows and answers {ok:true}', async () => {
      const r = await send(mirror, 'mirror', 'PUT', body());
      expect(r).toMatchObject({ status: 200, body: { ok: true } });
      expect((await db.country.findUnique({ where: { id: `mc-${tag}` } }))).toMatchObject({ companyId: id.company, currencyCode: 'XMM', minorUnit: 2 });
      expect((await db.country.findUnique({ where: { id: `mc-${tag}` } }))?.erpManagedAt).not.toBeNull();
      expect((await db.warehouse.findUnique({ where: { id: `mw-${tag}` } }))?.erpManagedAt).not.toBeNull();
      expect(await db.erpWallet.count({ where: { companyId: id.company } })).toBe(2);
      expect(await db.erpWalletStore.count({ where: { companyId: id.company, walletRef: `wa-${tag}` } })).toBe(1);
      expect(await db.erpExpenseType.count({ where: { companyId: id.company } })).toBe(1);
    });

    it('a call that leaves a wallet out does not delete it; a wallet it names has exactly the stores it names; a stopped wallet arrives as inactive', async () => {
      await send(mirror, 'mirror', 'PUT', { wallets: [{ id: `wa-${tag}`, name: 'محفظة أ', currency: 'XMM', kind: 'CASH', country_id: null, store_ids: [], is_active: false }] });
      expect(await db.erpWallet.count({ where: { companyId: id.company } })).toBe(2);
      expect((await db.erpWallet.findUnique({ where: { companyId_id: { companyId: id.company, id: `wa-${tag}` } } }))?.isActive).toBe(false);
      expect(await db.erpWalletStore.count({ where: { companyId: id.company, walletRef: `wa-${tag}` } })).toBe(0);
    });

    it('the same mirror again writes nothing and locks nothing: no row changes, no audit row (a nightly full mirror costs reads only)', async () => {
      const snap = async () => JSON.stringify([
        await db.country.findUnique({ where: { id: `mc-${tag}` } }),
        await db.warehouse.findUnique({ where: { id: `mw-${tag}` } }),
        await db.erpWallet.findMany({ where: { companyId: id.company }, orderBy: { id: 'asc' } }),
        await db.erpExpenseType.findMany({ where: { companyId: id.company } }),
      ]);
      const audits = () => db.auditLog.count({ where: { companyId: id.company, action: 'ERP_MIRROR_CHANGED' } });
      const first = await send(mirror, 'mirror', 'PUT', body({ wallets: undefined }));
      expect(first.status).toBe(200);
      const [before, auditsBefore] = [await snap(), await audits()];
      expect((await send(mirror, 'mirror', 'PUT', body({ wallets: undefined }))).status).toBe(200);
      expect(await snap()).toBe(before);
      expect(await audits()).toBe(auditsBefore);
    });

    it('a rename and a stop leave one audit row each, before and after; a lower-case code is the same code', async () => {
      const audits = () => db.auditLog.count({ where: { companyId: id.company, action: 'ERP_MIRROR_CHANGED', entityId: `mw-${tag}` } });
      const was = await audits();
      const r = await send(mirror, 'mirror', 'PUT', body({ countries: [{ id: `mc-${tag}`, code: 'zm', name: 'بلد مرايا', currency: 'XMM', minor_unit: 2, timezone: 'UTC', is_active: true }], warehouses: [{ id: `mw-${tag}`, country_id: `mc-${tag}`, name: `مخزن مرايا ${tag}`, is_active: false }], wallets: undefined }));
      expect(r.status).toBe(200);
      expect(await audits()).toBe(was + 1);
      expect((await db.warehouse.findUnique({ where: { id: `mw-${tag}` } }))?.isActive).toBe(false);
      expect(await db.country.count({ where: { companyId: id.company, code: 'ZM' } })).toBe(1);
    });

    it('a country’s time zone and a wallet’s currency are never changed; a wallet’s currency must be its country’s', async () => {
      const tz = await send(mirror, 'mirror', 'PUT', { countries: [{ id: `mc-${tag}`, code: 'ZM', name: 'بلد مرايا', currency: 'XMM', minor_unit: 2, timezone: 'Asia/Amman', is_active: true }] });
      expect(tz.status).toBe(422);
      const cur = await send(mirror, 'mirror', 'PUT', { wallets: [{ id: `wb-${tag}`, name: 'محفظة ب', currency: 'XNN', kind: 'BANK', country_id: null, store_ids: [], is_active: true }] });
      expect(cur.status).toBe(422);
      const wrong = await send(mirror, 'mirror', 'PUT', { wallets: [{ id: `wc-${tag}`, name: 'محفظة ج', currency: 'XNN', kind: 'CASH', country_id: `mc-${tag}`, store_ids: [], is_active: true }] });
      expect(wrong.status).toBe(422);
      expect(await db.erpWallet.findUnique({ where: { companyId_id: { companyId: id.company, id: `wc-${tag}` } } })).toBeNull();
    });

    it('the order system’s own warehouse is adopted by id: renamed, stamped, never moved to another country', async () => {
      const r = await send(mirror, 'mirror', 'PUT', { warehouses: [{ id: id.W2, country_id: id.country, name: `مخزن ب جديد ${tag}`, is_active: true }] });
      expect(r.status).toBe(200);
      expect(await db.warehouse.findUnique({ where: { id: id.W2 } })).toMatchObject({ name: `مخزن ب جديد ${tag}` });
      const moved = await send(mirror, 'mirror', 'PUT', { warehouses: [{ id: id.W2, country_id: id.other, name: `مخزن ب جديد ${tag}`, is_active: true }] });
      expect(moved.status).toBe(422);
    });

    it('a refused mirror writes none of its rows; a country’s currency or decimals are never changed', async () => {
      const r = await send(mirror, 'mirror', 'PUT', {
        warehouses: [{ id: `mw2-${tag}`, country_id: id.country, name: `لن يُكتب ${tag}`, is_active: true }],
        countries: [{ id: id.country, code: 'ZA', name: 'بلد اختبار', currency: 'XAB', minor_unit: 3, timezone: 'UTC', is_active: true }],
      });
      expect(r.status).toBe(422);
      expect(await db.warehouse.findUnique({ where: { id: `mw2-${tag}` } })).toBeNull();
      expect((await db.country.findUnique({ where: { id: id.country } }))?.currencyCode).toBe('XAA');
    });

    it('a row whose id belongs to another company is refused, and so is a wallet naming a store the company does not have', async () => {
      const foreign = await db.company.create({ data: { name: `S25-other-${tag}` } });
      const fc = await db.country.create({ data: { companyId: foreign.id, code: 'ZF', name: 'غريب', currencyCode: 'XFF' } });
      expect((await send(mirror, 'mirror', 'PUT', { countries: [{ id: fc.id, code: 'ZF', name: 'غريب', currency: 'XFF', minor_unit: 2, timezone: 'UTC', is_active: true }] })).status).toBe(422);
      expect((await send(mirror, 'mirror', 'PUT', { wallets: [{ id: 'w-x', name: 'x', currency: 'XAA', kind: 'CASH', country_id: null, store_ids: ['no-such-store'], is_active: true }] })).status).toBe(422);
      expect((await db.country.findUnique({ where: { id: fc.id } }))?.companyId).toBe(foreign.id);
    });
  });

  describe('warehouse-links', () => {
    const links = (l: unknown[]) => send(warehouseLinks, 'warehouse-links', 'PUT', { store_id: id.store, links: l });
    const rows = () => db.storeWarehouseLink.findMany({ where: { companyId: id.company, storeId: id.store }, orderBy: [{ priority: 'asc' }, { isActive: 'desc' }] });

    it('sets the list; a second call replaces it — the warehouse it leaves out is kept as an inactive row, never deleted', async () => {
      expect((await links([{ warehouse_id: id.W1, priority: 1, is_active: true }, { warehouse_id: id.W2, priority: 2, is_active: true }])).status).toBe(200);
      expect((await rows()).map((r) => [r.warehouseId, r.priority, r.isActive])).toEqual([[id.W1, 1, true], [id.W2, 2, true]]);
      expect((await links([{ warehouse_id: id.W2, priority: 1, is_active: true }])).status).toBe(200);
      expect((await rows()).map((r) => [r.warehouseId, r.priority, r.isActive])).toEqual([[id.W2, 1, true], [id.W1, 1, false]]);
    });

    it('two active warehouses with one priority, a warehouse of another country, a warehouse named twice, an unknown store: all refused, nothing changed', async () => {
      const before = JSON.stringify(await rows());
      expect((await links([{ warehouse_id: id.W1, priority: 1, is_active: true }, { warehouse_id: id.W2, priority: 1, is_active: true }])).status).toBe(422);
      expect((await links([{ warehouse_id: id.WX, priority: 1, is_active: true }])).status).toBe(422);
      expect((await links([{ warehouse_id: id.W1, priority: 1, is_active: true }, { warehouse_id: id.W1, priority: 2, is_active: false }])).status).toBe(422);
      expect((await send(warehouseLinks, 'warehouse-links', 'PUT', { store_id: 'no-store', links: [] })).status).toBe(404);
      expect(JSON.stringify(await rows())).toBe(before);
    });
  });

  describe('product-links', () => {
    it('sets the item and the variant; again changes nothing; moving a set link is audited; a variant of another product is refused', async () => {
      const set = (item: string, v = `ev-${tag}`) => send(productLinks, 'product-links', 'PUT', { links: [{ product_id: id.P, erp_item_id: item, variants: [{ variant_id: id.V, erp_variant_id: v }] }] });
      expect((await set(`item-${tag}`)).status).toBe(200);
      expect((await db.product.findUnique({ where: { id: id.P } }))?.erpItemId).toBe(`item-${tag}`);
      expect((await db.productVariant.findUnique({ where: { id: id.V } }))?.erpVariantId).toBe(`ev-${tag}`);
      const audits = () => db.auditLog.count({ where: { companyId: id.company, action: 'ERP_LINK_MOVED' } });
      expect(await audits()).toBe(0);
      expect((await set(`item2-${tag}`)).status).toBe(200);
      expect(await audits()).toBe(1);
      const tooMany = await send(productLinks, 'product-links', 'PUT', { links: Array.from({ length: 16 }, (_, i) => ({ product_id: `p-${i}`, erp_item_id: 'i', variants: Array.from({ length: 200 }, (_, j) => ({ variant_id: `v-${i}-${j}`, erp_variant_id: 'e' })) })) });
      expect(tooMany.status).toBe(422);
      const wrong = await send(productLinks, 'product-links', 'PUT', { links: [{ product_id: id.P2, erp_item_id: 'z', variants: [{ variant_id: id.V, erp_variant_id: 'q' }] }] });
      expect(wrong.status).toBe(422);
      expect((await db.product.findUnique({ where: { id: id.P2 } }))?.erpItemId).toBeNull();
    });
  });

  describe('reference-costs', () => {
    const cost = (items: unknown[]) => send(referenceCosts, 'reference-costs', 'PUT', { items });
    const audits = () => db.auditLog.count({ where: { companyId: id.company, action: 'PRODUCT_FIXED_COST_SET' } });

    it('writes the figure through the products screen’s writer (four decimals, one audit row, via erp); the same figure again writes none', async () => {
      expect((await cost([{ product_id: id.P, amount: '3.25049', currency: 'XAA' }])).status).toBe(200);
      expect((await db.productFixedCost.findUnique({ where: { productId: id.P } }))?.amount).toBe(3.2505);
      expect(await audits()).toBe(1);
      const row = await db.auditLog.findFirst({ where: { companyId: id.company, action: 'PRODUCT_FIXED_COST_SET' } });
      expect(JSON.parse(row!.newData!)).toMatchObject({ fixedCost: 3.2505, via: 'erp' });
      expect(row?.userId).toBeNull();
      expect((await cost([{ product_id: id.P, amount: '3.2505', currency: 'XAA' }])).status).toBe(200);
      expect(await audits()).toBe(1);
    });

    it('zero is a figure; a wrong currency refuses the whole call, the first valid item too', async () => {
      expect((await cost([{ product_id: id.P2, amount: '0', currency: 'XAA' }])).status).toBe(200);
      expect((await db.productFixedCost.findUnique({ where: { productId: id.P2 } }))?.amount).toBe(0);
      const r = await cost([{ product_id: id.P, amount: '9', currency: 'XAA' }, { product_id: id.P2, amount: '9', currency: 'XBB' }]);
      expect(r.status).toBe(422);
      expect((await db.productFixedCost.findUnique({ where: { productId: id.P } }))?.amount).toBe(3.2505);
    });
  });
});
