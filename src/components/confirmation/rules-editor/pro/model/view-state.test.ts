import { describe, expect, it } from 'vitest';
import {
  DEFAULT_VIEWPORT,
  INITIAL_VIEW,
  PANEL_IDS,
  PANEL_SIZE,
  ZOOM_MAX,
  ZOOM_MIN,
  itemKey,
  layoutOf,
  primaryOf,
  reduceView,
  sanitizePanels,
  sanitizeViewport,
  type SelectionItem,
  type ViewAction,
  type ViewState,
} from './view-state';
import { rngOf } from '../history/world.fixture';

const rule = (id: string): SelectionItem => ({ kind: 'RULE', id });
const layer = (id: string): SelectionItem => ({ kind: 'LAYER', id });
const assignment = (id: string): SelectionItem => ({ kind: 'ASSIGNMENT', id });
const run = (actions: ViewAction[], from: ViewState = INITIAL_VIEW): ViewState => actions.reduce(reduceView, from);

describe('selection — rule / layer / assignment / none, multi-select', () => {
  it('starts with none', () => {
    expect(INITIAL_VIEW.selection).toEqual([]);
    expect(primaryOf(INITIAL_VIEW)).toBeNull();
  });
  it('REPLACE picks one; ADD builds a set; TOGGLE adds and removes; the last picked is the primary', () => {
    let v = run([{ type: 'SELECT', item: rule('r1'), mode: 'REPLACE' }]);
    expect(v.selection).toEqual([rule('r1')]);
    v = run([{ type: 'SELECT', item: layer('base'), mode: 'ADD' }, { type: 'SELECT', item: assignment('as-r1'), mode: 'ADD' }], v);
    expect(v.selection.map(itemKey)).toEqual(['RULE:r1', 'LAYER:base', 'ASSIGNMENT:as-r1']);
    expect(primaryOf(v)).toEqual(assignment('as-r1'));
    v = run([{ type: 'SELECT', item: rule('r1'), mode: 'TOGGLE' }], v);
    expect(v.selection.map(itemKey)).toEqual(['LAYER:base', 'ASSIGNMENT:as-r1']);
    v = run([{ type: 'SELECT', item: rule('r1'), mode: 'TOGGLE' }], v);
    expect(primaryOf(v)).toEqual(rule('r1'));
    v = run([{ type: 'SELECT', item: rule('r2'), mode: 'REPLACE' }], v);
    expect(v.selection).toEqual([rule('r2')]);
  });
  it('adding what is already selected does not duplicate it, but makes it the primary', () => {
    const v = run([{ type: 'SELECT_SET', items: [rule('r1'), rule('r2')] }, { type: 'SELECT', item: rule('r1'), mode: 'ADD' }]);
    expect(v.selection.map(itemKey)).toEqual(['RULE:r2', 'RULE:r1']);
  });
  it('SELECT_SET replaces with a de-duplicated set; CLEAR empties it', () => {
    let v = run([{ type: 'SELECT_SET', items: [rule('r1'), rule('r1'), layer('r1')] }]);
    expect(v.selection.map(itemKey)).toEqual(['RULE:r1', 'LAYER:r1']);
    v = run([{ type: 'CLEAR_SELECTION' }], v);
    expect(v.selection).toEqual([]);
  });
});

