import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * The guards the transfer door does not have, and the pull's guards reached through it. Held here: an order somebody holds is never handed over;
 * the target's hand limit and no-attempt cap stop a hand-out; every hand-over goes through the transfer door with the reason «manual assignment»;
 * a closed mode opens nothing; a pick is the pull (its refusals come back with their codes) and never writes an owner itself.
 */
const m = vi.hoisted(() => ({
  orderFindFirst: vi.fn(),
  orderUpdateMany: vi.fn(),
  readStoreCenter: vi.fn(),
  ownedCounts: vi.fn(),
  returnsModeOn: vi.fn(),
  returnsLimits: vi.fn(),
  pullNextOrder: vi.fn(),
  transferPost: vi.fn(),
  logAudit: vi.fn(),
  readDeskAgents: vi.fn(),
  attendance: vi.fn(),
}));
vi.mock('../../db', () => ({ db: { order: { findFirst: m.orderFindFirst, updateMany: m.orderUpdateMany, findMany: vi.fn() }, attendanceMark: { findMany: m.attendance } } }));
vi.mock('../../audit', () => ({ logAudit: m.logAudit }));
vi.mock('../../routing-staff', () => ({ routingWhereForPuller: async () => null }));
vi.mock('../store-settings', () => ({ readStoreCenter: m.readStoreCenter, centerAt: (doc: { rule: unknown }) => ({ rule: doc.rule }) }));
vi.mock('../desk-context', () => ({ readDeskAgents: m.readDeskAgents }));
vi.mock('../../confirmation-queue', async (orig) => ({
  ...(await orig<typeof import('../../confirmation-queue')>()),
  ownedCounts: m.ownedCounts,
  returnsModeOn: m.returnsModeOn,
  returnsLimits: m.returnsLimits,
  pullNextOrder: m.pullNextOrder,
}));
vi.mock('@/app/api/orders/[id]/transfer/route', () => ({ POST: m.transferPost }));

import { giveSelected, pickFromQueue, spreadQueue } from './manual-door';

const rule = (mode: string, manualSubMode: string) => m.readStoreCenter.mockResolvedValue({ doc: { rule: { mode, manualSubMode } }, unreadable: false });
const ctx = { user: { id: 'sup', role: 'SUP' }, companyId: 'c1', storeId: 's1', country: { timezone: 'UTC' } };

beforeEach(() => {
  vi.resetAllMocks();
  rule('MANUAL', 'SUPERVISOR_ASSIGNS');
  m.orderFindFirst.mockResolvedValue({ id: 'o1' });
  m.ownedCounts.mockResolvedValue({ total: 0, heldForHer: 0, withoutAttempt: 0, untouched: null });
  m.returnsModeOn.mockResolvedValue(true);
  m.returnsLimits.mockResolvedValue({ handLimit: 3, idleBusinessMinutes: 20 });
  m.transferPost.mockResolvedValue(new Response(JSON.stringify({ success: true }), { status: 200 }));
  m.logAudit.mockResolvedValue(undefined);
  m.readDeskAgents.mockResolvedValue([]);
  m.attendance.mockResolvedValue([]);
});

describe('giving selected orders', () => {
  it('goes through the transfer door with the reason «manual assignment», and is audited', async () => {
    const out = await giveSelected(ctx, ['o1'], 'a1');
    expect(out).toMatchObject({ given: [{ orderId: 'o1', agentId: 'a1' }], refused: [] });
    const [req, params] = m.transferPost.mock.calls[0];
    expect(await req.json()).toEqual({ targetUserId: 'a1', reason: 'manual assignment' });
    expect(await params.params).toEqual({ id: 'o1' });
    expect(m.logAudit).toHaveBeenCalledWith(expect.objectContaining({ action: 'CONFIRMATION_MANUAL_ASSIGN', userId: 'sup', newData: expect.objectContaining({ reason: 'manual assignment' }) }));
  });
  it('an order somebody holds (not in the queue) is refused and never handed over', async () => {
    m.orderFindFirst.mockResolvedValue(null);
    const out = await giveSelected(ctx, ['o1'], 'a1');
    expect(out).toMatchObject({ given: [], refused: [{ orderId: 'o1', code: 'NOT_IN_QUEUE' }] });
    expect(m.transferPost).not.toHaveBeenCalled();
    // the queue question is asked in the store’s scope, for an unclaimed order
    expect(m.orderFindFirst.mock.calls[0][0].where).toMatchObject({ id: 'o1', companyId: 'c1', storeId: 's1', claimedById: null });
  });
  it('the hand limit stops the hand-out at the limit, and says so', async () => {
    m.ownedCounts.mockResolvedValue({ total: 2, heldForHer: 0, withoutAttempt: 0, untouched: null });
    const out = await giveSelected(ctx, ['o1', 'o2', 'o3'], 'a1');
    expect(out).toMatchObject({ given: [{ orderId: 'o1' }] });
    expect((out as { refused: { code: string }[] }).refused.map((r) => r.code)).toEqual(['CAP_TOTAL', 'CAP_TOTAL']);
    expect(m.transferPost).toHaveBeenCalledTimes(1);
  });
  it('the no-attempt cap stops it too', async () => {
    m.ownedCounts.mockResolvedValue({ total: 0, heldForHer: 0, withoutAttempt: 40, untouched: null });
    const out = await giveSelected(ctx, ['o1'], 'a1');
    expect((out as { refused: { code: string }[] }).refused[0].code).toBe('CAP_WITHOUT_ATTEMPT');
    expect(m.transferPost).not.toHaveBeenCalled();
  });
  it('the transfer door’s own refusal (key, cannot-work-it) comes back as it said it', async () => {
    m.transferPost.mockResolvedValue(new Response(JSON.stringify({ errorAr: 'ما بتشتغل', code: 'CANNOT_WORK_IT' }), { status: 409 }));
    const out = await giveSelected(ctx, ['o1'], 'a1');
    expect(out).toMatchObject({ given: [], refused: [{ code: 'CANNOT_WORK_IT', said: 'ما بتشتغل' }] });
  });
  it('closed in the rules and AI modes: nothing is read or moved', async () => {
    for (const mode of ['RULES', 'AI']) {
      rule(mode, 'SUPERVISOR_ASSIGNS');
      expect(await giveSelected(ctx, ['o1'], 'a1')).toMatchObject({ refused: true, code: 'MANUAL_CLOSED' });
    }
    expect(m.orderFindFirst).not.toHaveBeenCalled();
    expect(m.transferPost).not.toHaveBeenCalled();
  });
  it('an unreadable store setting fails closed', async () => {
    m.readStoreCenter.mockResolvedValue({ doc: null, unreadable: true });
    expect(await giveSelected(ctx, ['o1'], 'a1')).toMatchObject({ refused: true });
    m.readStoreCenter.mockRejectedValue(new Error('db'));
    expect(await giveSelected(ctx, ['o1'], 'a1')).toMatchObject({ refused: true });
  });
});

