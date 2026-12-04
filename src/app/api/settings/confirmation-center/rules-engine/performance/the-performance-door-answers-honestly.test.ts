import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * RE5b — THE PERFORMANCE DOOR (`…/rules-engine/performance`), through the real route, the real storage, the real windows and the real metrics; the database, the session and the desk are stand-ins.
 *
 * DEFINITION OF DONE it pins:
 *  1. PERMISSIONS: `rules_view` alone is answered (owner and read-only supervisor); an agent and an edit-only key are refused 403 and nothing is read;
 *  2. RATE LIMIT per person and per door (429 + Retry-After), a store is required (400), an unreadable document is an honest 409, a bad rule id / range is 400, an unknown rule 404;
 *  3. no `ruleId` lists the rules (ever active, active now, ended) from the document alone — no order is read; a rule never active answers `everActive: false` and no figures, reads nothing;
 *  4. a rule's figures: counts of the pulls its lines carry, the baseline of the same girl and cell, the small-sample verdict; names only with `users.view`, otherwise «الموظفة رقم N بالدور» and the name is nowhere in the JSON;
 *  5. NOTHING IS WRITTEN (no audit, no company update; the stand-in database has no write at all), and when the reader hit its cap the answer says so in a sentence;
 *  6. no customer field and no money in the answer or in the route's own source.
 */
const { row, granted, limiter, ctx, data, reads } = vi.hoisted(() => ({
  row: { settings: null as string | null },
  granted: new Set<string>(),
  limiter: { allowed: true, keys: [] as string[] },
  ctx: { storeId: 's1' as string },
  data: { lines: [] as { id: string; orderId: string; userId: string; createdAt: Date; metadata: string | null }[] },
  reads: { n: 0 },
}));
const companyUpdate = vi.fn();
const auditCalls = vi.fn();
vi.mock('@/lib/db', () => ({
  db: {
    company: { findUnique: async () => ({ settings: row.settings }), update: (...a: unknown[]) => companyUpdate(...a) },
    orderClaimHistory: {
      findMany: async (a: { take: number }) => (reads.n++, [...data.lines].sort((x, y) => y.createdAt.getTime() - x.createdAt.getTime()).slice(0, a.take)),
    },
    order: {
      findMany: async (a: { where: { id: { in: string[] } } }) =>
        a.where.id.in.map((id) => ({ id, confirmationStatus: Number(id.slice(1)) % 2 === 0 ? 'CONFIRMED' : 'NEW', shippingStatus: 'DELIVERED', source: 'WEB', productId: 'p1' })),
    },
    orderContactAttempt: {
      findMany: async (a: { where: { orderId: { in: string[] } } }) => a.where.orderId.in.map((orderId) => ({ orderId, createdAt: new Date('2026-12-02T09:15:00Z'), result: 'ANSWERED' })),
    },
    product: { findMany: async () => [{ id: 'p1', name: 'منتج تجريبي' }] },
  },
}));
vi.mock('@/lib/geo-context', () => ({
  requireContext: async () => ({ user: { id: 'viewer' }, companyId: 'c1', storeId: ctx.storeId, countryId: 'k1', country: { id: 'k1', timezone: 'UTC', workHoursStart: '09:00', workHoursEnd: '21:00', weekendDays: [] } }),
}));
vi.mock('@/lib/authorization', () => ({
  requirePermission: async (k: string) => {
    if (!granted.has(k)) throw new Error(`Forbidden: missing required permission ${k}`);
    return { id: 'viewer' };
  },
  can: (_u: unknown, k: string) => granted.has(k),
}));
vi.mock('@/lib/rate-limit', () => ({ rateLimit: (key: string) => (limiter.keys.push(key), { allowed: limiter.allowed, retryAfterSec: 9 }) }));
vi.mock('@/lib/audit', () => ({ logAudit: (...a: unknown[]) => auditCalls(...a) }));
vi.mock('@/lib/confirmation-center/desk-context', () => ({ readDeskAgents: async () => [{ id: 'u-sara', name: 'سارة الاختبار' }, { id: 'u-lina', name: 'لينا الاختبار' }] }));

import { GET } from './route';
import { LINE_CAP } from '@/lib/confirmation-center/rules-engine/performance/read';
import { EMPTY_ENGINE_DOCUMENT, type EngineDocument } from '@/lib/confirmation-center/rules-engine/model';

