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
 * Moving units between warehouses or onto the road changes no total, so it is not a difference here. Orders and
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
import { READ_ONLY_START, milliText, toMilli } from './baseline';

export interface Movements {
  inventory: { storeId: string | null; productId: string; quantity: number }[];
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

  // Products: units on the shelf, all places together.
  const pk = (r: { storeId: string; productId: string }) => `${r.storeId}|${r.productId}`;
  const pa = idx(a.stock.products, pk);
  const pb = idx(b.stock.products, pk);
  const inv = new Map<string, number>();
  for (const m of moves.inventory) inv.set(`${m.storeId ?? ''}|${m.productId}`, (inv.get(`${m.storeId ?? ''}|${m.productId}`) ?? 0) + m.quantity);
  for (const key of [...new Set([...pa.keys(), ...pb.keys(), ...inv.keys()])].sort()) {
    line('product', key, (pb.get(key) ?? pa.get(key))?.name ?? key, pa.get(key)?.remaining ?? 0, pb.get(key)?.remaining ?? 0, inv.get(key) ?? 0, 'units');
  }

  // Variants: units in every place, summed.
  const vsum = (f: StockFile) => {
    const out = new Map<string, { label: string; onHand: number }>();
    for (const v of f.variants) {
      const cur = out.get(v.variantId) ?? { label: v.label, onHand: 0 };
      cur.onHand += v.onHand;
      out.set(v.variantId, cur);
    }
    return out;
  };
  const va = vsum(a.stock);
  const vb = vsum(b.stock);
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
  return {
    takenAt: stock.takenAt,
    stock,
    orders: read<OrdersFile>('orders.json'),
    wallets: read<WalletsFile>('wallets.json'),
    expenses: read<ExpensesFile>('expenses.json'),
    statements: read<StatementsFile>('statements.json'),
  };
}

/** The ledger rows written in (from, to], inside a read-only snapshot. Only the columns the comparison adds up. */
export async function readMovements(client: PrismaClient, from: string, to: string): Promise<Movements> {
  const window = { gt: new Date(from), lte: new Date(to) };
  return client.$transaction(
    async (tx) => {
      await tx.$executeRawUnsafe(READ_ONLY_START);
      const [inventory, variants, wallets] = await Promise.all([
        tx.inventoryMovement.findMany({ where: { createdAt: window }, select: { storeId: true, productId: true, quantity: true } }),
        tx.variantStockMovement.findMany({ where: { createdAt: window }, select: { variantId: true, quantity: true } }),
        tx.walletMovement.findMany({ where: { createdAt: window }, select: { walletId: true, direction: true, amount: true } }),
      ]);
      return { inventory, variants, wallets: wallets.map((w) => ({ ...w, amount: w.amount.toString() })) };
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
