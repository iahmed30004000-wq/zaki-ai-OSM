import { beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';

/** GET /api/confirmation/shughli/standing (ج٦): the desk's own key, the person is the session's, and she is told her figure and the leader's number — no colleague's name, nothing written. */
const { held, cachedPrizeStandings, teamShareOf, cachedMySalesOf } = vi.hoisted(() => ({ held: { keys: new Set<string>() }, cachedPrizeStandings: vi.fn(), teamShareOf: vi.fn(), cachedMySalesOf: vi.fn() }));
vi.mock('@/lib/db', () => ({ db: {} }));
vi.mock('@/lib/geo-context', () => ({ requireContext: async () => ({ user: { id: 'me' }, companyId: 'c1', storeId: 's1' }) }));
vi.mock('@/lib/authorization', () => ({
  requirePermission: async (k: string) => {
    if (!held.keys.has(k)) throw new Error(`Forbidden: missing required permission ${k}`);
  },
}));
vi.mock('@/lib/commission-standing', async (orig) => ({ ...(await orig<typeof import('@/lib/commission-standing')>()), cachedPrizeStandings, teamShareOf, cachedMySalesOf }));

import { GET } from './route';

const row = (userId: string, name: string, count: number, place: number | null, prizes: number) => ({ userId, name, count, place, prizes });
const standing = {
  ruleId: 'r1', ruleName: 'جائزة', value: 50000, currency: 'SYP', top: 1, measure: 'CONFIRMED_COUNT', tie: 'SPLIT', minOrders: 10,
  rows: [row('salwa', 'سلوى', 22, 1, 1), row('me', 'أنا', 18, 2, 0)],
};

beforeEach(() => {
  vi.clearAllMocks();
  held.keys = new Set(['confirmation.work']);
  cachedPrizeStandings.mockResolvedValue([standing]);
  teamShareOf.mockResolvedValue(null);
  cachedMySalesOf.mockResolvedValue([]);
});

describe('the standing at the desk', () => {
  it('is hers: her figure, her place, the leader\'s number — and no colleague\'s name anywhere', async () => {
    const res = await GET();
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.prizes).toEqual([expect.objectContaining({ count: 18, place: 2, leaderCount: 22, prizes: 0 })]);
    expect(JSON.stringify(body)).not.toContain('سلوى');
    expect(teamShareOf).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ userId: 'me' }));
    // her own أب سيل / كروس سيل — asked for HER (the session's person), never for anybody else
    expect(cachedMySalesOf).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ userId: 'me', companyId: 'c1', storeId: 's1' }));
    expect(body.sales).toEqual([]);
  });

  it('a person the ranking does not hold gets no prize line', async () => {
    cachedPrizeStandings.mockResolvedValue([{ ...standing, rows: [row('salwa', 'سلوى', 22, 1, 1)] }]);
    expect((await (await GET()).json()).prizes).toEqual([]);
  });

  it('refuses whoever does not hold the desk key, before reading anything', async () => {
    held.keys = new Set();
    expect((await GET()).status).toBe(403);
    expect(cachedPrizeStandings).not.toHaveBeenCalled();
  });

  it('reads the session only, and writes nothing', () => {
    const src = readFileSync(path.join(process.cwd(), 'src/app/api/confirmation/shughli/standing/route.ts'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    expect(src).not.toMatch(/searchParams|req\.|request\./);
    expect(src).not.toMatch(/\.(create|update|delete|upsert)\b/);
    expect(src).toContain("requirePermission('confirmation.work')");
  });
});
