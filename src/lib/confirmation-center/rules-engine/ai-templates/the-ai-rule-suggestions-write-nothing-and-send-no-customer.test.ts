import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const ai = vi.hoisted(() => ({ calls: [] as { companyId: string; job?: string; user: string; json?: boolean }[], answer: '' as string, throws: null as Error | null }));
vi.mock('../../../ai-provider', async (orig) => ({
  ...(await orig<typeof import('../../../ai-provider')>()),
  aiChat: vi.fn(async (req: { companyId: string; job?: string; user: string; json?: boolean }) => {
    ai.calls.push(req);
    if (ai.throws) throw ai.throws;
    return ai.answer;
  }),
}));

import { AiCapReached } from '../../../ai-spend';
import { AiNotConfigured } from '../../../ai-provider';
import type { PulledOrder } from '../performance/types';
import { BUCKETS, FIELDS, SORT_PIECES } from '../registry';
import { agent, document, order, pull, world } from '../dryrun/fixtures';
import type { ConflictBase, ConflictDesk } from '../segments';
import { parseRulesAnswer, suggestionOf } from './answer';
import { rulesFactsOf } from './facts';
import { GAME_NUMBER_DEFS } from '@/lib/game-numbers';

// The two numbers are the owner's now («أرقام اللعبة»); the tests read their defaults, never a copy.
const FACTS_DAYS = GAME_NUMBER_DEFS.aiFactsDays.default;
const MAX_SUGGESTIONS = GAME_NUMBER_DEFS.aiSuggestMax.default;
import { AI_FIELD_KEYS, AI_PIECE_KEYS, buildRulesPayload, rulesVocabulary } from './payload';
import { RULES_JOB, askRulesModel, dryRunSuggestions, judgeSuggestions } from './suggest';

/**
 * P5b — THE RULE-WRITING MODEL SEES NUMBERS AND WRITES NOTHING (guards; no registry entry is wired by this file). The payload is the store's aggregates and the registry's vocabulary and nothing else — the
 * test walks every key and every string, plants a customer in the input and reads the real outgoing body; the answer is read into a fixed form and an ordinary rule, never more than a rule can be; the guard
 * judges each suggestion as a save it would be; a failing model is a word; and the source of this folder imports no writer of the engine's store and writes no row.
 */

const NOW = new Date('2026-12-04T09:00:00Z');
const pulled = (over: Partial<PulledOrder> = {}): PulledOrder => ({
  orderId: 'REAL-ORDER-ID', agentId: 'REAL-AGENT-ID', pulledAtMs: NOW.getTime(), hour: 10, weekday: 2, dayKey: '2026-12-01', bucket: 'NEW', source: 'WhatsApp-Sami-0791234567', productId: 'REAL-PRODUCT-ID',
  reached: true, confirmed: true, delivery: 'DELIVERED', firstCallMinutes: 12, ...over,
});
const ORDERS = [pulled(), pulled({ hour: 11, confirmed: false, reached: false, firstCallMinutes: 30 }), pulled({ hour: 10, weekday: 3, bucket: 'NO_ANSWER_DUE', firstCallMinutes: null }), pulled({ bucket: null, hour: 99, weekday: -1 })];

