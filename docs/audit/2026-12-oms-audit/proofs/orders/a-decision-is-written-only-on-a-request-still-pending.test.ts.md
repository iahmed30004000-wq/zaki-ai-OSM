# a-decision-is-written-only-on-a-request-still-pending.test.ts

A failing vitest test: it fails on `7af334d` and must pass after the fix. Kept here as text; to run it see [../README.md](../README.md).

Proves:

- **A-013** — the decision on a change request is written by id alone, not «where it is still pending»

```ts
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SessionUser } from '@/types/auth';

/**
 * orders-07 — DECIDING A CHANGE REQUEST: THE WRITE ITSELF MUST SAY «STILL PENDING».
 *
 * `PATCH /api/control/change-requests/:id` reads the request, checks `status !== 'PENDING'` (route.ts:99) and then writes
 * the decision with `tx.orderChangeRequest.update({ where: { id } , … })` (route.ts:159-167) — a write that no longer asks
 * whether the request is still pending. The requester's own withdrawal (`DELETE`, route.ts:357-361) and the take-back
 * (`revoke`, route.ts:263-267) are both written CONDITIONALLY, with the comment «a decision that lands first wins rather
 * than being overwritten»; the decision is the one write of the three that is not.
 *
 * Simulated here: the read saw PENDING; by the time the write runs the request is no longer pending (the requester
 * withdrew it, or a second decider answered). Correct behaviour (asserted): the write names `status: 'PENDING'` in its
 * `where`, so that it cannot land on a request somebody already withdrew or decided.
 *
 * Harness copied from `src/app/api/control/change-requests/[id]/an-approval-is-taken-back.test.ts`.
 */

const { db, tx, requireContext, createNotification, logAudit } = vi.hoisted(() => {
  const tx = {
    orderChangeRequest: {
      update: vi.fn(async ({ data }: { data: object }) => ({ id: 'cr1', changes: {}, ...data })),
      updateMany: vi.fn(async (..._a: unknown[]) => ({ count: 1 })),
      findFirst: vi.fn(async (..._a: unknown[]) => ({ id: 'cr1', status: 'APPROVED', changes: {} })),
    },
    orderNote: { create: vi.fn(async (..._a: unknown[]) => ({})) },
  };
  return {
    tx,
    db: {
      orderChangeRequest: { findFirst: vi.fn() },
      $transaction: vi.fn(async (fn: (t: unknown) => unknown) => fn(tx)),
    },
    requireContext: vi.fn(),
    createNotification: vi.fn(async (..._a: unknown[]) => 1),
    logAudit: vi.fn(),
  };
});

vi.mock('@/lib/db', () => ({ db }));
vi.mock('@/lib/geo-context', () => ({ requireContext: (...a: unknown[]) => requireContext(...a) }));
vi.mock('@/lib/audit', () => ({ logAudit: (...a: unknown[]) => logAudit(...a) }));
vi.mock('@/lib/notification', () => ({ createNotification: (...a: unknown[]) => createNotification(...a) }));
vi.mock('@/lib/notify', () => ({ afterResponse: (fn: () => Promise<void>) => void fn() }));

import { attachGrants } from '@/lib/authorization';
import { computeEffectiveGrants } from '@/lib/permissions-core';
import { PATCH } from '@/app/api/control/change-requests/[id]/route';

const SUPERVISOR = ['orders.view', 'control.change_requests', 'control.change_requests_view', 'orders.change_price'];

async function person(id: string, keys: string[]): Promise<SessionUser> {
  const base = { id, email: `${id}@x`, name: id, role: 'CUSTOM', roleId: `r-${id}`, status: 'ACTIVE', companyId: 'c1' } as unknown as SessionUser;
  return attachGrants(
    base,
    await computeEffectiveGrants(base as never, {
      roleRows: async () => keys.map((k) => ({ permission: k, scope: 'ALL_COMPANY', scopeIds: null })),
      overrideRows: async () => [],
    })
  );
}

const REQ_ID = '11111111-2222-4333-8444-555555555555';

/** A pending edit of the customer's name on a confirmed order that is not on a trolley. */
const pendingRequest = () => ({
  id: REQ_ID, orderId: 'o1', companyId: 'c1', requestedById: 'agent', intent: 'EDIT', status: 'PENDING',
  appliedAt: null, decidedById: null, changes: { customerName: { to: 'زبون تجريبي' } }, reason: 'تصحيح الاسم',
  order: {
    id: 'o1', orderNumber: 'ORD-2026-0001', confirmationStatus: 'CONFIRMED', claimedById: 'agent',
    shippingStatus: 'NOT_READY', shippedAt: null, shippingBatchId: null, shippingBatch: null,
  },
});

beforeEach(() => {
  vi.clearAllMocks();
  db.orderChangeRequest.findFirst.mockResolvedValue(pendingRequest());
});

describe('approving a change request the requester withdrew a moment ago', () => {
  it('the decision is written only where the request is STILL pending', async () => {
    const sup = await person('sup', SUPERVISOR);
    requireContext.mockResolvedValue({ user: sup, companyId: 'c1', storeId: 's1' });

    const res = await PATCH(
      new Request('http://x/api', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ decision: 'APPROVED' }) }),
      { params: Promise.resolve({ id: REQ_ID }) }
    );
    await new Promise((r) => setTimeout(r, 0));
    // The door accepted the decision (this is not a permission refusal).
    expect(res.status).toBe(200);

    const write =
      (tx.orderChangeRequest.updateMany.mock.calls[0]?.[0] as { where?: Record<string, unknown> } | undefined) ??
      (tx.orderChangeRequest.update.mock.calls[0]?.[0] as { where?: Record<string, unknown> } | undefined);
    expect(write, 'no write of the decision was made').toBeTruthy();
    expect(write!.where, 'the decision is written by id alone — it lands on a request that is no longer pending').toMatchObject({
      status: 'PENDING',
    });
  });
});
```
