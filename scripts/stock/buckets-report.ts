/**
 * THE STOCK BUCKETS REPORT — «مشحون» (PR-2) — a repeatable, READ-ONLY picture of the owner's four buckets
 * (متاح → محجوز → مشحون → مسلَّم), per product, per warehouse and per combination (size × colour), with the list of everything
 * the rows say that does not add up. It is the «day one» look: run it before the screens show the new figures, and read what
 * they will say.
 *
 *   node --import tsx scripts/stock/buckets-report.ts [--store <id>] [--product <id>]… [--name <fragment>] [--all]
 *                                                     [--limit 50] [--out tmp/stock-buckets] [--json]
 *
 * With no `--out` it prints the Arabic report. With `--out` it writes `<out>/<ISO time>/report.md` + `report.json` — the folder
 * is git-ignored ONLY under the repository's `tmp/` (the rest of the tree is not), and is made private (0700 / 0600).
 * An option it does not know, a `--flag=value` it cannot read or a flag with no value is REFUSED: a typo must never turn a
 * one-product run into the heaviest run on the whole database (`parseArgs`).
 *
 * FOUR GUARANTEES, each one a test (`buckets-report.test.ts`):
 *   1. READ-ONLY BY THE DATABASE, not by good manners. Everything runs in ONE transaction that starts with
 *      `SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY` (the baseline's own constant, `READ_ONLY_START`): any write, from this
 *      file or from a library it calls, is refused by PostgreSQL itself, and every figure below is one instant. The same transaction
 *      gives up on a lock after `LOCK_TIMEOUT` and on one statement after `STATEMENT_TIMEOUT` (`openSnapshot`): a reading must never
 *      queue behind a migration — and, holding a table's lock while it waits, queue the whole shop behind itself.
 *   2. NO CUSTOMER DATA. Every read names its columns (`select`), and none of them is a customer's name, phone, address or city.
 *      An order is told by its NUMBER only. Nothing here uses `include`.
 *   3. THE FIGURES ARE THE PRODUCT'S OWN. The buckets are `src/lib/stock-buckets.ts`'s (the very functions the screens will call) —
 *      this file computes no bucket of its own, only reads the rows the anomalies are told from.
 *   4. A CORNER COUNTED ONCE. A partly delivered parcel with no `deliveredQty` on a line is counted «راجع» only and listed under
 *      ⚠️ with where it gets fixed (BACKLOG STK-14, the coordinator's ruling of 13/12); a held line whose reservation is below its
 *      quantity is listed ⚠️ and changes nothing (STK-15). The report decides nothing and writes nothing.
 *
 * It also times itself (`timings`): the first real measurement of what the readers cost on the shop's own rows (BACKLOG STK-9).
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { PrismaClient, type Prisma } from '@prisma/client';
import { READ_ONLY_START } from '../erp/baseline';
import { DELIVERED_SHIPPING, SHIPPING_GONE } from '../../src/lib/order-state';
import { handedHoldingWhere, holdingWhere, onHandWhere } from '../../src/lib/reservation';
import { addOnUnitsBack, lineUnitsBack } from '../../src/lib/returning-units';
import { placesOf } from '../../src/lib/stock-places';
import {
  SALE_LINE,
  bucketsForProducts,
  bucketsForVariants,
  COMING_BACK_STATES,
  consumedCandidatesWhere,
  unattributedBuckets,
  type StockBuckets,
} from '../../src/lib/stock-buckets';

type Tx = Prisma.TransactionClient;

export const REPORT_VERSION = 1;
/** How many order numbers each list shows, unless `--limit` says otherwise. The count above a list is always the whole. */
export const DEFAULT_LIMIT = 50;
/** How many ids go into one `IN (…)` — the same ceiling the reader keeps. */
const IN_CHUNK = 2000;
const DAY_MS = 86_400_000;
/** What the page says when a name cannot be found — never the id: nothing on the page is an id (`buckets-report.test.ts` scans for a fallback to one). */
export const NO_PRODUCT = '(منتج غير معروف)';
export const NO_WAREHOUSE = '(مخزن غير معروف)';
export const NO_COLOUR = '(لون غير معروف)';
export const NO_STORE = '(متجر غير معروف)';

export interface ReportOptions {
  /** One store only (its id). Left out: every store, and each company's products that belong to none. */
  storeId?: string;
  /** Only these products (ids). */
  productIds?: string[];
  /** Only products whose name contains this, any case. */
  name?: string;
  /** Print products with nothing to say too. A filter (`storeId`, `productIds`, `name`) already means «show what I asked for». */
  all?: boolean;
  limit?: number;
}

/** A place in a product's table: a warehouse, or the orders that name none yet. */
export interface PlaceBuckets {
  /** `null` = «بلا مخزن بعد» — the orders that joined no shipment yet (they hold, they have not chosen a shelf). */
  warehouseId: string | null;
  name: string;
  /** What the batches (or the combination's own place row) say is on that shelf. */
  onHand: number;
  buckets: StockBuckets;
}

export interface CombinationReport {
  variantId: string;
  label: string;
  /** `ProductVariant.onHand` — the combination's count for the whole store. */
  onHand: number;
  buckets: StockBuckets;
  /** A store placed in warehouses: the combination in each warehouse that has a place row for it. */
  places: PlaceBuckets[];
}

export interface ProductReport {
  storeId: string | null;
  storeName: string | null;
  productId: string;
  name: string;
  /** Σ batches — the product's whole shelf (every warehouse, the road, no place). */
  onHand: number;
  /** Units of the shelf that are not in a warehouse: on the road between two, or with no place. */
  offWarehouse: { inTransit: number; unplaced: number };
  total: StockBuckets;
  warehouses: PlaceBuckets[];
  /**
   * What the orders with NO warehouse hold and have handed over. Only `booked` and `shipped` (and `delivered`) mean anything here: the shelf is
   * asked as 0, so `free`, `inWarehouse` and `owned` come out ≤ 0 in the JSON — noise the page never prints (it shows «—»); do not read them.
   */
  noWarehouse: StockBuckets | null;
  combinations: CombinationReport[];
  /** `total − Σ combinations` — what only the product knows («غير موزّع»), never clipped. */
  unattributed: StockBuckets | null;
  /** E: the colours' counts against the batches. `difference = colours − batches`. */
  colours: { batches: number; colours: number; difference: number } | null;
  /** Units listed under a ⚠️ for this product. */
  warnings: { partialNoQuantity: number; heldBelowQuantity: number };
}

export type AnomalyCode =
  | 'PARTIAL_NO_QUANTITY'
  | 'HELD_BELOW_QUANTITY'
  | 'HANDED_NO_WAREHOUSE'
  | 'DELIVERED_NO_SALE'
  | 'RETURNING_NOT_RECEIVED'
  | 'RECEIVED_EMPTY'
  | 'ON_SEALED_BATCH_NO_STAMP'
  | 'COLOURS_VS_BATCHES';

export interface AnomalyRow {
  orderNumber?: string;
  productId?: string;
  productName?: string;
  units?: number;
  ageDays?: number;
  detail?: string;
  /** The reader counts these units in NO bucket (e.g. a partly delivered parcel with no sale line): a fact to chase, not a figure on the page. */
  notCounted?: boolean;
}

export interface Anomaly {
  code: AnomalyCode;
  /** ⚠️ = the figure the screens will print is off by this; ℹ️ = a fact the owner should know. */
  level: 'WARN' | 'INFO';
  titleAr: string;
  /** 🔧 where it gets fixed — or, said plainly, that no door does it today. */
  fixAr: string;
  total: number;
  units: number;
  rows: AnomalyRow[];
}