describe('the payload is aggregates and the registry’s words — nothing of anybody', () => {
  const payload = buildRulesPayload(rulesFactsOf(ORDERS, 3, FACTS_DAYS), 7, MAX_SUGGESTIONS);
  const text = JSON.stringify(payload);

  it('the facts are the counters, written out: totals, per basket, per hour, per weekday, the median', () => {
    expect(payload.facts).toEqual({
      days: 14, agents: 3, total: { pulled: 4, reached: 3, confirmed: 3 },
      byBucket: [{ bucket: 'NEW', pulled: 2, reached: 1, confirmed: 1 }, { bucket: 'NO_ANSWER_DUE', pulled: 1, reached: 1, confirmed: 1 }],
      byHour: [{ hour: 10, pulled: 2, reached: 2, confirmed: 2 }, { hour: 11, pulled: 1, reached: 0, confirmed: 0 }],
      byWeekday: [{ weekday: 2, pulled: 2, reached: 1, confirmed: 1 }, { weekday: 3, pulled: 1, reached: 1, confirmed: 1 }],
      firstCallMedianMinutes: 12,
    });
    expect(payload.existingRules).toBe(7);
  });

  it('no id, name, source, product or order of the input is anywhere in what is sent', () => {
    for (const planted of ['REAL-ORDER-ID', 'REAL-AGENT-ID', 'REAL-PRODUCT-ID', 'Sami', '0791234567', 'WhatsApp']) expect(text).not.toContain(planted);
  });

  it('every key of the facts is one the policy writes (a new field of a row cannot be spread in)', () => {
    const walk = (v: unknown, path: string, keys: Set<string>): void => {
      if (Array.isArray(v)) v.forEach((x) => walk(x, path, keys));
      else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) { keys.add(`${path}.${k}`); walk(x, `${path}.${k}`, keys); }
    };
    const keys = new Set<string>();
    walk(payload.facts, 'facts', keys);
    expect([...keys].sort()).toEqual(
      ['facts.agents', 'facts.byBucket', 'facts.byBucket.bucket', 'facts.byBucket.confirmed', 'facts.byBucket.pulled', 'facts.byBucket.reached', 'facts.byHour', 'facts.byHour.confirmed', 'facts.byHour.hour', 'facts.byHour.pulled', 'facts.byHour.reached',
        'facts.byWeekday', 'facts.byWeekday.confirmed', 'facts.byWeekday.pulled', 'facts.byWeekday.reached', 'facts.byWeekday.weekday', 'facts.days', 'facts.firstCallMedianMinutes', 'facts.total', 'facts.total.confirmed', 'facts.total.pulled', 'facts.total.reached'].sort()
    );
  });

  it('the vocabulary is the registry’s WIRED entries the policy names — no value, product, offer, source, region; no piece with a list of the store’s own sources or amounts', () => {
    const v = rulesVocabulary();
    expect(v.fields.map((f) => f.key).sort()).toEqual([...AI_FIELD_KEYS].filter((k) => FIELDS.find((f) => f.key === k)?.status === 'WIRED').sort());
    for (const bad of ['order.value', 'order.product', 'order.offer', 'order.source', 'order.region', 'order.currency', 'order.createdOn']) expect(v.fields.map((f) => f.key)).not.toContain(bad);
    expect(v.pieces.map((p) => p.key).sort()).toEqual([...AI_PIECE_KEYS].filter((k) => SORT_PIECES.find((p) => p.key === k)?.status === 'WIRED').sort());
    for (const bad of ['SOURCE_RANK', 'VALUE_RANGE_FIRST']) expect(v.pieces.map((p) => p.key)).not.toContain(bad);
    expect(v.buckets.map((b) => b.key).sort()).toEqual(BUCKETS.filter((b) => b.status === 'WIRED').map((b) => b.key as string).sort());
  });

  it('the vocabulary holds only the registry’s own words (fixed values), never a live list', () => {
    for (const f of rulesVocabulary().fields) for (const val of f.values ?? []) expect(typeof val.value).toBe('string');
    expect(text).not.toMatch(/phone|mobile|address|email|customer|@/i);
  });

  it('the number of rules is a number, never a name; clamps and non-numbers are safe', () => {
    expect(buildRulesPayload(rulesFactsOf([], 0, 14), Number.NaN, 4).existingRules).toBe(0);
    expect(buildRulesPayload(rulesFactsOf([], 0, 14), 99_999, 4).existingRules).toBe(1000);
  });

  it('an empty week is an honest empty payload: nothing to count is null, never zero', () => {
    const facts = rulesFactsOf([], 0, 14);
    expect(facts.total).toEqual({ pulled: 0, reached: 0, confirmed: 0 });
    expect(facts.firstCallMedianMinutes).toBeNull();
  });
});

const good = (over: Record<string, unknown> = {}) => ({
  nameAr: 'الأقدم أول بالجديد', reasonAr: 'الطلبات القديمة بتتأخر', blend: 'ORDER', buckets: ['NEW'], filters: null, pieces: [{ piece: 'OLDEST' }], limits: null, window: null, ...over,
});

