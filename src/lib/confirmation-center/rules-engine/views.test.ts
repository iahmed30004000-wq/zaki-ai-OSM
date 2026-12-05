import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { WORLD_DATE, WORLD_DAY_START_MS, rngOf, seededWorld } from '@/components/confirmation/rules-editor/pro/geometry/seeded-world';
import { validateRule, type EngineDocument, type Rule } from './model';
import { resolve, type AgentContext, type Moment } from './resolve';
import { NEUTRAL_QUEUE, agentContextOf, isWorking } from './segments';
import { NOT_REACHED_AR, buildCheck } from './views';

/**
 * ═══════════════════════════════════════════════════════════════════════
 * RE3f — «افحص موظفة»'s BUILDER (`views.ts`; the day table's is `simple/views/day-table.test.ts`). DEFINITION OF DONE it pins:
 *  3. «افحص»: the sentence names what stops her (the door's stops first), a spent quota is said, and the bucket announced is the first one with quota left AND an order waiting;
 *  4. the file holds no customer field and no clock of its own.
 * ═══════════════════════════════════════════════════════════════════════
 */
const SEEDS = Array.from({ length: 300 }, (_, i) => 41000 + i);
const WEEKDAY = new Date(`${WORLD_DATE}T00:00:00Z`).getUTCDay();

function rule(over: Partial<Rule> & { id: string }): Rule {
  const r: Rule = {
    nameAr: `قاعدة ${over.id}`, enabled: true, locked: false, blend: 'REPLACE', when: { kind: 'SCHEDULE', schedule: { kind: 'RECURRING', weekdays: [] } }, filters: null,
    then: [{ action: 'PULL', buckets: ['NO_ANSWER_DUE'] }], limits: {}, end: null, oneOff: false, ...over,
  };
  const checked = validateRule(r);
  if (!checked.ok) throw new Error(checked.errorAr);
  return r;
}

