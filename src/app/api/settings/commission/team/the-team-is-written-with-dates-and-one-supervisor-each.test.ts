import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * WHO IS UNDER WHOM (ج٤). The table is dated and append-only; a person is under ONE supervisor at a time (two would each take a percent of the same entry — the
 * same money paid twice); a supervisor is never her own member; the store comes from the session; only commission.manage writes.
 */
const { db, requireContext, requirePermission } = vi.hoisted(() => ({
  db: {
    commissionSupervision: { findMany: vi.fn(), count: vi.fn(), create: vi.fn(), findFirst: vi.fn(), updateMany: vi.fn() },
    commissionRule: { findFirst: vi.fn(), create: vi.fn() },
    user: { findMany: vi.fn(), findFirst: vi.fn() },
    $transaction: vi.fn(),
  },
  requireContext: vi.fn(),
  requirePermission: vi.fn(),
}));
vi.mock('@/lib/db', () => ({ db }));
vi.mock('@/lib/geo-context', () => ({ requireContext: (...a: unknown[]) => requireContext(...a) }));
vi.mock('@/lib/authorization', () => ({ requirePermission: (...a: unknown[]) => requirePermission(...a), can: () => true }));
vi.mock('@/lib/audit', () => ({ logAudit: vi.fn() }));

import { PATCH, POST } from './route';
import { storeDayStart, storeToday } from '@/lib/commission-team';
import { POST as POST_RULE } from './rule/route';

const A = '00000000-0000-4000-8000-00000000000a';
const R = '00000000-0000-4000-8000-00000000000b';
const S = '00000000-0000-4000-8000-00000000000c';
const TODAY = storeToday('Asia/Damascus');
const send = (fn: typeof POST, body: unknown, method = 'POST') => fn(new Request('http://localhost/x', { method, body: JSON.stringify(body) }));

beforeEach(() => {
  vi.resetAllMocks();
  requireContext.mockResolvedValue({ user: { id: 'owner' }, companyId: 'c1', storeId: 's1', country: { timezone: 'Asia/Damascus' } });
  requirePermission.mockResolvedValue(undefined);
  db.user.findMany.mockResolvedValue([{ id: A, name: 'عبير' }, { id: R, name: 'روضة' }]);
  db.commissionSupervision.findMany.mockResolvedValue([]);
  db.commissionSupervision.count.mockResolvedValue(0);
  db.commissionSupervision.create.mockImplementation(async ({ data }: { data: Record<string, unknown> }) => ({ id: 'x', ...data }));
  db.$transaction.mockImplementation(async (ops: Promise<unknown>[]) => Promise.all(ops));
});

describe('putting people under a supervisor', () => {
  it('writes one dated row per member, for THIS store, from the store\'s own midnight today', async () => {
    const res = await send(POST, { supervisorId: A, memberIds: [R], from: TODAY });
    expect(res.status).toBe(201);
    expect(requirePermission).toHaveBeenCalledWith('commission.manage');
    expect(db.commissionSupervision.create.mock.calls[0][0].data).toMatchObject({
      companyId: 'c1', storeId: 's1', supervisorId: A, memberId: R, validFrom: storeDayStart('Asia/Damascus', TODAY), createdById: 'owner',
    });
  });

  it('a supervisor is never under her own supervision', async () => {
    const res = await send(POST, { supervisorId: A, memberIds: [A], from: TODAY });
    expect(res.status).toBe(400);
    expect(db.commissionSupervision.create).not.toHaveBeenCalled();
  });

  it('a person already under somebody (open, or ending after the new start) is refused — one supervisor at a time', async () => {
    db.commissionSupervision.findMany.mockResolvedValue([{ memberId: R }]);
    const res = await send(POST, { supervisorId: A, memberIds: [R], from: TODAY });
    expect(res.status).toBe(409);
    expect((await res.json()).error).toContain('روضة');
    expect(db.commissionSupervision.create).not.toHaveBeenCalled();
    expect(db.commissionSupervision.findMany.mock.calls[0][0].where).toMatchObject({
      companyId: 'c1', storeId: 's1', memberId: { in: [R] }, OR: [{ validTo: null }, { validTo: { gt: storeDayStart('Asia/Damascus', TODAY) } }],
    });
  });

  it('a person who is not an active member of this company is refused', async () => {
    db.user.findMany.mockResolvedValue([{ id: A, name: 'عبير' }]);
    const res = await send(POST, { supervisorId: A, memberIds: [R], from: TODAY });
    expect(res.status).toBe(404);
  });

  it('a date that does not exist is refused', async () => {
    const res = await send(POST, { supervisorId: A, memberIds: [R], from: '2026-02-31' });
    expect(res.status).toBe(400);
  });
});

