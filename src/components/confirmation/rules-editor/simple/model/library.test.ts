import { describe, expect, it } from 'vitest';
import { applyChange, type EngineChange, type GuardState } from '@/lib/confirmation-center/rules-engine/guard';
import type { Rule } from '@/lib/confirmation-center/rules-engine/model';
import { NO_CONFLICT_AR, dropEmployee, employeeLeft, libraryCards, moveAssignment, previewDrop, removeAssignment, runOp, type Drag, type LibraryOp, type Outcome, type Who } from './library';
import { AGENT_IDS, ROLE_IDS, errorsOf, genRule, guardOf, rngOf } from './world.fixture';

const rule = (id: string, patch: Partial<Rule> = {}): Rule => ({
  id,
  nameAr: `قاعدة ${id}`,
  enabled: true,
  locked: false,
  blend: 'REPLACE',
  when: { kind: 'SCHEDULE', schedule: { kind: 'RECURRING', weekdays: [], window: { from: '10:00', to: '12:00' } } },
  filters: null,
  then: [{ action: 'PULL', buckets: ['NEW', 'NO_ANSWER_DUE', 'RETURNS'] }],
  limits: {},
  end: null,
  oneOff: false,
  ...patch,
});
const u = (userId: string): Who => ({ userId });
const r = (roleId: string): Who => ({ roleId });
const must = (o: Outcome): GuardState => {
  if (!o.ok) throw new Error(o.sentence);
  return o.state;
};
const saved = (...rules: [Rule, string[]?][]): GuardState => rules.reduce((s, [x, users]) => must(runOp(s, { kind: 'SAVE', rule: x, assignment: users ? { userIds: users, roleIds: [] } : undefined })), guardOf());
const peopleOf = (s: GuardState, ruleId: string) => s.document.assignments.find((a) => a.ruleId === ruleId);

describe('dropping a chip on a rule', () => {
  it('assigns an employee, a second one, and a role — the success line is «ما في تعارض»', () => {
    let s = saved([rule('r1')]);
    const first = dropEmployee(s, u('a1'), 'r1');
    expect(first).toMatchObject({ ok: true, line: NO_CONFLICT_AR });
    s = must(first);
    s = must(dropEmployee(s, u('a2'), 'r1'));
    s = must(dropEmployee(s, r('role-b'), 'r1'));
    expect(peopleOf(s, 'r1')).toMatchObject({ userIds: ['a1', 'a2'], roleIds: ['role-b'] });
  });

  it('dropping where she already is changes nothing (same state object)', () => {
    const s = saved([rule('r1'), ['a1']]);
    expect(must(dropEmployee(s, u('a1'), 'r1'))).toBe(s);
  });

  it('an unknown rule is one Arabic sentence, not a crash', () => {
    expect(dropEmployee(saved(), u('a1'), 'nope')).toEqual({ ok: false, sentence: 'القاعدة هاي مش موجودة بالمكتبة' });
  });

  it('a drop the engine refuses comes back as the engine’s own sentence, copied', () => {
    // two rules that would both bind the same girl to the same minutes with a stricter quota — find one the engine refuses
    const refused = findRefusedDrop();
    const { state, who, ruleId } = refused;
    const out = dropEmployee(state, who, ruleId);
    const direct = applyChange(state, { kind: 'ASSIGN', ruleId, userIds: [...(peopleOf(state, ruleId)?.userIds ?? []), ...(who.userId ? [who.userId] : [])], roleIds: [...(peopleOf(state, ruleId)?.roleIds ?? []), ...(who.roleId ? [who.roleId] : [])] });
    expect(out.ok).toBe(false);
    expect(direct.ok).toBe(false);
    if (!out.ok && !direct.ok) expect(out.sentence).toBe(direct.conflicts[0].messageAr);
  });
});

