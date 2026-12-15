import { describe, expect, it } from 'vitest';

/**
 * A SMALL IN-MEMORY DATABASE FOR THE STOCK-BUCKET READERS — and only for them.
 *
 * Not a general Prisma. It answers the statements `reservedForProducts`, `shippedForProducts`, `heldOfVariants`,
 * `shippedOfVariants`, `owedBackForProducts`, `owedBackOfVariants`, `deliveredOfVariants` and `availableStock` send —
 * `findMany` (with `orderBy`), `groupBy`, `aggregate` — over plain arrays, and it evaluates the `where` the way Postgres
 * would: every key of a clause counts (AND), `NOT IN` and `<>` leave out a NULL, `is: null` on an absent relation matches,
 * `none` / `some` / `every` read the related rows. `orderBy` is read like Postgres reads it (each key in turn, ties fall
 * to the next), and a direction it does not know is refused.
 *
 * It REFUSES an operator it does not model instead of reading it as «matches»: a double that is more permissive than the
 * thing it stands in for only ever agrees with itself (the lesson of `a-statement-line-is-a-parcel-that-left.test.ts`).
 *
 * The rows are written the way the tables hold them; the builder (`world()`) is what a test reads.
 */

export type Row = { [key: string]: unknown };

export interface Tables {
  order: Row[];
  orderItem: Row[];
  orderAddOn: Row[];
  orderItemVariant: Row[];
  shippingBatch: Row[];
  returnReceipt: Row[];
  inventoryMovement: Row[];
  productionBatch: Row[];
  // 13/12 (PR-4): the colour card's own rows — a combination's stored count, and its count per warehouse.
  productVariant: Row[];
  productVariantStock: Row[];
}

interface Relation {
  to: keyof Tables;
  one: boolean;
  local: string;
  foreign: string;
}

const RELATIONS: Partial<Record<keyof Tables, Record<string, Relation>>> = {
  orderItem: { order: { to: 'order', one: true, local: 'orderId', foreign: 'id' } },
  orderAddOn: { order: { to: 'order', one: true, local: 'orderId', foreign: 'id' } },
  orderItemVariant: { orderItem: { to: 'orderItem', one: true, local: 'orderItemId', foreign: 'id' } },
  order: {
    shippingBatch: { to: 'shippingBatch', one: true, local: 'shippingBatchId', foreign: 'id' },
    returnReceipt: { to: 'returnReceipt', one: true, local: 'id', foreign: 'orderId' },
    items: { to: 'orderItem', one: false, local: 'id', foreign: 'orderId' },
    addOns: { to: 'orderAddOn', one: false, local: 'id', foreign: 'orderId' },
  },
};

const asArray = (x: unknown): unknown[] => (Array.isArray(x) ? x : [x]);

function scalarMatches(value: unknown, cond: unknown): boolean {
  const v = value === undefined ? null : value;
  if (cond === null || typeof cond !== 'object') return v === cond;
  return Object.entries(cond as Row).every(([op, arg]) => {
    switch (op) {
      case 'equals':
        return v === arg;
      case 'in':
        return v !== null && (arg as unknown[]).includes(v);
      case 'notIn':
        return v !== null && !(arg as unknown[]).includes(v);
      case 'not':
        return arg === null ? v !== null : v !== null && v !== arg;
      case 'gt':
        return v !== null && (v as number) > (arg as number);
      case 'gte':
        return v !== null && (v as number) >= (arg as number);
      default:
        throw new Error(`شرطٌ لا يَفهمُه المُفسِّر: ${op}`);
    }
  });
}

function matches(t: Tables, table: keyof Tables, row: Row, where: unknown): boolean {
  if (where === undefined) return true;
  return Object.entries(where as Row).every(([key, cond]) => {
    if (key === 'AND') return asArray(cond).every((c) => matches(t, table, row, c));
    if (key === 'OR') return asArray(cond).some((c) => matches(t, table, row, c));
    if (key === 'NOT') throw new Error('شرطٌ لا يَفهمُه المُفسِّر: NOT');
    const rel = RELATIONS[table]?.[key];
    if (!rel) return scalarMatches(row[key], cond);
    const related = t[rel.to].filter((r) => r[rel.foreign] === row[rel.local]);
    if (rel.one) {
      const one = related[0] ?? null;
      if (cond === null) return one === null;
      const c = cond as Row;
      const keys = Object.keys(c);
      if (keys.length > 0 && keys.every((k) => k === 'is' || k === 'isNot')) {
        if ('is' in c) {
          if (c.is === null ? one !== null : one === null || !matches(t, rel.to, one, c.is)) return false;
        }
        if ('isNot' in c) {
          if (c.isNot === null ? one === null : one !== null && matches(t, rel.to, one, c.isNot)) return false;
        }
        return true;
      }
      return one !== null && matches(t, rel.to, one, c);
    }
    const c = cond as Row;
    for (const k of Object.keys(c)) {
      if (k !== 'some' && k !== 'none' && k !== 'every') throw new Error(`شرطٌ لا يَفهمُه المُفسِّر: ${k}`);
    }
    if ('some' in c && !related.some((r) => matches(t, rel.to, r, c.some))) return false;
    if ('none' in c && related.some((r) => matches(t, rel.to, r, c.none))) return false;
    if ('every' in c && !related.every((r) => matches(t, rel.to, r, c.every))) return false;
    return true;
  });
}

