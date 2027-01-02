import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * ═════════════════════════════════════════════════════════════════
 * DEFINITION OF DONE — S30b · the approval of a courier statement in a country whose money mode is OFF, SHADOW or ON (the REAL door over a recording fake; `stageApproval` is faked, its
 * contract is proved in `statement-erp.test.ts`).
 *
 *  · OFF: no ERP function is called, the audit row has no `erp` key, no poke — the golden `a-clean-approval-writes.golden.json` pins the rest.
 *  · SHADOW: today's approval (one local IN per receipt) AND `stageApproval` once, inside the transaction, then one poke after the commit; a «skipped» answer is written in the audit row.
 *  · ON: NO local wallet movement at all (not even a hand-row read for a wallet), `stageApproval` once; a refusal of it is a 409 with its code and NOTHING is written after (no audit row).
 *  · a SECOND approval is ALREADY_APPROVED, writes no movement and stages nothing.
 *  · a receipt that has no local wallet in a country that is not ON is refused (never dropped, never guessed).
 * ═════════════════════════════════════════════════════════════════
 */

type FakeOrder = {
  id: string; orderNumber: string; shippingStatus: string; settlementStatus: string;
  openRequest: boolean; collectedAmount: number | null; customerId: string;
  deliveredAt: Date | null; moderatorId: string | null; confirmedById: string | null;
};