/** The «who got the pieces» questions of the hoodie case (the plan's queries A–G) — read-only, by order number. */
export interface Diagnostics {
  /** A · A2 · B: pieces that reached a product through the successor link, and (when asked) when and for which order. */
  successor: {
    productId: string;
    productName: string;
    direction: 'IN' | 'OUT';
    pieces: number;
    lines: number;
    firstDay: string | null;
    lastDay: string | null;
    byColour: { label: string; pieces: number; lines: number }[];
    byOrder: { orderNumber: string; day: string; colour: string; pieces: number }[];
  }[];
  /** C: pieces whose colour was corrected, by who corrected it and from which colour to which. */
  corrections: { productId: string; productName: string; source: string; from: string | null; to: string | null; pieces: number }[];
  /** D: colour-change requests approved AFTER the waybill was printed or the parcel handed over. */
  lateColourChanges: { orderNumber: string; pieceNo: number; decidedAt: string; afterPrint: boolean; afterHandover: boolean }[];
  /** F: the switches that decide where a returned piece lands. */
  switches: { productId: string; productName: string; pieceCorrection: boolean; successorProductId: string | null; successorName: string | null; options: string[] }[];
  /** G: a partly delivered line with pieces of more than one colour — where «the first pieces» may guess wrong. */
  partialManyColours: { orderNumber: string; productName: string; units: number; delivered: number; colours: number }[];
}

export interface BucketsReport {
  version: number;
  takenAt: string;
  scope: { storeId: string | null; productIds: string[] | null; name: string | null; all: boolean; limit: number };
  stores: { id: string; name: string }[];
  products: ProductReport[];
  /** How many orders `consumedComingBack` reads before it asks the ledger, per scope — the number STK-9's gate is about. */
  /** `orders` = the survivors the owed-back read keeps; `scanned` = every order in a state a parcel can come back from, which is what it drives from. */
  candidates: { storeId: string | null; storeName: string | null; orders: number; scanned: number }[];
  anomalies: Anomaly[];
  diagnostics: Diagnostics;
  timings: { bucketsMs: number; anomaliesMs: number; diagnosticsMs: number; totalMs: number };
}

// ───────────────────────────────── small pure helpers ─────────────────────────────────

const chunks = <T>(items: readonly T[], size = IN_CHUNK): T[][] => {
  const parts: T[][] = [];
  for (let i = 0; i < items.length; i += size) parts.push(items.slice(i, i + size));
  return parts;
};

/** Whole days between two instants, never negative. */
export const ageInDays = (from: Date | null | undefined, takenAt: string): number | undefined =>
  from ? Math.max(0, Math.floor((Date.parse(takenAt) - from.getTime()) / DAY_MS)) : undefined;

const isoDay = (d: Date) => d.toISOString().slice(0, 10);

const emptyBuckets = (b: StockBuckets): boolean =>
  b.free === 0 && b.booked === 0 && b.shipped.total === 0 && b.inWarehouse === 0 && b.owned === 0;

// ───────────────────────────────── the reading ─────────────────────────────────

/** How long the reading waits for a lock before it gives up — a migration holding or queueing a lock must never find us in its way. */
export const LOCK_TIMEOUT = '5s';
/** How long ONE statement may run. A runaway read is stopped by the database, not left to a client timer that may not cancel it. */
export const STATEMENT_TIMEOUT = '5min';

/**
 * Opens the snapshot: the read-only start FIRST (it is what makes the database refuse every write — a transaction's mode can only
 * be set before its first query), then the two timeouts (local to this transaction, gone when it ends), then the database's own clock.
 * Returns the instant the figures are of.
 */
export async function openSnapshot(tx: Tx): Promise<string> {
  await tx.$executeRawUnsafe(READ_ONLY_START);
  await tx.$queryRaw`SELECT set_config('lock_timeout', ${LOCK_TIMEOUT}, true), set_config('statement_timeout', ${STATEMENT_TIMEOUT}, true)`;
  const [{ now }] = await tx.$queryRaw<{ now: Date }[]>`SELECT clock_timestamp() AS now`;
  return now.toISOString();
}

/** Reads everything inside ONE read-only snapshot. */
export async function takeBucketsReport(client: PrismaClient, opts: ReportOptions = {}): Promise<BucketsReport> {
  const limit = opts.limit ?? DEFAULT_LIMIT;
  if (!Number.isInteger(limit) || limit < 1 || limit > 1000) throw new Error('الحدّ (--limit) لازم يكون رقم صحيح من 1 لـ1000');
  return client.$transaction(
    async (tx) => {
      const takenAt = await openSnapshot(tx);
      const started = Date.now();
      return readEverything(tx, takenAt, { ...opts, limit }, started);
    },
    { timeout: 10 * 60_000, maxWait: 30_000 }
  );
}

interface Scope {
  companyId: string;
  storeId: string | null;
  storeName: string | null;
}

async function readEverything(tx: Tx, takenAt: string, opts: ReportOptions & { limit: number }, started: number): Promise<BucketsReport> {
  const filtered = Boolean(opts.storeId || opts.productIds?.length || opts.name);
  const stores = await tx.store.findMany({
    where: opts.storeId ? { id: opts.storeId } : {},
    select: { id: true, name: true, companyId: true },
    orderBy: { id: 'asc' },
  });
  if (opts.storeId && stores.length === 0) throw new Error('المتجر (--store) مش موجود');
  // A scope is one store — plus, per company, the goods of products that belong to NO store, so nothing disappears quietly.
  const scopes: Scope[] = stores.map((s) => ({ companyId: s.companyId, storeId: s.id, storeName: s.name }));
  if (!opts.storeId) {
    const companies = await tx.company.findMany({ select: { id: true }, orderBy: { id: 'asc' } });
    for (const c of companies) scopes.push({ companyId: c.id, storeId: null, storeName: null });
  }

  const products: ProductReport[] = [];
  const candidates: BucketsReport['candidates'] = [];
  const productScopes: { scope: Scope; ids: string[] }[] = [];
  const t0 = Date.now();
  for (const scope of scopes) {
    const found = await readScope(tx, scope, opts, filtered);
    products.push(...found.products);
    candidates.push({ storeId: scope.storeId, storeName: scope.storeName, orders: found.candidates.orders, scanned: found.candidates.scanned });
    productScopes.push({ scope, ids: found.allProductIds });
  }
  const bucketsMs = Date.now() - t0;

  const t1 = Date.now();
  const anomalies = await readAnomalies(tx, takenAt, productScopes, products, opts.limit);
  const anomaliesMs = Date.now() - t1;
  // The per-product warning counts are told from the anomaly rows, so the product's own section can say «⚠️» next to its figures.
  const byProduct = (code: AnomalyCode) => {
    const m = new Map<string, number>();
    for (const row of anomalies.find((a) => a.code === code)?.allRows ?? []) {
      if (row.productId && !row.notCounted) m.set(row.productId, (m.get(row.productId) ?? 0) + (row.units ?? 0));
    }
    return m;
  };
  const partial = byProduct('PARTIAL_NO_QUANTITY');
  const below = byProduct('HELD_BELOW_QUANTITY');
  for (const p of products) p.warnings = { partialNoQuantity: partial.get(p.productId) ?? 0, heldBelowQuantity: below.get(p.productId) ?? 0 };

  const t2 = Date.now();
  const diagnostics = await readDiagnostics(tx, productScopes, opts.limit);
  const diagnosticsMs = Date.now() - t2;

  return {
    version: REPORT_VERSION,
    takenAt,
    scope: { storeId: opts.storeId ?? null, productIds: opts.productIds?.length ? opts.productIds : null, name: opts.name ?? null, all: Boolean(opts.all), limit: opts.limit },
    stores: stores.map((s) => ({ id: s.id, name: s.name })),
    products,
    candidates,
    // the whole list of rows was only for the per-product counts above; the page and the JSON carry the cut one
    anomalies: anomalies.map((a): Anomaly => ({ code: a.code, level: a.level, titleAr: a.titleAr, fixAr: a.fixAr, total: a.total, units: a.units, rows: a.rows })),
    diagnostics,
    timings: { bucketsMs, anomaliesMs, diagnosticsMs, totalMs: Date.now() - started },
  };
}

