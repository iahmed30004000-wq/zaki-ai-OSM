import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * ═══════════════════════════════════════════════════════════════════════════
 * DEFINITION OF DONE — THE COMPANY'S MINUS ON A RETURNED PARCEL IS ITS RETURN FEE (the owner, 13/12, matching fix 2 of four)
 *
 *  What must work
 *   1. A parcel we hold as RETURNED / RETURN_REQUESTED whose company line is BELOW zero («−3.00», the return fee it deducted) may be
 *      answered «اعتُمد رقم الشركة». A line of zero is accepted as it was; a line ABOVE zero keeps today's refusal (WHY.amountOnReturn).
 *   2. Accepting it records the figure as the order's RETURN FEE through the path a returned order already has —
 *      `ReturnReceipt.courierFeeAmount` (read by `expectedAmountFor` as −fee). It writes NO `collectedAmount`, changes NO status
 *      (the order stays returned), moves NO money and proposes NO «فرق تحصيل».
 *   3. No receipt yet → the close writes nothing on a receipt; the returns desk, when it makes the receipt, takes the same figure.
 *   4. «صلّح الطلب» is not offered for a negative line (it is not «a delivery»); it is still offered for a positive one.
 *
 *  Money — BEFORE: a returned order's line of −3.00 could only be parked, and the fee on the order stayed what the table said (or 0).
 *          AFTER:  accepting it settles the order at ZERO collected with a return fee of 3.00 — the receipt's fee is the company's.
 *  Edge cases: positive / zero / null line · a parcel on the road with a negative line (unchanged) · a receipt already holding the same
 *  fee (no second write) · another fee on the receipt (the company's figure wins, and the old one is on the timeline).
 *  Blockers: none of the fixed ones — no migration, no new money path, no wallet, no order creation.
 * ═══════════════════════════════════════════════════════════════════════════
 */

const { consumeOrderStock, markPayableForOrders, primeShadowOrders, proposeShortfalls } = vi.hoisted(() => ({
  consumeOrderStock: vi.fn(async () => undefined),
  markPayableForOrders: vi.fn(async () => undefined),
  primeShadowOrders: vi.fn(async () => undefined),
  proposeShortfalls: vi.fn(async () => ({ charges: [], onCompany: [], stop: null })),
}));
vi.mock('./stock-consumption', () => ({ consumeOrderStock: (...a: unknown[]) => consumeOrderStock(...(a as [])) }));
vi.mock('./commission', () => ({ markPayableForOrders: (...a: unknown[]) => markPayableForOrders(...(a as [])) }));
vi.mock('./erp/shadow', () => ({ primeShadowOrders: (...a: unknown[]) => primeShadowOrders(...(a as [])) }));
vi.mock('./shortfall', () => ({ proposeShortfalls: (...a: unknown[]) => proposeShortfalls(...(a as [])) }));
vi.mock('./notify', () => ({ notify: vi.fn() }));
vi.mock('./db', () => ({ db: {} }));

import { decisionMatrix, isReturnFee, stillAcceptableWhere, WHY, type DecisionFacts } from './settlement-decisions';
import { settleStatement, type CloseInput, type CloseRow } from './statement-close';
import { recordReturnFees, RETURN_FEE_ACTION, STATED_FEE_ACTIVITIES, statedReturnFee } from './return-fee';
import { fixPlanOf } from './matching-fix';

const facts = (o: Partial<DecisionFacts> = {}): DecisionFacts => ({
  hasOrder: true, shippingStatus: 'RETURNED', settlementStatus: 'PENDING_COLLECTION', openRequests: [], claimedElsewhere: false,
  statementApproved: false, expectedAmount: 0, statementAmount: -3, courierOutcome: null, minorUnit: 2, ...o,
});

describe('1 — the matrix: a line below zero on a parcel that came back may be accepted', () => {
  it.each(['RETURNED', 'RETURN_REQUESTED'])('%s · −3.00 → allowed', (shippingStatus) => {
    const m = decisionMatrix(facts({ shippingStatus, statementAmount: -3 }));
    expect(m.ACCEPTED_COURIER).toEqual({ allowed: true, why: null });
  });
  it('zero stays accepted; a line above zero keeps today\'s refusal; no figure at all is refused', () => {
    expect(decisionMatrix(facts({ statementAmount: 0 })).ACCEPTED_COURIER.allowed).toBe(true);
    expect(decisionMatrix(facts({ statementAmount: 12 })).ACCEPTED_COURIER).toEqual({ allowed: false, why: WHY.amountOnReturn });
    expect(decisionMatrix(facts({ statementAmount: null })).ACCEPTED_COURIER.allowed).toBe(false);
  });
  it('«رقمنا» is still refused on a returned parcel, and «قيد المراجعة» still works', () => {
    const m = decisionMatrix(facts());
    expect(m.OURS_STANDS.allowed).toBe(false);
    expect(m.UNDER_REVIEW.allowed).toBe(true);
  });
  it('every other refusal still comes first (settled · closed statement · open cancel)', () => {
    expect(decisionMatrix(facts({ settlementStatus: 'SETTLED' })).ACCEPTED_COURIER.why).toBe(WHY.settled);
    expect(decisionMatrix(facts({ openRequests: ['CANCEL'] })).ACCEPTED_COURIER.why).toBe(WHY.openRequest);
    expect(decisionMatrix(facts({ statementApproved: true })).ACCEPTED_COURIER.allowed).toBe(false);
  });
  it('a parcel on the road with a negative line: unchanged (still «money» for a parcel on the road)', () => {
    expect(decisionMatrix(facts({ shippingStatus: 'SHIPPED', statementAmount: -3 })).ACCEPTED_COURIER.allowed).toBe(true);
  });
  it('isReturnFee reads only a finite figure below zero', () => {
    expect([isReturnFee(-0.01), isReturnFee(0), isReturnFee(5), isReturnFee(null), isReturnFee(undefined), isReturnFee(NaN)]).toEqual([true, false, false, false, false, false]);
  });
});

describe('4 — «صلّح الطلب» is for a delivery, not for a fee', () => {
  const plan = (statementAmount: number) => {
    const f = facts({ statementAmount });
    return fixPlanOf({
      shippingStatus: f.shippingStatus, settlementStatus: f.settlementStatus, courierOutcome: 'DELIVERED',
      acceptedWhy: decisionMatrix(f).ACCEPTED_COURIER.why, resolution: null,
    });
  };
  it('a negative line has nothing to fix; a positive one still has', () => {
    expect(plan(-3)).toBeNull();
    expect(plan(12)?.case).toBe('RETURNED_BUT_DELIVERED');
  });
});

describe('the claim lets a returned order take a negative line, and only that', () => {
  it('names the fee lines beside the zero ones for the parcels coming back', () => {
    const w = stillAcceptableWhere('c1', ['a', 'b', 'c'], ['a'], ['b']) as { OR: Record<string, any>[] };
    const back = w.OR.find((x) => x.shippingStatus?.in?.includes('RETURNED'));
    expect(back?.id.in.sort()).toEqual(['a', 'b']);
    expect(w.OR.find((x) => x.shippingStatus?.in?.includes('SHIPPED'))?.id.in.sort()).toEqual(['b', 'c']);
  });
  it('with no fee line the shape is the one it always was', () => {
    const w = stillAcceptableWhere('c1', ['a', 'b'], ['a']) as { OR: Record<string, any>[] };
    expect(w.OR.find((x) => x.shippingStatus?.in?.includes('RETURNED'))?.id.in).toEqual(['a']);
  });
});

/* ───────────────────────── the close, against a small fake world ───────────────────────── */

type Order = { id: string; shippingStatus: string; collectedAmount: number | null; receipt: null | { id: string; courierFeeCharged: boolean; courierFeeAmount: number } };
const writes: [string, unknown][] = [];
let orders: Order[] = [];

const tx = {
  order: {
    updateMany: vi.fn(async ({ where, data }: any) => { writes.push(['order.claim', { ids: where.id.in, data }]); return { count: where.id.in.length }; }),
    findMany: vi.fn(async ({ where }: any) => {
      const ids: string[] = where.id.in;
      const mine = orders.filter((o) => ids.includes(o.id));
      if (where.shippingStatus?.in?.includes('RETURNED')) {
        return mine.filter((o) => where.shippingStatus.in.includes(o.shippingStatus)).map((o) => ({ id: o.id, returnReceipt: o.receipt }));
      }
      if (where.shippingStatus?.in?.includes('SHIPPED')) return []; // nothing on the road in these fixtures
      if (where.collectedAmount === null) return mine.filter((o) => o.collectedAmount === null).map((o) => ({ id: o.id }));
      throw new Error('the fake does not know this order read');
    }),
    update: vi.fn(async ({ where, data }: any) => { writes.push(['order.update', { id: where.id, data }]); return {}; }),
  },
  returnReceipt: { update: vi.fn(async ({ where, data }: any) => { writes.push(['receipt.update', { id: where.id, data }]); return {}; }) },
  orderActivity: { create: vi.fn(async ({ data }: any) => { writes.push(['activity', { action: data.action, orderId: data.orderId, metadata: JSON.parse(data.metadata) }]); return {}; }) },
  customer: { update: vi.fn() },
  settlementMatch: { updateMany: vi.fn() },
};

const row = (o: Partial<CloseRow> & { orderId: string }): CloseRow => ({
  id: `m-${o.orderId}`, result: 'MISMATCHED', resolution: 'ACCEPTED_COURIER', resolutionNote: 'رسم المرتجع حسب كشف الشركة',
  resolvedById: 'u1', statementAmount: -3, statementFee: 0, expectedAmount: 0, expectedFee: 0,
  order: { orderNumber: `ORD-${o.orderId}`, settlementMatches: [] }, ...o,
});
const close = (matches: CloseRow[]) =>
  settleStatement(tx as never, {
    companyId: 'c1', storeId: 's1', userId: 'u1', minorUnit: 2, matches,
    statement: { id: 'st1', reference: 'SY1-2026-0057', currencyCode: 'USD', createdAt: new Date('2026-12-01'), periodTo: new Date('2026-12-10') },
  } as CloseInput);
const of = (kind: string) => writes.filter(([k]) => k === kind).map(([, v]) => v as any);

beforeEach(() => { writes.length = 0; vi.clearAllMocks(); orders = []; });

describe('2 — the close records the figure as the return fee and nothing else', () => {
  it('RETURNED with a receipt: the receipt carries 3.00, no collectedAmount, no status change, no shortfall asked', async () => {
    orders = [{ id: 'o1', shippingStatus: 'RETURNED', collectedAmount: null, receipt: { id: 'r1', courierFeeCharged: false, courierFeeAmount: 0 } }];
    const res = await close([row({ orderId: 'o1' })]);
    expect(res.settledCount).toBe(1);
    expect(of('receipt.update')).toEqual([{ id: 'r1', data: { courierFeeCharged: true, courierFeeAmount: 3 } }]);
    // The order is settled by the claim (as a line of zero is) and that is all it is told: no amount, no status.
    expect(of('order.claim')[0]!.data).toEqual({ settlementStatus: 'SETTLED' });
    expect(of('order.update')).toEqual([]);
    expect(consumeOrderStock).not.toHaveBeenCalled();
    const stamp = of('activity').find((a) => a.action === RETURN_FEE_ACTION);
    expect(stamp?.metadata).toEqual({ statement: 'SY1-2026-0057', fee: 3, was: null, onReceipt: true });
    expect(of('activity').find((a) => a.action === 'SETTLEMENT_DECISION_APPLIED')?.metadata).toMatchObject({ collected: null, returnFee: 3 });
  });

  it('the fee already on the receipt is replaced by the company\'s figure, and the old one is on the timeline', async () => {
    orders = [{ id: 'o1', shippingStatus: 'RETURNED', collectedAmount: null, receipt: { id: 'r1', courierFeeCharged: true, courierFeeAmount: 1.5 } }];
    await close([row({ orderId: 'o1' })]);
    expect(of('receipt.update')[0].data).toEqual({ courierFeeCharged: true, courierFeeAmount: 3 });
    expect(of('activity').find((a) => a.action === RETURN_FEE_ACTION)?.metadata.was).toBe(1.5);
  });

  it('the same fee already there → no second write', async () => {
    orders = [{ id: 'o1', shippingStatus: 'RETURNED', collectedAmount: null, receipt: { id: 'r1', courierFeeCharged: true, courierFeeAmount: 3 } }];
    await close([row({ orderId: 'o1' })]);
    expect(of('receipt.update')).toEqual([]);
    expect(of('activity').find((a) => a.action === RETURN_FEE_ACTION)).toBeUndefined();
  });

  it('RETURN_REQUESTED, no receipt yet: nothing on a receipt, still no collected amount — the timeline row carries the figure to the desk', async () => {
    orders = [{ id: 'o1', shippingStatus: 'RETURN_REQUESTED', collectedAmount: null, receipt: null }];
    await close([row({ orderId: 'o1' })]);
    expect(of('receipt.update')).toEqual([]);
    expect(of('order.update')).toEqual([]);
    expect(of('activity').find((a) => a.action === RETURN_FEE_ACTION)?.metadata).toEqual({ statement: 'SY1-2026-0057', fee: 3, was: null, onReceipt: false });
  });

  it('a line of −0.004 in a two-decimal currency is below the smallest unit: not a fee, nothing is read as one', async () => {
    expect(decisionMatrix(facts({ statementAmount: -0.004 })).ACCEPTED_COURIER.allowed).toBe(false);
    expect(isReturnFee(-0.004, 2)).toBe(false);
    expect(isReturnFee(-0.004, 3)).toBe(true);
  });

  it('a line of ZERO on a returned parcel is written as it always was (collected 0)', async () => {
    orders = [{ id: 'o1', shippingStatus: 'RETURNED', collectedAmount: null, receipt: null }];
    await close([row({ orderId: 'o1', statementAmount: 0, expectedAmount: -1.5 })]);
    expect(of('receipt.update')).toEqual([]);
    expect(of('order.update')).toEqual([{ id: 'o1', data: { collectedAmount: 0, version: { increment: 1 } } }]);
  });

  it('a negative line on a parcel that is NOT coming back is not a fee: its amount is written as before', async () => {
    orders = [{ id: 'o1', shippingStatus: 'DELIVERED', collectedAmount: null, receipt: null }];
    await close([row({ orderId: 'o1', statementAmount: -3 })]);
    expect(of('receipt.update')).toEqual([]);
    expect(of('order.update')[0].data.collectedAmount).toBe(-3);
    // …and it leaves no «return fee» row for the desk to find later if this order is returned.
    expect(of('activity').find((a) => a.action === RETURN_FEE_ACTION)).toBeUndefined();
  });
});

describe('3 — the returns desk takes the stated fee when it makes the receipt', () => {
  it('reads the order\'s latest «return fee by statement» timeline row, with the order (no query of its own, scoped by the order itself)', () => {
    expect(STATED_FEE_ACTIVITIES.where).toEqual({ action: RETURN_FEE_ACTION });
    expect(STATED_FEE_ACTIVITIES.orderBy).toEqual({ createdAt: 'desc' });
    expect(STATED_FEE_ACTIVITIES.take).toBe(1);
    expect(statedReturnFee([{ metadata: JSON.stringify({ fee: 3 }) }], 2)).toBe(3);
    expect(statedReturnFee([{ metadata: JSON.stringify({ fee: '2.555' }) }], 3)).toBe(2.555);
  });
  it('no such row → null (the desk keeps the table\'s fee); an unreadable or non-positive one is the same', () => {
    expect(statedReturnFee([], 2)).toBeNull();
    expect(statedReturnFee(undefined, 2)).toBeNull();
    expect(statedReturnFee([{ metadata: null }], 2)).toBeNull();
    expect(statedReturnFee([{ metadata: 'not json' }], 2)).toBeNull();
    expect(statedReturnFee([{ metadata: JSON.stringify({ fee: 0 }) }], 2)).toBeNull();
    expect(statedReturnFee([{ metadata: JSON.stringify({ fee: -3 }) }], 2)).toBeNull();
  });
  it('the receipt door reads it with the order and writes its figure (source)', async () => {
    const { readFileSync } = await import('node:fs');
    const src = readFileSync('src/lib/return-receipt.ts', 'utf8');
    expect(src).toContain('activities: STATED_FEE_ACTIVITIES');
    expect(src).toContain('statedReturnFee(order.activities');
    expect(src).toMatch(/courierFeeCharged: feeCharged, courierFeeAmount \}\)/);
    expect(src).toMatch(/courierFeeCharged: feeCharged,\s+courierFeeAmount,/);
  });
});

describe('recordReturnFees on its own', () => {
  it('ignores a line that is not a fee and an order with no id', async () => {
    const out = await recordReturnFees(tx as never, { companyId: 'c1', userId: 'u1', statement: { id: 's', reference: 'R' }, minorUnit: 2 }, [
      { orderId: null, statementAmount: -3 }, { orderId: 'o1', statementAmount: 5 }, { orderId: 'o2', statementAmount: null },
    ]);
    expect(out.size).toBe(0);
    expect(tx.order.findMany).not.toHaveBeenCalled();
  });
});
