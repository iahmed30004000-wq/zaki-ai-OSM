/**
 * THE BUCKETS REPORT'S TESTS (stock «مشحون», PR-2).
 *
 *   · Pure — run in CI with the rest: the page is told from a report object (the hoodie case's own numbers), and a scan of the
 *     script's source proves it can neither write nor read a customer column nor leave the read-only start (the scan is of the
 *     SELECTS, so a column added later is caught the day it is typed).
 *   · Database — run only against a scratch PostgreSQL: set `BUCKETS_REPORT_TEST_DATABASE_URL` to a URL on localhost whose
 *     database name starts with `scratch_` and whose migrations are applied (the same gate as `scripts/verify-on-postgres`).
 *     Without it these tests are skipped, so CI (which has no PostgreSQL in the vitest job) stays green; the `verify-on-postgres`
 *     job runs them through `scripts/verify-on-postgres/stock-buckets-report.mjs`.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PrismaClient } from '@prisma/client';
import { READ_ONLY_START } from '../erp/baseline';
import { bucketsOf, type StockBuckets } from '../../src/lib/stock-buckets';
import {
  ageInDays,
  optionLines,
  renderReport,
  takeBucketsReport,
  type Anomaly,
  type AnomalyCode,
  type BucketsReport,
  type ProductReport,
} from './buckets-report';

const here = __dirname;

// ───────────────────────── the page, from a report object ─────────────────────────

const none = (): Anomaly[] =>
  (
    [
      'PARTIAL_NO_QUANTITY',
      'HELD_BELOW_QUANTITY',
      'HANDED_NO_WAREHOUSE',
      'DELIVERED_NO_SALE',
      'RETURNING_NOT_RECEIVED',
      'RECEIVED_EMPTY',
      'ON_SEALED_BATCH_NO_STAMP',
      'COLOURS_VS_BATCHES',
    ] as AnomalyCode[]
  ).map((code) => ({ code, level: 'INFO' as const, titleAr: `عنوان ${code}`, fixAr: `🔧 إصلاح ${code}`, total: 0, units: 0, rows: [] }));

/** The hoodie of 13/12, from the buckets function itself: 284 in the batches, 125 held, 65 with the courier + 27 coming back. */
const hoodie = (): StockBuckets => bucketsOf({ onHand: 284, held: 125, shipped: { withCourier: 65, returning: 27 }, delivered: 1203 });

const empty = (): BucketsReport => ({
  version: 1,
  takenAt: '2026-12-13T20:00:00.000Z',
  scope: { storeId: null, productIds: null, name: null, all: false, limit: 50 },
  stores: [{ id: 's1', name: 'سوريا' }],
  products: [],
  candidates: [{ storeId: 's1', storeName: 'سوريا', orders: 12, scanned: 340 }],
  anomalies: none(),
  diagnostics: { successor: [], corrections: [], lateColourChanges: [], switches: [], partialManyColours: [] },
  timings: { bucketsMs: 5, anomaliesMs: 3, diagnosticsMs: 1, totalMs: 9 },
});

const product = (over: Partial<ProductReport> = {}): ProductReport => ({
  storeId: 's1',
  storeName: 'سوريا',
  productId: 'p1',
  name: 'هودي',
  onHand: 284,
  offWarehouse: { inTransit: 0, unplaced: 0 },
  total: hoodie(),
  warehouses: [{ warehouseId: 'w1', name: 'عين ترما', onHand: 284, buckets: hoodie() }],
  noWarehouse: null,
  combinations: [],
  unattributed: null,
  colours: null,
  warnings: { partialNoQuantity: 0, heldBelowQuantity: 0 },
  ...over,
});

