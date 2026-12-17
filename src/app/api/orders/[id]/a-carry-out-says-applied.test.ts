import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SessionUser } from '@/types/auth';

/**
 * F-49 (A-019) — THE CARRY-OUT WRITES «طُبِّق مباشرةً», IN THE SAME WRITE AS `appliedAt`.
 *
 * A request its raiser decided on the spot is stored with its sentence said as WAITING (the raising door); the door that
 * carries it out writes the sentence back as it always was — in the one conditional write that stamps it applied, so the
 * two stand or fall together — and the audit names that sentence. A request with any other note is stamped exactly as
 * before (the neighbouring test pins that shape). Nothing else about the carry-out moves. Harness of
 * `the-holder-applies-her-own-request-before-the-batch.test.ts`.
 */

const { db, requireContext, assertOrderAccess, logAudit } = vi.hoisted(() => ({
  db: {
    order: { findUnique: vi.fn(), findFirst: vi.fn(), update: vi.fn(), updateMany: vi.fn() },
    orderChannel: { findFirst: vi.fn() },
    shippingBatch: { findFirst: vi.fn() },
    orderIssue: { findMany: vi.fn(async () => []) },
    customer: { update: vi.fn() },
    orderNote: { create: vi.fn(async () => ({})) },
    orderStatusLog: { create: vi.fn() },
    orderActivity: { create: vi.fn() },
    orderContactAttempt: { count: vi.fn(async () => 1) },
    orderChangeRequest: { findFirst: vi.fn(), updateMany: vi.fn() },
    $transaction: vi.fn(),
  },
  requireContext: vi.fn(),
  assertOrderAccess: vi.fn(),
  logAudit: vi.fn(),
}));

vi.mock('@/lib/db', () => ({ db }));
vi.mock('@/lib/auth', () => ({ requireAuth: vi.fn() }));
vi.mock('@/lib/geo-context', () => ({ requireContext: (...a: unknown[]) => requireContext(...a) }));
vi.mock('@/lib/audit', () => ({ logAudit: (...a: unknown[]) => logAudit(...a) }));
vi.mock('@/lib/notify', () => ({ notify: vi.fn(), afterResponse: (fn: () => Promise<void>) => void fn() }));
vi.mock('@/lib/rbac', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  assertOrderAccess: (...a: unknown[]) => assertOrderAccess(...a),
  assertOrderReadable: vi.fn(),
  orderVisibilityWhere: () => ({}),
}));

import { attachGrants } from '@/lib/authorization';
import { computeEffectiveGrants } from '@/lib/permissions-core';
import { PATCH } from './route';
import { EDIT_WINDOW_NOTE_AR } from '@/lib/edit-confirmed-window';
import { awaitingNote } from '@/lib/self-decided-note';

const LIVE_AGENT = [
  'ai.assist', 'ai.use', 'confirmation.issues', 'confirmation.issues_correct', 'confirmation.pull', 'confirmation.raise_issue',
  'confirmation.reassign', 'confirmation.supervise', 'confirmation.winback', 'confirmation.work', 'customers.view_basic', 'insights.view',
  'orders.change_price', 'orders.claim', 'orders.confirm', 'orders.contact_log', 'orders.edit', 'orders.note', 'orders.rating_link',
  'orders.release', 'orders.request_change', 'orders.view',
];
const WITH_KEY = [...LIVE_AGENT, 'orders.edit_confirmed'];
const SUPERVISOR = ['orders.view', 'orders.edit', 'orders.request_change', 'control.change_requests', 'control.change_requests_view', 'orders.change_price'];

async function person(id: string, role: string, keys: string[]): Promise<SessionUser> {
  const base = { id, email: `${id}@x`, name: id, role, roleId: `r-${id}`, status: 'ACTIVE', companyId: 'c1' } as unknown as SessionUser;
  const grants = await computeEffectiveGrants(base as never, {
    roleRows: async () => keys.map((k) => ({ permission: k, scope: 'ALL_COMPANY', scopeIds: null })),
    overrideRows: async () => [],
  });
  return attachGrants(base, grants);
}

const ORDER_ID = '11111111-2222-4333-8444-555555555555';
const REQUEST_ID = 'aaaaaaaa-1111-4222-8333-444444444444';

