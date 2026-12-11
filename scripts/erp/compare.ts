/**
 * COMPARE TWO BASELINES (step S21) — every difference between two snapshots must be explained by what was WRITTEN between
 * them, or it is printed «غير مفسَّر» and the exit code is 1.
 *
 *   node --import tsx scripts/erp/compare.ts <folder A> <folder B>
 *
 * WHAT EXPLAINS WHAT (the ledgers are append-only, so a correct change always leaves a row):
 *   · a product's units on the shelf (all places together)  ←  Σ `inventory_movements.quantity` of that store and product
 *   · a variant's units (all places together)               ←  Σ `variant_stock_movements.quantity` of that variant
 *   · a wallet's balance                                    ←  Σ IN − Σ OUT of its `wallet_movements`
 * «Written between» = created after A was taken and up to B's instant. A batch edited by hand leaves no movement, so
 * its units stay unexplained: that is the point of the check.
 *
 * Moving units between warehouses or onto the road INSIDE one store changes no total, so it is not a difference here, and its
 * ledger lines (`TRANSFER_OUT` at the send, `TRANSFER_IN` at the receipt, which can fall in different windows) are left out of the
 * sum; a transfer to ANOTHER store changes both stores' totals and keeps its lines (`withoutInternalTransfers`).
 *
 * LIMITS: a store not placed in warehouses writes no `variant_stock_movements`, so a change of its variants' counts is always
 * reported unexplained. Movements are picked by `createdAt` (the writer's clock, set before the commit): take both baselines
 * while writers are quiet (the test copy, the freeze before the switch); a row created just before a snapshot and committed
 * just after it can read as unexplained once, and not on the next run. Orders and
 * statements are reported as plain counts (new · gone · changed state) — they are information, not accounting.
 *
 * `compareBaselines` is pure (two snapshots + the movement rows), so it runs in CI without a database.
 * The CLI reads the movement rows through a READ-ONLY transaction, like `baseline.ts`.
 */
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { PrismaClient } from '@prisma/client';
import type { Baseline, ExpensesFile, OrdersFile, StatementsFile, StockFile, WalletsFile } from './baseline';
import { BASELINE_VERSION, READ_ONLY_START, milliText, toMilli } from './baseline';

export interface Movements {
  /** Keyed by product alone: a movement can carry no store, a product's id is unique. */
  inventory: { productId: string; quantity: number }[];
  variants: { variantId: string; quantity: number }[];
  wallets: { walletId: string; direction: string; amount: string | number }[];
}

export type Kind = 'product' | 'variant' | 'wallet';
export type Verdict = 'explained' | 'unexplained';

export interface Line {
  kind: Kind;
  key: string;
  label: string;
  before: string;
  after: string;
  /** after − before. */
  delta: string;
  /** What the movements written between the snapshots add up to. */
  explained: string;
  /** delta − explained: what nothing accounts for. «0» when explained. */
  leftover: string;
  verdict: Verdict;
}

export interface OrdersDiff {
  appeared: number;
  gone: number;
  changedState: number;
}

export interface Report {
  from: string;
  to: string;
  lines: Line[];
  orders: OrdersDiff;
  expensesChanged: number;
  statementsChanged: number;
  unexplained: number;
}

const idx = <T>(rows: T[], key: (r: T) => string) => new Map(rows.map((r) => [key(r), r]));

