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
  [/\b(?:apiCredentials|apiConfig|webhookSecretHash|accessTokenEncrypted|tokenEncrypted)\b/, 'a credential column'],
];

const FILES = [
  ...walk(join(ROOT, 'src', 'lib', 'erp')).filter((f) => f.endsWith('.ts') && !f.endsWith('.test.ts') && !f.endsWith('pii-guard.ts')),
  ...walk(join(ROOT, 'src', 'app', 'api', 'v1', 'erp')).filter((f) => f.endsWith('.ts')),
];

function offences(code: string): string[] {
  return FORBIDDEN.filter(([re]) => re.test(strip(code))).map(([, what]) => what);
}

describe('the ERP door code', () => {
  it('finds the files it is meant to scan', () => {
    expect(FILES.length).toBeGreaterThanOrEqual(8);
    expect(FILES.some((f) => f.endsWith('registry.ts'))).toBe(true);
    expect(FILES.some((f) => f.endsWith(join('events', 'route.ts')))).toBe(true);
  });

  it('never reads a customer, an order, a price or a credential', () => {
    for (const f of FILES) expect(offences(readFileSync(f, 'utf8')), f).toEqual([]);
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
});