const { db, requireContext, requirePermission, logAudit, recordMovement, receiptGap, markPayableForOrders, consumeOrderStock, notify, poke, state } =
  vi.hoisted(() => {
    const state = {
      mode: 'OFF' as string,
      noReceipt: false,
      stage: null as null | Record<string, unknown>,
      staged: [] as Record<string, unknown>[],
      approvedStamp: false,
      reads: [] as unknown[],
      orders: new Map<string, FakeOrder>(),
      penalties: [] as Record<string, any>[],
      door: new Map<string, string>(),
      log: [] as { op: string; args: unknown }[],
    };

    const matchesWhere = (o: FakeOrder, w: Record<string, any>): boolean => {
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
    const log = (op: string, args: unknown) => state.log.push({ op, args });

    const db = {
      courierStatement: {
        findFirst: vi.fn(async () => (state.reads.length > 1 ? state.reads.shift() : state.reads[0])),
        // The stamps are not effects of the money or of the orders: they are asserted on their own below.
        updateMany: vi.fn(async ({ where }: { where: Record<string, unknown> }) => {
          if ('approvedAt' in where && where.approvedAt === null) {
            if (state.approvedStamp) return { count: 0 };
            state.approvedStamp = true;
          }
          return { count: 1 };
        }),
      },
      walletMovement: { findMany: vi.fn(async () => []), count: vi.fn(async () => 0) },
      user: {
        findMany: vi.fn(async ({ where }: { where: { id?: { in: string[] } } }) =>
          [{ id: 'u-door', name: 'سارة', role: 'FOLLOW_UP_AGENT' }].filter((u) => !where.id?.in || where.id.in.includes(u.id))
        ),
      },
      deliveryAttempt: {
        findMany: vi.fn(async ({ where }: { where: { orderId: { in: string[] } } }) =>
          where.orderId.in.filter((id) => state.door.has(id)).map((orderId) => ({ orderId, deliveryAgentId: state.door.get(orderId) }))
        ),
      },
      penalty: {
        findMany: vi.fn(async () => state.penalties),
        create: vi.fn(async ({ data }: { data: Record<string, any> }) => {
          log('penalty.create', data);
          const row = { id: `pen-${state.penalties.length + 1}`, ...data };
          state.penalties.push(row);
          return row;
        }),
      },
      order: {
        updateMany: vi.fn(async ({ where, data }: { where: Record<string, any>; data: { settlementStatus?: string } }) => {
          const hit = [...state.orders.values()].filter((o) => matchesWhere(o, where));
          for (const o of hit) if (data.settlementStatus) o.settlementStatus = data.settlementStatus;
          log('order.updateMany', { where, data, took: hit.map((o) => o.id) });
          return { count: hit.length };
        }),
        findMany: vi.fn(async ({ where }: { where: Record<string, any> }) =>
          [...state.orders.values()].filter((o) => matchesWhere(o, where))
        ),
        update: vi.fn(async ({ where, data }: { where: { id: string }; data: Record<string, any> }) => {
          log('order.update', { where, data });
          const o = state.orders.get(where.id)!;
          if (data.collectedAmount !== undefined) o.collectedAmount = data.collectedAmount;
          if (data.shippingStatus) o.shippingStatus = data.shippingStatus;
          return o;
        }),
      },
      orderActivity: { create: vi.fn(async ({ data }: { data: Record<string, any> }) => log('orderActivity.create', data)) },
      customer: { update: vi.fn(async (args: unknown) => log('customer.update', args)) },
      $transaction: vi.fn(async (fn: (tx: unknown) => unknown) => fn(db)),
    };
    return {
      db, state,
      requireContext: vi.fn(), requirePermission: vi.fn(),
      logAudit: vi.fn(async (a: unknown) => log('logAudit', a)),
      recordMovement: vi.fn(async (_tx: unknown, a: unknown) => { log('recordMovement', a); return { id: 'mv' }; }),
      receiptGap: vi.fn(),
      markPayableForOrders: vi.fn(async (_tx: unknown, companyId: string, ids: string[]) => { log('markPayableForOrders', { companyId, ids }); return 0; }),
      consumeOrderStock: vi.fn(async (_tx: unknown, a: unknown) => log('consumeOrderStock', a)),
      notify: vi.fn((a: unknown) => log('notify', a)),
      poke: vi.fn(async (..._a: unknown[]) => 0),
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
  markPayableForOrders: (...a: unknown[]) => markPayableForOrders(...(a as [unknown, string, string[]])),
}));
vi.mock('@/lib/stock-consumption', () => ({ consumeOrderStock: (...a: unknown[]) => consumeOrderStock(...(a as [unknown, unknown])) }));

vi.mock('@/lib/erp/money-mode', () => ({ moneyModeOf: async () => state.mode }));
// 2/1/2027: «اعتماد الكشف بلا إيصال» — the company's switch AND the link AND a SHADOW/ON country, as one answer (proved in `approval-without-receipt.test.ts`).
vi.mock('@/lib/erp/approval-without-receipt', () => ({ receiptsOptional: async () => state.noReceipt && state.mode !== 'OFF' }));
vi.mock('@/lib/erp/outbox', () => ({ pokeErp: (...a: unknown[]) => poke(...a), recordErpEvent: vi.fn() }));
vi.mock('@/lib/statement-erp', () => ({
  announceStatementMoney: vi.fn(async () => undefined),
  stageApproval: vi.fn(async (_tx: unknown, p: Record<string, unknown>) => {
    state.staged.push(p);
    return state.stage ?? { ok: true, told: 'MATCHED_AND_APPROVED' };
  }),
}));

import { PATCH } from './[id]/route';

const ID = '88888888-8888-4888-8888-888888888888';
const approve = () =>
  PATCH(new Request('http://localhost/x', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ approve: true }) }), { params: Promise.resolve({ id: ID }) });