describe('what a manager cannot do to the money', () => {
  it('cannot back-date a supervision — a start in the past would share a ledger already settled', async () => {
    const res = await send(POST, { supervisorId: A, memberIds: [R], from: '2020-01-01' });
    expect(res.status).toBe(400);
    expect(db.commissionSupervision.create).not.toHaveBeenCalled();
  });

  it('cannot make themself the supervisor', async () => {
    requireContext.mockResolvedValue({ user: { id: A }, companyId: 'c1', storeId: 's1', country: { timezone: 'Asia/Damascus' } });
    const res = await send(POST, { supervisorId: A, memberIds: [R], from: TODAY });
    expect(res.status).toBe(403);
    expect(db.commissionSupervision.create).not.toHaveBeenCalled();
  });

  it('one level only: a supervisor under somebody, or a member who supervises, is refused', async () => {
    db.commissionSupervision.count.mockResolvedValue(1);
    const res = await send(POST, { supervisorId: A, memberIds: [R], from: TODAY });
    expect(res.status).toBe(409);
    expect(db.commissionSupervision.create).not.toHaveBeenCalled();
  });

  it('two saves at once: the database\'s own unique index refuses the second, and it is told so — not a 500', async () => {
    db.$transaction.mockRejectedValue(Object.assign(new Error('dup'), { code: 'P2002' }));
    const res = await send(POST, { supervisorId: A, memberIds: [R], from: TODAY });
    expect(res.status).toBe(409);
  });
});

describe('ending a supervision', () => {
  const row = { id: 'sv1', validFrom: new Date('2026-12-01T00:00:00Z'), validTo: null };
  it('sets its exclusive end to the start of the day after the last day — never edits or deletes the row', async () => {
    db.commissionSupervision.findFirst.mockResolvedValue(row);
    db.commissionSupervision.updateMany.mockResolvedValue({ count: 1 });
    const res = await send(PATCH, { supervisionId: '00000000-0000-4000-8000-0000000000d1', endsOn: '2026-12-20' }, 'PATCH');
    expect(res.status).toBe(200);
    expect(db.commissionSupervision.updateMany).toHaveBeenCalledWith({ where: { id: 'sv1', validTo: null }, data: { validTo: new Date('2026-12-20T21:00:00.000Z') } });
  });

  it('an already ended one is not ended twice (two people pressing at once end it once)', async () => {
    db.commissionSupervision.findFirst.mockResolvedValue(row);
    db.commissionSupervision.updateMany.mockResolvedValue({ count: 0 });
    const res = await send(PATCH, { supervisionId: '00000000-0000-4000-8000-0000000000d1', endsOn: '2026-12-20' }, 'PATCH');
    expect(res.status).toBe(409);
  });

  it('an end before its start is refused', async () => {
    db.commissionSupervision.findFirst.mockResolvedValue(row);
    const res = await send(PATCH, { supervisionId: '00000000-0000-4000-8000-0000000000d1', endsOn: '2026-11-20' }, 'PATCH');
    expect(res.status).toBe(400);
    expect(db.commissionSupervision.updateMany).not.toHaveBeenCalled();
  });
});

describe('the supervisor\'s percent', () => {
  beforeEach(() => {
    db.user.findFirst.mockResolvedValue({ id: A, name: 'عبير' });
    db.commissionRule.findFirst.mockResolvedValue(null);
    db.commissionRule.create.mockImplementation(async ({ data }: { data: Record<string, unknown> }) => ({ id: 'r1', ...data }));
  });

  it('is a rule of its own type for THIS store, naming nobody else, never read by the span accrual', async () => {
    const res = await send(POST_RULE, { supervisorId: A, percent: 20, effectiveFrom: TODAY });
    expect(res.status).toBe(201);
    expect(db.commissionRule.create.mock.calls[0][0].data).toMatchObject({
      storeId: 's1', type: 'TEAM_PERCENT', metric: 'TEAM_COMMISSION', period: 'PER_ORDER', value: 20, appliesToUserId: A,
    });
  });

  it('cannot be back-dated, written for oneself, or lose the race to a parallel save', async () => {
    expect((await send(POST_RULE, { supervisorId: A, percent: 20, effectiveFrom: '2020-01-01' })).status).toBe(400);
    requireContext.mockResolvedValue({ user: { id: A }, companyId: 'c1', storeId: 's1', country: { timezone: 'Asia/Damascus' } });
    expect((await send(POST_RULE, { supervisorId: A, percent: 20, effectiveFrom: TODAY })).status).toBe(403);
    requireContext.mockResolvedValue({ user: { id: 'owner' }, companyId: 'c1', storeId: 's1', country: { timezone: 'Asia/Damascus' } });
    db.commissionRule.create.mockRejectedValue(Object.assign(new Error('dup'), { code: 'P2002' }));
    expect((await send(POST_RULE, { supervisorId: A, percent: 20, effectiveFrom: TODAY })).status).toBe(409);
  });

  it('a percent outside 0.01–50, or with more than four decimals, is refused', async () => {
    for (const percent of [0, 51, -3, 20.00001]) {
      expect((await send(POST_RULE, { supervisorId: A, percent, effectiveFrom: TODAY })).status).toBe(400);
    }
    expect(db.commissionRule.create).not.toHaveBeenCalled();
  });

  it('a second percent for the same supervisor while one is in force is refused — two would each take theirs of the same entries', async () => {
    db.commissionRule.findFirst.mockResolvedValue({ id: 'old' });
    const res = await send(POST_RULE, { supervisorId: A, percent: 20, effectiveFrom: TODAY });
    expect(res.status).toBe(409);
    expect(db.commissionRule.create).not.toHaveBeenCalled();
  });
});
