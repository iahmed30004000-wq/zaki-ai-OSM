import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * «الكشف يحل السطور الواضحة لحاله» (item ج) CARRIED OUT: an answer the courier's rule wrote («ضمن السماح») or the owner's «أقرّ» is
 * settled by the approval exactly as an explained answer, and its shortfall is the company's — nobody is charged or asked. The fake
 * database is the one of the exchange's test (an-exchange-is-settled-at-their-figure-and-charges-nobody), copied as it is.
 */

type Row = Record<string, any>;
type FakeOrder = {
  id: string; orderNumber: string; shippingStatus: string; settlementStatus: string;
  openRequest: boolean; collectedAmount: number | null; customerId: string;
  deliveredAt: Date | null; moderatorId: string | null; confirmedById: string | null;
};

const { db, requireContext, requirePermission, logAudit, recordMovement, receiptGap, markPayableForOrders, consumeOrderStock, notify, state } = vi.hoisted(() => {
  const state = {
    stamped: false,
    statement: null as Record<string, any> | null,
    orders: new Map<string, any>(),
    penalties: [] as Record<string, any>[],
    /** The door: orderId → who pressed «delivered». */
    door: new Map<string, string | null>(),
    users: [] as { id: string; name: string; role: string }[],
    /** Every write, in order — what is COMMITTED: a transaction that rolls back takes its entries with it. */
    log: [] as [string, unknown][],
  };
  const rec = (kind: string, payload: unknown) => { state.log.push([kind, structuredClone(payload)]); };

  const matchesWhere = (o: any, w: Record<string, any>): boolean => {
    for (const [key, val] of Object.entries(w)) {
      if (key === 'companyId' || key === 'storeId') continue;
      if (key === 'id') { if (!val.in.includes(o.id)) return false; continue; }
      if (key === 'settlementStatus') { if (val.not !== undefined && o.settlementStatus === val.not) return false; continue; }
      if (key === 'shippingStatus') { if (val.in && !val.in.includes(o.shippingStatus)) return false; if (val.notIn?.includes(o.shippingStatus)) return false; continue; }
      if (key === 'collectedAmount') { if (val === null && o.collectedAmount !== null) return false; continue; }
      if (key === 'changeRequests') { if (val.none && o.openRequest) return false; continue; }
      if (key === 'OR') { if (!(val as Record<string, any>[]).some((alt) => matchesWhere(o, alt))) return false; continue; }
      if (key === 'NOT') { if (matchesWhere(o, val)) return false; continue; }
      throw new Error('the fake does not know the filter: ' + key);
    }
    return true;
  };

  /** What the database does with a `select`: ONLY the asked columns come back — and a column the world does not hold is an error. */
  const project = (row: Record<string, any>, select: Record<string, any>): Record<string, any> => {
    const out: Record<string, any> = {};
    for (const [k, v] of Object.entries(select)) {
      if (!v) continue;
      if (!(k in row)) throw new Error(`world: the match row has no column «${k}»`);
      out[k] = row[k];
    }
    return out;
  };
  const readStatement = (a: { select?: Record<string, any>; include?: Record<string, any> }) => {
    const s = state.statement!;
    const { matches, receipts, ...own } = s;
    const matchSelect = (a.include?.matches ?? a.select?.matches)?.select as Record<string, any> | undefined;
    const projected = matchSelect ? (matches as Record<string, any>[]).map((m) => project(m, matchSelect)) : matches;
    if (a.include) return { ...own, receipts, matches: projected };
    const out: Record<string, any> = {};
    for (const [k, v] of Object.entries(a.select ?? {})) {
      if (!v) continue;
      out[k] = k === 'matches' ? projected : (own as Record<string, any>)[k];
    }
    return out;
  };

  /**
   * F-24: a file statement's kept answer is measured on the order as it is now (`proposeShortfalls` reads its money). The orders of
   * this fake did not change since «طابق»: each is worth exactly what its row says — one line, no gift, no add-on, nothing returned.
   */
  const worthOf = (rows: Record<string, any>[], orderId: string) => {
    const r = rows.find((m) => m.orderId === orderId && m.expectedAmount != null);
    const expected = Number(r?.expectedAmount ?? 0);
    const fee = Number(r?.expectedFee ?? 0);
    return {
      totalAmount: expected + fee, deliveryFee: fee, priceIncludesDelivery: false, addOns: [], returnReceipt: null,
      items: [{ quantity: 1, freeQuantity: 0, unitPrice: expected, discountShare: 0, lineTotal: expected, deliveredQty: null }],
    };
  };
  const db = {
    courierStatement: {
      findFirst: vi.fn(async (a: any) => (state.statement ? readStatement(a) : null)),
      updateMany: vi.fn(async ({ where, data }: any) => {
        const s = state.statement!;
        // The close's own claim: approved, matching open.
        if (where.approvedAt && typeof where.approvedAt === 'object') {
          if (!s.approvedAt || s.matchingClosedAt) return { count: 0 };
          s.matchingClosedAt = data.matchingClosedAt;
          rec('statement.close-claim', data);
          return { count: 1 };
        }
        // The approval's claim.
        if (where.approvedAt === null && 'status' in where) {
          if (state.stamped) return { count: 0 };
          state.stamped = true;
          s.approvedAt = data.approvedAt;
          rec('statement.approval-claim', data);
          return { count: 1 };
        }
        // The approval closing its own matching.
        if (where.matchingClosedAt === null) {
          if (s.matchingClosedAt) return { count: 0 };
          s.matchingClosedAt = data.matchingClosedAt;
          rec('statement.close-with-approval', data);
          return { count: 1 };
        }
        throw new Error('the fake does not know this statement write');
      }),
    },
    settlementMatch: {
      findMany: vi.fn(async (a: any) => (state.statement!.matches as Record<string, any>[]).map((m) => project(m, a.select))),
    },
    walletMovement: {
      findMany: vi.fn(async () => []),
      // approvedBeforeTheSplit: the money was posted by THIS release (a movement that names its receipt), so the close is a real close.
      count: vi.fn(async ({ where }: any) => (where.statementReceiptId === null ? 0 : 1)),
    },
    user: {
      findMany: vi.fn(async ({ where }: any) => (where.id?.in ? state.users.filter((u) => where.id.in.includes(u.id)) : state.users)),
    },
    deliveryAttempt: {
      findMany: vi.fn(async ({ where }: any) =>
        where.orderId.in.filter((id: string) => state.door.get(id)).map((orderId: string) => ({ orderId, deliveryAgentId: state.door.get(orderId) }))
      ),
    },
    penalty: {
      findMany: vi.fn(async ({ where }: any) =>
        state.penalties.filter((p) => where.settlementMatchId.in.includes(p.settlementMatchId) && ['PROPOSED', 'APPLIED'].includes(p.status))
      ),
      create: vi.fn(async ({ data }: any) => {
        if (state.penalties.some((p) => p.settlementMatchId === data.settlementMatchId && ['PROPOSED', 'APPLIED'].includes(p.status))) {
          throw new Error('unique violation: penalties_one_live_per_match');
        }
        const row = { id: `pen-${state.penalties.length + 1}`, ...data };
        state.penalties.push(row);
        rec('penalty.create', data);
        return row;
      }),
    },
    order: {
      updateMany: vi.fn(async ({ where, data }: any) => {
        const hit = [...state.orders.values()].filter((o) => matchesWhere(o, where));
        for (const o of hit) if (data.settlementStatus) o.settlementStatus = data.settlementStatus;
        rec('order.updateMany', { where, data, count: hit.length });
        return { count: hit.length };
      }),
      findMany: vi.fn(async ({ where, select }: { where: Record<string, any>; select?: Record<string, any> }) =>
        [...state.orders.values()]
          .filter((o) => matchesWhere(o, where))
          .map((o) => (select?.items ? { ...worthOf((state.statement?.matches as Record<string, any>[] | undefined) ?? [], o.id), ...o } : o))
      ),
      update: vi.fn(async ({ where, data }: any) => {
        const o = state.orders.get(where.id)!;
        if (data.collectedAmount !== undefined) o.collectedAmount = data.collectedAmount;
        if (data.shippingStatus) o.shippingStatus = data.shippingStatus;
        if (data.deliveredAt) o.deliveredAt = data.deliveredAt;
        rec('order.update', { where, data });
        return o;
      }),
    },
    orderActivity: { create: vi.fn(async ({ data }: any) => { rec('orderActivity.create', data); }) },
    customer: { update: vi.fn(async (a: any) => { rec('customer.update', a); }) },
    // A transaction that ROLLS BACK: the orders, the penalties and the log are what they were before it, after a throw.
    $transaction: vi.fn(async (fn: (tx: unknown) => unknown) => {
      const orders = new Map([...state.orders].map(([k, v]) => [k, { ...v }]));
      const penalties = state.penalties.map((p) => ({ ...p }));
      const log = state.log.length;
      const stamped = state.stamped;
      const s = state.statement ? { approvedAt: state.statement.approvedAt, matchingClosedAt: state.statement.matchingClosedAt } : null;
      try {
        return await fn(db);
      } catch (e) {
        state.orders = orders;
        state.penalties = penalties;
        state.log.length = log;
        state.stamped = stamped;
        if (s && state.statement) Object.assign(state.statement, s);
        throw e;
      }
    }),
  };
  return {
    db, state,
    requireContext: vi.fn(), requirePermission: vi.fn(),
    logAudit: vi.fn(async (a: unknown) => { rec('audit', a); }),
    recordMovement: vi.fn(async (_tx: unknown, a: unknown) => { rec('recordMovement', a); return { id: 'mv1' }; }),
    receiptGap: vi.fn(),
    markPayableForOrders: vi.fn(async (_tx: unknown, _c: unknown, ids: unknown) => { rec('markPayable', ids); return 0; }),
    consumeOrderStock: vi.fn(async (_tx: unknown, a: unknown) => { rec('consumeOrderStock', a); }),
    notify: vi.fn((a: unknown) => { rec('notify', a); }),
  };
});

