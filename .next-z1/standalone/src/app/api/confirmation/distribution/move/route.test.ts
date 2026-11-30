import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * The board's doors. Guards (a negative test each): GET asks supervise + team.monitor before any read; POST asks confirmation.reassign
 * before the order is read (an agent gets 403, nothing read or written). The move is the EXISTING doors' (transfer / release) — never a
 * write of its own; their refusal is passed through. RULES/AI → an override row (actor, time, from, to); MANUAL → none.
 */
const h = vi.hoisted(() => ({
  requirePermission: vi.fn(), requireContext: vi.fn(), assertOrderReadable: vi.fn(), readBoard: vi.fn(), modeOf: vi.fn(),
  transfer: vi.fn(), release: vi.fn(), logAudit: vi.fn(),
}));
vi.mock('@/lib/authorization', () => ({ requirePermission: h.requirePermission }));
vi.mock('@/lib/geo-context', () => ({ requireContext: h.requireContext }));
vi.mock('@/lib/rbac', () => ({ assertOrderReadable: h.assertOrderReadable }));
vi.mock('@/lib/audit', () => ({ logAudit: h.logAudit }));
vi.mock('./board', () => ({ readBoard: h.readBoard, modeOf: h.modeOf }));
vi.mock('@/app/api/orders/[id]/transfer/route', () => ({ POST: h.transfer }));
vi.mock('@/app/api/orders/[id]/claim/route', () => ({ DELETE: h.release }));

import { NextRequest } from 'next/server';
import { GET, POST } from './route';

const post = (body: unknown) => POST(new NextRequest('http://x/api/confirmation/distribution/move', { method: 'POST', body: JSON.stringify(body) }));
const ok = () => new Response(JSON.stringify({ success: true }), { status: 200 });

let who = 0;
beforeEach(() => {
  vi.resetAllMocks();
  h.requireContext.mockResolvedValue({ user: { id: `sup-${++who}` }, companyId: 'c1', storeId: 's1', country: { timezone: 'Asia/Amman' } });
  h.requirePermission.mockResolvedValue({});
  h.assertOrderReadable.mockResolvedValue({ allowed: true, order: { id: 'o1', claimedById: 'a1' } });
  h.transfer.mockResolvedValue(ok());
  h.release.mockResolvedValue(ok());
  h.modeOf.mockResolvedValue('RULES');
  h.readBoard.mockResolvedValue({ columns: [] });
});

const deny = (key: string) =>
  h.requirePermission.mockImplementation(async (k: string) => {
    if (k === key) throw new Error(`Forbidden: missing required permission ${k}`);
    return {};
  });

describe('GET — the columns', () => {
  it('an agent (supervise, no team.monitor): 403, nothing read', async () => {
    deny('team.monitor');
    expect((await GET()).status).toBe(403);
    expect(h.readBoard).not.toHaveBeenCalled();
  });
  it('without confirmation.supervise: 403, nothing read', async () => {
    deny('confirmation.supervise');
    expect((await GET()).status).toBe(403);
    expect(h.readBoard).not.toHaveBeenCalled();
  });
  it('reads the board of the caller’s own store', async () => {
    expect((await GET()).status).toBe(200);
    expect(h.readBoard).toHaveBeenCalledWith(expect.objectContaining({ companyId: 'c1', storeId: 's1' }));
  });
});

describe('POST — the guards', () => {
  it('without confirmation.reassign: 403 — the order is not read and no door is called', async () => {
    deny('confirmation.reassign');
    expect((await post({ orderId: 'o1', toUserId: 'a2' })).status).toBe(403);
    expect(h.assertOrderReadable).not.toHaveBeenCalled();
    expect(h.transfer).not.toHaveBeenCalled();
    expect(h.release).not.toHaveBeenCalled();
    expect(h.logAudit).not.toHaveBeenCalled();
  });
  it('another store’s order: 404, nothing moved', async () => {
    h.assertOrderReadable.mockResolvedValue({ allowed: false, reason: 'NOT_FOUND' });
    expect((await post({ orderId: 'o1', toUserId: 'a2' })).status).toBe(404);
    expect(h.transfer).not.toHaveBeenCalled();
  });
  it.each([[{}], [{ orderId: 'o1' }], [{ orderId: 'o1', toUserId: 5 }], [{ orderId: 'x'.repeat(65), toUserId: 'a2' }], [null]])('a bad body %j: 400', async (body) => {
    expect((await post(body)).status).toBe(400);
    expect(h.assertOrderReadable).not.toHaveBeenCalled();
  });
  it('moving to where it already is: 409, nothing written', async () => {
    expect((await post({ orderId: 'o1', toUserId: 'a1' })).status).toBe(409);
    expect(h.transfer).not.toHaveBeenCalled();
  });
});

describe('POST — the move is the existing doors’', () => {
  it('to an agent: the transfer door with the target and a reason; to the queue: the release door', async () => {
    await post({ orderId: 'o1', toUserId: 'a2', reason: 'الزبون طلب موظفة' });
    const sent = h.transfer.mock.calls[0][0] as Request;
    expect(await sent.json()).toEqual({ targetUserId: 'a2', reason: 'الزبون طلب موظفة' });
    expect(h.release).not.toHaveBeenCalled();

    await post({ orderId: 'o1', toUserId: null });
    expect(h.release).toHaveBeenCalledTimes(1);
    expect((h.release.mock.calls[0][0] as Request).method).toBe('DELETE');
  });
  it('a refusal of the existing door is passed through as it came — and no override is written', async () => {
    h.transfer.mockResolvedValue(new Response(JSON.stringify({ error: 'x', errorAr: 'ما بيشتغل على الطلبات', code: 'CANNOT_WORK_IT' }), { status: 409 }));
    const res = await post({ orderId: 'o1', toUserId: 'a2' });
    expect(res.status).toBe(409);
    expect((await res.json()).code).toBe('CANNOT_WORK_IT');
    expect(h.logAudit).not.toHaveBeenCalled();
  });
});

describe('POST — override logging', () => {
  it('RULES / AI: a manual move is an OVERRIDE with actor, time, from, to', async () => {
    for (const mode of ['RULES', 'AI']) {
      h.logAudit.mockClear();
      h.modeOf.mockResolvedValue(mode);
      const res = await post({ orderId: 'o1', toUserId: 'a2' });
      expect(await res.json()).toMatchObject({ override: true, audited: true, mode });
      const row = h.logAudit.mock.calls[0][0];
      expect(row).toMatchObject({ companyId: 'c1', action: 'DISTRIBUTION_OVERRIDE', entityId: 'o1', userId: expect.stringMatching(/^sup-/), previousData: { holderId: 'a1', mode }, newData: { holderId: 'a2', toQueue: false, mode } });
      expect(Number.isNaN(Date.parse(row.newData.at))).toBe(false);
    }
  });
  it('a move to the queue is logged as such', async () => {
    await post({ orderId: 'o1', toUserId: null });
    expect(h.logAudit.mock.calls[0][0].newData).toMatchObject({ holderId: null, toQueue: true });
  });
  it('MANUAL: a plain assignment — no override row', async () => {
    h.modeOf.mockResolvedValue('MANUAL');
    expect(await (await post({ orderId: 'o1', toUserId: 'a2' })).json()).toMatchObject({ override: false });
    expect(h.logAudit).not.toHaveBeenCalled();
  });
  it('an audit failure after the move is said, not hidden', async () => {
    h.logAudit.mockRejectedValue(new Error('db'));
    expect(await (await post({ orderId: 'o1', toUserId: 'a2' })).json()).toMatchObject({ success: true, override: true, audited: false });
  });
});