/** The products of one scope, with their buckets: the product, each warehouse, each combination. */
async function readScope(
  tx: Tx,
  scope: Scope,
  opts: ReportOptions,
  filtered: boolean
): Promise<{ products: ProductReport[]; candidates: { orders: number; scanned: number }; allProductIds: string[] }> {
  const { companyId, storeId } = scope;
  const prods = await tx.product.findMany({
    where: {
      companyId,
      storeId,
      ...(opts.productIds?.length ? { id: { in: opts.productIds } } : {}),
      ...(opts.name ? { name: { contains: opts.name, mode: 'insensitive' as const } } : {}),
    },
    select: { id: true, name: true },
    orderBy: { id: 'asc' },
  });
  const candidates = {
    orders: await tx.order.count({ where: consumedCandidatesWhere({ companyId, storeId }) }),
    scanned: await tx.order.count({ where: { companyId, ...(storeId ? { storeId } : {}), shippingStatus: { in: [...COMING_BACK_STATES] } } }),
  };
  if (prods.length === 0) return { products: [], candidates, allProductIds: [] };
  const productIds = prods.map((p) => p.id);

  const warehouses = await tx.warehouse.findMany({ where: { companyId }, select: { id: true, name: true }, orderBy: { id: 'asc' } });
  const warehouseName = new Map(warehouses.map((w) => [w.id, w.name]));
  const batches = await tx.productionBatch.findMany({
    where: onHandWhere(companyId, { in: productIds }, storeId),
    select: { productId: true, quantityRemaining: true, warehouseId: true, inTransitTransferId: true },
  });
  const variantRows = await tx.productVariant.findMany({
    where: { companyId, productId: { in: productIds }, status: 'ACTIVE' },
    select: { id: true, productId: true, label: true, onHand: true },
    orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }],
  });
  // The colour cards' per-warehouse rows: a long list of combinations goes in chunks (one `IN` of tens of thousands of binds is a statement PostgreSQL refuses).
  const placeRows: { variantId: string; warehouseId: string | null; onHand: number }[] = [];
  for (const part of chunks(variantRows.map((v) => v.id))) {
    placeRows.push(
      ...(await tx.productVariantStock.findMany({
        where: { companyId, variantId: { in: part }, warehouseId: { not: null } },
        select: { variantId: true, warehouseId: true, onHand: true },
      }))
    );
  }
  const placed = new Map<string, Map<string, number>>(); // variantId → warehouseId → onHand
  for (const r of placeRows) {
    if (!r.warehouseId) continue;
    const m = placed.get(r.variantId) ?? new Map<string, number>();
    m.set(r.warehouseId, (m.get(r.warehouseId) ?? 0) + r.onHand);
    placed.set(r.variantId, m);
  }

  const places = new Map(
    productIds.map((id) => [id, placesOf(batches.filter((b) => b.productId === id))] as const)
  );
  // Every warehouse of the company, and any warehouse a batch names that the list does not (a deleted one): none is dropped.
  const warehouseIds = [...new Set([...warehouses.map((w) => w.id), ...batches.flatMap((b) => (b.warehouseId ? [b.warehouseId] : []))])];
  const onHandOf = new Map(productIds.map((id) => [id, batches.filter((b) => b.productId === id).reduce((s, b) => s + b.quantityRemaining, 0)] as const));

  // The product's own figures: the whole store, then each warehouse, then the orders that name none.
  const totals = await bucketsForProducts(tx, { companyId, storeId, productIds, withDelivered: true });
  const perWarehouse = new Map<string, Map<string, StockBuckets>>();
  for (const wid of warehouseIds) {
    const mine = new Map(productIds.map((id) => [id, places.get(id)!.warehouses.find((x) => x.id === wid)?.onHand ?? 0] as const));
    perWarehouse.set(wid, await bucketsForProducts(tx, { companyId, storeId, productIds, sourceWarehouseId: wid, onHandOf: mine, withDelivered: true }));
  }
  const unplacedOrders = await bucketsForProducts(tx, {
    companyId,
    storeId,
    productIds,
    sourceWarehouseId: null,
    onHandOf: new Map(productIds.map((id) => [id, 0] as const)),
    withDelivered: true,
  });

  const out: ProductReport[] = [];
  for (const p of prods) {
    const total = totals.get(p.id)!;
    const warehousesOut: PlaceBuckets[] = [];
    for (const wid of warehouseIds) {
      const b = perWarehouse.get(wid)!.get(p.id)!;
      const onHand = places.get(p.id)!.warehouses.find((x) => x.id === wid)?.onHand ?? 0;
      if (onHand !== 0 || !emptyBuckets(b) || (b.delivered ?? 0) !== 0) warehousesOut.push({ warehouseId: wid, name: warehouseName.get(wid) ?? NO_WAREHOUSE, onHand, buckets: b });
    }
    const nowhere = unplacedOrders.get(p.id)!;
    const noWarehouse = emptyBuckets(nowhere) && (nowhere.delivered ?? 0) === 0 ? null : nowhere;

    const mineVariants = variantRows.filter((v) => v.productId === p.id);
    const combinations: CombinationReport[] = [];
    let unattributed: StockBuckets | null = null;
    let colours: ProductReport['colours'] = null;
    if (mineVariants.length > 0) {
      const asked = { companyId, productId: p.id, storeId, withDelivered: true };
      const atStore = await bucketsForVariants(tx, { ...asked, variants: mineVariants.map((v) => ({ id: v.id, onHand: v.onHand })) });
      const atWarehouse = new Map<string, Map<string, StockBuckets>>();
      for (const wid of warehouseIds) {
        if (!mineVariants.some((v) => placed.get(v.id)?.has(wid))) continue;
        atWarehouse.set(
          wid,
          await bucketsForVariants(tx, {
            ...asked,
            sourceWarehouseId: wid,
            variants: mineVariants.map((v) => ({ id: v.id, onHand: placed.get(v.id)?.get(wid) ?? 0 })),
          })
        );
      }
      for (const v of mineVariants) {
        combinations.push({
          variantId: v.id,
          label: v.label,
          onHand: v.onHand,
          buckets: atStore.get(v.id)!,
          places: [...atWarehouse].map(([wid, m]) => ({
            warehouseId: wid,
            name: warehouseName.get(wid) ?? NO_WAREHOUSE,
            onHand: placed.get(v.id)?.get(wid) ?? 0,
            buckets: m.get(v.id)!,
          })),
        });
      }
      unattributed = unattributedBuckets(total, combinations.map((c) => c.buckets));
      const sum = mineVariants.reduce((s, v) => s + v.onHand, 0);
      colours = { batches: onHandOf.get(p.id)!, colours: sum, difference: sum - onHandOf.get(p.id)! };
    }

    const speaks = !emptyBuckets(total) || (total.delivered ?? 0) !== 0 || noWarehouse !== null || (colours?.difference ?? 0) !== 0;
    if (!filtered && !opts.all && !speaks) continue;
    out.push({
      storeId,
      storeName: scope.storeName,
      productId: p.id,
      name: p.name,
      onHand: onHandOf.get(p.id)!,
      offWarehouse: { inTransit: places.get(p.id)!.inTransit, unplaced: places.get(p.id)!.unplaced },
      total,
      warehouses: warehousesOut,
      noWarehouse,
      combinations,
      unattributed,
      colours,
      warnings: { partialNoQuantity: 0, heldBelowQuantity: 0 },
    });
  }
  return { products: out, candidates, allProductIds: productIds };
}

// ───────────────────────────────── the anomalies ─────────────────────────────────

type WithAll = Anomaly & { allRows: AnomalyRow[] };

