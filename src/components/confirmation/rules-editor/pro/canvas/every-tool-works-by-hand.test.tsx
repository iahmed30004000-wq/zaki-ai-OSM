// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render } from '@testing-library/react';
import React, { useMemo, useState } from 'react';
import type { GuardContext } from '@/lib/confirmation-center/rules-engine/guard';
import type { EngineDocument, Rule } from '@/lib/confirmation-center/rules-engine/model';
import { createHistory, editMany, presentOf, previewMany, redo, undo, type History } from '../history';
import { INITIAL_VIEW } from '../model';
import { ProEditor } from '../ProEditor';
import { useUndoShortcuts } from '../../simple/versions/shortcuts';
import { RAIL_TOOLS } from '../rail/tools';
import { BASE, DESK, WORLD, assign, docOf, rule } from './canvas.fixture';
import type { EditApi } from './edit';
import { POINTER_HANDLERS } from './pointer';
import { geoOf } from './viewport-bridge';
import { weekLayoutOf } from './world';

/**
 * RL-B2 — THE TABLE: every tool of the rail does its job, driven by real pointer and keyboard events on the seeded desk («موظفة تجريبية N»), through the editor's own doors — the same ones `useEngineEditor` gives
 * (`applyMany` / `preview` / `undo` / `redo`). A tool the rail draws has a handler here and a test below; a change reaches nothing but the draft (the door is the save bar's, not the canvas's).
 */
afterEach(cleanup);
const GEO = geoOf(INITIAL_VIEW.viewport, weekLayoutOf(docOf([], []), WORLD, 'WEEK').world, { width: 864, height: 200 });
const X = (day: number, minute: number) => (day * 1440 + minute - GEO.x) * GEO.zoomX;
const Y = (lane: number) => (lane * 48 + 24 - GEO.y) * GEO.zoomY;
const CONTEXT: GuardContext = { desk: DESK, base: { ...BASE, pullsPerHour: 10 }, instant: new Date('2026-11-29T09:00:00Z') };
const CALM = docOf([rule('r1', {}, { from: '09:00', to: '13:00' }), rule('r2', { blend: 'ADD' }, { from: '14:00', to: '16:00' }, ['NO_ANSWER_DUE'])], [assign('r1', ['u1', 'u2']), assign('r2', ['u2', 'u3'])]);