export function compareBaselines(a: Baseline, b: Baseline, moves: Movements): Report {
  const lines: Line[] = [];
  const line = (kind: Kind, key: string, label: string, before: number, after: number, explained: number, scale: 'units' | 'money') => {
    const delta = after - before;
    const leftover = delta - explained;
    const text = (v: number) => (scale === 'money' ? milliText(v) : String(v));
    if (delta === 0 && explained === 0) return;
    const verdict: Verdict = leftover === 0 ? 'explained' : 'unexplained';
    lines.push({ kind, key, label, before: text(before), after: text(after), delta: text(delta), explained: text(explained), leftover: text(leftover), verdict });
  };

  // Products: units on the shelf, all places together. Keyed by product id alone (it is unique; a movement may carry no store).
  const pa = idx(a.stock.products, (p) => p.productId);
  const pb = idx(b.stock.products, (p) => p.productId);
  const inv = new Map<string, number>();
  for (const m of moves.inventory) inv.set(m.productId, (inv.get(m.productId) ?? 0) + m.quantity);
  for (const key of [...new Set([...pa.keys(), ...pb.keys(), ...inv.keys()])].sort()) {
    line('product', key, (pb.get(key) ?? pa.get(key))?.name ?? key, pa.get(key)?.remaining ?? 0, pb.get(key)?.remaining ?? 0, inv.get(key) ?? 0, 'units');
  }

  // Variants: the TOTAL of each (`ProductVariant.onHand`, which every store has). A store not placed in warehouses writes no
  // `variant_stock_movements`, so a change there has nothing to explain it and is reported as such, never skipped.
  const va = idx(a.stock.variantTotals ?? [], (v) => v.variantId);
  const vb = idx(b.stock.variantTotals ?? [], (v) => v.variantId);
  const vm = new Map<string, number>();
  for (const m of moves.variants) vm.set(m.variantId, (vm.get(m.variantId) ?? 0) + m.quantity);
  for (const key of [...new Set([...va.keys(), ...vb.keys(), ...vm.keys()])].sort()) {
    line('variant', key, (vb.get(key) ?? va.get(key))?.label ?? key, va.get(key)?.onHand ?? 0, vb.get(key)?.onHand ?? 0, vm.get(key) ?? 0, 'units');
  }

  // Wallets: balance, in thousandths.
  const wa = idx(a.wallets.wallets, (w) => w.walletId);
  const wb = idx(b.wallets.wallets, (w) => w.walletId);
  const wm = new Map<string, number>();
  for (const m of moves.wallets) {
    const milli = toMilli(m.amount) * (m.direction === 'IN' ? 1 : -1);
    wm.set(m.walletId, (wm.get(m.walletId) ?? 0) + milli);
  }
  for (const key of [...new Set([...wa.keys(), ...wb.keys(), ...wm.keys()])].sort()) {
    line('wallet', key, (wb.get(key) ?? wa.get(key))?.name ?? key, toMilli(wa.get(key)?.balance ?? 0), toMilli(wb.get(key)?.balance ?? 0), wm.get(key) ?? 0, 'money');
  }

  return {
    from: a.takenAt,
    to: b.takenAt,
    lines,
    orders: diffOrders(a.orders, b.orders),
    expensesChanged: diffCount(a.expenses, b.expenses),
    statementsChanged: diffStatements(a.statements, b.statements),
    unexplained: lines.filter((l) => l.verdict === 'unexplained').length,
  };
}

function diffOrders(a: OrdersFile, b: OrdersFile): OrdersDiff {
  const ma = idx(a.orders, (o) => o.id);
  const mb = idx(b.orders, (o) => o.id);
  let changedState = 0;
  for (const [id, o] of mb) if (ma.has(id) && ma.get(id)!.state !== o.state) changedState += 1;
  return {
    appeared: [...mb.keys()].filter((id) => !ma.has(id)).length,
    gone: [...ma.keys()].filter((id) => !mb.has(id)).length,
    changedState,
  };
}

function diffCount(a: ExpensesFile, b: ExpensesFile): number {
  const k = (e: ExpensesFile['totals'][number]) => `${e.storeId ?? ''}|${e.category}|${e.month}`;
  const ma = idx(a.totals, k);
  const mb = idx(b.totals, k);
  return [...new Set([...ma.keys(), ...mb.keys()])].filter((key) => ma.get(key)?.total !== mb.get(key)?.total || ma.get(key)?.count !== mb.get(key)?.count).length;
}

function diffStatements(a: StatementsFile, b: StatementsFile): number {
  const ma = idx(a.open, (s) => s.id);
  const mb = idx(b.open, (s) => s.id);
  return [...new Set([...ma.keys(), ...mb.keys()])].filter((id) => JSON.stringify(ma.get(id)) !== JSON.stringify(mb.get(id))).length;
}

const KIND_AR: Record<Kind, string> = { product: 'منتج', variant: 'قطعة', wallet: 'محفظة' };

/** The printed report, in Arabic. */
export function renderReport(r: Report): string {
  const out: string[] = [`المقارنة: ${r.from} ← ${r.to}`];
  if (r.lines.length === 0) out.push('ما في أي فرق بالمخزون ولا بالمحافظ.');
  for (const l of r.lines) {
    const tag = l.verdict === 'explained' ? 'مفسَّر' : 'غير مفسَّر';
    const why = l.verdict === 'explained' ? `قيود الحركة بتفسّر ${l.explained}` : `قيود الحركة بتفسّر ${l.explained} وضل ${l.leftover}`;
    out.push(`${tag} · ${KIND_AR[l.kind]} ${l.label}: ${l.before} ← ${l.after} (${l.delta}) — ${why}`);
  }
  out.push(`الطلبات الحاجزة: ${r.orders.appeared} جديد · ${r.orders.gone} راح · ${r.orders.changedState} تغيّرت حالتو`);
  out.push(`مصاريف تغيّرت: ${r.expensesChanged} · كشوفات تغيّرت: ${r.statementsChanged}`);
  out.push(r.unexplained === 0 ? 'كل الفروق مفسَّرة.' : `غير مفسَّر: ${r.unexplained}`);
  return out.join('\n');
}

