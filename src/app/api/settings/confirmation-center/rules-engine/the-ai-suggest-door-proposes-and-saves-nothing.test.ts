import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * P5b — THE AI SUGGEST DOOR (`rules-engine/ai-suggest`), through the real route, the real guard, the real dry run and the real reader of the answer; the database, the session, the model and the readers of the
 * desk and of yesterday are stand-ins. Pinned: both keys (`rules_edit` AND `ai.assist`) · what the model is sent is the aggregates and nothing of anybody (the real outgoing body is read) · every suggestion is judged
 * by the guard, replayed on yesterday and carries its reason · NOTHING IS SAVED OR SWITCHED (the company row is never written) · a model that fails is an honest 200 with a word · an unreadable store is never touched.
 */
const { row, granted, ai } = vi.hoisted(() => ({
  row: { settings: null as string | null, writes: 0 },
  granted: new Set<string>(),
  ai: { bodies: [] as string[], answer: '', throws: null as Error | null },
}));

vi.mock('@/lib/db', () => ({
  db: {
    company: { findUnique: async () => ({ settings: row.settings }), update: async () => { row.writes++; } },
    $queryRaw: async () => { row.writes++; return []; },
    $transaction: async () => { row.writes++; },
  },
}));
vi.mock('@/lib/geo-context', () => ({
  requireContext: async () => ({ user: { id: 'owner' }, companyId: 'c1', storeId: 's1', countryId: 'k1', country: { timezone: 'UTC', workHoursStart: '00:00', workHoursEnd: '23:59', weekendDays: [] } }),
}));
vi.mock('@/lib/authorization', () => ({
  requirePermission: async (k: string) => {
    if (!granted.has(k)) throw new Error(`Forbidden: missing required permission ${k}`);
    return { id: 'owner' };
  },
  can: (_u: unknown, k: string) => granted.has(k),
}));
vi.mock('@/lib/ai-rate', () => ({ tooManyAiCalls: () => null }));
vi.mock('@/lib/ai-provider', async (orig) => ({
  ...(await orig<typeof import('@/lib/ai-provider')>()),
  aiChat: vi.fn(async (req: { user: string }) => {
    ai.bodies.push(req.user);
    if (ai.throws) throw ai.throws;
    return ai.answer;
  }),
}));
vi.mock('@/lib/confirmation-center/desk-context', () => ({ readDeskAgents: async () => [{ id: 'a1', name: 'سارة المحمد', workFrom: 0, workTo: 1439, restDays: [], restToday: false, disabled: false, jobRoleIds: [], shiftsToday: [], attendance: { checkedIn: false, checkedOut: false, firstInAtMs: null, lastOutAtMs: null } }] }));
vi.mock('@/lib/confirmation-center/store-settings', () => ({ readStoreCenter: async () => ({ doc: null }), centerAt: () => ({ rule: {} }) }));
vi.mock('@/lib/confirmation-center/rules-engine/today', () => ({ baseStateOf: () => ({ buckets: ['NEW', 'NO_ANSWER_DUE'], filters: {}, caps: {}, stack: {} }) }));
vi.mock('@/lib/confirmation-center/rules-engine/door-context', () => ({
  readDoorContext: async () => ({
    desk: { timezone: 'UTC', agents: [{ id: 'a1', nameAr: 'a1', workFrom: 0, workTo: 1439, restDays: [], restToday: false, disabled: false, jobRoleIds: [], shiftsToday: [], attendance: { checkedIn: false, checkedOut: false, firstInAtMs: null, lastOutAtMs: null } }] },
    base: { buckets: ['NEW', 'NO_ANSWER_DUE'], filters: {}, caps: {}, stack: {}, pullsPerHour: 12 },
  }),
}));
const pulls = vi.hoisted(() => ({ orders: [] as unknown[] }));
vi.mock('@/lib/confirmation-center/rules-engine/performance/read', () => ({ readAllPulls: async () => ({ orders: pulls.orders, truncated: false }) }));
const yesterday = vi.hoisted(() => ({ empty: false }));
vi.mock('@/lib/confirmation-center/rules-engine/dryrun', async (orig) => {
  const real = await orig<typeof import('@/lib/confirmation-center/rules-engine/dryrun')>();
  const fx = await import('@/lib/confirmation-center/rules-engine/dryrun/fixtures');
  return {
    ...real,
    readYesterday: async () =>
      yesterday.empty ? fx.world({ agents: [fx.agent('a1')], orders: [], pulls: [] }) : fx.world({ agents: [fx.agent('a1')], orders: [fx.order('o1'), fx.order('o2')], pulls: [fx.pull('a1', 10), fx.pull('a1', 11)] }),
  };
});

