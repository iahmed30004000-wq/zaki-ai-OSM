// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, waitFor } from '@testing-library/react';
import React from 'react';
import type { EngineDocument } from '@/lib/confirmation-center/rules-engine/model';
import { templateOffers } from '../../simple/model';
import { fakeDoor, freshFake, type FakeState } from '../../simple/state/engine.fixture';
import { DESK, EMPTY_DOC } from '../../simple/model/world.fixture';
import { rosterOf } from '../../simple/library/roster';
import type { EngineEditor } from '../../simple/state';
import type { CanvasWorld } from '../canvas/world';
import { geoOf } from '../canvas/viewport-bridge';
import { weekLayoutOf } from '../canvas/world';
import { INITIAL_VIEW } from '../model';

/**
 * RL-B1 — LIBRARY → CANVAS. Both sides of the one drag are driven: the library's dnd-kit handlers (a jsdom has no layout, so the drag is fed through the very props `DndContext` is given) and the canvas's own
 * plot. The canvas answers through the editor's doors, so a refused drop is the engine's one sentence, the lane goes red while the rule is over it, and nothing reaches the door before «احفظ».
 */
let fake: FakeState;
let tap: EngineEditor;
let dnd: Record<string, (e: unknown) => void> = {};
const roster = rosterOf([], []);
vi.mock('@/lib/api-client', () => ({ apiJson: (url: string, init?: { method?: string; body?: string }) => fakeDoor(fake)(url, init) }));
vi.mock('../../simple/state/context', async () => {
  const w = await import('../../simple/model/world.fixture');
  return { clientContext: () => ({ desk: w.DESK, base: w.BASE, instant: w.INSTANT }) };
});
vi.mock('../../simple/library/roster', async (original) => ({ ...(await original<typeof import('../../simple/library/roster')>()), useRoster: () => roster }));
vi.mock('@dnd-kit/core', async (original) => {
  const real = await original<typeof import('@dnd-kit/core')>();
  return {
    ...real,
    DndContext: (props: React.ComponentProps<typeof real.DndContext>) => {
      dnd = { start: props.onDragStart as never, move: props.onDragMove as never, over: props.onDragOver as never, end: props.onDragEnd as never, cancel: props.onDragCancel as never };
      return <real.DndContext {...props} />;
    },
  };
});

import { RuleLibrary } from '../../simple/library/RuleLibrary';
import { useEngineEditor } from '../../simple/state';
import { ProEditor } from '../ProEditor';
import { DropBridgeProvider } from './bridge';

const WORLD: CanvasWorld = {
  seats: DESK.agents.map((a) => ({ ...a })),
  base: { buckets: ['NEW', 'NO_ANSWER_DUE', 'RETURNS'], filters: {}, caps: {}, stack: {} },
  startDate: '2026-11-29',
  timezone: 'UTC',
};
const rule = (id: string, from: string, to: string, over: Partial<EngineDocument['rules'][number]> = {}) => ({
  id,
  nameAr: `قاعدة ${id}`,
  enabled: true,
  locked: false,
  blend: 'REPLACE' as const,
  when: { kind: 'SCHEDULE' as const, schedule: { kind: 'RECURRING' as const, weekdays: [], window: { from, to } } },
  filters: null,
  then: [{ action: 'PULL' as const, buckets: ['NEW' as const] }],
  limits: {},
  end: null,
  oneOff: false,
  ...over,
});
const docOf = (rules: EngineDocument['rules'], assign: Record<string, string[]> = {}): EngineDocument => ({
  ...EMPTY_DOC,
  rules,
  assignments: Object.entries(assign).map(([ruleId, userIds]) => ({ id: `as-${ruleId}`, ruleId, userIds, roleIds: [] })),
});

function Harness() {
  const editor = useEngineEditor();
  React.useEffect(() => {
    tap = editor;
  });
  if (editor.load.status !== 'ready' || !editor.draft) return null;
  return (
    <DropBridgeProvider>
      <RuleLibrary editor={editor} />
      <ProEditor draft={editor.draft} world={WORLD} conflicts={editor.conflicts} canEdit edit={{ apply: editor.applyMany, preview: editor.preview }} />
    </DropBridgeProvider>
  );
}
const mount = async (document: EngineDocument) => {
  fake = freshFake({ document });
  const utils = render(<Harness />);
  await waitFor(() => expect(tap?.load.status).toBe('ready'));
  return utils;
};
afterEach(cleanup);

