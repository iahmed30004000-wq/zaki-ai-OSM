import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * RE5a1 — THE DRY-RUN DOOR (`POST …/rules-engine/dry-run`) and THE DRAFT-AWARE DAY TABLE (`POST …/rules-engine/day-table`), through the real routes, the real storage, the real reader and the real
 * simulation; the database, the session and the desk are stand-ins.
 *
 * DEFINITION OF DONE it pins:
 *  1. PERMISSIONS: the owner and a read-only supervisor (`rules_view` only) are answered; an agent without `rules_view` is refused 403 and nothing is read;
 *  2. the draft is compared with the document IN FORCE; with no draft the PENDING one; with neither an honest 409; a draft that does not read is 400; the day can only be «YESTERDAY»;
 *  3. NAMES only with `users.view`; NO order id leaves the door; nothing is written (no company update, no audit row);
 *  4. RATE LIMIT: six a minute per person (429 + Retry-After); a time budget with its own Arabic sentence (504); the reader's truncation said in words; a day with nothing to replay says so;
 *  5. the day table's POST builds the same table from an UNSAVED document and saves nothing.
 */
const { row, granted, limiter, desk, data, written } = vi.hoisted(() => ({
  row: { settings: null as string | null },
  granted: new Set<string>(),
  limiter: { allowed: true, calls: [] as { key: string; limit: number }[] },
  desk: { agents: [{ id: 'u-sara', name: 'سارة الاختبار' }, { id: 'u-lina', name: 'لينا الاختبار' }] as { id: string; name: string }[] },
  data: { lines: [] as unknown[], orders: [] as unknown[] },
  written: { n: 0 },
}));

vi.mock('@/lib/db', () => ({
  db: {
    company: { findUnique: async () => ({ settings: row.settings }), update: () => (written.n++, {}) },
    orderClaimHistory: { findMany: async () => data.lines },
    order: { findMany: async () => data.orders },
  },
}));
vi.mock('@/lib/geo-context', () => ({
  requireContext: async () => ({ user: { id: 'viewer' }, companyId: 'c1', storeId: 's1', countryId: 'k1', country: { id: 'k1', timezone: 'UTC', workHoursStart: '00:00', workHoursEnd: '23:59', weekendDays: [] } }),
}));
vi.mock('@/lib/authorization', () => ({
  requirePermission: async (k: string) => {
    if (!granted.has(k)) throw new Error(`Forbidden: missing required permission ${k}`);
    return { id: 'viewer' };
  },
  can: (_u: unknown, k: string) => granted.has(k),
}));
vi.mock('@/lib/rate-limit', () => ({ rateLimit: (key: string, limit: number) => (limiter.calls.push({ key, limit }), { allowed: limiter.allowed, retryAfterSec: 9 }) }));
vi.mock('@/lib/audit', () => ({ logAudit: () => void written.n++ }));
vi.mock('@/lib/confirmation-queue', () => ({ readReturnsMode: async () => null }));
vi.mock('@/lib/confirmation-center/desk-context', () => ({ readDeskAgents: async () => desk.agents.map((a) => ({ ...a, workFrom: 0, workTo: 1439, takesWinback: true, noAnswerHour: null, winbackHour: null })) }));
vi.mock('@/lib/confirmation-center/store-settings', () => ({
  readStoreCenter: async () => ({ doc: null, unreadable: false }),
  centerAt: () => ({ rule: { mode: 'RULES', noAnswerPlan: null, pullOrder: null, forced: { noAnswer: null, winback: null } } }),
}));
vi.mock('@/lib/confirmation-center/rules-engine/desk', () => ({
  readEngineDesk: async (_db: unknown, c: { userIds: string[] }) =>
    c.userIds.map((id) => ({ id, workFrom: 0, workTo: 1439, restDays: [], restToday: false, disabled: false, jobRoleIds: [], shiftsToday: [], attendance: { checkedIn: true, checkedOut: false, firstInAtMs: null, lastOutAtMs: null } })),
}));
vi.mock('@/lib/confirmation-center/rules-engine/door-context', () => ({
  readDoorContext: async () => ({ desk: { timezone: 'UTC', agents: desk.agents.map((a, i) => ({ id: a.id, nameAr: `الموظفة رقم ${i + 1} بالدور`, workFrom: 0, workTo: 1439, restDays: [], restToday: false, disabled: false, jobRoleIds: [], shiftsToday: [], attendance: { checkedIn: true, checkedOut: false, firstInAtMs: null, lastOutAtMs: null } })) }, base: { buckets: ['NEW', 'DEFERRED_DUE', 'NO_ANSWER_DUE'], filters: {}, caps: {}, stack: {} } }),
}));
vi.mock('@/lib/confirmation-center/rules-engine/pull', async (original) => {
  const real = await original<typeof import('@/lib/confirmation-center/rules-engine/pull')>();
  const zeros = { NEW: 0, DEFERRED_DUE: 0, NO_ANSWER_DUE: 0, WINBACK_NEW: 0, WINBACK_OLD: 0, RETURNS: 0, ISSUES: 0 };
  return { ...real, countersOf: async () => ({ counters: {}, inHand: 0, pulled: 0 }), queueOf: async () => ({ count: { ...zeros, NEW: 2 }, oldestAgeMinutes: zeros }), runsOf: async () => ({}) };
});
const shift = vi.hoisted(() => ({ ms: 0 }));
vi.mock('@/lib/confirmation-center/rules-engine/dryrun', async (original) => {
  const real = await original<typeof import('@/lib/confirmation-center/rules-engine/dryrun')>();
  return { ...real, dryRun: (...a: Parameters<typeof real.dryRun>) => (shift.ms > 0 && vi.setSystemTime(Date.now() + shift.ms), real.dryRun(...a)) };
});

