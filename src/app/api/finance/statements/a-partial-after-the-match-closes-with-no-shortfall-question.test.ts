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
  trackingNumber: string | null; deliveryProviderId: string | null; merchantRef: string | null; shippedAt: Date | null; labelPrintedAt: Date | null;
};
type StatementLine = { id: string; statementId: string; barcode: string | null; merchantRef: string | null; amount: number; fee: number | null; status: string | null; createdAt: Date };
type Stamp = Date | null;

/** The follow-up employee the approver may name (the door's ids are uuids). */
const FOLLOWER = '22222222-2222-4222-8222-222222222222';
const M1 = '11111111-1111-4111-8111-111111111111';

const { db, requireContext, requirePermission, logAudit, recordMovement, receiptGap, markPayableForOrders, runMatching, state, real } =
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
      /** The courier's lines — read only when the REAL matcher runs (`real.on`). */
      lines: [] as StatementLine[],
    };
    /** The real `runMatching`, put here by the mock of '@/lib/settlement'; `on` makes the spy call it. */
    const real = { on: false, runMatching: null as null | ((...a: unknown[]) => Promise<unknown>) };
    let seq = 0;

    const matchesWhere = (o: FakeOrder, w: Record<string, any>): boolean => {
      for (const [key, val] of Object.entries(w)) {
        if (key === 'companyId' || key === 'storeId') continue;
        if (key === 'id') { if (!val.in.includes(o.id)) return false; continue; }
        if (key === 'settlementStatus') { if (val.not !== undefined && o.settlementStatus === val.not) return false; continue; }
        if (key === 'shippingStatus') {
          if (typeof val === 'string') { if (o.shippingStatus !== val) return false; continue; }
          if (val.in && !val.in.includes(o.shippingStatus)) return false;
          if (val.notIn && val.notIn.includes(o.shippingStatus)) return false;
          continue;
        }
        // The matcher's one read per pass: the barcode within the courier, our reference among the parcels that left.
        if (key === 'deliveryProviderId') { if (o.deliveryProviderId !== val) return false; continue; }
        if (key === 'trackingNumber' || key === 'merchantRef') {
          const have = (o as Record<string, any>)[key];
          if (typeof val === 'string' ? have !== val : !val.in.includes(have)) return false;
          continue;
        }
        // The sweep's period (the matcher as «طابق» runs it).
        if (key === 'deliveredAt') {
          const at = o.deliveredAt?.getTime();
          if (at === undefined || (val.gte && at < val.gte.getTime()) || (val.lte && at > val.lte.getTime())) return false;
          continue;
        }
        if (key === 'shippedAt' || key === 'labelPrintedAt') { if (val.not === null && (o as Record<string, any>)[key] === null) return false; continue; }
        if (key === 'collectedAmount') { if (val === null && o.collectedAmount !== null) return false; continue; }
        if (key === 'changeRequests') { if (val.none && o.openRequest) return false; continue; }
        if (key === 'OR') { if (!(val as Record<string, any>[]).some((alt) => matchesWhere(o, alt))) return false; continue; }
        if (key === 'NOT') { if (matchesWhere(o, val)) return false; continue; }
        throw new Error('the fake does not know the filter: ' + key);
      }
      return true;
    };
    /** The subset of a match-row filter the matcher and the routes use, over one plain row of THIS statement. */
    const rowMatches = (r: Record<string, any>, w: Record<string, any>): boolean =>
      Object.entries(w).every(([key, val]) => {
        if (key === 'companyId' || key === 'statement') return true;
        if (key === 'OR') return (val as Record<string, any>[]).some((alt) => rowMatches(r, alt));
        if (key === 'AND') return (val as Record<string, any>[]).every((alt) => rowMatches(r, alt));
        const have = r[key] ?? null;
        if (val === null || typeof val !== 'object') return have === val;
        if ('in' in val) return val.in.includes(have);
        if ('not' in val) return have !== val.not;
        throw new Error('the fake does not know the row filter: ' + key);
      });
    const statementRead = () => {
      state.calls.push('statement.read');
      return {
        id: 'st1', reference: 'JO-ST-1', currencyCode: 'JOD', gapExplanation: null, deliveryProviderId: 'dp1', periodFrom: null,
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
        findMany: vi.fn(async ({ where }: { where?: Record<string, any> } = {}) => {
          state.calls.push('rows.read');
          return state.rows.filter((r) => rowMatches({ statementId: 'st1', ...r }, where ?? {}));
        }),
        deleteMany: vi.fn(async ({ where }: { where: Record<string, any> }) => {
          const gone = state.rows.filter((r) => rowMatches({ statementId: 'st1', ...r }, where));
          state.rows = state.rows.filter((r) => !gone.includes(r));
          return { count: gone.length };
        }),
        create: vi.fn(async ({ data }: { data: Record<string, any> }) => {
          const row = { id: `m-new-${++seq}`, resolution: null, resolutionNote: null, resolvedById: null, appliedAt: null, ...data };
          state.rows.push(row);
          return row;
        }),
      },
      statementLine: { findMany: vi.fn(async () => state.lines) },
      walletMovement: {
        findMany: vi.fn(async () => []),
        count: vi.fn(async ({ where }: { where: { statementReceiptId: null | { not: null } } }) =>
          state.movements.filter((m) => (where.statementReceiptId === null ? m.statementReceiptId === null : m.statementReceiptId !== null)).length
        ),
      },
      user: { findMany: vi.fn(async () => [{ id: FOLLOWER, name: 'موظف متابعة تجريبي', role: 'FOLLOW_UP_AGENT' }]) },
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
        // The per-line read of the matcher as «طابق» runs it (the carry-out reads once per pass, above).
        findFirst: vi.fn(async ({ where }: { where: Record<string, any> }) => {
          const o = [...state.orders.values()].find((x) => matchesWhere(x, where));
          return o ? structuredClone(o) : null;
        }),
        update: vi.fn(async ({ where, data }: { where: { id: string }; data: Record<string, any> }) => {
          const o = state.orders.get(where.id)!;
          if (data.collectedAmount !== undefined) o.collectedAmount = data.collectedAmount;
          if (data.shippingStatus) o.shippingStatus = data.shippingStatus;
          if (data.deliveredAt) o.deliveredAt = data.deliveredAt;
          return o;
        }),
      },
      orderActivity: { create: vi.fn(), createMany: vi.fn(async ({ data }: { data: unknown[] }) => ({ count: data.length })), findMany: vi.fn(async () => []) },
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
      runMatching: vi.fn(async (...a: unknown[]) => {
        state.calls.push('runMatching');
        return real.on ? real.runMatching!(...a) : { matched: 0 };
      }),
      real,
    };
  });

