import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * A-081 / RV2229 — THE COMMISSION OF A REAL SECOND DELIVERY AFTER «تراجع عن التسليم».
 *
 * The path, with the real functions: an order is delivered and its commission ACCRUED → «تراجع عن التسليم» writes the negative REVERSED row
 * (`reverseForOrder`, what `delivery-undo.ts` calls) → the order is really delivered again → the nightly job (or the button) → the statement
 * settles it (`markPayableForOrders`).
 *
 * Before: the job never read the order again (it had «an entry»), `accrueForOrder` skipped it (the original was still ACCRUED), and the
 * settlement promoted the ORIGINAL — the one its negative had already cancelled — to PAYABLE. The ledger of the order was +2.150 and −2.150:
 * the profit line subtracted 0 commission, so the order's profit came out 2.150 too high. The owner's measured case: an order of 45 with a
 * fee of 2 and a 5% rule → 5% × (45 − 2) = 2.150.
 *
 * After: the real delivery earns its OWN entry (naming the reversed one it replaces), that entry is what the settlement makes payable, the
 * reversed original is never promoted, and the profit line carries −2.150.
 *
 * The table below is a double of `commission_entries` that keeps the database's keys as the migration writes them — the partial per-order
 * key, one reversal per entry, one replacement per entry — and refuses a write that breaks one, the way PostgreSQL does (P2002).
 */

type Row = {
  id: string; companyId: string; orderId: string | null; userId: string; role: string; ruleId: string | null; amount: number; currencyCode: string;
  status: string; periodMonth: string; reversalOfId: string | null; reversalReason: string | null; replacesEntryId: string | null; payoutId: string | null;
  createdAt: Date;
};
type Where = Record<string, unknown>;

const state = {
  rows: [] as Row[],
  /** Which per-order key the double holds: the migration's partial one, or the full one it replaces. */
  key: 'new' as 'new' | 'old',
  n: 0,
  order: {
    id: 'o1', companyId: 'c1', storeId: 's1', shippingStatus: 'DELIVERED', deliveredAt: new Date('2026-12-10T12:00:00Z'), currency: 'JOD',
    totalAmount: 45, deliveryFee: 2, priceIncludesDelivery: true, source: 'Landing',
    moderatorId: 'u1', claimedById: 'u1', confirmedById: null,
    moderator: { id: 'u1', role: 'MODERATOR', commissionCurrency: null }, confirmer: null,
  },
};

const tick = () => Promise.resolve();
const reversedBy = (r: Row) => state.rows.find((x) => x.reversalOfId === r.id) ?? null;
const replacedBy = (r: Row) => state.rows.find((x) => x.replacesEntryId === r.id) ?? null;

function relation(found: Row | null, f: Where): boolean {
  if ('is' in f && f.is === null) return found === null;
  if ('isNot' in f && f.isNot === null) return found !== null;
  throw new Error(`relation filter the double does not know: ${JSON.stringify(f)}`);
}
function scalar(v: unknown, f: unknown): boolean {
  if (f === null || typeof f !== 'object') return v === f;
  const o = f as Where;
  if ('in' in o) return (o.in as unknown[]).includes(v);
  if ('not' in o) return v !== o.not;
  throw new Error(`scalar filter the double does not know: ${JSON.stringify(f)}`);
}
function matches(r: Row, where: Where = {}): boolean {
  return Object.entries(where).every(([k, f]) => {
    if (k === 'reversedBy') return relation(reversedBy(r), f as Where);
    if (k === 'replacedBy') return relation(replacedBy(r), f as Where);
    if (k === 'order') return r.orderId === state.order.id && orderMatches(f as Where);
    if (k in r) return scalar((r as Record<string, unknown>)[k], f);
    throw new Error(`field the double does not know: ${k}`);
  });
}
function orderMatches(where: Where): boolean {
  return Object.entries(where).every(([k, f]) => {
    if (k === 'AND') return (f as Where[]).every(orderMatches);
    if (k === 'commissions') return !state.rows.some((r) => r.orderId === state.order.id && matches(r, (f as Where).none as Where));
    if (k in state.order) return scalar((state.order as Record<string, unknown>)[k], f);
    throw new Error(`order field the double does not know: ${k}`);
  });
}

/**
 * The database's keys on `commission_entries`, as PostgreSQL would hold them after (`new`) or before (`old`) the migration — checked, as PostgreSQL
 * does, for the rows a statement writes against every other row.
 */
