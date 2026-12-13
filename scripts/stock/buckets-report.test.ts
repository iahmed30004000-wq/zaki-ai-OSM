/**
 * THE BUCKETS REPORT'S TESTS (stock «مشحون», PR-2).
 *
 *   · Pure — run in CI with the rest: the page is told from a report object (the hoodie case's own numbers), and a scan of the
 *     script's source proves it can neither write nor read a customer column nor leave the read-only start (the scan is of the
 *     SELECTS, so a column added later is caught the day it is typed).
 *   · Database — run only against a scratch PostgreSQL: set `BUCKETS_REPORT_TEST_DATABASE_URL` to a URL on localhost whose
 *     database name starts with `scratch_` and whose migrations are applied (`isScratchUrl` below is the kit's own gate,
 *     `assertScratchUrl` in `scripts/verify-on-postgres/lib.mjs`, as a question: it also refuses the query parameters that redirect a connection).
 *     Without it these tests are skipped, so CI (which has no PostgreSQL in the vitest job) stays green; the `verify-on-postgres`
 *     job runs them through `scripts/verify-on-postgres/stock-buckets-report.mjs`.
 */
import { mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PrismaClient } from '@prisma/client';
import { READ_ONLY_START } from '../erp/baseline';
import { bucketsOf, type StockBuckets } from '../../src/lib/stock-buckets';
import {
  ageInDays,
  LOCK_TIMEOUT,
  NO_PRODUCT,
  openSnapshot,
  optionLines,
  parseArgs,
  renderReport,
  STATEMENT_TIMEOUT,
  takeBucketsReport,
  writeReport,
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
  it('says the legend as it is: «متاح = على الرف − كل الماسك» (never «الكل − كل الماسك», which is false once a consumed parcel is owed back)', () => {
    const text = renderReport(empty());
    expect(text).toContain('متاح = على الرف − كل الماسك');
    expect(text).not.toContain('متاح = الكل − كل الماسك');
  });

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

  it('lists each note with its fix (🔧), by order number, in the order given (the builder sorts, the database test pins it), and says how many more there are', () => {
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
    // no shelf of its own: «متاح / بالمستودع / الكل» are «—», never a held count minus nothing (-4 would read like an oversell)
    expect(text).toContain('| بلا مخزن بعد | — | — | 0 | 4 (مع المندوب 4 · راجع 0 · راجع من طرد مستهلَك 0) | — | — | — |');
    expect(text).not.toContain('| -4 |');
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

describe('the page never falls back to an id', () => {
  it('says «غير معروف» for a successor product outside the report, a store the list does not hold, a warehouse or a colour with no name', () => {
    const text = renderReport({
      ...empty(),
      scope: { storeId: 'store-id-777', productIds: null, name: null, all: false, limit: 50 },
      stores: [],
      diagnostics: {
        ...empty().diagnostics,
        switches: [{ productId: 'prod-id-888', productName: 'هودي', pieceCorrection: true, successorProductId: 'succ-id-555', successorName: null, options: [] }],
      },
    });
    for (const id of ['store-id-777', 'prod-id-888', 'succ-id-555']) expect(text).not.toContain(id);
    expect(text).toContain(`رابط الخليفة شغّال ← ${NO_PRODUCT}`);
    expect(text).toContain('(متجر غير معروف)');
  });
});

describe('the command line is read strictly', () => {
  it('reads every option, as `--flag value` and as `--flag=value`', () => {
    expect(parseArgs([])).toEqual({ productIds: [], all: false, json: false });
    expect(parseArgs(['--store', 's1', '--product', 'a', '--product=b', '--name=هودي', '--all', '--json', '--limit', '20', '--out', 'tmp/x'])).toEqual({
      storeId: 's1',
      productIds: ['a', 'b'],
      name: 'هودي',
      all: true,
      json: true,
      limit: 20,
      out: 'tmp/x',
    });
    // a name that really starts with dashes is said with `=`
    expect(parseArgs(['--name=--x']).name).toBe('--x');
  });

  it('refuses what it cannot read — a typo must never become the widest run there is — and says why', () => {
    const bad: [args: string[], why: RegExp][] = [
      [['--nmae', 'x'], /غير معروف/], // unknown option
      [['--nmae', '5'], /غير معروف/], // …with a value that would pass for `--limit`
      [['--name'], /بدّو قيمة/], // no value at the end
      [['--name', '--all'], /بدّو قيمة/], // the value forgotten, the next option read as it
      [['--name='], /بدّو قيمة/], // empty value
      [['هودي'], /مش خيار/], // a bare word
      [['--all=1'], /ما بياخد قيمة/], // a switch has no value
      [['--store', 'a', '--store', 'b'], /مرتين/], // one value, said twice
      [['--limit', 'abc'], /رقم صحيح/],
      [['--limit=1.5'], /رقم صحيح/],
      [['--out'], /بدّو قيمة/],
    ];
    for (const [args, why] of bad) {
      let message = '';
      try {
        parseArgs(args);
      } catch (e) {
        message = e instanceof Error ? e.message : String(e);
      }
      expect(message, `«${args.join(' ')}» should be refused`).toMatch(why);
      expect(message, 'a refusal is said in Arabic').toMatch(/[\u0600-\u06FF]/);
    }
  });
});

describe('the report written to disk is private', () => {
  // POSIX permission bits: on Windows `mode & 0o077` is never 0 (the file system has no such bits), so the question cannot be asked there — the runbook says so.
  it.skipIf(process.platform === 'win32')('makes the folder and both files unreadable to anyone but whoever ran it (the shop\'s own stock figures)', () => {
    const root = mkdtempSync(join(tmpdir(), 'buckets-report-'));
    try {
      const dir = writeReport(root, empty());
      expect(statSync(dir).mode & 0o077, 'the folder').toBe(0);
      for (const file of ['report.json', 'report.md']) expect(statSync(join(dir, file)).mode & 0o077, file).toBe(0);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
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
  // Substrings, not whole words: `shippingAddress`, `recipientName`, `notes`, `raw_phone` all say what they are. No such word appears in the script today.
  const FORBIDDEN = /(customer|full_?name|raw_?phone|phone|address|receiver|recipient|e_?mail|note|party|city|contact|mobile|whatsapp|street|district|governorate|postal)/i;

  it('names no customer, receiver or free-text column', () => {
    const hit = code(file).match(FORBIDDEN);
    expect(hit, hit ? `found «${hit[0]}»` : '').toBeNull();
  });

  it('never uses include, never asks a relation whole, and every findMany names its columns', () => {
    const src = code(file);
    expect(src).not.toMatch(/\binclude\s*:/);
    // a relation selected with `true` returns EVERY column of it — past the allow-list below, which only sees keys it is told to look at
    expect(src).not.toMatch(/\b(?:order|items|addOns|variants|product|customer|returnReceipt|warehouse|store|company)\s*:\s*true\b/);
    const calls = [...src.matchAll(/\.findMany\(\{/g)];
    expect(calls.length).toBeGreaterThan(10);
    // a call whose argument is a variable (`findMany(opts)`) would hide its columns from the scan below: every call is an object literal
    expect([...src.matchAll(/\.findMany\(/g)].length).toBe(calls.length);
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
      'items', 'addOns', 'order', 'variants', 'returnReceipt', 'select', 'where', 'in', 'not',
      // the diagnostics' grouped reads: what was corrected, by which door, from which colour to which
      'source', 'fromLabel', 'toLabel', '_all',
    ]);
    const used = new Set<string>();
    // Every column the script can READ is named in one of three places: a `select: {…}`, an aggregate (`_sum/_min/_max/_avg/_count: {…}`) or a `by: […]` of a groupBy.
    for (const m of src.matchAll(/\b(?:select|_sum|_min|_max|_avg|_count)\s*:\s*\{/g)) {
      let depth = 0;
      let end = m.index! + m[0].length - 1;
      const start = end;
      for (; end < src.length; end++) {
        if (src[end] === '{') depth++;
        if (src[end] === '}' && --depth === 0) break;
      }
      for (const k of src.slice(start, end + 1).matchAll(/(?<![\w.])(\w+)\s*:/g)) used.add(k[1]);
    }
    for (const m of src.matchAll(/\bby\s*:\s*\[([^\]]*)\]/g)) for (const k of m[1].matchAll(/['"`](\w+)['"`]/g)) used.add(k[1]);
    expect(used.size).toBeGreaterThan(15);
    expect([...used].filter((k) => !ALLOWED.has(k))).toEqual([]);
  });

  it('has no way to write: no create/update/delete/upsert, no raw SQL but the read-only start, the two timeouts and one clock read', () => {
    const src = code(file);
    // any method whose name says create / update / upsert / delete (createManyAndReturn, updateManyAndReturn…), by dot or by bracket
    expect(src).not.toMatch(/\.\w*(create|update|upsert|delete)\w*\(|\[\s*['"`]\w*(create|update|upsert|delete)/i);
    // EVERY raw call, in any form (tagged, called, Unsafe, executeRaw…): exactly these three, in this order, and nothing else anywhere in the file
    expect([...src.matchAll(/\$(?:queryRaw|executeRaw)\w*/g)].map((m) => m[0])).toEqual(['$executeRawUnsafe', '$queryRaw', '$queryRaw']);
    expect(src.match(/\$executeRawUnsafe\(([^)]*)\)/)![1].trim()).toBe('READ_ONLY_START');
    const tagged = [...src.matchAll(/\$queryRaw(?:<[^>]*>)?`([^`]*)`/g)].map((m) => m[1].replace(/\s+/g, ' ').trim());
    expect(tagged).toEqual([
      "SELECT set_config('lock_timeout', ${LOCK_TIMEOUT}, true), set_config('statement_timeout', ${STATEMENT_TIMEOUT}, true)",
      'SELECT clock_timestamp() AS now',
    ]);
  });

  it('never falls back to an id for a name it cannot find (the page says «غير معروف»)', () => {
    expect(code(file)).not.toMatch(/\?\?\s*(?:[\w$]+\??\.)*[\w$]*(?:productId|variantId|warehouseId|storeId|ProductId|\bid)\b/);
  });

  it('opens its transaction with the read-only start as the very first statement (through `openSnapshot`), and uses the baseline\'s own constant', () => {
    const src = code(file);
    expect(src).toMatch(/import \{ READ_ONLY_START \} from '\.\.\/erp\/baseline'/);
    // the transaction's callback does nothing before it opens the snapshot…
    const open = src.indexOf('client.$transaction(');
    expect(open).toBeGreaterThan(-1);
    const callback = src.indexOf('async (tx) => {', open);
    expect(src.slice(callback, callback + 120).replace(/\s+/g, ' ')).toContain('async (tx) => { const takenAt = await openSnapshot(tx);');
    // …and the snapshot's own first statement is the read-only start, before the timeouts and the clock
    const body = src.slice(src.indexOf('export async function openSnapshot'));
    const first = body.indexOf('tx.$executeRawUnsafe(READ_ONLY_START)');
    expect(first).toBeGreaterThan(-1);
    expect(body.indexOf('tx.')).toBe(first);
    expect(first).toBeLessThan(body.indexOf('set_config'));
    expect(first).toBeLessThan(body.indexOf('clock_timestamp'));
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

/**
 * THE KIT'S GATE, as a question (`assertScratchUrl`, `scripts/verify-on-postgres/lib.mjs`): a PostgreSQL URL, on this machine, to a database whose
 * name starts with `scratch_`, carrying no query parameter that libpq (and Prisma after it) lets override the address.
 */
const isScratchUrl = (raw: string): boolean => {
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    return false;
  }
  if (u.protocol !== 'postgresql:' && u.protocol !== 'postgres:') return false;
  if (!['localhost', '127.0.0.1', '[::1]'].includes(u.hostname)) return false;
  if (['host', 'hostaddr', 'dbname', 'service'].some((k) => u.searchParams.has(k))) return false;
  return decodeURIComponent(u.pathname.replace(/^\//, '')).startsWith('scratch_');
};

describe('the database gate', () => {
  it('is the kit\'s: this machine, a scratch_ database, and no parameter that redirects the connection', () => {
    for (const ok of ['postgresql://test-u:test-p@127.0.0.1:54329/scratch_zaki', 'postgres://test-u:test-p@localhost/scratch_x?schema=public', 'postgresql://test-u:test-p@[::1]:5432/scratch_x']) expect(isScratchUrl(ok), ok).toBe(true);
    for (const bad of [
      'postgresql://test-u:test-p@db.example.com/scratch_x',
      'postgresql://test-u:test-p@127.0.0.1/zaki',
      'postgresql://test-u:test-p@127.0.0.1/scratch_x?host=db.example.com',
      'postgresql://test-u:test-p@127.0.0.1/scratch_x?hostaddr=10.0.0.5',
      'postgresql://test-u:test-p@127.0.0.1/scratch_x?dbname=production',
      'postgresql://test-u:test-p@127.0.0.1/scratch_x?service=production',
      'mysql://test-u:test-p@127.0.0.1/scratch_x',
      'not a url',
      // the name must START with `scratch_`, in lower case, and must be there at all
      'postgresql://test-u:test-p@127.0.0.1/SCRATCH_x',
      'postgresql://test-u:test-p@127.0.0.1/prod_scratch_x',
      'postgresql://test-u:test-p@127.0.0.1/',
      'postgresql://test-u:test-p@127.0.0.1',
      // a second `@`: the host is what comes after the LAST one, so «localhost» here is only part of the password
      'postgresql://test-u:test-p@localhost@evil.example/scratch_x',
    ]) {
      expect(isScratchUrl(bad), bad).toBe(false);
    }
  });
});

const URL_ = process.env.BUCKETS_REPORT_TEST_DATABASE_URL;
const scratch = Boolean(URL_) && isScratchUrl(URL_!);
if (URL_ && !scratch) throw new Error('BUCKETS_REPORT_TEST_DATABASE_URL must be on localhost, a database named scratch_*, and carry no host/hostaddr/dbname/service parameter');
if (scratch) process.env.DATABASE_URL = URL_;

// The kit's script says it wants the database tests (`BUCKETS_REPORT_REQUIRE_DB=1`): a gate that quietly refused the URL would otherwise skip every one of them and still exit 0.
describe('when the kit asks for the database tests', () => {
  it('they were not skipped', () => {
    if (process.env.BUCKETS_REPORT_REQUIRE_DB === '1') expect(scratch, 'the database tests were skipped although the kit asked for them').toBe(true);
    else expect(process.env.BUCKETS_REPORT_REQUIRE_DB).not.toBe('1');
  });
});

describe.skipIf(!scratch)('on the fixture database', () => {
  const db = new PrismaClient({ datasourceUrl: URL_ });
  const tag = randomUUID().slice(0, 8);
  // Stand-in values for the orders' customer row, which the schema demands; the test asserts none of them reaches the report.
  const SECRET_NAME = `زبون-اختبار-${tag}`;
  const SECRET_PHONE = `7700${tag}`;
  const SECRET_ADDRESS = `عنوان-${tag}`;
  const SECRET_CITY = `مدينة-${tag}`;
  const SECRET_NOTE = `ملاحظة-سرّية-${tag}`;
  // The ORDER's own free-text columns (not the customer row's) — written on every fixture order; none may reach the report either.
  const SECRET_ORDER_TEXT = {
    customerNotes: `ملاحظة-زبون-${tag}`,
    internalNotes: `ملاحظة-داخلية-${tag}`,
    deliveryAddress: `عنوان-الطلب-${tag}`,
    shippingNote: `ملاحظة-شحن-${tag}`,
    deliveryNote: `ملاحظة-توصيل-${tag}`,
    rejectionNote: `ملاحظة-رفض-${tag}`,
  };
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
      /** `true`: a SALE line for the line's product; or the products whose SALE lines the order has (an add-on's product too). */
      sale?: boolean | string[];
      receipt?: { expected: number; received: number; damaged?: number };
      /** An add-on of the same product on the same order (the reader sums add-ons with the lines; so must every list). */
      addOn?: { quantity: number; reserved: number; product?: string };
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
        ...SECRET_ORDER_TEXT,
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
    if (spec.addOn) {
      await db.orderAddOn.create({
        data: {
          companyId: ids.company, orderId: o.id, productId: spec.addOn.product ?? spec.product ?? ids.product, productName: 'إضافة', quantity: spec.addOn.quantity, price: 5, total: 5 * spec.addOn.quantity,
          reservedQty: spec.addOn.reserved,
        },
      });
    }
    for (const soldId of spec.sale === true ? [spec.product ?? ids.product] : spec.sale || []) {
      await db.inventoryMovement.create({
        data: { companyId: ids.company, productId: soldId, type: 'SALE', quantity: -spec.quantity, referenceId: o.id, reason: 'اختبار', balanceAfter: 0 },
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
    // A second product of the same store: the decoys that must hold pieces live on it, so the first product's figures stay hand-countable.
    const product2 = await db.product.create({ data: { companyId: company.id, storeId: store.id, name: `منتج التقرير الثاني ${tag}`, sku: `PR2B-${tag}`, basePrice: 20, status: 'ACTIVE' } });
    // 50 on the shelf; the colours add up to 55 (the case of 13/12: the colours say more than the batches).
    const navy = await db.productVariant.create({ data: { companyId: company.id, productId: product.id, optionValues: '["n"]', label: 'كحلي', onHand: 30 } });
    const grey = await db.productVariant.create({ data: { companyId: company.id, productId: product.id, optionValues: '["g"]', label: 'رمادي', onHand: 25 } });
    await db.productionBatch.create({
      data: { companyId: company.id, storeId: store.id, productId: product.id, batchNumber: `PR2-${tag}`, quantityProduced: 50, quantityRemaining: 50, costPerUnit: 3, warehouseId: warehouse.id },
    });
    await db.productionBatch.create({
      data: { companyId: company.id, storeId: store.id, productId: product2.id, batchNumber: `PR2B-${tag}`, quantityProduced: 10, quantityRemaining: 10, costPerUnit: 3, warehouseId: warehouse.id },
    });
    const batch = await db.shippingBatch.create({ data: { companyId: company.id, storeId: store.id, batchNumber: `PR2-${tag}`, status: 'SHIPPED', createdById: user.id, shippedAt: ago(1) } });
    const customer = await db.customer.create({
      data: { companyId: company.id, storeId: store.id, fullName: SECRET_NAME, phone: SECRET_PHONE, rawPhone: SECRET_PHONE, address: SECRET_ADDRESS, city: SECRET_CITY, country: 'ZZ', totalOrders: 1 },
    });
    Object.assign(ids, { company: company.id, country: country.id, region: region.id, store: store.id, warehouse: warehouse.id, product: product.id, product2: product2.id, navy: navy.id, grey: grey.id, customer: customer.id, user: user.id, batch: batch.id });

    // The world — every state the report speaks of, with its own number. Units are written so each figure can be added up by hand below.
    await order('BOOKED', { shippingStatus: 'READY_FOR_SHIPPING', reserved: 5, quantity: 5, pieces: [['navy', 3], ['grey', 2]] }); // booked 5
    await order('COURIER', { shippingStatus: 'SHIPPED', shippedAt: ago(4), reserved: 4, quantity: 4, pieces: [['navy', 4]] }); // with the courier 4
    await order('NOWH', { shippingStatus: 'SHIPPED', shippedAt: ago(6), reserved: 1, quantity: 1, pieces: [['grey', 1]], warehouse: false, addOn: { quantity: 2, reserved: 2 } }); // with the courier 1 + an add-on of 2, no warehouse
    await order('RETURNING', { shippingStatus: 'RETURNED', shippedAt: ago(9), returnedAt: ago(5), reserved: 3, quantity: 3, pieces: [['grey', 3]] }); // coming back 3, held
    await order('SEALED', { shippingStatus: 'READY_FOR_PICKUP', reserved: 2, quantity: 2, pieces: [['navy', 2]], batch: 'SHIPPED' }); // handed over by its trolley alone, no stamp: with the courier 2
    await order('DELIVERED', { shippingStatus: 'DELIVERED', reserved: 0, quantity: 2, pieces: [['navy', 2]], sale: true }); // delivered 2, in the books
    await order('NOSALE', { shippingStatus: 'DELIVERED', reserved: 0, quantity: 3, pieces: [['grey', 3]] }); // delivered 3, NO sale line
    await order('PARTIAL', { shippingStatus: 'PARTIALLY_DELIVERED', reserved: 0, quantity: 3, deliveredQty: 1, pieces: [['navy', 3]], sale: true, addOn: { quantity: 2, reserved: 0 } }); // kept 1, refused 2 coming back; its add-on was kept with the rest (`addOnUnitsBack` = 0)
    await order('ODD', { shippingStatus: 'PARTIALLY_DELIVERED', reserved: 0, quantity: 2, deliveredQty: null, pieces: [['grey', 2]], sale: true, addOn: { quantity: 1, reserved: 0 } }); // STK-14: no quantity settled; nothing kept, so its add-on comes back too
    await order('BELOW', { shippingStatus: 'READY_FOR_SHIPPING', reserved: 1, quantity: 4, pieces: [['navy', 4]] }); // STK-15: holds 1 of 4
    await order('EMPTY', { shippingStatus: 'RETURNED', returnedAt: ago(7), reserved: 0, quantity: 2, pieces: [['grey', 2]], receipt: { expected: 2, received: 0 } }); // counted empty, never consumed
    // Decoys — each must stay OUT of the list it resembles (no figure changes: they hold nothing).
    await order('DAMAGED', { shippingStatus: 'RETURNED', returnedAt: ago(3), reserved: 0, quantity: 2, pieces: [['grey', 2]], receipt: { expected: 2, received: 0, damaged: 2 } }); // counted: two broken pieces, so not «فاضي»
    await order('STAMPED', { shippingStatus: 'READY_FOR_PICKUP', shippedAt: ago(2), reserved: 0, quantity: 1, pieces: [['navy', 1]], batch: 'SHIPPED' }); // on the handed-over trolley WITH its own stamp: not «بلا ختم»
    await order('SEALEDGONE', { shippingStatus: 'READY_FOR_PICKUP', reserved: 0, quantity: 2, pieces: [['navy', 2]], batch: 'SHIPPED' }); // on the handed-over trolley with no stamp but HOLDING nothing (cancelled…): counts nowhere, so not listed
    await order('ODDNOSALE', { shippingStatus: 'PARTIALLY_DELIVERED', reserved: 0, quantity: 3, deliveredQty: null, pieces: [['grey', 3]] }); // STK-14 with NO sale line: the shelf never lost it, so it is in no bucket — told under ⚠️ only, never as «مسلَّم» too
    await order('ODDRECEIVED', { shippingStatus: 'PARTIALLY_DELIVERED', reserved: 0, quantity: 2, deliveredQty: null, pieces: [['grey', 2]], sale: true, receipt: { expected: 2, received: 2 } }); // STK-14, then the desk counted it (a return receipt): the pieces are back on the shelf, so it is in NO bucket — told under ⚠️ as a note, never as «راجع»
    await order('ZERO', { shippingStatus: 'PARTIALLY_DELIVERED', reserved: 0, quantity: 2, deliveredQty: 0, pieces: [['grey', 2]] }); // the customer kept nothing and no sale line: nothing is missing from the shelf, so not «مسلَّم وما إله بيع»
    await order('UNDONE', { shippingStatus: 'SHIPPED', shippedAt: ago(3), reserved: 0, quantity: 2, pieces: [['navy', 2]], sale: true }); // a delivery undone: consumed by the books, with the courier again — «راجع من طرد مستهلَك»
    // On the second product (it holds pieces, so each is a real test of a filter). The first product's own figures do not move.
    const P2 = ids.product2;
    await order('STAMPEDHELD', { product: P2, shippingStatus: 'READY_FOR_PICKUP', shippedAt: ago(2), reserved: 1, quantity: 1, pieces: [], batch: 'SHIPPED' }); // HOLDS a piece on the handed-over trolley, with its own stamp: handed over by it, so not «بلا ختم»
    await order('RETADDON', { product: P2, shippingStatus: 'RETURNED', returnedAt: ago(1), reserved: 1, quantity: 1, pieces: [], addOn: { quantity: 2, reserved: 2 } }); // a held return: its line (1) and its add-on (2) are ONE row of 3
    await order('KEPTADDON', { product: P2, shippingStatus: 'PARTIALLY_DELIVERED', reserved: 0, quantity: 2, deliveredQty: 2, pieces: [], addOn: { quantity: 2, reserved: 0, product: ids.product }, sale: [P2, ids.product] }); // the customer kept the whole line, so the add-on of the hoodie was kept too: both rows come back with 0 units and are not listed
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
    // held = booked 5 + courier 4 + no-warehouse (1 + its add-on 2) + returning 3 + sealed 2 + below 1 = 18. Shelf 50.
    expect(p.onHand).toBe(50);
    expect(p.total.free).toBe(50 - 18);
    // shipped while held: with the courier 4 + (1 + 2) + 2 = 9; coming back (held) 3.
    expect(p.total.shipped).toMatchObject({ withCourier: 9, returning: 3 });
    expect(p.total.booked).toBe(18 - 12); // 5 booked + 1 held below its quantity
    expect(p.total.inWarehouse).toBe(50 - 12);
    // The consumed parcels coming back: 2 refused of the partial parcel, the odd one (2 + its add-on 1) and the delivery undone (2) — «راجع» all.
    expect(p.total.shipped.owedBack).toBe(2 + 3 + 2);
    expect(p.total.owned).toBe(50 + 7);
    expect(p.warehouses).toHaveLength(1);
    expect(p.warehouses[0]).toMatchObject({ warehouseId: ids.warehouse, onHand: 50 });
    // The no-warehouse order holds 1 + its add-on 2 and has the courier; it shows apart, never inside a warehouse's row.
    expect(p.noWarehouse).toMatchObject({ booked: 0, shipped: expect.objectContaining({ withCourier: 3 }) });
    expect(p.warehouses[0].buckets.shipped.withCourier).toBe(6);
  });

  it('counts the odd parcel once — «راجع» — and says ⚠️ with its order number (STK-14)', async () => {
    const r = await takeBucketsReport(db, { storeId: ids.store });
    const a = rows(r, 'PARTIAL_NO_QUANTITY');
    expect(numbers(a)).toEqual([n('ODD'), n('ODDNOSALE'), n('ODDRECEIVED')].sort());
    expect(a.units).toBe(2 + 3 + 2);
    expect(a.level).toBe('WARN');
    expect(a.fixAr).toContain('🔧');
    // The odd parcel the books took out (a sale line) and nobody counted yet is a figure on the page — «راجع». The one with NO sale line is a note: the shelf never lost it,
    // so it is in no bucket. So is the one the desk already counted (a return receipt): its pieces are back on the shelf, and the reader leaves it out of «راجع» too.
    const noSale = a.rows.find((x) => x.orderNumber === n('ODDNOSALE'))!;
    expect(noSale.notCounted).toBe(true);
    expect(noSale.detail).toContain('SALE');
    const received = a.rows.find((x) => x.orderNumber === n('ODDRECEIVED'))!;
    expect(received.notCounted).toBe(true);
    expect(received.detail).toContain('انستلم');
    expect(a.rows.find((x) => x.orderNumber === n('ODD'))!.notCounted).toBeUndefined();
    // the ⚠️ under the product counts only what the page prints as «راجع»: ODD's 2 (its add-on's unit is the add-on's, not the line's)
    expect(mine(r)[0].warnings.partialNoQuantity).toBe(2);
    // Delivered = DELIVERED 2 + NOSALE 3 + the kept piece of PARTIAL 1; the odd parcels (2 and 3) and the one that kept nothing are not in it.
    expect(mine(r)[0].total.delivered).toBe(2 + 3 + 1);
  });

  it('counts what the owed-back read scans and what it keeps (STK-9): every order in a state a parcel can come back from, and the ones with no receipt and no hold', async () => {
    const r = await takeBucketsReport(db, { storeId: ids.store });
    // in a courier state that is not DELIVERED: COURIER, NOWH, RETURNING, RETADDON, PARTIAL, ODD, ODDRECEIVED, EMPTY, DAMAGED, ODDNOSALE, ZERO, UNDONE, KEPTADDON — the others are in the building, on a trolley or delivered
    // kept: no receipt and nothing held — PARTIAL, ODD, ODDNOSALE, ZERO, UNDONE and KEPTADDON (ODDRECEIVED has a receipt; the sale line is asked of the ledger after this)
    expect(r.candidates).toEqual([{ storeId: ids.store, storeName: expect.any(String), orders: 6, scanned: 13 }]);
  });

  it('lists every other note, by order number only', async () => {
    const r = await takeBucketsReport(db, { storeId: ids.store });
    expect(numbers(rows(r, 'HELD_BELOW_QUANTITY'))).toEqual([n('BELOW')]);
    expect(rows(r, 'HELD_BELOW_QUANTITY').rows[0]).toMatchObject({ units: 3, detail: '1 محجوز من 4' });
    // handed over, no warehouse: the order's line (1) and its add-on (2) are ONE row of 3 — the reader sums both
    expect(numbers(rows(r, 'HANDED_NO_WAREHOUSE'))).toEqual([n('NOWH')]);
    expect(rows(r, 'HANDED_NO_WAREHOUSE').rows[0].units).toBe(3);
    // delivered with no sale line: NOSALE only — the odd parcels are «راجع» (told once, under ⚠️) and a line that delivered nothing lost nothing
    expect(numbers(rows(r, 'DELIVERED_NO_SALE'))).toEqual([n('NOSALE')]);
    // Coming back, nobody here counted — the reader's own two parts: the held returned parcels (3, and a line + its add-on: 1 + 2); the consumed ones: the refused units of the
    // partial parcel (2, its add-on was kept), the odd one (2 + its add-on 1) and the delivery undone (2) — oldest first. KEPTADDON is the parcel whose customer kept everything: 0 units, not listed.
    const back = rows(r, 'RETURNING_NOT_RECEIVED');
    expect(numbers(back)).toEqual([n('ODD'), n('PARTIAL'), n('RETADDON'), n('RETURNING'), n('UNDONE')].sort());
    expect(back.rows[0].orderNumber).toBe(n('RETURNING'));
    expect(back.rows[0].ageDays).toBe(5);
    // the units are the desk's own count (`lineUnitsBack`, `addOnUnitsBack`): what a held return holds, only the refused part of a settled partial parcel, the whole line (and add-on) of the odd one
    expect(Object.fromEntries(back.rows.map((x) => [x.orderNumber, x.units]))).toEqual({ [n('RETURNING')]: 3, [n('PARTIAL')]: 2, [n('ODD')]: 3, [n('UNDONE')]: 2, [n('RETADDON')]: 3 });
    // …and they ADD UP to the page: the list's units are the products' «راجع» + «راجع من طرد مستهلَك», each product by the reader's own numbers
    expect(r.products).toHaveLength(2);
    expect(back.units).toBe(r.products.reduce((sum, x) => sum + x.total.shipped.returning + x.total.shipped.owedBack, 0));
    expect(back.units).toBe(3 + 2 + 3 + 2 + 3);
    expect(numbers(rows(r, 'RECEIVED_EMPTY'))).toEqual([n('EMPTY')]);
    expect(rows(r, 'RECEIVED_EMPTY').rows[0].detail).toContain('ما انستهلك');
    // on a handed-over trolley with no stamp of its own: SEALED (it holds 2). Not STAMPED or STAMPEDHELD (its own stamp: STAMPEDHELD holds a piece), not SEALEDGONE (it holds nothing, so counts nowhere).
    expect(numbers(rows(r, 'ON_SEALED_BATCH_NO_STAMP'))).toEqual([n('SEALED')]);
    expect(rows(r, 'ON_SEALED_BATCH_NO_STAMP').units).toBe(2);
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
    // «مسلَّم» by colour: navy = DELIVERED 2 + the kept piece of PARTIAL 1; grey = NOSALE 3. The odd parcels and the one that kept nothing are in neither — the colours add up to the product (no gap).
    expect(navy.buckets.delivered).toBe(3);
    expect(p.combinations.find((c) => c.variantId === ids.grey)!.buckets.delivered).toBe(3);
    expect(navy.buckets.shipped.owedBack).toBe(2 + 2); // PARTIAL's refused pieces + the delivery undone
    expect(p.unattributed).not.toBeNull();
    expect(p.unattributed!.delivered).toBe(0);
    // the add-ons have no pieces, so they are the gap: the no-warehouse one (2) is with the courier, the odd parcel's (1) is coming back
    expect(p.unattributed!.shipped.withCourier).toBe(2);
    expect(p.unattributed!.shipped.owedBack).toBe(1);
  });

  it('runs unfiltered too — every store, and each company\'s own — and finds the product among them', async () => {
    const r = await takeBucketsReport(db, {});
    expect(r.products.some((x) => x.productId === ids.product)).toBe(true);
    expect(r.candidates.length).toBeGreaterThanOrEqual(2);
  });

  it('opens a snapshot that is read-only and repeatable-read, and gives up on a lock after seconds and on a statement after minutes', async () => {
    const seen = await db.$transaction(async (tx) => {
      const takenAt = await openSnapshot(tx);
      const show = async (name: string) => (await tx.$queryRawUnsafe<{ v: string }[]>(`SELECT current_setting('${name}') AS v`))[0].v;
      return { takenAt, readOnly: await show('transaction_read_only'), isolation: await show('transaction_isolation'), lock: await show('lock_timeout'), statement: await show('statement_timeout') };
    });
    expect(seen).toMatchObject({ readOnly: 'on', isolation: 'repeatable read', lock: LOCK_TIMEOUT, statement: STATEMENT_TIMEOUT });
    expect(Number.isNaN(Date.parse(seen.takenAt))).toBe(false);
    // …and they are LOCAL to that transaction: a later one on the same pool is back to the server's own
    const after = await db.$queryRawUnsafe<{ v: string }[]>(`SELECT current_setting('lock_timeout') AS v`);
    expect(after[0].v).not.toBe(LOCK_TIMEOUT);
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
    // the customer row's columns, and the order's own free-text ones (every fixture order carries all of them)
    for (const secret of [SECRET_NAME, SECRET_PHONE, SECRET_ADDRESS, SECRET_CITY, SECRET_NOTE, ...Object.values(SECRET_ORDER_TEXT)]) expect(text).not.toContain(secret);
    expect(Object.keys(SECRET_ORDER_TEXT).sort()).toEqual(['customerNotes', 'deliveryAddress', 'deliveryNote', 'internalNotes', 'rejectionNote', 'shippingNote']);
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
