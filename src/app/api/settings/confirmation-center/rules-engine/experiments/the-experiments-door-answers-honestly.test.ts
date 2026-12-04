import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * RE5c2 — THE EXPERIMENTS DOOR (`…/rules-engine/experiments`) through the real route, storage and judge; the database, session and desk are stand-ins. (The real chain — start, the pull alternating,
 * the end by itself, cancel, the audit lines — is `the-experiment-alternates-in-the-real-pull.test.ts`.)
 *
 * DEFINITION OF DONE: 1. GET answers `rules_view` alone (owner and read-only supervisor, who sees results but `canEdit: false`); an agent and an edit-only key are 403 and nothing is read; POST needs `rules_edit`
 * (a supervisor with the view key only is 403) · 2. rate limits per person and door · a store is required · an unreadable document is 409 · an unknown action / a bad body is 400 in Arabic · an unknown experiment 404 ·
 * 3. GET lists the experiments with their verdict («لسا ما كمّلت عيّنة كافية» before the days and the sample) and writes nothing · 4. no customer field and no money in the answer or the source.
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
    order: { findMany: async (a: { where: { id: { in: string[] } } }) => a.where.id.in.map((id) => ({ id, confirmationStatus: 'CONFIRMED', shippingStatus: 'DELIVERED', source: 'WEB', productId: null })) },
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

import { GET, POST } from './route';
import { EMPTY_ENGINE_DOCUMENT, type EngineDocument } from '@/lib/confirmation-center/rules-engine/model';

const SAVED = '2026-12-01T00:00:00.000Z';
const rule = (id: string) => ({ id, nameAr: `قاعدة ${id}`, enabled: true, locked: false, blend: 'REPLACE', when: { kind: 'SCHEDULE', schedule: { kind: 'RECURRING', weekdays: [] } }, filters: null, then: [{ action: 'PULL', buckets: ['NEW'] }], limits: {}, end: null, oneOff: false });
const EXP = { id: 't1', nameAr: 'تجربة', ruleAId: 'r1', ruleBId: 'r2', armRuleIds: { a: ['exp-t1-d1-a'], b: ['exp-t1-d2-b'] }, startDate: '2026-12-09', days: 2, status: 'RUNNING' };
const DOC: EngineDocument = { ...EMPTY_ENGINE_DOCUMENT, enabled: true, rules: [rule('r1'), rule('r2'), rule('exp-t1-d1-a'), rule('exp-t1-d2-b')] as never, experiments: [EXP] as never };
const plant = (current: EngineDocument = DOC) => {
  row.settings = JSON.stringify({ rulesEngine: { v: 1, stores: { s1: { v: 1, current, effectiveAt: SAVED, savedAt: SAVED, byUserId: 'someone', previous: [] } } } });
};
const json = async (res: Response): Promise<ReturnType<typeof JSON.parse>> => res.json();
const post = (body: unknown) => POST(new Request('http://x/api/settings/confirmation-center/rules-engine/experiments', { method: 'POST', body: JSON.stringify(body) }));

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-10T12:00:00Z')); // the experiment's two days (9th and 10th) — the last one is today
  vi.clearAllMocks();
  ctx.storeId = 's1';
  limiter.allowed = true;
  limiter.keys.length = 0;
  reads.n = 0;
  data.lines = [];
  granted.clear();
  for (const k of ['confirmation.rules_view', 'confirmation.rules_edit', 'users.view']) granted.add(k);
  plant();
});
afterEach(() => vi.useRealTimers());

describe('1 · permissions', () => {
  it('GET: owner and read-only supervisor answered (the supervisor cannot edit); an agent and an edit-only key are 403 and nothing is read', async () => {
    expect((await json(await GET())).canEdit).toBe(true);
    granted.clear();
    granted.add('confirmation.rules_view');
    const sup = await GET();
    expect(sup.status).toBe(200);
    expect((await json(sup)).canEdit).toBe(false);
    for (const keys of [['confirmation.pull', 'confirmation.work'], ['confirmation.rules_edit']]) {
      granted.clear();
      keys.forEach((k) => granted.add(k));
      reads.n = 0;
      expect((await GET()).status).toBe(403);
      expect(reads.n).toBe(0);
    }
  });
  it('POST: needs rules_edit — a supervisor with the view key only, and an agent, are 403 and nothing is written', async () => {
    for (const keys of [['confirmation.rules_view'], ['confirmation.pull', 'confirmation.work']]) {
      granted.clear();
      keys.forEach((k) => granted.add(k));
      expect((await post({ action: 'cancel', id: 't1' })).status).toBe(403);
    }
    expect(companyUpdate).not.toHaveBeenCalled();
    expect(auditCalls).not.toHaveBeenCalled();
  });
});

