import { describe, expect, it } from 'vitest';
import { applyChange, type EngineChange } from '@/lib/confirmation-center/rules-engine/guard';
import { validateRule, type EngineDocument, type Rule } from '@/lib/confirmation-center/rules-engine/model';
import {
  COALESCE_WINDOW_MS,
  HISTORY_DEPTH,
  canRedo,
  canUndo,
  coalesceKeyOf,
  createHistory,
  edit,
  isDirty,
  jumpTo,
  markSaved,
  presentOf,
  redo,
  undo,
  versionsOf,
  type History,
} from './history';
import { EMPTY_DOC, errorsOf, genChange, guardOf, rngOf } from './world.fixture';

/**
 * THE EDITOR'S HISTORY (RE4a): undo / redo over the draft, every edit through the guard, and it never holds a state the checker would refuse.
 * The properties run on SEEDED random sessions (mulberry32; the seed is in the failure message, so it replays).
 */

const rule = (id: string, over: Partial<Rule> = {}): Rule => {
  const r: Rule = { id, nameAr: `قاعدة ${id}`, enabled: true, locked: false, blend: 'REPLACE', when: { kind: 'SCHEDULE', schedule: { kind: 'RECURRING', weekdays: [], window: { from: '10:00', to: '12:00' } } }, filters: null, then: [{ action: 'PULL', buckets: ['NEW'] }], limits: {}, end: null, oneOff: false, ...over };
  const ok = validateRule(r);
  if (!ok.ok) throw new Error(ok.errorAr);
  return r;
};
const WHO = { userIds: ['a1'], roleIds: [] };
const save = (id: string, over: Partial<Rule> = {}): EngineChange => ({ kind: 'SAVE_RULE', rule: rule(id, over), assignment: WHO });
const must = (r: ReturnType<typeof edit>): History => {
  if (!r.ok) throw new Error(`refused: ${r.conflicts.map((c) => c.messageAr).join(' | ')}`);
  return r.history;
};
const ok = (r: ReturnType<typeof undo>): History => {
  if (!r.ok) throw new Error(`refused: ${r.reason}`);
  return r.history;
};
const docOf = (h: History): EngineDocument => presentOf(h).document;
const T = COALESCE_WINDOW_MS * 10; // spaced edits never coalesce

describe('the history of the draft', () => {
  it('starts clean at the baseline, with nothing to undo or redo', () => {
    const h = createHistory(guardOf());
    expect(canUndo(h)).toBe(false);
    expect(canRedo(h)).toBe(false);
    expect(isDirty(h)).toBe(false);
    expect(docOf(h)).toEqual(EMPTY_DOC);
    expect(versionsOf(h)).toHaveLength(1);
  });

  it('an edit goes through the guard: it is applied, dirty, and undoable', () => {
    const h1 = must(edit(createHistory(guardOf()), save('r1'), { at: 0 }));
    expect(docOf(h1).rules.map((r) => r.id)).toEqual(['r1']);
    expect(isDirty(h1)).toBe(true);
    expect(canUndo(h1)).toBe(true);
    const h0 = ok(undo(h1));
    expect(docOf(h0)).toEqual(EMPTY_DOC);
    expect(isDirty(h0)).toBe(false);
    expect(docOf(ok(redo(h0)))).toEqual(docOf(h1));
  });

  it('a change the engine refuses is refused the same way, with the engine’s own sentence, and the history is the very same object', () => {
    const h = must(edit(createHistory(guardOf()), save('r1'), { at: 0 }));
    const change: EngineChange = { kind: 'EDIT_RULE', ruleId: 'r1', patch: { when: { kind: 'SCHEDULE', schedule: { kind: 'RECURRING', weekdays: [], window: { from: '18:00', to: '20:00' } } } } };
    const direct = applyChange(presentOf(h), change);
    const r = edit(h, change, { at: T });
    expect(direct.ok).toBe(false);
    expect(r.ok).toBe(false);
    if (!r.ok && !direct.ok) {
      expect(r.conflicts.map((c) => c.key)).toEqual(direct.conflicts.map((c) => c.key));
      expect(r.history).toBe(h);
    }
  });

  it('a change that does nothing is not a version', () => {
    const h = must(edit(createHistory(guardOf()), save('r1'), { at: 0 }));
    const same = must(edit(h, { kind: 'SWITCH_RULE', ruleId: 'r1', enabled: true }, { at: T }));
    expect(same.entries).toHaveLength(h.entries.length);
  });

  it('a new edit after an undo clears the redo stack', () => {
    let h = must(edit(createHistory(guardOf()), save('r1'), { at: 0 }));
    h = must(edit(h, save('r2', { when: { kind: 'SCHEDULE', schedule: { kind: 'RECURRING', weekdays: [], window: { from: '13:00', to: '14:00' } } } }), { at: T }));
    h = ok(undo(h));
    expect(canRedo(h)).toBe(true);
    h = must(edit(h, save('r3', { when: { kind: 'SCHEDULE', schedule: { kind: 'RECURRING', weekdays: [], window: { from: '15:00', to: '16:00' } } } }), { at: 2 * T }));
    expect(canRedo(h)).toBe(false);
    expect(docOf(h).rules.map((r) => r.id)).toEqual(['r1', 'r3']);
  });

  it('undo and redo at the ends say why they did nothing', () => {
    const h = createHistory(guardOf());
    const u = undo(h);
    expect(!u.ok && u.reason).toBe('NOTHING');
    expect(!u.ok && u.history).toBe(h);
    const r = redo(h);
    expect(!r.ok && r.reason).toBe('NOTHING');
  });
});