function brokenKey(next: Row[], written: Set<string>): string | null {
  const inKey = (r: Row) => r.orderId !== null && (state.key === 'old' || (r.reversalOfId === null && r.replacesEntryId === null));
  for (const w of next.filter((r) => written.has(r.id))) {
    const others = next.filter((r) => r.id !== w.id);
    if (inKey(w) && others.some((r) => inKey(r) && r.orderId === w.orderId && r.userId === w.userId && r.status === w.status)) {
      return state.key === 'new' ? 'commission_entries_order_live_key' : 'commission_entries_orderId_userId_status_key';
    }
    for (const col of ['reversalOfId', 'replacesEntryId'] as const) {
      if (w[col] !== null && others.some((r) => r[col] === w[col])) return `commission_entries_${col}_key`;
    }
  }
  return null;
}
class UniqueViolation extends Error {
  code = 'P2002';
}
function commit(next: Row[], written: Set<string>) {
  const broken = brokenKey(next, written);
  if (broken) throw new UniqueViolation(`Unique constraint failed: ${broken}`);
  state.rows = next;
}
const pick = (r: Row, select?: Where) => (select ? Object.fromEntries(Object.keys(select).map((k) => [k, (r as Record<string, unknown>)[k]])) : { ...r });

const { db } = vi.hoisted(() => ({ db: {} as Record<string, unknown> }));
vi.mock('./db', () => ({ db }));

Object.assign(db, {
  $transaction: async (fn: (tx: unknown) => unknown) => fn(db),
  store: { findMany: async () => [{ id: 's1', companyId: 'c1', isTest: false, country: { minorUnit: 3, currencyCode: 'JOD' } }] },
  commissionRule: {
    findMany: async () => [
      { id: 'r5', storeId: 's1', appliesToRole: 'MODERATOR', appliesToUserId: null, type: 'PERCENT', value: 5, effectiveFrom: new Date('2026-01-01'), effectiveTo: null, isActive: true, metric: null, period: null, currency: null },
    ],
  },
  order: {
    findFirst: async ({ where }: { where: Where }) => (where.id === state.order.id ? { ...state.order } : null),
    findMany: async ({ where }: { where: Where }) => (orderMatches(where) ? [{ id: state.order.id }] : []),
    groupBy: async ({ where }: { where: Where }) => (orderMatches(where) ? [{ currency: state.order.currency }] : []),
  },
  commissionEntry: {
    findFirst: async ({ where, orderBy, select }: { where: Where; orderBy?: unknown; select?: Where }) => {
      await tick();
      let found = state.rows.filter((r) => matches(r, where));
      if (orderBy) found = [...found].sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime() || (a.id < b.id ? 1 : -1));
      return found[0] ? pick(found[0], select) : null;
    },
    findMany: async ({ where }: { where: Where }) => state.rows.filter((r) => matches(r, where)).map((r) => ({ ...r })),
    findUnique: async ({ where }: { where: Where }) => state.rows.find((r) => matches(r, where)) ?? null,
    create: async ({ data }: { data: Partial<Row> }) => {
      await tick();
      const row: Row = {
        id: `e${++state.n}`, reversalOfId: null, reversalReason: null, replacesEntryId: null, payoutId: null, ruleId: null,
        createdAt: new Date(Date.UTC(2026, 11, 10, 12, 0, state.n)), ...data,
      } as Row;
      row.amount = Number(row.amount);
      commit([...state.rows, row], new Set([row.id]));
      return { ...row };
    },
    updateMany: async ({ where, data }: { where: Where; data: Partial<Row> }) => {
      const hit = new Set(state.rows.filter((r) => matches(r, where)).map((r) => r.id));
      commit(state.rows.map((r) => (hit.has(r.id) ? { ...r, ...data } : r)), hit);
      return { count: hit.size };
    },
    groupBy: async ({ where }: { where: Where }) => {
      const sums = new Map<string, number>();
      for (const r of state.rows.filter((x) => matches(x, where))) sums.set(r.currencyCode, (sums.get(r.currencyCode) ?? 0) + r.amount);
      return [...sums].map(([currencyCode, amount]) => ({ currencyCode, _sum: { amount } }));
    },
  },
});

import { accrueForOrder, commissionCostForOrders, markPayableForOrders, reverseForOrder } from './commission';
import { accrueCommission } from './jobs/definitions/accrue-commission';

const tx = db as never;
const SCOPE = { companyId: 'c1', orderId: 'o1' };
const X = 2.15; // 5% × (45 − 2), at the dinar's three decimals: 2.150

const deliver = () => {
  state.order.shippingStatus = 'DELIVERED';
};
const undo = async () => {
  state.order.shippingStatus = 'SHIPPED';
  return reverseForOrder(tx, { ...SCOPE, reason: 'تراجع عن التسليم: سُجّل بالغلط' });
};
const accrue = () => accrueForOrder(tx, { ...SCOPE, minorUnit: 3 });
const settle = () => markPayableForOrders(tx, 'c1', ['o1']);
const nightly = () => accrueCommission.run({} as never);
/** What still stands for the order: an entry nothing has reversed and that is not itself a reversal. */
const standing = () => state.rows.filter((r) => r.status !== 'REVERSED' && !reversedBy(r));
/** The profit line's commission: the real reader, over the whole ledger of the order. */
const profitLineCommission = () => commissionCostForOrders({ id: 'o1' });
const round3 = (n: number) => Math.round(n * 1000) / 1000;