describe('spreading', () => {
  it('with nobody on duty it says so and moves nothing', async () => {
    expect(await spreadQueue(ctx, ['o1'])).toMatchObject({ refused: true, code: 'NOBODY_ON_DUTY' });
    expect(m.transferPost).not.toHaveBeenCalled();
  });
  it('only agents checked in today are dealt to (real attendance); one who checked out is not', async () => {
    const now = new Date();
    m.readDeskAgents.mockResolvedValue([{ id: 'in' }, { id: 'out' }, { id: 'never' }].map((a) => ({ ...a, name: a.id })));
    m.attendance.mockResolvedValue([
      { userId: 'in', kind: 'CHECK_IN', at: new Date(now.getTime() - 60_000) },
      { userId: 'out', kind: 'CHECK_IN', at: new Date(now.getTime() - 120_000) },
      { userId: 'out', kind: 'CHECK_OUT', at: new Date(now.getTime() - 30_000) },
    ]);
    const out = await spreadQueue(ctx, ['o1', 'o2']);
    expect((out as { given: { agentId: string }[] }).given.map((g) => g.agentId)).toEqual(['in', 'in']);
  });
});

describe('an agent picking', () => {
  const agent = { ...ctx, user: { id: 'ag', role: 'AGENT' } };
  it('is closed unless the agents pick', async () => {
    expect(await pickFromQueue(agent, 'o1')).toMatchObject({ ok: false, code: 'PICK_CLOSED' });
    rule('RULES', 'AGENTS_PICK');
    expect(await pickFromQueue(agent, 'o1')).toMatchObject({ ok: false, code: 'PICK_CLOSED' });
    expect(m.pullNextOrder).not.toHaveBeenCalled();
  });
  it('is the pull dealing her order: caps and pace come back with the pull’s own codes', async () => {
    rule('MANUAL', 'AGENTS_PICK');
    m.pullNextOrder.mockResolvedValue({ ok: false, refusal: { code: 'CAP_TOTAL', message: 'full' } });
    expect(await pickFromQueue(agent, 'o1')).toMatchObject({ ok: false, status: 409, code: 'CAP_TOTAL' });
    m.pullNextOrder.mockResolvedValue({ ok: false, refusal: { code: 'PULL_TOO_FAST', message: 'slow' } });
    expect(await pickFromQueue(agent, 'o1')).toMatchObject({ code: 'PULL_TOO_FAST' });
    expect(m.orderUpdateMany).not.toHaveBeenCalled(); // no owner is written here — only the pull writes
  });
  it('an order that is gone from the queue is «not in queue»', async () => {
    rule('MANUAL', 'AGENTS_PICK');
    m.pullNextOrder.mockResolvedValue({ ok: false, refusal: { code: 'QUEUE_EMPTY', message: 'x' } });
    expect(await pickFromQueue(agent, 'o1')).toMatchObject({ ok: false, code: 'NOT_IN_QUEUE' });
  });
  it('a success is audited as a manual assignment, and tells if the pull gave her another order first', async () => {
    rule('MANUAL', 'AGENTS_PICK');
    m.pullNextOrder.mockResolvedValue({ ok: true, orderId: 'held-for-her' });
    expect(await pickFromQueue(agent, 'o1')).toEqual({ ok: true, orderId: 'held-for-her', asked: 'o1', gotInstead: true });
    expect(m.logAudit).toHaveBeenCalledWith(expect.objectContaining({ action: 'CONFIRMATION_MANUAL_PICK', userId: 'ag', newData: expect.objectContaining({ reason: 'manual assignment' }) }));
  });
  it('the dealer hands the pull only the chosen order, by the pull’s own predicate', async () => {
    rule('MANUAL', 'AGENTS_PICK');
    m.pullNextOrder.mockImplementation(async (_s: unknown, _u: unknown, _c: unknown, _n: unknown, opts: { center: (tx: unknown, ask: unknown) => Promise<unknown> }) => {
      const tx = { order: { findFirst: vi.fn().mockResolvedValue({ id: 'o1' }) } };
      const dealt = await opts.center(tx, { scope: { companyId: 'c1', storeId: 's1' }, now: new Date(), forUserId: 'ag' });
      expect(dealt).toEqual({ id: 'o1', step: 'OLDEST', forced: false });
      expect(tx.order.findFirst.mock.calls[0][0].where.id).toBe('o1');
      return { ok: true, orderId: 'o1' };
    });
    expect(await pickFromQueue(agent, 'o1')).toMatchObject({ ok: true, gotInstead: false });
  });
});
