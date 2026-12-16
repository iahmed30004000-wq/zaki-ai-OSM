import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * AUDIT PROOF (area: confirmation) — «للطابور» from the distribution board (and «أعِده للطابور» / «سحبه منه» on the order window)
 * goes through `DELETE /api/orders/[id]/claim`, and that door writes `confirmationStatus: 'NEW'` on whatever it releases.
 *
 * The rule the product itself wrote down (`src/app/api/confirmation/postponed/route.ts`, the comment above its POST):
 *   «…it sets the order back to `NEW` — which ERASES that it was ever postponed. The whole point is that whoever pulls it next sees
 *    "this person asked us to call on Thursday"… So the state is untouched. Only the hands change.»
 *
 * This test states that rule for the release door the board calls (`src/app/api/confirmation/distribution/move/route.ts:78`), so it
 * FAILS today. Mocks copied from `src/app/api/orders/[id]/claim/the-owner-pulls-back-any-order.test.ts`. Fake data only.
 */

const { db, requireContext, can, assertOrderAccess, logAudit } = vi.hoisted(() => ({
  db: {
    order: { updateMany: vi.fn(), findUnique: vi.fn() },
    orderActivity: { create: vi.fn() },
    orderClaimHistory: { create: vi.fn() },
  },
  requireContext: vi.fn(),
  can: vi.fn(),
  assertOrderAccess: vi.fn(),
  logAudit: vi.fn(),
}));

vi.mock('@/lib/db', () => ({ db }));
vi.mock('@/lib/geo-context', () => ({ requireContext: (...a: unknown[]) => requireContext(...a) }));
vi.mock('@/lib/authorization', () => ({ can: (...a: unknown[]) => can(...a) }));
vi.mock('@/lib/rbac', () => ({
  ORDER_ACCESS_STATUS: { NOT_FOUND: 404, WRONG_COMPANY: 404, NOT_ASSIGNED: 403 },
  assertOrderAccess: (...a: unknown[]) => assertOrderAccess(...a),
}));
vi.mock('@/lib/order-locks', () => ({
  atomicClaim: vi.fn(),
  isLockActive: () => false,
  lockConfig: () => ({ lockDurationMs: 60_000 }),
  ownershipSnapshot: () => ({}),
}));
vi.mock('@/lib/audit', () => ({ logAudit: (...a: unknown[]) => logAudit(...a) }));
vi.mock('@/lib/api-error', () => ({
  apiError: (e: unknown) => ({ body: { error: `UNEXPECTED: ${(e as Error)?.message}` }, status: 500 }),
}));

import { DELETE } from '@/app/api/orders/[id]/claim/route';

const NEXT_WEEK = new Date(Date.now() + 7 * 86_400_000);

/** An order the agent postponed: the customer asked to be called next week. */
const POSTPONED = {
  id: 'o1',
  companyId: 'c1',
  claimedById: 'agent1',
  currentOwnerId: 'agent1',
  lockedById: null,
  version: 7,
  status: 'POSTPONED',
  confirmationStatus: 'POSTPONED',
  shippingStatus: 'NOT_READY',
  postponedUntil: NEXT_WEEK,
  nextFollowUpAt: NEXT_WEEK,
  postponeCount: 1,
};

const release = (reason: string) =>
  DELETE(new Request(`http://localhost/api/orders/o1/claim?reason=${encodeURIComponent(reason)}`, { method: 'DELETE' }), {
    params: Promise.resolve({ id: 'o1' }),
  });

const as = (id: string, keys: string[]) => {
  requireContext.mockResolvedValue({ user: { id, name: 'س', role: 'X' }, companyId: 'c1', storeId: 's1' });
  can.mockImplementation((_u: unknown, k: string) => keys.includes(k));
};

