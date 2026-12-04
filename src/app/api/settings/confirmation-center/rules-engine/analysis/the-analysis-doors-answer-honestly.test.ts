import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * RE5c1 — THE ANALYSIS DOORS (`analysis/heatmap`, `analysis/compare`) through the real routes, the real reader, storage and pure functions; the database, session and desk are stand-ins.
 *
 * DEFINITION OF DONE: 1. `rules_view` alone is answered, an agent and an edit-only key are 403 with nothing read · 2. rate limit per person and door (429), a store is required, an unreadable document 409,
 * a bad range / id / kind 400, an unknown or equal arm refused in Arabic · 3. the heatmap: cells with numerator/denominator, the rule overlaid, the sentence, «عيّنة صغيرة» · 4. compare: figures side by side,
 * verdict only with both ≥ 30, a plan = its rules' union · 5. NOTHING IS WRITTEN, the reader's cap is said · 6. no customer field, no money, in the answers or the sources.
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
    orderClaimHistory: { findMany: async (a: { take: number }) => (reads.n++, [...data.lines].sort((x, y) => y.createdAt.getTime() - x.createdAt.getTime()).slice(0, a.take)) },
    order: { findMany: async (a: { where: { id: { in: string[] } } }) => a.where.id.in.map((id) => ({ id, confirmationStatus: Number(id.slice(1)) % 2 === 0 ? 'CONFIRMED' : 'NEW', shippingStatus: 'DELIVERED', source: 'WEB', productId: null })) },
    orderContactAttempt: { findMany: async () => [] },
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

import { GET as heatmap } from './heatmap/route';
import { GET as compare } from './compare/route';
import { LINE_CAP } from '@/lib/confirmation-center/rules-engine/performance/read';
import { EMPTY_ENGINE_DOCUMENT, type EngineDocument } from '@/lib/confirmation-center/rules-engine/model';

const SAVED = '2026-12-01T00:00:00.000Z';
const BASE = 'http://x/api/settings/confirmation-center/rules-engine/analysis';
const rule = (id: string) => ({ id, nameAr: `قاعدة ${id}`, enabled: true, locked: false, blend: 'REPLACE', when: { kind: 'SCHEDULE', schedule: { kind: 'RECURRING', weekdays: [] } }, filters: null, then: [{ action: 'PULL', buckets: ['NEW'] }], limits: {}, end: null, oneOff: false });
const DOC: EngineDocument = { ...EMPTY_ENGINE_DOCUMENT, enabled: true, rules: [rule('r1'), rule('r2'), rule('r3')] as never, plans: [{ id: 'p1', nameAr: 'خطة 1', enabled: true, ruleIds: ['r1', 'r3'] }, { id: 'p2', nameAr: 'خطة 2', enabled: true, ruleIds: ['r2'] }] };
const plant = () => {
  row.settings = JSON.stringify({ rulesEngine: { v: 1, stores: { s1: { v: 1, current: DOC, effectiveAt: SAVED, savedAt: SAVED, byUserId: 'someone', previous: [] } } } });
};
/** Dec 2026: the 1st is a Tuesday (weekday 2). `perCell` orders in each of 4 cells (hours 9, 10 × Tue, Wed) dealt by `ruleId`; order ids are even = confirmed. */
let n = 0;
const dealt = (ruleId: string, perCell: number) =>
  [9, 10].flatMap((h) => [1, 2].flatMap((d) => Array.from({ length: perCell }, (_, i) => ({ id: `l${n}`, orderId: `o${n++}`, userId: 'u1', createdAt: new Date(Date.UTC(2026, 11, d, h, i % 50)), metadata: JSON.stringify({ why: 'NEW', engine: { rules: [ruleId] } }) }))));
const json = async (res: Response): Promise<ReturnType<typeof JSON.parse>> => res.json();
const H = (qs = '') => heatmap(new Request(`${BASE}/heatmap${qs}`));
const C = (qs = '') => compare(new Request(`${BASE}/compare${qs}`));

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-10T12:00:00Z'));
  vi.clearAllMocks();
  ctx.storeId = 's1';
  limiter.allowed = true;
  limiter.keys.length = 0;
  reads.n = 0;
  n = 0;
  data.lines = [];
  granted.clear();
  for (const k of ['confirmation.rules_view', 'confirmation.rules_edit', 'users.view']) granted.add(k);
  plant();
});
afterEach(() => vi.useRealTimers());

describe('1 · permissions', () => {
  it('owner and read-only supervisor are answered; an agent and an edit-only key are 403 and nothing is read', async () => {
    expect((await H()).status).toBe(200);
    granted.clear();
    granted.add('confirmation.rules_view');
    expect((await H()).status).toBe(200);
    expect((await C('?a=r1&b=r2')).status).toBe(200);
    for (const keys of [['confirmation.pull', 'confirmation.work'], ['confirmation.rules_edit']]) {
      granted.clear();
      keys.forEach((k) => granted.add(k));
      reads.n = 0;
      expect((await H()).status).toBe(403);
      expect((await C('?a=r1&b=r2')).status).toBe(403);
      expect(reads.n).toBe(0);
    }
  });
});

