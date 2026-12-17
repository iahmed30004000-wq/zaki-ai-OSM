import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * F-34 · A-110 — «اسحب الإنفاق» PULLS THE DAYS TOO.
 *
 * Every period but «كل الوقت» now reads the spend from the per-day rows (`ad_spend_days`). A press that refreshed only the campaign's
 * lifetime total (`syncAdSpend`) would change nothing she sees on «اليوم». So the button also runs the per-day pull
 * (`syncDailyAdSpend`) — the same store, behind the same key — and a failure of that pull is its own line, never a failed press.
 */

const { calls, dailyFails } = vi.hoisted(() => ({ calls: [] as { what: string; scope: unknown }[], dailyFails: { on: false } }));

vi.mock('@/lib/geo-context', () => ({
  requireContext: vi.fn(async () => ({ user: { id: 'u1' }, companyId: 'c1', storeId: 's1' })),
}));
vi.mock('@/lib/authorization', async (orig) => ({
  ...(await orig<typeof import('@/lib/authorization')>()),
  requirePermission: vi.fn(async (key: string) => {
    calls.push({ what: `permission:${key}`, scope: null });
    return { id: 'u1' };
  }),
}));
vi.mock('@/lib/audit', () => ({ logAudit: vi.fn() }));
vi.mock('@/lib/ads/sync', () => ({
  syncAdSpend: vi.fn(async (scope: unknown) => {
    calls.push({ what: 'lifetime', scope });
    return { updated: 2, accounts: [{ account: 'حساب', updated: 2, error: null }] };
  }),
}));
vi.mock('@/lib/ads/daily', () => ({
  syncDailyAdSpend: vi.fn(async (scope: unknown) => {
    calls.push({ what: 'daily', scope });
    if (dailyFails.on) throw new TypeError('boom');
    return { rows: 40, errors: [] };
  }),
}));

import { POST } from './route';

beforeEach(() => {
  calls.length = 0;
  dailyFails.on = false;
});

describe('«اسحب الإنفاق»', () => {
  it('runs the per-day pull for the same store, after the key is checked', async () => {
    const res = await POST();
    expect(res.status).toBe(200);
    expect(calls.map((c) => c.what), 'الأيام ما انسحبت').toEqual(['permission:campaigns.manage', 'lifetime', 'daily']);
    expect(calls[2].scope).toEqual({ companyId: 'c1', storeId: 's1' });
    expect(await res.json()).toMatchObject({ updated: 2, daily: { rows: 40, errors: [] } });
  });

  it('a per-day pull that throws is a line in the answer, not a failed press', async () => {
    dailyFails.on = true;
    const res = await POST();
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ updated: 2, daily: { rows: 0, errors: ['TypeError'] } });
  });
});
