import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * RE3f — THE ENGINE'S TWO READ-SIDE DOORS (`…/rules-engine/day-table` and `…/rules-engine/check`), through the real routes, the real storage, the real day-table builder and the real
 * check builder; the database, the session, the desk and the pull's own reads are stand-ins (the proof against the REAL pull is `the-check-agrees-with-the-real-pull.test.ts`).
 *
 * DEFINITION OF DONE it pins:
 *  1. PERMISSIONS: the owner (view + edit + `users.view`) and a read-only supervisor (`rules_view` only) are both ANSWERED; the supervisor's answer says `canEdit: false` and carries no name;
 *     an agent with no `rules_view` is refused 403 and nothing is read;
 *  2. NAMES: a name goes out only with `users.view` — otherwise `nameAr` is null in the table and in the check, and the name never appears in the JSON at all;
 *  3. RATE LIMIT per person and per door (429 + Retry-After), a store is required (400), an unreadable document is an honest 409, a bad day is 400, `pending=1` with nothing pending is 404;
 *  4. `day-table` is built from the document IN FORCE, and from the pending one with `?pending=1`;
 *  5. `check` says what stops her, one sentence each (flow off · engine off · manual mode · rest day · outside hours · not checked in), asks the engine only where the pull would, and never asks for an agent who is not on the desk;
 *  6. NOTHING IS WRITTEN (no audit row, no company update) and no customer field is in any answer — the files are read to keep it so.
 */
const { row, granted, limiter, ctx, flags, desk, queueCalls } = vi.hoisted(() => ({
  row: { settings: null as string | null },
  granted: new Set<string>(),
  limiter: { allowed: true, keys: [] as string[] },
  ctx: { storeId: 's1' as string },
  flags: { flow: true, engine: true, mode: 'RULES' as 'RULES' | 'MANUAL', onDuty: ['u-sara'], prepared: true, rest: false, minute: 600 },
  desk: { agents: [{ id: 'u-sara', name: 'سارة الاختبار' }, { id: 'u-lina', name: 'لينا الاختبار' }] as { id: string; name: string }[] },
  queueCalls: { n: 0 },
}));