const SAVED = '2026-12-01T00:00:00.000Z';
const URL0 = 'http://x/api/settings/confirmation-center/rules-engine/performance';
const rule = (id: string, over: Record<string, unknown> = {}) => ({ id, nameAr: `قاعدة ${id}`, enabled: true, locked: false, blend: 'REPLACE', when: { kind: 'SCHEDULE', schedule: { kind: 'RECURRING', weekdays: [] } }, filters: null, then: [{ action: 'PULL', buckets: ['NEW'] }], limits: {}, end: null, oneOff: false, ...over });
const docWith = (over: Partial<EngineDocument> = {}): EngineDocument => ({ ...EMPTY_ENGINE_DOCUMENT, enabled: true, ...over });
const assigned = (ids: string[]) => ids.map((ruleId) => ({ id: `as-${ruleId}`, ruleId, userIds: ['u-sara', 'u-lina'], roleIds: [] }));
const plant = (current: EngineDocument) => {
  row.settings = JSON.stringify({ rulesEngine: { v: 1, stores: { s1: { v: 1, current, effectiveAt: SAVED, savedAt: SAVED, byUserId: 'someone', previous: [] } } } });
};
const TWO = docWith({ rules: [rule('r1'), rule('r2', { enabled: false })] as never, assignments: assigned(['r1', 'r2']) });
const meta = JSON.stringify({ why: 'NEW', engine: { rules: ['r1'] } });
const pulls = (n: number, user = 'u-sara') =>
  Array.from({ length: n }, (_, i) => ({ id: `l${i}`, orderId: `o${i}`, userId: user, createdAt: new Date(Date.UTC(2026, 11, 2, 9, 10) + i * 1000), metadata: meta }));
const json = async (res: Response): Promise<ReturnType<typeof JSON.parse>> => res.json();
const get = (qs = '') => GET(new Request(`${URL0}${qs}`));

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-10T12:00:00Z'));
  vi.clearAllMocks();
  row.settings = null;
  ctx.storeId = 's1';
  limiter.allowed = true;
  limiter.keys.length = 0;
  reads.n = 0;
  data.lines = [];
  granted.clear();
  for (const k of ['confirmation.rules_view', 'confirmation.rules_edit', 'users.view']) granted.add(k);
  plant(TWO);
});
afterEach(() => vi.useRealTimers());

describe('1 · the permission matrix', () => {
  it('the owner and a read-only supervisor are answered', async () => {
    expect((await get()).status).toBe(200);
    granted.clear();
    granted.add('confirmation.rules_view');
    expect((await get()).status).toBe(200);
  });

  it('an agent and an edit-only key are refused 403 and nothing is read', async () => {
    for (const keys of [['confirmation.pull', 'confirmation.work'], ['confirmation.rules_edit']]) {
      granted.clear();
      keys.forEach((k) => granted.add(k));
      expect((await get('?ruleId=r1')).status).toBe(403);
    }
    expect(reads.n).toBe(0);
  });
});

describe('2 · the refusals', () => {
  it('is rate limited per person and per door', async () => {
    limiter.allowed = false;
    const res = await get();
    expect(res.status).toBe(429);
    expect(res.headers.get('Retry-After')).toBe('9');
    expect(limiter.keys).toEqual(['confirmation-rules-engine-performance:viewer']);
  });
  it('a store is required, an unreadable document is 409, a bad id or range is 400, an unknown rule is 404', async () => {
    ctx.storeId = '';
    expect((await get()).status).toBe(400);
    ctx.storeId = 's1';
    row.settings = JSON.stringify({ rulesEngine: { v: 9 } });
    expect((await get()).status).toBe(409);
    plant(TWO);
    expect((await get('?ruleId=a%20b')).status).toBe(400);
    expect((await get('?ruleId=r1&from=nope')).status).toBe(400);
    expect((await get('?ruleId=r1&from=2026-12-09T00:00:00Z&to=2026-12-08T00:00:00Z')).status).toBe(400);
    const missing = await get('?ruleId=zzz');
    expect(missing.status).toBe(404);
    expect((await json(missing)).errorAr).toMatch(/[؀-ۿ]/);
    expect(reads.n).toBe(0);
  });
});

