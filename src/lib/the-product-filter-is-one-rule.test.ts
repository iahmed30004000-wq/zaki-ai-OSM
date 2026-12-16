import { describe, expect, it } from 'vitest';
import { MAX_PRODUCTS, ordersWhere, PRODUCTS_PARAM, productIdsParam, productsWhere, readProductIds } from './order-filters';
import { productIdsOf, trackingFilters } from './parcel-tracking/filters';
import { returnsFilters } from './returns-filters';

/**
 * «المنتج» (the owner, 16/12) — ONE PRODUCT FILTER FOR EVERY ORDER LIST.
 *
 * «متابعة الشحن» and «المرتجعات» narrow to the orders that hold one of the chosen products: as the order's head product
 * (`Order.productId`) OR on any of its lines — the orders list's own rule (RV75), written once in `productsWhere`. Several
 * products are «any of them»; with another filter it is «and». The URL carries `?products=id1,id2`, read by ONE reader in the
 * browser and in the door (`readProductIds`): a malformed id is dropped, never a 400 and never «everything».
 */

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Any = any;

/** A small judge of the Prisma clauses these lists build — enough to say which orders a clause keeps. */
function matches(where: Any, row: Any): boolean {
  if (!where) return true;
  return Object.entries(where).every(([k, c]: [string, Any]) => {
    if (k === 'AND') return (Array.isArray(c) ? c : [c]).every((w: Any) => matches(w, row));
    if (k === 'OR') return c.some((w: Any) => matches(w, row));
    const v = row[k];
    if (c && typeof c === 'object' && 'some' in c) return Array.isArray(v) && v.some((x: Any) => matches(c.some, x));
    if (c && typeof c === 'object' && 'in' in c) return c.in.includes(v);
    return v === c;
  });
}

const A = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const B = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const C = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';

const ORDERS = [
  { id: 'head-a', productId: A, courier: 'x', items: [{ productId: A }] },
  // A on its SECOND line only — the head names B.
  { id: 'line-a', productId: B, courier: 'y', items: [{ productId: B }, { productId: A }] },
  { id: 'only-c', productId: C, courier: 'x', items: [{ productId: C }] },
  // An old row with no lines: its head column is all there is.
  { id: 'old-b', productId: B, courier: 'x', items: [] },
];
const kept = (where: Any) => ORDERS.filter((o) => matches(where, o)).map((o) => o.id);

describe('the clause — head OR any line, any of the chosen', () => {
  it('one product: the orders whose head OR whose any line is it', () => {
    expect(kept(productsWhere([A]))).toEqual(['head-a', 'line-a']);
  });

  it('several products are «any of them» (OR)', () => {
    expect(kept(productsWhere([A, C]))).toEqual(['head-a', 'line-a', 'only-c']);
    expect(kept(productsWhere([B]))).toEqual(['line-a', 'old-b']);
  });

  it('and with another filter it is «and» — the clause is one entry of the list, never the whole question', () => {
    expect(kept({ AND: [productsWhere([A]), { courier: 'x' }] })).toEqual(['head-a']);
  });

  it('NEGATIVE: no product is no clause (`null`) — nothing is added to the question', () => {
    expect(productsWhere([])).toBeNull();
  });

  it('one product asks EXACTLY what the orders list always asked — its question is unchanged', () => {
    expect(productsWhere([A])).toEqual({ OR: [{ productId: A }, { items: { some: { productId: A } } }] });
    const orders = ordersWhere(new URLSearchParams({ productId: A }));
    expect(orders.ok && JSON.stringify(orders.where)).toContain(JSON.stringify(productsWhere([A])));
  });

  it('with the company named, the lines question names it too — so it reads the (companyId, productId) index', () => {
    expect(productsWhere([A, C], 'co-1')).toEqual({
      OR: [{ productId: { in: [A, C] } }, { items: { some: { companyId: 'co-1', productId: { in: [A, C] } } } }],
    });
  });
});

describe('the address — one reader for the browser and the door', () => {
  it('reads a comma list, in its order, each once', () => {
    expect(readProductIds(`${A},${B},${A}`)).toEqual([A, B]);
    expect(readProductIds(` ${A} , ${C} `)).toEqual([A, C]);
  });

  it('round-trips: what is written is what is read back', () => {
    const ids = [A, B, C];
    expect(readProductIds(productIdsParam(ids))).toEqual(ids);
    expect(productIdsParam([])).toBeUndefined();
    expect(readProductIds(undefined)).toEqual([]);
  });

  it('NEGATIVE: a malformed, blank or too-long entry is DROPPED — the rest still counts; `all` is no filter', () => {
    expect(readProductIds(`../x,${A},<b>,,'; drop,${'z'.repeat(65)}`)).toEqual([A]);
    expect(readProductIds('all')).toEqual([]);
    expect(readProductIds(',,,')).toEqual([]);
  });

  it(`NEGATIVE: at most ${MAX_PRODUCTS} products are read`, () => {
    const many = Array.from({ length: 80 }, (_, i) => `p-${i}`);
    expect(readProductIds(many.join(','))).toEqual(many.slice(0, MAX_PRODUCTS));
  });
});

describe('the two desks read the same parameter, through the same reader', () => {
  it('«متابعة الشحن»: `products` joins the old single `product` — ONE set, never two filters', () => {
    const r = trackingFilters(new URLSearchParams({ product: A, [PRODUCTS_PARAM]: `${B},${A},bad!` }));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.applied.products).toEqual([B, A]);
    expect(productIdsOf(r.applied)).toEqual([A, B]);
  });

  it('«متابعة الشحن»: no products, no key — the answer is the one it always was; malformed ones are not a 400', () => {
    const none = trackingFilters(new URLSearchParams());
    expect(none.ok && 'products' in none.applied).toBe(false);
    const bad = trackingFilters(new URLSearchParams({ [PRODUCTS_PARAM]: '<script>,../../x' }));
    expect(bad.ok).toBe(true);
    expect(bad.ok && 'products' in bad.applied).toBe(false);
  });

  it('«المرتجعات»: one more clause, in either view, and the applied ids say which', () => {
    for (const view of ['pending', 'received']) {
      const without = returnsFilters(new URLSearchParams({ view }), { now: new Date(), maySeeContact: false });
      const withIt = returnsFilters(new URLSearchParams({ view, [PRODUCTS_PARAM]: `${A},${C}` }), { now: new Date(), maySeeContact: false });
      expect(without.ok && withIt.ok).toBe(true);
      if (!without.ok || !withIt.ok) return;
      expect(withIt.clauses).toEqual([...without.clauses, productsWhere([A, C])]);
      expect(withIt.applied.products).toEqual([A, C]);
      expect('products' in without.applied).toBe(false);
    }
  });
});
