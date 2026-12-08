import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * ═══════════════════════════════════════════════════════════════════════
 * NO «تأكيد» AND NO «رفض» WITHOUT A CONTACT SHE LOGGED SINCE SHE TOOK THE ORDER — THE CONFIRMATION DOOR (the owner's «call logging» decision, C1, 2026-12-08).
 *
 * DEFINITION OF DONE for this file (the real door, the real guard; only the database and the side-effect doors are stubbed):
 *   · a human who logged nothing on the order since her claim ⇒ 409 `CALL_REQUIRED` with the Arabic sentence, nothing written, nothing reserved — for the yes AND for a no that needs a word;
 *   · a human with a call · a WhatsApp attempt · «الزبون ع الخط» ⇒ the yes and the no go through;
 *   · NEGATIVE: the order window's own decision line (`PHONE · CONFIRMED`) are not a contact;
 *   · a holder of `orders.decide_without_call` (an administrator) ⇒ goes through with no line at all;
 *   · the store's switch OFF ⇒ goes through; ON by default;
 *   · a reject for a duplicate (a reason that needs no word with the customer) ⇒ goes through;
 *   · NEGATIVE: postponing is not a decision — it is not asked.
 * ═══════════════════════════════════════════════════════════════════════
 */

const { db, requireContext, can, authorize, assertOrderAccess, releaseOrderLines, reserveOrderLines } = vi.hoisted(() => ({
  db: {
    order: { updateMany: vi.fn(), findUnique: vi.fn(), findFirst: vi.fn(), findMany: vi.fn(async () => []) },
    customer: { findUnique: vi.fn(async () => null), update: vi.fn() },
    company: { findUnique: vi.fn(async () => ({ settings: '{}' })) },
    orderNote: { create: vi.fn() },
    orderContactAttempt: { count: vi.fn(async () => 1), findMany: vi.fn(async () => [] as Record<string, unknown>[]) },
    orderItem: { findMany: vi.fn(async () => [] as Record<string, unknown>[]) },
    product: { findMany: vi.fn(async () => [] as Record<string, unknown>[]) },
    orderItemVariant: { findMany: vi.fn(async () => [] as Record<string, unknown>[]) },
    orderStatusLog: { create: vi.fn() },
    orderActivity: { create: vi.fn() },
    user: { findUnique: vi.fn() },
    $executeRaw: vi.fn(async () => 1),
    $transaction: vi.fn(),
  },
  requireContext: vi.fn(),
  can: vi.fn(),
  authorize: vi.fn(),
  assertOrderAccess: vi.fn(),
  releaseOrderLines: vi.fn(async () => undefined),
  reserveOrderLines: vi.fn(async () => undefined),
}));

vi.mock('@/lib/db', () => ({ db }));
vi.mock('@/lib/geo-context', () => ({ requireContext: (...a: unknown[]) => requireContext(...a) }));
vi.mock('@/lib/authorization', () => ({
  can: (...a: unknown[]) => can(...a),
  authorize: (...a: unknown[]) => authorize(...a),
  requirePermission: vi.fn(),
}));
vi.mock('@/lib/rbac', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  assertOrderAccess: (...a: unknown[]) => assertOrderAccess(...a),
}));
vi.mock('@/lib/audit', () => ({ logAudit: vi.fn() }));
vi.mock('@/lib/notify', () => ({ notify: vi.fn() }));
vi.mock('@/lib/reservation', () => ({
  releaseOrderLines: (...a: unknown[]) => releaseOrderLines(...(a as [])),
  reserveOrderLines: (...a: unknown[]) => reserveOrderLines(...(a as [])),
}));
vi.mock('@/lib/apps/events', () => ({ emitAppEvent: vi.fn() }));
vi.mock('@/lib/conversions/emit', () => ({ queueConversions: vi.fn() }));
vi.mock('@/lib/blacklist', () => ({ AlreadyBlocked: class extends Error {}, blockPhone: vi.fn() }));

import { POST } from './route';
import { lineCountsForTheGate } from '@/lib/call-gate-rules';
import { CALL_REQUIRED_MESSAGE } from '@/lib/call-gate-words';