vi.mock('@/lib/db', () => ({ db }));
vi.mock('@/lib/geo-context', () => ({ requireContext: (...a: unknown[]) => requireContext(...a) }));
vi.mock('@/lib/authorization', () => ({ requirePermission: (...a: unknown[]) => requirePermission(...a), can: () => true }));
vi.mock('@/lib/audit', () => ({ logAudit: (...a: unknown[]) => logAudit(...a) }));
vi.mock('@/lib/notify', () => ({ notify: vi.fn() }));
vi.mock('@/lib/settlement', async (orig) => {
  const actual = await orig<typeof import('@/lib/settlement')>();
  real.runMatching = actual.runMatching as never;
  return {
    ...actual,
    receiptGap: (...a: unknown[]) => receiptGap(...a),
    runMatching: (...a: unknown[]) => runMatching(...a),
  };
});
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
  trackingNumber: `BC-${id}`, deliveryProviderId: 'dp1', merchantRef: null, shippedAt: new Date('2026-12-05T08:00:00Z'), labelPrintedAt: null,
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
  state.lines = [];
  real.on = false;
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

describe('a manual statement — unchanged: its kept answer keeps its row’s own figure', () => {
  it('is matched again inside the approval, once, as it always was — and the frozen 12.000 is still asked about, as on main', async () => {
    state.statement.fileHash = 'manual:ST-1';
    state.orders.set('o1', partlyDelivered('o1'));
    state.rows = [frozenAnswer('o1')];

    const res = await approve();
    const body = await res.json();

    expect(runMatching).toHaveBeenCalledTimes(1);
    // The row's own figure: 36.000 + 2.500 against 24.000 + 2.500 — the question main asked, the same lines, nothing written.
    expect(res.status).toBe(409);
    expect(body.code).toBe('SHORTFALL_UNNAMED');
    expect(body.lines).toEqual([{ matchId: 'm-o1', orderNumber: 'ORD-o1', amount: 12, currencyCode: 'JOD' }]);
    expect(settled()).toEqual([]);
    // And the shortfall's read of the order asks for no money: the order is not measured again.
    const shortfallRead = db.order.findMany.mock.calls.map((c) => c[0] as { select?: Record<string, unknown> }).find((a) => a.select?.activities);
    expect(shortfallRead?.select).not.toHaveProperty('items');
  });
});

