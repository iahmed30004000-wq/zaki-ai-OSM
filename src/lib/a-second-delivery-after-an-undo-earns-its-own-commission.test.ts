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
  sourceEntryId: string | null; periodEnd: Date | null; createdAt: Date;
};

/** The store's rules: the moderators' 5%, and the supervisor's 20% of her people's entries (نسبة المشرف). */
const RULES = [
  { id: 'r5', storeId: 's1', appliesToRole: 'MODERATOR', appliesToUserId: null, type: 'PERCENT', value: 5, effectiveFrom: new Date('2026-01-01'), effectiveTo: null, isActive: true, metric: null, period: null, currency: null },
  { id: 'r2', storeId: 's1', appliesToRole: 'CONFIRMATION_AGENT', appliesToUserId: null, type: 'PERCENT', value: 2, effectiveFrom: new Date('2026-01-01'), effectiveTo: null, isActive: true, metric: null, period: null, currency: null },
  { id: 'team', storeId: 's1', appliesToRole: null, appliesToUserId: 'boss', type: 'TEAM_PERCENT', value: 20, effectiveFrom: new Date('2026-12-01'), effectiveTo: null, isActive: true, metric: null, period: null, currency: null },
];
type Where = Record<string, unknown>;

const state = {
  rows: [] as Row[],
  /** Which per-order key the double holds: the migration's partial one, or the full one it replaces. */
  key: 'new' as 'new' | 'old',
  n: 0,
  order: {
    id: 'o1', companyId: 'c1', storeId: 's1', shippingStatus: 'DELIVERED', deliveredAt: new Date('2026-12-10T12:00:00Z'), currency: 'JOD',
    totalAmount: 45, deliveryFee: 2, priceIncludesDelivery: true, source: 'Landing',
    moderatorId: 'u1', claimedById: 'u1', confirmedById: null as string | null,
    moderator: { id: 'u1', role: 'MODERATOR', commissionCurrency: null },
    confirmer: null as null | { id: string; role: string; commissionCurrency: null },
  },
};

const tick = () => Promise.resolve();
const reversedBy = (r: Row) => state.rows.find((x) => x.reversalOfId === r.id) ?? null;
const replacedBy = (r: Row) => state.rows.find((x) => x.replacesEntryId === r.id) ?? null;