describe('viewport — pan and zoom values only', () => {
  it('pans by an amount and sets a viewport; numbers that are not numbers are refused', () => {
    let v = run([{ type: 'PAN_BY', dx: 30, dy: -10 }, { type: 'PAN_BY', dx: 5, dy: 5 }]);
    expect(v.viewport).toEqual({ x: 35, y: -5, zoom: 1 });
    v = run([{ type: 'PAN_BY', dx: Number.NaN, dy: Infinity }], v);
    expect(v.viewport).toEqual({ x: 35, y: -5, zoom: 1 });
    v = run([{ type: 'SET_VIEWPORT', viewport: { x: 1, y: 2, zoom: 2 } }], v);
    expect(v.viewport).toEqual({ x: 1, y: 2, zoom: 2 });
    expect(run([{ type: 'RESET_VIEWPORT' }], v).viewport).toEqual(DEFAULT_VIEWPORT);
  });
  it('zoom is clamped, and zooming at a point keeps the point under the cursor', () => {
    expect(run([{ type: 'ZOOM_BY', factor: 1000 }]).viewport.zoom).toBe(ZOOM_MAX);
    expect(run([{ type: 'ZOOM_BY', factor: 0.0001 }]).viewport.zoom).toBe(ZOOM_MIN);
    const start = run([{ type: 'SET_VIEWPORT', viewport: { x: 40, y: -20, zoom: 1 } }]);
    const v = run([{ type: 'ZOOM_BY', factor: 2, anchor: { x: 200, y: 100 } }], start);
    const world = (vp: ViewState['viewport'], p: { x: number; y: number }) => ({ x: (p.x - vp.x) / vp.zoom, y: (p.y - vp.y) / vp.zoom });
    expect(v.viewport.zoom).toBe(2);
    expect(world(v.viewport, { x: 200, y: 100 })).toEqual(world(start.viewport, { x: 200, y: 100 }));
  });
  it('sanitizeViewport repairs anything: it always gives finite numbers inside the limits', () => {
    for (const bad of [null, undefined, 5, 'x', [], { x: 'a' }, { x: NaN, y: Infinity, zoom: -3 }, { x: 1e12, y: -1e12, zoom: 1e9 }]) {
      const v = sanitizeViewport(bad);
      expect([v.x, v.y, v.zoom].every(Number.isFinite)).toBe(true);
      expect(v.zoom).toBeGreaterThanOrEqual(ZOOM_MIN);
      expect(v.zoom).toBeLessThanOrEqual(ZOOM_MAX);
    }
    expect(sanitizeViewport({ x: 3, y: 4, zoom: 1.5 })).toEqual({ x: 3, y: 4, zoom: 1.5 });
  });
});

describe('focus mode, hidden layers', () => {
  it('focuses a rule or an agent, and leaves', () => {
    let v = run([{ type: 'SET_FOCUS', focus: { kind: 'RULE', ruleId: 'r1' } }]);
    expect(v.focus).toEqual({ kind: 'RULE', ruleId: 'r1' });
    v = run([{ type: 'SET_FOCUS', focus: { kind: 'AGENT', agentId: 'a1' } }], v);
    expect(v.focus).toEqual({ kind: 'AGENT', agentId: 'a1' });
    expect(run([{ type: 'SET_FOCUS', focus: { kind: 'NONE' } }], v).focus).toEqual({ kind: 'NONE' });
  });
  it('hides and shows layers, once each, in a stable order', () => {
    let v = run([{ type: 'SET_LAYER_HIDDEN', layer: 'b', hidden: true }, { type: 'SET_LAYER_HIDDEN', layer: 'a', hidden: true }, { type: 'SET_LAYER_HIDDEN', layer: 'b', hidden: true }]);
    expect(v.hiddenLayers).toEqual(['a', 'b']);
    v = run([{ type: 'SET_LAYER_HIDDEN', layer: 'a', hidden: false }], v);
    expect(v.hiddenLayers).toEqual(['b']);
  });
});