import { forgetGameNumbers } from '@/lib/game-numbers-store';
import { POST } from './ai-suggest/route';

const suggestion = (over: Record<string, unknown> = {}) => ({ nameAr: 'الأقدم أول', reasonAr: 'نسبة التأكيد بالساعة 10 أعلى من غيرها', blend: 'ORDER', buckets: ['NEW'], filters: null, pieces: [{ piece: 'OLDEST' }], limits: null, window: null, ...over });
const json = async (res: Response): Promise<ReturnType<typeof JSON.parse>> => res.json();

beforeEach(() => {
  vi.clearAllMocks();
  forgetGameNumbers('c1');
  row.settings = '{}';
  row.writes = 0;
  ai.bodies.length = 0;
  ai.throws = null;
  ai.answer = JSON.stringify({ suggestions: [suggestion()] });
  yesterday.empty = false;
  pulls.orders = [{ orderId: 'REAL-ORDER', agentId: 'a1', pulledAtMs: 0, hour: 10, weekday: 2, dayKey: '2026-12-01', bucket: 'NEW', source: 'WhatsApp-Sami', productId: 'REAL-PRODUCT', reached: true, confirmed: true, delivery: 'DELIVERED', firstCallMinutes: 9, rules: [] }];
  granted.clear();
  for (const k of ['confirmation.rules_view', 'confirmation.rules_edit', 'ai.assist']) granted.add(k);
});

describe('the keys', () => {
  it('NEGATIVE: without «rules_edit» or without «ai.assist» the door is 403 and the model is never asked', async () => {
    granted.delete('ai.assist');
    expect((await POST()).status).toBe(403);
    granted.add('ai.assist');
    granted.delete('confirmation.rules_edit');
    expect((await POST()).status).toBe(403);
    granted.clear();
    expect((await POST()).status).toBe(403);
    expect(ai.bodies).toEqual([]);
  });
});

describe('what the model is sent', () => {
  it('the aggregates of the store and the registry’s vocabulary — and nothing of any order, girl, product or source', async () => {
    await POST();
    expect(ai.bodies).toHaveLength(1);
    const sent = JSON.parse(ai.bodies[0]) as { facts: { agents: number; total: { pulled: number } }; vocabulary: unknown; existingRules: number; maxSuggestions: number };
    expect(sent.maxSuggestions).toBe(4);
    expect(sent.facts).toMatchObject({ agents: 1, total: { pulled: 1, reached: 1, confirmed: 1 }, firstCallMedianMinutes: 9 });
    expect(Object.keys(sent).sort()).toEqual(['existingRules', 'facts', 'maxSuggestions', 'vocabulary']);
    for (const planted of ['REAL-ORDER', 'REAL-PRODUCT', 'Sami', 'سارة', 'a1']) expect(ai.bodies[0]).not.toContain(planted);
  });
});