const companyUpdate = vi.fn();
const auditCalls = vi.fn();
vi.mock('@/lib/db', () => ({ db: { company: { findUnique: async () => ({ settings: row.settings }), update: (...a: unknown[]) => companyUpdate(...a) }, order: { findMany: () => { throw new Error('an order must not be read here'); } } } }));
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
vi.mock('@/lib/confirmation-queue', () => ({ readReturnsMode: async () => null }));
vi.mock('@/lib/routing-staff', () => ({ routingWhereForPuller: async () => null }));
vi.mock('@/lib/confirmation-center/agent-flow', () => ({ agentFlowOn: async () => flags.flow }));
vi.mock('@/lib/confirmation-center/center-pull', () => ({ checkedInToday: async () => desk.agents.filter((a) => flags.onDuty.includes(a.id)) }));
vi.mock('@/lib/confirmation-center/desk-context', () => ({ readDeskAgents: async () => desk.agents.map((a) => ({ ...a, workFrom: 0, workTo: 1440, takesWinback: true, noAnswerHour: null, winbackHour: null })) }));
vi.mock('@/lib/confirmation-center/store-settings', () => ({
  readStoreCenter: async () => ({ doc: null, unreadable: false }),
  centerAt: () => ({ rule: { mode: flags.mode, noAnswerPlan: null, pullOrder: null, forced: { noAnswer: null, winback: null } } }),
}));
vi.mock('@/lib/confirmation-center/rules-engine/engine-switch', () => ({ rulesEngineOn: async () => flags.engine, winbackPullOn: async () => false }));
const seat = (id: string, rest: boolean) => ({
  id, workFrom: 0, workTo: 1440, restDays: rest ? [0, 1, 2, 3, 4, 5, 6] : [], restToday: rest, disabled: false, jobRoleIds: [], shiftsToday: [],
  attendance: { checkedIn: false, checkedOut: false, firstInAtMs: null, lastOutAtMs: null },
});
vi.mock('@/lib/confirmation-center/rules-engine/desk', () => ({ readEngineDesk: async (_db: unknown, c: { userIds: string[] }) => c.userIds.map((id) => seat(id, flags.rest)) }));
vi.mock('@/lib/confirmation-center/rules-engine/door-context', () => ({
  readDoorContext: async (ask: { seesNames: boolean }) => ({
    desk: { timezone: 'UTC', agents: desk.agents.map((a, i) => ({ ...seat(a.id, false), nameAr: ask.seesNames ? a.name : `الموظفة رقم ${i + 1} بالدور` })) },
    base: { buckets: ['NEW', 'DEFERRED_DUE', 'NO_ANSWER_DUE'], filters: {}, caps: {}, stack: {} },
  }),
}));
vi.mock('@/lib/confirmation-center/rules-engine/pull', async () => {
  const { resolve, momentOf } = await vi.importActual<typeof import('@/lib/confirmation-center/rules-engine/resolve')>('@/lib/confirmation-center/rules-engine/resolve');
  const { agentContextOf } = await vi.importActual<typeof import('@/lib/confirmation-center/rules-engine/segments')>('@/lib/confirmation-center/rules-engine/segments');
  const zeros = { NEW: 0, DEFERRED_DUE: 0, NO_ANSWER_DUE: 0, NO_ANSWER_EARLY: 0, WINBACK_NEW: 0, WINBACK_OLD: 0, RETURNS: 0, ISSUES: 0 };
  return {
    countersOf: async () => ({ counters: {}, inHand: 0, pulled: 0 }),
    queueOf: async () => (queueCalls.n++, { count: { ...zeros, NEW: 2, NO_ANSWER_DUE: 1 }, oldestAgeMinutes: zeros }),
    runsOf: async () => ({}),
    readsOf: () => ({ counts: false, oldest: false, pool: false, fresh: false }),
    poolReadingFor: async () => ({ winback: null, takesWinback: false }),
    prepareEngine: async (ask: { userId: string; now: Date }) => (flags.prepared ? { id: ask.userId, now: ask.now, reads: { counts: false, oldest: false, pool: false } } : null),
    resolveFor: async (_tx: unknown, _pick: unknown, ask: { userId: string; now: Date }) => {
      const context = agentContextOf(seat(ask.userId, false), true);
      const document = JSON.parse(row.settings ?? '{}').rulesEngine.stores.s1.current;
      const resolved = resolve({ document, base: { buckets: ['NEW', 'DEFERRED_DUE', 'NO_ANSWER_DUE'], filters: {}, caps: {}, stack: {} }, queue: { count: { ...zeros, NEW: 2, NO_ANSWER_DUE: 1 }, oldestAgeMinutes: zeros } }, context, momentOf(ask.now, 'UTC'));
      return { resolved, counted: { counters: {}, inHand: 0, pulled: 0 }, context };
    },
  };
});

import { GET as dayTable } from './day-table/route';
import { GET as check } from './check/route';
import { EMPTY_ENGINE_DOCUMENT, type EngineDocument } from '@/lib/confirmation-center/rules-engine/model';

const SAVED = '2026-12-01T00:00:00.000Z';
const FUTURE = '2099-01-01T00:00:00.000Z';
const URLS = { day: 'http://x/api/settings/confirmation-center/rules-engine/day-table', check: 'http://x/api/settings/confirmation-center/rules-engine/check' };
const rule = (id: string, buckets: string[], over: Record<string, unknown> = {}) => ({ id, nameAr: `قاعدة ${id}`, enabled: true, locked: false, blend: 'REPLACE', when: { kind: 'SCHEDULE', schedule: { kind: 'RECURRING', weekdays: [] } }, filters: null, then: [{ action: 'PULL', buckets }], limits: {}, end: null, oneOff: false, ...over });
const docWith = (over: Partial<EngineDocument> = {}): EngineDocument => ({ ...EMPTY_ENGINE_DOCUMENT, enabled: true, ...over });
const assigned = (ids: string[], who = ['u-sara', 'u-lina']) => ids.map((ruleId) => ({ id: `as-${ruleId}`, ruleId, userIds: who, roleIds: [] }));
const plant = (current: EngineDocument, pending?: EngineDocument) => {
  const entry = pending
    ? { v: 1, current: pending, effectiveAt: FUTURE, savedAt: SAVED, byUserId: 'someone', previous: [{ rule: current, replacedAt: SAVED, byUserId: null }] }
    : { v: 1, current, effectiveAt: SAVED, savedAt: SAVED, byUserId: 'someone', previous: [] };
  row.settings = JSON.stringify({ rulesEngine: { v: 1, stores: { s1: entry } } });
};
const json = async (res: Response): Promise<ReturnType<typeof JSON.parse>> => res.json();
const ONE = docWith({ rules: [rule('r1', ['NO_ANSWER_DUE', 'NEW']) as never], assignments: assigned(['r1']) });

