import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * ═══════════════════════════════════════════════════════════════════════
 * DEFINITION OF DONE — «رقم خاطئ» GOES BY THE ORDER'S SOURCE (the owner, item D, 05:48)
 *
 *  1. WRONG_NUMBER on an order a MODERATOR entered, or one from the replies system (`AIresponse`): an OPEN entry issue (reason WRONG_PHONE) is raised, the order leaves
 *     the hand and returns to NEW, no `NO_ANSWER` is written, `endOrder` is not asked, and nothing counts toward the no-answer close.
 *  2. Any other source (landing page, manual, API…), and a source nobody listed or none at all: REJECTED with reason `WRONG_NUMBER` through `endOrder` — never a new write path.
 *  3. The list is the OWNER'S (`Company.settings.wrongNumberSources`): it changes which sources go to issues; a broken value is the default.
 *  4. NO_ANSWER and BUSY are exactly as before: `NO_ANSWER` through the one update, no issue, no `endOrder`.
 *  5. An open issue already on the order → 409 `ISSUE_OPEN`, nothing written; a stale version → 409 `VERSION_CONFLICT`; a confirmed order → 409 `INVALID_TRANSITION`.
 *  6. Privacy: no phone number in the note, the status line, the audit rows or the notification.
 *
 * Mocks of `a-status-no-answer-needs-its-line-first.test.ts` (the same door); the call-proof switch is off. Blockers: no money, no order creation, no migration, no new column, the contract untouched.
 * ═══════════════════════════════════════════════════════════════════════
 */

const { db, calls, requireContext, assertOrderAccess, logAudit, endOrder, notified, company } = vi.hoisted(() => {
  const calls: string[] = [];
  const db: any = {
    order: { findFirst: vi.fn(), findUnique: vi.fn(), updateMany: vi.fn(), update: vi.fn() },
    orderStatusLog: { create: vi.fn() },
    orderActivity: { create: vi.fn() },
    orderClaimHistory: { create: vi.fn(), findFirst: vi.fn() },
    orderContactAttempt: { count: vi.fn(), findMany: vi.fn() },
    orderIssue: { findFirst: vi.fn(), create: vi.fn() },
    orderNote: { create: vi.fn() },
    company: { findUnique: vi.fn() },
    user: { findUnique: vi.fn(), findMany: vi.fn() },
    $transaction: vi.fn(),
  };
  return {
    db,
    calls,
    requireContext: vi.fn(),
    assertOrderAccess: vi.fn(),
    logAudit: vi.fn(),
    endOrder: vi.fn(),
    notified: [] as unknown[],
    company: { settings: null as string | null },
  };
});

vi.mock('@/lib/db', () => ({ db }));
vi.mock('@/lib/geo-context', () => ({ requireContext: (...a: unknown[]) => requireContext(...a) }));
vi.mock('@/lib/rbac', () => ({
  assertOrderAccess: (...a: unknown[]) => assertOrderAccess(...a),
  ORDER_ACCESS_STATUS: { NOT_FOUND: 404, WRONG_COMPANY: 404, NOT_ASSIGNED: 404 },
}));
vi.mock('@/lib/audit', () => ({ logAudit: (...a: unknown[]) => logAudit(...a) }));
vi.mock('@/lib/notification', () => ({ createNotification: vi.fn(async (n: unknown) => (notified.push(n), 1)) }));
vi.mock('@/lib/order-cancel', () => ({ endOrder: (...a: unknown[]) => endOrder(...a) }));
vi.mock('@/lib/authorization', () => ({
  can: (_u: unknown, key: string) => key === 'orders.contact_log' || key === 'orders.confirm',
  authorize: () => ({ allowed: true }),
  requirePermission: vi.fn(),
}));
vi.mock('@/lib/reservation', () => ({ reserveOrderLines: vi.fn(), releaseOrderLines: vi.fn(), orderLinesForGuard: vi.fn(async () => []) }));
vi.mock('@/lib/apps/events', () => ({ emitAppEvent: vi.fn() }));
vi.mock('@/lib/conversions/emit', () => ({ queueConversions: vi.fn() }));
vi.mock('@/lib/no-answer-rounds-switch', () => ({ roundsSwitch: async () => ({ enabled: false, enabledAt: null }) }));
vi.mock('@/lib/no-answer-returns-switch', () => ({ returnsSwitch: async () => ({ enabled: false, enabledAt: null }) }));
vi.mock('@/lib/call-proof-switch', () => ({ callProofOn: async () => false }));

import { POST } from '@/app/api/orders/[id]/confirmation/route';