vi.mock('@/lib/db', () => ({ db }));
vi.mock('@/lib/geo-context', () => ({ requireContext: (...a: unknown[]) => requireContext(...a) }));
vi.mock('@/lib/authorization', () => ({ requirePermission: (...a: unknown[]) => requirePermission(...a), can: () => true }));
vi.mock('@/lib/audit', () => ({ logAudit: (...a: unknown[]) => logAudit(...(a as [unknown])) }));
vi.mock('@/lib/notify', () => ({ notify: (...a: unknown[]) => notify(...(a as [unknown])) }));
vi.mock('@/lib/settlement', async (orig) => ({
  ...(await orig<typeof import('@/lib/settlement')>()),
  receiptGap: (...a: unknown[]) => receiptGap(...a),
  // F-24: every statement is matched again inside the approval and the close; the rows this fake holds are what that re-match left.
  runMatching: async () => ({ matched: 0 }),
}));
vi.mock('@/lib/wallets', async (orig) => ({
  ...(await orig<typeof import('@/lib/wallets')>()),
  recordMovement: (...a: unknown[]) => recordMovement(...(a as [unknown, unknown])),
}));
vi.mock('@/lib/commission', async (orig) => ({
  ...(await orig<typeof import('@/lib/commission')>()),
  markPayableForOrders: (...a: unknown[]) => markPayableForOrders(...(a as [unknown, unknown, unknown])),
}));
vi.mock('@/lib/stock-consumption', () => ({ consumeOrderStock: (...a: unknown[]) => consumeOrderStock(...(a as [unknown, unknown])) }));