const order = (id: string): FakeOrder => ({
  id, orderNumber: `ORD-${id}`, shippingStatus: 'SHIPPED', settlementStatus: 'PENDING_COLLECTION', openRequest: false, collectedAmount: null,
  customerId: `cu-${id}`, deliveredAt: null, moderatorId: 'u-mod', confirmedById: 'u-conf',
});
const clean = (id: string, orderId: string) => ({
  id, orderId, result: 'MATCHED', resolution: null, resolutionNote: null, resolvedById: null, expectedAmount: 20, expectedFee: 5, statementAmount: 20, statementFee: 5,
  order: { orderNumber: `ORD-${orderId}`, settlementMatches: [] },
});
const statement = (receipts: Record<string, unknown>[], over: Record<string, unknown> = {}) => ({
  id: ID, status: 'MATCHED', reference: 'ST-1', currencyCode: 'JOD', gapExplanation: null, approvedAt: null, matchingClosedAt: null,
  createdAt: new Date('2026-12-14T10:00:00Z'), periodTo: new Date('2026-12-14T00:00:00Z'), fileHash: 'ab'.repeat(32), receipts, matches: [clean('m1', 'o1')], ...over,
});
const local = { id: 'r1', walletId: 'w1', erpWalletId: null, amount: 20, currencyCode: 'JOD', receivedAt: new Date('2026-12-14T09:00:00Z') };
const erpOnly = { id: 'r1', walletId: null, erpWalletId: 'erpw-1', amount: 20, currencyCode: 'JOD', receivedAt: new Date('2026-12-14T09:00:00Z') };
const both = { ...local, erpWalletId: 'erpw-1' };
const auditOf = () => (logAudit.mock.calls.map((c) => c[0]) as Record<string, any>[]).find((a) => a.action === 'STATEMENT_APPROVED');

beforeEach(() => {
  vi.clearAllMocks();
  state.mode = 'OFF';
  state.noReceipt = false;
  state.stage = null;
  state.staged = [];
  state.approvedStamp = false;
  state.orders = new Map([['o1', order('o1')]]);
  state.penalties = [];
  state.door = new Map();
  state.log = [];
  requireContext.mockResolvedValue({ user: { id: 'u-approver', name: 'المحاسب' }, companyId: 'c1', storeId: 's1', country: { id: 'k1', minorUnit: 3, currencyCode: 'JOD', timezone: 'Asia/Amman' } });
  requirePermission.mockResolvedValue({});
  receiptGap.mockResolvedValue({ claimed: 20, received: 20, gap: 0, needsExplanation: false, explained: false, unconvertible: 0 });
});

describe('OFF', () => {
  it('calls no ERP function, writes the local IN, and the audit row has no `erp` key', async () => {
    state.reads = [statement([local])];
    const res = await approve();
    expect(res.status).toBe(200);
    expect(state.staged).toEqual([]);
    expect(poke).not.toHaveBeenCalled();
    expect(recordMovement).toHaveBeenCalledTimes(1);
    expect(auditOf()?.newData).not.toHaveProperty('erp');
  });
});

describe('SHADOW — today\'s approval AND the event', () => {
  beforeEach(() => { state.mode = 'SHADOW'; });

  it('writes the local IN of each receipt and stages the fact once, in the transaction, then pokes', async () => {
    state.reads = [statement([both])];
    const res = await approve();
    expect(res.status).toBe(200);
    expect(recordMovement).toHaveBeenCalledTimes(1);
    expect(recordMovement.mock.calls[0][1]).toMatchObject({ walletId: 'w1', direction: 'IN', amount: 20, statementReceiptId: 'r1' });
    expect(state.staged).toHaveLength(1);
    expect(state.staged[0]).toMatchObject({ mode: 'SHADOW', companyId: 'c1', statementId: ID, timezone: 'Asia/Amman', minorUnit: 3, gap: 0, explained: false });
    expect((state.staged[0].receipts as unknown[]).length).toBe(1);
    expect(auditOf()?.newData.erp).toEqual({ told: 'MATCHED_AND_APPROVED' });
    expect(poke).toHaveBeenCalledTimes(1);
  });

  it('a fact that could not be told does not stop the approval: the local IN is written, the reason is in the audit row, no poke', async () => {
    state.reads = [statement([local])];
    state.stage = { ok: true, told: 'SKIPPED', reason: 'RECEIPT_WITHOUT_ERP_WALLET' };
    const res = await approve();
    expect(res.status).toBe(200);
    expect(recordMovement).toHaveBeenCalledTimes(1);
    expect(auditOf()?.newData.erp).toEqual({ told: 'SKIPPED', reason: 'RECEIPT_WITHOUT_ERP_WALLET' });
    expect(poke).not.toHaveBeenCalled();
  });
});

