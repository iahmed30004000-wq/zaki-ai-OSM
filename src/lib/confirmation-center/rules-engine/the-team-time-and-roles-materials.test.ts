import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { findEngineConflicts } from './conflicts';
import { tally } from './counters';
import { everyWord, peersWord } from './materials-words';
import { validateRule, type Assignment, type EngineDocument, type PeerOf, type Rule } from './model';
import { selectorsOf } from './peers';
import { BUCKET_KEYS, FIELDS, WIRED_PROOFS, fieldByKey, peersOf, wiredOnly, FIELDS as ALL_FIELDS, ACTIONS, EVENTS, type Facts, type TeamFacts } from './registry';
import { matches, momentOf, resolve, type AgentContext } from './resolve';
import type { ConflictAgent, ConflictBase } from './segments';
import { describeRule } from '../../../components/confirmation/rules-editor/simple/model/describe';

/**
 * MAT-2 — the materials of the team, the agent's time and her roles, at the doors: validated with Arabic sentences, judged by the checker, said by the shared sentence
 * function, with no customer in what they read. (The proof that they move the REAL pull is `the-pull-reads-the-team-the-agent-time-and-her-roles.proof.test.ts`.)
 */

const zero = Object.fromEntries(BUCKET_KEYS.map((b) => [b, 0])) as Record<(typeof BUCKET_KEYS)[number], number>;
const base = (over: Partial<Rule> = {}): Rule => ({
  id: 'r1', nameAr: 'قاعدة', enabled: true, locked: false, blend: 'REPLACE', when: { kind: 'SCHEDULE', schedule: { kind: 'RECURRING', weekdays: [] } }, filters: null,
  then: [{ action: 'PULL', buckets: ['NEW'] }], limits: {}, end: null, oneOff: false, ...over,
});
const refusal = (r: Rule): string => {
  const v = validateRule(r);
  if (v.ok) throw new Error('expected a refusal');
  return v.errorAr;
};
const peerFilter = (of: unknown, extra: object = {}): Rule => base({ filters: { op: 'AND', items: [{ field: 'peer.doneToday.NEW', operator: 'gte', value: 2, of, ...extra } as never] } });

describe('the door refuses a colleague condition without her, and says why', () => {
  it('«peer.*» needs at least one girl or role, ids only, within the limits', () => {
    expect(validateRule(peerFilter({ userIds: ['a1'], roleIds: [] })).ok).toBe(true);
    expect(validateRule(peerFilter({ userIds: [], roleIds: ['role-x'] })).ok).toBe(true);
    for (const bad of [undefined, {}, { userIds: [], roleIds: [] }, { userIds: ['bad id!'], roleIds: [] }, { userIds: ['a', 'a'], roleIds: [] }, { userIds: ['a1'], roleIds: [], name: 'x' }]) {
      expect(refusal(peerFilter(bad)), JSON.stringify(bad)).toMatch(/زميلات|موظفة|دور/);
    }
  });
  it('an ordinary field never takes colleagues', () => {
    const r = base({ filters: { op: 'AND', items: [{ field: 'agent.inHand', operator: 'gte', value: 1, of: { userIds: ['a1'], roleIds: [] } } as never] } });
    expect(refusal(r)).toMatch(/ما بتاخد زميلات/);
  });
  it('the event «a colleague finished her quota» needs her too; another event takes none', () => {
    const event = (watch: unknown): Rule => base({ when: { kind: 'EVENT', event: 'PEER_DONE_QUOTA', ...(watch === undefined ? {} : { watch }) } as never });
    expect(validateRule(event({ userIds: ['a1'], roleIds: [] })).ok).toBe(true);
    expect(refusal(event(undefined))).toMatch(/زميلة|دور/);
    expect(refusal(base({ when: { kind: 'EVENT', event: 'NEW_EMPTY', watch: { userIds: ['a1'], roleIds: [] } } as never }))).toMatch(/ما بتاخد زميلات/);
  });
  it('a quota «every N minutes» needs N, and N goes only with it', () => {
    const quota = (over: object): Rule => base({ then: [{ action: 'PULL', buckets: ['NEW'] }, { action: 'QUOTA', per: 'EVERY', limit: 2, ...over }] });
    expect(validateRule(quota({ everyMinutes: 30 })).ok).toBe(true);
    expect(refusal(quota({}))).toMatch(/كم دقيقة/);
    expect(refusal(quota({ everyMinutes: 0 }))).toMatch(/دقيقة|رقم/);
    expect(refusal(base({ then: [{ action: 'PULL', buckets: ['NEW'] }, { action: 'QUOTA', per: 'HOUR', limit: 2, everyMinutes: 30 }] }))).toMatch(/عدد الدقائق بس/);
  });
});

