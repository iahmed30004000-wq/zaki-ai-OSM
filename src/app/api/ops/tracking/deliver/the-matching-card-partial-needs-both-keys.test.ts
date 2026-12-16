import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * «تسليم جزئي» ON THE MATCHING CARD (8/12) — THE DOOR. The card's press sends `viaStatement`; it needs `ops.deliver` (the door's own) AND
 * `ops.undo_delivery`, and the operation runs as ONE transaction through `partialFromMatching`. A press without `viaStatement` is the
 * door as it always was: the plain recorder, no undo key asked.
 */
const S = vi.hoisted(() => ({
  held: new Set<string>(),
  viaCalls: [] as unknown[],
  plainCalls: [] as unknown[],
  txCount: 0,
}));

vi.mock('@/lib/db', () => ({
  // F-19 · A-052: the plain door locks the parcel's row first (`$queryRaw … FOR UPDATE`) — the transaction's client answers it.
  db: { $transaction: async (fn: (tx: unknown) => unknown) => { S.txCount++; return fn({ $queryRaw: async () => [] }); }, orderItem: { findMany: async () => [] } },
}));
vi.mock('@/lib/geo-context', () => ({
  requireContext: async () => ({ user: { id: 'u1', role: 'MANAGER' }, companyId: 'c1', storeId: 's1', country: { minorUnit: 2, currencyCode: 'USD' } }),
}));
vi.mock('@/lib/authorization', () => ({
  requirePermission: async (k: string) => { if (!S.held.has(k)) throw new Error(`Forbidden: ${k}`); },
  can: (_u: unknown, k: string) => S.held.has(k),
}));
vi.mock('@/lib/audit', () => ({ logAudit: async () => undefined }));
vi.mock('@/lib/parcel-tracking/newest-said', () => ({ newestSaidStatus: async () => null }));
const outcome = {
  status: 'PARTIALLY_DELIVERED', collectedAmount: 10, deliveredValue: 7.5, addOnValue: 0, deliveryFee: 2.5, returnedUnits: [],
  linesDelivered: 1, linesReturned: 1, deliveredUnits: 1, refusedUnits: 1, completion: { degree: 'HALF', awaiting: [], label: 'x', complete: false },
};
vi.mock('@/lib/partial-delivery', async (orig) => {
  const real = await orig<typeof import('@/lib/partial-delivery')>();
  return { ...real, recordPartialDelivery: async (_tx: unknown, i: unknown) => { S.plainCalls.push(i); return outcome; } };
});
vi.mock('@/lib/partial-from-matching', async (orig) => {
  const real = await orig<typeof import('@/lib/partial-from-matching')>();
  return { ...real, partialFromMatching: async (_tx: unknown, i: unknown) => { S.viaCalls.push(i); return { outcome, undone: true, voided: 0, rematched: true }; } };
});

import { POST } from './route';

const ORDER = '11111111-1111-4111-8111-111111111111';
const ITEM = '22222222-2222-4222-8222-222222222222';
const STATEMENT = '33333333-3333-4333-8333-333333333333';
const post = (extra: Record<string, unknown> = {}) =>
  POST(new Request('http://x/api/ops/tracking/deliver', { method: 'POST', body: JSON.stringify({ orderId: ORDER, lines: [{ itemId: ITEM, deliveredQty: 1 }], ...extra }) }));

beforeEach(() => {
  S.held = new Set(['ops.deliver']);
  S.viaCalls = [];
  S.plainCalls = [];
  S.txCount = 0;
});

describe('the deliver door, from the matching card', () => {
  it('with `viaStatement` and only ops.deliver: 403, nothing recorded', async () => {
    const res = await post({ viaStatement: { statementId: STATEMENT } });
    expect(res.status).toBe(403);
    expect(S.viaCalls).toEqual([]);
    expect(S.plainCalls).toEqual([]);
  });
  it('with both keys: one transaction, the matching-card operation runs with the statement id, and the answer says the delivery was taken back', async () => {
    S.held.add('ops.undo_delivery');
    const res = await post({ viaStatement: { statementId: STATEMENT } });
    expect(res.status).toBe(200);
    expect(S.txCount).toBe(1);
    expect(S.viaCalls).toMatchObject([{ statementId: STATEMENT, orderId: ORDER, scope: { companyId: 'c1', storeId: 's1' }, mayUndo: true }]);
    expect(S.plainCalls).toEqual([]);
    const body = await res.json();
    expect(body).toMatchObject({ deliveryUndone: true, rematched: true });
  });
  it('without `viaStatement` the door is the one it always was: the plain recorder, the undo key never asked', async () => {
    const res = await post();
    expect(res.status).toBe(200);
    expect(S.plainCalls).toHaveLength(1);
    expect(S.viaCalls).toEqual([]);
    expect((await res.json()).deliveryUndone).toBeUndefined();
  });
  it('without ops.deliver nothing happens at all', async () => {
    S.held = new Set(['ops.undo_delivery']);
    const res = await post({ viaStatement: { statementId: STATEMENT } });
    expect(res.status).toBe(403);
    expect(S.viaCalls).toEqual([]);
    expect(S.plainCalls).toEqual([]);
  });
});