describe('the answer is read into a fixed form and an ordinary rule', () => {
  it('a good suggestion becomes a rule that passes the model’s own validator — PULL only, never locked, protected, one-off or ended', () => {
    const s = suggestionOf(good(), 'ai-x-1');
    expect(s?.rule).toMatchObject({ id: 'ai-x-1', blend: 'ORDER', locked: false, oneOff: false, end: null, then: [{ action: 'PULL', buckets: ['NEW'] }] });
    expect(s?.rule.protected).toBeUndefined();
    expect(s?.reasonAr).toBe('الطلبات القديمة بتتأخر');
  });

  it('a condition on an allowed field with its limits and an hour window is built as asked', () => {
    const s = suggestionOf(
      good({ blend: 'REPLACE', filters: { op: 'AND', items: [{ field: 'order.age', operator: 'gte', value: 180 }] }, pieces: [{ piece: 'TIME_WINDOW', from: '22:00', to: '06:00' }], limits: { count: 20, perBucket: { NEW: 100 } }, window: { from: '16:00', to: '18:00', weekdays: [0, 1] }, buckets: ['NEW'] }),
      'ai-x-2'
    );
    expect(s?.rule.limits).toEqual({ count: 20, perBucket: { NEW: 100 } });
    expect(s?.rule.when).toEqual({ kind: 'SCHEDULE', schedule: { kind: 'RECURRING', weekdays: [0, 1], window: { from: '16:00', to: '18:00' } } });
  });

  it('NEGATIVE: whatever is outside the form or the policy is dropped — never trimmed into a rule', () => {
    const bad: unknown[] = [
      good({ filters: { op: 'AND', items: [{ field: 'order.value', operator: 'gte', value: 50 }] } }), // money
      good({ filters: { op: 'AND', items: [{ field: 'order.product', operator: 'is', value: 'p1' }] } }), // a store list
      good({ filters: { op: 'AND', items: [{ field: 'order.age', operator: 'gte', value: 10, of: { userIds: ['u1'], roleIds: [] } }] } }),
      good({ filters: { op: 'AND', items: [{ field: 'agent.role', operator: 'is', value: 'r1' }] } }),
      good({ pieces: [{ piece: 'SOURCE_RANK', ranking: ['a'] }] }),
      good({ pieces: [{ piece: 'VALUE_RANGE_FIRST', ranges: [{ from: 1, to: 2 }] }] }),
      good({ blend: 'DELETE' }),
      good({ buckets: [] }),
      good({ buckets: ['NOT_A_BUCKET'] }),
      good({ window: { from: '25:00', to: '06:00' } }),
      good({ window: { from: '10:00', to: '11:00', weekdays: [9] } }),
      good({ limits: { count: 1.5 } }),
      good({ limits: { sneaky: 1 } }),
      good({ limits: { perBucket: { NOPE: 1 } } }),
      good({ nameAr: '' }),
      good({ reasonAr: 'x'.repeat(401) }),
      good({ filters: { op: 'AND', items: [{ field: 'order.age', operator: 'explode', value: 1 }] } }), // the model's validator refuses it
      'a string',
      null,
    ];
    for (const raw of bad) expect(suggestionOf(raw, 'ai-x-1'), JSON.stringify(raw)).toBeNull();
  });

  it('extra keys the model adds (an assignment, a lock, a protection, a trigger, people) never reach the rule', () => {
    const s = suggestionOf({ ...good(), locked: true, protected: true, oneOff: true, trigger: 'INTAKE', userIds: ['u1'], assignment: { userIds: ['u1'] }, enabled: false }, 'ai-x-1');
    expect(s?.rule).toMatchObject({ locked: false, oneOff: false, enabled: true });
    expect(s?.rule.trigger).toBeUndefined();
    expect(s?.rule.protected).toBeUndefined();
    expect(JSON.stringify(s?.rule)).not.toContain('u1');
  });

  it('the cap is the owner\'s number: a smaller or larger one changes how many are kept, and the payload tells the model the same number', () => {
    const six = Array.from({ length: 6 }, (_, i) => good({ nameAr: `قاعدة ${i}` }));
    const answer = JSON.stringify({ suggestions: six });
    expect(parseRulesAnswer(answer, 'a', 2)?.suggestions).toHaveLength(2);
    expect(parseRulesAnswer(answer, 'a', 6)?.suggestions).toHaveLength(6);
    expect(buildRulesPayload(rulesFactsOf([], 0, 14), 0, 2).maxSuggestions).toBe(2);
    expect(buildRulesPayload(rulesFactsOf([], 0, 14), 0, 0).maxSuggestions).toBe(1);
  });

  it('the window is the owner\'s number: the facts carry the days they were asked for', () => {
    expect(rulesFactsOf([], 0, 30).days).toBe(30);
    expect(rulesFactsOf([], 0, 7).days).toBe(7);
  });

  it('the two defaults are the numbers the code used to hold, and the prompt names no figure of its own', async () => {
    expect(GAME_NUMBER_DEFS.aiFactsDays.default).toBe(14);
    expect(GAME_NUMBER_DEFS.aiSuggestMax.default).toBe(4);
    const { readFileSync } = await import('node:fs');
    const prompts = readFileSync('src/lib/ai-prompts.ts', 'utf8');
    expect(prompts).not.toMatch(/اقترح من 1 لـ\d/);
    expect(prompts).toContain('maxSuggestions');
  });

  it('the list: a code fence is fine, at most four are kept, the dropped are counted, ids are unique and stamped', () => {
    const six = Array.from({ length: 6 }, (_, i) => good({ nameAr: `قاعدة ${i}` }));
    const read = parseRulesAnswer('```json\n' + JSON.stringify({ suggestions: [...six, good({ blend: 'NOPE' })] }) + '\n```', 'abc', MAX_SUGGESTIONS);
    expect(read?.suggestions).toHaveLength(MAX_SUGGESTIONS);
    expect(read?.dropped).toBe(7 - MAX_SUGGESTIONS);
    expect(new Set(read?.suggestions.map((s) => s.rule.id)).size).toBe(MAX_SUGGESTIONS);
    expect(read?.suggestions.every((s) => s.rule.id.startsWith('ai-abc-'))).toBe(true);
  });

  it('an empty list is «the model has nothing to suggest»; a list in which nothing is a rule is NOT an answer; garbage is not an answer', () => {
    expect(parseRulesAnswer('{"suggestions":[]}', 'a', 4)).toEqual({ suggestions: [], dropped: 0 });
    expect(parseRulesAnswer(JSON.stringify({ suggestions: [good({ blend: 'NOPE' })] }), 'a', 4)).toBeNull();
    for (const junk of ['', 'sorry', '[]', '{"decisions":[]}', '{"suggestions":"x"}', 'x'.repeat(40_000), JSON.stringify({ suggestions: Array(21).fill(good()) })]) expect(parseRulesAnswer(junk, 'a', 4), junk.slice(0, 20)).toBeNull();
  });
});