const PHONE = '0791234567';
const ME = { id: 'actor-1', name: 'منفّذ', role: 'CONFIRMATION_AGENT', status: 'ACTIVE' };
const ctx = {
  user: ME, companyId: 'c1', storeId: 'store-a', countryId: 'jo',
  country: { id: 'jo', code: 'JO', timezone: 'Asia/Amman', allowNegativeStock: false, workHoursStart: '09:00', workHoursEnd: '17:00', weekendDays: [5] },
};
const order = (over: Record<string, unknown> = {}) => ({
  id: 'o1', companyId: 'c1', storeId: 'store-a', orderNumber: 'ORD-1', version: 1, moderatorId: 'mod-1', source: 'Manual', claimedById: ME.id,
  claimedAt: new Date('2026-11-15T09:00:00Z'), confirmationStatus: 'IN_PROGRESS', shippingStatus: 'NOT_READY', lockedById: null, lockExpiresAt: null,
  shippedAt: null, nextFollowUpAt: null, followUpStatus: null, regionId: 'r1', customerPhone: PHONE,
  ...over,
});
const params = { params: Promise.resolve({ id: 'o1' }) };
const post = (body: unknown) =>
  POST(new Request('http://localhost/x', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }), params);
const wrong = (result = 'WRONG_NUMBER', expectedVersion = 1) => post({ action: 'contact_result', result, expectedVersion });
const as = (over: Record<string, unknown>) => assertOrderAccess.mockResolvedValue({ allowed: true, order: order(over) });
const everythingWritten = () =>
  JSON.stringify([
    db.orderNote.create.mock.calls, db.orderStatusLog.create.mock.calls, db.orderIssue.create.mock.calls, logAudit.mock.calls, notified,
    endOrder.mock.calls.map((c: any[]) => ({ ...c[0], tx: undefined })),
  ]);

beforeEach(() => {
  vi.clearAllMocks();
  calls.length = 0;
  notified.length = 0;
  company.settings = null;
  requireContext.mockResolvedValue(ctx);
  db.$transaction.mockImplementation(async (fn: any) => fn(db));
  db.company.findUnique.mockImplementation(async () => ({ settings: company.settings }));
  db.order.findFirst.mockResolvedValue({ id: 'o1' });
  db.order.findUnique.mockResolvedValue(order());
  db.order.updateMany.mockImplementation(async () => (calls.push('noAnswerWrite'), { count: 1 }));
  db.order.update.mockImplementation(async () => (calls.push('orderUpdate'), {}));
  db.orderIssue.findFirst.mockResolvedValue(null);
  db.orderIssue.create.mockImplementation(async () => (calls.push('issue'), { id: 'iss-1' }));
  db.orderContactAttempt.count.mockResolvedValue(1);
  db.orderClaimHistory.findFirst.mockResolvedValue(null);
  endOrder.mockImplementation(async () => (calls.push('endOrder'), { ok: true, afterCommit: undefined }));
  as({});
});

describe('a wrong number from a moderator or the replies system goes to an issue', () => {
  it('a moderator’s order: an OPEN issue, out of the hand, back to NEW — not NO_ANSWER, not closed', async () => {
    const res = await wrong();
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ success: true, wrongNumber: 'ISSUE' });
    expect(db.orderIssue.create.mock.calls[0][0].data).toMatchObject({ companyId: 'c1', orderId: 'o1', raisedById: ME.id, reason: 'WRONG_PHONE' });
    expect(db.order.update.mock.calls[0][0].data).toMatchObject({ claimedById: null, claimedAt: null, currentOwnerId: null, confirmationStatus: 'NEW', status: 'NEW' });
    expect(calls).not.toContain('noAnswerWrite');
    expect(endOrder).not.toHaveBeenCalled();
    expect(db.orderStatusLog.create.mock.calls[0][0].data).toMatchObject({ previousValue: 'IN_PROGRESS', newValue: 'NEW', statusType: 'CONFIRMATION' });
    expect(logAudit.mock.calls.map((c: any[]) => c[0].action)).toEqual(expect.arrayContaining(['ORDER_ISSUE_RAISED', 'WRONG_NUMBER_TO_ISSUE']));
  });

  it('the replies system’s order (no moderator, source AIresponse, any letter case) goes the same way', async () => {
    as({ moderatorId: null, source: ' aiRESPONSE ' });
    const res = await wrong();
    expect((await res.json()).wrongNumber).toBe('ISSUE');
    expect(calls).toContain('issue');
    expect(endOrder).not.toHaveBeenCalled();
  });

  it('from NEW nothing changes status, so no status line is written; the issue still is', async () => {
    as({ confirmationStatus: 'NEW' });
    await wrong();
    expect(db.orderStatusLog.create).not.toHaveBeenCalled();
    expect(calls).toContain('issue');
  });
});

