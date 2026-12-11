/**
 * THE ERP BASELINE (step S21) — a repeatable, READ-ONLY picture of stock, the open orders' variants, the wallets and
 * the expenses, taken before «الإدارة العامة» is switched on, so that the day after it can be compared with the day
 * before and every difference explained.
 *
 *   node --import tsx scripts/erp/baseline.ts [--out tmp/erp-baseline] [--since 2026-10-01]
 *
 * Writes `tmp/erp-baseline/<ISO time>/` (git-ignored): stock.json · orders.json · wallets.json · expenses.json ·
 * statements.json · summary.html (Arabic, phone width). `compare.ts` explains the difference between two of them.
 *
 * THREE GUARANTEES, each one a test (`baseline.test.ts`):
 *   1. READ-ONLY BY THE DATABASE, not by good manners. Everything runs in ONE transaction that starts with
 *      `SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY`: any write, from this file or from a library it
 *      calls, is refused by PostgreSQL itself. REPEATABLE READ also makes the five files one point in time — stock and
 *      wallets cannot disagree because an order shipped between two reads.
 *   2. NO CUSTOMER DATA. Every read below names its columns (`select`), and none of them is a customer's name, phone,
 *      address or city, nor the receiver columns of a statement line. Nothing here uses `include`.
 *   3. THE FIGURES ARE THE PRODUCT'S OWN. «على الرف · محجوز · مع الشحن · متاح» are computed with the functions the
 *      screens use (`warehouse-figures.figureOf`, `reservation.holdingWhere`, `warehouse-placement.unitsWithCourier` — which is
 *      `order-state.offTheShelfWhere` — and `wallets.walletBalance`), not with a second copy of their rules.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { PrismaClient, type Prisma } from '@prisma/client';
import { deriveCoreState } from '../../src/lib/order-state';
import { holdingWhere, reservedForProducts } from '../../src/lib/reservation';
import { placesOf } from '../../src/lib/stock-places';
import { unitsWithCourier } from '../../src/lib/warehouse-placement';
import { figureOf, warehouseHolds } from '../../src/lib/warehouse-figures';
import { categoryLabel } from '../../src/lib/expense-grade';
import { walletBalance } from '../../src/lib/wallets';

type Tx = Prisma.TransactionClient;

export const BASELINE_VERSION = 1;
/** The first statement of every transaction here: from then on PostgreSQL itself refuses any write, and every read sees one instant. */
export const READ_ONLY_START = 'SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY';
/** Where a month's expenses start being listed, unless `--since` says otherwise. */
export const DEFAULT_EXPENSES_SINCE = '2026-10-01';

/** A unit count in a place: a warehouse id, «بالطريق» between two warehouses, or «بلا مكان». */
export type Place = { kind: 'warehouse'; id: string; name: string } | { kind: 'transit' } | { kind: 'unplaced' };

export interface StockRow {
  /** `null` = goods of a product that belongs to no store: counted, never dropped. */
  storeId: string | null;
  productId: string;
  place: Place;
  /** Σ quantityRemaining of the batch rows in this place. */
  remaining: number;
  batches: number;
  /** Units held by open orders sourced from this warehouse (lines + add-ons). */
  reserved: number;
  /** Units a pending exit or a transfer waiting for approval has asked of it. */
  pending: number;
  /** remaining − reserved − pending (`figureOf`). */
  free: number;
}

export interface StockProduct {
  storeId: string | null;
  productId: string;
  name: string;
  /** Σ remaining over every place — the figure `GET /api/inventory` calls `remaining`. */
  remaining: number;
  /** Units held by open orders — what `GET /api/inventory` calls `reserved`. */
  reserved: number;
  /** Units of orders that have left the shelf (waybill printed, shipped or past it) and still hold their reservation. */
  withCourier: number;
  /** Units held by orders that name no warehouse (or one this row does not list): `reserved − Σ rows.reserved`. */
  reservedNoPlace: number;
  /** remaining − reserved. */
  free: number;
}

export interface StockVariantRow {
  storeId: string | null;
  productId: string;
  variantId: string;
  label: string;
  place: Place;
  onHand: number;
}

export interface StockFile {
  version: number;
  takenAt: string;
  stores: { id: string; name: string }[];
  products: StockProduct[];
  rows: StockRow[];
  /** Per variant, in a place — detail of the totals below, for a store placed in warehouses only. */
  variants: StockVariantRow[];
  /** Per variant, the TOTAL the variants screen counts: `ProductVariant.onHand`, which every store has. */
  variantTotals: { storeId: string | null; productId: string; variantId: string; label: string; onHand: number }[];
}