describe('asking the model: one call, the aggregates only, and a failure is a word', () => {
  beforeEach(() => {
    ai.calls.length = 0;
    ai.throws = null;
    ai.answer = JSON.stringify({ suggestions: [good()] });
  });
  const payload = buildRulesPayload(rulesFactsOf(ORDERS, 3, FACTS_DAYS), 0, MAX_SUGGESTIONS);

  it('the one request is the payload, as JSON, for the «rules» job — and nothing of a customer is in its body', async () => {
    const out = await askRulesModel('c1', payload, 'st', MAX_SUGGESTIONS);
    expect(out).toMatchObject({ ok: true, dropped: 0 });
    expect(ai.calls).toHaveLength(1);
    expect(ai.calls[0]).toMatchObject({ companyId: 'c1', job: RULES_JOB, json: true });
    expect(JSON.parse(ai.calls[0].user)).toEqual(JSON.parse(JSON.stringify(payload)));
    for (const planted of ['REAL-ORDER-ID', 'REAL-AGENT-ID', 'REAL-PRODUCT-ID', 'Sami', '0791234567']) expect(ai.calls[0].user).not.toContain(planted);
  });

  it('every failure is a code and nothing throws; the model that is missing, over its ceiling, slow, broken or unreadable', async () => {
    ai.throws = new AiNotConfigured();
    expect(await askRulesModel('c1', payload, 's', MAX_SUGGESTIONS)).toEqual({ ok: false, code: 'NOT_CONFIGURED' });
    ai.throws = new AiCapReached('DAY');
    expect(await askRulesModel('c1', payload, 's', MAX_SUGGESTIONS)).toEqual({ ok: false, code: 'CAP_REACHED' });
    ai.throws = Object.assign(new Error('x'), { name: 'AbortError' });
    expect(await askRulesModel('c1', payload, 's', MAX_SUGGESTIONS)).toEqual({ ok: false, code: 'TIMEOUT' });
    ai.throws = new Error('boom with a secret');
    expect(await askRulesModel('c1', payload, 's', MAX_SUGGESTIONS)).toEqual({ ok: false, code: 'PROVIDER_ERROR' });
    ai.throws = null;
    ai.answer = 'not json';
    expect(await askRulesModel('c1', payload, 's', MAX_SUGGESTIONS)).toEqual({ ok: false, code: 'BAD_ANSWER' });
  });
});

