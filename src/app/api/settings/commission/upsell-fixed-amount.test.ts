import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * PRE-RELEASE BLOCKER (#738): an أب سيل rule of the «fixed amount» type (FIXED) paid the WHOLE amount at the end of the day even when she raised nothing
 * (count 0). The save door now takes only the per-order / per-piece type for that metric, and says why.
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
const upsell = { name: 'أب سيل', appliesToRole: 'CONFIRMATION_AGENT', type: 'PER_ORDER', value: 500, currency: 'SYP', metric: 'UPSELL_UNITS', period: 'DAILY', effectiveFrom: '2026-12-13' };

beforeEach(() => {
  vi.resetAllMocks();
  requireContext.mockResolvedValue({ user: { id: 'u1' }, companyId: 'c1', storeId: 's1' });
  requirePermission.mockResolvedValue(undefined);
  db.commissionRule.create.mockImplementation(async ({ data }: { data: Record<string, unknown> }) => ({ id: 'r1', ...data, value: 500 }));
});

describe('أب سيل takes only the «per order / per piece» type', () => {
  it('a «fixed amount» أب سيل is refused — nothing is written — and the message says what is allowed', async () => {
    const res = await post({ ...upsell, type: 'FIXED' });
    expect(res.status).toBe(400);
    const { error } = await res.json();
    expect(error).toContain('لكل قطعة أو لكل طلب');
    expect(error).not.toContain('(لكل قطعة أو لكل طلب) —'); // the old, self-contradicting sentence is gone
    expect(db.commissionRule.create).not.toHaveBeenCalled();
  });
  it('the percentage stays refused, the per-order type is still saved (both counting options)', async () => {
    expect((await post({ ...upsell, type: 'PERCENT', value: 5, currency: undefined })).status).toBe(400);
    expect((await post({ ...upsell, countBy: 'UNIT' })).status).toBe(201);
    expect((await post({ ...upsell, countBy: 'ORDER' })).status).toBe(201);
  });
  it('another metric may still be a fixed amount (the rule is the metric\'s, not the type\'s)', async () => {
    expect((await post({ ...upsell, metric: 'CONFIRMED_COUNT', type: 'FIXED', countBy: undefined })).status).toBe(201);
  });
});