/** `orderBy` as Postgres reads it: the keys in turn, a tie falls to the next key, a NULL sorts last in `asc`. A direction it does not know is refused. */
function sorted(rows: Row[], orderBy: unknown): Row[] {
  if (orderBy === undefined) return rows;
  const keys = asArray(orderBy).flatMap((o) => Object.entries(o as Row));
  for (const [, dir] of keys) if (dir !== 'asc' && dir !== 'desc') throw new Error(`ترتيبٌ لا يَفهمُه المُفسِّر: ${String(dir)}`);
  const comparable = (v: unknown) => (v instanceof Date ? v.getTime() : v);
  return [...rows].sort((a, b) => {
    for (const [key, dir] of keys) {
      const x = comparable(a[key] ?? null);
      const y = comparable(b[key] ?? null);
      if (x === y) continue;
      const order = x === null ? 1 : y === null ? -1 : (x as number | string) < (y as number | string) ? -1 : 1;
      return dir === 'asc' ? order : -order;
    }
    return 0;
  });
}

function project(t: Tables, table: keyof Tables, row: Row, select: Row): Row {
  const out: Row = {};
  for (const [key, want] of Object.entries(select)) {
    const rel = RELATIONS[table]?.[key];
    if (!rel) {
      out[key] = row[key] ?? null;
      continue;
    }
    const related = t[rel.to].filter((r) => r[rel.foreign] === row[rel.local]);
    const sub = (want as { select: Row }).select;
    out[key] = rel.one ? (related[0] ? project(t, rel.to, related[0], sub) : null) : related.map((r) => project(t, rel.to, r, sub));
  }
  return out;
}

function sums(rows: Row[], want: Record<string, true> | undefined): Row {
  const out: Row = {};
  for (const field of Object.keys(want ?? {})) out[field] = rows.reduce((a, r) => a + ((r[field] as number | null) ?? 0), 0);
  return out;
}

/** The statements sent, so a test can say «the same number whatever the number of products». */
export interface Spy {
  statements: number;
  /** The `where` of every statement, in order. */
  wheres: { table: string; op: string; where: unknown }[];
}

export function memoryDb(t: Tables, spy: Spy = { statements: 0, wheres: [] }) {
  const delegate = (table: keyof Tables) => ({
    findMany: async (a: { where?: unknown; select?: Row; orderBy?: unknown }) => {
      spy.statements++;
      spy.wheres.push({ table, op: 'findMany', where: a.where });
      const rows = sorted(t[table].filter((r) => matches(t, table, r, a.where)), a.orderBy);
      return a.select ? rows.map((r) => project(t, table, r, a.select as Row)) : rows.map((r) => ({ ...r }));
    },
    groupBy: async (a: { by: string[]; where?: unknown; _sum?: Record<string, true> }) => {
      spy.statements++;
      spy.wheres.push({ table, op: 'groupBy', where: a.where });
      const groups = new Map<string, Row[]>();
      for (const r of t[table].filter((x) => matches(t, table, x, a.where))) {
        const key = JSON.stringify(a.by.map((k) => r[k] ?? null));
        groups.set(key, [...(groups.get(key) ?? []), r]);
      }
      return [...groups.values()].map((rows) => {
        const keys: Row = {};
        for (const k of a.by) keys[k] = rows[0][k] ?? null;
        return { ...keys, _sum: sums(rows, a._sum) };
      });
    },
    aggregate: async (a: { where?: unknown; _sum?: Record<string, true> }) => {
      spy.statements++;
      spy.wheres.push({ table, op: 'aggregate', where: a.where });
      return { _sum: sums(t[table].filter((r) => matches(t, table, r, a.where)), a._sum) };
    },
  });
  return {
    order: delegate('order'),
    orderItem: delegate('orderItem'),
    orderAddOn: delegate('orderAddOn'),
    orderItemVariant: delegate('orderItemVariant'),
    inventoryMovement: delegate('inventoryMovement'),
    productionBatch: delegate('productionBatch'),
    productVariant: delegate('productVariant'),
    productVariantStock: delegate('productVariantStock'),
  };
}

/* ── the rows, written the way a test reads them ── */

export const CO = 'co-1';
export const STORE = 'store-1';

