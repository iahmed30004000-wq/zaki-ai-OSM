// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, waitFor } from '@testing-library/react';
import React, { useMemo, useState } from 'react';
import type { GuardContext } from '@/lib/confirmation-center/rules-engine/guard';
import type { EngineDocument, Rule } from '@/lib/confirmation-center/rules-engine/model';
import { createHistory, editMany, presentOf, previewMany, redo, undo, type History } from '../history';
import { INITIAL_VIEW } from '../model';
import { ProEditor, PHONE_QUERY } from '../ProEditor';
import { BASE, DESK, THREE, WORLD, assign, docOf, rule } from './canvas.fixture';
import { Canvas } from './Canvas';
import { REFUSALS, type EditApi } from './edit';
import { geoOf } from './viewport-bridge';
import { weekLayoutOf } from './world';

/**
 * RE4c2 — the canvas edits, driven the way a hand does it: pointer, keyboard and menu events on a seeded desk («موظفة تجريبية N»), through the SAME door the editor gives (`applyMany` / `preview` — here the
 * pro history's own `editMany` / `previewMany`, which is what `useEngineEditor` calls). Geometry in jsdom: the canvas is 960 px wide, the plot 864 px over seven days — `X(day, minute)` and `Y(lane)` are the
 * pixel of a minute and of a lane's middle line. Lanes are u1…u4 (0…3); the week starts on a Sunday (weekday 0).
 */
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

/** The canvas at rest (jsdom: 960 px wide, a 864 × 200 plot): the geometry's own viewport turns a minute of a day and a lane into the pixel it is drawn at. */
const geoFor = (level: 'WEEK' | 'DAY') => geoOf(INITIAL_VIEW.viewport, weekLayoutOf(THREE, WORLD, level).world, { width: 864, height: 200 });
let GEO = geoFor('WEEK');
const X = (day: number, minute: number) => (day * 1440 + minute - GEO.x) * GEO.zoomX;
const Y = (lane: number) => (lane * 48 + 24 - GEO.y) * GEO.zoomY;

const CONTEXT: GuardContext = { desk: DESK, base: { ...BASE, pullsPerHour: 10 }, instant: new Date('2026-11-29T09:00:00Z') };
interface Probe {
  h: History;
  set: (next: History) => void;
}
const probeOf = (document: EngineDocument): Probe => {
  const probe: Probe = { h: createHistory({ document, context: CONTEXT }), set: (next) => void (probe.h = next) };
  return probe;
};
const doc = (p: Probe): EngineDocument => presentOf(p.h).document;
const ruleOf = (p: Probe, id: string): Rule => doc(p).rules.find((r) => r.id === id) as Rule;
const windowOf = (r: Rule): string => (r.when.kind === 'SCHEDULE' && 'window' in r.when.schedule && r.when.schedule.window ? `${r.when.schedule.window.from}-${r.when.schedule.window.to}` : 'none');
const weekdaysOf = (r: Rule): number[] => (r.when.kind === 'SCHEDULE' && 'weekdays' in r.when.schedule ? (r.when.schedule.weekdays ?? []) : []);
const usersOf = (p: Probe, id: string): string[] => doc(p).assignments.find((a) => a.ruleId === id)?.userIds ?? [];

function Harness({ document, probe, canEdit = true, withEdit = true }: { document: EngineDocument; probe: Probe; canEdit?: boolean; withEdit?: boolean }) {
  const [h, setH] = useState(() => createHistory({ document, context: CONTEXT }));
  probe.set(h);
  const edit = useMemo<EditApi>(
    () => ({
      apply: (changes) => {
        const res = editMany(probe.h, changes, { at: 0 });
        if (!res.ok) return { ok: false, sentence: res.conflicts[0]?.messageAr ?? '' };
        probe.set(res.history);
        setH(res.history);
        return { ok: true };
      },
      preview: (changes) => previewMany(probe.h, changes),
    }),
    [probe],
  );
  return <ProEditor draft={presentOf(h).document} world={WORLD} canEdit={canEdit} edit={withEdit ? edit : undefined} />;
}

/** Two rules that never meet: a morning rule for u1 and u2, an afternoon one for u2 and u3. */
const CALM = docOf([rule('r1', {}, { from: '09:00', to: '13:00' }), rule('r2', { blend: 'ADD' }, { from: '14:00', to: '16:00' }, ['NO_ANSWER_DUE'])], [assign('r1', ['u1', 'u2']), assign('r2', ['u2', 'u3'])]);

