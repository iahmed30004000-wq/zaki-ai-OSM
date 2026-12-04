import { World, at, minutesBefore, pullFrom, rule, COUNTRY } from './pull-proof-world';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { applyChange, type GuardState } from './guard';
import type { EngineDocument, Rule } from './model';
import { momentOf, resolve, type AgentContext } from './resolve';
import { RULE_TEMPLATES } from './templates';
import { BUCKET_KEYS } from './registry';

/**
 * RE5a — THE RELATIVE SCHEDULE («الأسبوع الجاي», «بكرا», «بعد N أيام»). It counts from the DATE THE RULE WAS SAVED: the door (`applyChange`) stamps `savedOn` on it; the
 * resolver stays pure (the instant and the anchor are parameters). A rule saved through the real rules door follows the real pull on the right days, and the library's
 * templates «الأسبوع الجاي» / «بكرا الساعة 2» (BACKLOG RL-C-1) now work as they are. (Not a `.proof.test.ts`: no registry entry is flipped by this file.)
 */

vi.mock('@/lib/audit', () => ({ logAudit: async () => undefined }));
vi.mock('@/lib/rate-limit', () => ({ rateLimit: () => ({ allowed: true, retryAfterSec: 0 }) }));

let pullRoute: () => Promise<Response>;
let door: { PUT: (r: Request) => Promise<Response> };
beforeAll(async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  pullRoute = (await import('@/app/api/confirmation/pull/route')).POST;
  door = await import('@/app/api/settings/confirmation-center/rules-engine/route');
});
afterAll(() => vi.useRealTimers());

const relative = (over: Partial<Rule> = {}): Rule =>
  rule('next-week', { then: [pullFrom(['NO_ANSWER_DUE'])], when: { kind: 'SCHEDULE', schedule: { kind: 'RELATIVE', unit: 'WEEK', offset: 1 } }, ...over } as never);

// ───────────────────────── the door stamps the day ─────────────────────────

const agent = { id: 'a1', nameAr: 'موظفة X', workFrom: 540, workTo: 1020, restDays: [5], restToday: false, disabled: false, jobRoleIds: [], shiftsToday: [], attendance: { checkedIn: false, checkedOut: false, firstInAtMs: null, lastOutAtMs: null } };
const EMPTY: EngineDocument = { version: 1, enabled: true, rules: [], plans: [], assignments: [] };
const guard = (document: EngineDocument = EMPTY, timezone = 'UTC', instant = new Date('2026-12-01T21:30:00Z')): GuardState => ({
  document,
  context: { desk: { timezone, agents: [agent, { ...agent, id: 'a2', nameAr: 'موظفة Y' }] }, base: { buckets: ['NEW', 'NO_ANSWER_DUE'], filters: {}, caps: {}, stack: {} }, instant },
});
const WHO = { userIds: ['a1'], roleIds: [] };
const saved = (s: GuardState, r: Rule): GuardState => {
  const done = applyChange(s, { kind: 'SAVE_RULE', rule: r, assignment: WHO });
  if (!done.ok) throw new Error(done.conflicts[0].messageAr);
  return done.state;
};