describe('2 · refusals, in Arabic', () => {
  it('rate limits per person and door, a store, an unreadable document', async () => {
    limiter.allowed = false;
    const res = await GET();
    expect(res.status).toBe(429);
    expect(res.headers.get('Retry-After')).toBe('9');
    expect(limiter.keys).toEqual(['confirmation-rules-engine-experiments:viewer']);
    const write = await post({ action: 'cancel', id: 't1' });
    expect(write.status).toBe(429);
    expect(limiter.keys[1]).toBe('confirmation-rules-engine-experiments-save:viewer');
    limiter.allowed = true;
    ctx.storeId = '';
    expect((await GET()).status).toBe(400);
    expect((await post({ action: 'cancel', id: 't1' })).status).toBe(400);
    ctx.storeId = 's1';
    row.settings = JSON.stringify({ rulesEngine: { v: 9 } });
    expect((await GET()).status).toBe(409);
    expect((await post({ action: 'cancel', id: 't1' })).status).toBe(409);
  });
  it('an unknown action, a bad body, an unknown or finished experiment', async () => {
    const arabic = /[؀-ۿ]/;
    for (const body of [{ action: 'zzz' }, null, { action: 'cancel' }, { action: 'cancel', id: 'a b' }, { action: 'start', nameAr: 'x' }, { action: 'start', nameAr: 'x', ruleAId: 'r1', ruleBId: 'r2', startDate: '2026-12-10', days: 3, extra: 1 }]) {
      const res = await post(body);
      expect(res.status, JSON.stringify(body)).toBe(400);
      expect((await json(res)).errorAr).toMatch(arabic);
    }
    const missing = await post({ action: 'cancel', id: 'zzz' });
    expect(missing.status).toBe(404);
    expect((await json(missing)).errorAr).toMatch(arabic);
    plant({ ...DOC, experiments: [{ ...EXP, status: 'ENDED' }] as never });
    expect((await post({ action: 'cancel', id: 't1' })).status).toBe(409);
    plant({ ...DOC, enabled: false });
    const off = await post({ action: 'start', nameAr: 'x', ruleAId: 'r1', ruleBId: 'r2', startDate: '2026-12-10', days: 3 });
    expect(off.status).toBe(409);
    expect((await json(off)).errorAr).toMatch(arabic);
    expect(companyUpdate).not.toHaveBeenCalled();
  });
});

describe('3 · the list and its verdicts', () => {
  it('no experiment: an empty list and no order read; the rules to pick from exclude the generated ones', async () => {
    plant({ ...DOC, experiments: undefined });
    const body = await json(await GET());
    expect(body).toMatchObject({ experiments: [], engineEnabled: true });
    expect(body.rules.map((r: { ruleId: string }) => r.ruleId)).toEqual(['r1', 'r2']);
    expect(reads.n).toBe(0);
  });
  it('a running one: its verdict waits («لسا ما كمّلت عيّنة كافية») with the days left and the sample sizes; nothing is written', async () => {
    data.lines = Array.from({ length: 5 }, (_, i) => ({ id: `l${i}`, orderId: `o${i}`, userId: 'u1', createdAt: new Date(Date.UTC(2026, 11, 9, 10, i)), metadata: JSON.stringify({ why: 'NEW', engine: { rules: ['exp-t1-d1-a'] } }) }));
    const body = await json(await GET());
    const [e] = body.experiments;
    expect(e).toMatchObject({ id: 't1', lastDay: '2026-12-10', ruleANameAr: 'قاعدة r1', ruleBNameAr: 'قاعدة r2' });
    expect(e.verdict).toMatchObject({ state: 'WAITING', winner: null, daysLeft: 1, a: { orders: 5, enough: false }, b: { orders: 0, enough: false } });
    expect(e.verdict.verdictAr).toContain('لسا ما كمّلت عيّنة كافية');
    expect(e.verdict.ruleAr).toContain('÷');
    expect(companyUpdate).not.toHaveBeenCalled();
    expect(auditCalls).not.toHaveBeenCalled();
  });
});

describe('4 · no customer field and no money', () => {
  it('the route reads no amount, price, total or customer field', () => {
    const source = readFileSync(join(__dirname, 'route.ts'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    expect(source).not.toMatch(/\b(amount|price|totalAmount|total|currency|phone|address|customer|email)\b/i);
  });
});