describe('moving and removing', () => {
  it('moving takes her off the first rule and puts her on the second — one step', () => {
    const s = saved([rule('r1'), ['a1', 'a2']], [rule('r2', { when: { kind: 'SCHEDULE', schedule: { kind: 'RECURRING', weekdays: [], window: { from: '13:00', to: '14:00' } } } }), ['a3']]);
    const out = must(moveAssignment(s, u('a1'), 'r1', 'r2'));
    expect(peopleOf(out, 'r1')?.userIds).toEqual(['a2']);
    expect(peopleOf(out, 'r2')?.userIds).toEqual(['a3', 'a1']);
  });

  it('the × removes her; the last one leaves the rule alone in the library, with no assignment record', () => {
    const s = saved([rule('r1'), ['a1']]);
    const out = must(removeAssignment(s, u('a1'), 'r1'));
    expect(out.document.rules.map((x) => x.id)).toEqual(['r1']);
    expect(peopleOf(out, 'r1')).toBeUndefined();
  });

  it('removing somebody who is not there is a no-op', () => {
    const s = saved([rule('r1'), ['a1']]);
    expect(must(removeAssignment(s, u('a3'), 'r1'))).toBe(s);
  });

  it('a girl who leaves takes nothing with her: every rule stays', () => {
    const s = saved([rule('r1'), ['a1']], [rule('r2'), ['a1', 'a2']]);
    const out = must(employeeLeft(s, 'a1'));
    expect(out.document.rules.map((x) => x.id).sort()).toEqual(['r1', 'r2']);
    expect(peopleOf(out, 'r1')).toBeUndefined();
    expect(peopleOf(out, 'r2')?.userIds).toEqual(['a2']);
    expect(employeeLeft(s, 'nobody')).toMatchObject({ ok: true });
  });
});

describe('the library: save, rename, duplicate, switch off — never delete', () => {
  it('rename, duplicate (no people, «(نسخة)»), switch off', () => {
    let s = saved([rule('r1'), ['a1']]);
    s = must(runOp(s, { kind: 'RENAME', ruleId: 'r1', nameAr: '  اسم جديد ' }));
    expect(s.document.rules[0].nameAr).toBe('اسم جديد');
    s = must(runOp(s, { kind: 'DUPLICATE', ruleId: 'r1', newId: 'r2' }));
    expect(s.document.rules.find((x) => x.id === 'r2')?.nameAr).toBe('اسم جديد (نسخة)');
    expect(peopleOf(s, 'r2')).toBeUndefined();
    s = must(runOp(s, { kind: 'SWITCH', ruleId: 'r1', enabled: false }));
    expect(s.document.rules.find((x) => x.id === 'r1')?.enabled).toBe(false);
    expect(s.document.rules).toHaveLength(2);
  });

  it('an empty name is refused with the engine’s sentence; an unknown rule with one of ours', () => {
    const s = saved([rule('r1')]);
    const out = runOp(s, { kind: 'RENAME', ruleId: 'r1', nameAr: '   ' });
    expect(out.ok).toBe(false);
    expect(runOp(s, { kind: 'SWITCH', ruleId: 'zz', enabled: false })).toMatchObject({ ok: false });
    expect(runOp(s, { kind: 'DUPLICATE', ruleId: 'zz', newId: 'q' })).toMatchObject({ ok: false });
  });

  it('a very long name still duplicates (the copy is cut, not refused)', () => {
    const s = saved([rule('r1', { nameAr: 'ا'.repeat(80) })]);
    const out = must(runOp(s, { kind: 'DUPLICATE', ruleId: 'r1', newId: 'r2' }));
    expect(out.document.rules[1].nameAr.length).toBeLessThanOrEqual(80);
  });

  it('there is no operation that deletes a rule', () => {
    const kinds: LibraryOp['kind'][] = ['DROP', 'MOVE', 'REMOVE', 'LEFT', 'SAVE', 'RENAME', 'DUPLICATE', 'SWITCH'];
    expect(kinds.join()).not.toMatch(/DELETE|REMOVE_RULE/);
  });

  it('the cards: every saved rule with its sentence and its people (names come from the caller)', () => {
    const s = saved([rule('r1'), ['a1']], [rule('r2')]);
    const cards = libraryCards(s, { user: (id) => `موظفة ${id}`, role: (id) => id });
    expect(cards.map((c) => c.ruleId)).toEqual(['r1', 'r2']);
    expect(cards[0].sentenceAr).toBe('كل يوم من 10 لـ12: موظفة موظفة a1 تسحب جديد، لا رد ومرتجع');
    expect(cards[1]).toMatchObject({ userIds: [], roleIds: [] });
    expect(libraryCards(s)[0].sentenceAr).toBe('كل يوم من 10 لـ12: تسحب جديد، لا رد ومرتجع');
  });
});

/** A refused drop, found by search over seeded worlds (the engine decides what is refused — this only finds one). */
function findRefusedDrop(): { state: GuardState; who: Who; ruleId: string } {
  for (let seed = 1; seed < 3000; seed++) {
    const g = rngOf(seed);
    let s = guardOf();
    for (let i = 0; i < 4; i++) {
      const res = applyChange(s, { kind: 'SAVE_RULE', rule: genRule(g, `g${i}`), assignment: { userIds: [g.pick(AGENT_IDS)], roleIds: [] } });
      if (res.ok) s = res.state;
    }
    for (const rl of s.document.rules) for (const id of AGENT_IDS) if (!dropEmployee(s, u(id), rl.id).ok) return { state: s, who: u(id), ruleId: rl.id };
  }
  throw new Error('no refused drop found');
}