describe('coalescing — rapid edits of the same field are one step', () => {
  const typing = (h: History, at: number, name: string) => must(edit(h, { kind: 'EDIT_RULE', ruleId: 'r1', patch: { nameAr: name } }, { at }));
  const base = (): History => must(edit(createHistory(guardOf()), save('r1'), { at: 0 }));

  it('edits of one field within the window merge; one undo goes back before all of them', () => {
    let h = base();
    const before = h.entries.length;
    h = typing(h, T, 'a');
    h = typing(h, T + 300, 'ab');
    h = typing(h, T + 900, 'abc'); // each is within the window of the one before it
    expect(h.entries).toHaveLength(before + 1);
    expect(docOf(h).rules[0].nameAr).toBe('abc');
    expect(docOf(ok(undo(h))).rules[0].nameAr).toBe('قاعدة r1');
  });

  it('a pause longer than the window starts a new step', () => {
    let h = base();
    h = typing(h, T, 'a');
    h = typing(h, T + COALESCE_WINDOW_MS + 1, 'ab');
    expect(docOf(ok(undo(h))).rules[0].nameAr).toBe('a');
  });

  it('another field, another rule, or another kind of change is a new step', () => {
    let h = base();
    h = typing(h, T, 'a');
    const n = h.entries.length;
    h = must(edit(h, { kind: 'EDIT_RULE', ruleId: 'r1', patch: { limits: { perDay: 5 } } }, { at: T + 10 }));
    expect(h.entries).toHaveLength(n + 1);
    h = must(edit(h, { kind: 'SWITCH_RULE', ruleId: 'r1', enabled: false }, { at: T + 20 }));
    expect(h.entries).toHaveLength(n + 2);
  });

  it('an undo, a redo or a save closes the run: the next edit is its own step', () => {
    let h = base();
    h = typing(h, T, 'a');
    const afterSave = markSaved(h);
    const h2 = typing(afterSave, T + 10, 'ab');
    expect(h2.entries).toHaveLength(h.entries.length + 1);
    expect(isDirty(h2)).toBe(true);
    expect(docOf(ok(undo(h2))).rules[0].nameAr).toBe('a');
    const back = ok(redo(ok(undo(h))));
    const h3 = typing(back, T + 20, 'ax');
    expect(h3.entries).toHaveLength(back.entries.length + 1);
  });

  it('the key can be given, or switched off', () => {
    expect(coalesceKeyOf({ kind: 'SAVE_RULE', rule: rule('x') })).toBeNull();
    expect(coalesceKeyOf({ kind: 'EDIT_RULE', ruleId: 'r1', patch: { nameAr: 'a' } })).toBe(coalesceKeyOf({ kind: 'EDIT_RULE', ruleId: 'r1', patch: { nameAr: 'b' } }));
    expect(coalesceKeyOf({ kind: 'EDIT_RULE', ruleId: 'r1', patch: { nameAr: 'a' } })).not.toBe(coalesceKeyOf({ kind: 'EDIT_RULE', ruleId: 'r2', patch: { nameAr: 'a' } }));
    let h = base();
    h = must(edit(h, { kind: 'EDIT_RULE', ruleId: 'r1', patch: { nameAr: 'a' } }, { at: T, coalesce: false }));
    const n = h.entries.length;
    h = must(edit(h, { kind: 'EDIT_RULE', ruleId: 'r1', patch: { nameAr: 'ab' } }, { at: T + 1, coalesce: false }));
    expect(h.entries).toHaveLength(n + 1);
  });

  it('every merged edit was still judged: a refused one in the middle of a run is refused', () => {
    let h = base();
    h = typing(h, T, 'a');
    const r = edit(h, { kind: 'EDIT_RULE', ruleId: 'r1', patch: { nameAr: 'ab', when: { kind: 'SCHEDULE', schedule: { kind: 'RECURRING', weekdays: [], window: { from: '18:00', to: '20:00' } } } } }, { at: T + 1, coalesce: 'name' });
    expect(r.ok).toBe(false);
  });
});

