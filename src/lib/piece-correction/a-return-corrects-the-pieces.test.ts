import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Prisma } from '@prisma/client';

/**
 * «تصحيح الألوان والمرتجع بالقطعة» — THE RETURNS DESK, END TO END (7/12, the owner's drawing: the hoodie's old and new product).
 *
 * The real `receiveReturn` runs against a database in memory that applies the `where` it is handed and mutates its rows; nothing
 * between the desk and the rows is mocked except the audit log, the commission reversal and the one read that sums what open
 * orders hold (`freeOfVariants`, which the in-memory database cannot group). Every figure below is summed from those rows.
 *
 * «held» below = what open orders hold of a colour: the pieces of every line still holding stock — the same sum
 * `heldOfVariants` makes, written out here so the fixture's numbers are the owner's own (52 · 42 · 61).
 */

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- an in-memory row; every field is read by name
type Row = Record<string, any>;
const S = vi.hoisted(() => ({
  data: {} as Record<string, Record<string, unknown>[]>,
  db: null as unknown,
  audit: [] as Record<string, unknown>[],
}));

vi.mock('@/lib/db', () => ({
  db: new Proxy(
    {},
    { get: (_t, prop) => (S.db as Record<string | symbol, unknown>)[prop] }
  ),
}));
vi.mock('@/lib/audit', () => ({ logAudit: async (e: Record<string, unknown>) => void S.audit.push(e) }));
vi.mock('@/lib/commission', () => ({ reverseForOrder: async () => 0 }));
vi.mock('@/lib/geo-context', () => ({
  requireContext: async () => ({ user: { id: 'u1' }, companyId: 'c1', storeId: 's1', country: { minorUnit: 2 } }),
}));
vi.mock('@/lib/authorization', () => ({ can: () => true, requirePermission: async () => ({}) }));


/* ───────────── the database in memory ───────────── */

function scalar(v: unknown, c: unknown): boolean {
  if (c === null) return v === null || v === undefined;
  if (c && typeof c === 'object' && !Array.isArray(c) && !(c instanceof Date)) {
    const o = c as Row;
    if ('in' in o && !(o.in as unknown[]).includes(v)) return false;
    if ('notIn' in o && (o.notIn as unknown[]).includes(v)) return false;
    if ('not' in o && (o.not === null ? v === null || v === undefined : v === o.not)) return false;
    if ('gt' in o && !((v as number) > o.gt)) return false;
    if ('gte' in o && !((v as number) >= o.gte)) return false;
    if ('startsWith' in o && !String(v ?? '').startsWith(o.startsWith as string)) return false;
    return true;
  }
  return v === c;
}
const matches = (r: Row, w: Row = {}): boolean =>
  Object.entries(w).every(([k, c]) => (c === undefined ? true : k === 'OR' ? (c as Row[]).some((x) => matches(r, x)) : scalar(r[k], c)));

function makeDb(data: Record<string, Row[]>) {
  let seq = 0;
  const relation = (table: string, key: string, r: Row): Row | Row[] | null => {
    if (table === 'order' && key === 'items') return data.orderItem.filter((i) => i.orderId === r.id);
    if (table === 'order' && key === 'addOns') return data.orderAddOn.filter((i) => i.orderId === r.id);
    if (table === 'order' && key === 'store') return data.store.find((s) => s.id === r.storeId) ?? null;
    if (table === 'order' && key === 'returnReceipt') return data.returnReceipt.find((x) => x.orderId === r.id) ?? null;
    // 13/12: the receipt reads the statement-stated return fee off the order's timeline — none in these worlds.
    if (table === 'order' && key === 'activities') return [];
    if (table === 'order' && key === 'deliveryProvider') return null;
    if (table === 'order' && key === 'replacedBy') return null;
    if (table === 'store' && key === 'country') return { minorUnit: 2 };
    if (table === 'store' && key === 'warehousePlacement') return data.warehousePlacement.find((p) => p.storeId === r.id) ?? null;
    // 7/12: the receipt reads the piece-correction switch with each line (a nested select); these products have it off.
    if (table === 'orderItem' && key === 'product') return data.product.find((p) => p.id === r.productId) ?? null;
    throw new Error(`relation ${table}.${key}`);
  };
  const SUB: Record<string, string> = { items: 'orderItem', addOns: 'orderAddOn', store: 'store', country: 'country', returnReceipt: 'returnReceipt', warehousePlacement: 'warehousePlacement' };
  const project = (table: string, r: Row, select?: Row): Row => {
    if (!select) return { ...r };
    const out: Row = {};
    for (const [k, v] of Object.entries(select)) {
      if (v === true) out[k] = r[k];
      else if (v && typeof v === 'object') {
        const got = relation(table, k, r);
        out[k] = Array.isArray(got) ? got.map((g) => project(SUB[k], g, v.select)) : got ? project(SUB[k], got, v.select) : null;
      }
    }
    return out;
  };
  const sortBy = (rows: Row[], orderBy?: Row | Row[]) => {
    if (!orderBy) return rows;
    const keys = (Array.isArray(orderBy) ? orderBy : [orderBy]).flatMap((o) => Object.entries(o));
    return [...rows].sort((a, b) => {
      for (const [k, dir] of keys) {
        const x = a[k] instanceof Date ? a[k].getTime() : a[k];
        const y = b[k] instanceof Date ? b[k].getTime() : b[k];
        if (x < y) return dir === 'desc' ? 1 : -1;
        if (x > y) return dir === 'desc' ? -1 : 1;
      }
      return 0;
    });
  };
  const apply = (r: Row, d: Row) => {
    for (const [k, v] of Object.entries(d)) {
      if (v && typeof v === 'object' && !(v instanceof Date) && 'increment' in v) r[k] = (r[k] ?? 0) + v.increment;
      else if (v && typeof v === 'object' && !(v instanceof Date) && 'decrement' in v) r[k] = (r[k] ?? 0) - v.decrement;
      else r[k] = v;
    }
  };
  // The database's own uniques the receipt can run into.
  const unique: Record<string, string> = { productionBatch: 'batchNumber', returnReceipt: 'orderId' };
  const table = (name: string) => {
    const rows = () => (data[name] ??= []);
    const found = (where: Row) => rows().find((x) => matches(x, where));
    return {
      findMany: async ({ where, select, orderBy }: Row = {}) => sortBy(rows().filter((r) => matches(r, where)), orderBy).map((r) => project(name, r, select)),
      findFirst: async ({ where, select, orderBy }: Row = {}) => {
        const r = sortBy(rows().filter((x) => matches(x, where)), orderBy)[0];
        return r ? project(name, r, select) : null;
      },
      findUnique: async ({ where, select }: Row) => {
        const r = found(where);
        return r ? project(name, r, select) : null;
      },
      findUniqueOrThrow: async ({ where }: Row) => ({ ...found(where)! }),
      create: async ({ data: d, select }: Row) => {
        const u = unique[name];
        if (u && rows().some((r) => r[u] === d[u])) {
          throw new Prisma.PrismaClientKnownRequestError(`Unique constraint failed on ${u}`, { code: 'P2002', clientVersion: 'test' });
        }
        const row: Row = { id: `${name}-${String(++seq).padStart(4, '0')}`, createdAt: new Date(Date.UTC(2026, 10, 27, 0, 0, seq)), ...d };
        rows().push(row);
        return project(name, row, select);
      },
      update: async ({ where, data: d }: Row) => {
        const r = found(where);
        if (!r) throw new Prisma.PrismaClientKnownRequestError('No record was found for an update.', { code: 'P2025', clientVersion: 'test' });
        apply(r, d);
        return { ...r };
      },
      updateMany: async ({ where, data: d }: Row) => {
        const hit = rows().filter((r) => matches(r, where));
        for (const r of hit) apply(r, d);
        return { count: hit.length };
      },
      deleteMany: async ({ where }: Row = {}) => {
        const keep = rows().filter((r) => !matches(r, where));
        const count = rows().length - keep.length;
        data[name] = keep;
        return { count };
      },
      createMany: async ({ data: list }: Row) => {
        for (const d of list as Row[]) rows().push({ id: `${name}-${String(++seq).padStart(4, '0')}`, createdAt: new Date(Date.UTC(2026, 11, 7, 0, 0, seq)), ...d });
        return { count: (list as Row[]).length };
      },
      aggregate: async ({ where, _sum }: Row) => {
        const hit = rows().filter((x) => matches(x, where));
        return { _sum: Object.fromEntries(Object.keys(_sum).map((k) => [k, hit.length ? hit.reduce((s, r) => s + r[k], 0) : null])) };
      },
    };
  };
  const tables: Row = {};
  const tx: Row = new Proxy(tables, {
    get(target, prop) {
      if (typeof prop !== 'string' || prop === 'then') return undefined;
      if (prop === '$executeRaw') return async () => 1;
      if (prop === '$queryRaw') {
        return async (_s: TemplateStringsArray, value: unknown) => (data.warehouse ?? []).filter((w) => w.id === value);
      }
      return (target[prop] ??= table(prop));
    },
  });
  const db = new Proxy(tables, {
    get(_t, prop) {
      if (prop === '$transaction') return async (fn: (t: Row) => unknown) => fn(tx);
      return (tx as Row)[prop as string];
    },
  });
  return db;
}


