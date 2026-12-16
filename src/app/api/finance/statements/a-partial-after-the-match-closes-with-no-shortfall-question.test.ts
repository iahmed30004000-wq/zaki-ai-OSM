import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * A-069 (F-24) — A FILE STATEMENT IS RE-JUDGED WHEN ITS ROWS ARE CARRIED OUT, EXACTLY LIKE A MANUAL ONE.
 *
 * The road the decision matrix itself prescribes for a courier who says «the customer kept two of three»: the follow-up
 * records «استلم جزءاً» on «متابعة الشحن», and then the accountant answers the line «اعتُمد رقم الشركة». When the door is
 * pressed AFTER «طابق», the row still carries the figures of that day — expected 36.000 for a parcel now worth the 24.000 the
 * courier paid. The close used to measure the frozen 36.000, find 12.000 nobody had named (the door was pressed after the
 * import) and stop on «من يتحمّل الفرق؟» for a difference that no longer existed.
 *
 * Both real routes — the approval and «إغلاق المطابقة» — against a fake database whose orders carry their lines, so the
 * shortfall is measured by the real `expectedAmountFor` on the order as it is at the close. `runMatching` is a spy here: the
 * rows the fake holds are what the re-match leaves (a row a person answered is kept by the matcher itself — its own tests
 * hold that); what is proved here is that it RUNS for a file statement, inside the transaction, after the claim and before
 * the rows are read, and what the close then does with a kept answer.
 *
 * The example, in dinars (3 decimals): 3 × 12.000 + 2.500 delivery = 38.500 at the door; the courier keeps the 2.500.
 */

type Line = { quantity: number; freeQuantity: number; unitPrice: number; discountShare: number; lineTotal: number; deliveredQty: number | null };
type FakeOrder = {
  id: string; orderNumber: string; shippingStatus: string; settlementStatus: string;
  openRequest: boolean; collectedAmount: number | null; customerId: string;
  deliveredAt: Date | null; moderatorId: string | null; confirmedById: string | null;
  totalAmount: number; deliveryFee: number; priceIncludesDelivery: boolean;
  items: Line[]; addOns: { quantity: number; price: number }[]; returnReceipt: null | { courierFeeAmount: number };
};
type Stamp = Date | null;