const setup = (document: EngineDocument = CALM, extra: { canEdit?: boolean; withEdit?: boolean; day?: boolean } = {}) => {
  GEO = geoFor(extra.day ? 'DAY' : 'WEEK');
  const probe = probeOf(document);
  const view = render(<Harness document={document} probe={probe} canEdit={extra.canEdit} withEdit={extra.withEdit} />);
  if (extra.day) fireEvent.click(view.getByText('يوم'));
  const plot = view.container.querySelector('[data-plot]') as HTMLElement;
  const section = view.container.querySelector('[data-pro-editor]') as HTMLElement;
  const ev = (p: { x: number; y: number }, extra: Record<string, unknown> = {}) => ({ clientX: p.x, clientY: p.y, pointerId: 1, pointerType: 'mouse', ...extra });
  const tool = (key: string) => fireEvent.keyDown(section, { key });
  const click = (p: { x: number; y: number }, extra: Record<string, unknown> = {}) => {
    fireEvent.pointerDown(plot, ev(p, extra));
    fireEvent.pointerUp(plot, ev(p, extra));
  };
  const drag = (from: { x: number; y: number }, to: { x: number; y: number }, extra: Record<string, unknown> = {}) => {
    fireEvent.pointerDown(plot, ev(from, extra));
    fireEvent.pointerMove(plot, ev({ x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 }, extra));
    fireEvent.pointerMove(plot, ev(to, extra));
    fireEvent.pointerUp(plot, ev(to, extra));
  };
  const q = (s: string) => view.container.querySelector<HTMLElement>(s);
  const qa = (s: string) => [...view.container.querySelectorAll<HTMLElement>(s)];
  return { probe, ...view, plot, section, ev, tool, click, drag, q, qa };
};
/** Undo brings the document back to `before` in ONE step, redo to `after`. */
const roundTrip = (p: Probe, before: EngineDocument, after: EngineDocument, steps = 1) => {
  for (let i = 0; i < steps; i++) {
    const u = undo(p.h);
    expect(u.ok).toBe(true);
    p.set(u.history);
  }
  expect(doc(p)).toEqual(before);
  for (let i = 0; i < steps; i++) {
    const r = redo(p.h);
    expect(r.ok).toBe(true);
    p.set(r.history);
  }
  expect(doc(p)).toEqual(after);
};
const steps = (p: Probe) => p.h.entries.length;

describe('drag: move in time, to another lane, copy to another day', () => {
  it('«سحب/تحريك» moves a block in time: the rule’s window shifts, snapped to 30 minutes, one history step, undo and redo', () => {
    const t = setup();
    const before = doc(t.probe);
    t.tool('m');
    t.drag({ x: X(0, 720), y: Y(0) }, { x: X(0, 720 + 61), y: Y(0) }); // 61 minutes → the 60 grid line
    expect(t.q('[data-refusal]')?.textContent ?? 'none').toBe('none');
    expect(windowOf(ruleOf(t.probe, 'r1'))).toBe('10:00-14:00');
    expect(steps(t.probe)).toBe(2);
    roundTrip(t.probe, before, doc(t.probe));
  });

  it('holding Shift snaps to 5 minutes instead', () => {
    const t = setup(CALM, { day: true });
    t.tool('m');
    t.drag({ x: X(0, 720), y: Y(0) }, { x: X(0, 720 + 17), y: Y(0) }, { shiftKey: true });
    expect(windowOf(ruleOf(t.probe, 'r1'))).toBe('09:15-13:15');
  });

  it('dropping on another lane moves the ASSIGNMENT — the seat is swapped, the rule is untouched', () => {
    const t = setup();
    const before = doc(t.probe);
    t.tool('m');
    t.drag({ x: X(0, 720), y: Y(0) }, { x: X(0, 720), y: Y(3) });
    expect(usersOf(t.probe, 'r1')).toEqual(['u4', 'u2']);
    expect(ruleOf(t.probe, 'r1')).toEqual(before.rules.find((r) => r.id === 'r1'));
    roundTrip(t.probe, before, doc(t.probe));
  });

  it('while the drag is in hand there is a ghost, a drop line and the time it would land on; releasing removes them', () => {
    const t = setup();
    t.tool('m');
    fireEvent.pointerDown(t.plot, t.ev({ x: X(0, 720), y: Y(0) }));
    fireEvent.pointerMove(t.plot, t.ev({ x: X(0, 720 + 120), y: Y(0) }));
    expect(t.q('[data-ghost]')?.textContent).toBe('من 11:00 لـ15:00');
    expect(t.q('[data-dropline]')).not.toBeNull();
    expect(t.q('[data-ghost][data-refused]')).toBeNull();
    fireEvent.pointerUp(t.plot, t.ev({ x: X(0, 720 + 120), y: Y(0) }));
    expect(t.q('[data-ghost]')).toBeNull();
    expect(t.q('[data-dropline]')).toBeNull();
  });

  it('Alt-drop on another day makes a COPY: a new rule for that weekday and lane; the original is unchanged', () => {
    const t = setup();
    const before = doc(t.probe);
    t.tool('m');
    t.drag({ x: X(0, 720), y: Y(0) }, { x: X(1, 720), y: Y(3) }, { altKey: true });
    const copy = ruleOf(t.probe, 'r1-2');
    expect(copy.nameAr).toBe('قاعدة r1 (نسخة)');
    expect(weekdaysOf(copy)).toEqual([1]);
    expect(windowOf(copy)).toBe('09:00-13:00');
    expect(usersOf(t.probe, 'r1-2')).toEqual(['u4']);
    expect(ruleOf(t.probe, 'r1')).toEqual(before.rules.find((r) => r.id === 'r1'));
    expect(steps(t.probe)).toBe(2);
    roundTrip(t.probe, before, doc(t.probe));
  });
});