const GEO = () => geoOf(INITIAL_VIEW.viewport, weekLayoutOf(EMPTY_DOC, WORLD, 'WEEK').world, { width: 864, height: 200 });
const X = (day: number, minute: number) => (day * 1440 + minute - GEO().x) * GEO().zoomX;
const Y = (lane: number) => (lane * 48 + 24 - GEO().y) * GEO().zoomY;
const grab = (payload: unknown, label = 'قاعدة') => ({ active: { data: { current: { canvas: payload, label } } } });
const at = (day: number, minute: number, lane: number) => ({ activatorEvent: { clientX: X(day, minute), clientY: Y(lane) }, delta: { x: 0, y: 0 } });
const usersOf = (id: string) => tap.draft?.assignments.find((a) => a.ruleId === id)?.userIds ?? [];
const laneRow = (i: number) => document.querySelectorAll('[data-lane-row]')[i] as HTMLElement;
const live = () => document.querySelector('[data-library-live]')?.textContent ?? '';

describe('a saved rule dropped on a seat’s row', () => {
  it('assigns it there through the editor’s door; the row is lit while it is over it; nothing is saved to the door', async () => {
    await mount(docOf([rule('r1', '10:00', '12:00')]));
    expect(document.querySelectorAll('[data-rule-grip^="grip:"]')).toHaveLength(1);
    const payload = { kind: 'RULE', ruleId: 'r1' };
    act(() => dnd.start(grab(payload)));
    act(() => dnd.move({ ...grab(payload), ...at(1, 660, 1) }));
    expect(laneRow(1).getAttribute('data-drop')).toBe('OK');
    expect(laneRow(0).getAttribute('data-drop')).toBeNull();
    act(() => dnd.end({ ...grab(payload), ...at(1, 660, 1) }));
    expect(usersOf('r1')).toEqual(['a2']);
    expect(laneRow(1).getAttribute('data-drop')).toBeNull();
    expect(tap.dirty).toBe(true);
    expect(document.querySelector('[data-block][data-rule="r1"][data-lane="a2"]')).toBeTruthy();
    expect(live()).toContain('انحطّت');
    expect(fake.calls.filter((c) => c.method === 'PUT')).toEqual([]);
  });

  it('a second drop on the same seat says so and changes nothing', async () => {
    await mount(docOf([rule('r1', '10:00', '12:00')], { r1: ['a1'] }));
    const payload = { kind: 'RULE', ruleId: 'r1' };
    act(() => dnd.start(grab(payload)));
    act(() => dnd.end({ ...grab(payload), ...at(0, 660, 0) }));
    expect(usersOf('r1')).toEqual(['a1']);
    expect(document.querySelector('[data-refusal]')?.textContent).toContain('معيّنة');
  });

  it('the engine refuses a clash: the row goes red WHILE it is over it, the sentence is the engine’s, nothing is created, and the drag is put back', async () => {
    const oneOff = { oneOff: true, end: { count: 30 } };
    await mount(docOf([rule('o1', '10:00', '12:00', oneOff), rule('o2', '11:00', '14:00', oneOff)], { o1: ['a1'] }));
    const payload = { kind: 'RULE', ruleId: 'o2' };
    const before = JSON.stringify(tap.draft);
    act(() => dnd.start(grab(payload)));
    act(() => dnd.move({ ...grab(payload), ...at(0, 660, 0) }));
    expect(laneRow(0).getAttribute('data-drop')).toBe('REFUSED');
    expect(document.querySelector('[data-ghost-why]')?.textContent).toBeTruthy();
    const why = document.querySelector('[data-ghost-why]')?.textContent;
    act(() => dnd.end({ ...grab(payload), ...at(0, 660, 0) }));
    expect(JSON.stringify(tap.draft)).toBe(before);
    expect(document.querySelector('[data-refusal]')?.textContent).toBe(why);
    expect(live()).toContain('ما انحفظ');
    expect(laneRow(0).getAttribute('data-drop')).toBeNull();
  });

  it('a drop outside the plot, or a cancel, does nothing', async () => {
    await mount(docOf([rule('r1', '10:00', '12:00')]));
    const payload = { kind: 'RULE', ruleId: 'r1' };
    act(() => dnd.start(grab(payload)));
    act(() => dnd.end({ ...grab(payload), activatorEvent: { clientX: -50, clientY: -50 }, delta: { x: 0, y: 0 } }));
    expect(usersOf('r1')).toEqual([]);
    act(() => dnd.start(grab(payload)));
    act(() => dnd.move({ ...grab(payload), ...at(1, 660, 1) }));
    act(() => dnd.cancel({}));
    expect(laneRow(1).getAttribute('data-drop')).toBeNull();
    expect(usersOf('r1')).toEqual([]);
  });
});

