import { beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';

/**
 * DEFINITION OF DONE — the card's side of «الاستلام كان غلط» (matching fix 4 of 4, 13/12).
 *
 * What must work: on a card whose order is RETURNED with a receipt, «صلّح الطلب» is ONE step (not the undo that refuses a counted return); the matching door,
 * asked to `correctReturnReceipt`, reopens the order BEFORE the ordinary recorder and runs the matching AFTER it, inside the statement's lock; without the flag a
 * RETURNED order is refused as it always was; without the undo key it is a 403 and nothing is written; the HTTP door asks `ops.returns` and a real reason.
 */

const { calls } = vi.hoisted(() => ({ calls: [] as string[] }));
vi.mock('./db', () => ({ db: {}, default: {} }));
vi.mock('./return-receipt-correction', async (orig) => {
  const real = await orig<typeof import('./return-receipt-correction')>();
  return { ...real, reopenReceivedReturn: vi.fn(async (_tx: unknown, i: { reason: string }) => { calls.push(`reopen:${i.reason}`); return { receipt: { from: 4, to: 1 }, takenOff: 3, movements: 1 }; }) };
});
vi.mock('./partial-delivery', async (orig) => {
  const real = await orig<typeof import('./partial-delivery')>();
  return { ...real, recordPartialDelivery: vi.fn(async (_tx: unknown, i: { courierWord: string | null }) => { calls.push(`record:${i.courierWord}`); return { status: 'PARTIALLY_DELIVERED' } as never; }) };
});
vi.mock('./settlement', async (orig) => {
  const real = await orig<typeof import('./settlement')>();
  return { ...real, runMatching: vi.fn(async () => void calls.push('matching')) };
});

import { MatchingPartialRefused, partialFromMatching } from './partial-from-matching';
import { fixPlanOf } from './matching-fix';
import { WHY } from './settlement-decisions';

const tx = (status: string): any => ({
  // The statement's row lock is the 'lock' below. AU-F19-9 (mock only): the order's row, taken right after it, is answered and not
  // listed — `every-delivery-door-locks-the-order.test.ts` holds where it is taken.
  $queryRaw: vi.fn(async (sql: TemplateStringsArray) => {
    if (!sql.join('?').includes('FROM "orders"')) calls.push('lock');
  }),
  courierStatement: { findFirst: vi.fn(async () => ({ id: 'st1', status: 'MATCHED', approvedAt: null, matchingClosedAt: null })), findMany: vi.fn(async () => []) },
  order: { findFirst: vi.fn(async () => ({ id: 'o1', shippingStatus: status, merchantRef: 'MR', trackingNumber: 'T1' })) },
  settlementMatch: { findMany: vi.fn(async () => [{ statementId: 'st1' }]) },
  statementLine: { findMany: vi.fn(async () => []) },
});
const input = (over: Record<string, unknown> = {}) => ({
  scope: { companyId: 'c1', storeId: 's1' }, user: { id: 'u1', role: 'ADMIN' }, statementId: 'st1', orderId: 'o1',
  lines: [{ itemId: 'i1', deliveredQty: 3 }], minorUnit: 2, mayUndo: true, shippingWord: (s: string) => s, ...over,
});

beforeEach(() => void (calls.length = 0));

describe('the matching door', () => {
  it('reopens the received return first, then records the partial delivery, then runs the matching — all after the lock', async () => {
    const done = await partialFromMatching(tx('RETURNED'), input({ correctReturnReceipt: { reason: 'الشركة سلّمت ثلاث قطع' } }) as never);
    expect(calls).toEqual(['lock', 'reopen:الشركة سلّمت ثلاث قطع', 'record:null', 'matching']);
    expect(done.receiptCorrected).toEqual({ receipt: { from: 4, to: 1 }, takenOff: 3 });
  });

  it('a RETURNED order without the flag is refused as before; with the flag but no undo key it is a 403 — and nothing was reopened', async () => {
    await expect(partialFromMatching(tx('RETURNED'), input() as never)).rejects.toMatchObject({ code: 'WRONG_STATE' });
    const e = await partialFromMatching(tx('RETURNED'), input({ mayUndo: false, correctReturnReceipt: { reason: 'سبب كافي' } }) as never).catch((x) => x);
    expect(e).toBeInstanceOf(MatchingPartialRefused);
    expect(e.status).toBe(403);
    expect(calls.some((c) => c.startsWith('reopen'))).toBe(false);
  });

  it('an order not RETURNED with the flag is refused in words (never silently taken the other road)', async () => {
    const e = await partialFromMatching(tx('SHIPPED'), input({ correctReturnReceipt: { reason: 'سبب كافي' } }) as never).catch((x) => x);
    expect(e).toMatchObject({ status: 409, code: 'NOT_RETURNED' });
    expect(calls).toEqual(['lock']);
  });
});

describe('the card’s fix plan', () => {
  const facts = { shippingStatus: 'RETURNED', settlementStatus: 'NOT_APPLICABLE', courierOutcome: 'PARTIAL', acceptedWhy: WHY.amountOnReturn, resolution: null };
  it('a RETURNED order with a receipt is ONE step — the correction — not the undo', () => {
    const plan = fixPlanOf({ ...facts, hasReturnReceipt: true })!;
    expect(plan.steps.map((s) => s.key)).toEqual(['CORRECT_RECEIPT']);
    expect(plan.next).toBe('CORRECT_RECEIPT');
    expect(plan.blockedAr).toBeNull();
  });
  it('without a receipt it is the two steps it always was', () => {
    expect(fixPlanOf({ ...facts, hasReturnReceipt: false })!.steps.map((s) => s.key)).toEqual(['UNDO_RETURN', 'RECORD_DELIVERY']);
    expect(fixPlanOf(facts)!.steps.map((s) => s.key)).toEqual(['UNDO_RETURN', 'RECORD_DELIVERY']);
  });
});

describe('the HTTP door', () => {
  const route = readFileSync('src/app/api/ops/tracking/deliver/route.ts', 'utf8');
  it('asks a real reason, asks `ops.returns` before the transaction, and hands the reason on', () => {
    expect(route).toContain('correctReturnReceipt: z.object({ reason');
    expect(route).toContain('explanationOf(n) !== null');
    const at = (s: string) => route.indexOf(s);
    expect(at("requirePermission('ops.returns')")).toBeGreaterThan(0);
    expect(at("requirePermission('ops.returns')")).toBeLessThan(at('db\n            .$transaction'));
    expect(route).toContain('correctReturnReceipt: viaStatement.correctReturnReceipt');
    expect(route).toContain('reachesWarehouse(user, companyId, w)');
  });
});
