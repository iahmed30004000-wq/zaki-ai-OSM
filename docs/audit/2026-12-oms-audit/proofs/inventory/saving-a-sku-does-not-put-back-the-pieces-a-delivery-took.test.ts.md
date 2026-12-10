# saving-a-sku-does-not-put-back-the-pieces-a-delivery-took.test.ts

A failing vitest test: it fails on `7af334d` and must pass after the fix. Kept here as text; to run it see [../README.md](../README.md).

Proves:

- **A-056** — «حفظ المقاسات والألوان» writes every combination's count as the screen loaded it: any save (a price, a SKU, a name) puts back the pieces delivered meanwhile, or wipes what came back

```ts
import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * inventory audit — PROOF for «the variants save writes every combination's count as the screen loaded it».
 *
 * A store that is NOT placed in warehouses. The seller opens «المقاسات والألوان» (GET), a delivery takes pieces of one
 * combination meanwhile (`drawDownVariants`, the real one), then the seller changes only a SKU and presses «حفظ المقاسات
 * والألوان». The request body is built exactly as `ProductVariants.tsx › save()` builds it for an unplaced store: every row,
 * with the `onHand` the screen holds.
 *
 * CORRECT: a save that changed no count leaves the shelf as the delivery left it.
 * TODAY:   the route writes `onHand: c.onHand` for every row → the delivered pieces are back on the shelf.
 */

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- an in-memory row; every field is read by name
type Row = Record<string, any>;

const S = vi.hoisted(() => ({ data: {} as Record<string, Row[]>, seq: 0 }));

vi.mock('@/lib/db', () => {
  const scalar = (v: unknown, c: unknown): boolean => {
    if (c === null) return v === null || v === undefined;
    if (c && typeof c === 'object' && !Array.isArray(c)) {
      const o = c as Row;
      if ('in' in o && !(o.in as unknown[]).includes(v)) return false;
      if ('not' in o && (o.not === null ? v === null || v === undefined : v === o.not)) return false;
      return true;
    }
    return v === c;
  };
  const matches = (r: Row, w: Row = {}): boolean => Object.entries(w).every(([k, c]) => c === undefined || scalar(r[k], c));
  const pick = (r: Row, select?: Row) => (select ? Object.fromEntries(Object.keys(select).filter((k) => select[k] === true).map((k) => [k, r[k]])) : { ...r });
  const t = (name: string) => {
    const rows = () => (S.data[name] ??= []);
    return {
      findMany: async ({ where, select }: Row = {}) => rows().filter((r) => matches(r, where)).map((r) => pick(r, select)),
      findFirst: async ({ where, select }: Row = {}) => {
        const r = rows().find((x) => matches(x, where));
        return r ? pick(r, select) : null;
      },
      findUnique: async ({ where, select }: Row) => {
        const r = rows().find((x) => matches(x, where));
        return r ? pick(r, select) : null;
      },
      groupBy: async () => [],
      create: async ({ data, select }: Row) => {
        const row = { id: `${name}-${++S.seq}`, ...data };
        rows().push(row);
        return pick(row, select);
      },
      update: async ({ where, data }: Row) => {
        const r = rows().find((x) => matches(x, where));
        if (!r) throw new Error('No record was found for an update.');
        for (const [k, v] of Object.entries(data)) r[k] = v && typeof v === 'object' && 'increment' in (v as Row) ? r[k] + (v as Row).increment : v;
        return { ...r };
      },
      updateMany: async ({ where, data }: Row) => {
        const hit = rows().filter((x) => matches(x, where));
        for (const r of hit) Object.assign(r, data);
        return { count: hit.length };
      },
    };
  };
  const names = ['product', 'productVariant', 'orderItemVariant', 'order', 'warehouse', 'warehousePlacement', 'productVariantStock', 'variantStockMovement'];
  const db: Row = Object.fromEntries(names.map((n) => [n, t(n)]));
  db.$executeRaw = async () => 1;
  db.$queryRaw = async () => [];
  const tx = new Proxy(db, { has: (o, p) => p !== '$transaction' && p in o });
  db.$transaction = async (fn: (t: Row) => unknown) => fn(tx);
  return { db };
});
vi.mock('@/lib/geo-context', () => ({
  requireContext: async () => ({ user: { id: 'u-1', name: 'مدير تجريبي', companyId: 'c-1' }, companyId: 'c-1', storeId: 's-1' }),
}));
vi.mock('@/lib/authorization', () => ({ authorize: () => ({ allowed: true }) }));
vi.mock('@/lib/audit', () => ({ logAudit: async () => undefined }));
vi.mock('@/lib/warehouses', () => ({ reachesWarehouse: async () => true }));

const OPTIONS = [{ id: 'size', name: 'المقاس', values: [{ id: 'm', label: 'M', swatch: null }, { id: 'l', label: 'L', swatch: null }] }];

beforeEach(() => {
  S.seq = 0;
  S.data = {
    product: [{ id: 'p-1', companyId: 'c-1', storeId: 's-1', categoryId: null, name: 'قميص تجريبي', basePrice: 10, variantOptions: JSON.stringify(OPTIONS) }],
    productVariant: [
      { id: 'v-m', companyId: 'c-1', productId: 'p-1', optionValues: JSON.stringify(['m']), label: 'M', sku: null, priceDelta: 0, onHand: 10, status: 'ACTIVE', sortOrder: 0 },
      { id: 'v-l', companyId: 'c-1', productId: 'p-1', optionValues: JSON.stringify(['l']), label: 'L', sku: null, priceDelta: 0, onHand: 10, status: 'ACTIVE', sortOrder: 1 },
    ],
    // No warehouse placement at all: the store is NOT placed.
    warehousePlacement: [],
    warehouse: [],
    order: [{ id: 'o-1', companyId: 'c-1', storeId: 's-1', sourceWarehouseId: null }],
    // The order that is delivered meanwhile: 3 pieces of M (2 paid + 1 gift).
    orderItemVariant: [{ id: 'oiv-1', orderId: 'o-1', productId: 'p-1', variantId: 'v-m', quantity: 2, freeQuantity: 1, createdAt: new Date(1) }],
    productVariantStock: [],
    variantStockMovement: [],
  };
});

const ctx = () => ({ params: Promise.resolve({ id: 'p-1' }) });
const onHandOf = (id: string) => S.data.productVariant.find((v) => v.id === id)?.onHand;

describe('«حفظ المقاسات والألوان» in a store that is not placed in warehouses', () => {
  it('a save that changed only a SKU leaves the count where the delivery left it', async () => {
    const route = await import('@/app/api/products/[id]/variants/route');
    const lib = await import('@/lib/product-variants');
    const { db } = await import('@/lib/db');

    // 1. The seller opens the tab: the screen now holds M = 10, L = 10.
    const loaded = (await (await route.GET(new Request('http://x/api/products/p-1/variants'), ctx())).json()) as {
      options: unknown[];
      combinations: { values: string[]; sku: string | null; priceDelta: number; onHand: number; status: string }[];
    };
    expect(loaded.combinations.map((c) => c.onHand)).toEqual([10, 10]);

    // 2. Meanwhile an order of 3 × M is delivered — the real draw-down.
    await lib.drawDownVariants(db as never, 'o-1');
    expect(onHandOf('v-m')).toBe(7);

    // 3. The seller types a SKU for L and saves. The body is `ProductVariants.tsx › save()` for an unplaced store.
    const body = {
      options: loaded.options,
      combinations: loaded.combinations.map((c) => ({
        values: c.values,
        sku: c.values[0] === 'l' ? 'SHIRT-L' : c.sku || null,
        priceDelta: Number(c.priceDelta) || 0,
        onHand: Math.max(0, Math.trunc(Number(c.onHand) || 0)),
        active: c.status === 'ACTIVE',
      })),
    };
    const res = await route.PUT(new Request('http://x/api/products/p-1/variants', { method: 'PUT', body: JSON.stringify(body) }), ctx());
    expect(res.status).toBe(200);
    expect(S.data.productVariant.find((v) => v.id === 'v-l')?.sku).toBe('SHIRT-L');

    // CORRECT: nobody counted M — its 3 delivered pieces stay gone.
    expect(onHandOf('v-m')).toBe(7);
  });
});
```
