import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * «المنتج» ON «المرتجعات» (the owner, 16/12) — THE DOOR, AND THE TWO LISTS OF CHOICES.
 *
 *   GET /api/ops/returns?products=id1,id2
 *   GET /api/ops/returns/products · GET /api/ops/tracking/products
 *
 * The desk lists only the parcels whose order holds one of the chosen products (its head OR any line), in either view; the
 * tabs and the numbers beside the options count the same parcels; it works WITH the other filters; a malformed id is
 * dropped. The choices are the store's own products — names and codes, no price — asked of each desk's own key.
 */

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Any = any;

const S = vi.hoisted(() => ({ tables: {} as Record<string, Any[]>, keys: new Set<string>(), asked: [] as Any[] }));

function cond(v: Any, c: Any): boolean {
  if (c === undefined) return true;
  if (c === null) return v === null || v === undefined;
  if (typeof c === 'object' && !Array.isArray(c) && !(c instanceof Date)) {
    if ('some' in c) return Array.isArray(v) && v.some((x: Any) => matches(c.some, x));
    if ('isNot' in c) return c.isNot === null ? v != null : v != null && !matches(c.isNot, v);
    if (['in', 'not', 'gt', 'gte', 'lt', 'lte'].some((k) => k in c)) {
      const t = (x: Any) => (x instanceof Date ? x.getTime() : x);
      if ('in' in c && !c.in.includes(v)) return false;
      if ('not' in c && (c.not === null ? v == null : t(v) === t(c.not))) return false;
      if ('gt' in c && !(v != null && t(v) > t(c.gt))) return false;
      if ('gte' in c && !(v != null && t(v) >= t(c.gte))) return false;
      if ('lt' in c && !(v != null && t(v) < t(c.lt))) return false;
      if ('lte' in c && !(v != null && t(v) <= t(c.lte))) return false;
      return true;
    }
    return v != null && matches(c, v);
  }
  return (v ?? null) === c;
}
function matches(where: Any, row: Any): boolean {
  if (!where) return true;
  return Object.entries(where).every(([k, c]: [string, Any]) => {
    if (k === 'AND') return (Array.isArray(c) ? c : [c]).every((w: Any) => matches(w, row));
    if (k === 'OR') return c.some((w: Any) => matches(w, row));
    return cond(row[k], c);
  });
}
function project(row: Any, select: Any): Any {
  if (!select || row == null) return row;
  if (Array.isArray(row)) return row.map((r) => project(r, select));
  const out: Any = {};
  for (const [k, v] of Object.entries(select) as [string, Any][]) {
    if (!v || !(k in row)) continue;
    out[k] = v === true ? row[k] : project(row[k], v.select);
  }
  return out;
}

vi.mock('@/lib/db', () => {
  const table = (name: string) => ({
    findMany: async (a: Any = {}) => {
      S.asked.push({ table: name, ...a });
      const rows = (S.tables[name] ?? []).filter((r) => matches(a.where, r));
      return rows.slice(a.skip ?? 0, (a.skip ?? 0) + (a.take ?? rows.length)).map((r) => project(r, a.select));
    },
    count: async (a: Any = {}) => (S.tables[name] ?? []).filter((r) => matches(a.where, r)).length,
    groupBy: async (a: Any) => {
      const groups = new Map<string, Any[]>();
      for (const r of (S.tables[name] ?? []).filter((x) => matches(a.where, x))) {
        const key = JSON.stringify(a.by.map((k: string) => r[k] ?? null));
        groups.set(key, [...(groups.get(key) ?? []), r]);
      }
      return [...groups.values()].map((g) => ({ ...Object.fromEntries(a.by.map((k: string) => [k, g[0][k] ?? null])), _count: { _all: g.length } }));
    },
  });
  const cache = new Map<string, Any>();
  return {
    db: new Proxy({} as Any, {
      get: (_t, prop: string) => {
        if (!cache.has(prop)) cache.set(prop, table(prop));
        return cache.get(prop);
      },
    }),
  };
});
vi.mock('@/lib/geo-context', () => ({
  requireContext: async () => ({ user: { id: 'u1', name: 'أمين المستودع' }, companyId: 'c1', storeId: 's1', country: { minorUnit: 2, currencyCode: 'USD', code: 'SY' } }),
}));
vi.mock('@/lib/authorization', () => ({
  can: () => true,
  requirePermission: async (k: string) => {
    if (!S.keys.has(k)) throw new Error(`Forbidden: missing required permission ${k}`);
    return {};
  },
}));
vi.mock('@/lib/pii-alert', () => ({ noteCustomersHandedOut: async () => undefined }));
// A store placed in warehouses, where this person reaches W1: `?warehouse=W1` is the warehouse filter's own clause.
vi.mock('@/lib/returns-warehouse-filter', () => ({
  returnsWarehouseFilter: async (params: URLSearchParams) => {
    const raw = params.get('warehouse');
    return raw ? { ok: true, clause: { sourceWarehouseId: raw }, warehouse: raw } : { ok: true, clause: null };
  },
}));

