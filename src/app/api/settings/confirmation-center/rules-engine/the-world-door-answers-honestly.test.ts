import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * RE4f — THE WORLD DOOR (`…/rules-engine/world`), through the real route, the real storage and the real door guards; the database, the session, the desk and the pull's own reads are stand-ins (the same ones
 * the sibling read doors' test uses).
 *
 * DEFINITION OF DONE it pins:
 *  1. PERMISSIONS: the owner (view + edit + `users.view`) and a read-only supervisor (`rules_view` only) are both ANSWERED; an agent with no `rules_view` is refused 403 and nothing is read;
 *  2. NAMES: a seat's name goes out ONLY with `users.view` — without it `names` is null and no name is anywhere in the JSON; the seats never carry the display name;
 *  3. RATE LIMIT per person and per door (429 + Retry-After), a store is required (400), an unreadable document is an honest 409;
 *  4. the answer is what the canvas needs: seats (id, hours, rest days, roles, shifts), the base as data, the queue facts, the day it starts on and the timezone — and NOTHING IS WRITTEN and no customer field is in it.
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
    prepareEngine: async (ask: { userId: string; now: Date }) => (flags.prepared ? { id: ask.userId, now: ask.now } : null),
    resolveFor: async (_tx: unknown, _pick: unknown, ask: { userId: string; now: Date }) => {
      const context = agentContextOf(seat(ask.userId, false), true);
      const document = JSON.parse(row.settings ?? '{}').rulesEngine.stores.s1.current;
      const resolved = resolve({ document, base: { buckets: ['NEW', 'DEFERRED_DUE', 'NO_ANSWER_DUE'], filters: {}, caps: {}, stack: {} }, queue: { count: { ...zeros, NEW: 2, NO_ANSWER_DUE: 1 }, oldestAgeMinutes: zeros } }, context, momentOf(ask.now, 'UTC'));
      return { resolved, counted: { counters: {}, inHand: 0, pulled: 0 }, context };
    },
  };
});


import { GET as world } from './world/route';
import { EMPTY_ENGINE_DOCUMENT } from '@/lib/confirmation-center/rules-engine/model';

const json = async (res: Response): Promise<ReturnType<typeof JSON.parse>> => res.json();
const SAVED = '2026-12-01T00:00:00.000Z';

beforeEach(() => {
  vi.clearAllMocks();
  ctx.storeId = 's1';
  limiter.allowed = true;
  limiter.keys.length = 0;
  queueCalls.n = 0;
  desk.agents = [{ id: 'u-sara', name: 'سارة الاختبار' }, { id: 'u-lina', name: 'لينا الاختبار' }];
  granted.clear();
  for (const k of ['confirmation.rules_view', 'confirmation.rules_edit', 'users.view']) granted.add(k);
  row.settings = JSON.stringify({ rulesEngine: { v: 1, stores: { s1: { v: 1, current: { ...EMPTY_ENGINE_DOCUMENT, enabled: true }, effectiveAt: SAVED, savedAt: SAVED, byUserId: 'someone', previous: [] } } } });
});

describe('the world door', () => {
  it('the owner is answered with the seats, the base, the queue facts, today and the timezone', async () => {
    const res = await world();
    expect(res.status).toBe(200);
    const body = await json(res);
    expect(body).toMatchObject({ storeId: 's1', viewerId: 'viewer', canEdit: true, seesNames: true, timezone: 'UTC' });
    expect(body.startDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(body.seats.map((s: { id: string }) => s.id)).toEqual(['u-sara', 'u-lina']);
    expect(body.seats[0]).toMatchObject({ workFrom: 0, workTo: 1440, restDays: [], disabled: false, jobRoleIds: [], shiftsToday: [] });
    expect(body.base.buckets).toEqual(['NEW', 'DEFERRED_DUE', 'NO_ANSWER_DUE']);
    expect(body.queue.count.NEW).toBe(2);
    expect(Object.keys(body.counters)).toEqual(['u-sara', 'u-lina']);
  });

  it('the display name never rides on a seat: it is in `names`, and only with users.view', async () => {
    const owner = await json(await world());
    expect(owner.names).toEqual({ 'u-sara': 'سارة الاختبار', 'u-lina': 'لينا الاختبار' });
    for (const s of owner.seats) expect('nameAr' in s).toBe(false);
  });

  it('a read-only supervisor (rules_view only) is answered — canEdit false, NO names anywhere in the JSON', async () => {
    granted.clear();
    granted.add('confirmation.rules_view');
    const res = await world();
    expect(res.status).toBe(200);
    const text = JSON.stringify(await json(res));
    expect(JSON.parse(text)).toMatchObject({ canEdit: false, seesNames: false, names: null });
    expect(text).not.toContain('سارة');
    expect(text).not.toContain('لينا');
    expect(text).not.toContain('بالدور');
  });

  it('an agent with no rules_view is refused 403 and nothing is read; rules_edit alone is not enough', async () => {
    granted.clear();
    granted.add('confirmation.pull');
    expect((await world()).status).toBe(403);
    granted.clear();
    granted.add('confirmation.rules_edit');
    expect((await world()).status).toBe(403);
    expect(queueCalls.n).toBe(0);
  });

  it('is rate limited per person and per door, needs a store, and says an unreadable document honestly', async () => {
    limiter.allowed = false;
    const res = await world();
    expect(res.status).toBe(429);
    expect(res.headers.get('Retry-After')).toBe('9');
    expect(limiter.keys[0]).toBe('confirmation-rules-engine-world:viewer');
    limiter.allowed = true;
    ctx.storeId = '';
    expect((await world()).status).toBe(400);
    ctx.storeId = 's1';
    row.settings = JSON.stringify({ rulesEngine: { v: 99, stores: {} } });
    expect((await world()).status).toBe(409);
  });

  it('writes nothing: no company update, no audit', async () => {
    await world();
    expect(companyUpdate).not.toHaveBeenCalled();
    expect(auditCalls).not.toHaveBeenCalled();
  });
});