/** One row per order and product: a line and an add-on of the same product on the same order are ONE row, their units added (the reader sums both). */
function rowsOf() {
  const byKey = new Map<string, AnomalyRow>();
  return {
    add(row: AnomalyRow) {
      const key = `${row.orderNumber ?? ''}|${row.productId ?? ''}`;
      const had = byKey.get(key);
      if (had) had.units = (had.units ?? 0) + (row.units ?? 0);
      else byKey.set(key, { ...row });
    },
    list: (): AnomalyRow[] => [...byKey.values()],
  };
}

/** Every list is cut to `limit` rows for the page; the whole of it is kept for the per-product counts. */
const anomaly = (a: Omit<Anomaly, 'total' | 'units' | 'rows'>, all: AnomalyRow[], limit: number): WithAll => ({
  ...a,
  total: all.length,
  units: all.reduce((s, r) => s + (r.units ?? 0), 0),
  rows: all.slice(0, limit),
  allRows: all,
});

async function readAnomalies(
  tx: Tx,
  takenAt: string,
  productScopes: { scope: Scope; ids: string[] }[],
  products: ProductReport[],
  limit: number
): Promise<WithAll[]> {
  const names = new Map<string, string>();
  const partial: AnomalyRow[] = [];
  const below: AnomalyRow[] = [];
  const handedNoWarehouse: AnomalyRow[] = [];
  const deliveredNoSale: AnomalyRow[] = [];
  const returning: AnomalyRow[] = [];
  const receivedEmpty: AnomalyRow[] = [];
  const sealed: AnomalyRow[] = [];

  for (const { scope, ids } of productScopes) {
    if (ids.length === 0) continue;
    const { companyId, storeId } = scope;
    for (const p of await tx.product.findMany({ where: { companyId, id: { in: ids } }, select: { id: true, name: true } })) names.set(p.id, p.name);
    const nameOf = (id: string) => names.get(id) ?? NO_PRODUCT;
    const orderScope = { companyId, ...(storeId ? { storeId } : {}) };

    // The ledger's word that the shelf lost a line: a SALE carrying the order's id for the product (`alreadyMoved`'s own rule). Read once, for the lists below that ask it.
    const delivered = await tx.orderItem.findMany({
      where: { companyId, productId: { in: ids }, order: { ...orderScope, shippingStatus: { in: [...DELIVERED_SHIPPING] } } },
      select: { orderId: true, productId: true, quantity: true, freeQuantity: true, deliveredQty: true, order: { select: { orderNumber: true, deliveredAt: true, shippingStatus: true } } },
      orderBy: { orderId: 'asc' },
    });
    const sold = new Set<string>();
    for (const part of chunks([...new Set(delivered.map((d) => d.orderId))])) {
      for (const m of await tx.inventoryMovement.findMany({
        where: { companyId, type: SALE_LINE, productId: { in: ids }, referenceId: { in: part } },
        select: { referenceId: true, productId: true },
      })) sold.add(`${m.referenceId}|${m.productId}`);
    }

    // ⚠️ STK-14 — PARTIALLY_DELIVERED, a line with no `deliveredQty`: «راجع» only — when the books took the parcel out (a SALE line) AND the desk has
    // not counted it yet (no return receipt: `consumedCandidatesWhere`). Otherwise the reader counts the line in NO bucket, and its row says so
    // (`notCounted`): with no SALE nothing left the shelf; with a receipt the desk's count already put the pieces back on it.
    for (const l of await tx.orderItem.findMany({
      where: { companyId, productId: { in: ids }, deliveredQty: null, order: { ...orderScope, shippingStatus: 'PARTIALLY_DELIVERED' } },
      select: { orderId: true, productId: true, quantity: true, freeQuantity: true, order: { select: { orderNumber: true, updatedAt: true, returnReceipt: { select: { id: true } } } } },
      orderBy: { orderId: 'asc' },
    })) {
      const taken = sold.has(`${l.orderId}|${l.productId}`);
      const received = l.order.returnReceipt !== null;
      partial.push({
        orderNumber: l.order.orderNumber,
        productId: l.productId,
        productName: nameOf(l.productId),
        units: l.quantity + l.freeQuantity,
        ageDays: ageInDays(l.order.updatedAt, takenAt),
        ...(!taken
          ? { notCounted: true, detail: 'وما إله حركة بيع (SALE): الرف ما نقص بسببه، فمش معدود «راجع» ولا «مسلَّم»' }
          : received
            ? { notCounted: true, detail: 'وانستلم بالمكتب (استلام مرتجع): القطع رجعت عالرف، فمش معدودة «راجع» ولا «مسلَّم»' }
            : {}),
      });
    }

    // ⚠️ STK-15 — a held line (with pieces) whose reservation is below its quantity: the pieces count more than the product holds.
    const held = holdingWhere({ companyId, productId: { in: ids }, storeId });
    for (const l of await tx.orderItem.findMany({
      where: { ...held, variants: { some: { companyId, variantId: { not: null } } } },
      select: { productId: true, quantity: true, freeQuantity: true, reservedQty: true, order: { select: { orderNumber: true } } },
      orderBy: { orderId: 'asc' },
    })) {
      const units = l.quantity + l.freeQuantity;
      if (l.reservedQty < units) {
        below.push({ orderNumber: l.order.orderNumber, productId: l.productId, productName: nameOf(l.productId), units: units - l.reservedQty, detail: `${l.reservedQty} محجوز من ${units}` });
      }
    }

    // ℹ️ handed over to the courier and still holding, with no warehouse named — lines and add-ons, as the reader sums them.
    const noWarehouseRows = rowsOf();
    const noWarehouseWhere = handedHoldingWhere({ companyId, productId: { in: ids }, storeId, sourceWarehouseId: null });
    for (const l of await tx.orderItem.findMany({
      where: noWarehouseWhere,
      select: { productId: true, reservedQty: true, order: { select: { orderNumber: true, shippedAt: true } } },
      orderBy: { orderId: 'asc' },
    })) {
      noWarehouseRows.add({ orderNumber: l.order.orderNumber, productId: l.productId, productName: nameOf(l.productId), units: l.reservedQty, ageDays: ageInDays(l.order.shippedAt, takenAt) });
    }
    for (const l of await tx.orderAddOn.findMany({
      where: noWarehouseWhere,
      select: { productId: true, reservedQty: true, order: { select: { orderNumber: true, shippedAt: true } } },
    })) {
      noWarehouseRows.add({ orderNumber: l.order.orderNumber, productId: l.productId, productName: nameOf(l.productId), units: l.reservedQty, ageDays: ageInDays(l.order.shippedAt, takenAt) });
    }
    handedNoWarehouse.push(...noWarehouseRows.list());

    // ℹ️ delivered (or partly) and the ledger has no SALE for that order and product: the shelf never lost those units.
    // A partly delivered line with no `deliveredQty` is «راجع» territory (STK-14) and is told ONCE, above; a line that delivered nothing lost nothing.
    for (const d of delivered) {
      if (sold.has(`${d.orderId}|${d.productId}`)) continue;
      if (d.order.shippingStatus === 'PARTIALLY_DELIVERED' && d.deliveredQty === null) continue;
      const units = d.deliveredQty ?? d.quantity + d.freeQuantity;
      if (units <= 0) continue;
      deliveredNoSale.push({ orderNumber: d.order.orderNumber, productId: d.productId, productName: nameOf(d.productId), units, ageDays: ageInDays(d.order.deliveredAt, takenAt) });
    }

    // ℹ️ coming back and nobody here has counted it — the reader's own two parts, so these units add up to the page's «راجع» + «راجع من طرد مستهلَك»:
    //   · HELD: the courier says «راجع» and the order still holds the pieces (`handedHoldingWhere … returningOnly`) — the units are what it holds;
    //   · CONSUMED: the books already took the parcel out (a partial delivery, a delivery undone), it is not delivered and nobody has counted it
    //     (`consumedCandidatesWhere` + a SALE line) — the units are the desk's own count (`lineUnitsBack`, and `addOnUnitsBack` for an add-on).
    const coming = rowsOf();
    const comingHeld = handedHoldingWhere({ companyId, productId: { in: ids }, storeId, returningOnly: true });
    for (const l of await tx.orderItem.findMany({
      where: comingHeld,
      select: { productId: true, reservedQty: true, order: { select: { orderNumber: true, returnedAt: true, updatedAt: true } } },
    })) {
      coming.add({ orderNumber: l.order.orderNumber, productId: l.productId, productName: nameOf(l.productId), units: l.reservedQty, ageDays: ageInDays(l.order.returnedAt ?? l.order.updatedAt, takenAt) });
    }
    for (const l of await tx.orderAddOn.findMany({
      where: comingHeld,
      select: { productId: true, reservedQty: true, order: { select: { orderNumber: true, returnedAt: true, updatedAt: true } } },
    })) {
      coming.add({ orderNumber: l.order.orderNumber, productId: l.productId, productName: nameOf(l.productId), units: l.reservedQty, ageDays: ageInDays(l.order.returnedAt ?? l.order.updatedAt, takenAt) });
    }
    const asked = new Set(ids);
    const candidates = (
      await tx.order.findMany({
        where: consumedCandidatesWhere({ companyId, storeId }),
        select: {
          id: true,
          orderNumber: true,
          returnedAt: true,
          updatedAt: true,
          shippingStatus: true,
          items: { select: { productId: true, quantity: true, freeQuantity: true, deliveredQty: true } },
          addOns: { select: { productId: true, quantity: true } },
        },
      })
    ).filter((o) => o.items.some((i) => asked.has(i.productId)) || o.addOns.some((a) => asked.has(a.productId)));
    const consumed = new Set<string>();
    for (const part of chunks(candidates.map((o) => o.id))) {
      for (const m of await tx.inventoryMovement.findMany({
        where: { companyId, type: SALE_LINE, productId: { in: ids }, referenceId: { in: part } },
        select: { referenceId: true, productId: true },
      })) consumed.add(`${m.referenceId}|${m.productId}`);
    }
    for (const o of candidates) {
      const since = o.returnedAt ?? o.updatedAt;
      for (const line of o.items) {
        if (!asked.has(line.productId) || !consumed.has(`${o.id}|${line.productId}`)) continue;
        coming.add({ orderNumber: o.orderNumber, productId: line.productId, productName: nameOf(line.productId), units: lineUnitsBack(line), ageDays: ageInDays(since, takenAt), detail: o.shippingStatus });
      }
      for (const addOn of o.addOns) {
        if (!asked.has(addOn.productId) || !consumed.has(`${o.id}|${addOn.productId}`)) continue;
        coming.add({ orderNumber: o.orderNumber, productId: addOn.productId, productName: nameOf(addOn.productId), units: addOnUnitsBack(o.items, addOn), ageDays: ageInDays(since, takenAt), detail: o.shippingStatus });
      }
    }
    returning.push(...coming.list().filter((r) => (r.units ?? 0) > 0));

    // ℹ️ the desk counted a parcel and found nothing in it.
    const empties = await tx.returnReceipt.findMany({
      where: { companyId, receivedQty: 0, damagedQty: 0, expectedQty: { gt: 0 }, order: { ...orderScope, items: { some: { companyId, productId: { in: ids } } } } },
      select: { expectedQty: true, inspectedAt: true, order: { select: { id: true, orderNumber: true, items: { where: { companyId, productId: { in: ids } }, select: { productId: true } } } } },
    });
    const wasConsumed = new Set<string>();
    for (const part of chunks(empties.map((e) => e.order.id))) {
      for (const m of await tx.inventoryMovement.findMany({ where: { companyId, type: SALE_LINE, referenceId: { in: part } }, select: { referenceId: true } })) wasConsumed.add(m.referenceId ?? '');
    }
    for (const e of empties) {
      const productId = e.order.items[0]?.productId;
      receivedEmpty.push({ orderNumber: e.order.orderNumber, productId, productName: productId ? nameOf(productId) : undefined, units: e.expectedQty, ageDays: ageInDays(e.inspectedAt, takenAt), detail: wasConsumed.has(e.order.id) ? 'الطرد كان مستهلَك' : 'الطرد ما انستهلك (الحجز انفك)' });
    }

    // ℹ️ on a trolley that was handed over, without the order's own stamp — counted as handed over only because of its trolley. Only what is HELD counts:
    // the reader's own `handedHoldingWhere`, narrowed to the orders the stamp (`shippedAt`) and the status do NOT already hand over.
    // (The filter is written INSIDE the `AND` on purpose: the shelf-facts guard `every-writer-of-the-shelf-facts-calls-shadow-shelf.test.ts` reads a literal `shippedAt: null`
    // anywhere outside a filter as the builder of a write — this script writes nothing — and a `const` of its own would be exactly that.)
    const sealedRows = rowsOf();
    const sealedHeld = { AND: [handedHoldingWhere({ companyId, productId: { in: ids }, storeId }), { order: { shippedAt: null, shippingStatus: { notIn: [...SHIPPING_GONE] } } }] };
    for (const l of await tx.orderItem.findMany({
      where: sealedHeld,
      select: { productId: true, reservedQty: true, order: { select: { orderNumber: true, shippingStatus: true } } },
      orderBy: { orderId: 'asc' },
    })) {
      sealedRows.add({ orderNumber: l.order.orderNumber, productId: l.productId, productName: nameOf(l.productId), units: l.reservedQty, detail: l.order.shippingStatus });
    }
    for (const l of await tx.orderAddOn.findMany({
      where: sealedHeld,
      select: { productId: true, reservedQty: true, order: { select: { orderNumber: true, shippingStatus: true } } },
    })) {
      sealedRows.add({ orderNumber: l.order.orderNumber, productId: l.productId, productName: nameOf(l.productId), units: l.reservedQty, detail: l.order.shippingStatus });
    }
    sealed.push(...sealedRows.list());
  }

  const coloursOff: AnomalyRow[] = products
    .filter((p) => p.colours && p.colours.difference !== 0)
    .map((p) => ({ productId: p.productId, productName: p.name, units: p.colours!.difference, detail: `الألوان ${p.colours!.colours} · الدفعات ${p.colours!.batches}` }));

  const oldestFirst = (rows: AnomalyRow[]) => [...rows].sort((a, b) => (b.ageDays ?? -1) - (a.ageDays ?? -1) || (a.orderNumber ?? '').localeCompare(b.orderNumber ?? ''));
  return [
    anomaly({ code: 'PARTIAL_NO_QUANTITY', level: 'WARN', titleAr: '⚠️ طرد جزئي بلا كمية مسلّمة — معدود «راجع» بس، مش «مسلَّم» (STK-14)', fixAr: '🔧 الكميات المسلّمة بتتسجّل بباب التسليم الجزئي (`POST /api/ops/tracking/deliver` ← `recordPartialDelivery`، `partial-delivery.ts`)، بس هالباب بيقبل بس طرد SHIPPED أو OUT_FOR_DELIVERY أو FAILED_DELIVERY، والطرد هون بحالة PARTIALLY_DELIVERED وهي حالة نهائية (`shipping-workflow.ts`) — فما إله باب عادي اليوم: تصحيحه بتجاوز (`orders.unlock`) من المنسّق أو بقرار المالك. الخطوات بالـrunbook.' }, oldestFirst(partial), limit),
    anomaly({ code: 'HELD_BELOW_QUANTITY', level: 'WARN', titleAr: '⚠️ سطر محجوز بأقل من كميته — قطع التركيبة بتنعدّ أكتر من اللي المنتج حاجزه (STK-15)', fixAr: '🔧 ما في تغيير بالكتابة هون (قرار المنسّق): الفرق بيطلع بـ«غير موزّع» بالمحجوز، سالب، ولا بيتقصّ. المصدر: تبديل الطرود (`parcel-swap.ts`).' }, oldestFirst(below), limit),
    anomaly({ code: 'HANDED_NO_WAREHOUSE', level: 'INFO', titleAr: 'ℹ️ مسلَّم للشركة وما إله مخزن', fixAr: '🔧 بيطلع «بلا مخزن بعد» بالتقرير، وبيدخل بأرقام المتجر كلو بس مش بأي مخزن. المخزن بيتحدّد لما الطلب ينضم لشحنة (`ops/shipments`)؛ القديم من قبل المخازن بيضل هيك.' }, oldestFirst(handedNoWarehouse), limit),
    anomaly({ code: 'DELIVERED_NO_SALE', level: 'INFO', titleAr: 'ℹ️ مسلَّم وما إله حركة بيع (SALE) — الرف ما نقص بسببه', fixAr: '🔧 `scripts/backfill-delivered-stock.ts` بلا `--apply` بيعرضهم؛ وقبل `--apply` اسأل المالك: بيعيد كتابة الكلفة (ملاحظة RV899 بأول الملف).' }, oldestFirst(deliveredNoSale), limit),
    anomaly({ code: 'RETURNING_NOT_RECEIVED', level: 'INFO', titleAr: 'ℹ️ راجع لسا ما انستلم (من الأقدم) — مجموع قطعه = «راجع» + «راجع من طرد مستهلَك» بجدول المنتجات فوق، وبيضل «مشحون» لحد ما مكتب المرتجعات يعدّه', fixAr: '🔧 مكتب المرتجعات (`/ops/returns`): استلم الطرود الموجودة فعلاً بس. اللي مش موجود بيضل مشحون واسأل عنه الشركة. الطلب اللي جنبو حالة شحن (SHIPPED · PARTIALLY_DELIVERED…) طردو انسحب من الرف قبل — تسليم جزئي أو تراجع عن تسليم.' }, oldestFirst(returning), limit),
    anomaly({ code: 'RECEIVED_EMPTY', level: 'INFO', titleAr: 'ℹ️ طرد انعدّ بالمكتب فاضي (ولا قطعة سليمة ولا تالفة)', fixAr: '🔧 طرد ما انستهلك وانعدّ فاضي: الحجز بينفك فبيرجع متاح وهو مش موجود (`return-receipt.ts`). لا تستلم طرد بصفر لحد ما يصير «يضل راجع» (PR-5).' }, oldestFirst(receivedEmpty), limit),
    anomaly({ code: 'ON_SEALED_BATCH_NO_STAMP', level: 'INFO', titleAr: 'ℹ️ طلب على دفعة مسلَّمة بلا ختم وقت التسليم — معدود مشحون بسبب دفعته بس', fixAr: '🔧 بيتحوّل لطلب مرفوض بـPR-4 (النقل لدفعة مسلَّمة بلا ختم). اليوم بيتعدّ مشحون وما بيتمدّد.' }, sealed, limit),
    anomaly({ code: 'COLOURS_VS_BATCHES', level: 'WARN', titleAr: '⚠️ مجموع الألوان ≠ مجموع الدفعات', fixAr: '🔧 جرد على ورقة الجرد (`/inventory/counts`): كل لون على حدة، ومعتمِد غير اللي عدّ.' }, coloursOff, limit),
  ];
}