const { db, requireContext, requirePermission, logAudit, recordMovement, receiptGap, markPayableForOrders, runMatching, state } =
  vi.hoisted(() => {
    const state = {
      statement: { approvedAt: null as Stamp, matchingClosedAt: null as Stamp, status: 'MATCHED', fileHash: 'ab'.repeat(32) },
      rows: [] as Record<string, any>[],
      receipts: [] as { id: string; walletId: string; amount: number }[],
      orders: new Map<string, FakeOrder>(),
      penalties: [] as Record<string, any>[],
      movements: [] as { statementReceiptId: string | null; amount: number }[],
      /** The order of the calls that matter: the claim, the re-match, the read of the rows. */
      calls: [] as string[],
    };

    const matchesWhere = (o: FakeOrder, w: Record<string, any>): boolean => {
      for (const [key, val] of Object.entries(w)) {
        if (key === 'companyId' || key === 'storeId') continue;
        if (key === 'id') { if (!val.in.includes(o.id)) return false; continue; }
        if (key === 'settlementStatus') { if (val.not !== undefined && o.settlementStatus === val.not) return false; continue; }
        if (key === 'shippingStatus') {
          if (val.in && !val.in.includes(o.shippingStatus)) return false;
          if (val.notIn && val.notIn.includes(o.shippingStatus)) return false;
          continue;
        }
        if (key === 'collectedAmount') { if (val === null && o.collectedAmount !== null) return false; continue; }
        if (key === 'changeRequests') { if (val.none && o.openRequest) return false; continue; }
        if (key === 'OR') { if (!(val as Record<string, any>[]).some((alt) => matchesWhere(o, alt))) return false; continue; }
        if (key === 'NOT') { if (matchesWhere(o, val)) return false; continue; }
        throw new Error('the fake does not know the filter: ' + key);
      }
      return true;
    };
    const statementRead = () => {
      state.calls.push('statement.read');
      return {
        id: 'st1', reference: 'JO-ST-1', currencyCode: 'JOD', gapExplanation: null,
        createdAt: new Date('2026-12-06T10:00:00Z'), periodTo: new Date('2026-12-06T00:00:00Z'),
        ...state.statement,
        receipts: state.receipts,
        matches: state.rows,
      };
    };

    const db = {
      courierStatement: {
        findFirst: vi.fn(async () => statementRead()),
        updateMany: vi.fn(async ({ where, data }: { where: Record<string, any>; data: Record<string, any> }) => {
          const st = state.statement;
          if ('approvedAt' in where && where.approvedAt === null && st.approvedAt) return { count: 0 };
          if (where.approvedAt?.not === null && !st.approvedAt) return { count: 0 };
          if ('matchingClosedAt' in where && where.matchingClosedAt === null && st.matchingClosedAt) return { count: 0 };
          if (data.approvedAt) st.approvedAt = data.approvedAt;
          if (data.status) st.status = data.status;
          if (data.matchingClosedAt) st.matchingClosedAt = data.matchingClosedAt;
          state.calls.push('statement.claim');
          return { count: 1 };
        }),
      },
      settlementMatch: {
        findMany: vi.fn(async () => {
          state.calls.push('rows.read');
          return state.rows;
        }),
      },
      walletMovement: {
        findMany: vi.fn(async () => []),
        count: vi.fn(async ({ where }: { where: { statementReceiptId: null | { not: null } } }) =>
          state.movements.filter((m) => (where.statementReceiptId === null ? m.statementReceiptId === null : m.statementReceiptId !== null)).length
        ),
      },
      user: { findMany: vi.fn(async () => [{ id: 'u-follow', name: 'موظف متابعة تجريبي', role: 'FOLLOW_UP_AGENT' }]) },
      // «استلم جزءاً» was pressed AFTER the import: no attempt made before it names anybody.
      deliveryAttempt: { findMany: vi.fn(async () => []) },
      penalty: {
        findMany: vi.fn(async () => state.penalties),
        create: vi.fn(async ({ data }: { data: Record<string, any> }) => {
          const row = { id: `pen-${state.penalties.length + 1}`, ...data };
          state.penalties.push(row);
          return row;
        }),
      },
      order: {
        updateMany: vi.fn(async ({ where, data }: { where: Record<string, any>; data: { settlementStatus?: string } }) => {
          const hit = [...state.orders.values()].filter((o) => matchesWhere(o, where));
          for (const o of hit) if (data.settlementStatus) o.settlementStatus = data.settlementStatus;
          return { count: hit.length };
        }),
        findMany: vi.fn(async ({ where }: { where: Record<string, any> }) =>
          [...state.orders.values()].filter((o) => matchesWhere(o, where)).map((o) => structuredClone(o))
        ),
        update: vi.fn(async ({ where, data }: { where: { id: string }; data: Record<string, any> }) => {
          const o = state.orders.get(where.id)!;
          if (data.collectedAmount !== undefined) o.collectedAmount = data.collectedAmount;
          if (data.shippingStatus) o.shippingStatus = data.shippingStatus;
          if (data.deliveredAt) o.deliveredAt = data.deliveredAt;
          return o;
        }),
      },
      orderActivity: { create: vi.fn(), findMany: vi.fn(async () => []) },
      orderChangeRequest: { findMany: vi.fn(async () => []) },
      customer: { update: vi.fn() },
      $transaction: vi.fn(async (fn: (tx: unknown) => unknown) => {
        const before = {
          statement: { ...state.statement },
          orders: new Map([...state.orders].map(([k, v]) => [k, structuredClone(v)])),
          penalties: state.penalties.map((p) => ({ ...p })),
          movements: [...state.movements],
        };
        try {
          return await fn(db);
        } catch (e) {
          state.statement = before.statement;
          state.orders = before.orders;
          state.penalties = before.penalties;
          state.movements = before.movements;
          throw e;
        }
      }),
    };
    return {
      db, state,
      requireContext: vi.fn(), requirePermission: vi.fn(), logAudit: vi.fn(),
      recordMovement: vi.fn(async (_tx: unknown, a: { statementReceiptId?: string; amount: number }) => {
        state.movements.push({ statementReceiptId: a.statementReceiptId ?? null, amount: a.amount });
        return { id: `mv-${state.movements.length}` };
      }),
      receiptGap: vi.fn(),
      markPayableForOrders: vi.fn(async (..._a: unknown[]) => 0),
      runMatching: vi.fn(async (..._a: unknown[]) => {
        state.calls.push('runMatching');
        return { matched: 0 };
      }),
    };
  });