export interface OrderRow {
  id: string;
  number: string;
  storeId: string | null;
  /** `deriveCoreState` — the one state word every screen uses. */
  state: string;
  confirmationStatus: string;
  shippingStatus: string;
  sourceWarehouseId: string | null;
  lines: { productId: string; quantity: number; freeQuantity: number; reservedQty: number }[];
  addOns: { productId: string; quantity: number; reservedQty: number }[];
  variants: { productId: string; variantId: string | null; label: string; quantity: number; freeQuantity: number }[];
}

export interface OrdersFile {
  version: number;
  takenAt: string;
  orders: OrderRow[];
}

export interface WalletRow {
  walletId: string;
  name: string;
  storeId: string | null;
  currencyCode: string;
  isActive: boolean;
  /** Decimal strings with three places, never floats. */
  opening: string;
  in: string;
  out: string;
  balance: string;
  movements: number;
}

export interface WalletsFile {
  version: number;
  takenAt: string;
  wallets: WalletRow[];
}

export interface ExpenseTotal {
  storeId: string | null;
  category: string;
  /** `YYYY-MM`, by the expense's own date, in UTC (as the profit figures read dates). */
  month: string;
  count: number;
  total: string;
}

export interface ExpensesFile {
  version: number;
  takenAt: string;
  since: string;
  /** Voided expenses are left out, as every screen leaves them out. */
  totals: ExpenseTotal[];
}

export interface StatementRow {
  id: string;
  storeId: string;
  reference: string;
  status: string;
  currencyCode: string;
  total: string;
  receipts: number;
  receiptsTotal: string;
  lines: number;
  matched: number;
  mismatched: number;
  missingInStatement: number;
  missingInSystem: number;
}

export interface StatementsFile {
  version: number;
  takenAt: string;
  byStatus: Record<string, number>;
  /** Every statement not yet approved. */
  open: StatementRow[];
}

export interface Baseline {
  takenAt: string;
  stock: StockFile;
  orders: OrdersFile;
  wallets: WalletsFile;
  expenses: ExpensesFile;
  statements: StatementsFile;
}

/** Thousandths as an integer: money here is summed as integers and printed as a three-place string. */
export const toMilli = (v: number | string | { toString(): string } | null | undefined): number =>
  v === null || v === undefined ? 0 : Math.round(Number(v.toString()) * 1000);
export const milliText = (m: number): string => {
  const sign = m < 0 ? '-' : '';
  const abs = Math.abs(m);
  return `${sign}${Math.trunc(abs / 1000)}.${String(abs % 1000).padStart(3, '0')}`;
};

const placeKey = (p: Place): string => (p.kind === 'warehouse' ? `w:${p.id}` : p.kind);

/** Reads everything inside one read-only snapshot. `since` is a `YYYY-MM-DD` date. */
export async function takeBaseline(client: PrismaClient, opts: { since?: string } = {}): Promise<Baseline> {
  const since = opts.since ?? DEFAULT_EXPENSES_SINCE;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(since) || Number.isNaN(Date.parse(`${since}T00:00:00Z`))) throw new Error('--since must be a date like 2026-10-01');
  return client.$transaction(
    async (tx) => {
      // MUST be the first statement of the transaction: it is what makes the database refuse every write.
      await tx.$executeRawUnsafe(READ_ONLY_START);
      const [{ now }] = await tx.$queryRaw<{ now: Date }[]>`SELECT clock_timestamp() AS now`;
      const takenAt = now.toISOString();
      const stock = await readStock(tx, takenAt);
      const orders = await readOrders(tx, takenAt);
      const wallets = await readWallets(tx, takenAt);
      const expenses = await readExpenses(tx, takenAt, since);
      const statements = await readStatements(tx, takenAt);
      return { takenAt, stock, orders, wallets, expenses, statements };
    },
    { timeout: 10 * 60_000, maxWait: 30_000 }
  );
}