import { GET as returns } from './route';
import { GET as returnsChoices } from './products/route';
import { GET as trackingChoices } from '../tracking/products/route';

const A = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const B = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const C = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const K1 = '11111111-1111-4111-8111-111111111111';
const K2 = '22222222-2222-4222-8222-222222222222';

const parcel = (id: string, head: string, lines: string[], over: Record<string, unknown> = {}) => ({
  id,
  companyId: 'c1',
  storeId: 's1',
  orderNumber: `ORD-${id}`,
  merchantRef: null,
  trackingNumber: `TRK-${id}`,
  shippingStatus: 'RETURNED',
  settlementStatus: 'NOT_APPLICABLE',
  returnReason: null,
  returnedAt: new Date(),
  failedAt: null,
  deliveredAt: null,
  updatedAt: new Date(),
  regionId: null,
  deliveryProviderId: K1,
  sourceWarehouseId: null,
  customer: { fullName: 'زبون', phone: '0912345678' },
  region: null,
  deliveryProvider: { id: K1, name: 'أبو علي' },
  productId: head,
  items: lines.map((productId, i) => ({ id: `${id}-${i}`, companyId: 'c1', productId, productName: productId, quantity: 1, freeQuantity: 0, deliveredQty: null })),
  addOns: [],
  returnReceipt: null,
  ...over,
});

const ask = async (qs: string) => {
  const res = await returns(new Request(`http://localhost/api/ops/returns?${qs}`));
  return { status: res.status, body: (await res.json()) as Any };
};
const ids = (body: Any) => (body.orders as Any[]).map((o) => o.id).sort();

beforeEach(() => {
  S.keys = new Set(['ops.returns', 'ops.track']);
  S.asked = [];
  S.tables = {
    order: [
      parcel('head-a', A, [A]),
      parcel('line-a', B, [B, A], { deliveryProviderId: K2, deliveryProvider: { id: K2, name: 'أمان' }, trackingNumber: null }),
      parcel('only-c', C, [C]),
      parcel('only-b', B, [B]),
      parcel('counted-a', A, [A], {
        returnReceipt: { expectedQty: 1, receivedQty: 1, damagedQty: 0, missingQty: 0, courierFeeCharged: false, inspectedById: 'u1', inspectedAt: new Date(), note: null },
      }),
      parcel('other-store', A, [A], { storeId: 's2' }),
    ],
    deliveryProvider: [
      { id: K1, companyId: 'c1', name: 'أبو علي' },
      { id: K2, companyId: 'c1', name: 'أمان' },
    ],
    user: [{ id: 'u1', companyId: 'c1', name: 'أمين' }],
    product: [
      { id: A, companyId: 'c1', storeId: 's1', name: 'كريم', sku: 'CR-1', basePrice: 9 },
      { id: B, companyId: 'c1', storeId: 's1', name: 'زيت', sku: 'OIL', basePrice: 7 },
      { id: C, companyId: 'c1', storeId: 's2', name: 'صابون متجر تاني', sku: 'SOAP', basePrice: 3 },
    ],
  };
});