describe('the page', () => {
  it('says the owner\'s buckets for the hoodie: 159 · 33 · 92 (65 + 27) · 192 · 284', () => {
    const text = renderReport({ ...empty(), products: [product()] });
    // |  | على الرف | متاح | محجوز | مشحون | بالمستودع | الكل | مسلَّم |
    expect(text).toContain('| المتجر كلو | 284 | 159 | 33 | 92 (مع المندوب 65 · راجع 27 · راجع من طرد مستهلَك 0) | 192 | 284 | 1203 |');
    expect(text).toContain('| مخزن عين ترما | 284 | 159 | 33 | 92 (مع المندوب 65 · راجع 27 · راجع من طرد مستهلَك 0) | 192 | 284 | 1203 |');
  });

  it('prints the combinations, the gap («غير موزّع») and whether the colours add up to the batches', () => {
    const navy = bucketsOf({ onHand: 80, held: 30, shipped: { withCourier: 20, returning: 5 }, delivered: 100 });
    const grey = bucketsOf({ onHand: 190, held: 90, shipped: { withCourier: 45, returning: 22 }, delivered: 1000 });
    const gap = bucketsOf({ onHand: 14, held: 5, shipped: { withCourier: 0, returning: 0 }, delivered: 103 });
    const text = renderReport({
      ...empty(),
      products: [
        product({
          combinations: [
            { variantId: 'v1', label: 'كحلي', onHand: 80, buckets: navy, places: [] },
            { variantId: 'v2', label: 'رمادي', onHand: 190, buckets: grey, places: [] },
          ],
          unattributed: gap,
          colours: { batches: 284, colours: 284, difference: 0 },
        }),
      ],
    });
    expect(text).toContain('| كحلي | 80 | 50 | 5 | 25 (مع المندوب 20 · راجع 5 · راجع من طرد مستهلَك 0) | 55 | 80 | 100 |');
    expect(text).toContain('| رمادي | 190 |');
    expect(text).toContain('| غير موزّع | — | 9 | 5 | 0 | 14 | 14 | 103 |');
    expect(text).toContain('مجموع الألوان 284 = مجموع الدفعات 284 ✓');
    const off = renderReport({ ...empty(), products: [product({ colours: { batches: 284, colours: 273, difference: -11 } })] });
    expect(off).toContain('⚠️ مجموع الألوان 273 ≠ مجموع الدفعات 284 (الفرق -11)');
  });

  it('puts ⚠️ next to the figures of a product whose parcel is counted «راجع» only (STK-14) and of a held line below its quantity (STK-15)', () => {
    const text = renderReport({ ...empty(), products: [product({ warnings: { partialNoQuantity: 3, heldBelowQuantity: 2 } })] });
    expect(text).toContain('⚠️ 3 قطعة بطرد جزئي بلا كمية مسلّمة — معدودة «راجع» بس.');
    expect(text).toContain('⚠️ 2 قطعة بسطور محجوزة بأقل من كميتها (STK-15)');
    const quiet = renderReport({ ...empty(), products: [product()] });
    expect(quiet).not.toContain('بطرد جزئي بلا كمية');
    expect(quiet).not.toContain('STK-15');
  });

  it('lists each note with its fix (🔧), by order number, oldest first, and says how many more there are', () => {
    const anomalies = none().map((a) =>
      a.code === 'PARTIAL_NO_QUANTITY'
        ? {
            ...a,
            level: 'WARN' as const,
            titleAr: '⚠️ طرد جزئي بلا كمية مسلّمة — معدود «راجع» بس، مش «مسلَّم» (STK-14)',
            fixAr: '🔧 الكميات المسلّمة بتتسجّل بباب التسليم الجزئي',
            total: 3,
            units: 6,
            rows: [
              { orderNumber: '1001', productName: 'هودي', units: 2, ageDays: 9 },
              { orderNumber: '1002', productName: 'هودي', units: 4, ageDays: 3 },
            ],
          }
        : a
    );
    const text = renderReport({ ...empty(), anomalies });
    expect(text).toContain('### ⚠️ طرد جزئي بلا كمية مسلّمة — معدود «راجع» بس، مش «مسلَّم» (STK-14) — 3 (6 قطعة)');
    expect(text).toContain('🔧 الكميات المسلّمة بتتسجّل بباب التسليم الجزئي');
    expect(text).toContain('- #1001 · هودي · 2 قطعة · عمره 9 يوم');
    expect(text).toContain('- #1002 · هودي · 4 قطعة · عمره 3 يوم');
    expect(text).toContain('و1 غيرها');
    expect(text.indexOf('#1001')).toBeLessThan(text.indexOf('#1002'));
  });

  it('says there is nothing to note when there is nothing', () => {
    expect(renderReport(empty())).toContain('ما في ملاحظات.');
  });

  it('states what STK-9 will be measured by: the orders the reader reads, and how long the reading took', () => {
    const text = renderReport(empty());
    expect(text).toContain('طلبات «راجع من طرد مستهلَك» (سوريا): 12 مرشّحة من 340 طلب بحالة شحن بيرجع منها');
    expect(text).toContain('الكل 9ms');
  });

  it('draws a warehouse-less holder and the shelf that is not in a warehouse', () => {
    const text = renderReport({
      ...empty(),
      products: [product({ noWarehouse: bucketsOf({ onHand: 0, held: 4, shipped: { withCourier: 4, returning: 0 } }), offWarehouse: { inTransit: 6, unplaced: 2 } })],
    });
    expect(text).toContain('| بلا مخزن بعد | — | -4 | 0 | 4 (مع المندوب 4 · راجع 0 · راجع من طرد مستهلَك 0) | -4 | 0 | — |');
    expect(text).toContain('برّا المخازن: بالطريق 6 · بلا مكان 2');
  });

  it('prints names and order numbers, never ids: a store, product or warehouse id (or an id inside a note) does not reach the page', () => {
    const rowWithIds = { orderNumber: 'ORD-1', productId: 'prod-id-888', productName: 'هودي', units: 2, ageDays: 3 };
    const text = renderReport({
      ...empty(),
      scope: { storeId: 'store-id-777', productIds: null, name: null, all: false, limit: 50 },
      stores: [{ id: 'store-id-777', name: 'سوريا' }],
      products: [product({ storeId: 'store-id-777', productId: 'prod-id-888', warehouses: [{ warehouseId: 'wh-id-999', name: 'عين ترما', onHand: 284, buckets: hoodie() }] })],
      candidates: [{ storeId: 'store-id-777', storeName: 'سوريا', orders: 1, scanned: 2 }],
      anomalies: none().map((a) => (a.code === 'RETURNING_NOT_RECEIVED' ? { ...a, total: 1, units: 2, rows: [rowWithIds] } : a)),
    });
    for (const id of ['store-id-777', 'prod-id-888', 'wh-id-999']) expect(text).not.toContain(id);
    for (const word of ['هودي', 'عين ترما', 'سوريا', 'ORD-1']) expect(text).toContain(word);
    expect(text.startsWith('# تقرير دلاء المخزون')).toBe(true);
  });
});