import { POST as dryRunDoor } from './dry-run/route';
import { POST as dayTableDraft } from './day-table/route';
import { MAX_PULLS } from '@/lib/confirmation-center/rules-engine/dryrun/read-yesterday';
import { EMPTY_ENGINE_DOCUMENT, type EngineDocument } from '@/lib/confirmation-center/rules-engine/model';

const SAVED = '2026-12-01T00:00:00.000Z';
const FUTURE = '2099-01-01T00:00:00.000Z';
const URL_DRY = 'http://x/api/settings/confirmation-center/rules-engine/dry-run';
const URL_TABLE = 'http://x/api/settings/confirmation-center/rules-engine/day-table';
const rule = (id: string, buckets: string[]) => ({ id, nameAr: `قاعدة ${id}`, enabled: true, locked: false, blend: 'REPLACE', when: { kind: 'SCHEDULE', schedule: { kind: 'RECURRING', weekdays: [] } }, filters: null, then: [{ action: 'PULL', buckets }], limits: {}, end: null, oneOff: false });
const docWith = (over: Partial<EngineDocument> = {}): EngineDocument => ({ ...EMPTY_ENGINE_DOCUMENT, enabled: true, ...over });
const DRAFT = docWith({ rules: [rule('r1', ['NO_ANSWER_DUE', 'NEW']) as never], assignments: [{ id: 'as-r1', ruleId: 'r1', userIds: ['u-sara'], roleIds: [] }] });
const plant = (current: EngineDocument, pending?: EngineDocument) => {
  const entry = pending
    ? { v: 1, current: pending, effectiveAt: FUTURE, savedAt: SAVED, byUserId: 'someone', previous: [{ rule: current, replacedAt: SAVED, byUserId: null }] }
    : { v: 1, current, effectiveAt: SAVED, savedAt: SAVED, byUserId: 'someone', previous: [] };
  row.settings = JSON.stringify({ rulesEngine: { v: 1, stores: { s1: entry } } });
};
const post = (route: (r: Request) => Promise<Response>, url: string, body: unknown) => route(new Request(url, { method: 'POST', body: typeof body === 'string' ? body : JSON.stringify(body) }));
const YESTERDAY = Date.UTC(2026, 11, 3);
const t = (h: number, m = 0) => new Date(YESTERDAY + h * 3_600_000 + m * 60_000);
const orderRow = (id: string, createdAt: Date, over: Record<string, unknown> = {}) => ({
  id, createdAt, source: 'Manual', productId: 'p1', offerId: null, regionId: null, totalAmount: '10', currency: 'JOD', confirmationStatus: 'NEW', postponedUntil: null, nextFollowUpAt: null, channel: null, _count: { contactAttempts: 0 }, ...over,
});
const line = (orderId: string, userId: string, createdAt: Date, why = 'NEW') => ({ orderId, userId, createdAt, metadata: JSON.stringify({ why }) });
const json = async (res: Response): Promise<ReturnType<typeof JSON.parse>> => res.json();

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-04T10:00:00Z'));
  shift.ms = 0;
  row.settings = null;
  limiter.allowed = true;
  limiter.calls.length = 0;
  written.n = 0;
  desk.agents = [{ id: 'u-sara', name: 'سارة الاختبار' }, { id: 'u-lina', name: 'لينا الاختبار' }];
  granted.clear();
  for (const k of ['confirmation.rules_view', 'confirmation.rules_edit', 'users.view']) granted.add(k);
  plant(docWith());
  data.orders = [orderRow('secret-order-1', t(9)), orderRow('secret-order-2', t(9, 5)), orderRow('secret-retry', t(7), { confirmationStatus: 'NO_ANSWER', _count: { contactAttempts: 1 } })];
  data.lines = [line('secret-order-1', 'u-sara', t(9, 10)), line('secret-order-2', 'u-sara', t(9, 20)), line('secret-retry', 'u-lina', t(9, 30), 'OLDEST')];
});
afterEach(() => vi.useRealTimers());

