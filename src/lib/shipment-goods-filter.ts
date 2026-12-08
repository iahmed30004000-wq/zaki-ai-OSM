import type { Prisma } from '@prisma/client';

/**
 * «فلتر منتجات ومتغيرات وأعداد وقطع» ON «إنشاء شحنة» (the owner, 8/12: «يكون فلتر شامل كلشي»).
 *
 * The packing bench works product by product: «all the black L shirts that go out as two pieces», «only the parcels with
 * one product in them». Four questions about WHAT IS IN THE PARCEL, asked of the order's own lines:
 *
 *   · `product`  — a line of this product (already a filter of the door; the screen now offers it);
 *   · `variant`  — a piece of this combination (`OrderItemVariant.variantId`), e.g. «أسود · L»;
 *   · `pieces`   — how many pieces: `2` is exactly two, `3+` is three or more. THE PIECES COUNTED ARE THE ONES THE OTHER
 *                  TWO NAME: of the variant when one is chosen, else of the product when one is chosen, else of the whole
 *                  parcel. A gift piece (`freeQuantity`) is a piece in the box, so it counts;
 *   · `lines`    — `one`: a parcel of a single product; `many`: more than one product.
 *
 * Product and variant are a `where` (the database answers them). Pieces and lines are a SUM and a COUNT of the lines,
 * which a `where` cannot say, so they are answered here over a light read of the candidates (ids and lines only) and
 * handed back to the `where` as `id IN (…)`. The add-ons are not lines of the order and are not counted — the same as
 * the product filter has always read only the lines.
 *
 * The screen's choices (`goodsFacets`) are drawn from the same light read: only the products and combinations that are
 * actually in the open tab, each with how many orders it would leave. Names and counts only — no customer is in it.
 */

export interface GoodsFilter {
  productId: string | null;
  variantId: string | null;
  /** Exactly this many pieces, or at least `min` when `orMore`. */
  pieces: { n: number; orMore: boolean } | null;
  lines: 'one' | 'many' | null;
}

/** The light read's shape: an order's lines and the pieces of each. */
export interface GoodsShape {
  id: string;
  items: {
    productId: string;
    productName: string;
    quantity: number;
    freeQuantity: number;
    variants?: { variantId: string | null; label: string; quantity: number; freeQuantity: number }[];
  }[];
}

/** What the light read selects — `GoodsShape`, nothing more. */
export const GOODS_SELECT = {
  id: true,
  items: {
    select: {
      productId: true,
      productName: true,
      quantity: true,
      freeQuantity: true,
      variants: { select: { variantId: true, label: true, quantity: true, freeQuantity: true } },
    },
  },
} as const;

/** How many candidates the light read looks at. Far above any day's ready list; the list itself shows 300. */
export const GOODS_READ_CAP = 5000;

const PIECES = /^([1-9]\d{0,2})(\+?)$/;

/** The four questions as the screen sends them; anything malformed is «not asked», never an error. */
export function readGoodsFilter(q: URLSearchParams): GoodsFilter {
  const productId = q.get('product')?.trim() || null;
  const variantId = q.get('variant')?.trim() || null;
  const m = PIECES.exec(q.get('pieces')?.trim() ?? '');
  const lines = q.get('lines');
  return {
    productId,
    variantId,
    pieces: m ? { n: Number(m[1]), orMore: m[2] === '+' } : null,
    lines: lines === 'one' || lines === 'many' ? lines : null,
  };
}

/** True when the answer needs the light read (a sum or a count of lines), not only the `where`. */
export function needsGoodsRead(f: GoodsFilter): boolean {
  return f.pieces !== null || f.lines !== null;
}

const units = (x: { quantity: number; freeQuantity: number }) => (x.quantity ?? 0) + (x.freeQuantity ?? 0);

/** The pieces the filter counts — of the variant, else of the product, else of the whole parcel. */
export function piecesOf(order: GoodsShape, f: Pick<GoodsFilter, 'productId' | 'variantId'>): number {
  let sum = 0;
  for (const item of order.items) {
    if (f.productId && item.productId !== f.productId) continue;
    if (f.variantId) {
      for (const v of item.variants ?? []) if (v.variantId === f.variantId) sum += units(v);
    } else {
      sum += units(item);
    }
  }
  return sum;
}

/** The number of different products in the parcel. */
export function productsIn(order: GoodsShape): number {
  return new Set(order.items.map((i) => i.productId)).size;
}