describe('resize by the edges', () => {
  it('the end edge changes `to`, the start edge changes `from` — snapped, one step each, undoable (a block narrower than 24 px has no edges: zoom in)', () => {
    const t = setup(CALM, { day: true });
    const before = doc(t.probe);
    t.tool('m');
    t.drag({ x: X(0, 780) - 2, y: Y(0) }, { x: X(0, 780 + 61), y: Y(0) });
    expect(windowOf(ruleOf(t.probe, 'r1'))).toBe('09:00-14:00');
    const mid = doc(t.probe);
    t.drag({ x: X(0, 540) + 2, y: Y(0) }, { x: X(0, 540 - 29), y: Y(0) });
    expect(windowOf(ruleOf(t.probe, 'r1'))).toBe('08:30-14:00');
    expect(steps(t.probe)).toBe(3);
    roundTrip(t.probe, mid, doc(t.probe));
    roundTrip(t.probe, before, doc(t.probe), 2);
  });

  it('the edges are drawn as grips only in the move tool', () => {
    const t = setup(CALM, { day: true });
    expect(t.qa('[data-grip]')).toHaveLength(0);
    t.tool('m');
    expect(t.qa('[data-grip]').length).toBeGreaterThan(0);
  });
});

describe('a refused drop snaps back and says why in ONE sentence', () => {
  const TWO_ONE_OFFS = docOf(
    [rule('o1', { oneOff: true, end: { count: 30 }, nameAr: 'عابرة أ' }, { from: '10:00', to: '11:00' }, ['RETURNS']), rule('o2', { oneOff: true, end: { count: 30 }, nameAr: 'عابرة ب' }, { from: '12:00', to: '13:00' }, ['NEW'])],
    [assign('o1', ['u2']), assign('o2', ['u2'])],
  );

  it('the target turns red with the engine’s sentence BEFORE release; after release the block is where it was and the same sentence is on the screen', async () => {
    const t = setup(TWO_ONE_OFFS);
    const before = doc(t.probe);
    const sentence = previewMany(t.probe.h, [{ kind: 'EDIT_RULE', ruleId: 'o2', patch: { when: { kind: 'SCHEDULE', schedule: { kind: 'RECURRING', weekdays: [], window: { from: '10:30', to: '11:30' } } } } }]) as string;
    expect(sentence).toMatch(/\S/);
    t.tool('m');
    fireEvent.pointerDown(t.plot, t.ev({ x: X(0, 750), y: Y(1) }));
    fireEvent.pointerMove(t.plot, t.ev({ x: X(0, 750 - 45), y: Y(1) }));
    fireEvent.pointerMove(t.plot, t.ev({ x: X(0, 750 - 90), y: Y(1) }));
    await waitFor(() => expect(t.q('[data-ghost][data-refused]')).not.toBeNull());
    expect(t.q('[data-ghost-why]')?.textContent).toBe(sentence);
    expect(t.q('[data-lane-row="u2"]')?.getAttribute('data-drop')).toBe('REFUSED');
    fireEvent.pointerUp(t.plot, t.ev({ x: X(0, 750 - 90), y: Y(1) }));
    expect(doc(t.probe)).toBe(before);
    expect(steps(t.probe)).toBe(1);
    expect(t.q('[data-ghost]')).toBeNull();
    expect(t.qa('[data-refusal]')).toHaveLength(1);
    expect(t.q('[data-refusal]')?.textContent).toBe(sentence);
    expect(t.q('[data-refusal]')?.getAttribute('role')).toBe('alert');
  });

  it('a rule the block’s own settings cannot move (an event rule, a day-long rule) is refused with its sentence, never silently', () => {
    const allDay = docOf([rule('d1', { when: { kind: 'SCHEDULE', schedule: { kind: 'RECURRING', weekdays: [] } } })], [assign('d1', ['u1'])]);
    const t = setup(allDay, { day: true });
    t.tool('m');
    t.drag({ x: X(0, 720), y: Y(0) }, { x: X(0, 780), y: Y(0) });
    expect(t.q('[data-refusal]')?.textContent).toBe(REFUSALS.NO_WINDOW);
    expect(steps(t.probe)).toBe(1);
  });
});