const ME = { id: 'agent-1', name: 'سارة', role: 'CONFIRMATION_AGENT' };
const CLAIMED = new Date('2026-12-08T09:00:00Z');
const AFTER = new Date('2026-12-08T09:05:00Z');
let storeSeq = 0;
const ORDER: Record<string, unknown> = {
  id: 'o1', companyId: 'c1', storeId: 's1', version: 3, orderNumber: 'ORD-2026-0800',
  confirmationStatus: 'IN_PROGRESS', shippingStatus: 'NOT_READY', shippedAt: null, labelPrintedAt: null,
  claimedById: ME.id, claimedAt: CLAIMED, lockedById: null, lockExpiresAt: null, confirmedAt: null, customerId: 'cu1',
  nextFollowUpAt: null, followUpStatus: null, moderatorId: null,
  shippingBatchId: null, shippingBatch: null, deliveryProviderId: null, trackingNumber: null,
  courierSendStartedAt: null, totalAmount: 10, currency: 'JOD',
  regionId: 'r-1',
};

const send = async (body: Record<string, unknown>) => {
  const res = await POST(
    new Request('http://localhost/x', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ expectedVersion: 3, ...body }) }),
    { params: Promise.resolve({ id: 'o1' }) }
  );
  return { status: res.status, body: (await res.json()) as Record<string, unknown> };
};
const confirm = () => send({ action: 'confirm' });
const reject = (rejectionReason: string) => send({ action: 'reject', rejectionReason });

/** The lines the database would hold for her on this order — the fake answers the guard's read the way the filter does (a counting line only). */
function herLines(lines: { contactMethod: string; result: string; createdAt?: Date }[]) {
  db.orderContactAttempt.findMany.mockImplementation(async () => lines.filter(lineCountsForTheGate).map((l) => ({ employeeId: ME.id, createdAt: AFTER, ...l })));
}
function orderIs(over: Record<string, unknown>) {
  const o = { ...ORDER, ...over };
  assertOrderAccess.mockResolvedValue({ allowed: true, order: o });
  db.order.findFirst.mockResolvedValue(o);
  db.order.findUnique.mockResolvedValue(o);
}
const expectUntouched = () => {
  expect(db.order.updateMany).not.toHaveBeenCalled();
  expect(db.orderStatusLog.create).not.toHaveBeenCalled();
  expect(reserveOrderLines).not.toHaveBeenCalled();
};

beforeEach(() => {
  vi.clearAllMocks();
  requireContext.mockResolvedValue({ user: ME, companyId: 'c1', storeId: 's1', country: { allowNegativeStock: false } });
  can.mockImplementation((_u: unknown, key: string) => key === 'orders.contact_log');
  authorize.mockReturnValue({ allowed: true });
  db.order.updateMany.mockResolvedValue({ count: 1 });
  db.orderContactAttempt.count.mockResolvedValue(1);
  db.company.findUnique.mockResolvedValue({ settings: '{}' });
  db.$transaction.mockImplementation(async (fn: (tx: unknown) => unknown) => fn(db));
  db.orderItem.findMany.mockResolvedValue([]);
  db.product.findMany.mockResolvedValue([]);
  db.orderItemVariant.findMany.mockResolvedValue([]);
  herLines([]);
  // The switch is cached per store for a few seconds in this process: every test is another store, so none reads another's answer.
  orderIs({ storeId: `store-${++storeSeq}` });
});

