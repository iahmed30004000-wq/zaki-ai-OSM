import { beforeEach, describe, expect, it, vi } from 'vitest';
import { missingSentence, type RequiredField } from '@/lib/required-before-confirm';

/**
 * ═══════════════════════════════════════════════════════════════════════
 * DEFINITION OF DONE — «لازم قبل التأكيد» AT THE CONFIRMATION DOOR (card v2, Part 5).
 *
 *   · a store whose owner wrote a list: «أكّدت» on an order that lacks anything on it is 409 `REQUIRED_MISSING`, the sentence «ما بينأكد — ناقص: A، B» naming EVERYTHING missing, nothing
 *     written or reserved — and this is asked for each of the five fields separately (the call, the governorate, the area, the address, the pieces);
 *   · a field that is not on the list is never asked;
 *   · with everything present it confirms, once;
 *   · a store that never wrote a list is not touched by this: the old guards answer as they always did (each with its own sentence).
 * The door under test is the real one; only the database, the settings read and the side-effect doors are stubbed.
 * ═══════════════════════════════════════════════════════════════════════
 */

const { db, requireContext, can, authorize, assertOrderAccess, releaseOrderLines, reserveOrderLines, store, gate, pieces } = vi.hoisted(() => ({
  db: {
    // The confirm guard's reads (a confirmed twin of the same customer, `confirmed-twin.ts`): no twin here, this file is about the governorate.
    order: { updateMany: vi.fn(), findUnique: vi.fn(), findFirst: vi.fn(), findMany: vi.fn(async () => []) },
    customer: { findUnique: vi.fn(async () => null), update: vi.fn() },
    orderNote: { create: vi.fn() },
    orderContactAttempt: { count: vi.fn(async () => 1), findMany: vi.fn(async () => [{ contactMethod: 'PHONE', result: 'NO_ANSWER', createdAt: new Date('2999-01-01') }]) },
    orderItem: { findMany: vi.fn(async () => []) },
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
  store: { required: ['CALL', 'GOVERNORATE', 'AREA', 'ADDRESS', 'PIECES'] as string[], explicit: true },
  gate: { verdict: 'LOGGED' as string },
  pieces: { refusal: null as string | null },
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

vi.mock('@/lib/store-confirm-settings', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  readStoreConfirm: async () => ({ required: store.required, explicit: store.explicit }),
}));
vi.mock('@/lib/call-before-decision', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  callGateVerdict: async () => gate.verdict,
  assertCallLoggedBeforeDecision: async () => null,
}));
vi.mock('@/lib/variant-required', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  variantRefusalOf: async () => pieces.refusal,
  assertVariantsChosen: async () => undefined,
}));


const ME = { id: 'agent-1', name: 'سارة', role: 'CONFIRMATION_AGENT' };
const ORDER: Record<string, unknown> = {
  id: 'o1', companyId: 'c1', storeId: 's1', version: 3, orderNumber: 'ORD-2026-0600',
  confirmationStatus: 'IN_PROGRESS', shippingStatus: 'NOT_READY', shippedAt: null, labelPrintedAt: null,
  claimedById: ME.id, lockedById: null, lockExpiresAt: null, confirmedAt: null, customerId: 'cu1',
  nextFollowUpAt: null, followUpStatus: null, moderatorId: null,
  shippingBatchId: null, shippingBatch: null, deliveryProviderId: null, trackingNumber: null,
  courierSendStartedAt: null, totalAmount: 10, currency: 'JOD',
  regionId: 'r1', deliveryArea: 'تلاع العلي', deliveryAddress: 'شارع الجامعة، عمارة 4',
};

const send = async (body: Record<string, unknown>) => {
  const res = await POST(
    new Request('http://localhost/x', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ expectedVersion: 3, ...body }),
    }),
    { params: Promise.resolve({ id: 'o1' }) }
  );
  return { status: res.status, body: (await res.json()) as Record<string, unknown> };
};
const confirm = (extra: Record<string, unknown> = {}) => send({ action: 'confirm', ...extra });

function orderIs(over: Record<string, unknown>) {
  const o = { ...ORDER, ...over };
  assertOrderAccess.mockResolvedValue({ allowed: true, order: o });
  db.order.findFirst.mockResolvedValue(o);
  db.order.findUnique.mockResolvedValue(o);
}

const ALL: RequiredField[] = ['CALL', 'GOVERNORATE', 'AREA', 'ADDRESS', 'PIECES'];

beforeEach(() => {
  vi.clearAllMocks();
  requireContext.mockResolvedValue({ user: ME, companyId: 'c1', storeId: 's1', country: { allowNegativeStock: false } });
  can.mockImplementation((_u: unknown, key: string) => key === 'orders.contact_log');
  authorize.mockReturnValue({ allowed: true });
  db.order.updateMany.mockResolvedValue({ count: 1 });
  db.orderContactAttempt.count.mockResolvedValue(1);
  db.$transaction.mockImplementation(async (fn: (tx: unknown) => unknown) => fn(db));
  store.required = [...ALL];
  store.explicit = true;
  gate.verdict = 'LOGGED';
  pieces.refusal = null;
  orderIs({});
});