describe('2 · refusals', () => {
  it('rate limit per person and door, a store, an unreadable document', async () => {
    limiter.allowed = false;
    const res = await H();
    expect(res.status).toBe(429);
    expect(res.headers.get('Retry-After')).toBe('9');
    expect(limiter.keys).toEqual(['confirmation-rules-engine-analysis-heatmap:viewer']);
    await C('?a=r1&b=r2');
    expect(limiter.keys[1]).toBe('confirmation-rules-engine-analysis-compare:viewer');
    limiter.allowed = true;
    ctx.storeId = '';
    expect((await H()).status).toBe(400);
    ctx.storeId = 's1';
    row.settings = JSON.stringify({ rulesEngine: { v: 9 } });
    expect((await H()).status).toBe(409);
    expect(reads.n).toBe(0);
  });
  it('bad range, bad id / kind, equal arms, unknown arms — each in Arabic, nothing read', async () => {
    expect((await H('?from=nope')).status).toBe(400);
    expect((await H('?from=2026-12-09T00:00:00Z&to=2026-12-08T00:00:00Z')).status).toBe(400);
    expect((await C('?a=r1&b=a%20b')).status).toBe(400);
    expect((await C('?a=r1&b=r2&kind=zzz')).status).toBe(400);
    const same = await C('?a=r1&b=r1');
    expect(same.status).toBe(400);
    expect((await json(same)).errorAr).toMatch(/[؀-ۿ]/);
    expect((await C('?a=r1&b=nope')).status).toBe(404);
    expect((await C('?kind=plan&a=p1&b=r2')).status).toBe(404);
    expect(reads.n).toBe(0);
  });
});

describe('3 · the heatmap', () => {
  it('cells with numerator/denominator, the rule overlaid, the sentence, the small-sample words and the formula', async () => {
    data.lines = [...dealt('r1', 10)];
    const body = await json(await H());
    expect(body.heatmap.ruleAr).toContain('÷');
    expect(body.heatmap.hours).toEqual([9, 10]);
    const cell = body.heatmap.cells.find((c: { hour: number; weekday: number }) => c.hour === 9 && c.weekday === 2);
    expect(cell).toMatchObject({ pulled: 10, sample: 'SMALL', topRuleId: 'r1', topRuleNameAr: 'قاعدة r1' });
    expect(cell.sentenceAr).toMatch(/^الثلاثاء 09:00 — \d+% تأكيد من 10 طلب — بقاعدة قاعدة r1 — عيّنة صغيرة$/);
    expect(body.truncated).toBe(false);
  });
});

describe('4 · compare', () => {
  it('small samples: figures yes, verdict no', async () => {
    data.lines = [...dealt('r1', 5), ...dealt('r2', 5)];
    const body = await json(await C('?a=r1&b=r2'));
    expect(body.comparison).toMatchObject({ status: 'OK', winner: null, verdictAr: 'عيّنة صغيرة — ما في حكم', sharedCells: 4 });
    expect(body.comparison.rows.map((r: { key: string }) => r.key)).toContain('confirmed');
  });
  it('enough samples give a verdict sentence; two plans compare the union of their rules', async () => {
    data.lines = [...dealt('r1', 10), ...dealt('r3', 10), ...dealt('r2', 10)];
    const body = await json(await C('?kind=plan&a=p1&b=p2'));
    expect(body.comparison.a).toMatchObject({ labelAr: 'خطة 1', orders: 80 });
    expect(body.comparison.b.orders).toBe(40);
    expect(body.comparison.verdictAr.length).toBeGreaterThan(10);
  });
});

describe('5 · reads only, bounded', () => {
  it('writes nothing and says so when the reader hit its cap', async () => {
    data.lines = Array.from({ length: LINE_CAP + 1 }, (_, i) => ({ id: `l${i}`, orderId: `o${i}`, userId: 'u1', createdAt: new Date(Date.UTC(2026, 11, 2, 9, 10) + i * 1000), metadata: null }));
    const body = await json(await H());
    expect(body.truncatedAr).toMatch(/الأقدم ما انحسب/);
    expect(companyUpdate).not.toHaveBeenCalled();
    expect(auditCalls).not.toHaveBeenCalled();
  });
});

describe('6 · no customer field and no money', () => {
  it('the routes and the shared reader read no amount, price, total or customer field', () => {
    for (const file of ['heatmap/route.ts', 'compare/route.ts', 'read-analysis.ts']) {
      const source = readFileSync(join(__dirname, file), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
      expect(source, file).not.toMatch(/\b(amount|price|totalAmount|total|currency|phone|address|customer|email)\b/i);
    }
  });
});