describe('«قصّ الوقت» and «نسخ ختم»', () => {
  it('a click at an hour splits the rule into two with the same settings and suffixed names — ONE step', () => {
    const t = setup();
    const before = doc(t.probe);
    t.tool('c');
    t.click({ x: X(0, 660), y: Y(1) });
    expect([ruleOf(t.probe, 'r1').nameAr, windowOf(ruleOf(t.probe, 'r1'))]).toEqual(['قاعدة r1 (١)', '09:00-11:00']);
    expect([ruleOf(t.probe, 'r1-2').nameAr, windowOf(ruleOf(t.probe, 'r1-2'))]).toEqual(['قاعدة r1 (٢)', '11:00-13:00']);
    expect(usersOf(t.probe, 'r1-2')).toEqual(['u1', 'u2']);
    expect(ruleOf(t.probe, 'r1-2').then).toEqual(ruleOf(t.probe, 'r1').then);
    expect(steps(t.probe)).toBe(2);
    roundTrip(t.probe, before, doc(t.probe));
  });

  it('the stamp puts the selected rule where the click lands — that lane, that day, the same hours; with nothing selected it says so', () => {
    const t = setup();
    t.tool('s');
    t.click({ x: X(2, 600), y: Y(3) });
    expect(t.q('[data-refusal]')?.textContent).toBe(REFUSALS.NOTHING_SELECTED);
    expect(steps(t.probe)).toBe(1);
    t.tool('v');
    t.click({ x: X(0, 15 * 60), y: Y(1) }); // r2 (14–16) on u2
    const before = doc(t.probe);
    t.tool('s');
    t.click({ x: X(2, 600), y: Y(3) });
    expect(weekdaysOf(ruleOf(t.probe, 'r2-2'))).toEqual([2]);
    expect(windowOf(ruleOf(t.probe, 'r2-2'))).toBe('14:00-16:00');
    expect(usersOf(t.probe, 'r2-2')).toEqual(['u4']);
    roundTrip(t.probe, before, doc(t.probe));
  });
});