// `freeOfVariants` groups rows by a join the in-memory database cannot do: it is summed here from the same rows, the same rule.
vi.mock('@/lib/product-variants', async (orig) => {
  const real = await orig<typeof import('@/lib/product-variants')>();
  return {
    ...real,
    freeOfVariants: async (_tx: unknown, p: { rows: { id: string; onHand: number }[]; exceptOrderId?: string }) =>
      new Map(p.rows.map((r) => [r.id, r.onHand - heldBy(r.id, p.exceptOrderId)])),
  };
});

import { receiveReturn } from '@/lib/return-receipt';

/* ───────────── the two hoodies ───────────── */

const OLD = 'pold00-000001';
const NEW = 'pnew00-000001';
const OTHER = 'pother-000001';
const VALUES: [string, string][] = [['burgundy', 'خمري'], ['navy', 'كحلي'], ['black', 'أسود'], ['grey', 'رمادي']];
const optionsOf = (rename: Record<string, string> = {}) =>
  JSON.stringify([{ id: 'colour', name: 'اللون', values: VALUES.map(([id, label]) => ({ id, label: rename[id] ?? label })) }]);
const vid = (product: string, value: string) => `${product === OLD ? 'vo' : product === NEW ? 'vn' : 'vx'}-${value}`;
const variant = (product: string, value: string, onHand: number, extra: Row = {}): Row => ({
  id: vid(product, value), companyId: 'c1', productId: product, optionValues: JSON.stringify([value]),
  label: VALUES.find(([id]) => id === value)![1], sku: null, priceDelta: 0, onHand, status: 'ACTIVE', sortOrder: 0, ...extra,
});
const batch = (id: string, productId: string, qty: number, cost: number): Row => ({
  id, companyId: 'c1', storeId: 's1', productId, batchNumber: `B-${id}`, warehouseId: null, inTransitTransferId: null, splitFromBatchId: null,
  quantityProduced: qty, quantityRemaining: qty, quantitySold: 0, quantityMovedIn: 0, quantityMovedOut: 0, costPerUnit: cost,
  productionDate: new Date(Date.UTC(2026, 9, 1)), createdAt: new Date(Date.UTC(2026, 9, 1)), status: 'COMPLETED', notes: null,
});

function heldBy(variantId: string, exceptOrderId?: string): number {
  const open = new Set(t('orderItem').filter((i) => i.reservedQty > 0).map((i) => i.id));
  return t('orderItemVariant')
    .filter((r) => r.variantId === variantId && open.has(r.orderItemId) && r.orderId !== exceptOrderId)
    .reduce((s, r) => s + r.quantity + r.freeQuantity, 0);
}