describe('the saved marker and the versions list', () => {
  it('dirty = the present is not the saved version; going back to it is clean again', () => {
    let h = createHistory(guardOf());
    h = must(edit(h, save('r1'), { at: 0 }));
    expect(isDirty(h)).toBe(true);
    h = markSaved(h);
    expect(isDirty(h)).toBe(false);
    h = must(edit(h, { kind: 'SWITCH_RULE', ruleId: 'r1', enabled: false }, { at: T }));
    expect(isDirty(h)).toBe(true);
    h = ok(undo(h));
    expect(isDirty(h)).toBe(false);
    h = ok(undo(h));
    expect(isDirty(h)).toBe(true);
    h = ok(redo(h));
    expect(isDirty(h)).toBe(false);
  });

  it('versionsOf lists every step with its Arabic sentence, the present and the saved one', () => {
    let h = createHistory(guardOf());
    h = must(edit(h, save('r1'), { at: 100 }));
    h = markSaved(h);
    h = must(edit(h, { kind: 'SWITCH_RULE', ruleId: 'r1', enabled: false }, { at: 100 + T }));
    const v = versionsOf(h);
    expect(v.map((x) => x.index)).toEqual([0, 1, 2]);
    expect(v.map((x) => x.isPresent)).toEqual([false, false, true]);
    expect(v.map((x) => x.isSaved)).toEqual([false, true, false]);
    expect(v[1].at).toBe(100);
    for (const x of v) expect(x.summaryAr).toMatch(/[؀-ۿ]/);
    expect(v[1].summaryAr).toContain('قاعدة r1');
  });

  it('jump to a version: back, forward, and out of range', () => {
    let h = createHistory(guardOf());
    h = must(edit(h, save('r1'), { at: 0 }));
    h = must(edit(h, { kind: 'SWITCH_RULE', ruleId: 'r1', enabled: false }, { at: T }));
    h = must(edit(h, { kind: 'EDIT_RULE', ruleId: 'r1', patch: { locked: true } }, { at: 2 * T }));
    const j = jumpTo(h, 1);
    expect(j.ok && j.history.cursor).toBe(1);
    expect(j.ok && presentOf(j.history).document.rules[0].enabled).toBe(true);
    expect(j.ok && canRedo(j.history)).toBe(true);
    const fwd = j.ok ? jumpTo(j.history, 3) : null;
    expect(fwd?.ok && fwd.history.cursor).toBe(3);
    expect(jumpTo(h, 9).ok).toBe(false);
    expect(jumpTo(h, -1).ok).toBe(false);
  });
});

describe('the depth is bounded', () => {
  it('keeps at most HISTORY_DEPTH steps back (100), the oldest fall off, and the saved marker follows its version', () => {
    expect(HISTORY_DEPTH).toBe(100);
    let h = createHistory(guardOf(), { depth: 5 });
    h = must(edit(h, save('r1'), { at: 0 }));
    h = markSaved(h);
    for (let i = 0; i < 12; i++) h = must(edit(h, { kind: 'EDIT_RULE', ruleId: 'r1', patch: { nameAr: `n${i}` } }, { at: (i + 1) * T }));
    expect(h.entries.length).toBeLessThanOrEqual(6);
    let steps = 0;
    for (let u = undo(h); u.ok; u = undo(u.history)) {
      steps += 1;
      h = u.history;
    }
    expect(steps).toBe(5);
    expect(isDirty(h)).toBe(true); // the saved version fell off the end: it can no longer be reached, so it is never «clean»
  });
});