describe('1 · permissions', () => {
  it('the owner is answered', async () => {
    const res = await post(dryRunDoor, URL_DRY, { draft: DRAFT });
    expect(res.status).toBe(200);
    expect((await json(res)).differs).toBe(true);
  });

  it('a read-only supervisor (rules_view only) is answered; the names stay out', async () => {
    granted.clear();
    granted.add('confirmation.rules_view');
    const res = await post(dryRunDoor, URL_DRY, { draft: DRAFT });
    expect(res.status).toBe(200);
    const text = JSON.stringify(await json(res));
    expect(text).not.toContain('سارة');
    expect(text).not.toContain('لينا');
    expect(text).toContain('الموظفة رقم');
  });

  it('an agent without rules_view is refused 403 and nothing is read', async () => {
    granted.clear();
    granted.add('confirmation.pull');
    data.lines = new Proxy([], { get: () => { throw new Error('a line must not be read for her'); } });
    expect((await post(dryRunDoor, URL_DRY, { draft: DRAFT })).status).toBe(403);
    expect((await post(dayTableDraft, URL_TABLE, { draft: DRAFT })).status).toBe(403);
  });
});

describe('2 · what is compared with what', () => {
  it('the draft against the document in force, with the three headline sentences and the limits in words', async () => {
    const body = await json(await post(dryRunDoor, URL_DRY, { draft: DRAFT, day: 'YESTERDAY' }));
    expect(body).toMatchObject({ comparedWith: 'DRAFT', day: '2026-12-03', empty: false, orders: 3, pulls: 3, smallSample: true });
    expect(body.smallSampleAr).toContain('عيّنة صغيرة');
    expect(body.limitsAr.length).toBeGreaterThanOrEqual(4);
    expect(body.limitsAr[0]).toContain('تقريب');
    expect(body.sentencesAr.some((s: string) => s.includes('سارة الاختبار') && s.includes('بدل'))).toBe(true);
    // a1 → u-sara: the in-force document leaves her the new ones; the draft hands her the retry first.
    expect(body.a.pulled.NEW).toBeGreaterThanOrEqual(body.b.pulled.NEW);
    expect(body.hours.length).toBeGreaterThan(0);
  });

  it('with no draft it compares the PENDING document; with neither it is an honest 409', async () => {
    expect((await post(dryRunDoor, URL_DRY, {})).status).toBe(409);
    plant(docWith(), DRAFT);
    const body = await json(await post(dryRunDoor, URL_DRY, {}));
    expect(body.comparedWith).toBe('PENDING');
    expect(body.differs).toBe(true);
  });

  it('a draft that does not read is 400, a bad day is 400, a broken body is 400', async () => {
    expect((await post(dryRunDoor, URL_DRY, { draft: { version: 9, rules: 'x' } })).status).toBe(400);
    expect((await post(dryRunDoor, URL_DRY, { draft: DRAFT, day: 'TODAY' })).status).toBe(400);
    expect((await post(dryRunDoor, URL_DRY, '{nope')).status).toBe(400);
    expect((await post(dryRunDoor, URL_DRY, 'x'.repeat(400_001))).status).toBe(413);
  });
});

