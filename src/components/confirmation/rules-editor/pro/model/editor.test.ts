import { describe, expect, it } from 'vitest';
import type { EngineChange } from '@/lib/confirmation-center/rules-engine/guard';
import { validateRule, type Rule } from '@/lib/confirmation-center/rules-engine/model';
import { COALESCE_WINDOW_MS, isDirty } from '../history/history';
import { EMPTY_DOC, errorsOf, genChange, guardOf, rngOf } from '../history/world.fixture';
import { createEditor, draftOf, presentOf, reduceEditor, selectedRuleIds, type Editor, type EditorAction } from './editor';
import { PANEL_IDS, itemKey } from './view-state';

const rule = (id: string, over: Partial<Rule> = {}): Rule => {
  const r: Rule = { id, nameAr: `قاعدة ${id}`, enabled: true, locked: false, blend: 'REPLACE', when: { kind: 'SCHEDULE', schedule: { kind: 'RECURRING', weekdays: [], window: { from: '10:00', to: '12:00' } } }, filters: null, then: [{ action: 'PULL', buckets: ['NEW'] }], limits: {}, end: null, oneOff: false, ...over };
  const ok = validateRule(r);
  if (!ok.ok) throw new Error(ok.errorAr);
  return r;
};
const T = COALESCE_WINDOW_MS * 10;
const save = (id: string, at: number): EditorAction => ({ type: 'EDIT', change: { kind: 'SAVE_RULE', rule: rule(id), assignment: { userIds: ['a1'], roleIds: [] } }, at });
const run = (actions: EditorAction[], from: Editor = createEditor(guardOf())): Editor => actions.reduce(reduceEditor, from);

