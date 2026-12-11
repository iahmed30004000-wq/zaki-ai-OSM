/**
 * THE BACKFILL AND THE COMPARE OF THE STOCK COUNTERS (step S24).
 *
 *   · Pure — run in CI with the rest: `planBackfill` turns facts into counter rows and problems; `stepsFor` turns a row into RECEIPT → RESERVE → SHIP and the reducer
 *     proves the three steps land exactly on the row (random figures); the two scripts' sources are scanned for what they must never do.
 *   · Database — only against a scratch PostgreSQL (`BASELINE_TEST_DATABASE_URL`, the kit's job; or `ERP_OUTBOX_TEST_DATABASE_URL` locally), skipped otherwise.
 *     A fixture store with two warehouses, an old-stock home, batches (placed and not), three orders (on the shelf, with the courier, naming no warehouse), a
 *     product with variants: the plan equals the figures `figureOf` gives, the apply writes exactly it, `compare-counters` says zero, a second run writes nothing,
 *     a row moved by hand is shown, and the run touched no order, no batch and no outbox.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PrismaClient } from '@prisma/client';
import { applyBackfill, diffAgainstCounters, planBackfill, readBackfillFacts, stepsFor, type Holds, type ProductFacts, type StoreFacts, type VariantFacts } from '../../src/lib/erp/backfill';
import { describeDifference, describePlan } from '../../src/lib/erp/backfill-report';
import { applyCounterOp } from '../../src/lib/stock-counter';
import { replay } from '../../src/lib/stock-counter-core';
import { figureOf } from '../../src/lib/warehouse-figures';

const none = (): Holds => ({ onShelf: {}, offShelf: {} });
const product = (over: Partial<ProductFacts> = {}): ProductFacts => ({
  productId: 'p1', name: 'منتج', erpItemId: 'item-1', onHand: {}, unplaced: 0, inTransit: 0, pending: {}, held: none(), heldWithoutVariant: 0, variants: [], ...over,
});
const variant = (over: Partial<VariantFacts> = {}): VariantFacts => ({ variantId: 'v1', label: 'أزرق', erpVariantId: 'ev-1', onHand: {}, unplaced: 0, inTransit: 0, held: none(), ...over });
const store = (products: ProductFacts[], over: Partial<StoreFacts> = {}): StoreFacts => ({ storeId: 's1', name: 'متجر', isTest: false, placed: true, home: 'W1', products, ...over });

describe('planBackfill — one row per warehouse × item × variant', () => {
  it('available = on hand − what orders hold − what is pending; reserved and shipped split by whether the order left the shelf', () => {
    const plan = planBackfill([store([product({ onHand: { W1: 10 }, pending: { W1: 1 }, held: { onShelf: { W1: 2 }, offShelf: { W1: 3 } } })])]);
    expect(plan.rows).toEqual([{ warehouseId: 'W1', itemKey: 'item-1', variantKey: '', available: 4, reserved: 2, shipped: 3, from: ['s1/p1'] }]);
    expect(plan.problems).toEqual([]);
    expect(plan.notes).toEqual([expect.objectContaining({ code: 'PENDING_CARVED_OUT', units: 1 })]);
  });

  it('its free figure is what figureOf gives for the warehouse (the screens’ own rule)', () => {
    const plan = planBackfill([store([product({ onHand: { W1: 10 }, pending: { W1: 1 }, held: { onShelf: { W1: 2 }, offShelf: { W1: 3 } } })])]);
    expect(plan.rows[0].available).toBe(figureOf(10, { reserved: 5, pending: 1 }).free);
  });

  it('units with no place and holds naming no warehouse go to the store’s old-stock home', () => {
    const plan = planBackfill([store([product({ onHand: { W2: 5 }, unplaced: 3, held: { onShelf: { '': 1 }, offShelf: { '': 2 } } })], { home: 'W1' })]);
    expect(plan.rows).toEqual([
      { warehouseId: 'W1', itemKey: 'item-1', variantKey: '', available: 0, reserved: 1, shipped: 2, from: ['s1/p1'] },
      { warehouseId: 'W2', itemKey: 'item-1', variantKey: '', available: 5, reserved: 0, shipped: 0, from: ['s1/p1'] },
    ]);
  });

  it('with no home those units are a PROBLEM, not a guess', () => {
    const plan = planBackfill([store([product({ onHand: { W2: 5 }, unplaced: 3, held: { onShelf: { '': 1 }, offShelf: {} } })], { home: null })]);
    expect(plan.problems.map((p) => p.code).sort()).toEqual(['UNPLACED_STOCK_NO_HOME', 'UNSOURCED_HOLD_NO_HOME']);
    expect(plan.rows.map((r) => r.warehouseId)).toEqual(['W2']);
  });

  it('an oversold warehouse gets a negative available, as figureOf shows it, and no problem', () => {
    const plan = planBackfill([store([product({ onHand: { W1: 1 }, held: { onShelf: { W1: 3 }, offShelf: {} } })])]);
    expect(plan.rows[0]).toMatchObject({ available: -2, reserved: 3, shipped: 0 });
    expect(plan.problems).toEqual([]);
  });

  it('pending exits beyond what is on hand are a problem', () => {
    expect(planBackfill([store([product({ onHand: { W1: 1 }, pending: { W1: 4 } })])]).problems).toEqual([expect.objectContaining({ code: 'NEGATIVE_TOTAL', units: -3 })]);
  });

  it('a product with units or orders and no link is a problem; one with nothing at all is skipped', () => {
    const plan = planBackfill([store([product({ erpItemId: null, onHand: { W1: 2 } }), product({ productId: 'p2', erpItemId: null })])]);
    expect(plan.problems).toEqual([expect.objectContaining({ code: 'PRODUCT_NOT_LINKED', productId: 'p1' })]);
    expect(plan.rows).toEqual([]);
  });

  it('a test store is left out, and a store not placed in warehouses is a problem', () => {
    const plan = planBackfill([store([product({ onHand: { W1: 2 } })], { isTest: true }), store([product({ onHand: { W1: 2 } })], { storeId: 's2', placed: false })]);
    expect(plan.rows).toEqual([]);
    expect(plan.notes).toEqual([expect.objectContaining({ code: 'TEST_STORE_LEFT_OUT', storeId: 's1' })]);
    expect(plan.problems).toEqual([expect.objectContaining({ code: 'STORE_NOT_PLACED', storeId: 's2' })]);
  });

  it('twins and a second store drawing on one warehouse add up to one row', () => {
    const plan = planBackfill([store([product({ onHand: { W1: 4 } }), product({ productId: 'p2', onHand: { W1: 6 } })]), store([product({ productId: 'p3', onHand: { W1: 1 } })], { storeId: 's2' })]);
    expect(plan.rows).toHaveLength(1);
    expect(plan.rows[0]).toMatchObject({ available: 11, from: ['s1/p1', 's1/p2', 's2/p3'] });
  });

  it('units on the road are not counted, and the note says how many', () => {
    const plan = planBackfill([store([product({ onHand: { W1: 2 }, inTransit: 7 })])]);
    expect(plan.rows[0].available).toBe(2);
    expect(plan.notes).toEqual([expect.objectContaining({ code: 'IN_TRANSIT_NOT_COUNTED', units: 7 })]);
  });

  it('a product with variants gets one row per variant (the variant’s own count and holds), not a product row', () => {
    const plan = planBackfill([
      store([
        product({
          onHand: { W1: 10 },
          pending: { W1: 1 },
          variants: [
            variant({ onHand: { W1: 6 }, held: { onShelf: { W1: 2 }, offShelf: {} } }),
            variant({ variantId: 'v2', erpVariantId: 'ev-2', onHand: { W1: 4 }, held: { onShelf: {}, offShelf: { W1: 1 } } }),
            variant({ variantId: 'v3', erpVariantId: null }), // nothing in it: not a problem
          ],
        }),
      ]),
    ]);
    expect(plan.rows).toEqual([
      { warehouseId: 'W1', itemKey: 'item-1', variantKey: 'ev-1', available: 4, reserved: 2, shipped: 0, from: ['s1/p1/v1'] },
      { warehouseId: 'W1', itemKey: 'item-1', variantKey: 'ev-2', available: 3, reserved: 0, shipped: 1, from: ['s1/p1/v2'] },
    ]);
    expect(plan.problems).toEqual([]);
    expect(plan.notes.map((n) => n.code).sort()).toEqual(['VARIANT_PENDING_IGNORED']);
  });

  it('a variant with units and no link, and held units whose variant is unknown, are problems; a total that differs from the product’s own units is a problem (the gate must not say «zero» with units missing)', () => {
    const plan = planBackfill([store([product({ onHand: { W1: 9 }, heldWithoutVariant: 2, variants: [variant({ erpVariantId: null, onHand: { W1: 6 } })] })])]);
    expect(plan.problems.map((p) => p.code).sort()).toEqual(['VARIANT_HOLD_UNASSIGNED', 'VARIANT_NOT_LINKED', 'VARIANT_TOTAL_DIFFERS']);
  });

  it('is deterministic: the same facts give the same rows in the same order', () => {
    const facts = [store([product({ onHand: { W2: 1, W1: 2 } }), product({ productId: 'p9', erpItemId: 'item-0', onHand: { W1: 3 } })])];
    expect(planBackfill(facts)).toEqual(planBackfill(JSON.parse(JSON.stringify(facts))));
    expect(planBackfill(facts).rows.map((r) => `${r.warehouseId}/${r.itemKey}`)).toEqual(['W1/item-0', 'W1/item-1', 'W2/item-1']);
  });
});

describe('applyBackfill', () => {
  it('refuses a plan that still has problems, whoever calls it', async () => {
    const plan = planBackfill([store([product({ erpItemId: null, onHand: { W1: 2 } })])]);
    await expect(applyBackfill(null as never, 'c', 'r', plan)).rejects.toThrow(/open problem/);
  });
  it('says how many units were charged to the home because their orders name no warehouse', () => {
    const plan = planBackfill([store([product({ onHand: { W1: 5 }, held: { onShelf: { '': 2 }, offShelf: {} } })])]);
    expect(plan.notes).toEqual([expect.objectContaining({ code: 'UNSOURCED_HOLD_TO_HOME', warehouseId: 'W1', units: 2 })]);
  });
});

describe('stepsFor — a row is RECEIPT → RESERVE → SHIP', () => {
  it('names the three steps', () => {
    expect(stepsFor({ available: 4, reserved: 2, shipped: 3 })).toEqual([{ op: 'RECEIPT', qty: 9 }, { op: 'RESERVE', qty: 5 }, { op: 'SHIP', qty: 3 }]);
    expect(stepsFor({ available: -2, reserved: 3, shipped: 0 })).toEqual([{ op: 'RECEIPT', qty: 1 }, { op: 'RESERVE', qty: 3 }]);
    expect(stepsFor({ available: 5, reserved: 0, shipped: 0 })).toEqual([{ op: 'RECEIPT', qty: 5 }]);
    expect(stepsFor({ available: 0, reserved: 0, shipped: 0 })).toEqual([]);
  });

  it('lands exactly on the row, for any figures the shelves can hold (the reducer is the judge)', () => {
    let seed = 7;
    const rand = (n: number) => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) % n);
    for (let i = 0; i < 2000; i++) {
      const row = { available: rand(40) - 15, reserved: rand(12), shipped: rand(12) };
      if (row.available + row.reserved + row.shipped < 0) continue; // a negative total is a problem, not a row
      const steps = stepsFor(row).map((s) => ({ ...s, allowNegative: true }));
      const r = replay({ available: 0, reserved: 0, shipped: 0 }, steps);
      expect(r.ok).toBe(true);
      if (r.ok) expect(r.row).toEqual(row);
    }
  });
});

describe('the report wording', () => {
  it('prints the totals, every problem and the notes in Arabic, with ids and no customer', () => {
    const plan = planBackfill([store([product({ erpItemId: null, onHand: { W1: 2 }, name: 'منتج س' })])]);
    const text = describePlan(plan).join('\n');
    expect(text).toContain('مشكلة:');
    expect(text).toContain('المتجر s1');
    expect(text).toContain('منتج س');
    expect(describeDifference({ kind: 'DIFFERS', warehouseId: 'W1', itemKey: 'i', variantKey: '', plan: { available: 1, reserved: 0, shipped: 0 }, counter: { available: 2, reserved: 0, shipped: 0 } })).toContain('فرق');
  });
});

describe('what the two scripts must never do (source scan)', () => {
  const here = __dirname;
  const sources = ['backfill-counters.ts', 'compare-counters.ts'].map((f) => readFileSync(join(here, f), 'utf8')).join('\n') + readFileSync(join(here, '../../src/lib/erp/backfill.ts'), 'utf8');
  it('names no customer column', () => {
    for (const col of ['fullName', 'phone', 'rawPhone', 'address', 'customer:', 'city']) expect(sources).not.toMatch(new RegExp(`\\b${col}\\b`));
  });
  it('the compare is read-only by the database itself, and the backfill’s dry run too', () => {
    expect(readFileSync(join(here, 'compare-counters.ts'), 'utf8')).toContain('READ ONLY');
    expect(readFileSync(join(here, 'backfill-counters.ts'), 'utf8')).toContain("SET TRANSACTION READ ONLY");
  });
  it('writes nothing but through the one writer (no raw counter insert, no order, batch or product update)', () => {
    const lib = readFileSync(join(here, '../../src/lib/erp/backfill.ts'), 'utf8');
    expect(lib).not.toMatch(/\.(update|updateMany|create|createMany|delete|deleteMany|upsert)\(/);
    expect(lib).not.toMatch(/\$executeRaw/);
    expect(lib).toContain('applyCounterOp');
  });
  it('apply needs --yes and prints the database first', () => {
    const s = readFileSync(join(here, 'backfill-counters.ts'), 'utf8');
    expect(s).toContain('--apply needs --yes');
    expect(s.indexOf('قاعدة البيانات')).toBeLessThan(s.indexOf('new PrismaClient'));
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
if (scratch) process.env.DATABASE_URL = URL_;

describe.skipIf(!scratch)('on the fixture database', () => {
  const db = new PrismaClient({ datasourceUrl: URL_ });
  const tag = randomUUID().slice(0, 8);
  const id = {} as Record<string, string>;
  const run = `s24-${tag}`;

  async function makeOrder(n: string, wh: string | null, lines: { productId: string; qty: number; variantId?: string }[], over: Record<string, unknown> = {}) {
    // Stand-in values for the customer row the schema demands; the backfill never selects them (a test below scans for it).
    const customer = await db.customer.create({
      data: { companyId: id.company, storeId: id.store, fullName: `زبون-اختبار-${tag}-${n}`, phone: `7711${tag}${n}`, rawPhone: `7711${tag}${n}`, address: `عنوان-${tag}`, city: `مدينة-${tag}`, country: 'ZZ', totalOrders: 1 },
    });
    const order = await db.order.create({
      data: {
        companyId: id.company, countryId: id.country, storeId: id.store, orderNumber: `S24-${tag}-${n}`, merchantRef: `S24-${tag}-${n}`, regionId: id.region, customerId: customer.id,
        productId: lines[0].productId, quantity: lines[0].qty, sellingPrice: 20, shippingCost: 0, totalAmount: 20 * lines[0].qty, currency: 'USD', estimatedCostOfGoods: 3, source: 'Manual',
        status: 'CONFIRMED', confirmationStatus: 'CONFIRMED', shippingStatus: 'READY_FOR_SHIPPING', sourceWarehouseId: wh, ...over,
      },
    });
    for (const l of lines) {
      const item = await db.orderItem.create({ data: { companyId: id.company, orderId: order.id, productId: l.productId, productName: 'سطر', quantity: l.qty, reservedQty: l.qty, unitPrice: 20, lineTotal: 20 * l.qty } });
      if (l.variantId) await db.orderItemVariant.create({ data: { companyId: id.company, orderId: order.id, orderItemId: item.id, productId: l.productId, variantId: l.variantId, label: 'خيار', quantity: l.qty } });
    }
    return order.id;
  }

  beforeAll(async () => {
    const company = await db.company.create({ data: { name: `S24-${tag}` } });
    id.company = company.id;
    const country = await db.country.create({ data: { companyId: company.id, code: 'ZZ', name: 'بلد الاختبار', currencyCode: 'USD' } });
    id.country = country.id;
    id.region = (await db.region.create({ data: { countryId: country.id, name: 'منطقة' } })).id;
    const store = await db.store.create({ data: { companyId: company.id, countryId: country.id, name: `متجر ${tag}`, slug: `s24-${tag}` } });
    id.store = store.id;
    id.W1 = (await db.warehouse.create({ data: { companyId: company.id, countryId: country.id, name: `مخزن أ ${tag}` } })).id;
    id.W2 = (await db.warehouse.create({ data: { companyId: company.id, countryId: country.id, name: `مخزن ب ${tag}` } })).id;
    const user = await db.user.findFirst({ select: { id: true } });
    await db.warehousePlacement.create({
      data: { companyId: company.id, storeId: store.id, countedByName: 'اختبار', countedAt: new Date(), recordedById: user?.id ?? 'x', oldStockWarehouseId: id.W1, oldStockMovedAt: new Date() },
    });
    // Product A: no variants. 10 in W1, 5 in W2, 3 with no place.
    const A = await db.product.create({ data: { companyId: company.id, storeId: store.id, name: 'منتج أ', sku: `S24A-${tag}`, basePrice: 20, status: 'ACTIVE', erpItemId: `item-a-${tag}` } });
    id.A = A.id;
    const batch = (productId: string, n: number, warehouseId: string | null, label: string) =>
      db.productionBatch.create({ data: { companyId: company.id, storeId: store.id, productId, batchNumber: `S24-${label}-${tag}`, quantityProduced: n, quantityRemaining: n, costPerUnit: 3, warehouseId } });
    await batch(A.id, 10, id.W1, 'a1');
    await batch(A.id, 5, id.W2, 'a2');
    await batch(A.id, 3, null, 'a3');
    // Product B: with variants (linked): 6 + 4 in W1.
    const B = await db.product.create({ data: { companyId: company.id, storeId: store.id, name: 'منتج ب', sku: `S24B-${tag}`, basePrice: 20, status: 'ACTIVE', erpItemId: `item-b-${tag}` } });
    id.B = B.id;
    await batch(B.id, 10, id.W1, 'b1');
    for (const [k, n] of [['v1', 6], ['v2', 4]] as const) {
      const v = await db.productVariant.create({ data: { companyId: company.id, productId: B.id, optionValues: `["${k}"]`, label: k, onHand: n, erpVariantId: `ev-${k}-${tag}` } });
      id[k] = v.id;
      await db.productVariantStock.create({ data: { companyId: company.id, variantId: v.id, warehouseId: id.W1, onHand: n } });
    }
    // Orders: A on the shelf (2, W1) · A with the courier (3, W1) · A naming no warehouse (1) · B variant v1 on the shelf (2, W1)
    await makeOrder('1', id.W1, [{ productId: A.id, qty: 2 }]);
    await makeOrder('2', id.W1, [{ productId: A.id, qty: 3 }], { shippingStatus: 'SHIPPED', shippedAt: new Date() });
    await makeOrder('3', null, [{ productId: A.id, qty: 1 }]);
    await makeOrder('4', id.W1, [{ productId: B.id, qty: 2, variantId: id.v1 }]);
  });
  afterAll(() => db.$disconnect());

  const plan = async () => db.$transaction(async (tx) => planBackfill(await readBackfillFacts(tx, { companyId: id.company })));
  const rowOf = (p: Awaited<ReturnType<typeof plan>>, w: string, item: string, v = '') => p.rows.find((r) => r.warehouseId === w && r.itemKey === item && r.variantKey === v);

  it('the plan says what the screens say: A in W1 = 10 + the 3 with no place − 3 held on the shelf (2 + the one naming no warehouse) − 3 with the courier', async () => {
    const p = await plan();
    expect(p.problems).toEqual([]);
    expect(rowOf(p, id.W1, `item-a-${tag}`)).toMatchObject({ available: 7, reserved: 3, shipped: 3 });
    expect(rowOf(p, id.W2, `item-a-${tag}`)).toMatchObject({ available: 5, reserved: 0, shipped: 0 });
    // The product's own free figure for W1 (batch rows only; the 3 with no place and the unsourced one are the old-stock home's addition):
    expect(figureOf(10, { reserved: 5, pending: 0 }).free + 3 - 1).toBe(7);
    // variants: v1 6 on hand, 2 held on the shelf; v2 4 on hand
    expect(rowOf(p, id.W1, `item-b-${tag}`, `ev-v1-${tag}`)).toMatchObject({ available: 4, reserved: 2, shipped: 0 });
    expect(rowOf(p, id.W1, `item-b-${tag}`, `ev-v2-${tag}`)).toMatchObject({ available: 4, reserved: 0, shipped: 0 });
    expect(rowOf(p, id.W1, `item-b-${tag}`)).toBeUndefined(); // no product-level row for a product with variants
  });

  it('the units an ADD-ON holds on a product with variants cannot be put on a variant: a problem, not a silent surplus', async () => {
    const o = await db.order.findFirstOrThrow({ where: { orderNumber: `S24-${tag}-4` }, select: { id: true } });
    const add = await db.orderAddOn.create({ data: { companyId: id.company, orderId: o.id, productId: id.B, productName: 'إضافة', quantity: 1, price: 1, total: 1, reservedQty: 1 } });
    expect((await plan()).problems).toEqual([expect.objectContaining({ code: 'VARIANT_HOLD_UNASSIGNED', productId: id.B, units: 1 })]);
    await db.orderAddOn.delete({ where: { id: add.id } });
    expect((await plan()).problems).toEqual([]);
  });

  it('a run touches no order, no batch, no product and no outbox, and writes exactly the plan', async () => {
    await db.systemSetting.create({ data: { key: `erp.link:${id.company}`, value: '{"on":true}' } }); // even with the link ON the backfill tells the ERP nothing
    const count = async () => [await db.order.count({ where: { companyId: id.company } }), await db.orderItem.count({ where: { companyId: id.company } }), await db.productionBatch.count({ where: { companyId: id.company } }), await db.product.count({ where: { companyId: id.company } }), await db.erpOutbox.count({ where: { companyId: id.company } })];
    const batches = await db.productionBatch.findMany({ where: { companyId: id.company }, select: { id: true, quantityRemaining: true }, orderBy: { id: 'asc' } });
    const before = await count();
    const report = await db.$transaction(async (tx) => applyBackfill(tx, id.company, run, planBackfill(await readBackfillFacts(tx, { companyId: id.company }))));
    expect(report).toEqual({ written: 4, alreadyThere: 0, differing: 0 });
    expect(await count()).toEqual(before);
    expect(await db.productionBatch.findMany({ where: { companyId: id.company }, select: { id: true, quantityRemaining: true }, orderBy: { id: 'asc' } })).toEqual(batches);
    const w1 = await db.stockCounter.findUnique({ where: { companyId_warehouseId_itemKey_variantKey: { companyId: id.company, warehouseId: id.W1, itemKey: `item-a-${tag}`, variantKey: '' } } });
    expect(w1).toMatchObject({ available: 7, reserved: 3, shipped: 3 });
    // each row's events: RECEIPT, RESERVE, SHIP with the backfill key, and their deltas add up to the row
    const ev = await db.stockCounterEvent.findMany({ where: { companyId: id.company, itemKey: `item-a-${tag}`, warehouseId: id.W1 }, orderBy: { seq: 'asc' } });
    expect(ev.map((e) => e.op)).toEqual(['RECEIPT', 'RESERVE', 'SHIP']);
    expect(ev.every((e) => e.key.startsWith(`backfill:${run}:`) && e.source === 'BACKFILL')).toBe(true);
    expect([ev.reduce((a, e) => a + e.dAvailable, 0), ev.reduce((a, e) => a + e.dReserved, 0), ev.reduce((a, e) => a + e.dShipped, 0)]).toEqual([7, 3, 3]);
  });

  it('a run label used before for other rows is refused (KEY_REUSED), never counted as written', async () => {
    await expect(db.$transaction(async (tx) => applyBackfill(tx, id.company, run, { rows: [{ warehouseId: id.W2, itemKey: `other-${tag}`, variantKey: '', available: 1, reserved: 0, shipped: 0, from: [] }], problems: [], notes: [] }))).rejects.toThrow(/KEY_REUSED/);
    expect(await db.stockCounter.count({ where: { companyId: id.company, itemKey: `other-${tag}` } })).toBe(0);
  });

  it('compare-counters says zero right after the backfill', async () => {
    const diffs = await db.$transaction(async (tx) => diffAgainstCounters(tx, id.company, planBackfill(await readBackfillFacts(tx, { companyId: id.company }))));
    expect(diffs).toEqual([]);
  });

  it('a second run writes nothing', async () => {
    const before = await db.stockCounterEvent.count({ where: { companyId: id.company } });
    const report = await db.$transaction(async (tx) => applyBackfill(tx, id.company, `${run}-again`, planBackfill(await readBackfillFacts(tx, { companyId: id.company }))));
    expect(report).toEqual({ written: 0, alreadyThere: 4, differing: 0 });
    expect(await db.stockCounterEvent.count({ where: { companyId: id.company } })).toBe(before);
  });

  it('a row moved since is shown as a difference, and so is a unit sold since; the apply never changes it', async () => {
    await db.$transaction((tx) => applyCounterOp(tx, { companyId: id.company, key: `hand-${tag}`, source: 'ERP', steps: [{ op: 'RECEIPT', warehouseId: id.W2, itemKey: `item-a-${tag}`, qty: 1 }] }));
    await makeOrder('5', id.W2, [{ productId: id.A, qty: 1 }]); // an order since the backfill: the shelves moved, the counters did not
    const diffs = await db.$transaction(async (tx) => diffAgainstCounters(tx, id.company, planBackfill(await readBackfillFacts(tx, { companyId: id.company }))));
    expect(diffs).toEqual([expect.objectContaining({ kind: 'DIFFERS', warehouseId: id.W2, itemKey: `item-a-${tag}`, plan: { available: 4, reserved: 1, shipped: 0 }, counter: { available: 6, reserved: 0, shipped: 0 } })]);
    const report = await db.$transaction(async (tx) => applyBackfill(tx, id.company, `${run}-third`, planBackfill(await readBackfillFacts(tx, { companyId: id.company }))));
    expect(report).toMatchObject({ written: 0, differing: 1 });
  });

  it('a store not placed in warehouses, and a product with units and no link, are listed as problems', async () => {
    const loose = await db.store.create({ data: { companyId: id.company, countryId: id.country, name: `غير موزّع ${tag}`, slug: `s24-loose-${tag}` } });
    const p = await plan();
    expect(p.problems).toEqual([expect.objectContaining({ code: 'STORE_NOT_PLACED', storeId: loose.id })]);
    await db.warehousePlacement.create({ data: { companyId: id.company, storeId: loose.id, countedByName: 'اختبار', countedAt: new Date(), recordedById: 'x' } });
    const C = await db.product.create({ data: { companyId: id.company, storeId: loose.id, name: 'بلا ربط', sku: `S24C-${tag}`, basePrice: 1, status: 'ACTIVE' } });
    await db.productionBatch.create({ data: { companyId: id.company, storeId: loose.id, productId: C.id, batchNumber: `S24-c-${tag}`, quantityProduced: 2, quantityRemaining: 2, costPerUnit: 1, warehouseId: id.W2 } });
    expect((await plan()).problems).toEqual([expect.objectContaining({ code: 'PRODUCT_NOT_LINKED', productId: C.id })]);
  });

  it('no customer value reaches the plan, the report or the problems', async () => {
    const p = await plan();
    const text = JSON.stringify(p) + describePlan(p).join('\n');
    expect(text).not.toContain(`زبون-اختبار-${tag}`);
    expect(text).not.toContain(`7711${tag}`);
    expect(text).not.toContain(`عنوان-${tag}`);
  });
});