beforeEach(() => {
  vi.clearAllMocks();
  row.settings = null;
  ctx.storeId = 's1';
  limiter.allowed = true;
  limiter.keys.length = 0;
  Object.assign(flags, { flow: true, engine: true, mode: 'RULES', onDuty: ['u-sara'], prepared: true, rest: false });
  queueCalls.n = 0;
  desk.agents = [{ id: 'u-sara', name: 'سارة الاختبار' }, { id: 'u-lina', name: 'لينا الاختبار' }];
  granted.clear();
  for (const k of ['confirmation.rules_view', 'confirmation.rules_edit', 'users.view']) granted.add(k);
  plant(ONE);
});

const get = (route: (r: Request) => Promise<Response>, url: string) => route(new Request(url));

describe.each([
  ['day-table', dayTable, URLS.day],
  ['check', check, `${URLS.check}?agentId=u-sara`],
] as const)('1 · the permission matrix of %s', (_name, route, url) => {
  it('the owner (view + edit + users.view) is answered', async () => {
    const res = await get(route, url);
    expect(res.status).toBe(200);
  });

  it('a read-only supervisor (rules_view only) is answered, never refused', async () => {
    granted.clear();
    granted.add('confirmation.rules_view');
    expect((await get(route, url)).status).toBe(200);
  });

  it('an agent with no rules_view is refused 403 and nothing is read', async () => {
    granted.clear();
    granted.add('confirmation.pull');
    const res = await get(route, url);
    expect(res.status).toBe(403);
    expect(queueCalls.n).toBe(0);
  });

  it('has `rules_edit` without `rules_view` still refused (the key pair is not split)', async () => {
    granted.clear();
    granted.add('confirmation.rules_edit');
    expect((await get(route, url)).status).toBe(403);
  });

  it('is rate limited per person and per door, and says when to come back', async () => {
    limiter.allowed = false;
    const res = await get(route, url);
    expect(res.status).toBe(429);
    expect(res.headers.get('Retry-After')).toBe('9');
    expect((await json(res)).code).toBe('RATE_LIMITED');
    expect(limiter.keys.some((k) => k.startsWith(`confirmation-rules-engine-${_name}:`))).toBe(true);
  });

  it('needs a store', async () => {
    ctx.storeId = '';
    const res = await get(route, url);
    expect(res.status).toBe(400);
    expect((await json(res)).code).toBe('STORE_REQUIRED');
  });

  it('an unreadable stored document is an honest 409 with no data', async () => {
    row.settings = JSON.stringify({ rulesEngine: { v: 1, stores: { s1: { v: 99, current: 'garbage' } } } });
    const res = await get(route, url);
    expect(res.status).toBe(409);
    expect((await json(res)).code).toBe('CENTER_UNREADABLE');
  });

  it('writes nothing: no audit row, no company update', async () => {
    await get(route, url);
    expect(auditCalls).not.toHaveBeenCalled();
    expect(companyUpdate).not.toHaveBeenCalled();
  });
});