async function readStock(tx: Tx, takenAt: string): Promise<StockFile> {
  const stores = await tx.store.findMany({ select: { id: true, name: true, companyId: true }, orderBy: { id: 'asc' } });
  const warehouses = await tx.warehouse.findMany({ select: { id: true, name: true, companyId: true }, orderBy: { id: 'asc' } });
  const companies = await tx.company.findMany({ select: { id: true }, orderBy: { id: 'asc' } });
  const warehouseName = new Map(warehouses.map((w) => [w.id, w.name]));
  const products: StockProduct[] = [];
  const rows: StockRow[] = [];
  const variants: StockVariantRow[] = [];
  const variantTotals: StockFile['variantTotals'] = [];

  // A scope is one store — plus, per company, the goods of products that belong to NO store, so nothing disappears quietly.
  const scopes: { companyId: string; storeId: string | null }[] = [
    ...stores.map((s) => ({ companyId: s.companyId, storeId: s.id })),
    ...companies.map((c) => ({ companyId: c.id, storeId: null })),
  ];
  for (const scope of scopes) {
    const { companyId, storeId } = scope;
    const prods = await tx.product.findMany({ where: { companyId, storeId }, select: { id: true, name: true }, orderBy: { id: 'asc' } });
    if (prods.length === 0) continue;
    const productIds = prods.map((p) => p.id);
    const batches = await tx.productionBatch.findMany({
      where: { companyId, productId: { in: productIds } },
      select: { productId: true, quantityRemaining: true, warehouseId: true, inTransitTransferId: true },
    });
    // Every warehouse of the company, not only those holding a batch: a warehouse can hold orders' units and no batch row.
    const warehouseIds = warehouses.filter((w) => w.companyId === companyId).map((w) => w.id);
    const holds = storeId ? await warehouseHolds(tx, { companyId, storeId, warehouseIds, productIds }) : new Map<string, Map<string, { reserved: number; pending: number }>>();
    const reserved = await reservedForProducts(tx, { companyId, storeId, productIds });
    const courier = storeId ? await unitsWithCourier(tx, { companyId, storeId, productIds }) : new Map<string, number>();

    for (const p of prods) {
      const mine = batches.filter((b) => b.productId === p.id);
      const places = placesOf(mine);
      const remaining = mine.reduce((s, b) => s + b.quantityRemaining, 0);
      const held = reserved.get(p.id) ?? 0;
      const first = rows.length;
      const push = (place: Place, onHand: number, batchCount: number) => {
        const hold = place.kind === 'warehouse' ? holds.get(place.id)?.get(p.id) : undefined;
        const f = figureOf(onHand, hold);
        rows.push({ storeId, productId: p.id, place, remaining: onHand, batches: batchCount, reserved: hold?.reserved ?? 0, pending: f.pending, free: f.free });
      };
      const listed = new Set<string>();
      for (const w of places.warehouses) {
        listed.add(w.id);
        push({ kind: 'warehouse', id: w.id, name: warehouseName.get(w.id) ?? w.id }, w.onHand, mine.filter((b) => b.warehouseId === w.id).length);
      }
      // A warehouse that holds orders' units for this product but no units of it still gets its row (remaining 0, a negative free is the finding).
      for (const [warehouseId, perProduct] of holds) {
        const h = perProduct.get(p.id);
        if (!listed.has(warehouseId) && h && (h.reserved !== 0 || h.pending !== 0)) {
          push({ kind: 'warehouse', id: warehouseId, name: warehouseName.get(warehouseId) ?? warehouseId }, 0, 0);
        }
      }
      if (places.inTransit !== 0) push({ kind: 'transit' }, places.inTransit, mine.filter((b) => !b.warehouseId && b.inTransitTransferId).length);
      if (places.unplaced !== 0) push({ kind: 'unplaced' }, places.unplaced, mine.filter((b) => !b.warehouseId && !b.inTransitTransferId).length);
      const inRows = rows.slice(first).reduce((s, r) => s + r.reserved, 0);
      products.push({
        storeId,
        productId: p.id,
        name: p.name,
        remaining,
        reserved: held,
        withCourier: courier.get(p.id) ?? 0,
        reservedNoPlace: held - inRows,
        free: remaining - held,
      });
    }

    // Per variant: the TOTAL (`ProductVariant.onHand`, which every store has) and, for a placed store, its places (`product_variant_stock`).
    const variantRows = await tx.productVariant.findMany({
      where: { companyId, productId: { in: productIds } },
      select: { id: true, productId: true, label: true, onHand: true },
      orderBy: { id: 'asc' },
    });
    if (variantRows.length > 0) {
      const byVariant = new Map(variantRows.map((v) => [v.id, v]));
      for (const v of variantRows) variantTotals.push({ storeId, productId: v.productId, variantId: v.id, label: v.label, onHand: v.onHand });
      const stockRows = await tx.productVariantStock.findMany({
        where: { companyId, variantId: { in: variantRows.map((v) => v.id) } },
        select: { variantId: true, warehouseId: true, onHand: true, inTransitTransferId: true },
      });
      for (const s of stockRows) {
        const v = byVariant.get(s.variantId)!;
        const place: Place = s.warehouseId
          ? { kind: 'warehouse', id: s.warehouseId, name: warehouseName.get(s.warehouseId) ?? s.warehouseId }
          : s.inTransitTransferId
            ? { kind: 'transit' }
            : { kind: 'unplaced' };
        variants.push({ storeId, productId: v.productId, variantId: v.id, label: v.label, place, onHand: s.onHand });
      }
    }
  }
  const sortKey = (r: { storeId: string | null; productId: string; place?: Place }) => `${r.storeId ?? ''}|${r.productId}|${r.place ? placeKey(r.place) : ''}`;
  rows.sort((a, b) => sortKey(a).localeCompare(sortKey(b)));
  variants.sort((a, b) => `${sortKey(a)}|${a.variantId}`.localeCompare(`${sortKey(b)}|${b.variantId}`));
  variantTotals.sort((a, b) => a.variantId.localeCompare(b.variantId));
  products.sort((a, b) => sortKey(a).localeCompare(sortKey(b)));
  return {
    version: BASELINE_VERSION,
    takenAt,
    stores: stores.map((s) => ({ id: s.id, name: s.name })),
    products,
    rows,
    variants,
    variantTotals,
  };
}

