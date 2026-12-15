import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * «رفض عند الاستلام» / «تسليم جزئي» FROM THE MATCHING CARD — THE DOOR (15/12). Both keys (`settlement.review` and `ops.deliver`), one
 * transaction, and every press on the record: a refused press (a reason that says nothing, an order the statement does not name) is
 * written as `MATCHING_FORCE_REFUSED` outside the transaction that took its own rows back; a done press is written inside the lib's.
 */
const S = vi.hoisted(() => ({ held: new Set<string>(), audits: [] as Record<string, unknown>[], calls: [] as unknown[], refuse: null as null | { status: number; code: string; message: string }, txCount: 0, rematched: [] as string[], needsRematch: true }));

vi.mock('@/lib/db', () => ({ db: { $transaction: async (fn: (tx: unknown) => unknown) => { S.txCount++; return fn({}); } } }));
vi.mock('@/lib/geo-context', () => ({
  requireContext: async () => ({ user: { id: 'u1', role: 'MANAGER' }, companyId: 'c1', storeId: 's1', country: { minorUnit: 2, currencyCode: 'USD' } }),
}));
vi.mock('@/lib/authorization', () => ({
  requirePermission: async (k: string) => { if (!S.held.has(k)) throw new Error(`Forbidden: ${k}`); },
  can: (_u: unknown, k: string) => S.held.has(k),
}));
vi.mock('@/lib/settlement', () => ({ runMatching: async (_tx: unknown, p: { statementId: string }) => void S.rematched.push(p.statementId) }));
vi.mock('@/lib/audit', () => ({ logAudit: async (a: Record<string, unknown>) => void S.audits.push(a) }));
vi.mock('@/lib/parcel-tracking/newest-said', () => ({ newestSaidStatus: async () => null }));
vi.mock('@/lib/matching-force', async (orig) => {
  const real = await orig<typeof import('@/lib/matching-force')>();
  return {
    ...real,
    forceMatchingOutcome: async (_tx: unknown, input: unknown) => {
      S.calls.push(input);
      if (S.refuse) throw new real.ForceRefused(S.refuse.status, S.refuse.code, S.refuse.message);
      return { kind: 'REFUSE', status: 'RETURNED', was: 'DELIVERED', fee: 3, receivedAmount: null, moneyKept: false, deliveredUnits: 0, returnedUnits: 4, needsRematch: S.needsRematch };
    },
  };
});

import { POST } from './route';

const post = (body: Record<string, unknown>) =>
  POST(new Request('http://x/api/finance/matching/force-outcome', { method: 'POST', body: JSON.stringify({ statementId: 'st1', orderId: 'o1', kind: 'REFUSE', reason: 'العميل رفض الاستلام', fee: 3, ...body }) }));

beforeEach(() => {
  S.held = new Set(['settlement.review', 'ops.deliver']);
  S.audits = [];
  S.calls = [];
  S.refuse = null;
  S.txCount = 0;
  S.rematched = [];
  S.needsRematch = true;
});

describe('the forced pair door', () => {
  it('needs BOTH keys: without either, 4xx/5xx from the permission and nothing is called', async () => {
    for (const missing of ['settlement.review', 'ops.deliver']) {
      S.held = new Set(['settlement.review', 'ops.deliver']);
      S.held.delete(missing);
      const res = await post({});
      expect(res.status).toBeGreaterThanOrEqual(400);
      expect(S.calls).toEqual([]);
    }
  });

  it('with both: one transaction, the lib is called with the scope, the user and the typed fee, and the answer carries the message', async () => {
    const res = await post({});
    expect(res.status).toBe(200);
    // One transaction for the press, and a second short one for the matching (an open matching only).
    expect(S.txCount).toBe(2);
    expect(S.rematched).toEqual(['st1']);
    expect(S.calls).toMatchObject([{ scope: { companyId: 'c1', storeId: 's1' }, user: { id: 'u1' }, kind: 'REFUSE', fee: 3, statementId: 'st1', orderId: 'o1', mayUndo: false }]);
    const body = await res.json();
    expect(body.status).toBe('RETURNED');
    expect(body.message).toContain('مرتجع');
  });

  it('a closed matching is not matched again, and holders of the undo key pass it on', async () => {
    S.needsRematch = false;
    S.held.add('ops.undo_delivery');
    const res = await post({});
    expect(res.status).toBe(200);
    expect(S.txCount).toBe(1);
    expect(S.rematched).toEqual([]);
    expect(S.calls).toMatchObject([{ mayUndo: true }]);
  });

  it('a press on an id that is nobody\'s is not written to the audit (nothing of ours to write it against)', async () => {
    S.refuse = { status: 404, code: 'ORDER_NOT_FOUND', message: 'الطلب غير موجود.' };
    expect((await post({})).status).toBe(404);
    expect(S.audits).toEqual([]);
  });

  it('a refused press is on the record too, with its code, and answers with the lib\'s status and sentence', async () => {
    S.refuse = { status: 409, code: 'NOT_ON_THIS_STATEMENT', message: 'هذا الطلب مو مذكور بهذا الكشف.' };
    const res = await post({});
    expect(res.status).toBe(409);
    expect(await res.json()).toMatchObject({ code: 'NOT_ON_THIS_STATEMENT' });
    expect(S.audits).toMatchObject([{ action: 'MATCHING_FORCE_REFUSED', entity: 'Order', entityId: 'o1', userId: 'u1', newData: { code: 'NOT_ON_THIS_STATEMENT', kind: 'REFUSE' } }]);
  });

  it('a body with an unknown field or a missing statement is a 400 before anything runs', async () => {
    expect((await post({ extra: 1 })).status).toBe(400);
    expect((await post({ statementId: '' })).status).toBe(400);
    expect(S.calls).toEqual([]);
  });
});