describe('a human with no logged contact of hers since her claim', () => {
  it('the yes is refused 409 CALL_REQUIRED, with the sentence in both keys and the log buttons it points at; nothing written, nothing reserved', async () => {
    const res = await confirm();
    expect(res.status).toBe(409);
    expect(res.body.code).toBe('CALL_REQUIRED');
    expect(res.body.errorAr).toBe(CALL_REQUIRED_MESSAGE);
    expect(res.body.error).toBe(CALL_REQUIRED_MESSAGE);
    expect(res.body.logActions).toEqual(['ANSWERED', 'NO_ANSWER', 'WHATSAPP']);
    expectUntouched();
  });

  it('a no that needs a word with the customer is refused too; a duplicate (no word needed) is not', async () => {
    const blocked = await reject('CUSTOMER_CHANGED_MIND');
    expect(blocked.status).toBe(409);
    expect(blocked.body.code).toBe('CALL_REQUIRED');
    expectUntouched();

    const duplicate = await reject('DUPLICATE_ORDER');
    expect(duplicate.status, JSON.stringify(duplicate.body)).toBe(200);
    expect(db.order.updateMany.mock.calls[0][0].data).toMatchObject({ confirmationStatus: 'REJECTED', rejectionReason: 'DUPLICATE_ORDER' });
  });

  it.each([
    ["the order window's own decision line", { contactMethod: 'PHONE', result: 'CONFIRMED' }],
    ['an SMS', { contactMethod: 'SMS', result: 'MESSAGE_SENT' }],
  ])('%s is not a contact: still refused', async (_name, line) => {
    herLines([line]);
    const res = await confirm();
    expect(res.status).toBe(409);
    expect(res.body.code).toBe('CALL_REQUIRED');
    expectUntouched();
  });
});

describe('a human who logged a contact since her claim', () => {
  it.each([
    ['a call that was answered', { contactMethod: 'PHONE', result: 'ANSWERED' }],
    ['a call nobody answered', { contactMethod: 'PHONE', result: 'NO_ANSWER' }],
    ['a WhatsApp attempt («تواصلت عالواتساب»)', { contactMethod: 'WHATSAPP', result: 'MESSAGE_SENT' }],
    ['the customer on the line («الزبون ع الخط»)', { contactMethod: 'PHONE', result: 'CUSTOMER_CALLBACK' }],
    ['her press on «اتصال» (OPENED, then the decision line — the normal flow)', { contactMethod: 'PHONE', result: 'OPENED' }],
  ])('%s: the yes goes through and writes once', async (_name, line) => {
    herLines([line]);
    const res = await confirm();
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(db.order.updateMany).toHaveBeenCalledTimes(1);
    expect(db.order.updateMany.mock.calls[0][0].data).toMatchObject({ confirmationStatus: 'CONFIRMED' });
  });

  it('and the no that needs a word goes through too', async () => {
    herLines([{ contactMethod: 'PHONE', result: 'ANSWERED' }]);
    const res = await reject('CUSTOMER_CHANGED_MIND');
    expect(res.status, JSON.stringify(res.body)).toBe(200);
  });
});

describe('who is not asked', () => {
  it('the holder of `orders.decide_without_call` confirms with no line at all', async () => {
    can.mockImplementation((_u: unknown, key: string) => key === 'orders.contact_log' || key === 'orders.decide_without_call');
    const res = await confirm();
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(db.orderContactAttempt.findMany).not.toHaveBeenCalled();
  });

  it('the store switch OFF: the yes goes through with no line', async () => {
    const store = `store-off-${++storeSeq}`;
    orderIs({ storeId: store });
    db.company.findUnique.mockResolvedValue({ settings: JSON.stringify({ callBeforeDecision: { v: 1, stores: { [store]: { enabled: false } } } }) });
    const res = await confirm();
    expect(res.status, JSON.stringify(res.body)).toBe(200);
  });

  it('the switch is per store: another store being OFF does not free this one', async () => {
    db.company.findUnique.mockResolvedValue({ settings: JSON.stringify({ callBeforeDecision: { v: 1, stores: { 'some-other-store': { enabled: false } } } }) });
    const res = await confirm();
    expect(res.status).toBe(409);
    expect(res.body.code).toBe('CALL_REQUIRED');
  });

  it('postponing is not a decision: it is not asked for a contact', async () => {
    const res = await send({ action: 'schedule_follow_up', nextFollowUpAt: new Date(Date.now() + 86_400_000).toISOString(), followUpReason: 'CUSTOMER_REQUESTED_CALLBACK' });
    expect(res.body.code).not.toBe('CALL_REQUIRED');
  });
});