describe('agent.role matches ANY of her roles (M10), a single role exactly as before', () => {
  const role = fieldByKey('agent.role');
  const agent = (roles?: string[], first = ''): Facts => ({ agent: { role: first, ...(roles && { roles }), inShift: true, inHand: 0, doneToday: zero, quotaLeft: { ...zero, NEW: null } as never } });
  const holds = (operator: string, value: string | string[], facts: Facts) => matches({ op: 'AND', items: [{ field: 'agent.role', operator, value }] }, facts);
  it('is registered with a multi-value reader', () => expect(role?.readAll).toBeTypeOf('function'));
  it('a girl with two roles fits either; «مش» needs none of them', () => {
    const two = agent(['ra', 'rb'], 'ra');
    expect([holds('is', 'ra', two), holds('is', 'rb', two), holds('is', 'rc', two)]).toEqual([true, true, false]);
    expect([holds('in', ['rb', 'rc'], two), holds('isNot', 'rb', two), holds('isNot', 'rc', two), holds('notIn', ['rc', 'rd'], two)]).toEqual([true, false, true, true]);
  });
  it('one role, no roles, or the old shape (no `roles`): the same answers as the single-role reader', () => {
    const one = agent(['ra'], 'ra');
    const old = agent(undefined, 'ra');
    const none = agent([], '');
    for (const f of [one, old]) expect([holds('is', 'ra', f), holds('isNot', 'ra', f), holds('in', ['ra', 'rb'], f), holds('notIn', ['rb'], f)]).toEqual([true, false, true, true]);
    expect([holds('is', 'ra', none), holds('isNot', 'ra', none), holds('in', ['ra'], none), holds('notIn', ['ra'], none)]).toEqual([false, true, false, true]);
  });
});

describe('the team facts are counts, and a colleague is chosen by the rule', () => {
  const peer = (roleIds: string[], done: number, quotaDone = false) => ({ roleIds, doneToday: { ...zero, NEW: done }, inHand: done, quotaDone });
  const team: TeamFacts = { doneToday: { ...zero, NEW: 9 }, inHand: 4, peers: { a1: peer(['rx'], 3), a2: peer(['rx', 'ry'], 4, true), a3: peer([], 5) } };
  it('peersOf picks by id and by role, once each', () => {
    expect(peersOf(team, { userIds: ['a3'], roleIds: ['ry'] }).map((p) => p.doneToday.NEW)).toEqual([4, 5]);
    expect(peersOf(team, { userIds: [], roleIds: [] })).toEqual([]);
  });
  it('peer.* sums the chosen girls; team.* reads the whole; no team = no match', () => {
    const facts: Facts = { team };
    const cond = (field: string, of?: PeerOf) => ({ op: 'AND' as const, items: [{ field, operator: 'is', value: field === 'team.inHand' ? 4 : 7, ...(of && { of }) }] });
    expect(matches(cond('peer.doneToday.NEW', { userIds: ['a1', 'a2'], roleIds: [] }), facts)).toBe(true);
    expect(matches(cond('team.inHand'), facts)).toBe(true);
    expect(matches(cond('peer.doneToday.NEW', { userIds: ['a1', 'a2'], roleIds: [] }), {})).toBe(false);
  });
  it('selectorsOf finds every colleague a document names (filters, ends, events)', () => {
    const doc: EngineDocument = {
      version: 1, enabled: true, plans: [], assignments: [],
      rules: [
        peerFilter({ userIds: ['a1'], roleIds: [] }),
        { ...base({ id: 'r2', when: { kind: 'EVENT', event: 'PEER_DONE_QUOTA', watch: { userIds: [], roleIds: ['rx'] } } as never }) },
      ],
    };
    expect(selectorsOf(doc)).toEqual([{ userIds: ['a1'], roleIds: [] }, { userIds: [], roleIds: ['rx'] }]);
  });
});

describe('the counters: pulled since her last pull from a bucket (M4)', () => {
  const at = (min: number, why: string) => ({ createdAt: new Date(Date.UTC(2026, 11, 1, 10, min)), metadata: JSON.stringify({ why }) });
  it('counts all her pulls until she pulls from the bucket, then restarts; the lines may come in any order', () => {
    const lines = [at(3, 'NEW'), at(1, 'NEW'), at(2, 'RETRY_DUE'), at(4, 'NEW')];
    const t = tally(lines, Date.UTC(2026, 11, 1, 11), 0);
    expect(t.counters.NO_ANSWER_DUE.pulledSince).toBe(2); // after her one retry came two new ones
    expect(t.counters.NEW.pulledSince).toBe(0);
    expect(t.counters.DEFERRED_DUE.pulledSince).toBe(4); // never pulled from it: all of her pulls today
    expect(t.pulled).toBe(4);
  });
});