beforeEach(() => {
  vi.clearAllMocks();
  assertOrderAccess.mockResolvedValue({ allowed: true, order: { ...POSTPONED } });
  db.order.updateMany.mockResolvedValue({ count: 1 });
  db.order.findUnique.mockResolvedValue({ ...POSTPONED, claimedById: null });
  db.orderClaimHistory.create.mockResolvedValue({});
  db.orderActivity.create.mockResolvedValue({});
  logAudit.mockResolvedValue(undefined);
});

describe('a postponed order that is given back to the queue is still postponed', () => {
  it('the supervisor sends it «للطابور» (the board’s door = this release with a reason): only the hands change', async () => {
    as('owner1', ['orders.release', 'orders.unlock']);
    const res = await release('نقل من لوحة التوزيع');
    expect(res.status).toBe(200);
    const data = db.order.updateMany.mock.calls[0][0].data as Record<string, unknown>;
    expect(data.claimedById).toBeNull();
    // TODAY: `confirmationStatus: 'NEW', status: 'NEW'` — the order comes back looking new and the next «اسحب» deals it at once,
    // a week before the day the customer asked for.
    expect(data.confirmationStatus ?? 'POSTPONED').toBe('POSTPONED');
    expect(data.status ?? 'POSTPONED').toBe('POSTPONED');
  });

  it('the agent herself gives it back («أعِده للطابور»): the same', async () => {
    as('agent1', ['orders.release']);
    const res = await release('انتهى دوامي');
    expect(res.status).toBe(200);
    const data = db.order.updateMany.mock.calls[0][0].data as Record<string, unknown>;
    expect(data.confirmationStatus ?? 'POSTPONED').toBe('POSTPONED');
  });
});

/*
 * F-14 (A-023) — the rest of the rule, on the same door: only an order in progress goes back to NEW; a «لا يرد» or follow-up order keeps
 * its state and its round, and the door writes no date and no count of its own (they stay in the row, as the pull reads them).
 */
describe('the release door changes the hands, and the state only of an order in progress', () => {
  const holding = (over: Record<string, unknown>) => {
    const row = { ...POSTPONED, ...over };
    assertOrderAccess.mockResolvedValue({ allowed: true, order: row });
    db.order.findUnique.mockResolvedValue({ ...row, claimedById: null });
  };
  const written = () => db.order.updateMany.mock.calls[0][0].data as Record<string, unknown>;

  it('an order in progress given back is NEW again, as it always was', async () => {
    holding({ status: 'IN_PROGRESS', confirmationStatus: 'IN_PROGRESS', postponedUntil: null, nextFollowUpAt: null, postponeCount: 0 });
    as('agent1', ['orders.release']);
    expect((await release('انتهى دوامي')).status).toBe(200);
    expect(written()).toMatchObject({ claimedById: null, confirmationStatus: 'NEW', status: 'NEW' });
  });

  it('a «لا يرد» order given back keeps its round: still «لا يرد», no count, no date written', async () => {
    holding({ status: 'IN_PROGRESS', confirmationStatus: 'NO_ANSWER', noAnswerCount: 2, postponedUntil: null, nextFollowUpAt: NEXT_WEEK });
    as('owner1', ['orders.release', 'orders.unlock']);
    expect((await release('نقل من لوحة التوزيع')).status).toBe(200);
    const data = written();
    expect(data.claimedById).toBeNull();
    expect(data).not.toHaveProperty('confirmationStatus');
    expect(data).not.toHaveProperty('status');
    for (const key of ['noAnswerCount', 'nextFollowUpAt', 'postponedUntil', 'postponeCount']) expect(data).not.toHaveProperty(key);
  });

  it('a follow-up order given back stays a follow-up, with its date', async () => {
    holding({ status: 'IN_PROGRESS', confirmationStatus: 'FOLLOW_UP_REQUIRED', postponedUntil: null, nextFollowUpAt: NEXT_WEEK });
    as('agent1', ['orders.release']);
    expect((await release('انتهى دوامي')).status).toBe(200);
    expect(written()).not.toHaveProperty('confirmationStatus');
    expect(written()).not.toHaveProperty('nextFollowUpAt');
  });
});