describe('3 · which rules the panel may speak about', () => {
  it('lists every rule with whether it was ever active — from the document alone', async () => {
    const body = await json(await get());
    expect(body.rules).toEqual([
      { ruleId: 'r1', nameAr: 'قاعدة r1', everActive: true, activeNow: true, ended: false },
      { ruleId: 'r2', nameAr: 'قاعدة r2', everActive: false, activeNow: false, ended: false },
    ]);
    expect(reads.n).toBe(0);
  });
  it('a rule never active answers so, with no figures and no order read', async () => {
    const body = await json(await get('?ruleId=r2'));
    expect(body).toMatchObject({ ruleId: 'r2', everActive: false, metrics: null, windows: [] });
    expect(reads.n).toBe(0);
  });
});

describe('4 · the figures', () => {
  it('a small cohort: six figures each with its formula, the verdict «عيّنة صغيرة», the girl by her seat number without users.view', async () => {
    data.lines = pulls(10);
    granted.delete('users.view');
    const text = await (await get('?ruleId=r1')).text();
    const body = JSON.parse(text);
    expect(body).toMatchObject({ ruleId: 'r1', everActive: true, activeNow: true, namesHidden: true, truncated: false, truncatedAr: null });
    expect(body.metrics.sample).toBe('SMALL');
    expect(body.metrics.figures.map((f: { key: string }) => f.key)).toEqual(['pulled', 'reached', 'confirmed', 'delivered', 'firstCall', 'perHour']);
    for (const f of body.metrics.figures) expect(f.ruleAr.length).toBeGreaterThan(10);
    expect(body.metrics.figures.find((f: { key: string }) => f.key === 'confirmed')).toMatchObject({ value: 50, verdictAr: 'عيّنة صغيرة', direction: null });
    expect(body.metrics.breakdowns.agent[0]).toMatchObject({ key: 'u-sara', labelAr: 'الموظفة رقم 1 بالدور', pulled: 10 });
    expect(text).not.toContain('سارة الاختبار');
    expect(text).not.toContain('لينا الاختبار');
  });
  it('with users.view the name is said', async () => {
    data.lines = pulls(10);
    const body = await json(await get('?ruleId=r1'));
    expect(body.namesHidden).toBe(false);
    expect(body.metrics.breakdowns.agent[0].labelAr).toBe('سارة الاختبار');
    expect(body.metrics.breakdowns.product[0].labelAr).toBe('منتج تجريبي');
  });
  it('a girl who has left the desk is «موظفة سابقة», never an id shown as a name', async () => {
    data.lines = pulls(3, 'u-gone');
    expect((await json(await get('?ruleId=r1'))).metrics.breakdowns.agent[0].labelAr).toBe('موظفة سابقة');
    data.lines = [...pulls(3, 'u-gone-b'), ...pulls(2, 'u-gone-a').map((l) => ({ ...l, id: `x${l.id}`, orderId: `x${l.orderId}` }))];
    const labels = (await json(await get('?ruleId=r1'))).metrics.breakdowns.agent.map((r: { key: string; labelAr: string }) => [r.key, r.labelAr]);
    expect(labels).toEqual([['u-gone-b', 'موظفة سابقة 2'], ['u-gone-a', 'موظفة سابقة 1']]);
  });
});

describe('5 · reads only, bounded', () => {
  it('writes nothing', async () => {
    data.lines = pulls(10);
    await get();
    await get('?ruleId=r1');
    expect(companyUpdate).not.toHaveBeenCalled();
    expect(auditCalls).not.toHaveBeenCalled();
  });
  it('past the reader’s cap the answer says so in a sentence', async () => {
    data.lines = pulls(LINE_CAP + 1);
    const body = await json(await get('?ruleId=r1'));
    expect(body.truncated).toBe(true);
    expect(body.truncatedAr).toMatch(/الأقدم ما انحسب/);
  });
});

describe('6 · no customer field and no money', () => {
  it('the route’s own source reads no amount, price, total or customer field', () => {
    const source = readFileSync(join(__dirname, 'route.ts'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    expect(source).not.toMatch(/\b(amount|price|totalAmount|total|currency|phone|address|customer|email)\b/i);
  });
  it('no key of the answer is a customer or money field', async () => {
    data.lines = pulls(10);
    const keys: string[] = [];
    const walk = (v: unknown) => {
      if (Array.isArray(v)) v.forEach(walk);
      else if (v && typeof v === 'object') Object.entries(v).forEach(([k, x]) => (keys.push(k), walk(x)));
    };
    walk(await json(await get('?ruleId=r1')));
    expect(keys.filter((k) => /amount|price|total|currency|phone|address|customer|email|cost|money/i.test(k))).toEqual([]);
  });
});