describe('a baseline that already has an old conflict', () => {
  const broken: EngineDocument = { ...EMPTY_DOC, rules: [rule('r1', { when: { kind: 'SCHEDULE', schedule: { kind: 'RECURRING', weekdays: [], window: { from: '18:00', to: '20:00' } } } })], assignments: [{ id: 'x', ruleId: 'r1', userIds: ['a1'], roleIds: [] }] };

  it('can be repaired, and the old state is still reachable by undo — but nothing new gets in', () => {
    expect(errorsOf({ document: broken }).length).toBeGreaterThan(0);
    let h = createHistory(guardOf(broken));
    h = must(edit(h, { kind: 'SWITCH_RULE', ruleId: 'r1', enabled: false }, { at: 0 }));
    expect(errorsOf(presentOf(h))).toEqual([]);
    h = ok(undo(h));
    expect(docOf(h)).toEqual(broken);
    h = ok(redo(h));
    const worse = edit(h, save('r2', { when: { kind: 'SCHEDULE', schedule: { kind: 'RECURRING', weekdays: [], window: { from: '19:00', to: '20:00' } } } }), { at: T });
    expect(worse.ok).toBe(false);
  });
});

// ───────────────────────── properties, on seeded random sessions ─────────────────────────

const SEEDS = Array.from({ length: 70 }, (_, i) => 7000 + i * 37);

interface Session {
  history: History;
  accepted: number;
  refused: number;
  trace: string[];
}

/** A random session: edits (some refused), undo, redo, jumps, saves — `spaced` keeps edits apart so none coalesce. */
function play(seed: number, steps: number, depth?: number, spaced = true): Session {
  const r = rngOf(seed);
  let history = createHistory(guardOf(), { depth });
  const s: Session = { history, accepted: 0, refused: 0, trace: [] };
  let clock = 0;
  for (let i = 0; i < steps; i++) {
    const roll = r.int(100);
    clock += spaced ? T : r.int(3000);
    if (roll < 62) {
      const change = genChange(r, presentOf(history), i);
      const res = edit(history, change, { at: clock });
      if (res.ok) {
        history = res.history;
        s.accepted += 1;
      } else {
        s.refused += 1;
        if (res.history !== history) throw new Error(`seed ${seed}: a refused edit changed the history`);
      }
      s.trace.push(`E:${change.kind}:${res.ok}`);
    } else if (roll < 76) {
      const res = undo(history);
      if (res.ok) history = res.history;
      s.trace.push(`U:${res.ok}`);
    } else if (roll < 88) {
      const res = redo(history);
      if (res.ok) history = res.history;
      s.trace.push(`R:${res.ok}`);
    } else if (roll < 94) {
      const res = jumpTo(history, r.int(history.entries.length));
      if (res.ok) history = res.history;
      s.trace.push(`J:${res.ok}`);
    } else {
      history = markSaved(history);
      s.trace.push('S');
    }
    s.history = history;
  }
  return s;
}