// ───────────────────────────────── the hoodie diagnostics (A–G) ─────────────────────────────────

async function readDiagnostics(tx: Tx, productScopes: { scope: Scope; ids: string[] }[], limit: number): Promise<Diagnostics> {
  const out: Diagnostics = { successor: [], corrections: [], lateColourChanges: [], switches: [], partialManyColours: [] };
  for (const { scope, ids } of productScopes) {
    if (ids.length === 0) continue;
    const { companyId, storeId } = scope;
    const prods = await tx.product.findMany({ where: { companyId, id: { in: ids } }, select: { id: true, name: true, pieceCorrection: true, successorProductId: true, variantOptions: true } });
    const nameOf = new Map(prods.map((p) => [p.id, p.name]));
    // A successor outside the products asked about still shows by NAME, never by its id: read the names the scope did not.
    const outside = [...new Set(prods.flatMap((p) => (p.successorProductId && !nameOf.has(p.successorProductId) ? [p.successorProductId] : [])))];
    if (outside.length > 0) {
      for (const o of await tx.product.findMany({ where: { companyId, id: { in: outside } }, select: { id: true, name: true } })) nameOf.set(o.id, o.name);
    }

    // A · A2 · B — the pieces that came and went through the successor link.
    for (const direction of ['IN', 'OUT'] as const) {
      const type = `SUCCESSOR_${direction}`;
      const perProduct = await tx.inventoryMovement.groupBy({
        by: ['productId'],
        where: { companyId, type, productId: { in: ids } },
        _sum: { quantity: true },
        _count: { _all: true },
        _min: { createdAt: true },
        _max: { createdAt: true },
      });
      for (const row of perProduct) {
        const colours = await tx.variantStockMovement.groupBy({
          by: ['variantId'],
          where: { companyId, type, productId: row.productId },
          _sum: { quantity: true },
          _count: { _all: true },
        });
        const labels = new Map(
          (await tx.productVariant.findMany({ where: { companyId, id: { in: colours.map((c) => c.variantId) } }, select: { id: true, label: true } })).map((v) => [v.id, v.label])
        );
        const detail = await tx.variantStockMovement.findMany({
          where: { companyId, type, productId: row.productId },
          select: { orderId: true, variantId: true, quantity: true, createdAt: true },
          orderBy: { createdAt: 'asc' },
          take: limit,
        });
        const numbers = new Map(
          (await tx.order.findMany({ where: { companyId, id: { in: detail.map((d) => d.orderId).filter((x): x is string => Boolean(x)) } }, select: { id: true, orderNumber: true } })).map((o) => [o.id, o.orderNumber])
        );
        out.successor.push({
          productId: row.productId,
          productName: nameOf.get(row.productId) ?? NO_PRODUCT,
          direction,
          pieces: Math.abs(row._sum.quantity ?? 0),
          lines: row._count._all,
          firstDay: row._min.createdAt ? isoDay(row._min.createdAt) : null,
          lastDay: row._max.createdAt ? isoDay(row._max.createdAt) : null,
          byColour: colours.map((c) => ({ label: labels.get(c.variantId) ?? NO_COLOUR, pieces: Math.abs(c._sum.quantity ?? 0), lines: c._count._all })).sort((a, b) => b.pieces - a.pieces),
          byOrder: detail.map((d) => ({ orderNumber: (d.orderId && numbers.get(d.orderId)) || '—', day: isoDay(d.createdAt), colour: labels.get(d.variantId) ?? NO_COLOUR, pieces: Math.abs(d.quantity) })),
        });
      }
    }

    // C — pieces whose colour was corrected.
    for (const c of await tx.orderPieceCorrection.groupBy({
      by: ['productId', 'source', 'fromLabel', 'toLabel'],
      where: { companyId, productId: { in: ids } },
      _count: { _all: true },
    })) {
      out.corrections.push({ productId: c.productId, productName: nameOf.get(c.productId) ?? NO_PRODUCT, source: c.source, from: c.fromLabel, to: c.toLabel, pieces: c._count._all });
    }

    // D — a colour change approved after the waybill was printed or the parcel was handed over.
    for (const r of await tx.pieceChangeRequest.findMany({
      where: { companyId, status: 'APPROVED', decidedAt: { not: null }, order: { ...(storeId ? { storeId } : {}), items: { some: { companyId, productId: { in: ids } } } } },
      select: { pieceNo: true, decidedAt: true, order: { select: { orderNumber: true, labelPrintedAt: true, shippedAt: true } } },
      orderBy: { decidedAt: 'asc' },
    })) {
      const at = r.decidedAt!;
      const afterPrint = Boolean(r.order.labelPrintedAt && at > r.order.labelPrintedAt);
      const afterHandover = Boolean(r.order.shippedAt && at > r.order.shippedAt);
      if (afterPrint || afterHandover) out.lateColourChanges.push({ orderNumber: r.order.orderNumber, pieceNo: r.pieceNo, decidedAt: at.toISOString(), afterPrint, afterHandover });
    }

    // F — the switches (the options are read as «name: value id = label» so two products' colours can be compared by id).
    for (const p of prods) {
      out.switches.push({
        productId: p.id,
        productName: p.name,
        pieceCorrection: p.pieceCorrection,
        successorProductId: p.successorProductId,
        successorName: p.successorProductId ? (nameOf.get(p.successorProductId) ?? null) : null,
        options: optionLines(p.variantOptions),
      });
    }

    // G — a partly delivered line whose pieces are of more than one colour.
    for (const l of await tx.orderItem.findMany({
      where: { companyId, productId: { in: ids }, deliveredQty: { not: null }, order: { ...(storeId ? { storeId } : {}), companyId, shippingStatus: 'PARTIALLY_DELIVERED' }, variants: { some: { companyId, variantId: { not: null } } } },
      select: { productId: true, quantity: true, freeQuantity: true, deliveredQty: true, order: { select: { orderNumber: true } }, variants: { where: { variantId: { not: null } }, select: { variantId: true } } },
      orderBy: { orderId: 'asc' },
    })) {
      const colours = new Set(l.variants.map((v) => v.variantId));
      if (colours.size > 1) out.partialManyColours.push({ orderNumber: l.order.orderNumber, productName: nameOf.get(l.productId) ?? NO_PRODUCT, units: l.quantity + l.freeQuantity, delivered: l.deliveredQty ?? 0, colours: colours.size });
    }
  }
  return out;
}