describe('the small pure pieces', () => {
  it('counts whole days, never negative, and says nothing when there is no date', () => {
    expect(ageInDays(new Date('2026-12-10T10:00:00Z'), '2026-12-13T09:59:00Z')).toBe(2);
    expect(ageInDays(new Date('2026-12-10T10:00:00Z'), '2026-12-13T10:00:00Z')).toBe(3);
    expect(ageInDays(new Date('2026-12-14T10:00:00Z'), '2026-12-13T10:00:00Z')).toBe(0);
    expect(ageInDays(null, '2026-12-13T10:00:00Z')).toBeUndefined();
  });

  it('reads the options as «name: id=label» so two products\' colours can be compared by id, and says when it cannot read them', () => {
    expect(optionLines(null)).toEqual([]);
    expect(optionLines('[{"id":"o1","name":"لون","values":[{"id":"a","label":"كحلي"},{"id":"b","label":"رمادي"}]}]')).toEqual(['لون: a=كحلي، b=رمادي']);
    expect(optionLines('{not json')).toEqual(['(خيارات غير مقروءة)']);
    expect(optionLines('{"a":1}')).toEqual(['(خيارات غير مقروءة)']);
  });
});

// ───────────────────── the script can neither write nor read a customer column ─────────────────────

/** The source with comments removed, so the words a comment uses to explain the rule do not trip the rule. */
const code = (file: string) =>
  readFileSync(join(here, file), 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|[^:])\/\/.*$/gm, '$1');