describe('properties (seeded)', { timeout: 120_000 }, () => {
  it('undo ∘ do = identity, and redo ∘ undo ∘ do = do — for every accepted edit', () => {
    let accepted = 0;
    for (const seed of SEEDS) {
      const r = rngOf(seed);
      let h = createHistory(guardOf());
      for (let i = 0; i < 14; i++) {
        const res = edit(h, genChange(r, presentOf(h), i), { at: (i + 1) * T });
        if (!res.ok || res.history === h) continue; // refused, or a change that did nothing (no step)
        accepted += 1;
        const back = undo(res.history);
        if (!back.ok) throw new Error(`seed ${seed}: an accepted edit cannot be undone (${back.reason})`);
        expect(JSON.stringify([docOf(back.history), presentOf(back.history).pending]), `seed ${seed} step ${i}: undo∘do ≠ identity`).toBe(JSON.stringify([docOf(h), presentOf(h).pending]));
        const again = redo(back.history);
        if (!again.ok) throw new Error(`seed ${seed}: redo failed after undo`);
        expect(JSON.stringify([docOf(again.history), presentOf(again.history).pending]), `seed ${seed} step ${i}: redo∘undo∘do ≠ do`).toBe(JSON.stringify([docOf(res.history), presentOf(res.history).pending]));
        h = res.history;
      }
    }
    expect(accepted, 'the property ran on nothing').toBeGreaterThan(150);
  });

  it('the history never holds a state the REAL checker would refuse — through edits, undo, redo and jumps', () => {
    let states = 0;
    let refused = 0;
    for (const seed of SEEDS) {
      const s = play(seed, 40);
      refused += s.refused;
      for (const entry of s.history.entries) {
        states += 1;
        const errs = errorsOf(entry.state);
        if (errs.length > 0) throw new Error(`seed ${seed}: the history holds a state with ${errs.map((e) => e.code).join(',')}`);
      }
    }
    expect(states).toBeGreaterThan(250);
    expect(refused, 'the sessions never met a refusal, so the guard was not exercised').toBeGreaterThan(10);
  });

  it('is deterministic: the same session twice gives the same history, entry by entry', () => {
    for (const seed of SEEDS.slice(0, 40)) {
      const a = play(seed, 30, undefined, false);
      const b = play(seed, 30, undefined, false);
      expect(JSON.stringify(a.history.entries.map((e) => [e.state.document, e.state.pending, e.summaryAr, e.at, e.coalesceKey])), `seed ${seed}`).toBe(JSON.stringify(b.history.entries.map((e) => [e.state.document, e.state.pending, e.summaryAr, e.at, e.coalesceKey])));
      expect(a.history.cursor).toBe(b.history.cursor);
      expect(a.history.savedIndex).toBe(b.history.savedIndex);
      expect(a.trace).toEqual(b.trace);
    }
  });

  it('is bounded at any depth, the cursor is always inside, and the saved marker is clean exactly at its version', () => {
    for (const seed of SEEDS.slice(0, 60)) {
      const depth = 1 + (seed % 7);
      const s = play(seed, 60, depth, false);
      const h = s.history;
      expect(h.entries.length, `seed ${seed}`).toBeLessThanOrEqual(depth + 1);
      expect(h.cursor).toBeGreaterThanOrEqual(0);
      expect(h.cursor).toBeLessThan(h.entries.length);
      expect(isDirty(h)).toBe(h.savedIndex !== h.cursor);
      if (h.savedIndex >= 0) expect(h.savedIndex).toBeLessThan(h.entries.length);
    }
  });

  it('a new edit always leaves nothing to redo', () => {
    for (const seed of SEEDS.slice(0, 60)) {
      const r = rngOf(seed);
      let h = createHistory(guardOf());
      for (let i = 0; i < 20; i++) {
        if (r.chance(0.35)) {
          const u = undo(h);
          if (u.ok) h = u.history;
          continue;
        }
        const res = edit(h, genChange(r, presentOf(h), i), { at: (i + 1) * T });
        if (res.ok && res.history !== h) {
          h = res.history;
          expect(canRedo(h), `seed ${seed}`).toBe(false);
        }
      }
    }
  });

  it('coalescing keeps the same end state as not coalescing, and one undo undoes the whole run', () => {
    for (const seed of SEEDS.slice(0, 50)) {
      const r = rngOf(seed);
      const base = must(edit(createHistory(guardOf()), save('r1'), { at: 0 }));
      let merged = base;
      let split = base;
      const k = 2 + r.int(6);
      for (let i = 0; i < k; i++) {
        const patch = { nameAr: `n${i}` };
        merged = must(edit(merged, { kind: 'EDIT_RULE', ruleId: 'r1', patch }, { at: T + i * 100 }));
        split = must(edit(split, { kind: 'EDIT_RULE', ruleId: 'r1', patch }, { at: T + i * 100, coalesce: false }));
      }
      expect(docOf(merged)).toEqual(docOf(split));
      expect(merged.entries.length).toBe(base.entries.length + 1);
      expect(docOf(ok(undo(merged)))).toEqual(docOf(base));
    }
  });
});
