import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * ═══════════════════════════════════════════════════════════════════════
 * NO «تأكيد» UNLESS EVERY PIECE HAS ITS SIZE AND COLOUR — THE CONFIRMATION DOOR (the owner, 7/12).
 *
 * Eleven confirmed hoodie orders went out with no colour, because the door asked for the governorate and nothing else.
 *
 * DEFINITION OF DONE for this file:
 *   · `confirm` on a product WITH variants whose pieces are all chosen ⇒ confirms, writes once, reserves once;
 *   · a 3-piece line with 2 pieces chosen ⇒ 409 `VARIANT_REQUIRED`, «حددي اللون للقطعة 3» in both keys, nothing written,
 *     nothing reserved;
 *   · a line with NO piece chosen ⇒ the same, naming all of them;
 *   · an old row's gift counts as pieces (2 + 1 with 2 chosen);
 *   · NEGATIVE: a product WITHOUT variants is not asked anything (and never reads the pieces);
 *   · the override (every key, a written reason) does not reach it; rejecting and postponing still work;
 *   · the sentence is the product's own definition — nothing about a colour or a size is written in the door.
 *
 * The door is the real one; only the database and the side-effect doors are stubbed, as in `no-yes-without-a-governorate.test.ts`.
 * ═══════════════════════════════════════════════════════════════════════
 */