describe('several blocks at once', () => {
  const MANY = docOf(
    [
      rule('o1', { oneOff: true, end: { count: 30 }, nameAr: 'عابرة أ' }, { from: '10:00', to: '11:00' }, ['RETURNS']),
      rule('o2', { oneOff: true, end: { count: 30 }, nameAr: 'عابرة ب' }, { from: '12:00', to: '13:00' }, ['NEW']),
      rule('o3', { oneOff: true, end: { count: 30 }, nameAr: 'عابرة ج' }, { from: '13:30', to: '14:30' }, ['ISSUES']),
    ],
    [assign('o1', ['u2']), assign('o2', ['u3']), assign('o3', ['u2'])],
  );
  const pick = (t: ReturnType<typeof setup>) => {
    t.tool('v');
    t.click({ x: X(0, 630), y: Y(1) });
    t.click({ x: X(0, 750), y: Y(2) }, { shiftKey: true });
    expect(t.q('[data-selection-live]')?.textContent).toBe('اخترت 2 قواعد');
  };

  it('the whole selection moves in ONE history step, and undo brings all of it back', () => {
    const t = setup(MANY, { day: true });
    const before = doc(t.probe);
    pick(t);
    t.tool('m');
    t.drag({ x: X(0, 630), y: Y(1) }, { x: X(0, 630 + 31), y: Y(1) });
    expect([windowOf(ruleOf(t.probe, 'o1')), windowOf(ruleOf(t.probe, 'o2')), windowOf(ruleOf(t.probe, 'o3'))]).toEqual(['10:30-11:30', '12:30-13:30', '13:30-14:30']);
    expect(steps(t.probe)).toBe(2);
    roundTrip(t.probe, before, doc(t.probe));
  });

  it('refused as a whole when any member would conflict: nothing moves, not even the members that were fine', () => {
    const t = setup(MANY, { day: true });
    const before = doc(t.probe);
    pick(t);
    t.tool('m');
    t.drag({ x: X(0, 630), y: Y(1) }, { x: X(0, 630 + 211), y: Y(1) }); // o1 would land on o3 (u2)
    expect(doc(t.probe)).toBe(before);
    expect(steps(t.probe)).toBe(1);
    expect(t.qa('[data-refusal]')).toHaveLength(1);
  });

  it('Delete takes the seat off every selected rule that holds this lane — one step; the last holder of a rule cannot be taken off, and the engine’s sentence says so', () => {
    const t = setup(CALM);
    t.click({ x: X(0, 660), y: Y(1) }); // r1 on u2
    t.click({ x: X(0, 900), y: Y(1) }, { shiftKey: true }); // r2 on u2
    const before = doc(t.probe);
    fireEvent.keyDown(t.qa('[data-block]').find((b) => b.dataset.rule === 'r1' && b.dataset.lane === 'u2') as HTMLElement, { key: 'Delete' });
    expect([usersOf(t.probe, 'r1'), usersOf(t.probe, 'r2')]).toEqual([['u1'], ['u3']]);
    expect(steps(t.probe)).toBe(2);
    roundTrip(t.probe, before, doc(t.probe));
    cleanup();
    const solo = setup(MANY);
    fireEvent.keyDown(solo.qa('[data-block]').find((b) => b.dataset.rule === 'o1') as HTMLElement, { key: 'Delete' });
    expect(solo.qa('[data-refusal]')).toHaveLength(1);
    expect(usersOf(solo.probe, 'o1')).toEqual(['u2']);
  });
});