vi.mock('@/lib/db', () => ({ db }));
vi.mock('@/lib/geo-context', () => ({ requireContext: (...a: unknown[]) => requireContext(...a) }));
vi.mock('@/lib/authorization', () => ({ requirePermission: (...a: unknown[]) => requirePermission(...a), can: () => true }));
vi.mock('@/lib/audit', () => ({ logAudit: (...a: unknown[]) => logAudit(...a) }));
vi.mock('@/lib/notify', () => ({ notify: vi.fn() }));
vi.mock('@/lib/settlement', async (orig) => ({
  ...(await orig<typeof import('@/lib/settlement')>()),
  receiptGap: (...a: unknown[]) => receiptGap(...a),
  runMatching: (...a: unknown[]) => runMatching(...a),
}));
vi.mock('@/lib/wallets', async (orig) => ({
  ...(await orig<typeof import('@/lib/wallets')>()),
  recordMovement: (...a: unknown[]) => recordMovement(...(a as [unknown, { statementReceiptId?: string; amount: number }])),
}));
vi.mock('@/lib/commission', async (orig) => ({
  ...(await orig<typeof import('@/lib/commission')>()),
  markPayableForOrders: (...a: unknown[]) => markPayableForOrders(...a),
}));
vi.mock('@/lib/stock-consumption', () => ({ consumeOrderStock: vi.fn() }));

import { PATCH } from './[id]/route';
import { POST as CLOSE } from './[id]/close/route';