const untouched = () => {
  expect(db.order.updateMany).not.toHaveBeenCalled();
  expect(reserveOrderLines).not.toHaveBeenCalled();
};

describe('the refusal, one test per field', () => {
  it('the call: no call logged ⇒ ما بينأكد — ناقص: مكالمة', async () => {
    gate.verdict = 'BLOCKED';
    const res = await confirm();
    expect(res.status).toBe(409);
    expect(res.body).toMatchObject({ code: 'REQUIRED_MISSING', missing: ['CALL'], errorAr: missingSentence(['CALL']) });
    untouched();
  });
  it('the call: no attempt at all is the same refusal', async () => {
    db.orderContactAttempt.count.mockResolvedValue(0);
    const res = await confirm();
    expect(res.body).toMatchObject({ code: 'REQUIRED_MISSING', missing: ['CALL'] });
    untouched();
  });
  it('the governorate', async () => {
    orderIs({ regionId: null });
    const res = await confirm();
    expect(res.status).toBe(409);
    expect(res.body).toMatchObject({ code: 'REQUIRED_MISSING', missing: ['GOVERNORATE'], errorAr: 'ما بينأكد — ناقص: المحافظة' });
    untouched();
  });
  it('the area', async () => {
    orderIs({ deliveryArea: null });
    const res = await confirm();
    expect(res.status).toBe(409);
    expect(res.body).toMatchObject({ code: 'REQUIRED_MISSING', missing: ['AREA'], errorAr: 'ما بينأكد — ناقص: المنطقة' });
    untouched();
  });
  it('the address: under five characters is missing, and the customer’s own address stands in when the order has none', async () => {
    orderIs({ deliveryAddress: 'شارع' });
    expect((await confirm()).body).toMatchObject({ code: 'REQUIRED_MISSING', missing: ['ADDRESS'], errorAr: 'ما بينأكد — ناقص: العنوان' });
    orderIs({ deliveryAddress: null });
    db.customer.findUnique.mockResolvedValueOnce({ address: 'شارع الجامعة، عمارة 4' } as never);
    expect((await confirm()).status).toBe(200);
  });
  it('the pieces', async () => {
    pieces.refusal = 'حددي اللون والمقاس للقطع 2، 3';
    const res = await confirm();
    expect(res.status).toBe(409);
    expect(res.body).toMatchObject({ code: 'REQUIRED_MISSING', missing: ['PIECES'], errorAr: 'ما بينأكد — ناقص: القطع' });
    untouched();
  });
  it('several at once are said together, in the card’s order', async () => {
    orderIs({ regionId: null, deliveryArea: null, deliveryAddress: '' });
    gate.verdict = 'BLOCKED';
    pieces.refusal = 'حددي اللون';
    const res = await confirm();
    expect(res.body).toMatchObject({ code: 'REQUIRED_MISSING', missing: ALL, errorAr: 'ما بينأكد — ناقص: مكالمة، المحافظة، المنطقة، العنوان، القطع' });
    untouched();
  });
});

describe('what the list does not ask is not asked', () => {
  it('a store that wants only the area is not stopped by a missing address or governorate list entry', async () => {
    store.required = ['AREA'];
    orderIs({ deliveryAddress: '', deliveryArea: null });
    const res = await confirm();
    expect(res.body).toMatchObject({ code: 'REQUIRED_MISSING', missing: ['AREA'] });
  });
  it('and with the area present it goes on to the old guards and confirms', async () => {
    store.required = ['AREA'];
    orderIs({ deliveryAddress: '' });
    const res = await confirm();
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(db.order.updateMany).toHaveBeenCalledTimes(1);
  });
});

describe('complete', () => {
  it('everything present ⇒ it confirms, once', async () => {
    const res = await confirm();
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(db.order.updateMany).toHaveBeenCalledTimes(1);
    expect(db.order.updateMany.mock.calls[0][0].data).toMatchObject({ confirmationStatus: 'CONFIRMED' });
  });
});

describe('a store that never wrote a list', () => {
  it('is not touched: no area asked, and a missing governorate is answered by the old guard with its own code', async () => {
    store.explicit = false;
    store.required = ['CALL', 'GOVERNORATE', 'PIECES'];
    orderIs({ regionId: null, deliveryArea: null, deliveryAddress: '' });
    const res = await confirm();
    expect(res.body.code).toBe('REGION_REQUIRED');
    orderIs({ deliveryArea: null, deliveryAddress: '' });
    expect((await confirm()).status).toBe(200);
  });
});