/** The engine never draws a locked rule (it is no layer), so no block of one reaches the canvas through `ProEditor`; the surface still refuses it — proven by handing `Canvas` a rule map that says so. */
function lockedCanvas(selected = false) {
  const week = weekLayoutOf(CALM, WORLD, 'DAY');
  const rules = new Map(CALM.rules.map((r) => [r.id, r.id === 'r1' ? { ...r, locked: true } : r]));
  const probe = probeOf(CALM);
  const edit: EditApi = { apply: (c) => (probe.set(editMany(probe.h, c, { at: 0 }).history), { ok: true }), preview: (c) => previewMany(probe.h, c) };
  const view = selected ? { ...INITIAL_VIEW, selection: [{ kind: 'RULE' as const, id: 'r1' }] } : INITIAL_VIEW;
  GEO = geoFor('DAY');
  const r = render(<Canvas week={week} rules={rules} view={view} dispatch={() => undefined} tool="move" conflicts={[]} canEdit draft={CALM} edit={edit} />);
  return { probe, ...r, plot: r.container.querySelector('[data-plot]') as HTMLElement };
}
describe('locked rules and read-only viewers', () => {
  it('a locked rule cannot be dragged or resized: the cursor says so, no grips on it, nothing is written', () => {
    const t = lockedCanvas();
    const ev = (x: number, y: number) => ({ clientX: x, clientY: y, pointerId: 1, pointerType: 'mouse' });
    expect(t.container.querySelector('[data-block][data-rule="r1"][data-locked]')).not.toBeNull();
    expect(t.container.querySelector('[data-block][data-rule="r1"] [data-grip]')).toBeNull();
    expect(t.container.querySelector('[data-block][data-rule="r2"] [data-grip]')).not.toBeNull();
    fireEvent.pointerMove(t.plot, ev(X(0, 660), Y(0)));
    expect(t.plot.getAttribute('data-cursor')).toBe('not-allowed');
    for (const [a, b] of [[660, 720], [780 - 2, 840], [540 + 2, 480]]) {
      fireEvent.pointerDown(t.plot, ev(X(0, a), Y(0)));
      fireEvent.pointerMove(t.plot, ev(X(0, (a + b) / 2), Y(0)));
      fireEvent.pointerMove(t.plot, ev(X(0, b), Y(0)));
      fireEvent.pointerUp(t.plot, ev(X(0, b), Y(0)));
    }
    expect(t.probe.h.entries).toHaveLength(1);
    expect(t.container.querySelector('[data-ghost]')).toBeNull();
  });

  it('the keyboard on a locked rule says the lock’s sentence and writes nothing', () => {
    const t = lockedCanvas();
    fireEvent.keyDown(t.container.querySelector('[data-block][data-rule="r1"]') as HTMLElement, { key: 'ArrowRight', altKey: true });
    expect(t.container.querySelector('[data-refusal]')?.textContent).toBe(REFUSALS.LOCKED);
    expect(t.probe.h.entries).toHaveLength(1);
  });

  it('the task bar of a locked rule offers only «افتح الخصائص»', () => {
    const t = lockedCanvas(true);
    expect([...t.container.querySelectorAll<HTMLElement>('[data-taskbar] [data-action]')].map((b) => b.dataset.action)).toEqual(['PROPERTIES']);
  });

  it.each([
    ['a viewer without rules_edit', { canEdit: false }],
    ['a canvas given no door to edit through', { withEdit: false }],
  ])('%s gets no editing tool, no grip, no task bar, no menu, and none of the keys write', (_name, extra) => {
    const t = setup(CALM, extra);
    for (const id of ['move', 'cut', 'stamp']) expect(t.q(`[data-tool="${id}"]`)).toBeNull();
    t.tool('m');
    expect(t.q('[data-tool-rail] [aria-pressed="true"]')?.getAttribute('data-tool')).toBe('select');
    expect(t.qa('[data-grip]')).toHaveLength(0);
    t.click({ x: X(0, 720), y: Y(0) });
    expect(t.q('[data-taskbar]')).toBeNull();
    const ctx = fireEvent.contextMenu(t.plot, t.ev({ x: X(0, 720), y: Y(0) }));
    expect(ctx).toBe(true); // not prevented: the browser's own menu, ours is not drawn
    expect(t.q('[data-context-menu]')).toBeNull();
    const block = t.qa('[data-block]')[0];
    for (const e of [{ key: 'ArrowRight', altKey: true }, { key: 'Delete' }, { key: 'd', ctrlKey: true }]) fireEvent.keyDown(block, e);
    t.drag({ x: X(0, 720), y: Y(0) }, { x: X(0, 780), y: Y(0) });
    expect(steps(t.probe)).toBe(1);
  });
});

describe('keyboard equivalents — keys, not buttons', () => {
  it('Alt+→ moves a step in time, Alt+↓ hands the block to the next lane, Delete takes the seat off, Ctrl+D duplicates; nothing for them is drawn', () => {
    const t = setup();
    expect(t.q('[data-taskbar]')).toBeNull();
    const block = () => t.qa('[data-block]').find((b) => b.dataset.rule === 'r1' && b.dataset.lane === 'u2') as HTMLElement;
    fireEvent.keyDown(block(), { key: 'ArrowRight', altKey: true });
    expect(windowOf(ruleOf(t.probe, 'r1'))).toBe('09:30-13:30');
    fireEvent.keyDown(block(), { key: 'ArrowLeft', altKey: true, shiftKey: true });
    expect(windowOf(ruleOf(t.probe, 'r1'))).toBe('09:25-13:25');
    fireEvent.keyDown(block(), { key: 'ArrowDown', altKey: true });
    expect(usersOf(t.probe, 'r1')).toEqual(['u1', 'u3']);
    fireEvent.keyDown(t.qa('[data-block]').find((b) => b.dataset.rule === 'r1' && b.dataset.lane === 'u3') as HTMLElement, { key: 'Delete' });
    expect(usersOf(t.probe, 'r1')).toEqual(['u1']);
    fireEvent.keyDown(t.qa('[data-block]').find((b) => b.dataset.rule === 'r1') as HTMLElement, { key: 'd', ctrlKey: true });
    expect(ruleOf(t.probe, 'r1-2').nameAr).toBe('قاعدة r1 (نسخة)');
    expect(usersOf(t.probe, 'r1-2')).toEqual(['u1']);
    expect(t.container.textContent).not.toContain('كرّرها'); // no menu, no button
  });
});