describe('the owner’s two numbers («أرقام اللعبة»)', () => {
  it('his window and his cap drive the door: 30 days of aggregates, and no more than 2 suggestions kept of 3 — the model is told the same 2', async () => {
    row.settings = JSON.stringify({ gameNumbers: { aiFactsDays: 30, aiSuggestMax: 2 } });
    ai.answer = JSON.stringify({ suggestions: [suggestion({ nameAr: 'أ' }), suggestion({ nameAr: 'ب' }), suggestion({ nameAr: 'ج' })] });
    const body = await json(await POST());
    expect(body.basis.days).toBe(30);
    expect(body.suggestions).toHaveLength(2);
    expect((JSON.parse(ai.bodies[0]) as { maxSuggestions: number }).maxSuggestions).toBe(2);
    expect(row.writes).toBe(0);
  });

  it('with nothing set the defaults hold: 14 days, up to 4', async () => {
    ai.answer = JSON.stringify({ suggestions: Array.from({ length: 6 }, (_, i) => suggestion({ nameAr: `ق${i}` })) });
    const body = await json(await POST());
    expect(body.basis.days).toBe(14);
    expect(body.suggestions).toHaveLength(4);
  });
});

describe('what comes back', () => {
  it('a suggestion with its reason, the guard’s warnings and yesterday’s replay — and the company row is never written', async () => {
    const res = await POST();
    expect(res.status).toBe(200);
    const body = await json(res);
    expect(body).toMatchObject({ aiFailure: null, dropped: 0, refused: 0, basis: { days: 14, pulled: 1, confirmed: 1 } });
    expect(body.suggestions).toHaveLength(1);
    expect(body.suggestions[0]).toMatchObject({ reasonAr: 'نسبة التأكيد بالساعة 10 أعلى من غيرها', rule: { blend: 'ORDER', locked: false, then: [{ action: 'PULL', buckets: ['NEW'] }] }, dryRun: { pulled: 2 }, dryRunAr: null });
    expect(body.suggestions[0].rule.id.startsWith('ai-')).toBe(true);
    expect(body.appliesToAr).toContain('ما بيحفظ');
    expect(row.writes).toBe(0);
    expect(row.settings).toBe('{}');
  });

  it('the dry run speaks in words with no id, and a girl only as «الموظفة رقم N» without «users.view»', async () => {
    const body = await json(await POST());
    const text = JSON.stringify(body.suggestions[0].dryRun);
    expect(text).not.toMatch(/o1|o2/);
    expect(text).not.toContain('سارة');
  });

  it('a suggestion the guard refuses is dropped and counted; the model’s unreadable ones are counted too', async () => {
    ai.answer = JSON.stringify({ suggestions: [suggestion(), suggestion({ blend: 'REPLACE', buckets: ['NO_ANSWER_DUE'], pieces: null }), suggestion({ blend: 'NOPE' })] });
    const body = await json(await POST());
    expect(body.suggestions).toHaveLength(1);
    expect(body).toMatchObject({ refused: 1, dropped: 1 });
  });

  it('yesterday without pulls: the suggestion is still offered and says so, never a made-up replay', async () => {
    yesterday.empty = true;
    const body = await json(await POST());
    expect(body.suggestions[0]).toMatchObject({ dryRun: null });
    expect(body.suggestions[0].dryRunAr).toMatch(/.+/);
  });

  it('the model has nothing to suggest: 200, an empty list, nothing is replayed', async () => {
    ai.answer = '{"suggestions":[]}';
    expect(await json(await POST())).toMatchObject({ suggestions: [], aiFailure: null });
  });
});

describe('a model that fails', () => {
  it('is a 200 with the word for it — the owner keeps writing by hand — and nothing is written', async () => {
    ai.throws = new Error('boom');
    const res = await POST();
    expect(res.status).toBe(200);
    expect(await json(res)).toMatchObject({ suggestions: [], aiFailure: { code: 'PROVIDER_ERROR' } });
    ai.throws = null;
    ai.answer = 'not json';
    expect(await json(await POST())).toMatchObject({ aiFailure: { code: 'BAD_ANSWER' } });
    expect(row.writes).toBe(0);
  });
});

describe('a store the build cannot read', () => {
  it('is 409 and the model is never asked', async () => {
    row.settings = JSON.stringify({ rulesEngine: { v: 99 } });
    const res = await POST();
    expect(res.status).toBe(409);
    expect(ai.bodies).toEqual([]);
    expect(row.writes).toBe(0);
  });
});