beforeEach(() => {
  state.rows = [];
  state.n = 0;
  state.key = 'new';
  state.order.shippingStatus = 'DELIVERED';
});

/** Delivered → accrued (E1) → «تراجع عن التسليم» (its negative) → delivered again. */
async function deliveredUndoneDeliveredAgain() {
  expect(await accrue()).toMatchObject({ created: 1, amount: X });
  expect(await undo()).toBe(1);
  deliver();
  return state.rows.find((r) => r.status === 'ACCRUED' && r.reversalOfId === null)!;
}

describe('RV2229: delivered → «تراجع عن التسليم» → delivered again → settled', () => {
  it('the nightly job accrues the real delivery, the settlement pays THAT entry, and the profit line carries −2.150', async () => {
    const original = await deliveredUndoneDeliveredAgain();
    await nightly();
    expect(await settle()).toBe(1);

    const live = standing();
    expect(live, 'التسليم الحقيقي بلا قيد عمولة قائم واحد').toHaveLength(1);
    expect(live[0]).toMatchObject({ amount: X, status: 'PAYABLE', replacesEntryId: original.id, orderId: 'o1', userId: 'u1' });
    // the reversed original is never promoted: it stays ACCRUED beside its negative, and the pair nets to 0
    expect(state.rows.find((r) => r.id === original.id)!.status, 'القيد الأصلي المعكوس صار قابلاً للدفع').toBe('ACCRUED');
    // the profit line: +2.150 − 2.150 + 2.150 = 2.150 of commission, not 0
    expect(round3(await profitLineCommission()), 'خط الربح ما شال عمولة التسليم الحقيقي').toBe(X);
  });

  it('the owner\'s measured case: order 45, fee 2, rule 5% — the profit line subtracts 2.150 of commission, not 0', async () => {
    await deliveredUndoneDeliveredAgain();
    await nightly();
    await settle();
    // the ledger of the order: +2.150 (cancelled) − 2.150 (its negative) + 2.150 (the real delivery)
    expect(round3(await profitLineCommission()), 'خط الربح ما شال عمولة التسليم الحقيقي').toBe(X);
  });

  it('the accrual alone (the button, or a job that reached it) writes the entry of the real delivery', async () => {
    const original = await deliveredUndoneDeliveredAgain();
    expect(await accrue()).toMatchObject({ created: 1, amount: X });
    expect(standing()).toEqual([expect.objectContaining({ status: 'ACCRUED', amount: X, replacesEntryId: original.id })]);
    // …and a second call is idempotent, as before: the new entry stands
    expect(await accrue()).toMatchObject({ created: 0 });
    expect(state.rows).toHaveLength(3);
  });

  it('the settlement never promotes a reversed original, even when nothing accrued the real delivery yet', async () => {
    const original = await deliveredUndoneDeliveredAgain();
    expect(await settle(), 'الترقية مسكت قيداً معكوساً').toBe(0);
    expect(state.rows.find((r) => r.id === original.id)!.status).toBe('ACCRUED');
    // …and the entry the job writes afterwards is the one the payout door promotes (PROMOTABLE_BY_PAYOUT), not the original
    await nightly();
    expect(standing()).toEqual([expect.objectContaining({ status: 'ACCRUED', amount: X, replacesEntryId: original.id })]);
  });

  it('NEGATIVE: an ordinary delivery is accrued and settled exactly as before — one entry, no replacement link', async () => {
    await nightly();
    expect(await settle()).toBe(1);
    expect(state.rows).toEqual([expect.objectContaining({ status: 'PAYABLE', amount: X, replacesEntryId: null, reversalOfId: null })]);
    expect(round3(await profitLineCommission())).toBe(X);
  });

  it('NEGATIVE: an undo with no second delivery leaves no commission — the job does not read an order that is not delivered', async () => {
    await accrue();
    await undo();
    await nightly();
    expect(standing()).toEqual([]);
    expect(round3(await profitLineCommission())).toBe(0);
  });
});