import { PATCH } from './[id]/route';
import { POST as closeMatching } from './[id]/close/route';
import { closeRowsSelect } from '@/lib/statement-close';
import { EXCHANGE_APPLIED_ACTION } from '@/lib/settlement-difference';

const ID = '88888888-8888-4888-8888-888888888888';
const M1 = '11111111-1111-4111-8111-111111111111';
const M2 = '22222222-2222-4222-8222-222222222222';
const U_NAMED = '33333333-3333-4333-8333-333333333333';
const U_OWNER = '44444444-4444-4444-8444-444444444444';

const approve = (body: Record<string, unknown> = {}) =>
  PATCH(
    new Request('http://localhost/x', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ approve: true, ...body }) }),
    { params: Promise.resolve({ id: ID }) }
  );
const closeIt = (body: Record<string, unknown> = {}) =>
  closeMatching(new Request('http://localhost/x', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }), {
    params: Promise.resolve({ id: ID }),
  });

const order = (id: string, over: Partial<FakeOrder> = {}): FakeOrder => ({
  id, orderNumber: `ORD-${id}`, shippingStatus: 'DELIVERED', settlementStatus: 'PENDING_COLLECTION',
  openRequest: false, collectedAmount: null, customerId: `cu-${id}`,
  deliveredAt: new Date('2026-10-18T09:00:00Z'), moderatorId: 'u-mod', confirmedById: 'u-conf', ...over,
});

