import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * «الأيام المسحوبة» + «اسحب آخر N يوم» (26/12): the screen says how many days of spend each ad account holds, and pulls more by hand with HER number
 * (7–90) through the same pull the schedule runs. A press writes no more than the pull writes; two presses a minute at most.
 */
const { db, syncDaily, audits, limit } = vi.hoisted(() => ({
  db: { adAccount: { findMany: vi.fn() }, adSpendDay: { groupBy: vi.fn() } },
  syncDaily: vi.fn(),
  audits: [] as Record<string, any>[],
  limit: { allowed: true },
}));
vi.mock('@/lib/db', () => ({ db }));
vi.mock('@/lib/geo-context', () => ({ requireContext: async () => ({ user: { id: 'u1' }, companyId: 'c1', storeId: 's1' }) }));
vi.mock('@/lib/authorization', () => ({ requirePermission: async () => undefined }));
vi.mock('@/lib/audit', () => ({ logAudit: async (a: Record<string, any>) => void audits.push(a) }));
vi.mock('@/lib/rate-limit', () => ({ rateLimit: () => ({ allowed: limit.allowed, remaining: 0, retryAfterSec: 42 }) }));
vi.mock('@/lib/ads/daily', async (orig) => ({ ...(await orig<typeof import('@/lib/ads/daily')>()), syncDailyAdSpend: (...a: unknown[]) => syncDaily(...a) }));

import { GET, POST } from './route';

const day = (iso: string) => new Date(`${iso}T00:00:00.000Z`);
const post = (body: unknown) => POST(new Request('http://x', { method: 'POST', body: JSON.stringify(body) }));

beforeEach(() => {
  vi.clearAllMocks();
  audits.length = 0;
  limit.allowed = true;
  db.adAccount.findMany.mockResolvedValue([
    { id: 'a1', accountName: 'كيوان سوريا', accountId: 'act_1', platform: 'META' },
    { id: 'a2', accountName: null, accountId: 'act_2', platform: 'META' },
  ]);
  db.adSpendDay.groupBy.mockResolvedValue([
    { adAccountId: 'a1', date: day('2026-12-20'), _max: { pulledAt: new Date('2026-12-26T06:00:00Z') } },
    { adAccountId: 'a1', date: day('2026-12-26'), _max: { pulledAt: new Date('2026-12-26T06:00:00Z') } },
    { adAccountId: 'a1', date: day('2026-12-24'), _max: { pulledAt: new Date('2026-12-26T06:00:00Z') } },
  ]);
  syncDaily.mockResolvedValue({ rows: 120, errors: [] });
});

describe('the days an account holds', () => {
  it('says, per account, how many days, from which to which, how wide the span is, and when it was pulled — an account with none says zero', async () => {
    const body = await (await GET()).json();
    // Bounded: the whole history of a store is never scanned for a card (400 days back).
    const where = db.adSpendDay.groupBy.mock.calls[0][0].where as { storeId: string; date: { gte: Date } };
    expect(Date.now() - where.date.gte.getTime()).toBeGreaterThan(399 * 86_400_000);
    expect(Date.now() - where.date.gte.getTime()).toBeLessThan(401 * 86_400_000);
    expect(body.limits).toEqual({ min: 7, max: 90, default: 31 });
    expect(body.accounts).toEqual([
      { id: 'a1', name: 'كيوان سوريا', platform: 'META', days: 3, firstDay: '2026-12-20', lastDay: '2026-12-26', spanDays: 7, pulledAt: '2026-12-26T06:00:00.000Z' },
      { id: 'a2', name: 'act_2', platform: 'META', days: 0, firstDay: null, lastDay: null, spanDays: 0, pulledAt: null },
    ]);
  });
});

describe('the hand pull', () => {
  it('pulls HER number of days through the schedule’s own pull, for this store, and records it', async () => {
    const res = await post({ days: 60 });
    expect(res.status).toBe(200);
    expect(syncDaily).toHaveBeenCalledWith({ companyId: 'c1', storeId: 's1' }, expect.any(Date), { days: 60 });
    expect(await res.json()).toEqual({ days: 60, rows: 120, errors: [] });
    expect(audits[0]).toMatchObject({ action: 'CAMPAIGN_SPEND_DAYS_PULLED', newData: { days: 60, rows: 120, errors: 0, truncated: 0 } });
  });

  it('her number is clamped (7–90), and anything else is the default 31', async () => {
    for (const [sent, got] of [[3, 7], [400, 90], ['x', 31], [undefined, 31], [45, 45]] as const) {
      syncDaily.mockClear();
      await post({ days: sent });
      expect((syncDaily.mock.calls[0][2] as { days: number }).days, String(sent)).toBe(got);
    }
  });

  it('a cut answer is told: the accounts named, and the audit counts them', async () => {
    syncDaily.mockResolvedValue({ rows: 5, errors: [], truncated: ['كيوان سوريا'] });
    const body = await (await post({ days: 90 })).json();
    expect(body.truncated).toEqual(['كيوان سوريا']);
    expect(audits[0].newData.truncated).toBe(1);
  });

  it('NEGATIVE: past two presses a minute it pulls nothing and says how long to wait', async () => {
    limit.allowed = false;
    const res = await post({ days: 31 });
    expect(res.status).toBe(429);
    expect(res.headers.get('Retry-After')).toBe('42');
    expect(syncDaily).not.toHaveBeenCalled();
  });
});