const CONTEXT_AGENT = { id: 'a1', nameAr: 'a1', workFrom: 0, workTo: 1439, restDays: [], restToday: false, disabled: false, jobRoleIds: [], shiftsToday: [], attendance: { checkedIn: false, checkedOut: false, firstInAtMs: null, lastOutAtMs: null } };
const DESK: ConflictDesk = { timezone: 'UTC', agents: [CONTEXT_AGENT] };
const BASE_RULE: ConflictBase = { buckets: ['NEW', 'NO_ANSWER_DUE'], filters: {}, caps: {}, stack: {}, pullsPerHour: 12 };
const context = { desk: DESK, base: BASE_RULE, instant: NOW };

describe('the guard judges each suggestion as a save it would be — and writes nowhere', () => {
  const doc = document([], ['a1']);

  it('a clean suggestion passes, carries the document as it would stand, and the document in force is untouched', () => {
    const s = suggestionOf(good(), 'ai-x-1')!;
    const { judged, refused } = judgeSuggestions(doc, [s], context, ['a1']);
    expect(refused).toBe(0);
    expect(judged).toHaveLength(1);
    expect(judged[0].after.rules.map((r) => r.id)).toEqual(['ai-x-1']);
    expect(doc.rules).toEqual([]);
    expect(doc.assignments).toEqual([]);
  });

  it('NEGATIVE: a suggestion the guard refuses (a replacement that leaves «الجديد» with nobody) is dropped and counted — never offered', () => {
    const gap = suggestionOf(good({ blend: 'REPLACE', buckets: ['NO_ANSWER_DUE'], pieces: null }), 'ai-x-2')!;
    const fine = suggestionOf(good(), 'ai-x-3')!;
    const { judged, refused } = judgeSuggestions(doc, [gap, fine], context, ['a1']);
    expect(refused).toBe(1);
    expect(judged.map((j) => j.rule.id)).toEqual(['ai-x-3']);
  });
});

describe('«جرّب على أمس» for each suggestion, within a budget', () => {
  const people = [agent('a1')];
  const w = world({ agents: people, orders: [order('o1'), order('o2', { arrivalMs: 0 })], pulls: [pull('a1', 10), pull('a1', 11)] });
  const doc = document([], ['a1']);
  const judged = judgeSuggestions(doc, [suggestionOf(good({ pieces: [{ piece: 'NEWEST' }] }), 'ai-x-1')!], context, ['a1']).judged;

  it('answers with counts and sentences in words, no id', () => {
    const [one] = dryRunSuggestions(w, doc, judged, () => 'موظفة', () => false);
    expect(one).toMatchObject({ pulled: 2 });
    expect(typeof one?.differs).toBe('boolean');
    expect(Array.isArray(one?.sentencesAr)).toBe(true);
    expect(JSON.stringify(one)).not.toMatch(/o1|o2|a1/);
  });

  it('a suggestion the time budget did not reach answers null — never a guess', () => {
    expect(dryRunSuggestions(w, doc, judged, () => 'موظفة', () => true)).toEqual([null]);
  });
});

describe('the folder writes nothing and activates nothing (the source is read)', () => {
  const dir = __dirname;
  const sources = readdirSync(dir).filter((f) => f.endsWith('.ts') && !f.endsWith('.test.ts'));
  const read = (f: string) => readFileSync(join(dir, f), 'utf8');

  it('there are the four files, and no one of them imports a writer of the engine’s store or the rules door', () => {
    expect(sources.sort()).toEqual(['answer.ts', 'facts.ts', 'payload.ts', 'suggest.ts']);
    for (const f of sources) {
      const src = read(f);
      expect(src, f).not.toMatch(/\b(saveEngine|changeStoreEngine|changeStoreEngineIn|setEngineSwitch|setEditorSwitch|revertEngine|installDefaults|endOneOffs|logAudit)\b/);
      expect(src, f).not.toMatch(/from ['"](?:@\/lib\/db|\.\.\/\.\.\/\.\.\/db|\.\.\/storage)['"]/);
      expect(src, f).not.toMatch(/\b(?:db|tx|prisma)\.\w+\.(create|createMany|update|updateMany|upsert|delete|deleteMany)\b/);
    }
  });

  it('the one door that asks the model is this folder’s (`aiChat` only in suggest.ts) and it logs neither the payload nor the answer', () => {
    for (const f of sources.filter((s) => s !== 'suggest.ts')) expect(read(f), f).not.toMatch(/\baiChat\b/);
    const suggest = read('suggest.ts');
    expect(suggest).not.toMatch(/console\.(log|info|debug)/);
    expect(suggest.match(/console\.warn\([^)]*\)/g)).toEqual(["console.warn('[confirmation/ai-rules] no answer:', code)"]);
  });
});