async function readOrders(tx: Tx, takenAt: string): Promise<OrdersFile> {
  // Every order still holding units, through the reservation's own «still holding» rule — lines and add-ons alike.
  // Per company, over ALL its products and no store filter: an order with no store, or one whose product has none, is still an order holding units.
  const companies = await tx.company.findMany({ select: { id: true } });
  const orderIds = new Set<string>();
  for (const company of companies) {
    const prods = await tx.product.findMany({ where: { companyId: company.id }, select: { id: true } });
    if (prods.length === 0) continue;
    const where = holdingWhere({ companyId: company.id, productId: { in: prods.map((p) => p.id) } });
    const [lines, addOns] = await Promise.all([
      tx.orderItem.findMany({ where, select: { orderId: true } }),
      tx.orderAddOn.findMany({ where, select: { orderId: true } }),
    ]);
    for (const r of [...lines, ...addOns]) orderIds.add(r.orderId);
  }
  const ids = [...orderIds].sort();
  const orders: OrderRow[] = [];
  // In chunks, so a large backlog is never one giant `IN` list.
  for (let i = 0; i < ids.length; i += 500) {
    const chunk = ids.slice(i, i + 500);
    const found = await tx.order.findMany({
      where: { id: { in: chunk } },
      select: {
        id: true,
        orderNumber: true,
        storeId: true,
        confirmationStatus: true,
        shippingStatus: true,
        claimedById: true,
        shippedAt: true,
        labelPrintedAt: true,
        sourceWarehouseId: true,
        items: { select: { id: true, productId: true, quantity: true, freeQuantity: true, reservedQty: true } },
      },
      orderBy: { id: 'asc' },
    });
    const variantRows = await tx.orderItemVariant.findMany({
      where: { orderId: { in: chunk } },
      select: { orderId: true, productId: true, variantId: true, label: true, quantity: true, freeQuantity: true },
      orderBy: [{ orderId: 'asc' }, { variantId: 'asc' }],
    });
    const addOnRows = await tx.orderAddOn.findMany({
      where: { orderId: { in: chunk } },
      select: { orderId: true, productId: true, quantity: true, reservedQty: true },
      orderBy: [{ orderId: 'asc' }, { productId: 'asc' }],
    });
    for (const o of found) {
      orders.push({
        id: o.id,
        number: o.orderNumber,
        storeId: o.storeId,
        state: deriveCoreState(o),
        confirmationStatus: o.confirmationStatus,
        shippingStatus: o.shippingStatus,
        sourceWarehouseId: o.sourceWarehouseId,
        lines: o.items.map((l) => ({ productId: l.productId, quantity: l.quantity, freeQuantity: l.freeQuantity, reservedQty: l.reservedQty })),
        addOns: addOnRows.filter((a) => a.orderId === o.id).map((a) => ({ productId: a.productId, quantity: a.quantity, reservedQty: a.reservedQty })),
        variants: variantRows
          .filter((v) => v.orderId === o.id)
          .map((v) => ({ productId: v.productId, variantId: v.variantId, label: v.label, quantity: v.quantity, freeQuantity: v.freeQuantity })),
      });
    }
  }
  return { version: BASELINE_VERSION, takenAt, orders };
}

