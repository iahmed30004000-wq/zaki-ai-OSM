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
import { compareBaselines, readMovements, renderReport, withoutInternalTransfers, type Movements } from './compare';

const here = __dirname;

// ───────────────────────── pure ─────────────────────────

const empty = (takenAt: string): Baseline => ({
  takenAt,
  stock: { version: 1, takenAt, stores: [], products: [], rows: [], variants: [], variantTotals: [] },
  orders: { version: 1, takenAt, orders: [] },
  wallets: { version: 1, takenAt, wallets: [] },
  expenses: { version: 1, takenAt, since: '2026-10-01', totals: [] },
  statements: { version: 1, takenAt, byStatus: {}, open: [] },
});
const withProduct = (b: Baseline, remaining: number): Baseline => ({
  ...b,
  stock: { ...b.stock, products: [{ storeId: 's1', productId: 'p1', name: 'منتج', remaining, reserved: 0, withCourier: 0, reservedNoPlace: 0, free: remaining }] },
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
    const r = compareBaselines(withProduct(empty(A), 10), withProduct(empty(B), 7), { ...none, inventory: [{ productId: 'p1', quantity: -3 }] });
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
    const r = compareBaselines(withProduct(empty(A), 10), withProduct(empty(B), 4), { ...none, inventory: [{ productId: 'p1', quantity: -2 }] });
    expect(r.lines[0]).toMatchObject({ delta: '-6', explained: '-2', leftover: '-4', verdict: 'unexplained' });
  });

  it('does not accept movements that add up to something the totals never moved', () => {
    const r = compareBaselines(withProduct(empty(A), 10), withProduct(empty(B), 10), { ...none, inventory: [{ productId: 'p1', quantity: -1 }] });
    expect(r.unexplained).toBe(1);
  });

  it('lets a sale and its return cancel out', () => {
    const r = compareBaselines(withProduct(empty(A), 10), withProduct(empty(B), 10), {
      ...none,
      inventory: [{ productId: 'p1', quantity: -2 }, { productId: 'p1', quantity: 2 }],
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

describe('compareBaselines — the cases a live system produces', () => {
  const A = '2026-12-10T10:00:00.000Z';
  const B = '2026-12-10T11:00:00.000Z';
  const withVariant = (b: Baseline, onHand: number): Baseline => ({
    ...b,
    stock: { ...b.stock, variantTotals: [{ storeId: 's1', productId: 'p1', variantId: 'v1', label: 'كبير', onHand }] },
  });

  it('counts a variant of a store with no places (its total, not its place rows)', () => {
    // No `product_variant_stock` rows at all: only the total exists. Before the fix this variant was invisible.
    const r = compareBaselines(withVariant(empty(A), 5), withVariant(empty(B), 3), none);
    expect(r.lines[0]).toMatchObject({ kind: 'variant', delta: '-2', verdict: 'unexplained' });
    const ok = compareBaselines(withVariant(empty(A), 5), withVariant(empty(B), 3), { ...none, variants: [{ variantId: 'v1', quantity: -2 }] });
    expect(ok.lines[0]).toMatchObject({ kind: 'variant', verdict: 'explained' });
  });

  it('keys a movement with no store by its product', () => {
    const r = compareBaselines(withProduct(empty(A), 10), withProduct(empty(B), 8), { ...none, inventory: [{ productId: 'p1', quantity: -2 }] });
    expect(r.unexplained).toBe(0);
  });
});

describe('withoutInternalTransfers', () => {
  const t = [
    { id: 'same', storeId: 's1', toStoreId: null },
    { id: 'same2', storeId: 's1', toStoreId: 's1' },
    { id: 'cross', storeId: 's1', toStoreId: 's2' },
  ];
  const row = (type: string, referenceId: string | null) => ({ type, referenceId, productId: 'p1', quantity: -4 });

  it('drops the send and the receipt of a transfer inside one store (they can fall in different windows)', () => {
    expect(withoutInternalTransfers([row('TRANSFER_OUT', 'same'), row('TRANSFER_IN', 'same2')], t)).toEqual([]);
  });
  it('keeps a transfer to another store, a transfer it cannot find, and every other kind of line', () => {
    const rows = [row('TRANSFER_OUT', 'cross'), row('TRANSFER_IN', 'gone'), row('TRANSFER_OUT', null), row('SALE', 'same')];
    expect(withoutInternalTransfers(rows, t)).toEqual(rows);
  });
  it('a send alone in the window no longer reads as «غير مفسَّر» while the units are on the road', () => {
    const A = '2026-12-10T10:00:00.000Z';
    const B = '2026-12-10T11:00:00.000Z';
    // The batches keep their units on the road: remaining 10 → 10, ledger −4.
    const moves = { ...none, inventory: withoutInternalTransfers([row('TRANSFER_OUT', 'same')], t) };
    expect(compareBaselines(withProduct(empty(A), 10), withProduct(empty(B), 10), moves).unexplained).toBe(0);
    const cross = { ...none, inventory: withoutInternalTransfers([row('TRANSFER_OUT', 'cross')], t) };
    expect(compareBaselines(withProduct(empty(A), 10), withProduct(empty(B), 10), cross).unexplained).toBe(1);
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
    it(`${file} has no way to write: no create/update/delete/upsert, no raw SQL but the read-only start and one clock read`, () => {
      const src = code(file);
      expect(src).not.toMatch(/\.(create|createMany|update|updateMany|delete|deleteMany|upsert)\(/);
      expect(src).not.toMatch(/\$queryRawUnsafe|\$executeRaw`/);
      for (const m of src.matchAll(/\$executeRawUnsafe\(([^)]*)\)/g)) expect(m[1].trim()).toBe('READ_ONLY_START');
      for (const m of src.matchAll(/\$queryRaw`([^`]*)`/g)) expect(m[1]).not.toMatch(/\*|\b(insert|update|delete)\b/i);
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
    // A combination of a store with no places: only `ProductVariant.onHand` exists for it.
    const bare = await db.productVariant.create({ data: { companyId: company.id, productId: product.id, optionValues: '{"s":1}', label: 'صغير · أبيض', onHand: 9 } });
    ids.bare = bare.id;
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
    variantTotals: b.stock.variantTotals.filter((v) => v.storeId === ids.store),
    orders: b.orders.orders.filter((o) => o.storeId === ids.store),
    wallets: b.wallets.wallets.filter((w) => w.walletId === ids.wallet),
  });
  const mineOnly = (r: ReturnType<typeof compareBaselines>) => r.lines.filter((l) => [ids.product, ids.variant, ids.bare, ids.wallet].some((id) => l.key.includes(id)));

  it('stock totals equal what the inventory screen adds up, with the same four words', async () => {
    const b = await takeBaseline(db);
    const m = mine(b);
    const batches = await db.productionBatch.findMany({ where: { productId: ids.product }, select: { quantityRemaining: true } });
    const remaining = batches.reduce((s, x) => s + x.quantityRemaining, 0);
    expect(m.products).toHaveLength(1);
    // `GET /api/inventory` → `remaining` is Σ batch quantityRemaining; `reserved` is `reservedForProducts` of the open orders.
    expect(m.products[0]).toMatchObject({ remaining, reserved: 4, withCourier: 0, free: remaining - 4, reservedNoPlace: 0 });
    expect(m.rows).toHaveLength(1);
    expect(m.rows[0]).toMatchObject({ remaining, reserved: 4, free: remaining - 4, place: { kind: 'warehouse', id: ids.warehouse } });
    // The rows reconcile to the product: their units, and their holds plus what no warehouse holds.
    expect(m.rows.reduce((s, r) => s + r.remaining, 0)).toBe(m.products[0].remaining);
    expect(m.rows.reduce((s, r) => s + r.reserved, 0) + m.products[0].reservedNoPlace).toBe(m.products[0].reserved);
    // Variants: the total of EVERY combination, including the one with no place rows; the places are detail.
    expect(m.variantTotals.map((v) => [v.variantId, v.onHand]).sort()).toEqual([[ids.variant, 6], [ids.bare, 9]].sort());
    expect(m.variants).toHaveLength(1);
    expect(m.variants[0]).toMatchObject({ variantId: ids.variant, onHand: 6 });
    expect(m.orders).toHaveLength(1);
    expect(m.orders[0]).toMatchObject({ id: orderId, state: 'READY_TO_SHIP' });
    expect(m.orders[0].variants).toEqual([expect.objectContaining({ variantId: ids.variant, quantity: 4 })]);
    expect(m.wallets[0]).toMatchObject({ opening: '100.000', balance: '100.000', movements: 0 });
  });

  it('a warehouse that holds an order\'s units but no batch still gets its row', async () => {
    const other = await db.warehouse.create({ data: { companyId: ids.company, countryId: ids.country, name: `مخزن ثاني ${tag}` } });
    await db.order.update({ where: { id: orderId }, data: { sourceWarehouseId: other.id } });
    const m = mine(await takeBaseline(db));
    const row = m.rows.find((r) => r.place.kind === 'warehouse' && r.place.id === other.id);
    expect(row).toMatchObject({ remaining: 0, reserved: 4, free: -4 });
    expect(m.rows.reduce((s, r) => s + r.reserved, 0) + m.products[0].reservedNoPlace).toBe(m.products[0].reserved);
    await db.order.update({ where: { id: orderId }, data: { sourceWarehouseId: ids.warehouse } });
  });

  it('a unit that left with the courier is counted as «مشحون»', async () => {
    await db.order.update({ where: { id: orderId }, data: { shippingStatus: 'SHIPPED', shippedAt: new Date() } });
    const m = mine(await takeBaseline(db));
    expect(m.products[0]).toMatchObject({ reserved: 4, withCourier: 4 });
    await db.order.update({ where: { id: orderId }, data: { shippingStatus: 'READY_FOR_SHIPPING', shippedAt: null } });
  });

  it('writes nothing: takeBaseline\'s own first statement makes the transaction read-only, and the database refuses a write after it', async () => {
    const log = new PrismaClient({ datasourceUrl: URL_, log: [{ emit: 'event', level: 'query' }] });
    const seen: string[] = [];
    log.$on('query', (e: { query: string }) => seen.push(e.query));
    await takeBaseline(log);
    await log.$disconnect();
    const statements = seen.filter((q) => !/^(BEGIN|COMMIT)\b/i.test(q));
    expect(statements[0]).toBe(READ_ONLY_START);
    expect(seen.some((q) => /^\s*(INSERT|UPDATE|DELETE)\b/i.test(q))).toBe(false);

    const before = await db.productionBatch.findUniqueOrThrow({ where: { id: batchId }, select: { quantityRemaining: true } });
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
    await db.productVariant.update({ where: { id: ids.variant }, data: { onHand: 4 } });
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
