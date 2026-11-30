import { beforeEach, describe, expect, it, vi } from 'vitest';
import { winbackVerdict } from '@/lib/winback';

/**
 * ═══════════════════════════════════════════════════════════════════════
 * 2.5-D: ON A WIN-BACK ORDER UNDER THE STORE'S NEW RULES, «ما ردّ» IS FINAL — through the REAL contact door.
 *
 * One counted «لا يرد» (or مشغول / مغلق) closes the order in the same transaction as the attempt, under its own code, and the closed
 * order never drops into win-back again. Every other order — and every order while the rules are not acting — keeps the old count.
 * ═══════════════════════════════════════════════════════════════════════
 */

const { state, db, endOrder, policy, announce } = vi.hoisted(() => {
  const state = { order: {} as Record<string, any>, count: 1, lines: [] as Record<string, any>[] };
  const db: any = {
    orderContactAttempt: {
      findFirst: vi.fn(async () => null),
      findMany: vi.fn(async () => []),
      count: vi.fn(async () => state.count),
      create: vi.fn(async ({ data }: any) => {
        state.lines.push(data);
        return { id: 'a1', ...data };
      }),
    },
    $transaction: vi.fn(async (fn: any) => fn(db)),
  };
  const announce = vi.fn(async () => undefined);
  const endOrder = vi.fn(async (_input: any) => ({ ok: true, afterCommit: announce }));
  const policy = { winbackPolicy: vi.fn() };
  return { state, db, endOrder, policy, announce };
});

vi.mock('@/lib/db', () => ({ db }));
vi.mock('@/lib/winback-policy', () => policy);
vi.mock('@/lib/order-cancel', () => ({ endOrder }));
vi.mock('@/lib/geo-context', () => ({
  requireContext: vi.fn(async () => ({ user: { id: 'u1', name: 'ألف', role: 'AGENT' }, companyId: 'c1', storeId: 's1', country: { timezone: 'Asia/Amman' } })),
}));
vi.mock('@/lib/rbac', () => ({
  ORDER_ACCESS_STATUS: {},
  assertOrderAccess: vi.fn(async () => ({ allowed: true, order: { ...state.order } })),
  assertOrderReadable: vi.fn(),
}));
vi.mock('@/lib/authorization', () => ({ can: () => true, authorize: () => ({ allowed: true }) }));
vi.mock('@/lib/confirmation-queue', () => ({
  mustHoldToWork: () => true, NOT_HELD_MESSAGE: 'x', returnToThePool: vi.fn(async () => true), returnsModeOn: vi.fn(async () => false),
}));
vi.mock('@/lib/audit', () => ({ logAudit: vi.fn(async () => undefined) }));
vi.mock('@/lib/desk-refusals', () => ({ logDeskRefusal: vi.fn(async () => undefined) }));
vi.mock('@/lib/call-proof-switch', () => ({ callProofOn: vi.fn(async () => false), callProofReadFailed: () => false }));
vi.mock('@/lib/no-answer-rounds-switch', () => ({ roundsSwitch: vi.fn(async () => ({ enabled: false, enabledAt: null })) }));
vi.mock('@/lib/no-answer-cadence-switch', () => ({ cadenceSince: vi.fn(async () => null) }));

import { POST } from './route';

const RULES = { afterDays: 3, reasons: [], discounts: [] };
const press = async (result: string) => {
  const res = await POST(
    new Request('http://x/api', { method: 'POST', body: JSON.stringify({ contactMethod: 'PHONE', result }), headers: { 'Content-Type': 'application/json' } }),
    { params: Promise.resolve({ id: 'w1' }) }
  );
  return { status: res.status, body: await res.json() };
};

beforeEach(() => {
  vi.clearAllMocks();
  state.lines = [];
  state.count = 1;
  state.order = {
    id: 'w1', companyId: 'c1', storeId: 's1', confirmationStatus: 'POSTPONED', shippingStatus: 'NOT_READY', shippingBatchId: null, trackingNumber: null,
    labelPrintedAt: null, claimedById: 'u1', claimedAt: null, winbackListUserId: 'u1', nextFollowUpAt: new Date(), followUpStatus: 'SCHEDULED',
    winbackTerms: { v: 1, productId: 'p1', reason: 'PRICE_TOO_HIGH', returned: false, selected: null },
  };
  policy.winbackPolicy.mockResolvedValue(RULES);
});

describe('«ما ردّ» on a win-back is the end', () => {
  it.each(['NO_ANSWER', 'BUSY', 'UNREACHABLE'])('%s closes it on the first one, in the attempt’s own transaction, under its own code', async (result) => {
    const { status, body } = await press(result);
    expect(status).toBe(200);
    expect(body).toMatchObject({ autoClosed: true, winbackClosed: true });
    expect(endOrder).toHaveBeenCalledTimes(1);
    expect(endOrder.mock.calls[0][0]).toMatchObject({
      orderId: 'w1', kind: 'CANCEL', endAs: 'CANCELLED', reason: 'WINBACK_NO_ANSWER', logNote: 'AUTO_CLOSE_WINBACK_NO_ANSWER',
      data: { followUpStatus: 'CANCELLED' }, tx: db,
    });
    // no date brings it back, and the world hears only after the commit
    expect(state.lines[0].nextFollowUpAt).toBeNull();
    expect(announce).toHaveBeenCalledTimes(1);
  });

  it('…and what it leaves never drops into win-back again: it is itself a second chance, and its code is no rule’s reason', () => {
    const verdict = winbackVerdict(
      {
        confirmationStatus: 'CANCELLED', rejectionReason: 'WINBACK_NO_ANSWER', rejectedAt: new Date('2026-10-01'), shippedAt: null,
        replacedByOrderNumber: null, replacesOrderNumber: 'ORD-1', sellingPrice: 25, discountAmount: 0,
      },
      new Date('2026-11-30')
    );
    expect(verdict).toMatchObject({ eligible: false, code: 'ALREADY_A_SECOND_CHANCE' });
  });

  it('a call press or an answer ends nothing', async () => {
    for (const result of ['OPENED', 'ANSWERED']) await press(result);
    expect(endOrder).not.toHaveBeenCalled();
    expect(policy.winbackPolicy).not.toHaveBeenCalled();
  });

  it('NEGATIVE: with the rules not acting (the one-click OFF) the first «لا يرد» closes nothing', async () => {
    policy.winbackPolicy.mockResolvedValue(null);
    const { body } = await press('NO_ANSWER');
    expect(endOrder).not.toHaveBeenCalled();
    expect(body.autoClosed).toBe(false);
    expect(body).not.toHaveProperty('winbackClosed');
  });

  it('NEGATIVE: an ordinary order keeps its three', async () => {
    state.order.winbackTerms = null;
    await press('NO_ANSWER');
    expect(endOrder).not.toHaveBeenCalled();
    expect(policy.winbackPolicy).not.toHaveBeenCalled();
  });

  it('NEGATIVE: a parcel already on its way is never cancelled by a call', async () => {
    state.order.shippingStatus = 'SHIPPED';
    await press('NO_ANSWER');
    expect(endOrder).not.toHaveBeenCalled();
  });
});