const { db, requireContext, can, authorize, assertOrderAccess, releaseOrderLines, reserveOrderLines } = vi.hoisted(() => ({
  db: {
    order: { updateMany: vi.fn(), findUnique: vi.fn(), findFirst: vi.fn(), findMany: vi.fn(async () => []) },
    customer: { findUnique: vi.fn(async () => null), update: vi.fn() },
    orderNote: { create: vi.fn() },
    orderContactAttempt: { count: vi.fn(async () => 1), findMany: vi.fn(async () => [{ contactMethod: 'PHONE', result: 'NO_ANSWER', createdAt: new Date('2999-01-01') }]) },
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

const ME = { id: 'agent-1', name: 'سارة', role: 'CONFIRMATION_AGENT' };
const ORDER: Record<string, unknown> = {
  id: 'o1', companyId: 'c1', storeId: 's1', version: 3, orderNumber: 'ORD-2026-0700',
  confirmationStatus: 'IN_PROGRESS', shippingStatus: 'NOT_READY', shippedAt: null, labelPrintedAt: null,
  claimedById: ME.id, lockedById: null, lockExpiresAt: null, confirmedAt: null, customerId: 'cu1',
  nextFollowUpAt: null, followUpStatus: null, moderatorId: null,
  shippingBatchId: null, shippingBatch: null, deliveryProviderId: null, trackingNumber: null,
  courierSendStartedAt: null, totalAmount: 10, currency: 'JOD',
  regionId: 'r-1',
};

// Made-up options: the door reads whatever the product defines.
const COLOUR = JSON.stringify([{ id: 'o-colour', name: 'اللون', values: [{ id: 'v-a', label: 'لون أ' }, { id: 'v-b', label: 'لون ب' }] }]);
const COLOUR_AND_SIZE = JSON.stringify([
  { id: 'o-colour', name: 'اللون', values: [{ id: 'v-a', label: 'لون أ' }] },
  { id: 'o-size', name: 'المقاس', values: [{ id: 'v-s', label: 'S' }] },
]);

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

/** One line of `quantity` + `free` pieces of a product with `options`, and the pieces already chosen (counts per combination). */
function theLine(opts: { options: string | null; quantity: number; free?: number; chosen: number[] }) {
  db.orderItem.findMany.mockResolvedValue([
    { id: 'l1', orderId: 'o1', productId: 'p1', productName: 'منتج تجريبي', quantity: opts.quantity, freeQuantity: opts.free ?? 0 },
  ]);
  db.product.findMany.mockResolvedValue([{ id: 'p1', variantOptions: opts.options }]);
  db.orderItemVariant.findMany.mockResolvedValue(opts.chosen.map((n) => ({ orderItemId: 'l1', quantity: n, freeQuantity: 0 })));
}

function expectUntouched() {
  expect(db.order.updateMany).not.toHaveBeenCalled();
  expect(db.orderStatusLog.create).not.toHaveBeenCalled();
  expect(reserveOrderLines).not.toHaveBeenCalled();
}

beforeEach(() => {
  vi.clearAllMocks();
  requireContext.mockResolvedValue({ user: ME, companyId: 'c1', storeId: 's1', country: { allowNegativeStock: false } });
  can.mockImplementation((_u: unknown, key: string) => key === 'orders.contact_log');
  authorize.mockReturnValue({ allowed: true });
  db.order.updateMany.mockResolvedValue({ count: 1 });
  db.orderContactAttempt.count.mockResolvedValue(1);
  db.$transaction.mockImplementation(async (fn: (tx: unknown) => unknown) => fn(db));
  db.orderItem.findMany.mockResolvedValue([]);
  db.product.findMany.mockResolvedValue([]);
  db.orderItemVariant.findMany.mockResolvedValue([]);
  orderIs({});
});

describe('«تأكيد الطلب» on a product with variants', () => {
  it('every piece chosen ⇒ confirms, writes once and reserves once', async () => {
    theLine({ options: COLOUR, quantity: 3, chosen: [2, 1] });

    const res = await confirm();

    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(db.order.updateMany).toHaveBeenCalledTimes(1);
    expect(db.order.updateMany.mock.calls[0][0].data).toMatchObject({ confirmationStatus: 'CONFIRMED', status: 'CONFIRMED' });
    expect(reserveOrderLines).toHaveBeenCalledTimes(1);
  });

  it('a 3-piece line with 2 pieces chosen ⇒ 409 VARIANT_REQUIRED naming piece 3, nothing written, nothing reserved', async () => {
    theLine({ options: COLOUR, quantity: 3, chosen: [1, 1] });

    const res = await confirm();

    expect(res.status).toBe(409);
    expect(res.body.code).toBe('VARIANT_REQUIRED');
    expect(res.body.errorAr).toBe('حددي اللون للقطعة 3');
    expect(res.body.error).toBe('حددي اللون للقطعة 3');
    expectUntouched();
  });

  it('no piece chosen at all (the eleven orders that went out) ⇒ refused, all three pieces named', async () => {
    theLine({ options: COLOUR, quantity: 3, chosen: [] });

    const res = await confirm();

    expect(res.status).toBe(409);
    expect(res.body.code).toBe('VARIANT_REQUIRED');
    expect(res.body.errorAr).toBe('حددي اللون للقطع 1، 2، 3');
    expectUntouched();
  });

  it('an old row’s gift is a piece: 2 + 1 with 2 chosen is refused for piece 3', async () => {
    theLine({ options: COLOUR, quantity: 2, free: 1, chosen: [2] });

    const res = await confirm();

    expect(res.status).toBe(409);
    expect(res.body.errorAr).toBe('حددي اللون للقطعة 3');
    expectUntouched();
  });

  it('a product with two dimensions is told both, in its own words', async () => {
    theLine({ options: COLOUR_AND_SIZE, quantity: 2, chosen: [1] });

    const res = await confirm();

    expect(res.body.code).toBe('VARIANT_REQUIRED');
    expect(res.body.errorAr).toBe('حددي اللون والمقاس للقطعة 2');
  });

  it('the override does not reach it: every key, with a written reason, is still refused', async () => {
    can.mockImplementation(() => true);
    theLine({ options: COLOUR, quantity: 3, chosen: [1] });

    const res = await confirm({ note: 'المدير يطلب التأكيد الآن' });

    expect(res.status).toBe(409);
    expect(res.body.code).toBe('VARIANT_REQUIRED');
    expectUntouched();
  });
});

describe('NEGATIVE: everything else is as it was', () => {
  it('a product WITHOUT variants confirms, and the pieces are never read', async () => {
    theLine({ options: null, quantity: 3, chosen: [] });

    const res = await confirm();

    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(reserveOrderLines).toHaveBeenCalledTimes(1);
    expect(db.orderItemVariant.findMany).not.toHaveBeenCalled();
  });

  it('rejecting an order whose pieces are not chosen still works (the guard is on the yes only)', async () => {
    theLine({ options: COLOUR, quantity: 3, chosen: [] });

    const res = await send({ action: 'reject', rejectionReason: 'CUSTOMER_CHANGED_MIND' });

    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(db.order.updateMany.mock.calls[0][0].data).toMatchObject({ confirmationStatus: 'REJECTED' });
  });

  it('postponing an order whose pieces are not chosen still works', async () => {
    theLine({ options: COLOUR, quantity: 3, chosen: [] });
    const nextWeek = new Date(Date.now() + 7 * 86_400_000).toISOString();

    const res = await send({ action: 'schedule_follow_up', nextFollowUpAt: nextWeek });

    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(db.order.updateMany.mock.calls[0][0].data).toMatchObject({ confirmationStatus: 'POSTPONED' });
  });
});