/** `variantOptions` (a JSON text) as one line per option: «لون: id=label، id=label». Anything unreadable is said, not guessed. */
export function optionLines(raw: string | null): string[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as { name?: unknown; values?: { id?: unknown; label?: unknown }[] }[];
    if (!Array.isArray(parsed)) return ['(خيارات غير مقروءة)'];
    return parsed.map((o) => `${String(o.name ?? '?')}: ${(o.values ?? []).map((v) => `${String(v.id ?? '?')}=${String(v.label ?? '?')}`).join('، ')}`);
  } catch {
    return ['(خيارات غير مقروءة)'];
  }
}

// ───────────────────────────────── the page ─────────────────────────────────

const shippedCell = (b: StockBuckets): string =>
  b.shipped.total === 0 ? '0' : `${b.shipped.total} (مع المندوب ${b.shipped.withCourier} · راجع ${b.shipped.returning} · راجع من طرد مستهلَك ${b.shipped.owedBack})`;

/** `noShelf`: the orders that name no warehouse have no shelf of their own, so «متاح / بالمستودع / الكل» would be a held count minus nothing (a negative that reads like an oversell): they are «—». */
const row = (label: string, onHand: number | null, b: StockBuckets, noShelf = false): string =>
  `| ${label} | ${onHand === null ? '—' : onHand} | ${noShelf ? '—' : b.free} | ${b.booked} | ${shippedCell(b)} | ${noShelf ? '—' : b.inWarehouse} | ${noShelf ? '—' : b.owned} | ${b.delivered ?? '—'} |`;