describe('a kept answer is never charged MORE than the row the approver was shown', () => {
  /** The same parcel, grown after «طابق»: a fourth piece was added — 4 × 12.000 + 2.500 = 50.500, still on the road. */
  const grown = (id: string) =>
    order(id, { totalAmount: 50.5, items: [{ quantity: 4, freeQuantity: 0, unitPrice: 12, discountShare: 0, lineTotal: 48, deliveredQty: null }] });

  it('the order is worth 48.000 now and the courier paid 24.000: the charge stays the 12.000 of the row, and both figures are written', async () => {
    state.orders.set('o1', grown('o1'));
    state.rows = [frozenAnswer('o1', { id: M1 })];

    const asked = await approve();
    expect(asked.status).toBe(409);
    expect((await asked.json()).lines).toEqual([{ matchId: M1, orderNumber: 'ORD-o1', amount: 12, currencyCode: 'JOD' }]);

    const res = await PATCH(send('PATCH', { approve: true, shortfallPeople: { [M1]: FOLLOWER } }), params());
    expect(res.status).toBe(200);
    expect(state.penalties).toEqual([expect.objectContaining({ userId: FOLLOWER, amount: 12, settlementMatchId: M1, status: 'PROPOSED' })]);
    const proposed = db.orderActivity.create.mock.calls.map((c) => c[0].data).find((d) => d.action === 'SHORTFALL_PROPOSED');
    expect(JSON.parse(proposed.metadata)).toEqual({
      statement: 'JO-ST-1', amount: 12, currency: 'JOD', employee: FOLLOWER, shortfallAtMatch: 12, shortfallNow: 24,
    });
  });

  it('an order that did not change writes exactly the metadata it always wrote (no second figure)', async () => {
    state.orders.set('o1', order('o1'));
    state.rows = [frozenAnswer('o1', { id: M1, statementAmount: 35 })];
    const res = await PATCH(send('PATCH', { approve: true, shortfallPeople: { [M1]: FOLLOWER } }), params());
    expect(res.status).toBe(200);
    const proposed = db.orderActivity.create.mock.calls.map((c) => c[0].data).find((d) => d.action === 'SHORTFALL_PROPOSED');
    expect(JSON.parse(proposed.metadata)).toEqual({ statement: 'JO-ST-1', amount: 1, currency: 'JOD', employee: FOLLOWER });
  });

  it('the shortfall reads the order of THIS store only', async () => {
    state.orders.set('o1', partlyDelivered('o1'));
    state.rows = [frozenAnswer('o1')];
    await approve();
    const shortfallRead = db.order.findMany.mock.calls.map((c) => c[0] as { where: Record<string, unknown>; select?: Record<string, unknown> }).find((a) => a.select?.activities);
    expect(shortfallRead?.where).toMatchObject({ companyId: 'c1', storeId: 's1' });
  });
});