function relation(found: Record<string, unknown> | null, f: Where | null, inner: (x: never, w: Where) => boolean = matches as never): boolean {
  if (f === null) return found === null; // the to-one shorthand: `replacedBy: null`
  if ('is' in f && f.is === null) return found === null;
  if ('isNot' in f && f.isNot === null) return found !== null;
  if ('is' in f) return found !== null && inner(found as never, f.is as Where);
  throw new Error(`relation filter the double does not know: ${JSON.stringify(f)}`);
}
/** A plain object (a rule) against a where of scalars. */
const plain = (o: Record<string, unknown>, where: Where) => Object.entries(where).every(([k, f]) => scalar(o[k], f));
function scalar(v: unknown, f: unknown): boolean {
  if (f === null || typeof f !== 'object') return v === f;
  const o = f as Where;
  if ('in' in o) return (o.in as unknown[]).includes(v);
  if ('notIn' in o) return !(o.notIn as unknown[]).includes(v);
  if ('not' in o) return v !== o.not;
  if ('gte' in o || 'gt' in o || 'lt' in o) {
    if (v === null || v === undefined) return false;
    const n = v instanceof Date ? v.getTime() : Number(v);
    const at = (x: unknown) => (x instanceof Date ? x.getTime() : Number(x));
    return (!('gte' in o) || n >= at(o.gte)) && (!('gt' in o) || n > at(o.gt)) && (!('lt' in o) || n < at(o.lt));
  }
  throw new Error(`scalar filter the double does not know: ${JSON.stringify(f)}`);
}
function matches(r: Row, where: Where = {}): boolean {
  return Object.entries(where).every(([k, f]) => {
    if (k === 'OR') return (f as Where[]).some((w) => matches(r, w));
    if (k === 'AND') return (f as Where[]).every((w) => matches(r, w));
    if (k === 'reversedBy') return relation(reversedBy(r), f as Where);
    if (k === 'replacedBy') return relation(replacedBy(r), f as Where);
    if (k === 'sourceEntry') return relation(state.rows.find((x) => x.id === r.sourceEntryId) ?? null, f as Where);
    if (k === 'rule') return relation(RULES.find((x) => x.id === r.ruleId) ?? null, f as Where, plain as never);
    if (k === 'teamShares') {
      const none = (f as Where).none as Where;
      return !state.rows.some((x) => x.sourceEntryId === r.id && Object.entries(none).every(([nk, nf]) => (nk === 'rule' ? relation(RULES.find((y) => y.id === x.ruleId) ?? null, nf as Where, plain as never) : scalar((x as Record<string, unknown>)[nk], nf))));
    }
    if (k === 'order') return r.orderId === state.order.id && orderMatches(f as Where);
    if (k in r) return scalar((r as Record<string, unknown>)[k], f);
    throw new Error(`field the double does not know: ${k}`);
  });
}
function orderMatches(where: Where): boolean {
  return Object.entries(where).every(([k, f]) => {
    if (k === 'AND') return (f as Where[]).every(orderMatches);
    if (k === 'OR') return (f as Where[]).some(orderMatches);
    if (k === 'commissions') {
      const mine = state.rows.filter((r) => r.orderId === state.order.id);
      const c = f as Where;
      if ('none' in c) return !mine.some((r) => matches(r, c.none as Where));
      if ('some' in c) return mine.some((r) => matches(r, c.some as Where));
      throw new Error(`commissions filter the double does not know: ${JSON.stringify(c)}`);
    }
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

async function insert(data: Partial<Row>): Promise<Row> {
  await tick();
  const row: Row = {
    id: `e${++state.n}`, reversalOfId: null, reversalReason: null, replacesEntryId: null, payoutId: null, ruleId: null, sourceEntryId: null, periodEnd: null,
    createdAt: new Date(Date.UTC(2026, 11, 10, 12, 0, state.n)), ...data,
  } as Row;
  row.amount = Number(row.amount);
  commit([...state.rows, row], new Set([row.id]));
  return { ...row };
}

const { db } = vi.hoisted(() => ({ db: {} as Record<string, unknown> }));
vi.mock('./db', () => ({ db }));

Object.assign(db, {
  $transaction: async (fn: (tx: unknown) => unknown) => fn(db),
  store: { findMany: async () => [{ id: 's1', companyId: 'c1', isTest: false, country: { minorUnit: 3, currencyCode: 'JOD' } }] },
  commissionRule: {
    // the team job asks for its own type; the accrual asks for the store's active rules and keeps the per-order ones itself
    findMany: async ({ where }: { where: Where }) => RULES.filter((r) => (where.type ? r.type === where.type : r.isActive)),
  },
  user: { findFirst: async () => ({ id: 'boss', role: 'MANAGER', status: 'ACTIVE' }) },
  commissionSupervision: { findMany: async () => [{ memberId: 'u1', validFrom: new Date('2026-12-01T00:00:00Z'), validTo: null }] },
  order: {
    findFirst: async ({ where }: { where: Where }) => (where.id === state.order.id ? { ...state.order } : null),
    findMany: async ({ where }: { where: Where }) => (orderMatches(where) ? [{ id: state.order.id }] : []),
    // F-07: the accrual counts the waiting orders delivered before the earliest rule (none here) — one count, read as the list is.
    count: async ({ where }: { where: Where }) => (orderMatches(where) ? 1 : 0),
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
    create: async ({ data }: { data: Partial<Row> }) => insert(data),
    createMany: async ({ data }: { data: Partial<Row>[]; skipDuplicates?: boolean }) => {
      let count = 0;
      for (const d of data) {
        // skipDuplicates on the share key (rule, source entry) and on the one reversal per entry
        if (state.rows.some((r) => (d.sourceEntryId && r.ruleId === d.ruleId && r.sourceEntryId === d.sourceEntryId) || (d.reversalOfId && r.reversalOfId === d.reversalOfId))) continue;
        await insert(d);
        count++;
      }
      return { count };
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
import { accrueForTeams } from './commission-team';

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
  state.order.confirmer = null;
  state.order.confirmedById = null;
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

describe('a PAID original stays hers: a re-delivery never pays her twice', () => {
  for (const [how, paid] of [
    ['paid', { status: 'PAID', payoutId: 'pay1' }],
    ['attached to a payout, not yet marked paid', { status: 'PAYABLE', payoutId: 'pay1' }],
  ] as const) {
    it(`delivered → settled → ${how} → came back (its negative row) → delivered again: no second entry`, async () => {
      await nightly();
      await settle();
      state.rows = state.rows.map((r) => ({ ...r, ...paid }));
      expect(await reverseForOrder(tx, { ...SCOPE, reason: 'مرتجع' })).toBe(1);
      deliver();
      await nightly();
      expect(await accrue(), 'قيد تاني لطلب انصرفت عمولته').toMatchObject({ created: 0 });
      expect(state.rows.filter((r) => r.status !== 'REVERSED'), 'انكتب قيد تاني بجنب قيد مدفوع').toHaveLength(1);
    });
  }
});

describe('two people on one order, one of them already paid', () => {
  it('moderator PAID, confirmer not → undo → real delivery: the confirmer gets her new entry, the moderator no second one', async () => {
    state.order.confirmer = { id: 'u2', role: 'CONFIRMATION_AGENT', commissionCurrency: null };
    state.order.confirmedById = 'u2';
    await nightly();
    const confirmerFirst = state.rows.find((r) => r.userId === 'u2')!;
    expect(confirmerFirst).toMatchObject({ amount: 0.86 }); // 2% × (45 − 2)
    // the moderator's entry was paid; the confirmer's was not
    state.rows = state.rows.map((r) => (r.userId === 'u1' ? { ...r, status: 'PAID', payoutId: 'pay1' } : r));
    expect(await undo()).toBe(2);
    deliver();
    await nightly();
    const confirmer = standing().filter((r) => r.userId === 'u2');
    expect(confirmer, 'المؤكِّدة ما انكتبلها قيد التسليم الحقيقي').toEqual([expect.objectContaining({ amount: 0.86, status: 'ACCRUED', replacesEntryId: confirmerFirst.id })]);
    expect(state.rows.filter((r) => r.userId === 'u1' && r.status !== 'REVERSED'), 'المودريتر انكتبلها قيد تاني بجنب المدفوع').toHaveLength(1);
    // …and the next night reads it no more: the cancelled entry is replaced, the paid one stands
    const before = state.rows.length;
    await nightly();
    expect(state.rows).toHaveLength(before);
  });
});

describe('the supervisor\'s share follows the real delivery', () => {
  const teams = () => accrueForTeams(tx, { companyId: 'c1', storeId: 's1', timeZone: 'Asia/Amman', now: new Date('2026-12-11T12:00:00Z'), minorUnit: 3, currencyCode: 'JOD' });
  /** What the supervisor stands to get on this order: her shares and their negatives. */
  const bossNet = () => round3(state.rows.filter((r) => r.userId === 'boss').reduce((sum, r) => sum + r.amount, 0));

  it('20% of 2.150 = 0.430: shared, reversed with the undo, and shared again on the real delivery', async () => {
    await accrue();
    await teams();
    expect(bossNet()).toBe(0.43);
    await undo();
    await teams();
    expect(bossNet()).toBe(0);
    deliver();
    await nightly();
    await teams();
    expect(bossNet(), 'المشرفة ما أخدت نسبتها من التسليم الحقيقي').toBe(0.43);
  });
});

describe('the nightly job and a race', () => {
  it('a P2002 on one order (the button wrote it first) is «already accrued», not the end of the night', async () => {
    const create = (db.commissionEntry as { create: (a: { data: Partial<Row> }) => Promise<Row> }).create;
    (db.commissionEntry as { create: unknown }).create = async () => {
      throw new UniqueViolation('Unique constraint failed: commission_entries_order_live_key');
    };
    try {
      const run = await nightly();
      expect(run.detail).toContain('محتسَبة مسبقاً');
    } finally {
      (db.commissionEntry as { create: unknown }).create = create;
    }
  });
});

describe('the migration', () => {
  const DIR = 'prisma/migrations/20261216120000_commission_entry_order_live_key';
  const read = (f: string) => readFileSync(f, 'utf8');
  const code = (f: string) => read(f).split('\n').filter((l) => !l.trim().startsWith('--')).join('\n');

  it('builds the plain index and the partial key FIRST, then drops the full one — indexes only, no row touched', () => {
    const sql = code(`${DIR}/migration.sql`);
    const plainIdx = sql.indexOf('CREATE INDEX IF NOT EXISTS "commission_entries_orderId_userId_status_idx"');
    // no IF NOT EXISTS on the unique one: an old (perhaps invalid) index of that name must stop the migration, not be kept silently
    const create = sql.indexOf('CREATE UNIQUE INDEX "commission_entries_order_live_key"');
    const drop = sql.indexOf('DROP INDEX IF EXISTS "commission_entries_orderId_userId_status_key"');
    expect(plainIdx).toBeGreaterThan(-1);
    expect(create).toBeGreaterThan(-1);
    expect(drop).toBeGreaterThan(create);
    expect(drop).toBeGreaterThan(plainIdx);
    expect(sql).toMatch(/ON "commission_entries" \("orderId", "userId", "status"\);/);
    expect(sql).toMatch(/ON "commission_entries" \("orderId", "userId", "status"\)\s+WHERE "reversalOfId" IS NULL AND "replaces_entry_id" IS NULL;/);
    const statements = sql.split(';').map((s) => s.replace(/\s+/g, ' ').trim()).filter(Boolean);
    expect(statements).toHaveLength(5); // SET lock_timeout · CREATE INDEX · CREATE UNIQUE INDEX · DROP INDEX · RESET
    expect(sql).not.toMatch(/\b(UPDATE|DELETE|INSERT|TRUNCATE|ALTER|DROP TABLE|DROP COLUMN)\b/i);
  });

  it('has a rollback that refuses (changing nothing) while a re-delivery or a second undo would not fit the old key, and then puts it back', () => {
    const rb = code(`${DIR}/rollback.sql`);
    const guard = rb.indexOf('RAISE EXCEPTION');
    expect(guard).toBeGreaterThan(-1);
    expect(rb.indexOf('CREATE UNIQUE INDEX IF NOT EXISTS "commission_entries_orderId_userId_status_key"')).toBeGreaterThan(guard);
    expect(rb.indexOf('DROP INDEX IF EXISTS "commission_entries_order_live_key"')).toBeGreaterThan(guard);
    expect(rb.indexOf('DROP INDEX IF EXISTS "commission_entries_orderId_userId_status_idx"')).toBeGreaterThan(rb.indexOf('"commission_entries_orderId_userId_status_key"'));
    expect(rb).not.toMatch(/\b(UPDATE|DELETE|INSERT|TRUNCATE|DROP TABLE|DROP COLUMN)\b/i);
  });

  it('the schema no longer claims the full key, and names the partial one with its reason', () => {
    const schema = read('prisma/schema.prisma');
    const model = schema.slice(schema.indexOf('model CommissionEntry {'));
    const block = model.slice(0, model.indexOf('\n}'));
    expect(block).not.toMatch(/^\s*@@unique\(\[orderId, userId, status\]\)/m);
    expect(block).toContain('commission_entries_order_live_key');
    expect(block).toMatch(/WHERE reversalOfId IS NULL AND replaces_entry_id IS NULL/);
    // the plain index every read of an order's ledger rides on: in the schema, under the name the migration gives it (Prisma's own)
    expect(block).toMatch(/^\s*@@index\(\[orderId, userId, status\]\)$/m);
  });

  it('says when to apply it and what a lock timeout leaves behind', () => {
    const head = read(`${DIR}/migration.sql`);
    expect(head).toContain('npx prisma migrate resolve --rolled-back 20261216120000_commission_entry_order_live_key');
    expect(head).toContain('23:00');
    expect(head).not.toMatch(/بلا أذى/);
  });
});