interface Probe {
  h: History;
  writes: number;
}
function Harness({ document, probe }: { document: EngineDocument; probe: Probe }) {
  const [h, setH] = useState(() => createHistory({ document, context: CONTEXT }));
  probe.h = h;
  // Ctrl+Z / Ctrl+Shift+Z are the page's own shortcut (`useUndoShortcuts`, mounted by the editor's page): it answers while the focus is on the canvas, so the canvas has none of its own.
  const travel = (go: typeof undo) => {
    const r = go(probe.h);
    if (!r.ok) return { ok: false as const, sentence: r.conflicts[0]?.messageAr ?? 'لا شي' };
    probe.h = r.history;
    setH(r.history);
    return { ok: true as const };
  };
  useUndoShortcuts({ canEdit: true, undo: () => travel(undo), redo: () => travel(redo) });
  const edit = useMemo<EditApi>(() => {
    return {
      apply: (changes) => {
        const res = editMany(probe.h, changes, { at: 0 });
        if (!res.ok) return { ok: false, sentence: res.conflicts[0]?.messageAr ?? '' };
        probe.h = res.history;
        setH(res.history);
        return { ok: true };
      },
      preview: (changes) => previewMany(probe.h, changes),
    };
  }, [probe]); // eslint-disable-line react-hooks/exhaustive-deps
  return <ProEditor draft={presentOf(h).document} world={WORLD} canEdit edit={edit} />;
}
const setup = (document: EngineDocument = CALM) => {
  const probe: Probe = { h: createHistory({ document, context: CONTEXT }), writes: 0 };
  const view = render(<Harness document={document} probe={probe} />);
  const plot = view.container.querySelector('[data-plot]') as HTMLElement;
  const section = view.container.querySelector('[data-pro-editor]') as HTMLElement;
  const ev = (p: { x: number; y: number }, extra: Record<string, unknown> = {}) => ({ clientX: p.x, clientY: p.y, pointerId: 1, pointerType: 'mouse', ...extra });
  const tool = (key: string) => fireEvent.keyDown(section, { key });
  const click = (p: { x: number; y: number }, extra: Record<string, unknown> = {}) => {
    fireEvent.pointerDown(plot, ev(p, extra));
    fireEvent.pointerUp(plot, ev(p, extra));
  };
  const drag = (a: { x: number; y: number }, b: { x: number; y: number }, extra: Record<string, unknown> = {}) => {
    fireEvent.pointerDown(plot, ev(a, extra));
    fireEvent.pointerMove(plot, ev({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, extra));
    fireEvent.pointerMove(plot, ev(b, extra));
    fireEvent.pointerUp(plot, ev(b, extra));
  };
  const q = (s: string) => view.container.querySelector<HTMLElement>(s);
  const qa = (s: string) => [...view.container.querySelectorAll<HTMLElement>(s)];
  return { probe, ...view, plot, section, ev, tool, click, drag, q, qa };
};
const doc = (p: Probe) => presentOf(p.h).document;
const ruleOf = (p: Probe, id: string) => doc(p).rules.find((r) => r.id === id) as Rule;
const windowOf = (r: Rule) => (r.when.kind === 'SCHEDULE' && 'window' in r.when.schedule && r.when.schedule.window ? `${r.when.schedule.window.from}-${r.when.schedule.window.to}` : 'none');
const usersOf = (p: Probe, id: string) => doc(p).assignments.find((a) => a.ruleId === id)?.userIds ?? [];
const left = (el: HTMLElement | null) => parseFloat(el?.style.left ?? 'NaN');
const blockOf = (t: ReturnType<typeof setup>, rid: string, lane: string) => t.q(`[data-block][data-rule="${rid}"][data-lane="${lane}"]`);

describe('the table', () => {
  it('every tool the rail draws has a pointer handler and a key — nothing is drawn that does nothing', () => {
    const t = setup();
    for (const tl of RAIL_TOOLS.filter((x) => x.wired)) {
      expect(POINTER_HANDLERS[tl.id], tl.id).toBeTypeOf('function');
      expect(t.q(`[data-tool-rail] [data-tool="${tl.id}"]`), tl.id).toBeTruthy();
      t.tool(tl.key.toLowerCase());
      expect(t.q('[data-canvas]')?.getAttribute('data-tool'), tl.id).toBe(tl.id);
    }
  });
});

describe('Select (V) and Esc', () => {
  it('a click selects, shift adds, a marquee takes several, Esc clears', () => {
    const t = setup();
    t.click({ x: X(0, 600), y: Y(0) });
    expect(blockOf(t, 'r1', 'u1')?.getAttribute('aria-pressed')).toBe('true');
    t.click({ x: X(0, 900), y: Y(1) }, { shiftKey: true });
    expect([...new Set(t.qa('[data-block][aria-pressed="true"]').map((b) => b.getAttribute('data-rule')))].sort()).toEqual(['r1', 'r2']);
    fireEvent.keyDown(t.plot, { key: 'Escape' });
    expect(t.qa('[data-block][aria-pressed="true"]')).toHaveLength(0);
    t.drag({ x: X(0, 480), y: Y(0) - 20 }, { x: X(0, 1000), y: Y(2) + 20 });
    expect(t.qa('[data-block][aria-pressed="true"]').map((b) => b.getAttribute('data-rule'))).toEqual(expect.arrayContaining(['r1', 'r2']));
  });
});

describe('Move (M)', () => {
  it('drags a block to another time and to another seat; a multi-select drags together', () => {
    const t = setup();
    t.tool('m');
    t.drag({ x: X(0, 720), y: Y(0) }, { x: X(0, 780), y: Y(0) });
    expect(windowOf(ruleOf(t.probe, 'r1'))).toBe('10:00-14:00');
    t.drag({ x: X(0, 900), y: Y(2) }, { x: X(0, 900), y: Y(3) });
    expect(usersOf(t.probe, 'r2')).toEqual(['u2', 'u4']);
  });
  it('resizes by its edges', () => {
    const t = setup();
    fireEvent.click(t.getByText('يوم')); // a week's blocks are too narrow for an edge: the day view gives them width
    const day = geoOf(INITIAL_VIEW.viewport, weekLayoutOf(docOf([], []), WORLD, 'DAY').world, { width: 864, height: 200 });
    const dx = (m: number) => (m - day.x) * day.zoomX;
    t.tool('m');
    t.drag({ x: dx(779), y: Y(0) }, { x: dx(839), y: Y(0) }); // the end edge (13:00) → 14:00
    expect(windowOf(ruleOf(t.probe, 'r1'))).toBe('09:00-14:00');
  });
});

describe('Cut (C) and Stamp (S) and Alt-drag', () => {
  it('Cut splits a block at the click, snapped: one rule becomes two', () => {
    const t = setup();
    t.tool('c');
    t.click({ x: X(0, 660), y: Y(0) });
    expect(windowOf(ruleOf(t.probe, 'r1'))).toBe('09:00-11:00');
    expect(doc(t.probe).rules).toHaveLength(3);
    expect(doc(t.probe).rules.map(windowOf)).toContain('11:00-13:00');
  });
  it('Stamp copies the selected block to the day and seat clicked', () => {
    const t = setup();
    t.click({ x: X(0, 600), y: Y(0) });
    t.tool('s');
    t.click({ x: X(2, 600), y: Y(3) });
    expect(doc(t.probe).rules).toHaveLength(3);
    const copy = doc(t.probe).rules.find((r) => r.id !== 'r1' && r.id !== 'r2') as Rule;
    expect(usersOf(t.probe, copy.id)).toEqual(['u4']);
    expect(windowOf(copy)).toBe('09:00-13:00');
  });
  it('Alt-drag with Move copies instead of moving', () => {
    const t = setup();
    t.tool('m');
    t.drag({ x: X(0, 720), y: Y(0) }, { x: X(2, 720), y: Y(3) }, { altKey: true });
    expect(doc(t.probe).rules).toHaveLength(3);
    expect(windowOf(ruleOf(t.probe, 'r1'))).toBe('09:00-13:00');
  });
});

describe('Hand (H), Space-drag and middle-drag, Zoom (Z)', () => {
  const zoomIn = (t: ReturnType<typeof setup>) => {
    t.tool('z');
    t.click({ x: X(0, 720), y: Y(0) });
    t.click({ x: X(0, 720), y: Y(0) });
  };
  it('Zoom: a click zooms in around the point (blocks widen), Alt-click zooms out', () => {
    const t = setup();
    const w0 = parseFloat(blockOf(t, 'r1', 'u1')?.style.width ?? '0');
    t.tool('z');
    t.click({ x: X(0, 720), y: Y(0) });
    const w1 = parseFloat(blockOf(t, 'r1', 'u1')?.style.width ?? '0');
    expect(w1).toBeGreaterThan(w0 * 1.4);
    t.click({ x: X(0, 720), y: Y(0) }, { altKey: true });
    expect(parseFloat(blockOf(t, 'r1', 'u1')?.style.width ?? '0')).toBeCloseTo(w0, 0);
  });
  it('Hand: a drag pans the view', () => {
    const t = setup();
    zoomIn(t);
    const before = left(blockOf(t, 'r1', 'u1'));
    t.tool('h');
    t.drag({ x: 400, y: 100 }, { x: 300, y: 100 });
    expect(left(blockOf(t, 'r1', 'u1'))).not.toBe(before);
  });
  it('a middle-button drag pans whatever the tool, and the tool stays', () => {
    const t = setup();
    zoomIn(t);
    t.tool('m');
    const before = left(blockOf(t, 'r1', 'u1'));
    t.drag({ x: 400, y: 100 }, { x: 300, y: 100 }, { button: 1 });
    expect(left(blockOf(t, 'r1', 'u1'))).not.toBe(before);
    expect(t.q('[data-canvas]')?.getAttribute('data-tool')).toBe('move');
    expect(doc(t.probe).rules.map(windowOf)).toEqual(['09:00-13:00', '14:00-16:00']);
  });
  it('Space held + drag pans; letting go of Space returns to the tool', () => {
    const t = setup();
    zoomIn(t);
    t.tool('m');
    const before = left(blockOf(t, 'r1', 'u1'));
    fireEvent.keyDown(t.plot, { key: ' ' });
    t.drag({ x: X(0, 720), y: Y(0) }, { x: X(0, 720) - 100, y: Y(0) });
    expect(left(blockOf(t, 'r1', 'u1'))).not.toBe(before);
    expect(windowOf(ruleOf(t.probe, 'r1'))).toBe('09:00-13:00'); // it panned, it did not move the block
    fireEvent.keyUp(t.plot, { key: ' ' });
    const panned = left(blockOf(t, 'r1', 'u1'));
    t.drag({ x: panned + 10, y: Y(0) }, { x: panned + 70, y: Y(0) });
    expect(windowOf(ruleOf(t.probe, 'r1'))).not.toBe('09:00-13:00'); // now Move moves it
  });
});

describe('Delete, Undo, Redo', () => {
  it('Delete takes the seat off the selected block — the rule stays', () => {
    const t = setup();
    t.click({ x: X(0, 600), y: Y(0) });
    fireEvent.keyDown(t.plot, { key: 'Delete' });
    expect(usersOf(t.probe, 'r1')).toEqual(['u2']);
    expect(doc(t.probe).rules.map((r) => r.id)).toEqual(['r1', 'r2']);
  });
  it('Ctrl+Z undoes it, Ctrl+Shift+Z redoes it — all before «احفظ»', () => {
    const t = setup();
    t.click({ x: X(0, 600), y: Y(0) });
    fireEvent.keyDown(t.plot, { key: 'Delete' });
    fireEvent.keyDown(t.plot, { key: 'z', ctrlKey: true });
    expect(usersOf(t.probe, 'r1')).toEqual(['u1', 'u2']);
    fireEvent.keyDown(t.plot, { key: 'z', ctrlKey: true, shiftKey: true });
    expect(usersOf(t.probe, 'r1')).toEqual(['u2']);
    fireEvent.keyDown(t.plot, { key: 'z', ctrlKey: true });
    fireEvent.keyDown(t.plot, { key: 'y', ctrlKey: true });
    expect(usersOf(t.probe, 'r1')).toEqual(['u2']);
  });
});