describe('«رقم غلط — بانتظار التصحيح»: who is told, and where it leads (the issues screen is gone, 9/12)', () => {
  it('a moderator’s order tells HIM — and the link opens the order, not a screen that no longer exists', async () => {
    await wrong();
    const n: any = notified[0];
    expect(n.audience).toEqual({ userIds: ['mod-1'] });
    expect(n.title).toBe('رقم غلط — بانتظار التصحيح');
    expect(n.link).toBe('/orders?highlight=o1');
    expect(JSON.stringify(n)).not.toContain('/confirmation/issues');
    expect(JSON.stringify(n)).not.toContain('confirmation.issues');
  });

  it('the replies system’s order (nobody to tell) tells the confirmation supervisors', async () => {
    as({ moderatorId: null, source: 'AIresponse' });
    await wrong();
    expect((notified[0] as any).audience).toEqual({ permission: 'confirmation.supervise', userIds: [] });
  });

  it('the mark is an OPEN row (the order stays out of the pull) and the note says «رقم غلط — بانتظار التصحيح»', async () => {
    await wrong();
    expect(db.orderIssue.create.mock.calls[0][0].data.status).toBeUndefined(); // the column's default is OPEN
    expect(db.orderNote.create.mock.calls[0][0].data.body).toContain('بانتظار التصحيح');
  });
});

describe('any other source is rejected as «رقم خاطئ» through endOrder', () => {
  it.each([['Landing Page'], ['Manual'], ['Store'], [''], [undefined]])('source %j → REJECTED, reason WRONG_NUMBER', async (source) => {
    as({ moderatorId: null, source });
    const res = await wrong();
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ wrongNumber: 'REJECT' });
    expect(endOrder).toHaveBeenCalledTimes(1);
    const arg = endOrder.mock.calls[0][0];
    expect(arg).toMatchObject({ endAs: 'REJECTED', kind: 'CANCEL', door: 'CONFIRMATION', orderId: 'o1' });
    expect(arg.data).toMatchObject({ rejectionReason: 'WRONG_NUMBER', confirmationStatus: 'REJECTED', status: 'REJECTED' });
    expect(calls).not.toContain('issue');
    expect(calls).not.toContain('noAnswerWrite');
  });

  it('the unlisted source of a moderator-less order, unknown to the list, falls to «other»', async () => {
    as({ moderatorId: null, source: 'SomethingNew' });
    expect((await (await wrong()).json()).wrongNumber).toBe('REJECT');
  });
});

describe('the owner’s list decides', () => {
  it('a listed source goes to issues, and a moderator’s order is rejected once MODERATOR leaves the list', async () => {
    company.settings = JSON.stringify({ wrongNumberSources: ['Landing Page'] });
    as({ moderatorId: null, source: 'Landing Page' });
    expect((await (await wrong()).json()).wrongNumber).toBe('ISSUE');
    as({ moderatorId: 'mod-1', source: 'Manual' });
    expect((await (await wrong()).json()).wrongNumber).toBe('REJECT');
  });

  it('an empty list sends everything to rejection; a broken value is the default (moderator → issue)', async () => {
    company.settings = JSON.stringify({ wrongNumberSources: [] });
    expect((await (await wrong()).json()).wrongNumber).toBe('REJECT');
    company.settings = JSON.stringify({ wrongNumberSources: 'nope' });
    expect((await (await wrong()).json()).wrongNumber).toBe('ISSUE');
    company.settings = '{not json';
    expect((await (await wrong()).json()).wrongNumber).toBe('ISSUE');
  });
});

describe('everything else on the door is as it was', () => {
  it.each(['NO_ANSWER', 'BUSY'])('%s still lands on «لا يرد» through the one update, with no issue and no endOrder', async (result) => {
    const res = await wrong(result);
    expect(res.status).toBe(200);
    expect((await res.json()).wrongNumber).toBeUndefined();
    expect(db.order.updateMany.mock.calls[0][0].data).toMatchObject({ confirmationStatus: 'NO_ANSWER' });
    expect(calls).not.toContain('issue');
    expect(endOrder).not.toHaveBeenCalled();
  });

  it('an open issue already on the order → 409 ISSUE_OPEN and nothing is written', async () => {
    db.orderIssue.findFirst.mockResolvedValue({ id: 'old' });
    const res = await wrong();
    expect(res.status).toBe(409);
    expect(await res.json()).toMatchObject({ code: 'ISSUE_OPEN' });
    expect(calls).toEqual([]);
  });

  it('a stale version → 409 VERSION_CONFLICT, nothing written', async () => {
    db.order.findFirst.mockResolvedValue(null);
    const res = await wrong();
    expect(res.status).toBe(409);
    expect(await res.json()).toMatchObject({ code: 'VERSION_CONFLICT' });
    expect(calls).toEqual([]);
  });

  it('a confirmed order is refused INVALID_TRANSITION, as «لا يرد» always was', async () => {
    as({ confirmationStatus: 'CONFIRMED' });
    const res = await wrong();
    expect(res.status).toBe(409);
    expect(await res.json()).toMatchObject({ code: 'INVALID_TRANSITION' });
    expect(calls).toEqual([]);
  });
});

describe('privacy', () => {
  it('no phone number reaches the note, the status line, the audit rows, the notification or the close', async () => {
    await wrong();
    as({ moderatorId: null, source: 'Manual' });
    await wrong();
    expect(notified.length).toBeGreaterThan(0);
    expect(everythingWritten()).not.toContain(PHONE);
  });
});
