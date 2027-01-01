import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { customerKeysIn } from './pii-guard';

/**
 * THE ERP'S DOORS HOLD NO CUSTOMER — by the shape of the code, not by hoping.
 *
 * The «الإدارة العامة» app is a ledger of stock and money. Three things are checked here, from three sides:
 *   1. the CODE that feeds it never reads a customer, an order or a price (source scan, comments stripped);
 *   2. the CONTRACT has no customer key in any schema or golden example (the contract is the promise);
 *   3. the scan is not vacuous: it fails on a planted customer read.
 */

const ROOT = process.cwd();
const walk = (dir: string): string[] =>
  readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });
const strip = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`])\/\/.*$/gm, '$1');

/** What the doors' code may never touch. `pii-guard.ts` is the one file that NAMES them, to forbid them. */
const FORBIDDEN: [RegExp, string][] = [
  [/\b(?:db|tx|reader|client)\.(?:customer|order|orderItem|orderNote|customerBlock|lead|abandonedCart|whatsAppMessage|whatsAppConversation)\b/, 'a customer or order table'],
  [/\b(?:fullName|rawPhone|altPhone|customerPhone|customerName|deliveryAddress|phoneKey|phoneNormalized)\b/, 'a customer column'],
  [/\b(?:sellingPrice|basePrice|estimatedCostOfGoods|totalAmount|unitCost)\b/, 'a price or cost column'],
  [/\b(?:apiCredentials|apiConfig|webhookSecret\w*|accessTokenEncrypted|tokenEncrypted)\b/, 'a credential column'],
];

const FILES = [
  ...walk(join(ROOT, 'src', 'lib', 'erp')).filter((f) => f.endsWith('.ts') && !f.endsWith('.test.ts') && !f.endsWith('pii-guard.ts')),
  ...walk(join(ROOT, 'src', 'app', 'api', 'v1', 'erp')).filter((f) => f.endsWith('.ts')),
];

/**
 * The backfill (S24) reads the order LINES that hold stock — product, quantity, the warehouse the order is sourced from — and nothing of the order or its
 * customer: `order: { select: { sourceWarehouseId } }` is the only order column. It is the one file allowed `orderItem`; `tx.order`, a customer table or column,
 * a price and a credential stay forbidden for it like for every other file (and `backfill-counters.test.ts` scans it again, on its own).
 */
const MAY_READ_LINES = (f: string) => f.endsWith(join('erp', 'backfill.ts'));

/**
 * The shadow writers (S26b) sit BESIDE the order writers and read what they need to tell the counters about an order change: the order's number, company and store,
 * and its lines and add-ons (product, quantity, hold, warehouse). That is the one file, besides the backfill, that may name `order`, `orderItem` and `orderAddOn`;
 * the rest stays forbidden for it exactly as for every file (a customer table or column, a price, a credential), and `shadow.ts` is scanned below for the `select` of its
 * order read, which must stay these three fields. It feeds the counters and the outbox the ERP reads: every payload still passes `assertNoCustomer`.
 */
const MAY_READ_ORDER_FACTS = (f: string) =>
  f.endsWith(join('erp', 'shadow.ts')) || f.endsWith(join('erp', 'shadow-shelf.ts')) || f.endsWith(join('erp', 'shadow-deliver.ts')) || f.endsWith(join('erp', 'shadow-return.ts')) ||
  // «جهّز العدّاد» (STK-48) finds the orders that hold stock (their ids) and hands the catch-up the shadow's own order facts (id, number, store) — pinned below
  f.endsWith(join('erp', 'counter-prep.ts'));

function offences(code: string, file = ''): string[] {
  return FORBIDDEN.filter(([re, what]) => !(what === 'a customer or order table' && MAY_READ_LINES(file) && !/\btx\.order\b|\.(?:customer|lead)\b/.test(strip(code))) && !(what === 'a customer or order table' && MAY_READ_ORDER_FACTS(file) && !/\b(?:db|tx|reader|client)\.(?:customer|orderNote|customerBlock|lead|abandonedCart|whatsAppMessage|whatsAppConversation)\b/.test(strip(code))) && re.test(strip(code))).map(([, what]) => what);
}

describe('the ERP door code', () => {
  it('finds the files it is meant to scan', () => {
    expect(FILES.length).toBeGreaterThanOrEqual(8);
    expect(FILES.some((f) => f.endsWith('registry.ts'))).toBe(true);
    expect(FILES.some((f) => f.endsWith(join('events', 'route.ts')))).toBe(true);
  });

  it('never reads a customer, an order, a price or a credential', () => {
    for (const f of FILES) expect(offences(readFileSync(f, 'utf8'), f), f).toEqual([]);
  });

  it('the scan is not vacuous: it fails on a planted read of each kind', () => {
    for (const planted of ['await db.customer.findMany({})', 'select: { fullName: true }', 'select: { sellingPrice: true }', 'select: { apiCredentials: true }', 'tx.order.findFirst()']) {
      expect(offences(planted), planted).not.toEqual([]);
    }
    expect(offences('// a customer reads here, in a comment only\nselect: { id: true }')).toEqual([]);
  });
});

describe('the contract oms-erp.v1', () => {
  const dir = join(ROOT, 'contracts', 'oms-erp.v1');
  const jsonFiles = walk(dir).filter((f) => f.endsWith('.json'));
  const propertyNames = (schema: unknown): string[] => {
    if (Array.isArray(schema)) return schema.flatMap(propertyNames);
    if (!schema || typeof schema !== 'object') return [];
    return Object.entries(schema as Record<string, unknown>).flatMap(([k, v]) =>
      k === 'properties' && v && typeof v === 'object' ? [...Object.keys(v), ...propertyNames(Object.values(v))] : propertyNames(v)
    );
  };

  it('has its schemas and examples', () => {
    expect(jsonFiles.length).toBeGreaterThanOrEqual(50);
  });

  it('names no customer in any schema property nor in any example key', () => {
    for (const f of jsonFiles) {
      const v = JSON.parse(readFileSync(f, 'utf8'));
      expect(customerKeysIn(Object.fromEntries(propertyNames(v).map((k) => [k, 1]))), f).toEqual([]);
      if (f.includes(`${join('contracts', 'oms-erp.v1', 'examples')}`)) expect(customerKeysIn(v), f).toEqual([]);
    }
  });

  it('the shadow writer reads only the order’s company, number, store, country and the country’s switch — pinned whole (S26b)', () => {
    const raw = readFileSync(join(ROOT, 'src', 'lib', 'erp', 'shadow.ts'), 'utf8');
    const code = strip(raw);
    // the one read of the order is ONE raw statement: this is its whole select list and nothing else
    const sel = raw.match(/SELECT o\."id" AS order_id, o\."companyId" AS company_id, o\."orderNumber" AS order_number, s\."id" AS store_id, s\."is_test" AS is_test, s\."countryId" AS country_id,\s*c\."allowNegativeStock" AS allow_negative, ss\."value" AS mode_raw\s*FROM "orders" o/);
    expect(sel).not.toBeNull();
    expect(code).not.toMatch(/\btx\.order\./); // no Prisma read of the order at all
    expect(code).not.toMatch(/\binclude:/);
    // the lines and add-ons: only these selects, no price, no name, no note
    expect(raw.match(/tx\.orderItem\.findMany\(\{[\s\S]*?select: (\{[^\n]*\})/g)?.length).toBe(2); // the line read in `run`, the held lines in `holdsToRelease`
    for (const col of ['productName', 'unitPrice', 'lineTotal', 'discountShare', 'notes', 'customer']) expect(code).not.toContain(col);
  });

  it('the shelf follower asks the order ONE question (is it with the courier — `handedToCourierWhere`, PR-6) and reads only its held lines’ ids, products and holds (S26c-2)', () => {
    const raw = readFileSync(join(ROOT, 'src', 'lib', 'erp', 'shadow-shelf.ts'), 'utf8');
    const code = strip(raw);
    expect(code.match(/tx\.order\./g)?.length).toBe(2); // one order, or (S26c-4, the bulk prefetch of a label press) all of them in one read
    expect(code).toContain('tx.order.count({ where: { id: orderId, ...handedToCourierWhere() } })');
    expect(code).toContain("tx.order.findMany({ where: { id: { in: [...ids] }, ...handedToCourierWhere() }, select: { id: true } })");
    expect(code).not.toMatch(/\binclude:/);
    expect(raw.match(/select: \{ id: true, productId: true, reservedQty: true \}/g)?.length).toBe(2); // the lines, the add-ons
    expect(raw.match(/select: \{ id: true, orderId: true, productId: true, reservedQty: true \}/g)?.length).toBe(2); // the same, for many orders
    for (const col of ['productName', 'unitPrice', 'lineTotal', 'discountShare', 'notes', 'customer', 'phone', 'address']) expect(code).not.toContain(col);
  });

  it('the delivery follower asks the order ONE question (is its status a give-up) and reads only a line’s id, product and quantities (S26c-3a)', () => {
    const raw = readFileSync(join(ROOT, 'src', 'lib', 'erp', 'shadow-deliver.ts'), 'utf8');
    const code = strip(raw);
    expect(code.match(/tx\.order\./g)?.length).toBe(1);
    expect(code).toContain('tx.order.count({ where: { id: orderId, shippingStatus: { in: [...NOT_A_DELIVERY] } } })');
    expect(raw).toContain('select: { id: true, productId: true, quantity: true, freeQuantity: true, deliveredQty: true }');
    expect(raw).toContain('select: { id: true, productId: true, quantity: true }');
    expect(code).not.toMatch(/\binclude:/);
    for (const col of ['productName', 'unitPrice', 'lineTotal', 'discountShare', 'notes', 'customer', 'phone', 'address']) expect(code).not.toContain(col);
  });
  it('«جهّز العدّاد» reads of an order only its id, number and store, and of its lines and add-ons only which order holds stock (STK-48)', () => {
    const raw = readFileSync(join(ROOT, 'src', 'lib', 'erp', 'counter-prep.ts'), 'utf8');
    const code = strip(raw);
    expect(code.match(/tx\.order\./g)?.length).toBe(1);
    expect(code).toContain('tx.order.findMany({ where: { companyId, id: { in: ids.slice(i, i + 1000) } }, select: { id: true, orderNumber: true, storeId: true } })');
    expect(code.match(/tx\.(?:orderItem|orderAddOn)\./g)?.length).toBe(2);
    expect(code.match(/findMany\(\{ where, select: \{ orderId: true \}, distinct: \['orderId'\] \}\)/g)?.length).toBe(2);
    expect(code).not.toMatch(/\binclude:/);
    expect(code).not.toMatch(/\bnotes: true\b/); // the plan's own `notes` (its findings) are not the order's
    for (const col of ['productName', 'unitPrice', 'lineTotal', 'discountShare', 'customer', 'phone', 'address']) expect(code).not.toContain(col);
  });

  it('the return follower reads only a line’s id, product and quantities, and never the order itself (S26c-3b)', () => {
    const raw = readFileSync(join(ROOT, 'src', 'lib', 'erp', 'shadow-return.ts'), 'utf8');
    const code = strip(raw);
    expect(code).not.toMatch(/tx\.order\./);
    expect(raw).toContain('select: { id: true, productId: true, quantity: true, freeQuantity: true, deliveredQty: true }');
    expect(raw).toContain('select: { id: true, productId: true, quantity: true }');
    expect(code).not.toMatch(/\binclude:/);
    for (const col of ['productName', 'unitPrice', 'lineTotal', 'discountShare', 'notes', 'customer', 'phone', 'address']) expect(code).not.toContain(col);
  });
});
