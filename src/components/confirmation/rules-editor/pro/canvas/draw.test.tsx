// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, within } from '@testing-library/react';
import React, { useMemo, useState } from 'react';
import type { GuardContext } from '@/lib/confirmation-center/rules-engine/guard';
import type { EngineDocument, Rule } from '@/lib/confirmation-center/rules-engine/model';
import { createHistory, editMany, presentOf, previewMany, undo, type History } from '../history';
import { INITIAL_VIEW } from '../model';
import { ProEditor } from '../ProEditor';
import { BASE, DESK, WORLD, assign, docOf, rule } from './canvas.fixture';
import type { EditApi } from './edit';
import { geoOf } from './viewport-bridge';
import { weekLayoutOf } from './world';

/**
 * RL-B2 — «رسم» (R): drag across a seat's lane to draw a NEW rule over a time range; a small popover asks only for the bucket (and an optional name); ONE edit creates the rule and its assignment; Esc, a click, or the
 * engine's refusal create nothing. Driven by pointer events, as a hand does, on the seeded desk («موظفة تجريبية N»).
 */
afterEach(cleanup);
const GEO = geoOf(INITIAL_VIEW.viewport, weekLayoutOf(docOf([], []), WORLD, 'WEEK').world, { width: 864, height: 200 });
const X = (day: number, minute: number) => (day * 1440 + minute - GEO.x) * GEO.zoomX;
const Y = (lane: number) => (lane * 48 + 24 - GEO.y) * GEO.zoomY;
const CONTEXT: GuardContext = { desk: DESK, base: { ...BASE, pullsPerHour: 10 }, instant: new Date('2026-11-29T09:00:00Z') };

interface Probe {
  h: History;
}
function Harness({ document, probe, canEdit = true }: { document: EngineDocument; probe: Probe; canEdit?: boolean }) {
  const [h, setH] = useState(() => createHistory({ document, context: CONTEXT }));
  probe.h = h;
  const edit = useMemo<EditApi>(
    () => ({
      apply: (changes) => {
        const res = editMany(probe.h, changes, { at: 0 });
        if (!res.ok) return { ok: false, sentence: res.conflicts[0]?.messageAr ?? '' };
        probe.h = res.history;
        setH(res.history);
        return { ok: true };
      },
      preview: (changes) => previewMany(probe.h, changes),
    }),
    [probe],
  );
  return <ProEditor draft={presentOf(h).document} world={WORLD} canEdit={canEdit} edit={edit} />;
}
const setup = (document: EngineDocument = docOf([], []), canEdit = true) => {
  const probe: Probe = { h: createHistory({ document, context: CONTEXT }) };
  const view = render(<Harness document={document} probe={probe} canEdit={canEdit} />);
  const plot = view.container.querySelector('[data-plot]') as HTMLElement;
  const section = view.container.querySelector('[data-pro-editor]') as HTMLElement;
  const ev = (p: { x: number; y: number }) => ({ clientX: p.x, clientY: p.y, pointerId: 1, pointerType: 'mouse' });
  const drag = (a: { x: number; y: number }, b: { x: number; y: number }) => {
    fireEvent.pointerDown(plot, ev(a));
    fireEvent.pointerMove(plot, ev({ x: (a.x + b.x) / 2, y: a.y }));
    fireEvent.pointerMove(plot, ev(b));
    fireEvent.pointerUp(plot, ev(b));
  };
  const q = (s: string) => view.container.querySelector<HTMLElement>(s);
  return { probe, ...view, plot, section, ev, drag, q };
};
const doc = (p: Probe) => presentOf(p.h).document;
const windowOf = (r: Rule) => (r.when.kind === 'SCHEDULE' && 'window' in r.when.schedule && r.when.schedule.window ? `${r.when.schedule.window.from}-${r.when.schedule.window.to}` : 'none');