const params = () => ({ params: Promise.resolve({ id: 'st1' }) });
const send = (method: string, body: unknown) =>
  new Request('http://localhost/x', { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
const approve = () => PATCH(send('PATCH', { approve: true }), params());
const close = () => CLOSE(send('POST', {}), params());

/** 3 × 12.000 + 2.500 delivery = 38.500 JOD at the customer's door, on the road at «طابق». */
const order = (id: string, over: Partial<FakeOrder> = {}): FakeOrder => ({
  id, orderNumber: `ORD-${id}`, shippingStatus: 'OUT_FOR_DELIVERY', settlementStatus: 'PENDING_COLLECTION',
  openRequest: false, collectedAmount: null, customerId: `cu-${id}`,
  deliveredAt: null, moderatorId: 'u-mod', confirmedById: 'u-conf',
  totalAmount: 38.5, deliveryFee: 2.5, priceIncludesDelivery: false,
  items: [{ quantity: 3, freeQuantity: 0, unitPrice: 12, discountShare: 0, lineTotal: 36, deliveredQty: null }],
  addOns: [], returnReceipt: null,
  ...over,
});
/** The SAME order after the follow-up recorded «استلم جزءاً» — the customer kept 2 of the 3. */
const partlyDelivered = (id: string) =>
  order(id, {
    shippingStatus: 'PARTIALLY_DELIVERED', deliveredAt: new Date('2026-12-06T11:00:00Z'),
    items: [{ quantity: 3, freeQuantity: 0, unitPrice: 12, discountShare: 0, lineTotal: 36, deliveredQty: 2 }],
  });

/** The row exactly as `runMatching` froze it at «طابق» (expected 36.000), answered «اعتُمد رقم الشركة» after the door. */
const frozenAnswer = (orderId: string, over: Record<string, unknown> = {}) => ({
  id: `m-${orderId}`, orderId, result: 'MISMATCHED',
  resolution: 'ACCEPTED_COURIER', resolutionNote: 'سُلّم جزئياً — الزبون أخذ قطعتين', resolvedById: 'u-decider',
  expectedAmount: 36, expectedFee: 2.5, statementAmount: 24, statementFee: 2.5,
  order: { orderNumber: `ORD-${orderId}`, settlementMatches: [] },
  ...over,
});

const settled = () => [...state.orders.values()].filter((o) => o.settlementStatus === 'SETTLED').map((o) => o.id).sort();

beforeEach(() => {
  vi.clearAllMocks();
  state.statement = { approvedAt: null, matchingClosedAt: null, status: 'MATCHED', fileHash: 'ab'.repeat(32) };
  state.rows = [];
  state.receipts = [{ id: 'r1', walletId: 'w-jod', amount: 24 }];
  state.orders = new Map();
  state.penalties = [];
  state.movements = [];
  state.calls = [];
  requireContext.mockResolvedValue({
    user: { id: 'u-approver', name: 'المحاسب' }, companyId: 'c1', storeId: 's1', country: { id: 'jo', minorUnit: 3, currencyCode: 'JOD' },
  });
  requirePermission.mockResolvedValue({});
  receiptGap.mockResolvedValue({ claimed: 24, received: 24, gap: 0, needsExplanation: false, explained: false, unconvertible: 0 });
});

describe('the approval re-judges a FILE statement, and measures a kept answer on the order as it is now', () => {
  it('a partial recorded on the follow-up screen after «طابق» closes with no shortfall question', async () => {
    state.orders.set('o1', partlyDelivered('o1'));
    state.rows = [frozenAnswer('o1')];

    const res = await approve();
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.code).toBeUndefined();
    // Nobody is asked «من يتحمّل الفرق؟», nobody is charged, nothing is left «على الشركة».
    expect(state.penalties).toEqual([]);
    expect(db.orderActivity.create.mock.calls.map((c) => c[0].data.action)).not.toContain('SHORTFALL_ON_COMPANY');
    // The order is settled at what the customer paid at the door: 24.000 + the 2.500 the courier kept.
    expect(settled()).toEqual(['o1']);
    expect(state.orders.get('o1')!.collectedAmount).toBe(26.5);
    expect(state.movements).toEqual([{ statementReceiptId: 'r1', amount: 24 }]);
  });

  it('a file statement is matched again INSIDE the approval: after the claim, before the rows the close settles are read', async () => {
    state.orders.set('o1', partlyDelivered('o1'));
    state.rows = [frozenAnswer('o1')];
    await approve();

    expect(runMatching).toHaveBeenCalledTimes(1);
    expect(runMatching.mock.calls[0][0]).toBe(db);
    expect(runMatching.mock.calls[0][1]).toMatchObject({ companyId: 'c1', storeId: 's1', statementId: 'st1', minorUnit: 3 });
    const claim = state.calls.indexOf('statement.claim');
    const rematch = state.calls.indexOf('runMatching');
    expect(claim).toBeGreaterThanOrEqual(0);
    expect(rematch).toBeGreaterThan(claim);
    // The read inside the transaction (the second read of the statement, with its rows) comes after the re-match.
    expect(state.calls.lastIndexOf('statement.read')).toBeGreaterThan(rematch);
  });

  it('CONTROL — the parcel still on the road, worth its whole 36.000: the same answer IS a 12.000 question, nobody named it', async () => {
    state.orders.set('o1', order('o1'));
    state.rows = [frozenAnswer('o1')];

    const res = await approve();
    const body = await res.json();

    expect(res.status).toBe(409);
    expect(body.code).toBe('SHORTFALL_UNNAMED');
    expect(body.lines).toEqual([{ matchId: 'm-o1', orderNumber: 'ORD-o1', amount: 12, currencyCode: 'JOD' }]);
    // Rolled back whole: no money, nothing settled.
    expect(state.movements).toEqual([]);
    expect(settled()).toEqual([]);
  });

  it('a kept answer whose order did NOT change is measured exactly as before: the frozen figure and today’s are one', async () => {
    // Expected 36.000 at «طابق» and 36.000 now; the courier paid 35.000 — a 1.000 shortfall, the arithmetic of `shortfallOf`.
    state.orders.set('o1', order('o1'));
    state.rows = [frozenAnswer('o1', { statementAmount: 35 })];

    const res = await approve();
    expect(res.status).toBe(409);
    expect((await res.json()).lines).toEqual([{ matchId: 'm-o1', orderNumber: 'ORD-o1', amount: 1, currencyCode: 'JOD' }]);
  });
});

describe('«إغلاق المطابقة» re-judges a FILE statement the same way', () => {
  it('the matching left open at the approval closes with no shortfall question once the door has spoken', async () => {
    // At the approval a second line is still a question, so the matching stays open and the money alone is posted.
    state.orders.set('o1', partlyDelivered('o1'));
    state.orders.set('o2', order('o2', { shippingStatus: 'DELIVERED', deliveredAt: new Date('2026-12-05T09:00:00Z') }));
    state.rows = [
      frozenAnswer('o1'),
      frozenAnswer('o2', { resolution: null, resolutionNote: null, resolvedById: null, statementAmount: 36 }),
    ];
    state.receipts = [{ id: 'r1', walletId: 'w-jod', amount: 60 }];
    receiptGap.mockResolvedValue({ claimed: 60, received: 60, gap: 0, needsExplanation: false, explained: false, unconvertible: 0 });

    const first = await approve();
    expect(first.status).toBe(200);
    expect((await first.json()).matchingClosed).toBe(false);
    expect(settled()).toEqual([]);

    // The second line is answered; then the close.
    state.rows[1] = { ...state.rows[1], resolution: 'ACCEPTED_COURIER', resolutionNote: 'الزبون دفع كامل المبلغ', resolvedById: 'u-decider' };
    runMatching.mockClear();
    state.calls = [];

    const res = await close();
    expect(res.status).toBe(200);
    expect(runMatching).toHaveBeenCalledTimes(1);
    expect(state.calls.indexOf('runMatching')).toBeGreaterThan(state.calls.indexOf('statement.claim'));
    expect(state.calls.indexOf('rows.read')).toBeGreaterThan(state.calls.indexOf('runMatching'));
    expect(state.penalties).toEqual([]);
    expect(settled()).toEqual(['o1', 'o2']);
    expect(state.orders.get('o1')!.collectedAmount).toBe(26.5);
  });
});

describe('a clean row does not settle a parcel that came back since «طابق»', () => {
  it('received back at the returns desk: the claim does not take it, the approval stops and names it, nothing is written', async () => {
    // `return-receipt.ts` writes RETURNED + NOT_APPLICABLE; the row is the clean one «طابق» wrote while it was on the road.
    state.orders.set('o3', order('o3', { shippingStatus: 'RETURNED', settlementStatus: 'NOT_APPLICABLE', items: [{ quantity: 2, freeQuantity: 0, unitPrice: 12, discountShare: 0, lineTotal: 24, deliveredQty: null }], totalAmount: 26.5 }));
    state.rows = [{
      id: 'm-o3', orderId: 'o3', result: 'MATCHED', resolution: null, resolutionNote: null, resolvedById: null,
      expectedAmount: 24, expectedFee: 2.5, statementAmount: 24, statementFee: 2.5,
      order: { orderNumber: 'ORD-o3', settlementMatches: [] },
    }];

    const res = await approve();
    const body = await res.json();

    expect(res.status).toBe(409);
    expect(body.code).toBe('ORDERS_CHANGED');
    expect(body.orders).toEqual(['ORD-o3']);
    expect(state.orders.get('o3')).toMatchObject({ settlementStatus: 'NOT_APPLICABLE', collectedAmount: null });
    expect(state.movements).toEqual([]);
  });
});

describe('a manual statement', () => {
  it('is matched again inside the approval, once, as it always was — and its kept answer is measured on the order as it is now too', async () => {
    state.statement.fileHash = 'manual:ST-1';
    state.orders.set('o1', partlyDelivered('o1'));
    state.rows = [frozenAnswer('o1')];

    const res = await approve();
    expect(res.status).toBe(200);
    expect(runMatching).toHaveBeenCalledTimes(1);
    expect(state.penalties).toEqual([]);
  });
});