/** THE LINE OF THE SCREENSHOT: ours 17.00 + fee 3, theirs −3.00 + fee 3 — the company collected nothing and charged only the delivery. */
const SCREENSHOT = { expectedAmount: 17, expectedFee: 3, statementAmount: -3, statementFee: 3 };
/** The dollar example of the shortfall work: ours 17.50 + 2.50, theirs 15.50 + 2.50 — short by 2.00. */
const DOLLARS = { expectedAmount: 17.5, expectedFee: 2.5, statementAmount: 15.5, statementFee: 2.5 };

/** A match row carries EVERY column the close may select — and the fake returns only what is asked. */
const row = (orderId: string, over: Row = {}): Row => ({
  id: `m-${orderId}`, orderId, result: 'MISMATCHED', resolution: null, resolutionKind: null, resolutionNote: null, resolvedById: null, appliedAt: null,
  ...DOLLARS, order: { orderNumber: `ORD-${orderId}`, settlementMatches: [] }, ...over,
});
const accepted = (orderId: string, over: Row = {}): Row =>
  row(orderId, { resolution: 'ACCEPTED_COURIER', resolutionNote: 'خصم أعطاه الموظف للزبون', resolvedById: 'u-decider', ...over });
/** The same answer, as an exchange. */
const exchangeRow = (orderId: string, over: Row = {}): Row =>
  accepted(orderId, { resolutionKind: 'EXCHANGE', resolutionNote: 'تبديل حبة ناقصة بعتناها للزبون', ...over });

const statementOf = (matches: Row[], over: Row = {}) => ({
  id: ID, status: 'MATCHED', reference: 'ST-1', currencyCode: 'USD', gapExplanation: null, approvedAt: null, matchingClosedAt: null,
  createdAt: new Date('2026-10-20T10:00:00Z'), periodTo: new Date('2026-10-20T00:00:00Z'),
  fileHash: 'ab'.repeat(32), receipts: [{ id: 'r1', walletId: 'w-usd', amount: 15.5 }], matches, ...over,
});

const FOLLOWER = { id: 'u-door', name: 'سارة', role: 'FOLLOW_UP_AGENT' };
const putOrders = (...os: FakeOrder[]) => { for (const o of os) state.orders.set(o.id, o); };
const settled = () => [...state.orders.values()].filter((o) => o.settlementStatus === 'SETTLED').map((o) => o.id).sort();
const logged = (kind: string) => state.log.filter(([k]) => k === kind).map(([, p]) => p as Row);
const activities = (action: string) => logged('orderActivity.create').filter((d) => d.action === action);