const HEAD = '| | على الرف (المسجّل) | متاح | محجوز | مشحون | بالمستودع | الكل | مسلَّم |\n|---|---|---|---|---|---|---|---|';

/** The report as a page: Arabic, phone width, one section per product. Pure. */
export function renderReport(r: BucketsReport): string {
  const lines: string[] = [];
  lines.push(`# تقرير دلاء المخزون — ${r.takenAt}`);
  lines.push('');
  lines.push(
    'متاح = على الرف − كل الماسك · محجوز = ماسك وما انسلّم للشركة · مشحون = ماسك وانسلّم للشركة + راجع من طرد مستهلَك · بالمستودع = متاح + محجوز · الكل = متاح + محجوز + مشحون · مسلَّم = اللي طلع من الدفاتر بالتسليم (مش جزء من الكل).'
  );
  const scopeBits = [r.scope.storeId && `المتجر ${r.stores.find((x) => x.id === r.scope.storeId)?.name ?? NO_STORE}`, r.scope.name && `الاسم فيه «${r.scope.name}»`, r.scope.productIds && `${r.scope.productIds.length} منتج محدّد`].filter(Boolean);
  lines.push(scopeBits.length ? `النطاق: ${scopeBits.join(' · ')}` : 'النطاق: كل المتاجر، وكل المنتجات اللي عندها شي تقوله.');
  lines.push('');

  const warned = r.anomalies.filter((a) => a.level === 'WARN' && a.total > 0);
  lines.push(`## الخلاصة`);
  lines.push(`- ${r.products.length} منتج بالتقرير · ${r.anomalies.reduce((s, a) => s + (a.total > 0 ? 1 : 0), 0)} نوع ملاحظة فيها شي${warned.length ? ` (منها ${warned.length} ⚠️)` : ''}.`);
  for (const c of r.candidates) lines.push(`- طلبات «راجع من طرد مستهلَك» (${c.storeName ?? 'منتجات بلا متجر'}): ${c.orders} مرشّحة من ${c.scanned} طلب بحالة شحن بيرجع منها — القارئ بيمسح الـ${c.scanned} كلهم قبل ما يفلتر، وكلفة قراءتو بتتبعهم (STK-9).`);
  lines.push(`- وقت القراءة: دلاء ${r.timings.bucketsMs}ms · ملاحظات ${r.timings.anomaliesMs}ms · تشخيص ${r.timings.diagnosticsMs}ms · الكل ${r.timings.totalMs}ms.`);
  lines.push('');

  for (const p of r.products) {
    lines.push(`## ${p.name}${p.storeName ? ` — ${p.storeName}` : ''}`);
    lines.push('');
    lines.push(HEAD);
    lines.push(row('المتجر كلو', p.onHand, p.total));
    for (const w of p.warehouses) lines.push(row(`مخزن ${w.name}`, w.onHand, w.buckets));
    if (p.noWarehouse) lines.push(row('بلا مخزن بعد', null, p.noWarehouse, true));
    if (p.offWarehouse.inTransit !== 0 || p.offWarehouse.unplaced !== 0) {
      lines.push('');
      lines.push(`من «على الرف» برّا المخازن: بالطريق ${p.offWarehouse.inTransit} · بلا مكان ${p.offWarehouse.unplaced}`);
    }
    if (p.warnings.partialNoQuantity > 0) {
      lines.push('');
      lines.push(`⚠️ ${p.warnings.partialNoQuantity} قطعة بطرد جزئي بلا كمية مسلّمة — معدودة «راجع» بس. 🔧 تحت بالملاحظات.`);
    }
    if (p.warnings.heldBelowQuantity > 0) {
      lines.push('');
      lines.push(`⚠️ ${p.warnings.heldBelowQuantity} قطعة بسطور محجوزة بأقل من كميتها (STK-15) — قطع التركيبات بتزيد عن حجز المنتج بهالفرق.`);
    }
    if (p.combinations.length > 0) {
      lines.push('');
      lines.push('**الألوان والمقاسات** (قطع كل تركيبة بالمتجر كلو):');
      lines.push('');
      lines.push(HEAD);
      for (const c of p.combinations) lines.push(row(c.label, c.onHand, c.buckets));
      if (p.unattributed && (!emptyBuckets(p.unattributed) || (p.unattributed.delivered ?? 0) !== 0)) lines.push(row('غير موزّع', null, p.unattributed));
      const placedCombos = p.combinations.filter((c) => c.places.length > 0);
      if (placedCombos.length > 0) {
        for (const w of placedCombos[0].places) {
          lines.push('');
          lines.push(`**مخزن ${w.name}:**`);
          lines.push('');
          lines.push(HEAD);
          for (const c of p.combinations) {
            const here = c.places.find((x) => x.warehouseId === w.warehouseId);
            if (here) lines.push(row(c.label, here.onHand, here.buckets));
          }
        }
      }
    }
    if (p.colours) {
      lines.push('');
      lines.push(p.colours.difference === 0 ? `مجموع الألوان ${p.colours.colours} = مجموع الدفعات ${p.colours.batches} ✓` : `⚠️ مجموع الألوان ${p.colours.colours} ≠ مجموع الدفعات ${p.colours.batches} (الفرق ${p.colours.difference > 0 ? '+' : ''}${p.colours.difference})`);
    }
    lines.push('');
  }

  lines.push('## ملاحظات (أرقام طلبات بس)');
  lines.push('');
  for (const a of r.anomalies) {
    if (a.total === 0) continue;
    lines.push(`### ${a.titleAr} — ${a.total} ${a.units ? `(${a.units} قطعة)` : ''}`);
    lines.push('');
    lines.push(a.fixAr);
    lines.push('');
    for (const x of a.rows) {
      const bits = [x.orderNumber && `#${x.orderNumber}`, x.productName, x.units !== undefined && `${x.units} قطعة`, x.ageDays !== undefined && `عمره ${x.ageDays} يوم`, x.detail].filter(Boolean);
      lines.push(`- ${bits.join(' · ')}`);
    }
    if (a.total > a.rows.length) lines.push(`- … و${a.total - a.rows.length} غيرها (\`--limit\` بيكبّر القائمة).`);
    lines.push('');
  }
  if (r.anomalies.every((a) => a.total === 0)) lines.push('ما في ملاحظات.', '');

  const d = r.diagnostics;
  const hasDiagnostics = d.successor.length + d.corrections.length + d.lateColourChanges.length + d.partialManyColours.length > 0;
  if (hasDiagnostics || d.switches.length > 0) {
    lines.push('## تشخيص الألوان (قراءة بس)');
    lines.push('');
    for (const s of d.successor) {
      lines.push(`- قطع ${s.direction === 'IN' ? 'وصلت' : 'طلعت'} عن طريق رابط الخليفة — ${s.productName}: ${s.pieces} قطعة بـ${s.lines} حركة${s.firstDay ? ` (من ${s.firstDay} لـ${s.lastDay})` : ''}`);
      for (const c of s.byColour) lines.push(`  - ${c.label}: ${c.pieces} قطعة (${c.lines} حركة)`);
      for (const o of s.byOrder) lines.push(`  - #${o.orderNumber} · ${o.day} · ${o.colour} · ${o.pieces}`);
    }
    for (const c of d.corrections) lines.push(`- تصحيح لون — ${c.productName}: ${c.pieces} قطعة · ${c.source} · ${c.from ?? '—'} ← ${c.to ?? '—'}`);
    for (const x of d.lateColourChanges) lines.push(`- تغيير لون انقبل بعد ${x.afterHandover ? 'تسليم الشركة' : 'طباعة البوليصة'} — #${x.orderNumber} قطعة ${x.pieceNo} (${x.decidedAt})`);
    for (const x of d.partialManyColours) lines.push(`- تسليم جزئي بسطر فيه ${x.colours} ألوان — #${x.orderNumber} ${x.productName}: ${x.delivered} من ${x.units} (هون «أول القطع» ممكن يغلط)`);
    for (const s of d.switches) {
      lines.push(`- ${s.productName}: تصحيح الألوان ${s.pieceCorrection ? 'شغّال' : 'مطفي'} · رابط الخليفة ${s.successorProductId ? `شغّال ← ${s.successorName ?? NO_PRODUCT}` : 'مطفي'}`);
      for (const o of s.options) lines.push(`  - ${o}`);
    }
    lines.push('');
  }
  return `${lines.join('\n')}\n`;
}

