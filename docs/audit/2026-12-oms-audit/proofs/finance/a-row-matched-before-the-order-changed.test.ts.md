# a-row-matched-before-the-order-changed.test.ts

A failing vitest test: it fails on `7af334d` and must pass after the fix. Kept here as text; to run it see [../README.md](../README.md).

Proves:

- **A-069** — A row of a FILE statement keeps the figures of the moment «طابق» was pressed: the close asks «من يتحمّل الفرق؟» for a difference that no longer exists, and a clean row settles a parcel that came back

```ts
import { describe, expect, it, vi } from 'vitest';
import { expectedAmountFor, judgeLine } from '@/lib/settlement';
import { proposeShortfalls, type ShortfallCandidate, type ShortfallScope } from '@/lib/shortfall';
import { stillSettlableWhere } from '@/lib/settlement-decisions';

/**
 * finance-02 — A ROW OF A FILE STATEMENT KEEPS THE FIGURES OF THE MOMENT «طابق» WAS PRESSED.
 *
 * Only the matching card's own doors («صلّح الطلب» / «تسليم جزئي», `partial-from-matching.ts`) re-run the matcher. The follow-up
 * screen's «استلم جزءاً» (`/api/ops/tracking/deliver`), the returns desk and every other door that changes the order do not, and
 * the approval / close re-match a MANUAL statement only. So the close measures and settles on figures that are no longer the order's.
 *
 * CORRECT behaviour asserted here (both fail today):
 *   A. a line that equals what the order is worth NOW asks nobody to carry a difference;
 *   B. a clean row never settles an order that came back (the accepted path already refuses it: `stillAcceptableWhere`).
 */

const JOD = 3;

/** 3 × 12.000 + 2.500 delivery = 38.500 JOD at the customer's door; the courier keeps the 2.500. */
const order = (over: Record<string, unknown> = {}) => ({
  id: 'o-1',
  shippingStatus: 'OUT_FOR_DELIVERY',
  settlementStatus: 'PENDING_COLLECTION',
  totalAmount: 38.5,
  collectedAmount: null,
  deliveryFee: 2.5,
  priceIncludesDelivery: false,
  items: [{ quantity: 3, freeQuantity: 0, unitPrice: 12, discountShare: 0, lineTotal: 36, deliveredQty: null as number | null }],
  addOns: [],
  returnReceipt: null,
  ...over,
});

/** The courier's line: the customer kept 2 of the 3 — 24.000 net, fee 2.500. */
const LINE = { amount: 24, fee: 2.5, status: null };
const NO_INTEGRITY = { claimedByAnotherLine: false, otherStatements: [], openRequests: [] };

describe('A — the figures of the row are the figures of the day «طابق» was pressed', () => {
  it('at «طابق» the parcel is on the road: the row is written MISMATCHED, expected 36.000 against 24.000', () => {
    const v = judgeLine({ order: order() as never, line: LINE, minorUnit: JOD, integrity: NO_INTEGRITY });
    expect(v).toMatchObject({ result: 'MISMATCHED', expected: 36, stated: 24, difference: -12 });
  });

  it('after the follow-up records «استلم جزءاً» (2 of 3) the SAME order against the SAME line is clean: 24.000 = 24.000', () => {
    const now = order({ shippingStatus: 'PARTIALLY_DELIVERED', items: [{ ...order().items[0], deliveredQty: 2 }] });
    expect(expectedAmountFor(now as never, JOD)).toBe(24);
    expect(judgeLine({ order: now as never, line: LINE, minorUnit: JOD, integrity: NO_INTEGRITY })).toMatchObject({ result: 'MATCHED', difference: 0 });
  });

  it('so the close asks NOBODY to carry 12.000 JOD for it', async () => {
    const now = order({ shippingStatus: 'PARTIALLY_DELIVERED', items: [{ ...order().items[0], deliveredQty: 2 }] });
    const tx = {
      // The order as the database holds it at the close: partly delivered, with the lines the door recorded.
      order: { findMany: vi.fn(async () => [{ ...now, deliveredAt: new Date('2026-12-06T11:00:00Z'), moderatorId: 'u-mod', confirmedById: 'u-conf', activities: [] }]) },
      // The door pressed AFTER the import (it is what made the row stale), so `createdAt < importedAt` finds nobody.
      deliveryAttempt: { findMany: vi.fn(async () => []) },
      user: { findMany: vi.fn(async () => [{ id: 'u-follow', name: 'موظف متابعة تجريبي', role: 'FOLLOW_UP_AGENT' }]) },
      penalty: { findMany: vi.fn(async () => []), create: vi.fn(async () => ({ id: 'pen-1' })) },
      orderActivity: { create: vi.fn() },
    };
    const scope: ShortfallScope = {
      companyId: 'c1', storeId: 's1', approverId: 'u-approver',
      statement: { id: 'st1', reference: 'JO-ST-1', currencyCode: 'JOD', importedAt: new Date('2026-12-06T10:00:00Z') },
      fallbackDeliveredAt: new Date('2026-12-06T00:00:00Z'),
      minorUnit: JOD,
    };
    // The row exactly as `runMatching` froze it at 10:05, answered «اعتُمد رقم الشركة» after the door (the pinned road:
    // `a-partial-word-needs-the-door-first.test.ts` › «the SAME line takes their figure»).
    const frozen: ShortfallCandidate = {
      matchId: 'm-1', orderId: 'o-1', orderNumber: 'ORD-1',
      expectedAmount: 36, expectedFee: 2.5, statementAmount: 24, statementFee: 2.5,
      explanation: 'سُلّم جزئياً — الزبون أخذ قطعتين',
    };
    const result = await proposeShortfalls(tx as never, scope, [frozen]);
    expect(result.stop).toBeNull();
    expect(result.charges).toEqual([]);
    expect(result.onCompany).toEqual([]);
  });
});

describe('B — a clean row does not settle a parcel that came back', () => {
  /** The subset of Prisma's filter `stillSettlableWhere` uses, over one plain order. */
  const takes = (o: Record<string, unknown>, where: Record<string, unknown>): boolean =>
    Object.entries(where).every(([key, cond]) => {
      const value = o[key];
      if (cond && typeof cond === 'object') {
        const c = cond as Record<string, unknown>;
        if ('in' in c) return (c.in as unknown[]).includes(value);
        if ('not' in c) return value !== c.not;
        if ('none' in c) return ((value as unknown[]) ?? []).length === 0;
        if ('notIn' in c) return !(c.notIn as unknown[]).includes(value);
        return takes((value ?? {}) as Record<string, unknown>, c);
      }
      return value === cond;
    });

  it('an order matched clean on the road and then RECEIVED BACK by the returns desk is not taken by the close', () => {
    // `return-receipt.ts` writes RETURNED + settlementStatus NOT_APPLICABLE; no change request is open.
    const cameBack = { id: 'o-1', companyId: 'c1', shippingStatus: 'RETURNED', settlementStatus: 'NOT_APPLICABLE', changeRequests: [] };
    expect(takes(cameBack, stillSettlableWhere('c1', ['o-1']) as Record<string, unknown>)).toBe(false);
  });
});
```