/** Does this order answer every question asked? */
export function goodsMatch(order: GoodsShape, f: GoodsFilter): boolean {
  if (f.productId && !order.items.some((i) => i.productId === f.productId)) return false;
  if (f.variantId && !order.items.some((i) => (!f.productId || i.productId === f.productId) && (i.variants ?? []).some((v) => v.variantId === f.variantId))) {
    return false;
  }
  if (f.lines === 'one' && productsIn(order) !== 1) return false;
  if (f.lines === 'many' && productsIn(order) < 2) return false;
  if (f.pieces) {
    const n = piecesOf(order, f);
    if (f.pieces.orMore ? n < f.pieces.n : n !== f.pieces.n) return false;
  }
  return true;
}

/** Product and variant as a `where` clause on the order's lines (`shipmentListWhere` spreads it). */
export function goodsWhere(productId?: string | null, variantId?: string | null): Prisma.OrderWhereInput {
  if (!productId && !variantId) return {};
  return {
    items: {
      some: {
        ...(productId ? { productId } : {}),
        ...(variantId ? { variants: { some: { variantId } } } : {}),
      },
    },
  };
}

interface Reader {
  order: { findMany: (args: { where: Prisma.OrderWhereInput; select: typeof GOODS_SELECT; take: number }) => Promise<unknown> };
}

/**
 * The `where` narrowed by pieces and lines: unchanged when neither is asked (no extra read), else the same `where` with
 * `id IN` the candidates that answer. The candidates are read under the very `where` given, so nothing outside it can
 * come back in.
 */
export async function narrowByGoods(db: Reader, where: Prisma.OrderWhereInput, f: GoodsFilter): Promise<Prisma.OrderWhereInput> {
  if (!needsGoodsRead(f)) return where;
  const candidates = (await db.order.findMany({ where, select: GOODS_SELECT, take: GOODS_READ_CAP })) as GoodsShape[];
  const ids = candidates.filter((o) => goodsMatch(o, f)).map((o) => o.id);
  return { AND: [where, { id: { in: ids } }] };
}

export interface GoodsFacets {
  products: {
    id: string;
    name: string;
    orders: number;
    variants: { id: string; label: string; orders: number }[];
  }[];
  /** How many orders have exactly `n` pieces — counted the way the pieces filter counts them right now. */
  pieces: { n: number; orders: number }[];
  /** Orders with one product, and with more than one. */
  lines: { one: number; many: number };
}

/**
 * The screen's choices, from the open tab's candidates. Products and their combinations are counted over every
 * candidate (so choosing one never hides the others); the pieces are counted over those that match the chosen product
 * and variant, in the way the filter will count them.
 */
export function goodsFacets(orders: GoodsShape[], f: Pick<GoodsFilter, 'productId' | 'variantId'>): GoodsFacets {
  const products = new Map<string, { id: string; name: string; orders: Set<string>; variants: Map<string, { id: string; label: string; orders: Set<string> }> }>();
  const pieces = new Map<number, number>();
  let one = 0;
  let many = 0;
  for (const o of orders) {
    for (const item of o.items) {
      let p = products.get(item.productId);
      if (!p) {
        p = { id: item.productId, name: item.productName, orders: new Set(), variants: new Map() };
        products.set(item.productId, p);
      }
      p.orders.add(o.id);
      for (const v of item.variants ?? []) {
        // A combination deleted since (`variantId` null) cannot be asked for by id: it is not offered.
        if (!v.variantId || units(v) <= 0) continue;
        let pv = p.variants.get(v.variantId);
        if (!pv) {
          pv = { id: v.variantId, label: v.label, orders: new Set() };
          p.variants.set(v.variantId, pv);
        }
        pv.orders.add(o.id);
      }
    }
    if (productsIn(o) === 1) one += 1;
    else if (productsIn(o) > 1) many += 1;
    if (goodsMatch(o, { productId: f.productId, variantId: f.variantId, pieces: null, lines: null })) {
      const n = piecesOf(o, f);
      if (n > 0) pieces.set(n, (pieces.get(n) ?? 0) + 1);
    }
  }
  const byCount = <T extends { orders: number; name?: string; label?: string }>(a: T, b: T) =>
    b.orders - a.orders || String(a.name ?? a.label).localeCompare(String(b.name ?? b.label), 'ar');
  return {
    products: [...products.values()]
      .map((p) => ({
        id: p.id,
        name: p.name,
        orders: p.orders.size,
        variants: [...p.variants.values()].map((v) => ({ id: v.id, label: v.label, orders: v.orders.size })).sort(byCount),
      }))
      .sort(byCount),
    pieces: [...pieces.entries()].map(([n, count]) => ({ n, orders: count })).sort((a, b) => a.n - b.n),
    lines: { one, many },
  };
}