describe('the contextual task bar and the block menu — only real actions', () => {
  const DAYS = docOf([rule('w1', {}, { from: '14:00', to: '16:00' }), rule('r1', {}, { from: '09:00', to: '13:00' })], [assign('w1', ['u3']), assign('r1', ['u1'])]);
  const withDays = docOf(
    DAYS.rules.map((r) => (r.id === 'w1' ? { ...r, when: { kind: 'SCHEDULE' as const, schedule: { kind: 'RECURRING' as const, weekdays: [1, 2], window: { from: '14:00', to: '16:00' } } } } : r)),
    DAYS.assignments,
  );

  it('selecting a block shows the bar next to it with just the actions that can work: a rule already on every day has no «انسخ لكل الأيام»', () => {
    const t = setup(withDays);
    t.click({ x: X(1, 900), y: Y(2) }); // w1, Monday
    const ids = t.qa('[data-taskbar] [data-action]').map((b) => b.dataset.action);
    expect(ids).toEqual(['ALL_DAYS', 'SWITCH_OFF', 'SWITCH_SEAT', 'PROPERTIES']);
    t.click({ x: X(0, 660), y: Y(0) }); // r1: every day already
    expect(t.qa('[data-taskbar] [data-action]').map((b) => b.dataset.action)).toEqual(['SWITCH_OFF', 'SWITCH_SEAT', 'PROPERTIES']);
  });

  it('«انسخ لكل الأيام» sets the weekdays to all, «طفّيها» switches it off, «بدّل البنت» asks which seat then swaps the assignment — each one undoable', () => {
    const t = setup(withDays);
    t.click({ x: X(1, 900), y: Y(2) });
    const before = doc(t.probe);
    fireEvent.click(t.q('[data-taskbar] [data-action="ALL_DAYS"]') as HTMLElement);
    expect(weekdaysOf(ruleOf(t.probe, 'w1'))).toEqual([]);
    roundTrip(t.probe, before, doc(t.probe));
    fireEvent.click(t.q('[data-taskbar] [data-action="SWITCH_SEAT"]') as HTMLElement);
    expect(t.qa('[data-seat-choice]').map((b) => b.textContent)).toEqual(['الموظفة رقم 1', 'الموظفة رقم 2', 'الموظفة رقم 4']);
    fireEvent.click(t.q('[data-seat-choice="3"]') as HTMLElement);
    expect(usersOf(t.probe, 'w1')).toEqual(['u4']);
    t.click({ x: X(0, 660), y: Y(0) });
    const mid = doc(t.probe);
    fireEvent.click(t.q('[data-taskbar] [data-action="SWITCH_OFF"]') as HTMLElement);
    expect(ruleOf(t.probe, 'r1').enabled).toBe(false);
    roundTrip(t.probe, mid, doc(t.probe));
  });

  it('«افتح الخصائص» selects the rule for the panels', () => {
    const t = setup(withDays);
    t.click({ x: X(1, 900), y: Y(2) });
    fireEvent.click(t.q('[data-taskbar] [data-action="PROPERTIES"]') as HTMLElement);
    expect(t.q('[data-selection-live]')?.textContent).toBe('اخترت: قاعدة w1');
    expect(steps(t.probe)).toBe(1);
  });

  it('right-click opens the menu on the block — كرّرها · انقلها ليوم… · طفّيها · شيلي التعيين · افتح بالخصائص — and Escape closes it', () => {
    const t = setup(withDays);
    expect(fireEvent.contextMenu(t.plot, t.ev({ x: X(1, 900), y: Y(2) }))).toBe(false);
    expect(t.qa('[data-context-menu] [role="menuitem"]').map((b) => b.dataset.action)).toEqual(['DUPLICATE', 'MOVE_DAY', 'SWITCH_OFF', 'UNASSIGN', 'PROPERTIES']);
    fireEvent.keyDown(t.q('[data-context-menu]') as HTMLElement, { key: 'Escape' });
    expect(t.q('[data-context-menu]')).toBeNull();
  });

  it('the menu’s «انقلها ليوم…» lists the other days and moves the block’s weekday; «كرّرها» and «شيلي التعيين» act at once', () => {
    const t = setup(withDays);
    fireEvent.contextMenu(t.plot, t.ev({ x: X(1, 900), y: Y(2) })); // w1 on Monday
    fireEvent.click(t.q('[data-context-menu] [data-action="MOVE_DAY"]') as HTMLElement);
    expect(t.qa('[data-day-choice]')).toHaveLength(6);
    const before = doc(t.probe);
    fireEvent.click(t.q('[data-day-choice="3"]') as HTMLElement); // Wednesday
    expect(weekdaysOf(ruleOf(t.probe, 'w1'))).toEqual([2, 3]);
    roundTrip(t.probe, before, doc(t.probe));
    fireEvent.contextMenu(t.plot, t.ev({ x: X(0, 660), y: Y(0) })); // r1 on u1 (u1 only)
    fireEvent.click(t.q('[data-context-menu] [data-action="DUPLICATE"]') as HTMLElement);
    expect(ruleOf(t.probe, 'r1-2').nameAr).toBe('قاعدة r1 (نسخة)');
    expect(usersOf(t.probe, 'r1-2')).toEqual(['u1']);
    fireEvent.contextMenu(t.plot, t.ev({ x: X(0, 660), y: Y(0) }));
    expect(t.qa('[data-context-menu] [role="menuitem"]').map((b) => b.dataset.action)).toContain('UNASSIGN');
  });
});