/** A confirmed order Salma holds, in no batch, nothing printed, nothing shipped. */
const confirmed = (over: Record<string, unknown> = {}) => ({
  id: ORDER_ID, companyId: 'c1', storeId: 's1', customerId: 'cu1', version: 3, orderNumber: 'SY-5',
  confirmationStatus: 'CONFIRMED', shippingStatus: 'NOT_READY', shippedAt: null, labelPrintedAt: null,
  claimedById: 'salma', shippingBatchId: null, lockedById: null, lockExpiresAt: null, shippingCost: 3,
  ...over,
});

/** The request Salma raised and decided herself: the street. */
const approved = (over: Record<string, unknown> = {}) => ({
  id: REQUEST_ID, orderId: ORDER_ID, status: 'APPROVED', appliedAt: null, requestedById: 'salma',
  reason: 'الزبون غيّر العنوان بالتلفون', decisionNote: 'طُبِّق مباشرةً',
  changes: { customerAddress: { from: 'شارع قديم', to: 'شارع جديد' } },
  ...over,
});

async function patch(user: SessionUser, order: Record<string, unknown>, body: Record<string, unknown>) {
  requireContext.mockResolvedValue({
    user, companyId: 'c1', storeId: 's1',
    country: { code: 'JO', minorUnit: 3, currencyCode: 'JOD', allowNegativeStock: false },
  });
  assertOrderAccess.mockResolvedValue({ allowed: true, order });
  db.order.findUnique.mockResolvedValue(order);
  const res = await PATCH(
    new Request(`http://localhost/api/orders/${ORDER_ID}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ expectedVersion: 3, ...body }),
    }),
    { params: Promise.resolve({ id: ORDER_ID }) }
  );
  return { status: res.status, body: (await res.json()) as Record<string, any> };
}

beforeEach(() => {
  vi.clearAllMocks();
  db.$transaction.mockImplementation(async (fn: never) => (typeof fn === 'function' ? (fn as (tx: unknown) => unknown)(db) : fn));
  db.order.updateMany.mockResolvedValue({ count: 1 });
  db.order.update.mockResolvedValue({});
  db.customer.update.mockResolvedValue({});
  db.shippingBatch.findFirst.mockResolvedValue(null);
  db.orderChangeRequest.findFirst.mockResolvedValue(approved());
  db.orderChangeRequest.updateMany.mockResolvedValue({ count: 1 });
});

describe('carrying out a request its raiser approved on the spot', () => {
  it('stamps it applied AND writes «طُبِّق مباشرةً» in that same write; the audit names the applied sentence', async () => {
    db.orderChangeRequest.findFirst.mockResolvedValue(approved({ decisionNote: awaitingNote(EDIT_WINDOW_NOTE_AR) }));
    const salma = await person('salma', 'CONFIRMATION_AGENT', WITH_KEY);

    const res = await patch(salma, confirmed(), { changeRequestId: REQUEST_ID });

    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(db.orderChangeRequest.updateMany).toHaveBeenCalledWith({
      where: { id: REQUEST_ID, status: 'APPROVED', appliedAt: null },
      data: { appliedAt: expect.any(Date), appliedById: 'salma', decisionNote: EDIT_WINDOW_NOTE_AR },
    });
    const entry = logAudit.mock.calls.map((c) => c[0]).find((e) => e.entity === 'Order');
    expect(entry.newData.changeRequest.decision).toBe(EDIT_WINDOW_NOTE_AR);
  });

  it('a carry-out that is refused writes nothing: the request keeps saying it waits', async () => {
    db.orderChangeRequest.findFirst.mockResolvedValue(approved({ decisionNote: awaitingNote(EDIT_WINDOW_NOTE_AR) }));
    const salma = await person('salma', 'CONFIRMATION_AGENT', WITH_KEY);

    // A newer version of the order: the carry-out is refused before anything is written.
    db.order.updateMany.mockResolvedValue({ count: 0 });
    const res = await patch(salma, confirmed({ version: 4 }), { changeRequestId: REQUEST_ID });

    expect(res.status).toBe(409);
    expect(db.orderChangeRequest.updateMany).not.toHaveBeenCalled();
  });
});