beforeEach(() => {
  vi.clearAllMocks();
  state.stamped = false;
  state.statement = null;
  state.orders = new Map();
  state.penalties = [];
  state.door = new Map();
  state.users = [FOLLOWER];
  state.log = [];
  requireContext.mockResolvedValue({ user: { id: 'u-approver', name: 'المحاسب' }, companyId: 'c1', storeId: 's1', country: { minorUnit: 2, currencyCode: 'USD' } });
  requirePermission.mockResolvedValue({});
  receiptGap.mockResolvedValue({ claimed: 15.5, received: 15.5, gap: 0, needsExplanation: false, explained: false, unconvertible: 0 });
});

/** «ضمن السماح» — what the matcher writes by the courier's rule (item ج). */
const allowedRow = (orderId: string, over: Row = {}): Row =>
  row(orderId, { resolution: 'ACCEPTED_COURIER', resolutionKind: 'WITHIN_ALLOWANCE', resolutionNote: 'ضمن السماح', resolvedById: null, ...over });
/** «أقرّ» — the owner's one press. */
const ackRow = (orderId: string, over: Row = {}): Row =>
  row(orderId, { resolution: 'ACCEPTED_COURIER', resolutionKind: 'ACKNOWLEDGED', resolutionNote: 'إقرار: النقص ضمن حد الإقرار', resolvedById: 'u-owner', ...over });

describe('«نقص ٢ ← انحل لحاله وتسوّى» (item ج): the approval carries out an answer the rule wrote, and the company carries the shortfall', () => {
  it('nobody at the door: settled at the company’s figure, straight through — no «من يتحمّل الفرق؟», nobody charged, one line on the company', async () => {
    putOrders(order('o1'));
    state.statement = statementOf([allowedRow('o1', { id: M1 })]);

    const res = await approve();

    expect(res.status).toBe(200);
    expect(settled()).toEqual(['o1']);
    expect(state.orders.get('o1')!.collectedAmount).toBe(18);
    expect(state.penalties).toEqual([]);
    expect(db.penalty.create).not.toHaveBeenCalled();
    // The money lands once, at the approval, as it always does.
    expect(recordMovement).toHaveBeenCalledTimes(1);
    const audit = logged('audit').find((a) => a.action === 'STATEMENT_APPROVED')!;
    expect(audit.newData).toMatchObject({ settled: 1, acceptedByDecision: 1, shortfalls: [], shortfallsOnCompany: 1 });
  });

  it('an employee at the door is NOT charged either: the owner’s rule said the company absorbs it', async () => {
    putOrders(order('o1'));
    state.door.set('o1', 'u-door');
    state.statement = statementOf([allowedRow('o1')]);
    expect((await approve()).status).toBe(200);
    expect(state.penalties).toEqual([]);
    expect(notify).not.toHaveBeenCalled();
  });

  it('«أقرّ» is carried out the same way — and the plain answer of the same line still charges the door (the fixture bites)', async () => {
    putOrders(order('o1'));
    state.door.set('o1', 'u-door');
    state.statement = statementOf([ackRow('o1')]);
    expect((await approve()).status).toBe(200);
    expect(settled()).toEqual(['o1']);
    expect(state.penalties).toEqual([]);

    state.stamped = false;
    state.log = [];
    state.orders = new Map();
    putOrders(order('o1'));
    state.statement = statementOf([accepted('o1')]);
    expect((await approve()).status).toBe(200);
    expect(state.penalties).toHaveLength(1);
    expect(state.penalties[0]).toMatchObject({ userId: 'u-door', amount: 2 });
  });

  it('the timeline says which figure stood and why: «ضمن السماح», decided by nobody', async () => {
    putOrders(order('o1'));
    state.statement = statementOf([allowedRow('o1')]);
    await approve();
    const line = activities('SETTLEMENT_DECISION_APPLIED')[0];
    expect(JSON.parse(String(line.metadata))).toMatchObject({ decision: 'ACCEPTED_COURIER', explanation: 'ضمن السماح', decidedBy: null });
  });
});
