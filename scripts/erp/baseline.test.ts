/**
 * THE BASELINE'S TESTS (step S21).
 *
 *   · Pure — run in CI with the rest: `compareBaselines` explains a difference by the ledger rows, or says «غير مفسَّر»;
 *     and a scan of the two scripts' source proves no read names a customer column (the scan is of the SELECTS, so a
 *     column added later is caught the day it is typed).
 *   · Database — run only against a scratch PostgreSQL: set `BASELINE_TEST_DATABASE_URL` to a URL on localhost whose
 *     database name starts with `scratch_` and whose migrations are applied (the same gate as `scripts/verify-on-postgres`).
 *     Without it these tests are skipped, so CI (which has no PostgreSQL in the vitest job) stays green; the
 *     `verify-on-postgres` job is where they belong once the kit runs them.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PrismaClient } from '@prisma/client';
import type { Baseline } from './baseline';
import { READ_ONLY_START, milliText, summaryHtml, takeBaseline, toMilli } from './baseline';
import { compareBaselines, readMovements, renderReport, type Movements } from './compare';

const here = __dirname;

// ───────────────────────── pure ─────────────────────────

const empty = (takenAt: string): Baseline => ({
  takenAt,
  stock: { version: 1, takenAt, stores: [], products: [], rows: [], variants: [] },
  orders: { version: 1, takenAt, orders: [] },
  wallets: { version: 1, takenAt, wallets: [] },
  expenses: { version: 1, takenAt, since: '2026-10-01', totals: [] },
  statements: { version: 1, takenAt, byStatus: {}, open: [] },
});
const withProduct = (b: Baseline, remaining: number): Baseline => ({
  ...b,
  stock: { ...b.stock, products: [{ storeId: 's1', productId: 'p1', name: 'منتج', remaining, reserved: 0, withCourier: 0, free: remaining }] },
});
const withWallet = (b: Baseline, balance: string): Baseline => ({
  ...b,
  wallets: { ...b.wallets, wallets: [{ walletId: 'w1', name: 'محفظة', storeId: null, currencyCode: 'USD', isActive: true, opening: '0.000', in: '0.000', out: '0.000', balance, movements: 0 }] },
});
const none: Movements = { inventory: [], variants: [], wallets: [] };

describe('compareBaselines', () => {
  const A = '2026-12-10T10:00:00.000Z';
  const B = '2026-12-10T11:00:00.000Z';

  it('says nothing when nothing moved', () => {
    const r = compareBaselines(withProduct(empty(A), 10), withProduct(empty(B), 10), none);
    expect(r.lines).toEqual([]);
    expect(r.unexplained).toBe(0);
  });

  it('explains a drop by the sale movement written between the snapshots', () => {
    const r = compareBaselines(withProduct(empty(A), 10), withProduct(empty(B), 7), { ...none, inventory: [{ storeId: 's1', productId: 'p1', quantity: -3 }] });
    expect(r.lines).toHaveLength(1);
    expect(r.lines[0]).toMatchObject({ kind: 'product', delta: '-3', explained: '-3', leftover: '0', verdict: 'explained' });
    expect(r.unexplained).toBe(0);
  });

  it('prints a change with no movement as «غير مفسَّر»', () => {
    const r = compareBaselines(withProduct(empty(A), 10), withProduct(empty(B), 14), none);
    expect(r.lines[0]).toMatchObject({ delta: '4', explained: '0', leftover: '4', verdict: 'unexplained' });
    expect(r.unexplained).toBe(1);
    expect(renderReport(r)).toContain('غير مفسَّر');
  });

  it('reports what is left when the movements explain only part', () => {
    const r = compareBaselines(withProduct(empty(A), 10), withProduct(empty(B), 4), { ...none, inventory: [{ storeId: 's1', productId: 'p1', quantity: -2 }] });
    expect(r.lines[0]).toMatchObject({ delta: '-6', explained: '-2', leftover: '-4', verdict: 'unexplained' });
  });

  it('does not accept movements that add up to something the totals never moved', () => {
    const r = compareBaselines(withProduct(empty(A), 10), withProduct(empty(B), 10), { ...none, inventory: [{ storeId: 's1', productId: 'p1', quantity: -1 }] });
    expect(r.unexplained).toBe(1);
  });

  it('lets a sale and its return cancel out', () => {
    const r = compareBaselines(withProduct(empty(A), 10), withProduct(empty(B), 10), {
      ...none,
      inventory: [{ storeId: 's1', productId: 'p1', quantity: -2 }, { storeId: 's1', productId: 'p1', quantity: 2 }],
    });
    expect(r.lines).toEqual([]);
  });

  it('explains a wallet balance by IN minus OUT, in thousandths', () => {
    const r = compareBaselines(withWallet(empty(A), '100.000'), withWallet(empty(B), '112.250'), {
      ...none,
      wallets: [{ walletId: 'w1', direction: 'IN', amount: '20.000' }, { walletId: 'w1', direction: 'OUT', amount: '7.750' }],
    });
    expect(r.lines[0]).toMatchObject({ kind: 'wallet', delta: '12.250', explained: '12.250', verdict: 'explained' });
    const bad = compareBaselines(withWallet(empty(A), '100.000'), withWallet(empty(B), '99.000'), none);
    expect(bad.unexplained).toBe(1);
  });

  it('counts orders that appeared, left or changed state', () => {
    const o = (id: string, state: string) => ({ id, number: id, storeId: 's1', state, confirmationStatus: 'CONFIRMED', shippingStatus: 'NOT_READY', sourceWarehouseId: null, lines: [], addOns: [], variants: [] });
    const a = { ...empty(A), orders: { version: 1, takenAt: A, orders: [o('o1', 'CONFIRMED'), o('o2', 'CONFIRMED')] } };
    const b = { ...empty(B), orders: { version: 1, takenAt: B, orders: [o('o2', 'SHIPPED'), o('o3', 'CONFIRMED')] } };
    expect(compareBaselines(a, b, none).orders).toEqual({ appeared: 1, gone: 1, changedState: 1 });
  });
});

describe('money text', () => {
  it('goes through thousandths, never through float drift', () => {
    expect(milliText(toMilli('0.1') + toMilli('0.2'))).toBe('0.300');
    expect(milliText(toMilli(-12.5))).toBe('-12.500');
    expect(milliText(-5)).toBe('-0.005');
  });
});

describe('the summary page', () => {
  it('is Arabic, right-to-left, phone width, and shows the four stock words', () => {
    const html = summaryHtml(withProduct(empty('2026-12-10T10:00:00.000Z'), 10));
    expect(html).toContain('dir="rtl"');
    expect(html).toContain('width=device-width');
    for (const word of ['الكل', 'محجوز', 'مشحون', 'متاح']) expect(html).toContain(word);
    expect(html).not.toContain('على الرف');
  });
});

// ───────────────────── no customer column is ever selected ─────────────────────

/** The source with comments removed, so the words a comment uses to explain the rule do not trip the rule. */
const code = (file: string) =>
  readFileSync(join(here, file), 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|[^:])\/\/.*$/gm, '$1');

