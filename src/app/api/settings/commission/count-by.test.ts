import { beforeEach, describe, expect, it, vi } from 'vitest';

/** «لكل قطعة / لكل طلب مسلّم» AT THE SAVE DOOR: only for أب سيل and كروس سيل; null (= every piece, as every old rule) unless the owner chose. */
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
const upsell = { name: 'أب سيل', appliesToRole: 'CONFIRMATION_AGENT', type: 'PER_ORDER', value: 500, currency: 'SYP', metric: 'UPSELL_UNITS', period: 'DAILY', effectiveFrom: '2026-12-13' };

beforeEach(() => {
  vi.resetAllMocks();
  requireContext.mockResolvedValue({ user: { id: 'u1' }, companyId: 'c1', storeId: 's1' });
  requirePermission.mockResolvedValue(undefined);
  db.commissionRule.create.mockImplementation(async ({ data }: { data: Record<string, unknown> }) => ({ id: 'r1', ...data, value: 500 }));
});

describe('the counting option', () => {
  it('أب سيل is a rule of its own metric with a fixed amount in the rule\'s currency, counted per delivered order when the owner says so', async () => {
    const res = await post({ ...upsell, countBy: 'ORDER' });
    expect(res.status).toBe(201);
    expect(db.commissionRule.create.mock.calls[0][0].data).toMatchObject({ metric: 'UPSELL_UNITS', type: 'PER_ORDER', value: 500, currency: 'SYP', countBy: 'ORDER' });
  });
  it('no choice is stored as null — the rule counts every piece, as every rule did before', async () => {
    expect((await post(upsell)).status).toBe(201);
    expect(db.commissionRule.create.mock.calls[0][0].data.countBy).toBeNull();
  });
  it('the cross-sell takes the same option', async () => {
    expect((await post({ ...upsell, metric: 'CROSS_SELL_UNITS', countBy: 'UNIT' })).status).toBe(201);
    expect(db.commissionRule.create.mock.calls[0][0].data).toMatchObject({ metric: 'CROSS_SELL_UNITS', countBy: 'UNIT' });
  });
  it('another metric cannot carry it (refused, nothing written); and a value that is not one of the two is refused', async () => {
    expect((await post({ ...upsell, metric: 'CONFIRMED_COUNT', countBy: 'ORDER' })).status).toBe(400);
    expect((await post({ ...upsell, countBy: 'WEIGHT' })).status).toBe(400);
    expect(db.commissionRule.create).not.toHaveBeenCalled();
  });
  it('أب سيل is a stated amount, never a percentage of the order\'s sale', async () => {
    expect((await post({ ...upsell, type: 'PERCENT', value: 5, currency: undefined })).status).toBe(400);
    expect(db.commissionRule.create).not.toHaveBeenCalled();
  });
  it('«مبلغ ثابت» (FIXED) is refused for أب سيل — it would pay the whole amount whatever the count (review of #738); «مبلغ لكل طلب» is the right type', async () => {
    const fixed = await post({ ...upsell, type: 'FIXED', value: 500 });
    expect(fixed.status).toBe(400);
    expect((await fixed.json()).error).toMatch(/مبلغ لكل طلب/);
    expect(db.commissionRule.create).not.toHaveBeenCalled();
    expect((await post({ ...upsell, type: 'PER_ORDER', value: 500 })).status).toBe(201);
  });
  it('FIXED stays what it is for every other metric (a target bonus is a fixed amount)', async () => {
    expect((await post({ ...upsell, metric: 'CROSS_SELL_UNITS', type: 'FIXED', value: 500 })).status).toBe(201);
  });
  it('a metric counted over a span cannot be «with every order»', async () => {
    expect((await post({ ...upsell, period: 'PER_ORDER' })).status).toBe(400);
  });
});
