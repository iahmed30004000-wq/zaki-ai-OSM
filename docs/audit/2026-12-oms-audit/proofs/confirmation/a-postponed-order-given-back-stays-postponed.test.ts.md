# a-postponed-order-given-back-stays-postponed.test.ts

A failing vitest test: it fails on `7af334d` and must pass after the fix. Kept here as text; to run it see [../README.md](../README.md).

Proves:

- **A-023** — «رجّعه للطابور» / «للطابور» on «التوزيع» turns a postponed order into NEW: it is no longer «مؤجل» and the next pull can deal it before the customer's date

```ts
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
```