describe('a quota «every N minutes» (M7) in the resolver, and its sentence', () => {
  const doc = (limit: number): EngineDocument => ({ version: 1, enabled: true, plans: [], assignments: [{ id: 'a', ruleId: 'r1', userIds: ['a1'], roleIds: [] }], rules: [base({ then: [{ action: 'PULL', buckets: ['NEW'] }, { action: 'QUOTA', bucket: 'NEW', per: 'EVERY', limit, everyMinutes: 30 }] })] });
  const NOW = Date.UTC(2026, 11, 1, 10, 0);
  const agentWith = (pulls: number[]): AgentContext => ({
    id: 'a1', roleIds: [], workFrom: 0, workTo: 1439, nowMs: NOW,
    facts: { role: '', inShift: true, inHand: 0, doneToday: zero, quotaLeft: { ...zero, NEW: null } as never },
    counters: { NEW: { doneToday: pulls.length, doneThisHour: 0, doneThisRun: 0, inHand: 0, pullsAtMs: pulls } },
  });
  const left = (pulls: number[]) => resolve({ document: doc(2), base: { buckets: ['NEW'], filters: {}, caps: {}, stack: {} }, queue: { count: zero, oldestAgeMinutes: zero } }, agentWith(pulls), momentOf(new Date(NOW), 'UTC')).quotaLeft.NEW;
  it('counts only the last N minutes', () => {
    expect(left([])).toBe(2);
    expect(left([NOW - 5 * 60_000])).toBe(1);
    expect(left([NOW - 5 * 60_000, NOW - 29 * 60_000])).toBe(0);
    expect(left([NOW - 5 * 60_000, NOW - 31 * 60_000])).toBe(1);
  });
  it('is said in Arabic by the shared sentence, on the card', () => {
    expect(everyWord(30)).toBe('كل 30 دقيقة');
    expect(everyWord(60)).toBe('كل ساعة');
    expect(everyWord(120)).toBe('كل ساعتين');
    expect(describeRule(doc(2).rules[0])).toContain('2 جديد كل 30 دقيقة');
  });
  it('a colleague condition and event say whom, by count and never by name', () => {
    expect(peersWord({ userIds: ['a1', 'a2'], roleIds: ['r'] })).toBe('(زميلتين محدّدتين ودور محدّد)');
    expect(describeRule(peerFilter({ userIds: ['a1'], roleIds: [] }))).toContain('(زميلة محدّدة)');
    const event = base({ when: { kind: 'EVENT', event: 'PEER_DONE_QUOTA', watch: { userIds: [], roleIds: ['r', 's'] } } as never });
    expect(describeRule(event)).toContain('(دورين محدّدين)');
  });
});