describe('the REAL matcher inside the approval: a clean line of a parcel coming back still closes', () => {
  const lineOf = (id: string, barcode: string, amount: number, fee: number | null = null): StatementLine => ({
    id, statementId: 'st1', barcode, merchantRef: null, amount, fee, status: null, createdAt: new Date('2026-12-06T09:00:00Z'),
  });
  /** The row «طابق» wrote while the parcel was still on the road: 36.000 expected, the company wrote what it wrote. */
  const atTheMatch = (orderId: string, lineId: string, statementAmount: number) => ({
    id: `m-${orderId}`, statementId: 'st1', statementLineId: lineId, orderId, result: 'MISMATCHED', matchedBy: 'BARCODE',
    resolution: null, resolutionNote: null, resolvedById: null, appliedAt: null,
    expectedAmount: 36, expectedFee: 2.5, statementAmount, statementFee: null,
  });
  /** A parcel delivered whole, its line clean — so the statement has money to approve. */
  const deliveredWhole = () => {
    state.orders.set('o5', order('o5', { shippingStatus: 'DELIVERED', deliveredAt: new Date('2026-12-05T09:00:00Z') }));
    return { line: lineOf('l5', 'BC-o5', 36, 2.5), row: { ...atTheMatch('o5', 'l5', 36), result: 'MATCHED', statementFee: 2.5 } };
  };

  beforeEach(() => {
    real.on = true;
    state.receipts = [{ id: 'r1', walletId: 'w-jod', amount: 36 }];
    receiptGap.mockResolvedValue({ claimed: 36, received: 36, gap: 0, needsExplanation: false, explained: false, unconvertible: 0 });
  });

  it('a line of 0 for a parcel the returns desk received back since «طابق»: re-judged MATCHED, and the approval closes the matching', async () => {
    const whole = deliveredWhole();
    state.orders.set('o4', order('o4', { shippingStatus: 'RETURNED', settlementStatus: 'NOT_APPLICABLE' }));
    state.lines = [lineOf('l4', 'BC-o4', 0), whole.line];
    state.rows = [atTheMatch('o4', 'l4', 0), whole.row];

    const res = await approve();
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.matchingClosed).toBe(true);
    // The row the approval settled is the one it rebuilt: 0 expected for a parcel that came back, 0 written.
    expect(state.rows.find((r) => r.orderId === 'o4')).toMatchObject({ result: 'MATCHED', expectedAmount: 0, statementAmount: 0 });
    expect(settled()).toEqual(['o4', 'o5']);
    // The order's story says its line came out otherwise than on the matching card — codes only.
    expect(db.orderActivity.createMany).toHaveBeenCalledTimes(1);
    expect(db.orderActivity.createMany.mock.calls[0][0].data).toEqual([
      { companyId: 'c1', orderId: 'o4', userId: 'u-approver', action: 'SETTLEMENT_ROW_REJUDGED', metadata: JSON.stringify({ from: 'MISMATCHED', to: 'MATCHED' }) },
    ]);
  });

  it('a line of the company’s return fee (−1.500) for a parcel received back with that fee: re-judged MATCHED, and it closes', async () => {
    const whole = deliveredWhole();
    state.orders.set('o4', order('o4', { shippingStatus: 'RETURNED', settlementStatus: 'NOT_APPLICABLE', returnReceipt: { courierFeeAmount: 1.5 } }));
    state.lines = [lineOf('l4', 'BC-o4', -1.5), whole.line];
    state.rows = [atTheMatch('o4', 'l4', -1.5), whole.row];
    state.receipts = [{ id: 'r1', walletId: 'w-jod', amount: 34.5 }];
    receiptGap.mockResolvedValue({ claimed: 34.5, received: 34.5, gap: 0, needsExplanation: false, explained: false, unconvertible: 0 });

    const res = await approve();
    expect(res.status).toBe(200);
    expect((await res.json()).matchingClosed).toBe(true);
    expect(state.rows.find((r) => r.orderId === 'o4')).toMatchObject({ result: 'MATCHED', expectedAmount: -1.5, statementAmount: -1.5 });
    expect(settled()).toEqual(['o4', 'o5']);
  });

  it('CONTROL — a line of MONEY for the same parcel received back is not settled: the re-match makes it a question again', async () => {
    const whole = deliveredWhole();
    state.orders.set('o4', order('o4', { shippingStatus: 'RETURNED', settlementStatus: 'NOT_APPLICABLE' }));
    state.lines = [lineOf('l4', 'BC-o4', 36, 2.5), whole.line];
    state.rows = [{ ...atTheMatch('o4', 'l4', 36), result: 'MATCHED', statementFee: 2.5 }, whole.row];
    state.receipts = [{ id: 'r1', walletId: 'w-jod', amount: 72 }];
    receiptGap.mockResolvedValue({ claimed: 72, received: 72, gap: 0, needsExplanation: false, explained: false, unconvertible: 0 });

    const res = await approve();
    expect(res.status).toBe(200);
    // The money is posted; the matching stays open on the line that is now a question, and the parcel on our shelf is not settled.
    expect((await res.json()).matchingClosed).toBe(false);
    expect(state.rows.find((r) => r.orderId === 'o4')).toMatchObject({ result: 'MISMATCHED', expectedAmount: 0 });
    expect(state.orders.get('o4')).toMatchObject({ settlementStatus: 'NOT_APPLICABLE', collectedAmount: null });
    expect(db.orderActivity.createMany.mock.calls[0][0].data).toEqual([
      expect.objectContaining({ orderId: 'o4', action: 'SETTLEMENT_ROW_REJUDGED', metadata: JSON.stringify({ from: 'MATCHED', to: 'MISMATCHED' }) }),
    ]);
  });

  it('inside the approval the matcher reads the lines’ orders in one query per pass and does not sweep', async () => {
    const whole = deliveredWhole();
    state.orders.set('o4', order('o4', { shippingStatus: 'RETURNED', settlementStatus: 'NOT_APPLICABLE' }));
    state.lines = [lineOf('l4', 'BC-o4', 0), whole.line];
    state.rows = [atTheMatch('o4', 'l4', 0), whole.row];
    await approve();

    const reads = db.order.findMany.mock.calls.map((c) => c[0] as { where: Record<string, any> });
    expect(reads.filter((a) => a.where.trackingNumber)).toEqual([expect.objectContaining({ where: expect.objectContaining({ trackingNumber: { in: ['BC-o4', 'BC-o5'] } }) })]);
    // No sweep: no read of the courier's delivered orders of the period, and the matcher's delete left the sweep's rows alone.
    expect(reads.some((a) => JSON.stringify(a.where.shippingStatus) === JSON.stringify({ in: ['DELIVERED', 'PARTIALLY_DELIVERED'] }))).toBe(false);
    expect(db.settlementMatch.deleteMany.mock.calls[0][0].where).toMatchObject({ statementLineId: { not: null }, appliedAt: null });
  });
});