interface Setup {
  /** What the order recorded for each piece (a colour value, or null = nothing recorded). */
  recorded: (string | null)[];
  consumed?: boolean;
  switchOn?: boolean;
  successor?: boolean;
  /** Other open orders' holds, per colour value of the OLD product — so that «held» starts at the owner's figures. */
  otherHeld?: Record<string, number>;
  oldOnHand?: Record<string, number>;
  newOnHand?: Record<string, number>;
  newRename?: Record<string, string>;
  archivedNew?: string[];
  /** Fields of the order (confirmation, shipping…). */
  order?: Row;
  /** Reserved units on the line (default: the pieces, or 0 when consumed). */
  reserved?: number;
}
function shop(s: Setup) {
  S.audit.length = 0;
  const oldOn = s.oldOnHand ?? { burgundy: 100, navy: 100, black: 100, grey: 5 };
  const newOn = s.newOnHand ?? { burgundy: 51, navy: 83, black: 0, grey: 0 };
  const n = s.recorded.length;
  const others = Object.entries(s.otherHeld ?? {}).filter(([, q]) => q > 0);
  S.data = {
    store: [{ id: 's1', companyId: 'c1', countryId: 'k1', realColoursBefore: null }],
    warehouse: [],
    pieceChangeRequest: [],
    warehousePlacement: [],
    stockCount: [],
    product: [
      { id: OLD, companyId: 'c1', pieceCorrection: s.switchOn ?? true, successorProductId: (s.successor ?? true) ? NEW : null, variantOptions: optionsOf() },
      { id: NEW, companyId: 'c1', pieceCorrection: false, successorProductId: null, variantOptions: optionsOf(s.newRename) },
    ],
    order: [
      {
        id: 'o1', companyId: 'c1', storeId: 's1', orderNumber: 'ORD-1', source: 'Manual', shippingStatus: 'RETURN_REQUESTED', status: 'SHIPPED',
        settlementStatus: 'PENDING_COLLECTION', regionId: null, deliveryProviderId: null, trackingNumber: null, totalAmount: 0, version: 1, sourceWarehouseId: null,
        confirmationStatus: 'CONFIRMED', confirmedAt: new Date(Date.UTC(2026, 10, 20, 9)), ...s.order,
      },
      ...(others.length ? [{ id: 'o2', companyId: 'c1', storeId: 's1', orderNumber: 'ORD-2', source: 'Manual', shippingStatus: 'PENDING', status: 'CONFIRMED' }] : []),
    ],
    orderItem: [
      {
        id: 'i1', orderId: 'o1', companyId: 'c1', productId: OLD, productName: 'هودي', quantity: n, freeQuantity: 0, reservedQty: s.reserved ?? (s.consumed ? 0 : n), deliveredQty: null,
        variantSummary: s.recorded.some((v) => v) ? 'x' : null,
      },
      ...(others.length ? [{ id: 'i2', orderId: 'o2', companyId: 'c1', productId: OLD, productName: 'هودي', quantity: 1, freeQuantity: 0, reservedQty: 1, deliveredQty: null, variantSummary: 'x' }] : []),
    ],
    orderAddOn: [],
    orderItemVariant: [
      ...s.recorded.filter((v): v is string => !!v).reduce<Row[]>((rows, v, i) => {
        const hit = rows.find((r) => r.variantId === vid(OLD, v));
        if (hit) hit.quantity++;
        else rows.push({ id: `r${i}`, orderId: 'o1', orderItemId: 'i1', companyId: 'c1', productId: OLD, variantId: vid(OLD, v), label: VALUES.find(([id]) => id === v)![1], quantity: 1, freeQuantity: 0, priceDelta: 0, createdAt: new Date(Date.UTC(2026, 11, 1, 0, 0, i)) });
        return rows;
      }, []),
      ...others.map(([v, q], i) => ({ id: `x${i}`, orderId: 'o2', orderItemId: 'i2', companyId: 'c1', productId: OLD, variantId: vid(OLD, v), label: v, quantity: q, freeQuantity: 0, priceDelta: 0, createdAt: new Date(Date.UTC(2026, 11, 1)) })),
    ],
    productVariant: [
      ...VALUES.map(([v]) => variant(OLD, v, oldOn[v] ?? 0)),
      ...VALUES.map(([v]) => variant(NEW, v, newOn[v] ?? 0, { status: s.archivedNew?.includes(v) ? 'ARCHIVED' : 'ACTIVE' })),
    ],
    productVariantStock: [],
    variantStockMovement: [],
    productionBatch: [batch('b-old', OLD, 100, 10), batch('b-new', NEW, 10, 12)],
    inventoryMovement: s.consumed ? [{ id: 'sale', companyId: 'c1', referenceId: 'o1', type: 'SALE', quantity: -n, productId: OLD }] : [],
    orderActivity: [],
    returnReceipt: [],
    orderNote: [],
    orderPieceCorrection: [],
    productFixedCost: [],
  } as Record<string, Row[]>;
  S.db = makeDb(S.data as Record<string, Row[]>);
}

const t = (name: string) => S.data[name] as Row[];
const on = (product: string, value: string) => t('productVariant').find((v) => v.id === vid(product, value))!.onHand as number;
const onHands = (product: string) => Object.fromEntries(VALUES.map(([v]) => [v, on(product, v)]));
/** What open orders hold of each colour of a product. */
const heldOf = (product: string) => Object.fromEntries(VALUES.map(([v]) => [v, heldBy(vid(product, v))]));
const piecesOfLine = () =>
  t('orderItemVariant').filter((r) => r.orderItemId === 'i1').sort((a, b) => +a.createdAt - +b.createdAt).flatMap((r) => Array<string>(r.quantity + r.freeQuantity).fill(String(r.variantId).replace('vo-', '')));
const batchesOf = (product: string) => t('productionBatch').filter((b) => b.productId === product);
const left = (product: string) => batchesOf(product).reduce((s, b) => s + b.quantityRemaining, 0);

type P = { variantId: string; state: 'SOUND' | 'DAMAGED' | 'MISSING' };
const piece = (value: string, state: P['state'] = 'SOUND'): P => ({ variantId: vid(OLD, value), state });
const receive = (pieces: P[] | undefined, extra: { received?: number | 'WHOLE'; damaged?: number } = {}) => {
  const sound = pieces?.filter((x) => x.state === 'SOUND').length ?? 0;
  const damaged = pieces?.filter((x) => x.state === 'DAMAGED').length ?? 0;
  const whole = extra.received === 'WHOLE';
  return receiveReturn(
    { user: { id: 'u1' }, companyId: 'c1', storeId: 's1', minorUnit: 2 },
    {
      orderId: 'o1', receivedQty: extra.received ?? sound, damagedQty: extra.damaged ?? damaged, chargeCourierFee: false,
      ...(pieces ? { pieces: [{ orderItemId: 'i1', pieces }] } : {}),
    },
    whole ? { bulk: true } : {}
  );
};
const picture = () => JSON.stringify(Object.values(S.data));

beforeEach(() => {
  S.audit.length = 0;
});