export interface LineSpec {
  product: string;
  qty: number;
  free?: number;
  /** `reservedQty`. Default: everything the line holds, unless the order was consumed (then 0). */
  held?: number;
  /** `deliveredQty`: units the customer kept. Null until the door settled the parcel. */
  delivered?: number | null;
  /** The pieces of the line, by combination (`OrderItemVariant`). */
  variants?: { variant: string; qty: number; free?: number }[];
  /**
   * The pieces carry the SAME `createdAt` — what the real writer does (one `createMany` stamps them all, `writeLineVariants`),
   * so the database's order among them is anybody's. Default: strictly increasing, the order they were listed in.
   */
  tied?: boolean;
}

export interface OrderSpec {
  /** `shippingStatus`. Default NOT_READY. */
  status?: string;
  /** `confirmationStatus`. Default CONFIRMED. */
  confirmation?: string;
  /** The order carries the stamp `shippedAt` (the press writes it). */
  stamped?: boolean;
  /** The id of the trolley it is on (`world().trolley(...)`), or none. */
  trolley?: string | null;
  /** `sourceWarehouseId`. Default none yet. */
  warehouse?: string | null;
  store?: string;
  /** The company the rows belong to. Default `CO` — a test that plants another company's rows says so. */
  company?: string;
  source?: string;
  /** The returns desk has counted it. */
  receipt?: boolean;
  /** The delivery took it off the books (a SALE line for each product). */
  consumed?: boolean;
  /** A label was printed for it. */
  labelled?: boolean;
  lines: LineSpec[];
  addOns?: { product: string; qty: number; held?: number }[];
}

export function world() {
  const t: Tables = {
    order: [],
    orderItem: [],
    orderAddOn: [],
    orderItemVariant: [],
    shippingBatch: [],
    returnReceipt: [],
    inventoryMovement: [],
    productionBatch: [],
    productVariant: [],
    productVariantStock: [],
  };
  let n = 0;
  const nid = (p: string) => `${p}-${++n}`;
  return {
    t,
    /** Units sitting in the store's production batches. */
    shelf(product: string, qty: number, o: { warehouse?: string | null; store?: string; company?: string } = {}) {
      t.productionBatch.push({
        id: nid('pb'),
        companyId: o.company ?? CO,
        storeId: o.store ?? STORE,
        productId: product,
        quantityRemaining: qty,
        warehouseId: o.warehouse ?? null,
        inTransitTransferId: null,
      });
    },
    /** A combination of a product and its stored count (the book). */
    variant(id: string, product: string, onHand: number, o: { company?: string } = {}) {
      t.productVariant.push({ id, companyId: o.company ?? CO, productId: product, onHand, status: 'ACTIVE' });
    },
    /** What one warehouse holds of a combination (`ProductVariantStock`). */
    variantStock(variantId: string, warehouseId: string | null, onHand: number, o: { company?: string } = {}) {
      t.productVariantStock.push({ id: nid('pvs'), companyId: o.company ?? CO, variantId, warehouseId, onHand, inTransitTransferId: null });
    },
    /** A shipping batch (a trolley) in the given status. */
    trolley(status: string): string {
      const id = nid('trolley');
      t.shippingBatch.push({ id, status });
      return id;
    },
    order(o: OrderSpec): string {
      const co = o.company ?? CO;
      const id = nid('order');
      t.order.push({
        id,
        companyId: co,
        storeId: o.store ?? STORE,
        shippingStatus: o.status ?? 'NOT_READY',
        confirmationStatus: o.confirmation ?? 'CONFIRMED',
        shippedAt: o.stamped ? new Date('2026-12-10') : null,
        labelPrintedAt: o.labelled ? new Date('2026-12-09') : null,
        shippingBatchId: o.trolley ?? null,
        sourceWarehouseId: o.warehouse ?? null,
        source: o.source ?? 'Manual',
      });
      const products = new Set<string>();
      for (const l of o.lines) {
        const itemId = nid('item');
        products.add(l.product);
        t.orderItem.push({
          id: itemId,
          companyId: co,
          orderId: id,
          productId: l.product,
          quantity: l.qty,
          freeQuantity: l.free ?? 0,
          reservedQty: l.held ?? (o.consumed ? 0 : l.qty + (l.free ?? 0)),
          deliveredQty: l.delivered ?? null,
        });
        const lineStamp = Date.UTC(2026, 11, 1) + n * 1000;
        for (const v of l.variants ?? []) {
          t.orderItemVariant.push({
            id: nid('piece'),
            companyId: co,
            orderId: id,
            orderItemId: itemId,
            productId: l.product,
            variantId: v.variant,
            quantity: v.qty,
            freeQuantity: v.free ?? 0,
            // the order the rows were written in: strictly increasing, so «the first pieces of the line» is well defined —
            // or, for a `tied` line, one stamp for all of them, so it is not
            createdAt: new Date(l.tied ? lineStamp : Date.UTC(2026, 11, 1) + n * 1000),
          });
        }
      }
      for (const a of o.addOns ?? []) {
        products.add(a.product);
        t.orderAddOn.push({
          id: nid('addon'),
          companyId: co,
          orderId: id,
          productId: a.product,
          quantity: a.qty,
          reservedQty: a.held ?? (o.consumed ? 0 : a.qty),
        });
      }
      if (o.consumed) {
        for (const product of products) {
          t.inventoryMovement.push({ id: nid('mv'), companyId: co, productId: product, type: 'SALE', referenceId: id, quantity: -1 });
        }
      }
      if (o.receipt) t.returnReceipt.push({ id: nid('receipt'), orderId: id });
      return id;
    },
    /** Change an order the way a door would (`shippedAt` cleared by a transfer, a status written by the courier…). */
    edit(orderId: string, patch: Row) {
      const o = t.order.find((r) => r.id === orderId);
      if (!o) throw new Error(`no such order ${orderId}`);
      Object.assign(o, patch);
    },
    /** The lines of an order, so a test can say «the desk counted it: the hold is cleared». */
    clearHold(orderId: string) {
      for (const r of [...t.orderItem, ...t.orderAddOn]) if (r.orderId === orderId) r.reservedQty = 0;
    },
  };
}

