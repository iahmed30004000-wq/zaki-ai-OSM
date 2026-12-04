import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * ═══════════════════════════════════════════════════════════════════════
 * DEFINITION OF DONE — X6: THE CONTACT DOOR CLOSES AT THE STORE'S PLAN COUNT
 *
 *  1. Flow ON + a saved plan: the order closes into «ملغاة سابقاً» (endOrder, CONTACT_AUTO_CLOSE, the plan's code) on the press that makes `planAttemptCount(plan)` counted
 *     attempts — and not before (a plan of 4 attempts does NOT close on the third).
 *  2. The count is E1's `planFactsOf` over the stored lines (a press closer than the minimum gap is not an attempt).
 *  3. Flow OFF · no plan · flow/plan read error → today's rule of three, unchanged. A winback keeps its first-«لا يرد» close. A non-no-answer result closes nothing.
 * No money, no order creation, no migration.
 * ═══════════════════════════════════════════════════════════════════════
 */

const { db, rows, requireContext, assertOrderAccess, assertOrderReadable, logAudit, endOrder, announce, flow, store } = vi.hoisted(() => ({
  db: {
    orderContactAttempt: { findFirst: vi.fn(), create: vi.fn(), count: vi.fn(), findMany: vi.fn() },
    order: { updateMany: vi.fn() },
    orderClaimHistory: { create: vi.fn(), findFirst: vi.fn(), update: vi.fn() },
    $transaction: vi.fn(),
  } as any,
  rows: [] as any[],
  requireContext: vi.fn(),
  assertOrderAccess: vi.fn(),
  assertOrderReadable: vi.fn(),
  logAudit: vi.fn(),
  endOrder: vi.fn(),
  announce: vi.fn(),
  flow: { on: true as boolean, throws: false },
  store: { plan: null as any, throws: false, unreadable: false },
}));

vi.mock('@/lib/db', () => ({ db }));
vi.mock('@/lib/geo-context', () => ({ requireContext: (...a: unknown[]) => requireContext(...a) }));
vi.mock('@/lib/rbac', () => ({
  assertOrderAccess: (...a: unknown[]) => assertOrderAccess(...a),
  assertOrderReadable: (...a: unknown[]) => assertOrderReadable(...a),
  ORDER_ACCESS_STATUS: { NOT_FOUND: 404, WRONG_COMPANY: 404, NOT_ASSIGNED: 404 },
}));
vi.mock('@/lib/audit', () => ({ logAudit: (...a: unknown[]) => logAudit(...a) }));
vi.mock('@/lib/order-cancel', () => ({ endOrder: (...a: unknown[]) => endOrder(...a) }));
vi.mock('@/lib/authorization', () => ({ can: () => true, authorize: () => ({ allowed: true }) }));
vi.mock('@/lib/no-answer-rounds-switch', () => ({ roundsSwitch: async () => ({ enabled: false, enabledAt: null }) }));
vi.mock('@/lib/no-answer-returns-switch', () => ({ returnsSwitch: async () => ({ enabled: false, enabledAt: null }) }));
vi.mock('@/lib/call-proof-switch', () => ({ callProofOn: async () => false, callProofReadFailed: () => false, callProofSwitch: async () => ({ enabled: false, enabledAt: null }) }));
vi.mock('@/lib/confirmation-center/agent-flow', () => ({
  agentFlowOn: async () => {
    if (flow.throws) throw new Error('boom');
    return flow.on;
  },
}));
vi.mock('@/lib/confirmation-center/store-settings', () => ({
  readStoreCenter: async () => {
    if (store.throws) throw new Error('boom');
    return { doc: null, unreadable: store.unreadable };
  },
  centerAt: () => ({ rule: { noAnswerPlan: store.plan } }),
}));

import { POST } from '@/app/api/orders/[id]/contact-attempts/route';
import { planFactsOf } from '@/lib/confirmation-center/no-answer-plan/plan-pull';
import { planAttemptCount } from '@/lib/confirmation-center/no-answer-plan/next-attempt';
import type { NoAnswerPlan } from '@/lib/confirmation-center/settings-model';

const MIN = 60_000;
const T0 = new Date('2026-11-15T10:00:00.000Z');
// 3 saved attempts + the pull's = 4 attempts in all (today's rule would close at 3).
const PLAN4: NoAnswerPlan = {
  minGapMinutes: 30,
  attempts: [
    { day: 1, when: { kind: 'AFTER', minutes: 30 }, who: 'SAME' },
    { day: 1, when: { kind: 'AFTER', minutes: 60 }, who: 'SAME' },
    { day: 2, when: { kind: 'AT', time: '10:00' }, who: 'SAME' },
  ],
};
const params = { params: Promise.resolve({ id: 'o1' }) };
const send = (body: Record<string, unknown>) =>
  POST(new Request('http://localhost/x', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ contactMethod: 'PHONE', ...body }) }), params);