describe('ON — the ERP wallet is the only wallet', () => {
  beforeEach(() => { state.mode = 'ON'; });

  it('writes NO local wallet movement, stages the fact once, and pokes after the commit', async () => {
    state.reads = [statement([erpOnly])];
    const res = await approve();
    expect(res.status).toBe(200);
    expect(recordMovement).not.toHaveBeenCalled();
    expect(state.staged).toHaveLength(1);
    expect(state.staged[0]).toMatchObject({ mode: 'ON', receipts: [expect.objectContaining({ id: 'r1', erpWalletId: 'erpw-1' })] });
    expect(auditOf()?.newData).toMatchObject({ receipts: 1, erp: { told: 'MATCHED_AND_APPROVED' } });
    expect(poke).toHaveBeenCalledTimes(1);
    // the matching still closes with the money: the orders are settled exactly as ever (only the wallet differs)
    expect([...state.orders.values()].map((o) => o.settlementStatus)).toEqual(['SETTLED']);
  });

  it('a receipt typed in SHADOW (both wallets) is still no local movement in ON', async () => {
    state.reads = [statement([both])];
    await approve();
    expect(recordMovement).not.toHaveBeenCalled();
  });

  for (const code of ['ERP_STATEMENT_NOT_MATCHED', 'ERP_RECEIPT_WITHOUT_WALLET', 'ERP_LINK_OFF', 'ERP_RECEIPT_WALLET_NOT_USABLE'] as const) {
    it(`${code}: the approval is refused with its code and writes no audit row, no poke and no local movement`, async () => {
      state.reads = [statement([erpOnly])];
      state.stage = { ok: false, code };
      const res = await approve();
      expect(res.status).toBe(409);
      expect(((await res.json()) as { code: string }).code).toBe(code);
      expect(logAudit).not.toHaveBeenCalled();
      expect(poke).not.toHaveBeenCalled();
      expect(recordMovement).not.toHaveBeenCalled();
    });
  }

  it('a SECOND approval is ALREADY_APPROVED: no movement, nothing staged, no poke (the claim is taken once)', async () => {
    state.reads = [statement([erpOnly])];
    expect((await approve()).status).toBe(200);
    state.reads = [statement([erpOnly], { status: 'APPROVED', approvedAt: new Date('2026-12-14T10:00:00Z') })];
    const again = await approve();
    expect(again.status).toBe(409);
    expect(((await again.json()) as { code: string }).code).toBe('ALREADY_APPROVED');
    expect(state.staged).toHaveLength(1);
    expect(poke).toHaveBeenCalledTimes(1);
    expect(recordMovement).not.toHaveBeenCalled();
  });

  it('a second press that races past the first read still loses the claim and stages nothing more', async () => {
    state.reads = [statement([erpOnly])];
    await approve();
    state.reads = [statement([erpOnly])]; // the same stale read: both presses saw it unapproved
    const again = await approve();
    expect(again.status).toBe(409);
    expect(((await again.json()) as { code: string }).code).toBe('ALREADY_APPROVED');
    expect(state.staged).toHaveLength(1);
  });
});

describe('a receipt with no local wallet outside an ON country', () => {
  for (const mode of ['OFF', 'SHADOW']) {
    it(`${mode}: refused (RECEIPT_HAS_NO_LOCAL_WALLET), no movement, no audit row`, async () => {
      state.mode = mode;
      state.reads = [statement([erpOnly])];
      const res = await approve();
      expect(res.status).toBe(409);
      expect(((await res.json()) as { code: string }).code).toBe('RECEIPT_HAS_NO_LOCAL_WALLET');
      expect(recordMovement).not.toHaveBeenCalled();
      expect(logAudit).not.toHaveBeenCalled();
    });
  }
});