describe('3 · «افحص»', () => {
  const doc = (rules: Rule[]): EngineDocument => ({ version: 1, enabled: true, rules, plans: [], assignments: rules.map((r) => ({ id: `a-${r.id}`, ruleId: r.id, userIds: ['u1'], roleIds: [] })) });
  const solve = (rules: Rule[], counters: AgentContext['counters'] = {}) => {
    const context: AgentContext = { ...agentContextOf({ id: 'u1', workFrom: 0, workTo: 1440, jobRoleIds: [] } as never, true), counters };
    const moment: Moment = { instantMs: WORLD_DAY_START_MS + 600 * 60_000, date: WORLD_DATE, minute: 600, weekday: WEEKDAY };
    const resolved = resolve({ document: doc(rules), base: { buckets: ['NEW', 'DEFERRED_DUE', 'NO_ANSWER_DUE'], filters: {}, caps: {}, stack: {} }, queue: NEUTRAL_QUEUE }, context, moment);
    return { resolved, context };
  };
  const ask = (rules: Rule[], extra: Partial<Parameters<typeof buildCheck>[0]> = {}) => {
    const { resolved, context } = solve(rules);
    return buildCheck({ agentId: 'u1', turn: 1, nameAr: null, at: new Date(WORLD_DAY_START_MS), stops: [], resolved, context, rules, waiting: { NEW: 3, NO_ANSWER_DUE: 2 }, planned: false, ...extra });
  };

  it('announces the first bucket with quota left AND an order waiting, in the rule’s own order', () => {
    const a = ask([rule({ id: 'r1', then: [{ action: 'PULL', buckets: ['NO_ANSWER_DUE', 'NEW'] }] })]);
    expect(a.pullFrom).toBe('NO_ANSWER_DUE');
    expect(a.buckets.map((b) => b.bucket)).toEqual(['NO_ANSWER_DUE', 'NEW']);
    expect(a.sentenceAr).toContain('لا رد اللي إجا وقته');
    expect(a.decidedBy.map((d) => d.ruleId)).toEqual(['r1']);
    expect(a.engineDeals).toBe(true);
  });

  it('skips an empty bucket: nothing waiting in the first one announces the second', () => {
    const a = ask([rule({ id: 'r1', then: [{ action: 'PULL', buckets: ['NO_ANSWER_DUE', 'NEW'] }] })], { waiting: { NEW: 4, NO_ANSWER_DUE: 0 } });
    expect(a.pullFrom).toBe('NEW');
  });

  it('nothing waiting anywhere is said honestly, not as a bucket', () => {
    const a = ask([rule({ id: 'r1' })], { waiting: { NEW: 0, NO_ANSWER_DUE: 0 } });
    expect(a.pullFrom).toBeNull();
    expect(a.sentenceAr).toContain('ما في طلب مناسب');
  });

  it('a stop of the door comes first and nothing is promised', () => {
    const a = ask([rule({ id: 'r1' })], { stops: ['اليوم يوم راحتها — ما بتسحب.'] });
    expect(a.stops).toEqual(['اليوم يوم راحتها — ما بتسحب.']);
    expect(a.sentenceAr).toBe('اليوم يوم راحتها — ما بتسحب.');
    expect(a.pullFrom).toBeNull();
  });

  it('every quota spent is a stop, said in the desk’s voice', () => {
    const r = rule({ id: 'r1', limits: { perBucket: { NO_ANSWER_DUE: 2 } } });
    const { resolved, context } = solve([r], { NO_ANSWER_DUE: { doneToday: 2, doneThisHour: 0, doneThisRun: 2, inHand: 0 } });
    const a = buildCheck({ agentId: 'u1', turn: 1, nameAr: null, at: new Date(WORLD_DAY_START_MS), stops: [], resolved, context, rules: [r], waiting: { NO_ANSWER_DUE: 5 }, planned: false });
    expect(resolved.exhausted).toContain('NO_ANSWER_DUE');
    expect(a.stops.length).toBe(1);
    expect(a.stops[0]).toContain('خلّصتي حصتك');
    expect(a.pullFrom).toBeNull();
  });

  it('RE5b-3: the chain that reaches her is said in plain Arabic, from the same function the pull reads (and only through baskets she holds)', () => {
    const ab = rule({ id: 'ab', then: [{ action: 'PULL', buckets: ['NO_ANSWER_DUE', 'DEFERRED_DUE', 'NEW'] }, { action: 'MOVE', from: 'NO_ANSWER_DUE', to: 'DEFERRED_DUE' }] });
    const bc = rule({ id: 'bc', then: [{ action: 'MOVE', from: 'DEFERRED_DUE', to: 'NEW' }] });
    const said = ask([ab, bc]).moves;
    expect(said).toEqual(['لا رد ← المؤجّل ← الجديد: بتنعطى بمكان الجديد', 'المؤجّل ← الجديد: بتنعطى بمكان الجديد']);
    expect(ask([bc, ab]).moves).toEqual(said);
    // «deferred» is not among her baskets: the chain breaks there, nothing is said about the cut part
    const cut = rule({ id: 'cut', then: [{ action: 'PULL', buckets: ['NO_ANSWER_DUE', 'NEW'] }, { action: 'MOVE', from: 'NO_ANSWER_DUE', to: 'DEFERRED_DUE' }, { action: 'MOVE', from: 'DEFERRED_DUE', to: 'NEW' }] });
    expect(ask([cut]).moves).toEqual([]);
  });

  it('no rule reaches her: the base is what runs, said so', () => {
    const a = buildCheck({ agentId: 'u1', turn: 1, nameAr: null, at: new Date(WORLD_DAY_START_MS), stops: [], resolved: null, context: null, rules: [], waiting: {}, planned: false });
    expect(a.engineDeals).toBe(false);
    expect(a.notes).toEqual([NOT_REACHED_AR]);
    expect(a.sentenceAr).toBe(NOT_REACHED_AR);
  });

  it('a one-off and a running plan are noted', () => {
    const a = ask([rule({ id: 'one', oneOff: true, end: { count: 3 } })], { planned: true });
    expect(a.notes.join(' ')).toContain('«قاعدة one» قاعدة عابرة');
    expect(a.notes.join(' ')).toContain('خطة لا رد');
  });

  it('seeded: the announced bucket is always one the resolver left open', () => {
    for (const seed of SEEDS.slice(0, 80)) {
      const r = rngOf(seed);
      const w = seededWorld(seed);
      const agent = r.pick(w.seats);
      const minute = r.int(1440);
      const moment: Moment = { instantMs: WORLD_DAY_START_MS + minute * 60_000, date: WORLD_DATE, minute, weekday: WEEKDAY };
      const context = agentContextOf(agent, isWorking(agent, WEEKDAY, minute));
      const resolved = resolve({ document: w.document, base: { buckets: w.base.buckets, filters: w.base.filters, caps: w.base.caps, stack: w.base.stack }, queue: w.queue, runs: w.runs }, context, moment);
      const a = buildCheck({ agentId: agent.id, turn: 1, nameAr: null, at: new Date(moment.instantMs), stops: [], resolved, context, rules: w.document.rules, waiting: { NEW: 1, DEFERRED_DUE: 1, NO_ANSWER_DUE: 1 }, planned: false });
      if (a.pullFrom) expect(resolved.buckets.filter((b) => resolved.quotaLeft[b] !== 0), `seed=${seed}`).toContain(a.pullFrom);
      expect(a.buckets.map((b) => b.bucket), `seed=${seed}`).toEqual([...resolved.buckets]);
    }
  });
});

describe('4 · the file', () => {
  const src = readFileSync(join(process.cwd(), 'src', 'lib', 'confirmation-center', 'rules-engine', 'views.ts'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');
  it('names no customer field and reads no clock, database or network', () => {
    expect(src).not.toMatch(/\b(?:customer\w*|phone\w*|mobile|address\w*|whatsapp|email)\b|زبون|هاتف|عنوان/i);
    expect(src).not.toMatch(/\bDate\.now\s*\(|\bnew Date\s*\(|Math\.random\s*\(|from\s+['"][^'"]*\/db['"]|\bfetch\s*\(|\bprisma\b/);
  });
});