// ───────────────────────────────── the files and the command line ─────────────────────────────────

/** `2026-12-10T08:15:30.123Z` → a folder name that is the same on every system. */
export const folderName = (takenAt: string): string => takenAt.replace(/:/g, '-');

export function writeReport(root: string, r: BucketsReport): string {
  const dir = join(root, folderName(r.takenAt));
  // Private to whoever runs it (the report is the shop's own stock figures): the folder 0700, the files 0600.
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  writeFileSync(join(dir, 'report.json'), `${JSON.stringify(r, null, 2)}\n`, { mode: 0o600 });
  writeFileSync(join(dir, 'report.md'), renderReport(r), { mode: 0o600 });
  return dir;
}

/** What the command line says, read strictly. */
export interface CliArgs {
  storeId?: string;
  productIds: string[];
  name?: string;
  all: boolean;
  json: boolean;
  limit?: number;
  out?: string;
}

const VALUE_FLAGS = ['store', 'product', 'name', 'limit', 'out'] as const;
const SWITCH_FLAGS = ['all', 'json'] as const;

/**
 * THE COMMAND LINE, READ STRICTLY. `--flag value` and `--flag=value` both work; anything else is REFUSED with a sentence — an option it does not
 * know, a flag with no value, a switch given a value, a flag given twice (one value), a bare word. A silently ignored typo
 * (`--name=هودي` read as «no filter») would be the heaviest run there is on the whole database, started by mistake. Pure.
 */
export function parseArgs(argv: readonly string[]): CliArgs {
  const args: CliArgs = { productIds: [], all: false, json: false };
  const seen = new Set<string>();
  for (let i = 0; i < argv.length; i++) {
    const raw = argv[i];
    if (!raw.startsWith('--')) throw new Error(`«${raw}» مش خيار — كل الخيارات بتبدأ بـ«--»`);
    const eq = raw.indexOf('=');
    const flag = raw.slice(2, eq === -1 ? undefined : eq);
    if ((SWITCH_FLAGS as readonly string[]).includes(flag)) {
      if (eq !== -1) throw new Error(`الخيار --${flag} ما بياخد قيمة`);
      args[flag as (typeof SWITCH_FLAGS)[number]] = true;
      continue;
    }
    if (!(VALUE_FLAGS as readonly string[]).includes(flag)) throw new Error(`خيار غير معروف: --${flag}`);
    let value: string | undefined;
    if (eq !== -1) value = raw.slice(eq + 1);
    else {
      value = argv[i + 1];
      // `--name --all` is a forgotten value, not a name that starts with dashes (that one is written `--name=--…`).
      if (value !== undefined && value.startsWith('--')) value = undefined;
      else i++;
    }
    if (value === undefined || value === '') throw new Error(`الخيار --${flag} بدّو قيمة`);
    if (flag === 'product') {
      args.productIds.push(value);
      continue;
    }
    if (seen.has(flag)) throw new Error(`الخيار --${flag} انذكر مرتين`);
    seen.add(flag);
    if (flag === 'store') args.storeId = value;
    else if (flag === 'name') args.name = value;
    else if (flag === 'out') args.out = value;
    else {
      const n = Number(value);
      if (!Number.isInteger(n)) throw new Error('الحدّ (--limit) لازم يكون رقم صحيح من 1 لـ1000');
      args.limit = n;
    }
  }
  return args;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL مش مضبوط — حطّو بالـshell (مش على سطر الأمر، ولا تلصقو بمحادثة أو تذكرة)');
  const client = new PrismaClient();
  try {
    const report = await takeBucketsReport(client, { storeId: args.storeId, productIds: args.productIds, name: args.name, all: args.all, limit: args.limit });
    if (args.out) {
      const dir = writeReport(resolve(args.out), report);
      console.log(`تمّ التقرير: ${dir}`);
      console.log(`  ${report.products.length} منتج · ${report.anomalies.filter((a) => a.total > 0).length} نوع ملاحظة`);
    } else {
      process.stdout.write(args.json ? `${JSON.stringify(report, null, 2)}\n` : renderReport(report));
    }
  } finally {
    await client.$disconnect();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exit(2);
  });
}