describe('a second undo, and a third delivery, afterwards', () => {
  it('a second undo reverses the second entry (a second REVERSED row has room), and a third delivery earns once more', async () => {
    const first = await deliveredUndoneDeliveredAgain();
    await nightly();
    const second = standing()[0];
    expect(second).toMatchObject({ replacesEntryId: first.id });

    expect(await undo(), 'التراجع التاني ما لقى محل لصف REVERSED تاني').toBe(1);
    expect(state.rows.filter((r) => r.status === 'REVERSED').map((r) => r.reversalOfId)).toEqual([first.id, second.id]);
    expect(standing()).toEqual([]);
    expect(round3(await profitLineCommission())).toBe(0);

    deliver();
    await nightly();
    expect(await settle()).toBe(1);
    // the third entry replaces the SECOND (the newest reversed one), never the first again
    expect(standing()).toEqual([expect.objectContaining({ status: 'PAYABLE', amount: X, replacesEntryId: second.id })]);
    expect(round3(await profitLineCommission())).toBe(X);
  });

  it('two accruals racing for the same re-delivery: the database lets exactly one write', async () => {
    const original = await deliveredUndoneDeliveredAgain();
    const results = await Promise.allSettled([accrue(), accrue()]);
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect(results.filter((r) => r.status === 'rejected').map((r) => ((r as PromiseRejectedResult).reason as UniqueViolation).code)).toEqual(['P2002']);
    expect(standing()).toEqual([expect.objectContaining({ replacesEntryId: original.id })]);
  });

  it('WHY THE MIGRATION: under the old full key (orderId, userId, status) the second undo has no room for its REVERSED row', async () => {
    await deliveredUndoneDeliveredAgain();
    await nightly();
    state.key = 'old';
    await expect(undo()).rejects.toMatchObject({ code: 'P2002', message: expect.stringContaining('commission_entries_orderId_userId_status_key') });
    expect(state.rows.filter((r) => r.status === 'REVERSED')).toHaveLength(1);
  });

  it('WHY THE MIGRATION: under the old full key the real delivery has no room for its ACCRUED entry', async () => {
    await deliveredUndoneDeliveredAgain();
    state.key = 'old';
    await expect(accrue()).rejects.toMatchObject({ code: 'P2002', message: expect.stringContaining('commission_entries_orderId_userId_status_key') });
    expect(standing()).toEqual([]);
  });
});

describe('the migration', () => {
  const DIR = 'prisma/migrations/20261216120000_commission_entry_order_live_key';
  const read = (f: string) => readFileSync(f, 'utf8');
  const code = (f: string) => read(f).split('\n').filter((l) => !l.trim().startsWith('--')).join('\n');

  it('builds the partial key FIRST, then drops the full one — indexes only, no row touched', () => {
    const sql = code(`${DIR}/migration.sql`);
    const create = sql.indexOf('CREATE UNIQUE INDEX IF NOT EXISTS "commission_entries_order_live_key"');
    const drop = sql.indexOf('DROP INDEX IF EXISTS "commission_entries_orderId_userId_status_key"');
    expect(create).toBeGreaterThan(-1);
    expect(drop).toBeGreaterThan(create);
    expect(sql).toMatch(/ON "commission_entries" \("orderId", "userId", "status"\)\s+WHERE "reversalOfId" IS NULL AND "replaces_entry_id" IS NULL;/);
    const statements = sql.split(';').map((s) => s.replace(/\s+/g, ' ').trim()).filter(Boolean);
    expect(statements).toHaveLength(4); // SET lock_timeout · CREATE · DROP INDEX · RESET
    expect(sql).not.toMatch(/\b(UPDATE|DELETE|INSERT|TRUNCATE|ALTER|DROP TABLE|DROP COLUMN)\b/i);
  });

  it('has a rollback that refuses (changing nothing) while a re-delivery or a second undo would not fit the old key, and then puts it back', () => {
    const rb = code(`${DIR}/rollback.sql`);
    const guard = rb.indexOf('RAISE EXCEPTION');
    expect(guard).toBeGreaterThan(-1);
    expect(rb.indexOf('CREATE UNIQUE INDEX IF NOT EXISTS "commission_entries_orderId_userId_status_key"')).toBeGreaterThan(guard);
    expect(rb.indexOf('DROP INDEX IF EXISTS "commission_entries_order_live_key"')).toBeGreaterThan(guard);
    expect(rb).not.toMatch(/\b(UPDATE|DELETE|INSERT|TRUNCATE|DROP TABLE|DROP COLUMN)\b/i);
  });

  it('the schema no longer claims the full key, and names the partial one with its reason', () => {
    const schema = read('prisma/schema.prisma');
    const model = schema.slice(schema.indexOf('model CommissionEntry {'));
    const block = model.slice(0, model.indexOf('\n}'));
    expect(block).not.toMatch(/^\s*@@unique\(\[orderId, userId, status\]\)/m);
    expect(block).toContain('commission_entries_order_live_key');
    expect(block).toMatch(/WHERE reversalOfId IS NULL AND replaces_entry_id IS NULL/);
  });
});