describe('the checker judges the new materials', () => {
  const agent = (id: string, roles: string[], over: Partial<ConflictAgent> = {}): ConflictAgent => ({
    id, nameAr: `موظفة ${id}`, workFrom: 540, workTo: 1020, restDays: [5], restToday: false, disabled: false, jobRoleIds: roles, shiftsToday: [], attendance: { checkedIn: false, checkedOut: false, firstInAtMs: null, lastOutAtMs: null }, ...over,
  });
  const BASE_STATE: ConflictBase = { buckets: ['NEW'], filters: {}, caps: {}, stack: {}, pullsPerHour: 12 };
  const give = (rules: Rule[], who: Record<string, string[]>): Assignment[] => rules.map((r) => ({ id: `as-${r.id}`, ruleId: r.id, userIds: who[r.id] ?? ['a1'], roleIds: [] }));
  const judge = (rules: Rule[], who: Record<string, string[]> = {}) =>
    findEngineConflicts({ document: { version: 1, enabled: true, plans: [], rules, assignments: give(rules, who) } }, { timezone: 'UTC', agents: [agent('a1', ['r1']), agent('a2', ['r1'])] }, BASE_STATE, undefined, new Date('2026-12-01T09:00:00Z'));

  it('«every N minutes» above what she can pull in N minutes is told, in Arabic; a reachable one is not', () => {
    const quota = (limit: number) => base({ then: [{ action: 'PULL', buckets: ['NEW'] }, { action: 'QUOTA', bucket: 'NEW', per: 'EVERY', limit, everyMinutes: 30 }] });
    const told = judge([quota(20)]).find((c) => c.code === 'QUOTA_NEVER_MET');
    expect(told?.messageAr).toMatch(/كل 30 دقيقة/);
    expect(judge([quota(4)]).map((c) => c.code)).not.toContain('QUOTA_NEVER_MET');
  });
  it('a colleague the desk does not have is told; one it has is not', () => {
    expect(judge([peerFilter({ userIds: ['ghost'], roleIds: [] })]).find((c) => c.code === 'FILTER_EMPTY')?.messageAr).toMatch(/مش عالمكتب/);
    expect(judge([peerFilter({ userIds: ['a2'], roleIds: [] })]).map((c) => c.code)).not.toContain('FILTER_EMPTY');
    expect(judge([peerFilter({ userIds: [], roleIds: ['no-such-role'] })]).find((c) => c.code === 'FILTER_EMPTY')?.messageAr).toMatch(/دور ما فيه ولا موظفة/);
  });
  it('the event «a colleague finished her quota» that nobody can ever trigger is told; with a quota on her it is not', () => {
    const event = base({ id: 'e', when: { kind: 'EVENT', event: 'PEER_DONE_QUOTA', watch: { userIds: ['a2'], roleIds: [] } } as never });
    const quota = base({ id: 'q', limits: { perBucket: { NEW: 5 } } });
    expect(judge([event], { e: ['a1'] }).find((c) => c.code === 'QUOTA_NEVER_MET')?.messageAr).toMatch(/ما رح تنطلق/);
    expect(judge([event, quota], { e: ['a1'], q: ['a2'] }).filter((c) => c.messageAr.includes('ما رح تنطلق'))).toEqual([]);
  });
});

describe('the registry says what is wired, and no customer is read', () => {
  const MAT2 = FIELDS.filter((f) => f.key.startsWith('team.') || f.key.startsWith('peer.') || /^agent\.(pulledSince|checkedIn|checkedOut|minutesSince|forcedHoursNow)/.test(f.key));
  it('the fields, the event and the quota period the proof drives are WIRED and offered; the rest stay out of the editor', () => {
    const offered = new Set(wiredOnly({ fields: ALL_FIELDS, buckets: [], operators: [], sortPieces: [], actions: ACTIONS, events: EVENTS }).fields.map((f) => f.key));
    for (const key of ['agent.pulledSince.NEW', 'agent.pulledSince.NO_ANSWER_DUE', 'team.doneToday.NEW', 'team.inHand', 'peer.doneToday.DEFERRED_DUE', 'peer.inHand', 'agent.checkedIn', 'agent.checkedOut', 'agent.minutesSinceCheckIn', 'agent.minutesSinceShiftStart', 'agent.forcedHoursNow', 'agent.role']) expect(offered.has(key), key).toBe(true);
    expect(offered.has('agent.pulledSince.ISSUES')).toBe(false);
    expect(EVENTS.find((e) => e.key === 'PEER_DONE_QUOTA')?.status).toBe('WIRED');
    for (const f of MAT2.filter((x) => offered.has(x.key))) expect(WIRED_PROOFS[`field:${f.key}`]).toMatch(/the-pull-reads-the-team-the-agent-time-and-her-roles/);
  });
  it('a field about colleagues carries the colleagues the rule names, none is built in', () => {
    for (const f of MAT2.filter((x) => x.key.startsWith('peer.'))) expect(f.readOf, f.key).toBeTypeOf('function');
    for (const f of MAT2.filter((x) => !x.key.startsWith('peer.'))) expect(f.readOf, f.key).toBeUndefined();
  });
  it('the files that read the team keep no name, phone, address or money: they hold ids, counts and times', () => {
    for (const file of ['team.ts', 'peers.ts', 'agent-context.ts', 'counters.ts', 'materials-words.ts']) {
      const code = readFileSync(`${__dirname}/${file}`, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
      expect(code, file).not.toMatch(/customer|phone|address|totalAmount|price|fullName|\bname\b|\.name\b/i);
    }
  });
  it('the registry carries no default that acts as a built-in rule: a period range is only a min and a max', () => {
    const every = ACTIONS.find((a) => a.key === 'QUOTA')?.params.find((p) => p.key === 'everyMinutes');
    expect(every).toMatchObject({ required: false, min: 1, max: 10_080 });
    expect(every).not.toHaveProperty('default');
  });
});