describe('panels — visibility, order, size', () => {
  it('every panel is there once, in a fixed starting order', () => {
    expect(INITIAL_VIEW.panels.map((p) => p.id)).toEqual([...PANEL_IDS]);
    expect(INITIAL_VIEW.panels.every((p) => p.size >= PANEL_SIZE.min && p.size <= PANEL_SIZE.max)).toBe(true);
  });
  it('«المكتبة» (RE4f) is a panel like the others: last in the starting order, closed until it is opened', () => {
    expect(PANEL_IDS[PANEL_IDS.length - 1]).toBe('LIBRARY');
    expect(INITIAL_VIEW.panels.find((p) => p.id === 'LIBRARY')?.open).toBe(false);
    expect(run([{ type: 'TOGGLE_PANEL', panel: 'LIBRARY' }]).panels.find((p) => p.id === 'LIBRARY')?.open).toBe(true);
    // A layout saved before the library existed still loads, and gains the panel (closed) at the end.
    const old = sanitizePanels([{ id: 'LAYERS', open: true, size: 300 }]);
    expect(old.some((p) => p.id === 'LIBRARY')).toBe(true);
  });
  it('opens, closes, toggles, moves and resizes (clamped)', () => {
    const open = (v: ViewState, id: string) => v.panels.find((p) => p.id === id)?.open;
    let v = run([{ type: 'SET_PANEL_OPEN', panel: 'HEATMAP', open: true }]);
    expect(open(v, 'HEATMAP')).toBe(true);
    v = run([{ type: 'TOGGLE_PANEL', panel: 'HEATMAP' }], v);
    expect(open(v, 'HEATMAP')).toBe(false);
    v = run([{ type: 'MOVE_PANEL', panel: 'HEATMAP', toIndex: 0 }], v);
    expect(v.panels[0].id).toBe('HEATMAP');
    expect(v.panels).toHaveLength(PANEL_IDS.length);
    v = run([{ type: 'MOVE_PANEL', panel: 'HEATMAP', toIndex: 99 }], v);
    expect(v.panels[v.panels.length - 1].id).toBe('HEATMAP');
    v = run([{ type: 'RESIZE_PANEL', panel: 'INSPECTOR', size: 100000 }], v);
    expect(v.panels.find((p) => p.id === 'INSPECTOR')?.size).toBe(PANEL_SIZE.max);
    v = run([{ type: 'RESIZE_PANEL', panel: 'INSPECTOR', size: 1 }], v);
    expect(v.panels.find((p) => p.id === 'INSPECTOR')?.size).toBe(PANEL_SIZE.min);
  });
  it('sanitizePanels completes, de-duplicates, drops what is unknown and clamps', () => {
    const p = sanitizePanels([{ id: 'LAYERS', open: true, size: 9999 }, { id: 'LAYERS', open: false, size: 200 }, { id: 'NOPE', open: true, size: 200 }, 'junk', { id: 'MINIMAP', open: 'yes', size: NaN }]);
    expect(p.map((x) => x.id)).toEqual(['LAYERS', 'MINIMAP', ...PANEL_IDS.filter((x) => x !== 'LAYERS' && x !== 'MINIMAP')]);
    expect(p[0]).toEqual({ id: 'LAYERS', open: true, size: PANEL_SIZE.max });
    expect(sanitizePanels(undefined).map((x) => x.id)).toEqual([...PANEL_IDS]);
  });
  it('a layout is the panels and the last viewport; applying it restores both', () => {
    const v = run([{ type: 'SET_PANEL_OPEN', panel: 'HEATMAP', open: true }, { type: 'PAN_BY', dx: 9, dy: 9 }]);
    const layout = layoutOf(v);
    const other = run([{ type: 'APPLY_LAYOUT', layout }], INITIAL_VIEW);
    expect(other.panels).toEqual(v.panels);
    expect(other.viewport).toEqual(v.viewport);
  });
});

describe('the view is plain serialisable data and no customer field exists in it', () => {
  it('survives JSON, and a random walk of actions never leaves it invalid', () => {
    for (let seed = 1; seed <= 120; seed++) {
      const r = rngOf(seed);
      let v = INITIAL_VIEW;
      for (let i = 0; i < 60; i++) {
        const items = [rule(`r${r.int(4)}`), layer(`l${r.int(3)}`), assignment(`as-r${r.int(4)}`)];
        const a: ViewAction = r.pick<ViewAction>([
          { type: 'SELECT', item: r.pick(items), mode: r.pick(['REPLACE', 'ADD', 'TOGGLE'] as const) },
          { type: 'PAN_BY', dx: r.int(400) - 200, dy: r.int(400) - 200 },
          { type: 'ZOOM_BY', factor: 0.5 + r.next() * 2, anchor: { x: r.int(800), y: r.int(600) } },
          { type: 'TOGGLE_PANEL', panel: r.pick(PANEL_IDS) },
          { type: 'MOVE_PANEL', panel: r.pick(PANEL_IDS), toIndex: r.int(8) - 1 },
          { type: 'RESIZE_PANEL', panel: r.pick(PANEL_IDS), size: r.int(900) },
          { type: 'SET_LAYER_HIDDEN', layer: `l${r.int(3)}`, hidden: r.chance(0.5) },
          { type: 'SET_FOCUS', focus: r.pick([{ kind: 'NONE' }, { kind: 'RULE', ruleId: 'r1' }, { kind: 'AGENT', agentId: 'a1' }] as const) },
          { type: 'CLEAR_SELECTION' },
        ]);
        v = reduceView(v, a);
        expect(new Set(v.selection.map(itemKey)).size, `seed ${seed}`).toBe(v.selection.length);
        expect(v.panels.map((p) => p.id).sort()).toEqual([...PANEL_IDS].sort());
        expect(v.viewport.zoom).toBeGreaterThanOrEqual(ZOOM_MIN);
        expect(v.viewport.zoom).toBeLessThanOrEqual(ZOOM_MAX);
      }
      expect(JSON.parse(JSON.stringify(v))).toEqual(v);
    }
  });
});