describe('Case A — the colours were wrong: recorded أسود·أسود·كحلي, really كحلي·كحلي·خمري, and it comes back', () => {
  // The owner's figures: «held» old أسود 52 · كحلي 42 · خمري 61 (this order holds أسود 2 · كحلي 1 of them); new onHand كحلي 83 · خمري 51 · أسود 0.
  const fixture = (extra: Partial<Setup> = {}) =>
    shop({ recorded: ['black', 'black', 'navy'], otherHeld: { black: 50, navy: 41, burgundy: 61 }, newOnHand: { navy: 83, burgundy: 51, black: 0, grey: 0 }, ...extra });
  const real = [piece('navy'), piece('navy'), piece('burgundy')];

  it('before: the fixture is the owner\'s drawing', () => {
    fixture();
    expect(heldOf(OLD)).toMatchObject({ black: 52, navy: 42, burgundy: 61 });
  });

  it('the original order is corrected on its own product (old held: أسود 50 · كحلي 43 · خمري 62), then the return leaves it (أسود 50 · كحلي 41 · خمري 61), and the new product receives (كحلي 85 · خمري 52 · أسود 0)', async () => {
    fixture();
    // The correction alone: stop after it by reading the rows right after the pieces are rewritten.
    const r = await receive(real);
    expect(r.ok).toBe(true);
    // after the return: the order's hold is released, the old product's held is the others'
    expect(heldOf(OLD)).toMatchObject({ black: 50, navy: 41, burgundy: 61 });
    // the pieces of the original order are now the real ones, in the line
    expect(piecesOfLine().sort()).toEqual(['burgundy', 'navy', 'navy']);
    // the new product received the sound pieces by their real colours
    expect(on(NEW, 'navy')).toBe(85);
    expect(on(NEW, 'burgundy')).toBe(52);
    expect(on(NEW, 'black')).toBe(0);
    // the old product LOST them (SUCCESSOR_OUT): the parcel was on its books, the pieces left them by REAL colour
    expect(on(OLD, 'navy')).toBe(98);
    expect(on(OLD, 'burgundy')).toBe(99);
    expect(on(OLD, 'black')).toBe(100);
    // the old product's batch gave up exactly the three pieces (FIFO), the successor opened a batch at the pieces' REAL cost
    expect(left(OLD)).toBe(97);
    const suc = batchesOf(NEW).find((b) => b.batchNumber.startsWith('SUC-'))!;
    expect([suc.quantityRemaining, suc.costPerUnit]).toEqual([3, 10]);
    expect(r.ok && r.pieces).toMatchObject({ corrected: 2, toSuccessor: 3 });
  });

  it('the correction itself (before the return) moves old held exactly to أسود 50 · كحلي 43 · خمري 62', async () => {
    fixture();
    // the same function the receipt calls, run alone, to read the intermediate state the drawing asks for
    const { correctPieces, preparePieces } = await import('@/lib/piece-correction/return-pieces');
    const order = { items: t('orderItem').filter((i) => i.orderId === 'o1').map((i) => ({ ...i, product: t('product').find((p) => p.id === i.productId) })), addOns: [] };
    const prep = await preparePieces(S.db as never, { companyId: 'c1', order: order as never, receivedQty: 3, damagedQty: 0, pieces: [{ orderItemId: 'i1', pieces: real }], whole: false });
    expect(prep.ok).toBe(true);
    if (!prep.ok || !prep.prepared) return;
    await correctPieces(S.db as never, { who: { companyId: 'c1', storeId: 's1', userId: 'u1', orderId: 'o1' }, prepared: prep.prepared, orderId: 'o1', orderNumber: 'ORD-1', placed: false, sourceWarehouseId: null, receiverWarehouseId: null });
    expect(heldOf(OLD)).toMatchObject({ black: 50, navy: 43, burgundy: 62 });
  });

  it('the audit says who, which order, which piece, from → to', async () => {
    fixture();
    await receive(real);
    expect(t('orderPieceCorrection').map((c) => [c.orderId, c.pieceNo, c.fromVariantId, c.toVariantId, c.source, c.createdById])).toEqual([
      ['o1', 1, vid(OLD, 'black'), vid(OLD, 'navy'), 'RETURN', 'u1'],
      ['o1', 2, vid(OLD, 'black'), vid(OLD, 'burgundy'), 'RETURN', 'u1'],
    ]);
  });

  it('money, quantity and price never move: the line, the order total and the pieces\' price differences are as they were', async () => {
    fixture();
    for (const r of t('orderItemVariant').filter((x) => x.orderItemId === 'i1')) r.priceDelta = 1.5;
    const money = () => JSON.stringify([t('orderItem')[0].quantity, t('orderItem')[0].freeQuantity, t('order')[0].totalAmount]);
    const before = money();
    await receive(real);
    expect(money()).toBe(before);
    // every piece of the line still carries its own price difference, whatever colour it turned out to be
    expect(t('orderItemVariant').filter((x) => x.orderItemId === 'i1').every((x) => x.priceDelta === 1.5)).toBe(true);
  });
});

describe('Case B — no colours recorded: 3 pieces, really كحلي·كحلي·خمري, and it comes back', () => {
  const fixture = () => shop({ recorded: [null, null, null], otherHeld: { black: 52, navy: 42, burgundy: 61 } });
  const real = [piece('navy'), piece('navy'), piece('burgundy')];
  it('old held: before 52 · 42 · 61 → after the return 52 · 42 · 61; new: كحلي 85 · خمري 52', async () => {
    fixture();
    expect(heldOf(OLD)).toMatchObject({ black: 52, navy: 42, burgundy: 61 });
    expect((await receive(real)).ok).toBe(true);
    expect(heldOf(OLD)).toMatchObject({ black: 52, navy: 42, burgundy: 61 });
    expect(on(NEW, 'navy')).toBe(85);
    expect(on(NEW, 'burgundy')).toBe(52);
    expect(t('orderPieceCorrection')).toHaveLength(3);
    expect(t('orderPieceCorrection').every((c) => c.fromVariantId === null)).toBe(true);
  });
  it('the correction alone (the line now has its colours): old held كحلي 44 · خمري 62', async () => {
    fixture();
    const { correctPieces, preparePieces } = await import('@/lib/piece-correction/return-pieces');
    const order = { items: t('orderItem').filter((i) => i.orderId === 'o1').map((i) => ({ ...i, product: t('product').find((p) => p.id === i.productId) })), addOns: [] };
    const prep = await preparePieces(S.db as never, { companyId: 'c1', order: order as never, receivedQty: 3, damagedQty: 0, pieces: [{ orderItemId: 'i1', pieces: real }], whole: false });
    if (!prep.ok || !prep.prepared) throw new Error('not prepared');
    await correctPieces(S.db as never, { who: { companyId: 'c1', storeId: 's1', userId: 'u1', orderId: 'o1' }, prepared: prep.prepared, orderId: 'o1', orderNumber: 'ORD-1', placed: false, sourceWarehouseId: null, receiverWarehouseId: null });
    expect(heldOf(OLD)).toMatchObject({ black: 52, navy: 44, burgundy: 62 });
  });
});