describe('2 · names only with users.view', () => {
  it('the table: a name with users.view, a number without — and the name is nowhere else in the answer', async () => {
    const owner = await json(await get(dayTable, URLS.day));
    expect(owner.seats.map((s: { nameAr: string | null }) => s.nameAr)).toEqual(['سارة الاختبار', 'لينا الاختبار']);
    granted.delete('users.view');
    const text = await (await get(dayTable, URLS.day)).text();
    expect(JSON.parse(text).seats.map((s: { nameAr: string | null; turn: number }) => [s.nameAr, s.turn])).toEqual([[null, 1], [null, 2]]);
    expect(text).not.toContain('سارة');
    expect(text).not.toContain('لينا');
  });

  it('the check: the same', async () => {
    expect((await json(await get(check, `${URLS.check}?agentId=u-sara`))).nameAr).toBe('سارة الاختبار');
    granted.delete('users.view');
    const text = await (await get(check, `${URLS.check}?agentId=u-sara`)).text();
    expect(JSON.parse(text).nameAr).toBeNull();
    expect(text).not.toContain('سارة');
  });
});

describe('3 · the day table', () => {
  it('answers the document in force: the buckets in order, quota in numbers, the rule that won in words, and the real queue is asked', async () => {
    plant(docWith({ rules: [rule('r1', ['NO_ANSWER_DUE', 'NEW'], { limits: { perBucket: { NO_ANSWER_DUE: 7 } } }) as never], assignments: assigned(['r1']) }));
    const body = await json(await get(dayTable, URLS.day));
    expect(body).toMatchObject({ storeId: 's1', engine: { enabled: true }, pending: false, canEdit: true });
    expect(typeof body.nowMinute).toBe('number');
    const noon = body.rows.findIndex((r: { from: number; to: number }) => r.from <= 720 && 720 < r.to);
    const cell = body.seats[0].cells[noon];
    expect(cell.buckets).toEqual(['NO_ANSWER_DUE', 'NEW']);
    expect(cell.quotaLeft.NO_ANSWER_DUE).toBe(7);
    expect(cell.caps.NO_ANSWER_DUE).toEqual({ DAY: 7 });
    expect(cell.wonBy).toEqual([{ ruleId: 'r1', nameAr: 'قاعدة r1', oneOff: false }]);
    expect(queueCalls.n).toBe(1);
  });

  it('`pending=1` is built from the pending document, and 404 when none is waiting', async () => {
    expect((await get(dayTable, `${URLS.day}?pending=1`)).status).toBe(404);
    const pendingDoc = docWith({ rules: [rule('p1', ['DEFERRED_DUE']) as never], assignments: assigned(['p1']) });
    plant(ONE, pendingDoc);
    const forced = await json(await get(dayTable, URLS.day));
    expect(forced.seats[0].cells.find((c: { working: boolean }) => c.working).buckets).toEqual(['NO_ANSWER_DUE', 'NEW']);
    const pending = await json(await get(dayTable, `${URLS.day}?pending=1`));
    expect(pending.pending).toBe(true);
    expect(pending.seats[0].cells.find((c: { working: boolean }) => c.working).buckets).toEqual(['DEFERRED_DUE']);
  });

  it('a bad day or one more than a month away is 400; a good day answers, with no «now» line', async () => {
    for (const day of ['2026-13-01', '2026-02-30', 'tomorrow', '2030-01-01', '2020-01-01']) expect((await get(dayTable, `${URLS.day}?day=${day}`)).status, day).toBe(400);
    const date = new Date(Date.now() + 3 * 86_400_000).toISOString().slice(0, 10);
    const body = await json(await get(dayTable, `${URLS.day}?day=${date}`));
    expect(body.day).toBe(date);
    expect(body.nowMinute).toBeNull();
  });

  it('a store with no rules answers the base: nothing won, the base buckets', async () => {
    plant(docWith());
    const body = await json(await get(dayTable, URLS.day));
    const cell = body.seats[0].cells.find((c: { working: boolean }) => c.working);
    expect(cell.wonBy).toEqual([]);
    expect(cell.buckets).toEqual(['NEW', 'DEFERRED_DUE', 'NO_ANSWER_DUE']);
  });
});