describe('«المنتج» on the returns desk', () => {
  it('narrows the waiting parcels to those holding the product — head OR any line — and every number at the top follows', async () => {
    const all = await ask('');
    expect(all.body.facts.views).toEqual({ pending: 4, received: 1 });

    const { status, body } = await ask(`products=${A}`);
    expect(status).toBe(200);
    expect(ids(body)).toEqual(['head-a', 'line-a']);
    expect(body.pagination.total).toBe(2);
    // The tabs, the states, the companies, the ages and «بلا باركود» are those of the product's parcels.
    expect(body.facts.views).toEqual({ pending: 2, received: 1 });
    expect(body.facts.statuses.RETURNED).toBe(2);
    expect(body.facts.couriers.map((c: Any) => [c.id, c.count]).sort()).toEqual([[K1, 1], [K2, 1]]);
    expect(Object.values(body.facts.ages as Record<string, number>).reduce((s, n) => s + n, 0)).toBe(2);
    expect(body.facts.noBarcode).toBe(1);
    expect(body.applied.products).toEqual([A]);
  });

  it('several products are «any of them», and the record of what was counted in narrows the same way', async () => {
    expect(ids((await ask(`products=${A},${C}`)).body)).toEqual(['head-a', 'line-a', 'only-c']);
    expect(ids((await ask(`view=received&products=${A}`)).body)).toEqual(['counted-a']);
    expect(ids((await ask(`view=received&products=${B}`)).body)).toEqual([]);
  });

  it('and it works WITH the other filters — the company AND the product', async () => {
    const { body } = await ask(`products=${A}&courier=${K2}`);
    expect(ids(body)).toEqual(['line-a']);
    expect(body.pagination.total).toBe(1);
  });

  it('and WITH a warehouse — the list and every number at the top are of the product AND the warehouse', async () => {
    const S1 = S.tables.order;
    S1.find((r) => r.id === 'head-a').sourceWarehouseId = 'W1';
    S1.find((r) => r.id === 'only-c').sourceWarehouseId = 'W1';
    S1.find((r) => r.id === 'counted-a').sourceWarehouseId = 'W1';
    const { status, body } = await ask(`warehouse=W1&products=${A}`);
    expect(status).toBe(200);
    // line-a holds A but left from no warehouse; only-c left from W1 but holds no A.
    expect(ids(body)).toEqual(['head-a']);
    expect(body.pagination.total).toBe(1);
    expect(body.facts.views).toEqual({ pending: 1, received: 1 });
    expect(body.facts.couriers.map((c: Any) => [c.id, c.count])).toEqual([[K1, 1]]);
    expect(Object.values(body.facts.ages as Record<string, number>).reduce((s, n) => s + n, 0)).toBe(1);
    expect(body.facts.noBarcode).toBe(0);
  });

  it('NEGATIVE: malformed ids are dropped, never a 400 — and with none left, the answer is the whole desk', async () => {
    const { status, body } = await ask(`products=${encodeURIComponent('<b>,../x')}`);
    expect(status).toBe(200);
    expect(body.pagination.total).toBe(4);
    expect('products' in body.applied).toBe(false);
  });

  it('NEGATIVE: another store’s parcel of the same product is never this store’s answer', async () => {
    const { body } = await ask(`products=${A}`);
    expect(ids(body)).not.toContain('other-store');
  });
});

describe('the choices — the store’s own products, names and codes, asked of the desk’s own key', () => {
  for (const [name, door, key] of [
    ['the returns desk', returnsChoices, 'ops.returns'],
    ['the shipment follow-up', trackingChoices, 'ops.track'],
  ] as const) {
    it(`${name}: this store only, and no price on the wire`, async () => {
      const res = await door();
      expect(res.status).toBe(200);
      const body = (await res.json()) as Any;
      expect(body.products.map((p: Any) => p.id).sort()).toEqual([A, B].sort());
      for (const p of body.products) expect(Object.keys(p).sort()).toEqual(['id', 'name', 'sku']);
      expect(S.asked.find((q) => q.table === 'product').where).toEqual({ companyId: 'c1', storeId: 's1' });
    });

    it(`NEGATIVE: ${name}: without «${key}» it is a 403 and nothing is read`, async () => {
      S.keys.delete(key);
      const res = await door();
      expect(res.status).toBe(403);
      expect(S.asked.some((q) => q.table === 'product')).toBe(false);
    });
  }
});
