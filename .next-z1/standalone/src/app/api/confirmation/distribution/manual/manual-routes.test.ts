import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * The four manual doors. A negative test per guard: `confirmation.reassign` (403), `team.monitor` for the supervisor's numbers (403), `confirmation.pull`
 * for the agent's list and pick (403) — each BEFORE anything is read or written — the store is the session's, bodies are validated, and an agent's
 * list is asked for HER (never the store's).
 */
const m = vi.hoisted(() => ({
  requirePermission: vi.fn(),
  requireContext: vi.fn(),
  readManualDoors: vi.fn(),
  onDutyAgents: vi.fn(),
  queueRows: vi.fn(),
  giveSelected: vi.fn(),
  spreadQueue: vi.fn(),
  pickFromQueue: vi.fn(),
}));
vi.mock('@/lib/authorization', () => ({ requirePermission: m.requirePermission }));
vi.mock('@/lib/geo-context', () => ({ requireContext: m.requireContext }));
vi.mock('@/lib/confirmation-center/manual/manual-door', () => ({
  readManualDoors: m.readManualDoors,
  onDutyAgents: m.onDutyAgents,
  queueRows: m.queueRows,
  giveSelected: m.giveSelected,
  spreadQueue: m.spreadQueue,
  pickFromQueue: m.pickFromQueue,
}));

import { NextRequest } from 'next/server';
import { GET as state } from './route';
import { POST as assign } from './assign/route';
import { GET as queue } from './queue/route';
import { POST as pick } from './pick/route';

const post = (url: string, body: unknown) => new NextRequest(`http://x${url}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
const assignReq = (body: unknown) => assign(post('/api/confirmation/distribution/manual/assign', body));
const pickReq = (body: unknown) => pick(post('/api/confirmation/distribution/manual/pick', body));

let n = 0;
beforeEach(() => {
  vi.resetAllMocks();
  m.requireContext.mockResolvedValue({ user: { id: `u-${++n}`, role: 'AGENT', name: 'A' }, companyId: 'c1', storeId: 's1', country: { timezone: 'UTC' } });
  m.requirePermission.mockResolvedValue({});
  m.readManualDoors.mockResolvedValue({ assign: true, pick: true });
  m.queueRows.mockResolvedValue([]);
  m.onDutyAgents.mockResolvedValue([]);
  m.giveSelected.mockResolvedValue({ given: [], refused: [] });
  m.spreadQueue.mockResolvedValue({ given: [], refused: [], left: [] });
  m.pickFromQueue.mockResolvedValue({ ok: true, orderId: 'o1', asked: 'o1', gotInstead: false });
});

const deny = (key: string) =>
  m.requirePermission.mockImplementation(async (k: string) => {
    if (k === key) throw new Error(`Forbidden: missing required permission ${k}`);
    return {};
  });
const nothingTouched = () => {
  for (const f of [m.readManualDoors, m.onDutyAgents, m.queueRows, m.giveSelected, m.spreadQueue, m.pickFromQueue]) expect(f).not.toHaveBeenCalled();
};

describe('the supervisor’s read', () => {
  it('without confirmation.reassign: 403, nothing read', async () => {
    deny('confirmation.reassign');
    expect((await state()).status).toBe(403);
    nothingTouched();
  });
  it('without team.monitor (an agent’s role): 403, nothing read — no colleague’s numbers', async () => {
    deny('team.monitor');
    expect((await state()).status).toBe(403);
    nothingTouched();
  });
  it('a closed store gets no queue and no agents', async () => {
    m.readManualDoors.mockResolvedValue({ assign: false, pick: false });
    const body = await (await state()).json();
    expect(body).toEqual({ doors: { assign: false, pick: false }, queue: [], agents: [] });
    expect(m.queueRows).not.toHaveBeenCalled();
  });
});

describe('assign', () => {
  it('without confirmation.reassign: 403, the body is not even read, nothing written', async () => {
    deny('confirmation.reassign');
    expect((await assignReq({ orderIds: ['o1'], agentId: 'a1' })).status).toBe(403);
    nothingTouched();
  });
  it('gives the selected to the agent, in the session’s store', async () => {
    expect((await assignReq({ orderIds: ['o1', 'o2'], agentId: 'a1' })).status).toBe(200);
    expect(m.giveSelected).toHaveBeenCalledWith(expect.objectContaining({ companyId: 'c1', storeId: 's1' }), ['o1', 'o2'], 'a1');
  });
  it('spreads the queue (all, or the selected)', async () => {
    expect((await assignReq({ spread: true })).status).toBe(200);
    expect(m.spreadQueue).toHaveBeenLastCalledWith(expect.anything(), undefined);
    await assignReq({ spread: true, orderIds: ['o1'] });
    expect(m.spreadQueue).toHaveBeenLastCalledWith(expect.anything(), ['o1']);
  });
  it('bad bodies are refused before any write', async () => {
    for (const body of [null, {}, { orderIds: [], agentId: 'a' }, { orderIds: ['o'] }, { orderIds: [1], agentId: 'a' }, { orderIds: ['o'], agentId: '' }, { orderIds: Array(101).fill('o'), agentId: 'a' }, { spread: true, orderIds: 'x' }]) {
      expect((await assignReq(body)).status).toBe(400);
    }
    expect(m.giveSelected).not.toHaveBeenCalled();
    expect(m.spreadQueue).not.toHaveBeenCalled();
  });
  it('a closed manual mode answers 409 with its code', async () => {
    m.giveSelected.mockResolvedValue({ refused: true, status: 409, code: 'MANUAL_CLOSED', said: 'x' });
    const res = await assignReq({ orderIds: ['o1'], agentId: 'a1' });
    expect(res.status).toBe(409);
    expect((await res.json()).code).toBe('MANUAL_CLOSED');
  });
});

describe('the agent’s queue and pick', () => {
  it('without confirmation.pull: 403 on both, nothing read or written', async () => {
    deny('confirmation.pull');
    expect((await queue()).status).toBe(403);
    expect((await pickReq({ orderId: 'o1' })).status).toBe(403);
    nothingTouched();
  });
  it('the list is asked for HER, not the store’s: a colleague’s reservation is hidden', async () => {
    await queue();
    expect(m.queueRows).toHaveBeenCalledWith({ companyId: 'c1', storeId: 's1' }, { forUserId: expect.stringMatching(/^u-/) });
  });
  it('not open (rules mode, or the supervisor assigns): an empty list that says closed', async () => {
    m.readManualDoors.mockResolvedValue({ assign: true, pick: false });
    expect(await (await queue()).json()).toEqual({ open: false, queue: [] });
    expect(m.queueRows).not.toHaveBeenCalled();
  });
  it('a pick the pull refused is said with its code (cap, untouched, pace…)', async () => {
    m.pickFromQueue.mockResolvedValue({ ok: false, status: 409, code: 'CAP_TOTAL', said: 'full' });
    const res = await pickReq({ orderId: 'o1' });
    expect(res.status).toBe(409);
    expect((await res.json()).code).toBe('CAP_TOTAL');
  });
  it('a bad order id is refused before the pull', async () => {
    for (const body of [null, {}, { orderId: '' }, { orderId: 5 }, { orderId: 'x'.repeat(65) }]) expect((await pickReq(body)).status).toBe(400);
    expect(m.pickFromQueue).not.toHaveBeenCalled();
  });
});