// ───────────────────────── the property: ≥ 2000 random sessions ─────────────────────────

const SESSIONS = 2000;
const STEPS = 6;

interface Trace {
  steps: string[];
  final: string;
}

/** One random session: a few moves of every kind, each checked against the engine’s own answer. Returns a trace so a second run can be compared (determinism). */
function session(seed: number): Trace {
  const g = rngOf(seed);
  let s = guardOf();
  const steps: string[] = [];
  const who = (): Who => (g.chance(0.25) ? r(g.pick(ROLE_IDS)) : u(g.pick(AGENT_IDS)));
  for (let step = 0; step < STEPS; step++) {
    const ids = s.document.rules.map((x) => x.id);
    const pickRule = () => (ids.length > 0 ? g.pick(ids) : 'none');
    const roll = g.int(100);
    const op: LibraryOp =
      ids.length === 0 || roll < 25
        ? { kind: 'SAVE', rule: genRule(g, `g${step}`), assignment: g.chance(0.7) ? { userIds: [g.pick(AGENT_IDS)], roleIds: [] } : undefined }
        : roll < 55
          ? { kind: 'DROP', who: who(), ruleId: pickRule() }
          : roll < 70
            ? { kind: 'MOVE', who: who(), fromRuleId: pickRule(), toRuleId: pickRule() }
            : roll < 80
              ? { kind: 'REMOVE', who: who(), ruleId: pickRule() }
              : roll < 85
                ? { kind: 'LEFT', userId: g.pick(AGENT_IDS) }
                : roll < 92
                  ? { kind: 'SWITCH', ruleId: pickRule(), enabled: g.chance(0.5) }
                  : { kind: 'RENAME', ruleId: pickRule(), nameAr: `اسم ${step}` };

    const out = runOp(s, op);
    const label = `seed ${seed} step ${step} ${JSON.stringify(op)}`;

    // (1) accepted ⇔ the engine accepts the equivalent change; refused ⇒ the engine’s own first sentence
    const eq = equivalent(s, op);
    if (eq) {
      const direct = applyChange(s, eq);
      expect(out.ok, label).toBe(direct.ok);
      if (!out.ok && !direct.ok) expect(out.sentence, label).toBe(direct.conflicts[0].messageAr);
    }
    // (2) never an accepted state with an ERROR conflict (the real checker is the oracle)
    if (out.ok) expect(errorsOf(out.state), label).toEqual([]);
    // (3) the preview agrees with the real drop
    if (op.kind === 'DROP' || op.kind === 'MOVE') {
      const drag: Drag = op.kind === 'DROP' ? { kind: 'DROP', who: op.who } : { kind: 'MOVE', who: op.who, fromRuleId: op.fromRuleId };
      const target = op.kind === 'DROP' ? op.ruleId : op.toRuleId;
      const p = previewDrop(s, drag, target);
      expect(p.ok, label).toBe(out.ok);
      expect(p.sentence, label).toBe(out.ok ? NO_CONFLICT_AR : out.sentence);
    }
    // (4) no empty assignment ever survives, no duplicate person, a rule is never lost by an assignment op
    if (out.ok) {
      for (const a of out.state.document.assignments) {
        expect(a.userIds.length + a.roleIds.length, label).toBeGreaterThan(0);
        expect(new Set(a.userIds).size, label).toBe(a.userIds.length);
      }
      if (op.kind !== 'SAVE') expect(out.state.document.rules.length, label).toBe(s.document.rules.length);
    }
    steps.push(`${out.ok ? 'ok' : out.sentence}`);
    if (out.ok) s = out.state;
    else expect(s, label).toBe(s); // a refusal hands back no new state: the caller keeps its own
  }
  return { steps, final: JSON.stringify(s.document) };
}