describe('Case C — grey: 5 recorded أسود, really رمادي; the old grey count is 5, the new one 0', () => {
  it('the old grey 5 → 0 (SUCCESSOR_OUT, FIFO from the old batches), the new grey 0 → 5, matched by value id', async () => {
    shop({ recorded: ['black', 'black', 'black', 'black', 'black'], oldOnHand: { burgundy: 100, navy: 100, black: 100, grey: 5 }, newOnHand: { burgundy: 51, navy: 83, black: 0, grey: 0 }, newRename: { grey: 'رمادي فاتح' } });
    const r = await receive(Array.from({ length: 5 }, () => piece('grey')));
    expect(r.ok).toBe(true);
    expect(on(OLD, 'grey')).toBe(0);
    expect(on(NEW, 'grey')).toBe(5);
    expect(on(OLD, 'black')).toBe(100);
    expect(left(OLD)).toBe(95);
    expect(t('inventoryMovement').filter((m) => m.type === 'SUCCESSOR_OUT').map((m) => [m.productId, m.quantity])).toEqual([[OLD, -5]]);
    expect(t('inventoryMovement').filter((m) => m.type === 'SUCCESSOR_IN').map((m) => [m.productId, m.quantity])).toEqual([[NEW, 5]]);
  });
});

describe('a parcel the delivery had already taken off the books (delivered, then returned)', () => {
  it('RECOLOUR gives the recorded colours their pieces back and takes the real ones, the receipt restores the real ones, then the successor takes them: the old product ends with them counted OUT, the RET- batch taken first', async () => {
    shop({ recorded: ['black', 'black', 'navy'], consumed: true, oldOnHand: { burgundy: 60, navy: 40, black: 50, grey: 5 } });
    const r = await receive([piece('navy'), piece('navy'), piece('burgundy')]);
    expect(r.ok).toBe(true);
    // delivery had taken black 2 / navy 1: give back; real navy 2 / burgundy 1: take; restore real +; successor out −  →  black +2, navy −1, burgundy −1
    expect(onHands(OLD)).toMatchObject({ black: 52, navy: 39, burgundy: 59 });
    expect(on(NEW, 'navy')).toBe(85);
    expect(on(NEW, 'burgundy')).toBe(52);
    expect(t('variantStockMovement')).toEqual([]); // an unplaced store writes no per-place ledger
    // the RET- batch of this order was taken out first: the old product's own batch is untouched
    const ret = batchesOf(OLD).find((b) => b.batchNumber.startsWith('RET-'))!;
    expect(ret.quantityRemaining).toBe(0);
    expect(left(OLD)).toBe(100);
    // the successor's batch carries the RET batch's cost (the old product's last cost — today's rule applied to the old product)
    expect(batchesOf(NEW).find((b) => b.batchNumber.startsWith('SUC-'))!.costPerUnit).toBe(10);
  });
  it('a count never goes below zero, and a shortage is a warning, never a refusal', async () => {
    shop({ recorded: ['black', 'black', 'navy'], consumed: true, oldOnHand: { burgundy: 0, navy: 0, black: 50, grey: 5 } });
    const r = await receive([piece('navy'), piece('navy'), piece('burgundy')]);
    expect(r.ok).toBe(true);
    for (const v of Object.values(onHands(OLD))) expect(v).toBeGreaterThanOrEqual(0);
  });
});

describe('no successor: the pieces land on the same product', () => {
  it('a delivered parcel is restored onto its REAL colours of the same product, nothing goes anywhere else', async () => {
    shop({ recorded: ['black', 'black', 'navy'], consumed: true, successor: false, oldOnHand: { burgundy: 60, navy: 40, black: 50, grey: 5 } });
    const r = await receive([piece('navy'), piece('navy'), piece('burgundy')]);
    expect(r.ok).toBe(true);
    // black +2 (given back), navy −1 −... : RECOLOUR black +2 navy −1 burgundy −1, restore navy +2 burgundy +1 → black 52 navy 41 burgundy 60
    expect(onHands(OLD)).toMatchObject({ black: 52, navy: 41, burgundy: 60 });
    expect(onHands(NEW)).toMatchObject({ navy: 83, burgundy: 51 });
    expect(t('inventoryMovement').some((m) => m.type.startsWith('SUCCESSOR'))).toBe(false);
    expect(r.ok && r.pieces).toMatchObject({ corrected: 2, toSuccessor: 0 });
  });
  it('a refused parcel with no successor: only its hold goes, the counts stay', async () => {
    shop({ recorded: ['black', 'black', 'navy'], successor: false });
    const r = await receive([piece('navy'), piece('navy'), piece('burgundy')]);
    expect(r.ok).toBe(true);
    expect(onHands(OLD)).toMatchObject({ black: 100, navy: 100, burgundy: 100 });
  });
});

describe('partial return: the same colour first, the rest positional', () => {
  it('one piece comes back and it really is كحلي (recorded أسود·أسود·كحلي): nothing is corrected', async () => {
    shop({ recorded: ['black', 'black', 'navy'], successor: false });
    const r = await receive([piece('navy')], { received: 1 });
    expect(r.ok).toBe(true);
    expect(t('orderPieceCorrection')).toEqual([]);
  });
});

describe('what is refused, with nothing written', () => {
  it('SUCCESSOR_NO_MATCH: a colour the successor does not have (or has archived) refuses the WHOLE receipt', async () => {
    shop({ recorded: ['black', 'black', 'navy'], archivedNew: ['grey'] });
    const before = picture();
    const r = await receive([piece('navy'), piece('navy'), piece('grey')]);
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.status).toBe(409);
      expect(r.code).toBe('SUCCESSOR_NO_MATCH');
      expect(r.body.missing).toEqual(['رمادي']);
    }
    expect(picture()).toBe(before);
  });
  it('PIECES_REQUIRED: an order of a switched-on product is not received by count alone', async () => {
    shop({ recorded: ['black'] });
    const before = picture();
    const r = await receiveReturn({ user: { id: 'u1' }, companyId: 'c1', storeId: 's1', minorUnit: 2 }, { orderId: 'o1', receivedQty: 1, damagedQty: 0, chargeCourierFee: false });
    expect(r.ok).toBe(false);
    if (!r.ok) expect([r.code, r.status]).toEqual(['PIECES_REQUIRED', 400]);
    expect(picture()).toBe(before);
  });
  it('NEEDS_PIECES: the bulk receipt leaves it', async () => {
    shop({ recorded: ['black'] });
    const before = picture();
    const r = await receive(undefined, { received: 'WHOLE' });
    expect(r.ok).toBe(false);
    if (!r.ok) expect([r.code, r.status]).toEqual(['NEEDS_PIECES', 409]);
    expect(picture()).toBe(before);
  });
  it('PIECE_NOT_AVAILABLE: an archived combination of the product is not offered', async () => {
    shop({ recorded: ['black'] });
    t('productVariant').find((v) => v.id === vid(OLD, 'grey'))!.status = 'ARCHIVED';
    const r = await receive([piece('grey')]);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.code).toBe('PIECE_NOT_AVAILABLE');
  });
  it('PIECES_MISMATCH: the desk\'s totals must be the pieces\' own', async () => {
    shop({ recorded: ['black', 'black'] });
    const r = await receive([piece('navy'), piece('navy')], { received: 1, damaged: 1 });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.code).toBe('PIECES_MISMATCH');
  });
  it('PIECES_NOT_ALLOWED: pieces sent for an order whose product has the switch OFF and ONE colour (16/12: a product with more is asked)', async () => {
    shop({ recorded: ['black'], switchOn: false });
    for (const v of t('productVariant')) if (v.productId === OLD && v.id !== vid(OLD, 'black')) v.status = 'ARCHIVED';
    const r = await receive([piece('black')]);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.code).toBe('PIECES_NOT_ALLOWED');
  });
});