describe('no customer data', () => {
  const FORBIDDEN = /\b(customer\w*|fullName|rawPhone|phone\w*|address\w*|city|receiver\w*|email|note|party)\b/i;
  for (const file of ['baseline.ts', 'compare.ts']) {
    it(`${file} names no customer, receiver or free-text column`, () => {
      const src = code(file);
      const hit = src.match(FORBIDDEN);
      expect(hit, hit ? `found «${hit[0]}»` : '').toBeNull();
    });
    it(`${file} never uses include, and every findMany names its columns`, () => {
      const src = code(file);
      expect(src).not.toMatch(/\binclude\s*:/);
      const calls = [...src.matchAll(/\.findMany\(\{/g)];
      for (const m of calls) {
        // The object literal of the call, up to its matching brace.
        let depth = 0;
        let end = m.index! + m[0].length - 1;
        for (; end < src.length; end++) {
          if (src[end] === '{') depth++;
          if (src[end] === '}' && --depth === 0) break;
        }
        expect(src.slice(m.index, end), `a findMany without select in ${file}`).toMatch(/\bselect\s*:/);
      }
      expect(src).not.toMatch(/\.(findFirst|findUnique)\(/);
    });
  }
});

// ───────────────────────── on a scratch PostgreSQL ─────────────────────────

const URL_ = process.env.BASELINE_TEST_DATABASE_URL;
const scratch = (() => {
  if (!URL_) return false;
  const u = new URL(URL_);
  return ['localhost', '127.0.0.1'].includes(u.hostname) && decodeURIComponent(u.pathname.slice(1)).startsWith('scratch_');
})();
if (URL_ && !scratch) throw new Error('BASELINE_TEST_DATABASE_URL must be on localhost with a database named scratch_*');
if (scratch) process.env.DATABASE_URL = URL_;

describe.skipIf(!scratch)('on the fixture database', () => {
  const db = new PrismaClient({ datasourceUrl: URL_ });
  const tag = randomUUID().slice(0, 8);
  // Stand-in values for the order's customer row, which the schema demands; the test asserts none of them reaches a file.
  const SECRET_NAME = `زبون-اختبار-${tag}`;
  const SECRET_PHONE = `7700${tag}`;
  const ids = {} as Record<string, string>;
  let batchId = '';
  let orderId = '';

  beforeAll(async () => {
    const company = await db.company.create({ data: { name: `S21-${tag}` } });
    const country = await db.country.create({ data: { companyId: company.id, code: 'ZZ', name: 'بلد الاختبار', currencyCode: 'USD' } });
    const region = await db.region.create({ data: { countryId: country.id, name: 'منطقة' } });
    const store = await db.store.create({ data: { companyId: company.id, countryId: country.id, name: `متجر ${tag}`, slug: `s21-${tag}` } });
    const warehouse = await db.warehouse.create({ data: { companyId: company.id, countryId: country.id, name: `مخزن ${tag}` } });
    const product = await db.product.create({ data: { companyId: company.id, storeId: store.id, name: 'منتج الصورة', sku: `S21-${tag}`, basePrice: 20, status: 'ACTIVE' } });
    const variant = await db.productVariant.create({ data: { companyId: company.id, productId: product.id, optionValues: '{}', label: 'كبير · أسود', onHand: 6 } });
    await db.productVariantStock.create({ data: { companyId: company.id, variantId: variant.id, warehouseId: warehouse.id, onHand: 6 } });
    const batch = await db.productionBatch.create({
      data: { companyId: company.id, storeId: store.id, productId: product.id, batchNumber: `S21-${tag}`, quantityProduced: 50, quantityRemaining: 50, costPerUnit: 3, warehouseId: warehouse.id },
    });
    batchId = batch.id;
    const customer = await db.customer.create({
      data: { companyId: company.id, storeId: store.id, fullName: SECRET_NAME, phone: SECRET_PHONE, rawPhone: SECRET_PHONE, address: `عنوان-${tag}`, city: `مدينة-${tag}`, country: 'ZZ', totalOrders: 1 },
    });
    const order = await db.order.create({
      data: {
        companyId: company.id, countryId: country.id, storeId: store.id, orderNumber: `S21-${tag}`, merchantRef: `S21-${tag}`, regionId: region.id, customerId: customer.id,
        productId: product.id, quantity: 4, sellingPrice: 20, shippingCost: 0, totalAmount: 80, currency: 'USD', estimatedCostOfGoods: 12, source: 'Manual',
        status: 'CONFIRMED', confirmationStatus: 'CONFIRMED', shippingStatus: 'READY_FOR_SHIPPING', sourceWarehouseId: warehouse.id,
      },
    });
    orderId = order.id;
    const item = await db.orderItem.create({
      data: { companyId: company.id, orderId: order.id, productId: product.id, productName: 'منتج الصورة', quantity: 4, reservedQty: 4, unitPrice: 20, lineTotal: 80 },
    });
    await db.orderItemVariant.create({
      data: { companyId: company.id, orderId: order.id, orderItemId: item.id, productId: product.id, variantId: variant.id, label: 'كبير · أسود', quantity: 4 },
    });
    const wallet = await db.wallet.create({ data: { companyId: company.id, countryId: country.id, storeId: store.id, name: `محفظة ${tag}`, currencyCode: 'USD', openingBalance: 100 } });
    Object.assign(ids, { company: company.id, country: country.id, store: store.id, warehouse: warehouse.id, product: product.id, variant: variant.id, wallet: wallet.id });
  });

  afterAll(() => db.$disconnect());

  const mine = (b: Baseline) => ({
    products: b.stock.products.filter((p) => p.storeId === ids.store),
    rows: b.stock.rows.filter((r) => r.storeId === ids.store),
    variants: b.stock.variants.filter((v) => v.storeId === ids.store),
    orders: b.orders.orders.filter((o) => o.storeId === ids.store),
    wallets: b.wallets.wallets.filter((w) => w.walletId === ids.wallet),
  });
  const mineOnly = (r: ReturnType<typeof compareBaselines>) => r.lines.filter((l) => [ids.store, ids.variant, ids.wallet].some((id) => l.key.includes(id)));

  it('stock totals equal what the inventory screen adds up, with the same four words', async () => {
    const b = await takeBaseline(db);
    const m = mine(b);
    const batches = await db.productionBatch.findMany({ where: { productId: ids.product }, select: { quantityRemaining: true } });
    const remaining = batches.reduce((s, x) => s + x.quantityRemaining, 0);
    expect(m.products).toHaveLength(1);
    // `GET /api/inventory` → `remaining` is Σ batch quantityRemaining; `reserved` is `reservedForProducts` of the open orders.
    expect(m.products[0]).toMatchObject({ remaining, reserved: 4, withCourier: 0, free: remaining - 4 });
    expect(m.rows).toHaveLength(1);
    expect(m.rows[0]).toMatchObject({ remaining: 50, reserved: 4, free: 46, place: { kind: 'warehouse', id: ids.warehouse } });
    expect(m.rows.reduce((s, r) => s + r.remaining, 0)).toBe(m.products[0].remaining);
    expect(m.variants).toHaveLength(1);
    expect(m.variants[0]).toMatchObject({ variantId: ids.variant, onHand: 6 });
    expect(m.orders).toHaveLength(1);
    expect(m.orders[0]).toMatchObject({ id: orderId, state: 'READY_TO_SHIP' });
    expect(m.orders[0].variants).toEqual([expect.objectContaining({ variantId: ids.variant, quantity: 4 })]);
    expect(m.wallets[0]).toMatchObject({ opening: '100.000', balance: '100.000', movements: 0 });
  });

  it('a unit that left with the courier is counted as «مشحون»', async () => {
    await db.order.update({ where: { id: orderId }, data: { shippingStatus: 'SHIPPED', shippedAt: new Date() } });
    const m = mine(await takeBaseline(db));
    expect(m.products[0]).toMatchObject({ reserved: 4, withCourier: 4 });
    await db.order.update({ where: { id: orderId }, data: { shippingStatus: 'READY_FOR_SHIPPING', shippedAt: null } });
  });

  it('writes nothing: the transaction itself refuses a write', async () => {
    const before = await db.productionBatch.findUniqueOrThrow({ where: { id: batchId }, select: { quantityRemaining: true } });
    await takeBaseline(db);
    await expect(
      db.$transaction(async (tx) => {
        await tx.$executeRawUnsafe(READ_ONLY_START);
        await tx.productionBatch.update({ where: { id: batchId }, data: { quantityRemaining: 1 } });
      })
    ).rejects.toThrow(/read-only/i);
    const after = await db.productionBatch.findUniqueOrThrow({ where: { id: batchId }, select: { quantityRemaining: true } });
    expect(after).toEqual(before);
  });

  it('a sale written between two snapshots is explained', async () => {
    const a = await takeBaseline(db);
    await db.productionBatch.update({ where: { id: batchId }, data: { quantityRemaining: { decrement: 3 }, quantitySold: { increment: 3 } } });
    await db.inventoryMovement.create({
      data: { companyId: ids.company, storeId: ids.store, productId: ids.product, batchId, type: 'SALE', quantity: -3, balanceAfter: 47, referenceId: orderId, warehouseId: ids.warehouse },
    });
    await db.variantStockMovement.create({
      data: { companyId: ids.company, storeId: ids.store, productId: ids.product, variantId: ids.variant, warehouseId: ids.warehouse, type: 'SALE', quantity: -2, placeAfter: 4, onHandAfter: 4, orderId },
    });
    await db.productVariantStock.updateMany({ where: { variantId: ids.variant }, data: { onHand: 4 } });
    const wallet = await db.walletMovement.create({
      data: { companyId: ids.company, walletId: ids.wallet, direction: 'IN', amount: 12.5, currencyCode: 'USD', party: 'x', category: 'OTHER', note: 'x', createdById: 'baseline-test' },
    });
    expect(wallet.id).toBeTruthy();
    const b = await takeBaseline(db);
    const report = compareBaselines(a, b, await readMovements(db, a.takenAt, b.takenAt));
    const lines = mineOnly(report);
    expect(lines.map((l) => [l.kind, l.verdict, l.delta])).toEqual(
      expect.arrayContaining([['product', 'explained', '-3'], ['variant', 'explained', '-2'], ['wallet', 'explained', '12.500']])
    );
    expect(lines.every((l) => l.verdict === 'explained')).toBe(true);
  });

  it('a batch edited by hand is reported «غير مفسَّر»', async () => {
    const a = await takeBaseline(db);
    await db.productionBatch.update({ where: { id: batchId }, data: { quantityRemaining: { increment: 9 } } });
    const b = await takeBaseline(db);
    const report = compareBaselines(a, b, await readMovements(db, a.takenAt, b.takenAt));
    const lines = mineOnly(report);
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatchObject({ kind: 'product', delta: '9', leftover: '9', verdict: 'unexplained' });
    expect(renderReport({ ...report, lines })).toContain('غير مفسَّر');
  });

  it('no customer name, phone, address or city reaches any file', async () => {
    const b = await takeBaseline(db);
    const text = JSON.stringify(b) + summaryHtml(b);
    for (const secret of [SECRET_NAME, SECRET_PHONE, `عنوان-${tag}`, `مدينة-${tag}`]) expect(text).not.toContain(secret);
  });
});