describe('4 · «افحص»', () => {
  const ask = async (agent = 'u-sara') => json(await get(check, `${URLS.check}?agentId=${agent}`));

  it('what she would pull now: the buckets of the rule in order, the bucket announced, the rule that decides', async () => {
    const a = await ask();
    expect(a).toMatchObject({ agentId: 'u-sara', turn: 1, stops: [], engineDeals: true, pullFrom: 'NO_ANSWER_DUE' });
    expect(a.buckets.map((b: { bucket: string }) => b.bucket)).toEqual(['NO_ANSWER_DUE', 'NEW']);
    expect(a.buckets[0].waiting).toBe(1);
    expect(a.decidedBy).toEqual([{ ruleId: 'r1', nameAr: 'قاعدة r1', oneOff: false }]);
    expect(a.sentenceAr).toContain('لا رد اللي إجا وقته');
  });

  it.each([
    ['the girls’ flow is off', { flow: false }, 'تدفّق الموظفات الجديد مطفي'],
    ['the engine is off', { engine: false }, 'محرك القواعد مطفي'],
    ['the mode is manual', { mode: 'MANUAL' }, 'الوضع يدوي'],
    ['it is her rest day', { rest: true }, 'يوم راحتها'],
    ['she has not checked in', { onDuty: [] as string[] }, 'ما سجّلت دخول'],
  ] as const)('%s: one Arabic sentence, nothing promised', async (_why, patch, words) => {
    Object.assign(flags, patch);
    const a = await ask();
    expect(a.stops).toHaveLength(1);
    expect(a.stops[0]).toContain(words);
    expect(a.sentenceAr).toBe(a.stops[0]);
    expect(a.pullFrom).toBeNull();
  });

  it('the engine is not asked where the pull would not ask it (flow off · engine off · manual)', async () => {
    for (const patch of [{ flow: false }, { engine: false }, { mode: 'MANUAL' as const }]) {
      Object.assign(flags, { flow: true, engine: true, mode: 'RULES' }, patch);
      queueCalls.n = 0;
      const a = await ask();
      expect(a.engineDeals).toBe(false);
      expect(queueCalls.n).toBe(0);
    }
  });

  it('no rule reaches her: the base is what runs, said so', async () => {
    flags.prepared = false;
    const a = await ask();
    expect(a.engineDeals).toBe(false);
    expect(a.notes.join(' ')).toContain('بتسحب بالأساس');
  });

  it('a one-off is noted', async () => {
    plant(docWith({ rules: [rule('once', ['NEW'], { oneOff: true, end: { count: 3 } }) as never], assignments: assigned(['once']) }));
    expect((await ask()).notes.join(' ')).toContain('قاعدة عابرة');
  });

  it('asks for nobody who is not on the desk, or no one at all', async () => {
    expect((await get(check, `${URLS.check}?agentId=u-nobody`)).status).toBe(404);
    expect((await get(check, URLS.check)).status).toBe(400);
    expect((await get(check, `${URLS.check}?agentId=${encodeURIComponent('a b;drop')}`)).status).toBe(400);
  });
});

describe('5 · no customer field, nothing written — read from the source', () => {
  const root = join(process.cwd(), 'src', 'app', 'api', 'settings', 'confirmation-center', 'rules-engine');
  const code = (p: string) => readFileSync(p, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');
  const FILES = ['day-table/route.ts', 'check/route.ts', 'read-door.ts'].map((f) => [f, code(join(root, f))] as const);

  it('the doors name no customer field and ask for no order row', () => {
    for (const [f, src] of FILES) {
      expect(src, f).not.toMatch(/\b(?:customer\w*|phone\w*|mobile|address\w*|whatsapp|email)\b|زبون|هاتف|عنوان/i);
      expect(src, f).not.toMatch(/db\.order\b|WINDOW_SELECT|\.findMany\s*\(\s*\{[^}]*select/);
    }
  });

  it('they are GET only (RE5a1: the day table also answers a POST — the live preview of an UNSAVED document, which writes nothing): no write verb, no audit, no save', () => {
    for (const [f, src] of FILES) {
      expect(src, f).not.toMatch(f === 'day-table/route.ts' ? /export\s+(?:async\s+)?function\s+(?:PUT|PATCH|DELETE)\b/ : /export\s+(?:async\s+)?function\s+(?:PUT|POST|PATCH|DELETE)\b/);
      expect(src, f).not.toMatch(/logAudit|saveEngine|applyChange|\.update\(|\.create\(|\.upsert\(|\.delete\(/);
    }
  });
});