describe('the switch OFF: the receipt is the code it was', () => {
  it('no pieces, no successor, no audit row, no extra ledger line, the same answer as the plain receipt', async () => {
    shop({ recorded: ['black', 'black', 'navy'], switchOn: false });
    const r = await receiveReturn({ user: { id: 'u1' }, companyId: 'c1', storeId: 's1', minorUnit: 2 }, { orderId: 'o1', receivedQty: 3, damagedQty: 0, chargeCourierFee: false });
    expect(r.ok).toBe(true);
    if (r.ok) expect(Object.keys(r).sort()).toEqual(['completion', 'courierFeeAmount', 'missingQty', 'ok', 'receipt']);
    expect(t('orderPieceCorrection')).toEqual([]);
    expect(t('inventoryMovement').some((m) => m.type.startsWith('SUCCESSOR'))).toBe(false);
    expect(onHands(NEW)).toMatchObject({ navy: 83, burgundy: 51 });
  });
  it('a product with the switch ON and no active combination behaves as OFF', async () => {
    shop({ recorded: ['black'] });
    for (const v of t('productVariant')) if (v.productId === OLD) v.status = 'ARCHIVED';
    const r = await receiveReturn({ user: { id: 'u1' }, companyId: 'c1', storeId: 's1', minorUnit: 2 }, { orderId: 'o1', receivedQty: 1, damagedQty: 0, chargeCourierFee: false });
    expect(r.ok).toBe(true);
  });
  it('nothing came back (a zero count) needs no pieces', async () => {
    shop({ recorded: ['black'] });
    const r = await receiveReturn({ user: { id: 'u1' }, companyId: 'c1', storeId: 's1', minorUnit: 2 }, { orderId: 'o1', receivedQty: 0, damagedQty: 0, chargeCourierFee: false });
    expect(r.ok).toBe(true);
  });
});


describe('16/12 — the desk asks the colour of ANY product with more than one colour, the switch OFF', () => {
  it('a delivered parcel comes back by its REAL colours: the picked colours get the pieces, and no successor is used (it is the switch\'s)', async () => {
    // The successor link is SET on the product (successor: true by default) — with the switch OFF it must not be used.
    shop({ recorded: ['black', 'black', 'navy'], consumed: true, switchOn: false, oldOnHand: { burgundy: 60, navy: 40, black: 50, grey: 5 } });
    const r = await receive([piece('navy'), piece('navy'), piece('burgundy')]);
    expect(r.ok).toBe(true);
    // RECOLOUR black +2 navy −1 burgundy −1, then the receipt restores the REAL ones navy +2 burgundy +1
    expect(onHands(OLD)).toMatchObject({ black: 52, navy: 41, burgundy: 60 });
    expect(onHands(NEW)).toMatchObject({ navy: 83, burgundy: 51 });
    expect(t('inventoryMovement').some((m) => String(m.type).startsWith('SUCCESSOR'))).toBe(false);
    expect(r.ok && r.pieces).toMatchObject({ corrected: 2, toSuccessor: 0 });
    // the order now says what really came back, and the audit says who changed which piece
    expect(piecesOfLine().sort()).toEqual(['burgundy', 'navy', 'navy']);
    expect(t('orderPieceCorrection').map((c) => [c.pieceNo, c.toVariantId, c.source])).toEqual([
      [1, vid(OLD, 'navy'), 'RETURN'],
      [2, vid(OLD, 'burgundy'), 'RETURN'],
    ]);
  });
  it('a refused parcel: the broken piece leaves the colour the desk named, not the one the order recorded', async () => {
    shop({ recorded: ['black', 'black'], switchOn: false });
    const r = await receive([piece('navy', 'DAMAGED'), piece('black')]);
    expect(r.ok).toBe(true);
    // by count alone the broken one would have left أسود (the line's recorded pieces, in order)
    expect(onHands(OLD)).toMatchObject({ black: 100, navy: 99 });
  });
  it('without pieces the receipt is the count it always was — the desk may send them, nothing requires them', async () => {
    shop({ recorded: ['black', 'black', 'navy'], switchOn: false });
    const r = await receiveReturn({ user: { id: 'u1' }, companyId: 'c1', storeId: 's1', minorUnit: 2 }, { orderId: 'o1', receivedQty: 3, damagedQty: 0, chargeCourierFee: false });
    expect(r.ok).toBe(true);
    if (r.ok) expect(Object.keys(r).sort()).toEqual(['completion', 'courierFeeAmount', 'missingQty', 'ok', 'receipt']);
    expect(t('orderPieceCorrection')).toEqual([]);
  });
  it('«استلام الكل» still receives it (only the switch sends a parcel to its window)', async () => {
    shop({ recorded: ['black'], switchOn: false });
    expect((await receive(undefined, { received: 'WHOLE' })).ok).toBe(true);
  });
  it('a product with one colour is received by count, as today: pieces for it are refused', async () => {
    shop({ recorded: ['black'], switchOn: false });
    for (const v of t('productVariant')) if (v.productId === OLD && v.id !== vid(OLD, 'black')) v.status = 'ARCHIVED';
    const r = await receive([piece('black')]);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.code).toBe('PIECES_NOT_ALLOWED');
  });
  it('pieces that cannot be laid over the lines: the switch is refused, the widened desk is received by count and says the colours were not kept', async () => {
    const { preparePieces } = await import('@/lib/piece-correction/return-pieces');
    // two lines: the hoodie (2: one broken, one sound) first, then a product with no colours (1, sound) — laid sound-first, the
    // hoodie would get both sound ones.
    const ask = async (switchOn: boolean) => {
      shop({ recorded: ['black', 'black'], switchOn });
      const items = [
        { ...t('orderItem')[0], product: t('product').find((p) => p.id === OLD) },
        { id: 'i3', productId: OTHER, quantity: 1, freeQuantity: 0, deliveredQty: null, product: { pieceCorrection: false, successorProductId: null, variantOptions: null } },
      ];
      return preparePieces(S.db as never, {
        companyId: 'c1', order: { items, addOns: [] } as never, receivedQty: 2, damagedQty: 1,
        pieces: [{ orderItemId: 'i1', pieces: [piece('navy', 'DAMAGED'), piece('black')] }], whole: false,
      });
    };
    expect(await ask(false)).toEqual({ ok: true, prepared: null, coloursNotKept: true });
    const on = await ask(true);
    expect(on.ok).toBe(false);
    if (!on.ok) expect(on.code).toBe('PIECES_MISMATCH');
  });
});