/* ── the double is itself a thing a test can be wrong about, so it is held to what it claims ── */

describe('the in-memory database of the stock buckets judges a where the way Postgres does — and refuses what it cannot', () => {
  it('reads every key of a clause (AND), NOT IN and <> leave out a NULL, and `is: null` matches an absent relation', async () => {
    const w = world();
    const free = w.order({ lines: [{ product: 'P', qty: 1 }] });
    const onTrolley = w.order({ trolley: w.trolley('READY'), lines: [{ product: 'P', qty: 1 }] });
    const db = memoryDb(w.t);
    const ids = async (where: unknown) => ((await db.order.findMany({ where })) as { id: string }[]).map((r) => r.id).sort();
    expect(await ids({ shippingBatch: { is: null } })).toEqual([free]);
    expect(await ids({ shippingBatch: { is: { status: { in: ['READY'] } } } })).toEqual([onTrolley]);
    // a clause with two keys is an AND: nobody is both unstamped and stamped
    expect(await ids({ OR: [{ shippedAt: { not: null }, shippingStatus: 'NOT_READY' }] })).toEqual([]);
    // NULL NOT IN (…) is not true
    expect(await ids({ sourceWarehouseId: { notIn: ['W1'] } })).toEqual([]);
    expect(await ids({ sourceWarehouseId: null })).toEqual([free, onTrolley].sort());
  });

  it('sorts the way Postgres does: each key in turn, a tie falls to the next key, a direction it does not know is refused', async () => {
    const w = world();
    w.t.orderItemVariant.push(
      { id: 'b', createdAt: new Date('2026-12-02'), variantId: 'x' },
      { id: 'a', createdAt: new Date('2026-12-02'), variantId: 'y' },
      { id: 'c', createdAt: new Date('2026-12-01'), variantId: 'z' }
    );
    const db = memoryDb(w.t);
    const ids = async (orderBy: unknown) => ((await db.orderItemVariant.findMany({ orderBy })) as { id: string }[]).map((r) => r.id);
    expect(await ids([{ createdAt: 'asc' }, { id: 'asc' }])).toEqual(['c', 'a', 'b']);
    expect(await ids([{ createdAt: 'desc' }, { id: 'asc' }])).toEqual(['a', 'b', 'c']);
    expect(await ids({ id: 'desc' })).toEqual(['c', 'b', 'a']);
    expect(await ids(undefined)).toEqual(['b', 'a', 'c']);
    await expect(ids([{ createdAt: 'sideways' }])).rejects.toThrow('sideways');
  });

  it('reads `none` and `some` on a relation, and refuses an operator it does not model', async () => {
    const w = world();
    const held = w.order({ lines: [{ product: 'P', qty: 2 }] });
    const consumed = w.order({ consumed: true, lines: [{ product: 'P', qty: 2 }] });
    const db = memoryDb(w.t);
    const ids = async (where: unknown) => ((await db.order.findMany({ where })) as { id: string }[]).map((r) => r.id).sort();
    expect(await ids({ items: { none: { reservedQty: { gt: 0 } } } })).toEqual([consumed]);
    expect(await ids({ items: { some: { reservedQty: { gt: 0 } } } })).toEqual([held]);
    await expect(db.order.findMany({ where: { shippingStatus: { startsWith: 'S' } } })).rejects.toThrow('startsWith');
    await expect(db.order.findMany({ where: { NOT: { shippingStatus: 'X' } } })).rejects.toThrow('NOT');
  });
});