async function readWallets(tx: Tx, takenAt: string): Promise<WalletsFile> {
  const list = await tx.wallet.findMany({
    select: { id: true, name: true, storeId: true, currencyCode: true, isActive: true },
    orderBy: { id: 'asc' },
  });
  const wallets: WalletRow[] = [];
  for (const w of list) {
    const b = await walletBalance(tx, w.id);
    wallets.push({
      walletId: w.id,
      name: w.name,
      storeId: w.storeId,
      currencyCode: w.currencyCode,
      isActive: w.isActive,
      opening: milliText(toMilli(b.opening)),
      in: milliText(toMilli(b.in)),
      out: milliText(toMilli(b.out)),
      balance: milliText(toMilli(b.balance)),
      movements: b.movements,
    });
  }
  return { version: BASELINE_VERSION, takenAt, wallets };
}

async function readExpenses(tx: Tx, takenAt: string, since: string): Promise<ExpensesFile> {
  const rows = await tx.expense.findMany({
    where: { expenseDate: { gte: new Date(`${since}T00:00:00.000Z`) }, voidedAt: null },
    select: { storeId: true, category: true, amount: true, expenseDate: true },
  });
  const acc = new Map<string, ExpenseTotal & { milli: number }>();
  for (const r of rows) {
    const month = r.expenseDate.toISOString().slice(0, 7);
    const key = `${r.storeId ?? ''}|${r.category}|${month}`;
    const cur = acc.get(key) ?? { storeId: r.storeId, category: r.category, month, count: 0, total: '0.000', milli: 0 };
    cur.count += 1;
    cur.milli += toMilli(r.amount);
    acc.set(key, cur);
  }
  const totals = [...acc.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([, v]) => ({ storeId: v.storeId, category: v.category, month: v.month, count: v.count, total: milliText(v.milli) }));
  return { version: BASELINE_VERSION, takenAt, since, totals };
}

async function readStatements(tx: Tx, takenAt: string): Promise<StatementsFile> {
  const all = await tx.courierStatement.groupBy({ by: ['status'], _count: { _all: true } });
  const byStatus: Record<string, number> = {};
  for (const r of all) byStatus[r.status] = r._count._all;
  const open = await tx.courierStatement.findMany({
    // The product's own rule (`settlement-gates.isApproved`): approved = approvedAt set OR status APPROVED.
    where: { status: { not: 'APPROVED' }, approvedAt: null },
    select: { id: true, storeId: true, reference: true, status: true, currencyCode: true, totalAmount: true },
    orderBy: { id: 'asc' },
  });
  const ids = open.map((s) => s.id);
  // Counts and sums only — the statement lines' receiver columns are never selected.
  const [receipts, lines, matches] = ids.length
    ? await Promise.all([
        tx.statementReceipt.groupBy({ by: ['statementId'], where: { statementId: { in: ids } }, _count: { _all: true }, _sum: { amount: true } }),
        tx.statementLine.groupBy({ by: ['statementId'], where: { statementId: { in: ids } }, _count: { _all: true } }),
        tx.settlementMatch.groupBy({ by: ['statementId', 'result'], where: { statementId: { in: ids } }, _count: { _all: true } }),
      ])
    : [[], [], []];
  const rows: StatementRow[] = open.map((s) => {
    const rc = receipts.find((r) => r.statementId === s.id);
    const count = (result: string) => matches.find((m) => m.statementId === s.id && m.result === result)?._count._all ?? 0;
    return {
      id: s.id,
      storeId: s.storeId,
      reference: s.reference,
      status: s.status,
      currencyCode: s.currencyCode,
      total: milliText(toMilli(s.totalAmount)),
      receipts: rc?._count._all ?? 0,
      receiptsTotal: milliText(toMilli(rc?._sum.amount ?? 0)),
      lines: lines.find((l) => l.statementId === s.id)?._count._all ?? 0,
      matched: count('MATCHED'),
      mismatched: count('MISMATCHED'),
      missingInStatement: count('MISSING_IN_STATEMENT'),
      missingInSystem: count('MISSING_IN_SYSTEM'),
    };
  });
  return { version: BASELINE_VERSION, takenAt, byStatus, open: rows };
}

// ───────────────────────────── output ─────────────────────────────

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const n = (v: number) => v.toLocaleString('en-US');