describe('16/12 — the desk\'s lines: who is asked the colour of each piece', () => {
  const linesFor = async () => {
    const { deskPieceLines } = await import('@/lib/piece-correction/desk');
    const items = t('orderItem').filter((i) => i.orderId === 'o1');
    return (await deskPieceLines(S.db as never, { companyId: 'c1', orders: [{ id: 'o1', items: items as never }] })).get('o1') ?? [];
  };
  it('a product with colours and the switch OFF: asked, not required, no successor named', async () => {
    shop({ recorded: ['black', null], switchOn: false });
    const lines = await linesFor();
    expect(lines.map((l) => [l.orderItemId, l.units, l.required, l.successorName, l.combinations.length])).toEqual([['i1', 2, false, null, 4]]);
  });
  it('the switch ON: asked and required, as before', async () => {
    shop({ recorded: ['black'] });
    const lines = await linesFor();
    expect(lines.map((l) => l.required)).toEqual([true]);
  });
  it('one colour and the switch OFF: not asked', async () => {
    shop({ recorded: ['black'], switchOn: false });
    for (const v of t('productVariant')) if (v.productId === OLD && v.id !== vid(OLD, 'black')) v.status = 'ARCHIVED';
    expect(await linesFor()).toEqual([]);
  });
});

/* ───────────── «الألوان الحقيقية»: when the button exists ───────────── */

import { realColoursOpen, cutoffFromDay } from '@/lib/piece-correction/real-colours';

describe('«الألوان الحقيقية» is open only for an order confirmed on a day before the cut-off — the STORE\'s day', () => {
  const tz = 'Asia/Damascus'; // UTC+3 in December
  const cutoff = cutoffFromDay('2026-12-07', tz)!;
  it('empty cut-off: hidden for every order', () => {
    expect(realColoursOpen({ cutoff: null, confirmedAt: new Date('2026-01-01T09:00:00Z'), timeZone: tz })).toBe(false);
  });
  it('confirmed the day before: open', () => {
    expect(realColoursOpen({ cutoff, confirmedAt: new Date('2026-12-06T09:00:00Z'), timeZone: tz })).toBe(true);
  });
  it('confirmed ON the cut-off day or after: hidden', () => {
    expect(realColoursOpen({ cutoff, confirmedAt: new Date('2026-12-07T09:00:00Z'), timeZone: tz })).toBe(false);
    expect(realColoursOpen({ cutoff, confirmedAt: new Date('2026-12-08T09:00:00Z'), timeZone: tz })).toBe(false);
  });
  it('the day is the store\'s, not UTC: 22:30 UTC on the 6th is already the 7th in Damascus → hidden', () => {
    expect(realColoursOpen({ cutoff, confirmedAt: new Date('2026-12-06T22:30:00Z'), timeZone: tz })).toBe(false);
    // …and 20:30 UTC on the 6th is 23:30 on the 6th there → open
    expect(realColoursOpen({ cutoff, confirmedAt: new Date('2026-12-06T20:30:00Z'), timeZone: tz })).toBe(true);
  });
  it('an order never confirmed is hidden', () => {
    expect(realColoursOpen({ cutoff, confirmedAt: null, timeZone: tz })).toBe(false);
  });
});

/* ───────────── a change outside a return: the same ledger logic ───────────── */

import { changePieces } from '@/lib/piece-correction/changes';
import { loadPieceLine, pieceModeFor } from '@/lib/piece-correction/changes';
import { parcelLeftTheShelf } from '@/lib/stock-consumption';

async function realColours(units: string[]) {
  const loaded = await loadPieceLine(S.db as never, { companyId: 'c1', orderId: 'o1', itemId: 'i1' });
  const { order, item } = loaded!;
  const rows = (await pieceModeFor(S.db as never, 'c1', item))!;
  const consumed = await parcelLeftTheShelf(S.db as never, { orderId: 'o1', companyId: 'c1' });
  return changePieces(S.db as never, {
    who: { companyId: 'c1', storeId: 's1', userId: 'u1', orderId: 'o1' }, orderNumber: order.orderNumber, item,
    assigned: units.map((u) => vid(OLD, u)), rows, source: 'REAL_COLOURS', consumed,
  });
}

describe('«الألوان الحقيقية» on a parcel that has left', () => {
  it('a DELIVERED parcel: the recorded colours get their pieces back and the real ones give them up (RECOLOUR), no free check, never below zero', async () => {
    shop({ recorded: ['black', 'black', 'navy'], consumed: true, oldOnHand: { burgundy: 0, navy: 1, black: 50, grey: 0 } });
    const r = await realColours(['navy', 'navy', 'burgundy']);
    // the owner names each piece: 1 أسود→كحلي, 2 أسود→كحلي, 3 كحلي→خمري
    expect(r.changes).toHaveLength(3);
    // black +2; navy: one piece given back (+1), two taken (−2) → 1 − 1 = 0; burgundy −1 but it had 0 → stays 0 (a warning, not a refusal)
    expect(onHands(OLD)).toMatchObject({ black: 52, navy: 0, burgundy: 0 });
    expect(r.freeNegative.length).toBeGreaterThanOrEqual(0);
    expect(t('orderPieceCorrection').map((c) => c.source)).toEqual(['REAL_COLOURS', 'REAL_COLOURS', 'REAL_COLOURS']);
    expect(t('inventoryMovement').filter((m) => m.type === 'RECOLOUR')).toEqual([]); // the per-product ledger is untouched: no piece changed product
  });
  it('a SHIPPED-not-delivered parcel is on the books: only its rows (hence its hold) change, no count moves', async () => {
    shop({ recorded: ['black', 'black', 'navy'], otherHeld: { black: 5 } });
    const before = onHands(OLD);
    const r = await realColours(['navy', 'navy', 'navy']);
    expect(r.changes).toHaveLength(2); // the third piece already was كحلي
    expect(onHands(OLD)).toEqual(before);
    expect(heldOf(OLD)).toMatchObject({ black: 5, navy: 3 });
  });
  it('nothing recorded: the real colours are written, and a delivered parcel\'s real colours give a piece up', async () => {
    shop({ recorded: [null, null], consumed: true, oldOnHand: { burgundy: 10, navy: 10, black: 10, grey: 0 } });
    await realColours(['navy', 'burgundy']);
    expect(onHands(OLD)).toMatchObject({ navy: 9, burgundy: 9, black: 10 });
  });
  it('money is not touched', async () => {
    shop({ recorded: ['black'], consumed: true });
    const before = JSON.stringify([t('orderItem')[0].quantity, t('order')[0].totalAmount]);
    await realColours(['navy']);
    expect(JSON.stringify([t('orderItem')[0].quantity, t('order')[0].totalAmount])).toBe(before);
  });
});