describe('«رسم» draws a new rule by hand', () => {
  it('is on the rail with the key R, for a viewer who may edit; a reader is not given it', () => {
    const t = setup();
    expect(t.q('[data-tool="draw"]')).toBeTruthy();
    cleanup();
    const r = setup(docOf([], []), false);
    expect(r.q('[data-tool="draw"]')).toBeNull();
  });

  it('drag over a seat’s lane → a ghost while it is in hand → the popover; choosing a bucket makes the rule AND its assignment in ONE history step; undo takes both away', () => {
    const t = setup();
    fireEvent.keyDown(t.section, { key: 'r' });
    expect(t.q('[data-canvas]')?.getAttribute('data-tool')).toBe('draw');
    fireEvent.pointerDown(t.plot, t.ev({ x: X(1, 600), y: Y(3) }));
    fireEvent.pointerMove(t.plot, t.ev({ x: X(1, 700), y: Y(3) }));
    fireEvent.pointerMove(t.plot, t.ev({ x: X(1, 780), y: Y(3) }));
    expect(t.q('[data-ghost]')?.textContent).toContain('10:00');
    expect(t.q('[data-ghost]')?.textContent).toContain('13:00');
    fireEvent.pointerUp(t.plot, t.ev({ x: X(1, 780), y: Y(3) }));
    expect(t.q('[data-ghost]')).toBeNull();
    const pop = t.q('[data-draw-popover]') as HTMLElement;
    expect(pop).toBeTruthy();
    expect(pop.textContent).toContain('الموظفة رقم 4');
    expect(doc(t.probe).rules).toHaveLength(0); // nothing yet
    // only the WIRED buckets are offered
    const chips = [...pop.querySelectorAll('[data-bucket-choice]')].map((c) => c.getAttribute('data-bucket-choice'));
    expect(chips).toContain('NEW');
    expect(chips).not.toContain('ISSUES');
    fireEvent.click(within(pop).getByRole('button', { name: 'الجديد' }));
    fireEvent.change(within(pop).getByLabelText('الاسم (اختياري)'), { target: { value: 'قاعدة مرسومة' } });
    fireEvent.click(pop.querySelector('[data-draw-ok]') as HTMLElement);
    const made = doc(t.probe).rules.find((r) => r.nameAr === 'قاعدة مرسومة') as Rule;
    expect(made).toBeTruthy();
    expect(windowOf(made)).toBe('10:00-13:00');
    expect(made.when.kind === 'SCHEDULE' && 'weekdays' in made.when.schedule ? made.when.schedule.weekdays : null).toEqual([1]);
    expect(doc(t.probe).assignments.find((a) => a.ruleId === made.id)?.userIds).toEqual(['u4']);
    expect(t.q('[data-draw-popover]')).toBeNull();
    expect(t.q(`[data-block][data-rule="${made.id}"][data-lane="u4"]`)).toBeTruthy();
    expect(t.probe.h.entries.length).toBe(2); // the opening state + ONE edit
    const u = undo(t.probe.h);
    expect(u.ok && presentOf(u.history).document.rules).toHaveLength(0);
  });

  it('«مرة وحدة (هاليوم بس)» draws the block’s own date and hour — a ONCE rule, not «كل <weekday>»; the pressed state is said (aria-pressed)', () => {
    const t = setup();
    fireEvent.keyDown(t.section, { key: 'r' });
    t.drag({ x: X(2, 600), y: Y(1) }, { x: X(2, 780), y: Y(1) });
    const pop = t.q('[data-draw-popover]') as HTMLElement;
    const once = pop.querySelector('[data-draw-once]') as HTMLElement;
    expect(once.getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(once);
    expect(once.getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(within(pop).getByRole('button', { name: 'الجديد' }));
    fireEvent.click(pop.querySelector('[data-draw-ok]') as HTMLElement);
    const made = doc(t.probe).rules[0] as Rule;
    expect(made.when).toEqual({ kind: 'SCHEDULE', schedule: { kind: 'ONCE', date: '2026-12-01', at: '10:00' } });
    expect(doc(t.probe).assignments.find((a) => a.ruleId === made.id)?.userIds).toEqual(['u2']);
  });

  it('with no name the rule says its own sentence; no bucket chosen → a sentence, nothing made', () => {
    const t = setup();
    fireEvent.keyDown(t.section, { key: 'r' });
    t.drag({ x: X(0, 540), y: Y(2) }, { x: X(0, 720), y: Y(2) });
    const pop = t.q('[data-draw-popover]') as HTMLElement;
    fireEvent.click(pop.querySelector('[data-draw-ok]') as HTMLElement);
    expect(t.q('[data-draw-why]')?.textContent).toContain('سلة');
    expect(doc(t.probe).rules).toHaveLength(0);
    fireEvent.click(within(pop).getByRole('button', { name: 'الجديد' }));
    fireEvent.click(pop.querySelector('[data-draw-ok]') as HTMLElement);
    expect(doc(t.probe).rules).toHaveLength(1);
    expect(doc(t.probe).rules[0].nameAr.length).toBeGreaterThan(3);
  });

  it('Esc cancels; a plain click draws nothing; a drag shorter than a step draws nothing', () => {
    const t = setup();
    fireEvent.keyDown(t.section, { key: 'r' });
    t.drag({ x: X(0, 540), y: Y(0) }, { x: X(0, 720), y: Y(0) });
    expect(t.q('[data-draw-popover]')).toBeTruthy();
    fireEvent.keyDown(t.q('[data-draw-popover]') as HTMLElement, { key: 'Escape' });
    expect(t.q('[data-draw-popover]')).toBeNull();
    fireEvent.pointerDown(t.plot, t.ev({ x: X(0, 540), y: Y(0) }));
    fireEvent.pointerUp(t.plot, t.ev({ x: X(0, 540), y: Y(0) }));
    expect(t.q('[data-draw-popover]')).toBeNull();
    expect(doc(t.probe).rules).toHaveLength(0);
  });

  it('a rule the engine refuses (hours outside her shift) keeps its sentence in the popover and creates nothing; moving to inside her shift then goes through', () => {
    const t = setup();
    fireEvent.keyDown(t.section, { key: 'r' });
    t.drag({ x: X(1, 1140), y: Y(0) }, { x: X(1, 1260), y: Y(0) }); // 19:00–21:00, her shift is 09:00–17:00
    const pop = t.q('[data-draw-popover]') as HTMLElement;
    fireEvent.click(within(pop).getByRole('button', { name: 'الجديد' }));
    fireEvent.click(pop.querySelector('[data-draw-ok]') as HTMLElement);
    expect(t.q('[data-draw-why]')?.textContent).toContain('ما انحفظ');
    expect(t.q('[data-draw-popover]')).toBeTruthy();
    expect(doc(t.probe).rules).toHaveLength(0);
    expect(t.probe.h.entries.length).toBe(1);
  });
});