/** The one-page Arabic summary, 360 px wide, for a person to read before and after the switch. */
export function summaryHtml(b: Baseline): string {
  const sum = (f: (p: StockProduct) => number) => b.stock.products.reduce((s, p) => s + f(p), 0);
  const stat = (label: string, value: string) => `<div class="s"><b>${esc(value)}</b><span>${esc(label)}</span></div>`;
  const walletRows = b.wallets.wallets
    .map((w) => `<tr><td>${esc(w.name)}</td><td dir="ltr">${esc(w.balance)} ${esc(w.currencyCode)}</td></tr>`)
    .join('');
  const expenseRows = b.expenses.totals
    .map((e) => `<tr><td>${esc(categoryLabel(e.category))} · <span dir="ltr">${esc(e.month)}</span></td><td dir="ltr">${esc(e.total)}</td></tr>`)
    .join('');
  const open = b.statements.open.length;
  return `<!doctype html>
<html lang="ar" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>صورة الأرقام قبل التشغيل</title>
<style>
body{font:16px/1.6 system-ui,sans-serif;margin:0;padding:16px;max-width:480px;margin-inline:auto;color:#1c1b1f;background:#faf9f7}
h1{font-size:20px;margin:0 0 4px}h2{font-size:17px;margin:24px 0 8px}p{margin:0;color:#5f5b57}
.g{display:grid;grid-template-columns:1fr 1fr;gap:8px}.s{background:#fff;border:1px solid #e6e2dd;border-radius:12px;padding:12px}
.s b{display:block;font-size:22px}.s span{color:#5f5b57;font-size:14px}
table{width:100%;border-collapse:collapse;background:#fff;border:1px solid #e6e2dd;border-radius:12px}td{padding:10px 12px;border-bottom:1px solid #eee}
td:last-child{text-align:left}
</style></head><body>
<h1>صورة الأرقام قبل التشغيل</h1>
<p dir="ltr" style="text-align:right">${esc(b.takenAt)}</p>
<h2>المخزون</h2>
<div class="g">
${stat('الكل', n(sum((p) => p.remaining)))}${stat('محجوز', n(sum((p) => p.reserved)))}
${stat('مشحون', n(sum((p) => p.withCourier)))}${stat('متاح', n(sum((p) => p.free)))}
</div>
<h2>الطلبات اللي لسا حاجزة بضاعة</h2>
<div class="g">${stat('طلب', n(b.orders.orders.length))}${stat('قطعة بمتغيّرات', n(b.orders.orders.reduce((s, o) => s + o.variants.reduce((t, v) => t + v.quantity + v.freeQuantity, 0), 0)))}</div>
<h2>المحافظ</h2>
<table>${walletRows || '<tr><td>ما في محافظ</td><td></td></tr>'}</table>
<h2>المصاريف من ${esc(b.expenses.since)}</h2>
<table>${expenseRows || '<tr><td>ما في مصاريف</td><td></td></tr>'}</table>
<h2>كشوفات شركات التوصيل المفتوحة</h2>
<div class="g">${stat('كشف مفتوح', n(open))}${stat('مطابق', n(b.statements.open.reduce((s, r) => s + r.matched, 0)))}${stat('غير مطابق', n(b.statements.open.reduce((s, r) => s + r.mismatched + r.missingInStatement + r.missingInSystem, 0)))}</div>
</body></html>
`;
}

/** `2026-12-10T08:15:30.123Z` → a folder name that is the same on every system. */
export const folderName = (takenAt: string): string => takenAt.replace(/:/g, '-');

export function writeBaseline(root: string, b: Baseline): string {
  const dir = join(root, folderName(b.takenAt));
  mkdirSync(dir, { recursive: true });
  const json = (name: string, data: unknown) => writeFileSync(join(dir, name), `${JSON.stringify(data, null, 2)}\n`);
  json('stock.json', b.stock);
  json('orders.json', b.orders);
  json('wallets.json', b.wallets);
  json('expenses.json', b.expenses);
  json('statements.json', b.statements);
  writeFileSync(join(dir, 'summary.html'), summaryHtml(b));
  return dir;
}

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : undefined;
}

async function main() {
  if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is not set');
  const client = new PrismaClient();
  try {
    const b = await takeBaseline(client, { since: arg('since') });
    const dir = writeBaseline(resolve(arg('out') ?? 'tmp/erp-baseline'), b);
    console.log(`تمت الصورة: ${dir}`);
    console.log(`  ${b.stock.products.length} منتج · ${b.orders.orders.length} طلب حاجز · ${b.wallets.wallets.length} محفظة`);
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