describe('the door stamps the date the rule was saved', () => {
  it('a relative rule gets the store’s own date at the instant of the save (a store ahead of UTC is already tomorrow)', () => {
    expect(saved(guard(), relative()).document.rules[0].savedOn).toBe('2026-12-01');
    expect(saved(guard(EMPTY, 'America/New_York'), relative()).document.rules[0].savedOn).toBe('2026-12-01'); // 16:30 there
    expect(saved(guard(EMPTY, 'Asia/Amman'), relative()).document.rules[0].savedOn).toBe('2026-12-02'); // 00:30 in Amman (UTC+3)
  });

  it('a rule with any other schedule carries no date', () => {
    expect(saved(guard(), rule('r', { then: [pullFrom(['NEW'])] })).document.rules[0].savedOn).toBeUndefined();
  });

  it('saved again with the same schedule it keeps its day (a rename does not move «الأسبوع الجاي»); a changed schedule counts from the new save', () => {
    const first = saved(guard(), relative());
    const later = guard(first.document, 'UTC', new Date('2026-12-04T09:00:00Z'));
    expect(saved(later, { ...first.document.rules[0], nameAr: 'اسم جديد' }).document.rules[0].savedOn).toBe('2026-12-01');
    const moved = { ...first.document.rules[0], when: { kind: 'SCHEDULE', schedule: { kind: 'RELATIVE', unit: 'WEEK', offset: 2 } } } as Rule;
    expect(saved(later, moved).document.rules[0].savedOn).toBe('2026-12-04');
    const edit = applyChange(later, { kind: 'EDIT_RULE', ruleId: 'next-week', patch: { when: { kind: 'SCHEDULE', schedule: { kind: 'RELATIVE', unit: 'DAY', offset: 3 } } } });
    expect(edit.ok && edit.state.document.rules[0].savedOn).toBe('2026-12-04');
  });

  it('a restore (the editor saves its whole draft that way) stamps a relative rule that has no day yet', () => {
    const restored = applyChange(guard(), { kind: 'RESTORE', document: { ...EMPTY, rules: [relative()], assignments: [{ id: 'as-r', ruleId: 'next-week', userIds: ['a1'], roleIds: [] }] } });
    expect(restored.ok && restored.state.document.rules[0].savedOn).toBe('2026-12-01');
  });

  it('with no usable timezone there is nothing to count from: refused, in a clear Arabic sentence, and nothing is saved', () => {
    const refused = applyChange(guard(EMPTY, 'Not/AZone'), { kind: 'SAVE_RULE', rule: relative(), assignment: WHO });
    expect(refused.ok).toBe(false);
    if (!refused.ok) expect(refused.conflicts[0].messageAr).toMatch(/القاعدة النسبية.*تاريخ/);
  });
});

// ───────────────────────── the resolver stays pure ─────────────────────────

describe('the resolver counts from the anchor it is given', () => {
  const ctx: AgentContext = {
    id: 'a1', roleIds: [], workFrom: 0, workTo: 1440, counters: {},
    facts: { role: '', inShift: true, inHand: 0, doneToday: Object.fromEntries(BUCKET_KEYS.map((b) => [b, 0])) as never, quotaLeft: Object.fromEntries(BUCKET_KEYS.map((b) => [b, null])) as never },
  };
  const ZERO = Object.fromEntries(BUCKET_KEYS.map((b) => [b, 0])) as Record<(typeof BUCKET_KEYS)[number], number>;
  const answer = (r: Rule, when: string, runs?: Record<string, { anchorDate: string }>) =>
    resolve({ document: { ...EMPTY, rules: [r], assignments: [{ id: 'x', ruleId: r.id, userIds: ['a1'], roleIds: [] }] }, base: { buckets: ['NEW'], filters: {}, caps: {}, stack: {} }, queue: { count: ZERO, oldestAgeMinutes: ZERO }, runs }, ctx, momentOf(new Date(when), 'UTC')).buckets;

  it('next week from the saved Tuesday is Sunday–Saturday of the week after; this week and the one after that are not', () => {
    const r = relative({ savedOn: '2026-12-01' });
    expect(answer(r, '2026-12-03T10:00:00Z')).toEqual(['NEW']);
    expect(answer(r, '2026-12-06T10:00:00Z')).toEqual(['NO_ANSWER_DUE']);
    expect(answer(r, '2026-12-12T23:00:00Z')).toEqual(['NO_ANSWER_DUE']);
    expect(answer(r, '2026-12-13T10:00:00Z')).toEqual(['NEW']);
  });

  it('a rule with no anchor never fits; an anchor handed in by the caller wins over the saved one', () => {
    expect(answer(relative(), '2026-12-08T10:00:00Z')).toEqual(['NEW']);
    expect(answer(relative({ savedOn: '2026-11-01' }), '2026-12-08T10:00:00Z', { 'next-week': { anchorDate: '2026-12-01' } })).toEqual(['NO_ANSWER_DUE']);
  });

  it('«بعد 3 أيام»: exactly the third day after the saved one, in its hours', () => {
    const r = relative({ savedOn: '2026-12-01', when: { kind: 'SCHEDULE', schedule: { kind: 'RELATIVE', unit: 'DAY', offset: 3, at: '14:00' } } });
    expect(answer(r, '2026-12-04T15:00:00Z')).toEqual(['NO_ANSWER_DUE']);
    expect(answer(r, '2026-12-04T13:00:00Z')).toEqual(['NEW']);
    expect(answer(r, '2026-12-05T15:00:00Z')).toEqual(['NEW']);
  });
});