describe('the phone: «حوّل لـ…» instead of drag', () => {
  const phone = () => vi.stubGlobal('matchMedia', (q: string) => ({ matches: q === PHONE_QUERY, media: q, addEventListener: () => undefined, removeEventListener: () => undefined }));

  it('a row has «حوّل لـ…»; the sheet lists the other seats; a pick moves the assignment through the same door', () => {
    phone();
    const t = setup();
    expect(t.q('[data-plot]')).toBeNull();
    const before = doc(t.probe);
    fireEvent.click(t.q('[data-seat="u1"] [data-move-to="r1"]') as HTMLElement);
    expect(t.qa('[data-move-seat]').map((b) => b.dataset.moveSeat)).toEqual(['u2', 'u3', 'u4']);
    fireEvent.click(t.q('[data-move-seat="u4"]') as HTMLElement);
    expect(usersOf(t.probe, 'r1')).toEqual(['u4', 'u2']);
    expect(t.q('[data-move-sheet]')).toBeNull();
    roundTrip(t.probe, before, doc(t.probe));
  });

  it('a rule held through a role says so in one sentence; a locked rule and a read-only viewer get no button', () => {
    phone();
    const byRole = docOf([rule('b1', {})], [assign('b1', [], ['role-a'])]);
    const t = setup(byRole);
    fireEvent.click(t.q('[data-move-to="b1"]') as HTMLElement);
    fireEvent.click(t.q('[data-move-seat]') as HTMLElement);
    expect(t.q('[data-refusal]')?.textContent).toBe(REFUSALS.BY_ROLE);
    cleanup();
    expect(setup(CALM, { canEdit: false }).q('[data-move-to]')).toBeNull();
    cleanup();
    expect(setup(docOf([rule('k1', { locked: true })], [assign('k1', ['u1'])])).q('[data-move-to]')).toBeNull();
  });
});

describe('a finger lifts a block after it rests on it', () => {
  it('a touch that stays down is picked up and then drags; a touch that moves at once is not (it scrolls)', () => {
    vi.useFakeTimers();
    const t = setup();
    t.tool('m');
    const touch = { pointerType: 'touch' };
    fireEvent.pointerDown(t.plot, t.ev({ x: X(0, 720), y: Y(0) }, touch));
    act(() => void vi.advanceTimersByTime(400));
    fireEvent.pointerMove(t.plot, t.ev({ x: X(0, 780), y: Y(0) }, touch));
    fireEvent.pointerUp(t.plot, t.ev({ x: X(0, 780), y: Y(0) }, touch));
    expect(windowOf(ruleOf(t.probe, 'r1'))).toBe('10:00-14:00');
    fireEvent.pointerDown(t.plot, t.ev({ x: X(0, 720), y: Y(0) }, touch));
    fireEvent.pointerMove(t.plot, t.ev({ x: X(0, 840), y: Y(0) }, touch));
    act(() => void vi.advanceTimersByTime(400));
    fireEvent.pointerUp(t.plot, t.ev({ x: X(0, 840), y: Y(0) }, touch));
    expect(windowOf(ruleOf(t.probe, 'r1'))).toBe('10:00-14:00');
  });
});