const seed = (n: number, gapMin = 60) => {
  for (let i = 0; i < n; i++) rows.push({ createdAt: new Date(T0.getTime() + i * gapMin * MIN), result: 'NO_ANSWER', employeeId: 'u1', attemptNumber: i + 1 });
};
/** The press under test comes `gapMin` after the last seeded line. */
const press = async (gapMin = 60, result = 'NO_ANSWER') => {
  const last = rows.length ? rows[rows.length - 1].createdAt.getTime() : T0.getTime();
  vi.setSystemTime(new Date(last + gapMin * MIN));
  return (await send({ result })).json();
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(T0);
  rows.length = 0;
  flow.on = true;
  flow.throws = false;
  store.plan = PLAN4;
  store.throws = false;
  store.unreadable = false;
  requireContext.mockResolvedValue({
    user: { id: 'u1', name: 'Agent', role: 'CONFIRMATION_AGENT', status: 'ACTIVE' },
    companyId: 'c1',
    storeId: 's1',
    country: { workHoursStart: '09:00', workHoursEnd: '17:00', weekendDays: [5, 6], timezone: 'Asia/Amman' },
  });
  const order = { id: 'o1', claimedById: 'u1', claimedAt: null, confirmationStatus: 'IN_PROGRESS', nextFollowUpAt: null, followUpStatus: null, shippingStatus: 'NOT_READY' };
  assertOrderAccess.mockImplementation(async () => ({ allowed: true, order }));
  db.orderContactAttempt.findFirst.mockImplementation(async () => (rows.length ? { attemptNumber: rows[rows.length - 1].attemptNumber } : null));
  db.orderContactAttempt.findMany.mockImplementation(async () => rows.map((r) => ({ ...r })));
  db.orderContactAttempt.count.mockImplementation(async () => rows.filter((r) => ['NO_ANSWER', 'BUSY', 'UNREACHABLE'].includes(r.result)).length);
  db.orderContactAttempt.create.mockImplementation(async ({ data }: any) => {
    const row = { ...data, createdAt: data.createdAt ?? new Date() };
    rows.push(row);
    return row;
  });
  db.$transaction.mockImplementation(async (fn: any) => fn(db));
  endOrder.mockResolvedValue({ ok: true, orderNumber: 'ORD-1', afterCommit: announce });
});
afterEach(() => vi.useRealTimers());

describe('FIX-10 — a two-attempt plan closes at its second press (no rule-of-three floor under a plan)', () => {
  it('one saved attempt + the pull’s = 2 attempts: the 2nd «لا يرد» closes, the 1st does not', async () => {
    store.plan = { minGapMinutes: 30, attempts: [{ day: 1, when: { kind: 'AFTER', minutes: 30 }, who: 'SAME' }] };
    expect((await press()).autoClosed).toBe(false);
    expect(endOrder).not.toHaveBeenCalled();
    const body = await press();
    expect(body.autoClosed).toBe(true);
    expect(endOrder.mock.calls[0][0]).toMatchObject({ door: 'CONTACT_AUTO_CLOSE', rejectionNote: 'إغلاق تلقائي بعد 2 محاولات بلا رد' });
  });
});

describe('flow ON + a saved plan', () => {
  it('does not close on the third press of a four-attempt plan', async () => {
    seed(2);
    const body = await press();
    expect(body.autoClosed).toBe(false);
    expect(endOrder).not.toHaveBeenCalled();
  });

  it('closes on the press that makes the plan’s count, with the plan’s code, and the count agrees with E1’s planFactsOf', async () => {
    seed(3);
    const body = await press();
    expect(planFactsOf(rows, PLAN4)!.attemptsMade).toBe(planAttemptCount(PLAN4));
    expect(body.autoClosed).toBe(true);
    expect(endOrder).toHaveBeenCalledTimes(1);
    expect(endOrder.mock.calls[0][0]).toMatchObject({ door: 'CONTACT_AUTO_CLOSE', reason: 'NO_ANSWER_5_ATTEMPTS', rejectionNote: 'إغلاق تلقائي بعد 4 محاولات بلا رد', noteBody: 'أُغلق بعد 4 محاولات «لا رد» حسب الخطة.', logNote: 'AUTO_CLOSE_NO_ANSWER_5_ATTEMPTS' });
  });

  it('a press closer than the minimum gap is not an attempt: no close', async () => {
    seed(3);
    const body = await press(10);
    expect(planFactsOf(rows, PLAN4)!.attemptsMade).toBe(3);
    expect(body.autoClosed).toBe(false);
    expect(endOrder).not.toHaveBeenCalled();
  });

  it('an ANSWERED press closes nothing', async () => {
    seed(3);
    const body = await press(60, 'ANSWERED');
    expect(body.autoClosed).toBe(false);
    expect(endOrder).not.toHaveBeenCalled();
  });
});

describe('unchanged = today’s rule of three', () => {
  const closesAtThree = async () => {
    seed(2);
    const body = await press();
    expect(body.autoClosed).toBe(true);
    expect(endOrder.mock.calls[0][0]).toMatchObject({ reason: 'NO_ANSWER_3_ATTEMPTS', rejectionNote: 'إغلاق تلقائي بعد 3 محاولات بلا رد', noteBody: 'أُغلق الطلب تلقائياً بعد 3 محاولات اتصال بلا رد.' });
  };
  it('flow OFF', async () => { flow.on = false; await closesAtThree(); });
  it('no plan saved', async () => { store.plan = null; await closesAtThree(); });
  it('flow read throws', async () => { flow.throws = true; await closesAtThree(); });
  it('plan read throws', async () => { store.throws = true; await closesAtThree(); });
  it('plan unreadable', async () => { store.unreadable = true; await closesAtThree(); });
});