describe('a template dropped at a time', () => {
  it('is made there: its window is the dropped time (snapped) and its own length, on that weekday, for that seat', async () => {
    await mount(docOf([]));
    const offer = templateOffers({ id: 'tpl-x' }).find((o) => o.key === 'NEXT_WEEK_ROLE_WINBACK') ?? templateOffers({ id: 'tpl-x' })[0];
    const payload = { kind: 'TEMPLATE', rule: offer.rule };
    act(() => dnd.start(grab(payload, offer.titleAr)));
    act(() => dnd.end({ ...grab(payload, offer.titleAr), ...at(2, 845, 2) }));
    const made = tap.draft!.rules.find((r) => r.id === 'tpl-x');
    expect(made).toBeTruthy();
    expect(usersOf('tpl-x')).toEqual(['a3']);
    const s = made!.when.kind === 'SCHEDULE' ? made!.when.schedule : null;
    // «الأسبوع الجاي» is a real date range (next Sunday to Saturday from the canvas's first day, a Sunday), not the engine's relative form, which has no date to count from
    expect(s).toMatchObject({ kind: 'RANGE', from: '2026-12-06', to: '2026-12-12' });
    expect(s && s.kind !== 'ONCE' ? s.window?.from : null).toBe('14:00'); // 845 → 14:00 on the 30-minute grid
    expect(s && s.kind !== 'ONCE' ? s.window?.to : null).toBe('16:00'); // its own length (two hours)
    expect(tap.dirty).toBe(true);
  });
});

describe('a template with no hours of its own', () => {
  it('stays all-day: the drop only says whose it is', async () => {
    await mount(docOf([]));
    const offer = templateOffers({ id: 'tpl-y' }).find((o) => o.key === 'NIGHT_FIRST') as ReturnType<typeof templateOffers>[number];
    const payload = { kind: 'TEMPLATE', rule: offer.rule };
    act(() => dnd.start(grab(payload, offer.titleAr)));
    act(() => dnd.end({ ...grab(payload, offer.titleAr), ...at(2, 845, 1) }));
    expect(tap.draft!.rules.find((r) => r.id === 'tpl-y')?.when).toEqual(offer.rule.when);
    expect(usersOf('tpl-y')).toEqual(['a2']);
  });
});

describe('the templates stay on offer', () => {
  it('under the cards, in a fold «قوالب جاهزة», each with its grip — not only while the library is empty', async () => {
    await mount(docOf([rule('r1', '10:00', '12:00')]));
    const fold = document.querySelector('[data-templates-more]') as HTMLElement;
    expect(fold).toBeTruthy();
    expect(fold.querySelectorAll('[data-rule-grip^="tpl:"]').length).toBe(templateOffers({ id: 'x' }).length);
  });
});

describe('the keyboard alternative: Enter picks the rule up, the arrows choose the seat, Enter drops, Esc puts it back', () => {
  it('picks r1, walks down to the second seat and drops it there', async () => {
    await mount(docOf([rule('r1', '10:00', '12:00')]));
    const grip = document.querySelector('[data-rule-grip^="grip:"]') as HTMLElement;
    fireEvent.keyDown(grip, { key: 'Enter' });
    expect(laneRow(0).getAttribute('data-drop')).toBe('OK');
    expect(live()).toContain('الموظفة رقم 1');
    fireEvent.keyDown(grip, { key: 'ArrowDown' });
    expect(laneRow(1).getAttribute('data-drop')).toBe('OK');
    fireEvent.keyDown(grip, { key: 'Enter' });
    expect(usersOf('r1')).toEqual(['a2']);
    expect(laneRow(1).getAttribute('data-drop')).toBeNull();
  });

  it('Esc puts it back: nothing is assigned', async () => {
    await mount(docOf([rule('r1', '10:00', '12:00')]));
    const grip = document.querySelector('[data-rule-grip^="grip:"]') as HTMLElement;
    fireEvent.keyDown(grip, { key: 'Enter' });
    fireEvent.keyDown(grip, { key: 'Escape' });
    expect(usersOf('r1')).toEqual([]);
    expect(document.querySelector('[data-drop]')).toBeNull();
  });
});

describe('outside the pro editor', () => {
  it('the library draws no grip (the simple editor is unchanged)', async () => {
    fake = freshFake({ document: docOf([rule('r1', '10:00', '12:00')]) });
    function Plain() {
      const editor = useEngineEditor();
      React.useEffect(() => {
        tap = editor;
      });
      return editor.load.status === 'ready' ? <RuleLibrary editor={editor} /> : null;
    }
    render(<Plain />);
    await waitFor(() => expect(tap?.load.status).toBe('ready'));
    expect(document.querySelector('[data-rule-grip]')).toBeNull();
  });
});