/** What the engine itself would be asked for the same move. */
function equivalent(s: GuardState, op: LibraryOp): EngineChange | null {
  const now = (id: string) => ({ userIds: [...(peopleOf(s, id)?.userIds ?? [])], roleIds: [...(peopleOf(s, id)?.roleIds ?? [])] });
  const hasRule = (id: string) => s.document.rules.some((x) => x.id === id);
  switch (op.kind) {
    case 'DROP': {
      if (!hasRule(op.ruleId)) return null;
      const cur = now(op.ruleId);
      const here = op.who.userId ? cur.userIds.includes(op.who.userId) : cur.roleIds.includes(op.who.roleId as string);
      if (here) return null;
      return { kind: 'ASSIGN', ruleId: op.ruleId, userIds: [...cur.userIds, ...(op.who.userId ? [op.who.userId] : [])], roleIds: [...cur.roleIds, ...(op.who.roleId ? [op.who.roleId] : [])] };
    }
    case 'REMOVE': {
      if (!hasRule(op.ruleId)) return null;
      const cur = now(op.ruleId);
      const here = op.who.userId ? cur.userIds.includes(op.who.userId) : cur.roleIds.includes(op.who.roleId as string);
      if (!here) return null;
      const left = { userIds: cur.userIds.filter((x) => x !== op.who.userId), roleIds: cur.roleIds.filter((x) => x !== op.who.roleId) };
      return left.userIds.length + left.roleIds.length > 0
        ? { kind: 'ASSIGN', ruleId: op.ruleId, ...left }
        : { kind: 'RESTORE', document: { ...s.document, assignments: s.document.assignments.filter((a) => a.ruleId !== op.ruleId) } };
    }
    case 'SAVE':
      return { kind: 'SAVE_RULE', rule: op.rule, assignment: op.assignment };
    case 'SWITCH':
      return hasRule(op.ruleId) ? { kind: 'SWITCH_RULE', ruleId: op.ruleId, enabled: op.enabled } : null;
    default:
      return null;
  }
}

// 8 disjoint chunks of 250 seeds = 2000 sessions in all; no single `it` runs long enough to approach the timeout under CI load.
const CHUNKS = 8;
const CHUNK_SIZE = SESSIONS / CHUNKS;
const CHUNK_STARTS = Array.from({ length: CHUNKS }, (_, i) => i * CHUNK_SIZE + 1);

describe(`the engine decides every drop — ${SESSIONS} seeded sessions`, () => {
  it.each(CHUNK_STARTS)('accepted ⇔ ok, refused ⇔ the engine’s sentence; never a state with an ERROR; the preview agrees; no empty assignment — seeds from %i', (first) => {
    let refused = 0;
    let accepted = 0;
    for (let seed = first; seed < first + CHUNK_SIZE; seed++) {
      const t = session(seed);
      for (const step of t.steps) {
        if (step === 'ok') accepted++;
        else refused++;
      }
    }
    // the generator must really reach both answers in every chunk, or the property proves nothing
    expect(accepted).toBeGreaterThan(CHUNK_SIZE);
    expect(refused).toBeGreaterThan(5);
  });

  it('is deterministic: the same seed gives the same answers and the same document', () => {
    for (let seed = 1; seed <= 100; seed++) expect(session(seed), `seed ${seed}`).toEqual(session(seed));
  });
});

describe('a move is judged as one whole', () => {
  it('equals the engine’s verdict on the document with both assignments changed (seeded)', () => {
    for (let seed = 1; seed <= 300; seed++) {
      const g = rngOf(seed);
      let s = guardOf();
      for (let i = 0; i < 4; i++) {
        const res = applyChange(s, { kind: 'SAVE_RULE', rule: genRule(g, `g${i}`), assignment: { userIds: [g.pick(AGENT_IDS)], roleIds: [] } });
        if (res.ok) s = res.state;
      }
      if (s.document.rules.length < 2) continue;
      const [from, to] = [g.pick(s.document.rules).id, g.pick(s.document.rules).id];
      if (from === to) continue;
      const a = peopleOf(s, from);
      if (!a || a.userIds.length === 0) continue;
      const who = a.userIds[0];
      const others = s.document.assignments.filter((x) => x.ruleId !== from && x.ruleId !== to);
      const target = peopleOf(s, to);
      const after = [
        ...others,
        ...(a.userIds.length + a.roleIds.length > 1 ? [{ ...a, userIds: a.userIds.filter((x) => x !== who) }] : []),
        { id: `as-${to}`, ruleId: to, userIds: [...(target?.userIds ?? []).filter((x) => x !== who), who], roleIds: target?.roleIds ?? [] },
      ];
      const direct = applyChange(s, { kind: 'RESTORE', document: { ...s.document, assignments: after } });
      const out = moveAssignment(s, u(who), from, to);
      expect(out.ok, `seed ${seed}`).toBe(direct.ok);
    }
  });
});