/** Reads a folder written by `baseline.ts`. */
export function readBaseline(dir: string): Baseline {
  const read = <T>(name: string) => JSON.parse(readFileSync(join(dir, name), 'utf8')) as T;
  const stock = read<StockFile>('stock.json');
  if (stock.version !== BASELINE_VERSION) throw new Error(`صيغة الصورة ${stock.version} مش مدعومة (المطلوب ${BASELINE_VERSION})`);
  return {
    takenAt: stock.takenAt,
    stock,
    orders: read<OrdersFile>('orders.json'),
    wallets: read<WalletsFile>('wallets.json'),
    expenses: read<ExpensesFile>('expenses.json'),
    statements: read<StatementsFile>('statements.json'),
  };
}

/** A transfer as far as the comparison needs it: whose it is and where it goes. */
export interface TransferRef {
  id: string;
  storeId: string;
  toStoreId: string | null;
}

/**
 * Leaves out the ledger lines of a transfer INSIDE one store. Sending it writes `TRANSFER_OUT −n` at once while the units stay
 * in the batches (on the road, `inTransitTransferId`), and `TRANSFER_IN +n` only comes at receipt — so while goods are on the
 * road the ledger moves and the store's total does not. A transfer to ANOTHER store changes both stores' totals, so its lines stay.
 * A line whose transfer is not found stays too: nothing is dropped on a guess.
 */
export function withoutInternalTransfers<T extends { type: string; referenceId: string | null }>(rows: T[], transfers: TransferRef[]): T[] {
  const byId = new Map(transfers.map((t) => [t.id, t]));
  return rows.filter((r) => {
    if (r.type !== 'TRANSFER_OUT' && r.type !== 'TRANSFER_IN') return true;
    const t = r.referenceId ? byId.get(r.referenceId) : undefined;
    return !(t && (t.toStoreId === null || t.toStoreId === t.storeId));
  });
}

/** The ledger rows written in (from, to], inside a read-only snapshot. Only the columns the comparison adds up. */
export async function readMovements(client: PrismaClient, from: string, to: string): Promise<Movements> {
  const window = { gt: new Date(from), lte: new Date(to) };
  return client.$transaction(
    async (tx) => {
      await tx.$executeRawUnsafe(READ_ONLY_START);
      const [inventory, variants, wallets] = await Promise.all([
        tx.inventoryMovement.findMany({ where: { createdAt: window }, select: { productId: true, quantity: true, type: true, referenceId: true } }),
        tx.variantStockMovement.findMany({ where: { createdAt: window }, select: { variantId: true, quantity: true } }),
        tx.walletMovement.findMany({ where: { createdAt: window }, select: { walletId: true, direction: true, amount: true } }),
      ]);
      const transferIds = [...new Set(inventory.filter((m) => m.type.startsWith('TRANSFER_') && m.referenceId).map((m) => m.referenceId!))];
      const transfers = transferIds.length
        ? await tx.stockTransfer.findMany({ where: { id: { in: transferIds } }, select: { id: true, storeId: true, toStoreId: true } })
        : [];
      return {
        inventory: withoutInternalTransfers(inventory, transfers).map((m) => ({ productId: m.productId, quantity: m.quantity })),
        variants,
        wallets: wallets.map((w) => ({ ...w, amount: w.amount.toString() })),
      };
    },
    { timeout: 5 * 60_000, maxWait: 30_000 }
  );
}

async function main() {
  const [dirA, dirB] = process.argv.slice(2);
  if (!dirA || !dirB) throw new Error('usage: compare.ts <folder A> <folder B>');
  if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is not set');
  const a = readBaseline(resolve(dirA));
  const b = readBaseline(resolve(dirB));
  if (new Date(b.takenAt) <= new Date(a.takenAt)) throw new Error('الصورة الثانية لازم تكون أحدث من الأولى');
  const client = new PrismaClient();
  try {
    const report = compareBaselines(a, b, await readMovements(client, a.takenAt, b.takenAt));
    console.log(renderReport(report));
    process.exitCode = report.unexplained === 0 ? 0 : 1;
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