// ───────────────────────── through the real door and the real pull ─────────────────────────

function world(): World {
  const w = new World(['a1', 'a2'], at(10));
  w.order({ id: 'new-1', createdAt: minutesBefore(w.now, 900) });
  w.order({ id: 'new-2', createdAt: minutesBefore(w.now, 880) });
  w.order({ id: 'na-1', createdAt: minutesBefore(w.now, 800), confirmationStatus: 'NO_ANSWER', attempts: 1 });
  w.setEngine([], ['a1'], true);
  return w;
}
const save = (w: World, r: Rule) => w.door(door.PUT, 'PUT', { change: { kind: 'SAVE_RULE', rule: r, assignment: { userIds: ['a1'], roleIds: [] } }, when: 'NOW' });

describe('saved through the rules door, the rule follows the real pull next week', () => {
  it('«الأسبوع الجاي»: today and this week the base deals; from next Sunday the rule does; switched off, the base again', async () => {
    const w = world();
    expect((await save(w, relative())).status).toBe(200);
    const stored = JSON.parse(w.mem.row('company', w.ids.companyId).settings as string) as { rulesEngine: { stores: Record<string, { current: { rules: Rule[] } }> } };
    expect(stored.rulesEngine.stores[w.ids.storeId].current.rules[0].savedOn).toBe('2026-12-01');
    w.advance(1);
    expect((await w.pull(pullRoute, 'a1')).id).toBe('new-1'); // this week: the base
    w.goto(at(10, 0, 7)); // Monday of next week
    expect((await w.pull(pullRoute, 'a1')).id).toBe('na-1'); // the rule: only «no answer»
    expect((await w.pull(pullRoute, 'a1')).id).toBeNull();
    const off = await w.door(door.PUT, 'PUT', { change: { kind: 'SWITCH_RULE', ruleId: 'next-week', enabled: false }, when: 'NOW' });
    expect(off.status).toBe(200);
    w.advance(1);
    expect((await w.pull(pullRoute, 'a1')).id).toBe('new-2');
    expect(w.faults).toEqual([]);
  });

  it('the library’s templates, saved as they are (RL-C-1): «بكرا الساعة 2» and «الأسبوع الجاي من 4 لـ6» now fit their days', async () => {
    const tomorrow = RULE_TEMPLATES.find((t) => t.key === 'WINBACK_RETURNS_TOMORROW')?.build({ id: 'tmr' } as never);
    const week = RULE_TEMPLATES.find((t) => t.key === 'NEXT_WEEK_ROLE_WINBACK')?.build({ id: 'wk' } as never);
    if (!tomorrow || !week) throw new Error('templates');
    const w = world();
    expect((await save(w, tomorrow)).status).toBe(200);
    expect((await save(w, week)).status).toBe(200);
    const stored = JSON.parse(w.mem.row('company', w.ids.companyId).settings as string) as { rulesEngine: { stores: Record<string, { current: { rules: Rule[] } }> } };
    expect(stored.rulesEngine.stores[w.ids.storeId].current.rules.map((r) => [r.id, r.savedOn])).toEqual(expect.arrayContaining([['tmr', '2026-12-01'], ['wk', '2026-12-01']]));
    void COUNTRY;
  });
});