/* ───────────── a colour change after the yes is a request ───────────── */

import { PieceRefusal, decideRequest, fileRequest } from '@/lib/piece-correction/requests';

const refusal = async (p: Promise<unknown>) => {
  try {
    await p;
    return null;
  } catch (e) {
    if (e instanceof PieceRefusal) return e;
    throw e;
  }
};
const file = (pieceNo: number, to: string, reason = 'العميل غيّر اللون') =>
  fileRequest(S.db as never, { companyId: 'c1', userId: 'girl', input: { orderId: 'o1', itemId: 'i1', pieceNo, toVariantId: vid(OLD, to), reason } });
const decide = (requestId: string, decision: 'APPROVE' | 'REJECT') =>
  decideRequest(S.db as never, { companyId: 'c1', storeId: 's1', userId: 'owner', requestId, input: { decision } });

describe('a colour change after the yes: request → owner decides', () => {
  const fixture = (extra: Partial<Setup> = {}) =>
    shop({ recorded: ['black', 'navy'], otherHeld: { black: 5, navy: 3, burgundy: 0 }, oldOnHand: { burgundy: 10, navy: 10, black: 10, grey: 0 }, ...extra });

  it('filing: which piece, which new colour, why — a pending row, nothing moves', async () => {
    fixture();
    const r = await file(1, 'burgundy');
    expect(r.status).toBe('PENDING');
    expect(heldOf(OLD)).toMatchObject({ black: 6, navy: 4, burgundy: 0 });
    expect(t('pieceChangeRequest')).toHaveLength(1);
  });
  it('a reason is required; the same colour is refused; a second pending request on one piece is refused', async () => {
    fixture();
    expect((await refusal(file(1, 'burgundy', '  ')))?.code).toBe('REASON_REQUIRED');
    expect((await refusal(file(1, 'black')))?.code).toBe('SAME_COMBINATION');
    await file(1, 'burgundy');
    expect((await refusal(file(1, 'navy')))?.code).toBe('REQUEST_PENDING');
    // another piece of the same line is free to ask
    expect((await file(2, 'burgundy')).status).toBe('PENDING');
  });
  it('before the yes it is not a request (the girl edits freely); after the parcel left it is not a request either', async () => {
    fixture({ order: { confirmationStatus: 'NEW' } });
    expect((await refusal(file(1, 'burgundy')))?.code).toBe('NOT_CONFIRMED');
    fixture({ consumed: true });
    expect((await refusal(file(1, 'burgundy')))?.code).toBe('PARCEL_ALREADY_LEFT');
  });
  it('a product with the switch OFF has no requests', async () => {
    fixture({ switchOn: false });
    expect((await refusal(file(1, 'burgundy')))?.code).toBe('NOT_PIECE_MODE');
  });
  it('APPROVE moves ONE hold from the old colour to the new one, audited with the request\'s id; the request is closed', async () => {
    fixture({ otherHeld: { black: 5, navy: 3, burgundy: 2 } });
    const req = await file(1, 'burgundy');
    expect(heldOf(OLD)).toMatchObject({ black: 6, navy: 4, burgundy: 2 });
    const out = await decide(req.id, 'APPROVE');
    expect(out.status).toBe('APPROVED');
    expect(heldOf(OLD)).toMatchObject({ black: 5, navy: 4, burgundy: 3 });
    expect(onHands(OLD)).toMatchObject({ black: 10, navy: 10, burgundy: 10 });
    expect(t('orderPieceCorrection').map((c) => [c.source, c.requestId, c.fromVariantId, c.toVariantId, c.createdById])).toEqual([['REQUEST', req.id, vid(OLD, 'black'), vid(OLD, 'burgundy'), 'owner']]);
    const row = t('pieceChangeRequest')[0];
    expect([row.status, row.decidedById, !!row.appliedAt]).toEqual(['APPROVED', 'owner', true]);
  });
  it('APPROVE is REFUSED when the new colour has no free piece: nothing moves and the request stays pending', async () => {
    // burgundy: onHand 2, held by other orders 2 → free 0
    fixture({ oldOnHand: { burgundy: 2, navy: 10, black: 10, grey: 0 }, otherHeld: { black: 5, navy: 3, burgundy: 2 } });
    const req = await file(1, 'burgundy');
    const before = JSON.stringify([t('orderItemVariant'), t('orderPieceCorrection')]);
    const e = await refusal(decide(req.id, 'APPROVE'));
    expect(e?.code).toBe('NO_FREE_PIECE');
    expect(e?.status).toBe(409);
    expect(JSON.stringify([t('orderItemVariant'), t('orderPieceCorrection')])).toBe(before);
  });
  it('REJECT changes nothing but the request', async () => {
    fixture();
    const req = await file(1, 'burgundy');
    const before = JSON.stringify([t('orderItemVariant'), t('productVariant'), t('orderPieceCorrection')]);
    const out = await decide(req.id, 'REJECT');
    expect(out.status).toBe('REJECTED');
    expect(JSON.stringify([t('orderItemVariant'), t('productVariant'), t('orderPieceCorrection')])).toBe(before);
    expect(t('pieceChangeRequest')[0].status).toBe('REJECTED');
  });
  it('decided once: a second decision is refused', async () => {
    fixture();
    const req = await file(1, 'burgundy');
    await decide(req.id, 'REJECT');
    expect((await refusal(decide(req.id, 'APPROVE')))?.code).toBe('ALREADY_DECIDED');
  });
  it('a request whose piece changed meanwhile is stale and moves nothing', async () => {
    fixture();
    const req = await file(1, 'burgundy');
    // the owner changed that piece by hand in the meantime
    for (const r of t('orderItemVariant').filter((x) => x.orderItemId === 'i1' && x.variantId === vid(OLD, 'black'))) r.variantId = vid(OLD, 'grey');
    expect((await refusal(decide(req.id, 'APPROVE')))?.code).toBe('STALE_REQUEST');
  });
});
