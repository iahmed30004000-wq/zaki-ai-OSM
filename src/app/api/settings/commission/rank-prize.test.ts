import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * الجائزة اليومية (ج٥) AT THE SAVE DOOR: «أعلى مؤكِّدة باليوم تاخد ٥٠,٠٠٠» is one stated amount, daily, among the people of a role. Its numbers (places, measure, tie,
 * minimum) are the rule's own; the minimum opens at the owner's 10 and stays editable. Anything that would make it ambiguous is refused where it is written.
 */
const { db, requireContext, requirePermission } = vi.hoisted(() => ({
  db: { commissionRule: { create: vi.fn() }, user: { findFirst: vi.fn() } },
  requireContext: vi.fn(),
  requirePermission: vi.fn(),
}));
vi.mock('@/lib/db', () => ({ db }));
vi.mock('@/lib/geo-context', () => ({ requireContext: (...a: unknown[]) => requireContext(...a) }));
vi.mock('@/lib/authorization', () => ({ requirePermission: (...a: unknown[]) => requirePermission(...a) }));
vi.mock('@/lib/audit', () => ({ logAudit: vi.fn() }));

import { POST } from './route';

const post = (body: unknown) => POST(new Request('http://localhost/x', { method: 'POST', body: JSON.stringify(body) }));

const prize = {
  name: 'جائزة أعلى مؤكِّدة',
  appliesToRole: 'CONFIRMATION_AGENT',
  type: 'FIXED',
  value: 50000,
  metric: 'RANK_PRIZE',
  period: 'DAILY',
  rankTop: 1,
  effectiveFrom: '2026-12-13',
};

beforeEach(() => {
  vi.resetAllMocks();
  requireContext.mockResolvedValue({ user: { id: 'u1' }, companyId: 'c1', storeId: 's1' });
  requirePermission.mockResolvedValue(undefined);
  db.user.findFirst.mockResolvedValue({ id: '00000000-0000-4000-8000-000000000001' });
  db.commissionRule.create.mockImplementation(async ({ data }: { data: Record<string, unknown> }) => ({ id: 'r1', ...data, value: 50000 }));
});

describe('the daily prize rule', () => {
  it('is saved with the owner\'s defaults: confirmed count, split a tie, a minimum of 10', async () => {
    const res = await post(prize);
    expect(res.status).toBe(201);
    expect(db.commissionRule.create.mock.calls[0][0].data).toMatchObject({
      storeId: 's1', metric: 'RANK_PRIZE', period: 'DAILY', type: 'FIXED', rankTop: 1, rankMeasure: 'CONFIRMED_COUNT', rankTie: 'SPLIT', minOrders: 10, gateMinRate: null,
    });
  });

  it('keeps the numbers the owner typed', async () => {
    const res = await post({ ...prize, rankTop: 3, rankMeasure: 'SOURCED_COUNT', rankTie: 'ALL', minOrders: 25 });
    expect(res.status).toBe(201);
    expect(db.commissionRule.create.mock.calls[0][0].data).toMatchObject({ rankTop: 3, rankMeasure: 'SOURCED_COUNT', rankTie: 'ALL', minOrders: 25 });
  });

  it('a minimum of 0 is allowed (any day with something counted is ranked)', async () => {
    expect((await post({ ...prize, minOrders: 0 })).status).toBe(201);
    expect(db.commissionRule.create.mock.calls[0][0].data.minOrders).toBe(0);
  });

  it.each([
    ['no places', { rankTop: undefined }],
    ['a weekly span', { period: 'WEEKLY' }],
    ['a percentage', { type: 'PERCENT' }],
    ['a delivery-rate ranking', { rankMeasure: 'DELIVERY_RATE' }],
    ['«earliest» on a measure with no time', { rankMeasure: 'MULTI_UNIT_ORDERS', rankTie: 'EARLIEST' }],
    ['bands', { tiers: [{ from: 0, to: null, value: 1 }] }],
    ['one named person', { appliesToRole: null, appliesToUserId: '00000000-0000-4000-8000-000000000001' }],
  ])('refuses %s, and writes nothing', async (_why, over) => {
    const res = await post({ ...prize, ...over });
    expect(res.status).toBe(400);
    expect(db.commissionRule.create).not.toHaveBeenCalled();
  });

  it('another metric cannot carry prize fields', async () => {
    const res = await post({ name: 'x', appliesToRole: 'CONFIRMATION_AGENT', type: 'PER_ORDER', value: 1, metric: 'CONFIRMED_COUNT', period: 'DAILY', rankTop: 1, effectiveFrom: '2026-12-13' });
    expect(res.status).toBe(400);
    expect(db.commissionRule.create).not.toHaveBeenCalled();
  });
});