describe('3 · privacy and writes', () => {
  it('no order id leaves the door, and nothing is written', async () => {
    const res = await post(dryRunDoor, URL_DRY, { draft: DRAFT });
    const text = JSON.stringify(await json(res));
    expect(text).not.toContain('secret-order');
    expect(text).not.toContain('secret-retry');
    expect(written.n).toBe(0);
  });
});

describe('4 · limits of the door', () => {
  it('six a minute per person; the seventh is 429 with Retry-After', async () => {
    await post(dryRunDoor, URL_DRY, { draft: DRAFT });
    expect(limiter.calls.at(-1)).toEqual({ key: 'confirmation-rules-engine-dry-run:viewer', limit: 6 });
    limiter.allowed = false;
    const res = await post(dryRunDoor, URL_DRY, { draft: DRAFT });
    expect(res.status).toBe(429);
    expect(res.headers.get('Retry-After')).toBe('9');
  });

  it('a spent time budget is 504 with its own Arabic sentence', async () => {
    shift.ms = 9_000;
    const res = await post(dryRunDoor, URL_DRY, { draft: DRAFT });
    expect(res.status).toBe(504);
    expect((await json(res)).errorAr).toContain('أطول من المسموح');
  });

  it('says in words when the reader cut', async () => {
    data.lines = Array.from({ length: MAX_PULLS + 1 }, (_, i) => line('secret-order-1', 'u-sara', new Date(t(0).getTime() + i * 1000)));
    const body = await json(await post(dryRunDoor, URL_DRY, { draft: DRAFT }));
    expect(body.truncated).toBe(true);
    expect(body.truncatedAr).toContain('الحد الأقصى');
  });

  it('a day with nothing to replay says so, instead of an empty table', async () => {
    data.orders = [];
    data.lines = [];
    const body = await json(await post(dryRunDoor, URL_DRY, { draft: DRAFT }));
    expect(body).toMatchObject({ empty: true });
    expect(body.emptyAr).toContain('أمس');
  });
});

describe('5 · the day table from an unsaved document', () => {
  it('builds the table of the draft, marked as a preview, and saves nothing', async () => {
    const res = await post(dayTableDraft, URL_TABLE, { draft: DRAFT });
    expect(res.status).toBe(200);
    const body = await json(res);
    expect(body).toMatchObject({ preview: true, pending: false, engine: { enabled: true } });
    expect(body.seats.length).toBe(2);
    expect(written.n).toBe(0);
  });

  it('refuses a draft that does not read, and a missing one', async () => {
    expect((await post(dayTableDraft, URL_TABLE, { draft: { nope: 1 } })).status).toBe(400);
    expect((await post(dayTableDraft, URL_TABLE, {})).status).toBe(400);
  });
});