describe('the script is read-only and holds no customer', () => {
  const file = 'buckets-report.ts';
  const FORBIDDEN = /\b(customer\w*|fullName|rawPhone|phone\w*|address\w*|city|receiver\w*|email|note|party)\b/i;

  it('names no customer, receiver or free-text column', () => {
    const hit = code(file).match(FORBIDDEN);
    expect(hit, hit ? `found «${hit[0]}»` : '').toBeNull();
  });

  it('never uses include, and every findMany names its columns', () => {
    const src = code(file);
    expect(src).not.toMatch(/\binclude\s*:/);
    const calls = [...src.matchAll(/\.findMany\(\{/g)];
    expect(calls.length).toBeGreaterThan(10);
    for (const m of calls) {
      // The object literal of the call, up to its matching brace.
      let depth = 0;
      let end = m.index! + m[0].length - 1;
      for (; end < src.length; end++) {
        if (src[end] === '{') depth++;
        if (src[end] === '}' && --depth === 0) break;
      }
      expect(src.slice(m.index, end), 'a findMany without select').toMatch(/\bselect\s*:/);
    }
    expect(src).not.toMatch(/\.(findFirst|findUnique|findFirstOrThrow|findUniqueOrThrow)\(/);
  });

  it('selects only the columns it needs — an allow-list, so a money, customer or free-text column cannot be added without this test saying so', () => {
    const src = code(file);
    const ALLOWED = new Set([
      // identity and counts
      'id', 'name', 'orderNumber', 'productId', 'orderId', 'variantId', 'warehouseId', 'companyId', 'quantity', 'freeQuantity', 'reservedQty', 'deliveredQty',
      'expectedQty', 'quantityRemaining', 'onHand', 'pieceNo', 'label',
      // states and times
      'shippingStatus', 'createdAt', 'updatedAt', 'shippedAt', 'deliveredAt', 'returnedAt', 'inspectedAt', 'decidedAt', 'labelPrintedAt',
      // the diagnostics' switches and the road
      'pieceCorrection', 'successorProductId', 'variantOptions', 'inTransitTransferId', 'referenceId',
      // relations and the words of a nested query
      'items', 'order', 'variants', 'select', 'where', 'in', 'not',
    ]);
    const used = new Set<string>();
    for (const m of src.matchAll(/\bselect\s*:\s*\{/g)) {
      let depth = 0;
      let end = m.index! + m[0].length - 1;
      const start = end;
      for (; end < src.length; end++) {
        if (src[end] === '{') depth++;
        if (src[end] === '}' && --depth === 0) break;
      }
      for (const k of src.slice(start, end + 1).matchAll(/(?<![\w.])(\w+)\s*:/g)) used.add(k[1]);
    }
    expect(used.size).toBeGreaterThan(15);
    expect([...used].filter((k) => !ALLOWED.has(k))).toEqual([]);
  });

  it('has no way to write: no create/update/delete/upsert, no raw SQL but the read-only start and one clock read', () => {
    const src = code(file);
    // any method whose name says create / update / upsert / delete (createManyAndReturn, updateManyAndReturn…), by dot or by bracket
    expect(src).not.toMatch(/\.\w*(create|update|upsert|delete)\w*\(|\[\s*['"`]\w*(create|update|upsert|delete)/i);
    expect(src).not.toMatch(/\$queryRawUnsafe|\$executeRaw`/);
    const starts = [...src.matchAll(/\$executeRawUnsafe\(([^)]*)\)/g)];
    expect(starts).toHaveLength(1);
    expect(starts[0][1].trim()).toBe('READ_ONLY_START');
    const clocks = [...src.matchAll(/\$queryRaw<[^>]*>`([^`]*)`/g)];
    expect(clocks).toHaveLength(1);
    expect(clocks[0][1]).toBe('SELECT clock_timestamp() AS now');
  });

  it('opens its transaction with the read-only start as the very first statement, and uses the baseline\'s own constant', () => {
    const src = code(file);
    expect(src).toMatch(/import \{ READ_ONLY_START \} from '\.\.\/erp\/baseline'/);
    const open = src.indexOf('client.$transaction(');
    const first = src.indexOf('tx.$executeRawUnsafe(READ_ONLY_START)');
    const anyTx = src.indexOf('tx.', open + 'client.$transaction('.length + 20);
    expect(open).toBeGreaterThan(-1);
    expect(first).toBeGreaterThan(open);
    expect(first).toBe(anyTx);
    expect(READ_ONLY_START).toBe('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY');
  });

  it('computes no bucket of its own: the figures are stock-buckets.ts\'s', () => {
    const src = code(file);
    expect(src).toMatch(/from '\.\.\/\.\.\/src\/lib\/stock-buckets'/);
    expect(src).toMatch(/bucketsForProducts\(/);
    expect(src).toMatch(/bucketsForVariants\(/);
    expect(src).not.toMatch(/bucketsOf\(/);
  });

  it('reads only inside the transaction: no `client.` read besides opening it', () => {
    const src = code(file);
    const uses = [...src.matchAll(/\bclient\.([a-zA-Z$]+)/g)].map((m) => m[1]);
    expect(uses.filter((u) => u !== '$transaction' && u !== '$disconnect')).toEqual([]);
  });
});

// ───────────────────────── on a scratch PostgreSQL ─────────────────────────

const URL_ = process.env.BUCKETS_REPORT_TEST_DATABASE_URL;
const scratch = (() => {
  if (!URL_) return false;
  const u = new URL(URL_);
  return ['localhost', '127.0.0.1'].includes(u.hostname) && decodeURIComponent(u.pathname.slice(1)).startsWith('scratch_');
})();
if (URL_ && !scratch) throw new Error('BUCKETS_REPORT_TEST_DATABASE_URL must be on localhost with a database named scratch_*');
if (scratch) process.env.DATABASE_URL = URL_;

describe.skipIf(!scratch)('on the fixture database', () => {
  const db = new PrismaClient({ datasourceUrl: URL_ });
  const tag = randomUUID().slice(0, 8);
  // Stand-in values for the orders' customer row, which the schema demands; the test asserts none of them reaches the report.
  const SECRET_NAME = `زبون-اختبار-${tag}`;
  const SECRET_PHONE = `7700${tag}`;
  const SECRET_ADDRESS = `عنوان-${tag}`;
  const SECRET_CITY = `مدينة-${tag}`;
  const SECRET_NOTE = `ملاحظة-سرّية-${tag}`;
  const ids = {} as Record<string, string>;
  const orderIds: Record<string, string> = {};
  let seq = 0;

  const DAY = 86_400_000;
  const ago = (days: number) => new Date(Date.now() - days * DAY);

  /** One order with one line of the product (and its pieces by colour). Everything a state needs, nothing it does not. */
  async function order(
    name: string,
    spec: {
      shippingStatus: string;
      reserved: number;
      quantity: number;
      pieces: [colour: 'navy' | 'grey', units: number][];
      warehouse?: boolean;
      shippedAt?: Date | null;
      returnedAt?: Date | null;
      deliveredQty?: number | null;
      batch?: 'SHIPPED' | null;
      sale?: boolean;
      receipt?: { expected: number; received: number; damaged?: number };
      product?: string;
    }
  ) {
    seq++;
    const number = `BR-${tag}-${name}`;
    const o = await db.order.create({
      data: {
        companyId: ids.company, countryId: ids.country, storeId: ids.store, orderNumber: number, merchantRef: number, regionId: ids.region, customerId: ids.customer,
        productId: spec.product ?? ids.product, quantity: spec.quantity, sellingPrice: 20, shippingCost: 0, totalAmount: 20 * spec.quantity, currency: 'USD', estimatedCostOfGoods: 0,
        source: 'Manual', status: 'CONFIRMED', confirmationStatus: 'CONFIRMED', shippingStatus: spec.shippingStatus,
        sourceWarehouseId: spec.warehouse === false ? null : ids.warehouse,
        shippedAt: spec.shippedAt ?? null, returnedAt: spec.returnedAt ?? null,
        ...(spec.batch ? { shippingBatchId: ids.batch } : {}),
        createdAt: new Date(Date.UTC(2026, 11, 1, 0, seq)),
      },
    });
    orderIds[name] = o.id;
    const item = await db.orderItem.create({
      data: {
        companyId: ids.company, orderId: o.id, productId: spec.product ?? ids.product, productName: 'منتج التقرير', quantity: spec.quantity, reservedQty: spec.reserved,
        deliveredQty: spec.deliveredQty ?? null, unitPrice: 20, lineTotal: 20 * spec.quantity,
      },
    });
    let n = 0;
    for (const [colour, units] of spec.pieces) {
      n++;
      await db.orderItemVariant.create({
        data: {
          companyId: ids.company, orderId: o.id, orderItemId: item.id, productId: spec.product ?? ids.product, variantId: colour === 'navy' ? ids.navy : ids.grey,
          label: colour, quantity: units, createdAt: new Date(Date.UTC(2026, 11, 1, 0, seq, n)),
        },
      });
    }
    if (spec.sale) {
      await db.inventoryMovement.create({
        data: { companyId: ids.company, productId: spec.product ?? ids.product, type: 'SALE', quantity: -spec.quantity, referenceId: o.id, reason: 'اختبار', balanceAfter: 0 },
      });
    }
    if (spec.receipt) {
      await db.returnReceipt.create({
        data: {
          companyId: ids.company, orderId: o.id, expectedQty: spec.receipt.expected, receivedQty: spec.receipt.received, damagedQty: spec.receipt.damaged ?? 0,
          inspectedById: ids.user, inspectedAt: ago(2), note: SECRET_NOTE,
        },
      });
    }
    return o;
  }

  beforeAll(async () => {
    const company = await db.company.create({ data: { name: `PR2-${tag}` } });
    const country = await db.country.create({ data: { companyId: company.id, code: 'ZZ', name: 'بلد الاختبار', currencyCode: 'USD' } });
    const region = await db.region.create({ data: { countryId: country.id, name: 'منطقة' } });
    const store = await db.store.create({ data: { companyId: company.id, countryId: country.id, name: `متجر ${tag}`, slug: `pr2-${tag}` } });
    const warehouse = await db.warehouse.create({ data: { companyId: company.id, countryId: country.id, name: `مخزن ${tag}` } });
    const user = await db.user.create({ data: { companyId: company.id, email: `pr2-${tag}@example.invalid`, passwordHash: 'x', name: 'مستلم', role: 'ADMIN' } });
    const product = await db.product.create({ data: { companyId: company.id, storeId: store.id, name: `منتج التقرير ${tag}`, sku: `PR2-${tag}`, basePrice: 20, status: 'ACTIVE' } });
    // 50 on the shelf; the colours add up to 55 (the case of 13/12: the colours say more than the batches).
    const navy = await db.productVariant.create({ data: { companyId: company.id, productId: product.id, optionValues: '["n"]', label: 'كحلي', onHand: 30 } });
    const grey = await db.productVariant.create({ data: { companyId: company.id, productId: product.id, optionValues: '["g"]', label: 'رمادي', onHand: 25 } });
    await db.productionBatch.create({
      data: { companyId: company.id, storeId: store.id, productId: product.id, batchNumber: `PR2-${tag}`, quantityProduced: 50, quantityRemaining: 50, costPerUnit: 3, warehouseId: warehouse.id },
    });
    const batch = await db.shippingBatch.create({ data: { companyId: company.id, storeId: store.id, batchNumber: `PR2-${tag}`, status: 'SHIPPED', createdById: user.id, shippedAt: ago(1) } });
    const customer = await db.customer.create({
      data: { companyId: company.id, storeId: store.id, fullName: SECRET_NAME, phone: SECRET_PHONE, rawPhone: SECRET_PHONE, address: SECRET_ADDRESS, city: SECRET_CITY, country: 'ZZ', totalOrders: 1 },
    });
    Object.assign(ids, { company: company.id, country: country.id, region: region.id, store: store.id, warehouse: warehouse.id, product: product.id, navy: navy.id, grey: grey.id, customer: customer.id, user: user.id, batch: batch.id });

    // The world — every state the report speaks of, with its own number. Units are written so each figure can be added up by hand below.
    await order('BOOKED', { shippingStatus: 'READY_FOR_SHIPPING', reserved: 5, quantity: 5, pieces: [['navy', 3], ['grey', 2]] }); // booked 5
    await order('COURIER', { shippingStatus: 'SHIPPED', shippedAt: ago(4), reserved: 4, quantity: 4, pieces: [['navy', 4]] }); // with the courier 4
    await order('NOWH', { shippingStatus: 'SHIPPED', shippedAt: ago(6), reserved: 1, quantity: 1, pieces: [['grey', 1]], warehouse: false }); // with the courier 1, no warehouse
    await order('RETURNING', { shippingStatus: 'RETURNED', shippedAt: ago(9), returnedAt: ago(5), reserved: 3, quantity: 3, pieces: [['grey', 3]] }); // coming back 3, held
    await order('SEALED', { shippingStatus: 'READY_FOR_PICKUP', reserved: 2, quantity: 2, pieces: [['navy', 2]], batch: 'SHIPPED' }); // handed over by its trolley alone, no stamp: with the courier 2
    await order('DELIVERED', { shippingStatus: 'DELIVERED', reserved: 0, quantity: 2, pieces: [['navy', 2]], sale: true }); // delivered 2, in the books
    await order('NOSALE', { shippingStatus: 'DELIVERED', reserved: 0, quantity: 3, pieces: [['grey', 3]] }); // delivered 3, NO sale line
    await order('PARTIAL', { shippingStatus: 'PARTIALLY_DELIVERED', reserved: 0, quantity: 3, deliveredQty: 1, pieces: [['navy', 3]], sale: true }); // kept 1, refused 2 coming back
    await order('ODD', { shippingStatus: 'PARTIALLY_DELIVERED', reserved: 0, quantity: 2, deliveredQty: null, pieces: [['grey', 2]], sale: true }); // STK-14: no quantity settled
    await order('BELOW', { shippingStatus: 'READY_FOR_SHIPPING', reserved: 1, quantity: 4, pieces: [['navy', 4]] }); // STK-15: holds 1 of 4
    await order('EMPTY', { shippingStatus: 'RETURNED', returnedAt: ago(7), reserved: 0, quantity: 2, pieces: [['grey', 2]], receipt: { expected: 2, received: 0 } }); // counted empty, never consumed
    // Decoys — each must stay OUT of the list it resembles (no figure changes: they hold nothing).
    await order('DAMAGED', { shippingStatus: 'RETURNED', returnedAt: ago(3), reserved: 0, quantity: 2, pieces: [['grey', 2]], receipt: { expected: 2, received: 0, damaged: 2 } }); // counted: two broken pieces, so not «فاضي»
    await order('STAMPED', { shippingStatus: 'READY_FOR_PICKUP', shippedAt: ago(2), reserved: 0, quantity: 1, pieces: [['navy', 1]], batch: 'SHIPPED' }); // on the handed-over trolley WITH its own stamp: not «بلا ختم»
  }, 60_000);

  afterAll(() => db.$disconnect());

  const mine = (r: BucketsReport) => r.products.filter((p) => p.productId === ids.product);
  const rows = (r: BucketsReport, code: AnomalyCode) => r.anomalies.find((a) => a.code === code)!;
  const numbers = (a: Anomaly) => a.rows.map((x) => x.orderNumber).sort();
  const n = (name: string) => `BR-${tag}-${name}`;

  it('tells the product\'s buckets by the reader\'s own rules, adding up by hand', async () => {
    const r = await takeBucketsReport(db, { storeId: ids.store });
    const [p] = mine(r);
    expect(mine(r)).toHaveLength(1);
    // held = booked 5 + courier 4 + no-warehouse 1 + returning 3 + sealed 2 + below 1 = 16. Shelf 50.
    expect(p.onHand).toBe(50);
    expect(p.total.free).toBe(50 - 16);
    // shipped while held: with the courier 4 + 1 + 2 = 7; coming back (held) 3.
    expect(p.total.shipped).toMatchObject({ withCourier: 7, returning: 3 });
    expect(p.total.booked).toBe(16 - 10); // 5 booked + 1 held below its quantity
    expect(p.total.inWarehouse).toBe(50 - 10);
    // The two consumed parcels coming back: 2 refused of the partial parcel, and the odd one (2) — «راجع» both.
    expect(p.total.shipped.owedBack).toBe(2 + 2);
    expect(p.total.owned).toBe(50 + 4);
    expect(p.warehouses).toHaveLength(1);
    expect(p.warehouses[0]).toMatchObject({ warehouseId: ids.warehouse, onHand: 50 });
    // The no-warehouse order holds 1 and has the courier; it shows apart, never inside a warehouse's row.
    expect(p.noWarehouse).toMatchObject({ booked: 0, shipped: expect.objectContaining({ withCourier: 1 }) });
    expect(p.warehouses[0].buckets.shipped.withCourier).toBe(6);
  });

  it('counts the odd parcel once — «راجع» — and says ⚠️ with its order number (STK-14)', async () => {
    const r = await takeBucketsReport(db, { storeId: ids.store });
    const a = rows(r, 'PARTIAL_NO_QUANTITY');
    expect(numbers(a)).toEqual([n('ODD')]);
    expect(a.units).toBe(2);
    expect(a.level).toBe('WARN');
    expect(a.fixAr).toContain('🔧');
    expect(mine(r)[0].warnings.partialNoQuantity).toBe(2);
    // Delivered = DELIVERED 2 + NOSALE 3 + the kept piece of PARTIAL 1; the odd parcel's 2 are not in it.
    expect(mine(r)[0].total.delivered).toBe(2 + 3 + 1);
  });

  it('counts what the owed-back read scans and what it keeps (STK-9): every order in a state a parcel can come back from, and the ones with no receipt and no hold', async () => {
    const r = await takeBucketsReport(db, { storeId: ids.store });
    // in a courier state that is not DELIVERED: COURIER, NOWH, RETURNING, PARTIAL, ODD, EMPTY, DAMAGED — the others are in the building or delivered
    // kept: no receipt and nothing held — PARTIAL and ODD only
    expect(r.candidates).toEqual([{ storeId: ids.store, storeName: expect.any(String), orders: 2, scanned: 7 }]);
  });

  it('lists every other note, by order number only', async () => {
    const r = await takeBucketsReport(db, { storeId: ids.store });
    expect(numbers(rows(r, 'HELD_BELOW_QUANTITY'))).toEqual([n('BELOW')]);
    expect(rows(r, 'HELD_BELOW_QUANTITY').rows[0]).toMatchObject({ units: 3, detail: '1 محجوز من 4' });
    expect(numbers(rows(r, 'HANDED_NO_WAREHOUSE'))).toEqual([n('NOWH')]);
    expect(numbers(rows(r, 'DELIVERED_NO_SALE'))).toEqual([n('NOSALE')]);
    // Coming back, nobody here counted: the held returned parcel (3), the refused units of the partial one (2), the odd one (2) — oldest first.
    const back = rows(r, 'RETURNING_NOT_RECEIVED');
    expect(numbers(back)).toEqual([n('ODD'), n('PARTIAL'), n('RETURNING')].sort());
    expect(back.rows[0].orderNumber).toBe(n('RETURNING'));
    expect(back.rows[0].ageDays).toBe(5);
    // the units are the desk's own count (`lineUnitsBack`): the whole line for a held return, only the refused part of a settled partial parcel, the whole line of the odd one
    expect(Object.fromEntries(back.rows.map((x) => [x.orderNumber, x.units]))).toEqual({ [n('RETURNING')]: 3, [n('PARTIAL')]: 2, [n('ODD')]: 2 });
    expect(numbers(rows(r, 'RECEIVED_EMPTY'))).toEqual([n('EMPTY')]);
    expect(rows(r, 'RECEIVED_EMPTY').rows[0].detail).toContain('ما انستهلك');
    expect(numbers(rows(r, 'ON_SEALED_BATCH_NO_STAMP'))).toEqual([n('SEALED')]);
    const colours = rows(r, 'COLOURS_VS_BATCHES');
    expect(colours.total).toBe(1);
    expect(colours.rows[0]).toMatchObject({ units: 5 });
    expect(mine(r)[0].colours).toEqual({ batches: 50, colours: 55, difference: 5 });
  });

  it('gives each combination its own four and the gap to the product', async () => {
    const r = await takeBucketsReport(db, { storeId: ids.store });
    const [p] = mine(r);
    expect(p.combinations.map((c) => c.label).sort()).toEqual(['رمادي', 'كحلي']);
    const navy = p.combinations.find((c) => c.variantId === ids.navy)!;
    // navy: onHand 30; held 3 (booked) + 4 (courier) + 2 (sealed) + 4 (below: the pieces say 4 though the line holds 1) = 13.
    expect(navy.onHand).toBe(30);
    expect(navy.buckets.free).toBe(30 - 13);
    expect(navy.buckets.shipped.withCourier).toBe(4 + 2);
    expect(p.unattributed).not.toBeNull();
  });

  it('ties off the doors it names: a filter shows the product it asked for, and a name that matches nothing shows none', async () => {
    const r = await takeBucketsReport(db, { storeId: ids.store, name: 'ما-في-هيك-منتج' });
    expect(r.products).toEqual([]);
    const one = await takeBucketsReport(db, { storeId: ids.store, productIds: [ids.product] });
    expect(one.products.map((x) => x.productId)).toEqual([ids.product]);
  });

  it('writes nothing: the first statement makes the transaction read-only, and the database refuses a write after it', async () => {
    const log = new PrismaClient({ datasourceUrl: URL_, log: [{ emit: 'event', level: 'query' }] });
    const seen: string[] = [];
    log.$on('query', (e: { query: string }) => seen.push(e.query));
    await takeBucketsReport(log, { storeId: ids.store });
    await log.$disconnect();
    const statements = seen.filter((q) => !/^(BEGIN|COMMIT)\b/i.test(q));
    expect(statements[0]).toBe(READ_ONLY_START);
    expect(seen.some((q) => /^\s*(INSERT|UPDATE|DELETE)\b/i.test(q))).toBe(false);

    const batch = await db.productionBatch.findFirstOrThrow({ where: { productId: ids.product }, select: { id: true, quantityRemaining: true } });
    await expect(
      db.$transaction(async (tx) => {
        await tx.$executeRawUnsafe(READ_ONLY_START);
        await tx.productionBatch.update({ where: { id: batch.id }, data: { quantityRemaining: 1 } });
      })
    ).rejects.toThrow(/read-only/i);
    const after = await db.productionBatch.findUniqueOrThrow({ where: { id: batch.id }, select: { quantityRemaining: true } });
    expect(after.quantityRemaining).toBe(batch.quantityRemaining);
  });

  it('no customer name, phone, address, city or note reaches the report, in either form', async () => {
    const r = await takeBucketsReport(db, { storeId: ids.store });
    const text = JSON.stringify(r) + renderReport(r);
    for (const secret of [SECRET_NAME, SECRET_PHONE, SECRET_ADDRESS, SECRET_CITY, SECRET_NOTE]) expect(text).not.toContain(secret);
  });

  it('another store\'s orders change none of it', async () => {
    const before = await takeBucketsReport(db, { storeId: ids.store });
    const other = await db.store.create({ data: { companyId: ids.company, countryId: ids.country, name: `ثاني ${tag}`, slug: `pr2b-${tag}` } });
    const stranger = await db.order.create({
      data: {
        companyId: ids.company, countryId: ids.country, storeId: other.id, orderNumber: `BR-${tag}-STRANGER`, merchantRef: `BR-${tag}-STRANGER`, regionId: ids.region, customerId: ids.customer,
        productId: ids.product, quantity: 9, sellingPrice: 20, shippingCost: 0, totalAmount: 180, currency: 'USD', estimatedCostOfGoods: 0, source: 'Manual', status: 'CONFIRMED',
        confirmationStatus: 'CONFIRMED', shippingStatus: 'PARTIALLY_DELIVERED',
      },
    });
    await db.orderItem.create({ data: { companyId: ids.company, orderId: stranger.id, productId: ids.product, productName: 'غريب', quantity: 9, reservedQty: 0, unitPrice: 20, lineTotal: 180 } });
    const after = await takeBucketsReport(db, { storeId: ids.store });
    expect(after.products).toEqual(before.products);
    expect(after.anomalies.map((a) => a.total)).toEqual(before.anomalies.map((a) => a.total));
  });
});