describe('the editor: history + view in one reducer', () => {
  it('starts with the baseline as the draft, a clean history and an empty view', () => {
    const e = createEditor(guardOf());
    expect(draftOf(e)).toEqual(EMPTY_DOC);
    expect(isDirty(e.history)).toBe(false);
    expect(e.view.selection).toEqual([]);
    expect(e.refusal).toBeNull();
  });

  it('EDIT, UNDO, REDO, JUMP and MARK_SAVED drive the history', () => {
    let e = run([save('r1', 0), { type: 'EDIT', change: { kind: 'SWITCH_RULE', ruleId: 'r1', enabled: false }, at: T }]);
    expect(draftOf(e).rules[0].enabled).toBe(false);
    e = run([{ type: 'UNDO' }], e);
    expect(draftOf(e).rules[0].enabled).toBe(true);
    e = run([{ type: 'REDO' }], e);
    expect(draftOf(e).rules[0].enabled).toBe(false);
    e = run([{ type: 'JUMP', index: 0 }], e);
    expect(draftOf(e)).toEqual(EMPTY_DOC);
    e = run([{ type: 'JUMP', index: 2 }, { type: 'MARK_SAVED' }], e);
    expect(isDirty(e.history)).toBe(false);
  });

  it('a refused edit leaves the draft alone and carries the engine’s sentence as plain data, until the next good action', () => {
    let e = run([save('r1', 0)]);
    const bad: EngineChange = { kind: 'EDIT_RULE', ruleId: 'r1', patch: { when: { kind: 'SCHEDULE', schedule: { kind: 'RECURRING', weekdays: [], window: { from: '18:00', to: '20:00' } } } } };
    const draft = draftOf(e);
    e = run([{ type: 'EDIT', change: bad, at: T }], e);
    expect(draftOf(e)).toBe(draft);
    expect(e.refusal?.[0].messageAr).toMatch(/[؀-ۿ]/);
    expect(JSON.parse(JSON.stringify(e.refusal))).toEqual(e.refusal);
    e = run([{ type: 'EDIT', change: { kind: 'SWITCH_RULE', ruleId: 'r1', enabled: false }, at: 2 * T }], e);
    expect(e.refusal).toBeNull();
  });

  it('what the editor selected and then removed or undid away is let go; what is still there stays', () => {
    let e = run([save('r1', 0), save2(T)]);
    e = run([{ type: 'SELECT_SET', items: [{ kind: 'RULE', id: 'r1' }, { kind: 'RULE', id: 'r2' }, { kind: 'ASSIGNMENT', id: 'as-r2' }, { kind: 'LAYER', id: 'base' }] }, { type: 'SET_FOCUS', focus: { kind: 'RULE', ruleId: 'r2' } }], e);
    expect(selectedRuleIds(e)).toEqual(['r1', 'r2']);
    e = run([{ type: 'UNDO' }], e); // r2 never existed in that version
    expect(e.view.selection.map(itemKey)).toEqual(['RULE:r1', 'LAYER:base']);
    expect(e.view.focus).toEqual({ kind: 'NONE' });
    e = run([{ type: 'REDO' }, { type: 'SELECT', item: { kind: 'RULE', id: 'ghost' }, mode: 'REPLACE' }], e);
    expect(e.view.selection).toEqual([]);
    e = run([{ type: 'SELECT', item: { kind: 'RULE', id: 'r1' }, mode: 'REPLACE' }, { type: 'EDIT', change: { kind: 'REMOVE_RULE', ruleId: 'r1' }, at: 3 * T }], e);
    expect(e.view.selection).toEqual([]);
  });

  it('view actions never touch the history, and edits never touch the viewport or the panels', () => {
    let e = run([save('r1', 0)]);
    const history = e.history;
    e = run([{ type: 'PAN_BY', dx: 5, dy: 5 }, { type: 'TOGGLE_PANEL', panel: 'HEATMAP' }, { type: 'SET_LAYER_HIDDEN', layer: 'x', hidden: true }], e);
    expect(e.history).toBe(history);
    const view = e.view;
    e = run([{ type: 'EDIT', change: { kind: 'SWITCH_RULE', ruleId: 'r1', enabled: false }, at: T }, { type: 'UNDO' }], e);
    expect(e.view.viewport).toEqual(view.viewport);
    expect(e.view.panels).toEqual(view.panels);
    expect(e.view.hiddenLayers).toEqual(view.hiddenLayers);
  });

  it('the starting view can be given (a workspace restored on open), and is sanitised', () => {
    const e = createEditor(guardOf(), { view: { viewport: { x: 5, y: 6, zoom: 99 }, panels: [{ id: 'HEATMAP', open: true, size: 300 }] } });
    expect(e.view.viewport).toEqual({ x: 5, y: 6, zoom: 4 });
    expect(e.view.panels[0]).toEqual({ id: 'HEATMAP', open: true, size: 300 });
    expect(e.view.panels).toHaveLength(PANEL_IDS.length);
  });

  it('a random session of everything keeps the draft clean, the selection real and the same input gives the same editor', () => {
    const session = (seed: number): Editor => {
      const r = rngOf(seed);
      let e = createEditor(guardOf());
      for (let i = 0; i < 35; i++) {
        const roll = r.int(100);
        const at = (i + 1) * T;
        const action: EditorAction =
          roll < 55 ? { type: 'EDIT', change: genChange(r, presentOf(e), i), at }
          : roll < 65 ? { type: 'UNDO' }
          : roll < 72 ? { type: 'REDO' }
          : roll < 78 ? { type: 'MARK_SAVED' }
          : roll < 90 ? { type: 'SELECT', item: { kind: 'RULE', id: `g${r.int(50)}` }, mode: r.pick(['REPLACE', 'ADD', 'TOGGLE'] as const) }
          : { type: 'PAN_BY', dx: r.int(100), dy: r.int(100) };
        e = reduceEditor(e, action);
        const ids = new Set(presentOf(e).document.rules.map((x) => x.id));
        for (const s of e.view.selection) if (s.kind === 'RULE' && !ids.has(s.id) && !presentOf(e).pending?.rules.some((x) => x.id === s.id)) throw new Error(`seed ${seed}: selected a rule that is not there`);
        if (errorsOf(presentOf(e)).length > 0) throw new Error(`seed ${seed}: the draft has a conflict`);
      }
      return e;
    };
    for (let seed = 100; seed < 125; seed++) {
      const [a, b] = [session(seed), session(seed)];
      expect(JSON.stringify([draftOf(a), a.view])).toBe(JSON.stringify([draftOf(b), b.view]));
    }
  }, 120_000);
});

function save2(at: number): EditorAction {
  return { type: 'EDIT', change: { kind: 'SAVE_RULE', rule: rule('r2', { when: { kind: 'SCHEDULE', schedule: { kind: 'RECURRING', weekdays: [], window: { from: '13:00', to: '14:00' } } } }), assignment: { userIds: ['a1'], roleIds: [] } }, at };
}