// ═══ «اعتماد الكشف بلا إيصال» (the owner's order of 2/1/2027 — one money screen, in the ERP) ═══
// Approved WITHOUT a receipt and without a wallet: the fact is staged ONCE (its `receipt: "pending"` is built by `stageApproval`, proved in `statement-erp.test.ts`), no local
// wallet movement is written, a retry stages nothing, and with the switch OFF — or a receipt typed — the door is today's.
describe('approved with no receipt', () => {
  const noReceiptGap = { claimed: 20, received: 0, gap: 20, needsExplanation: true, explained: false, unconvertible: 0 };
  for (const mode of ['SHADOW', 'ON']) {
    describe(mode, () => {
      beforeEach(() => { state.mode = mode; state.noReceipt = true; receiptGap.mockResolvedValue(noReceiptGap); });

      it('the switch on: it is approved with no receipt and no explanation of the gap — exactly ONE fact staged, no local wallet movement, one poke after the commit', async () => {
        state.reads = [statement([])];
        const res = await approve();
        expect(res.status).toBe(200);
        expect(state.staged).toHaveLength(1);
        expect(state.staged[0]).toMatchObject({ mode, companyId: 'c1', statementId: ID, receipts: [] });
        expect(recordMovement).not.toHaveBeenCalled();
        expect(poke).toHaveBeenCalledTimes(1);
        expect(auditOf()?.newData).toMatchObject({ receipts: 0, erp: { told: 'MATCHED_AND_APPROVED' } });
        // the matching still closes with the approval: the orders are settled as ever
        expect([...state.orders.values()].map((o) => o.settlementStatus)).toEqual(['SETTLED']);
      });

      it('a RETRY is ALREADY_APPROVED: nothing more is staged, no movement, no second poke', async () => {
        state.reads = [statement([])];
        expect((await approve()).status).toBe(200);
        state.reads = [statement([], { status: 'APPROVED', approvedAt: new Date('2026-12-14T10:00:00Z') })];
        const again = await approve();
        expect(again.status).toBe(409);
        expect(((await again.json()) as { code: string }).code).toBe('ALREADY_APPROVED');
        expect(state.staged).toHaveLength(1);
        expect(poke).toHaveBeenCalledTimes(1);
        expect(recordMovement).not.toHaveBeenCalled();
      });

      it('the matching gate still holds: a statement nobody matched is refused (MATCHING_REQUIRED), nothing staged', async () => {
        state.reads = [statement([], { matches: [] })];
        const res = await approve();
        expect(res.status).toBe(409);
        expect(((await res.json()) as { code: string }).code).toBe('MATCHING_REQUIRED');
        expect(state.staged).toEqual([]);
      });
    });
  }

  it('the switch OFF (today\'s way): no receipt is still refused — NO_RECEIPTS — and nothing is staged or written', async () => {
    state.mode = 'SHADOW';
    state.noReceipt = false;
    receiptGap.mockResolvedValue({ claimed: 20, received: 0, gap: 20, needsExplanation: true, explained: false, unconvertible: 0 });
    state.reads = [statement([])];
    const res = await approve();
    expect(res.status).toBe(409);
    expect(((await res.json()) as { code: string }).code).toBe('NO_RECEIPTS');
    expect(state.staged).toEqual([]);
    expect(recordMovement).not.toHaveBeenCalled();
    expect(logAudit).not.toHaveBeenCalled();
  });

  it('a country whose money mode is OFF is today\'s too, whatever the switch says: NO_RECEIPTS', async () => {
    state.mode = 'OFF';
    state.noReceipt = true;
    state.reads = [statement([])];
    const res = await approve();
    expect(res.status).toBe(409);
    expect(((await res.json()) as { code: string }).code).toBe('NO_RECEIPTS');
    expect(state.staged).toEqual([]);
  });

  it('with a receipt typed the switch changes nothing: SHADOW still writes the local IN and the gap gate is still asked', async () => {
    state.mode = 'SHADOW';
    state.noReceipt = true;
    state.reads = [statement([both])];
    expect((await approve()).status).toBe(200);
    expect(recordMovement).toHaveBeenCalledTimes(1);
    state.reads = [statement([both], { status: 'MATCHED', approvedAt: null })];
    state.approvedStamp = false;
    receiptGap.mockResolvedValue({ claimed: 20, received: 15, gap: 5, needsExplanation: true, explained: false, unconvertible: 0 });
    const refused = await approve();
    expect(refused.status).toBe(409);
    expect(((await refused.json()) as { code: string }).code).toBe('GAP_REQUIRES_EXPLANATION');
  });
});
