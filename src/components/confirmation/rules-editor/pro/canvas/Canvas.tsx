'use client';

import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { RiAlertLine } from '@remixicon/react';
import type { EngineConflict } from '@/lib/confirmation-center/rules-engine/conflicts';
import { documentMoves } from '@/lib/confirmation-center/rules-engine/move-chains';
import type { Rule } from '@/lib/confirmation-center/rules-engine/model';
import { DAY_MINUTES, LANE_HEIGHT, rectToScreen, visibleWorld, zoomAt, type Rect, type Viewport as GeoViewport } from '../geometry';
import type { ViewAction, ViewState } from '../model';
import type { RailToolId } from '../rail/tools';
import type { EngineChange } from '@/lib/confirmation-center/rules-engine/guard';
import type { EngineDocument } from '@/lib/confirmation-center/rules-engine/model';
import { BlockContextMenu } from '../context-menu/BlockContextMenu';
import { ContextualTaskBar } from '../taskbar/ContextualTaskBar';
import { DrawPopover } from '../taskbar/DrawPopover';
import { ruleOfSentence } from '../../simple/model';
import { freshRuleId } from '../../simple/library/ops';
import type { BucketKey } from '@/lib/confirmation-center/rules-engine/registry';
import { dayChoiceLabel, dayChoices, menuActions, seatChoiceLabel, seatChoices, taskBarActions, type ActionDef } from '../taskbar/actions';
import { useDropBridge, type CanvasDropTarget, type DropAt, type DropPayload } from '../drop';
import { DROP_REFUSALS, dropGhost, dropTargetAt, dropTargetOnLane, planDrop } from './drop';
import { FINE_STEP, STEP, hhmm, planOp, type EditApi, type EditCtx, type EditOp } from './edit';
import { editIntent, keyResult, readingOrder } from './keyboard';
import { Pressable } from './Pressable';
import { IDLE, blockAt, clickActions, moveCursor, pinchFactor, reduceGesture, wheelViewport, type DragView, type Gesture, type PointerEv } from './pointer';
import { rulerOf } from './ruler';
import { BUCKET_AR, CANVAS_LABEL_AR, LIBRARY_HINT_AR, NO_SEATS_AR, OFF_AR, OFF_RULES_AR, ONE_OFF_AR, blockLabel, dayText, seatLabel, selectionText, spanText, weekdayOfDate } from './text';
import { geoOf, modelOf } from './viewport-bridge';
import { bucketOf, cullWeek, marksOf, worstOf, type Block, type WeekLayout } from './world';

/** The plot's margins: the lane names on one side, the hour ruler on top. */
export const GUTTER = 96;
export const RULER = 40;
const MIN_PLOT_HEIGHT = 160;
const MAX_PLOT_HEIGHT = 520;
const FALLBACK_WIDTH = 960;

export interface CanvasProps {
  week: WeekLayout;
  rules: ReadonlyMap<string, Rule>;
  view: ViewState;
  dispatch: (action: ViewAction) => void;
  tool: RailToolId;
  conflicts: readonly EngineConflict[];
  canEdit: boolean;
  /** `seat id → name`, passed ONLY when the viewer holds `users.view`; otherwise the lane says «الموظفة رقم N». */
  names?: Readonly<Record<string, string>>;
  /** The draft the blocks are laid out from, and the editor's two doors (`applyMany` / `preview`). Without `edit` (or without `canEdit`) nothing on the canvas edits. */
  draft?: EngineDocument;
  edit?: EditApi;
  /** Told the measured plot (width and height in px) whenever it changes: the minimap draws the rectangle of exactly this view. */
  onPlot?: (plot: { width: number; height: number }) => void;
}

/** How long a finger must stay down on a block to pick it up (ms), and how long a refusal stays on the screen. */
export const LIFT_MS = 350;
const REFUSAL_MS = 5000;

/** The weekly timeline's drawn size: the measured width, and a height that fits the lanes (within limits). */
export const plotHeightOf = (week: WeekLayout): number => Math.min(MAX_PLOT_HEIGHT, Math.max(MIN_PLOT_HEIGHT, week.world.h + 8));

/** The canvas's own measured box (a ResizeObserver, no fixed pixel world): the root's width and the body's height. Both are 0-safe: a width under 1 keeps the last one. */
function useSize(root: React.RefObject<HTMLElement | null>, body: React.RefObject<HTMLElement | null>): { width: number; height: number } {
  const [size, setSize] = useState({ width: FALLBACK_WIDTH, height: 0 });
  useEffect(() => {
    const el = root.current;
    if (!el) return;
    const read = () => {
      const w = el.getBoundingClientRect().width;
      const h = body.current?.clientHeight ?? 0;
      setSize((s) => (w > 0 && (Math.abs(s.width - w) >= 0.5 || s.height !== h) ? { width: w, height: h } : s));
    };
    read();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(read);
    ro.observe(el);
    if (body.current) ro.observe(body.current);
    return () => ro.disconnect();
  }, [root, body]);
  return size;
}

export function Canvas({ week, rules, view, dispatch, tool, conflicts, canEdit, names, draft, edit, onPlot }: CanvasProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const plotRef = useRef<HTMLDivElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const size = useSize(rootRef, bodyRef);
  // The plot takes the body's measured height (the stage gives the canvas the remaining height); without one (a bare mount) it is as tall as its lanes.
  const plot = useMemo(() => ({ width: Math.max(120, size.width - GUTTER), height: Math.max(MIN_PLOT_HEIGHT, size.height || plotHeightOf(week)) }), [size, week]);
  useEffect(() => onPlot?.(plot), [plot, onPlot]);
  const geo = useMemo(() => geoOf(view.viewport, week.world, plot), [view.viewport, week.world, plot]);
  const marks = useMemo(() => marksOf(conflicts, week), [conflicts, week]);
  const visible = useMemo(() => cullWeek(week, visibleWorld(geo)).sort((a, b) => a.z - b.z || a.lane - b.lane || a.x - b.x), [week, geo]);
  const selectedRules = useMemo(() => new Set(view.selection.flatMap((i) => (i.kind === 'RULE' ? [i.id] : []))), [view.selection]);

  const [focusKey, setFocusKey] = useState<string | null>(null);
  const [hoverKey, setHoverKey] = useState<string | null>(null);
  const [focusOn, setFocusOn] = useState(false);
  const [marquee, setMarquee] = useState<Rect | null>(null);
  const [gestureDrag, setDrag] = useState<DragView | null>(null);
  const [dropView, setDropView] = useState<DragView | null>(null);
  const drag = gestureDrag ?? dropView;
  const [refusal, setRefusal] = useState<string | null>(null);
  const [cursor, setCursor] = useState<string | null>(null);
  const [drawn, setDrawn] = useState<{ lane: number; day: number; from: number; to: number } | null>(null);
  const [menu, setMenu] = useState<{ x: number; y: number; block: Block } | null>(null);
  const gesture = useRef<Gesture>(IDLE);
  /** The hand taken for one gesture: a middle-button press, or a press while Space is held. It ends with the gesture, and the tool in hand is untouched. */
  const override = useRef<RailToolId | null>(null);
  const spaceHeld = useRef(false);
  const lift = useRef<ReturnType<typeof setTimeout> | null>(null);
  const askLater = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastPoint = useRef({ x: 0, y: 0 });
  const refocus = useRef<{ ruleId: string; lane: number } | null>(null);
  const editing = canEdit && !!edit && !!draft;
  // One verdict per distinct set of changes on this draft: a drag asks the engine only when the snapped target moves.
  const verdicts = useRef<{ draft: EngineDocument | undefined; byChanges: Map<string, string | null> }>({ draft, byChanges: new Map() });
  const judge = useCallback(
    (changes: readonly EngineChange[]): string | null => {
      if (verdicts.current.draft !== draft) verdicts.current = { draft, byChanges: new Map() };
      const k = JSON.stringify(changes);
      const known = verdicts.current.byChanges;
      if (!known.has(k)) known.set(k, edit ? edit.preview(changes) : null);
      return known.get(k) ?? null;
    },
    [edit, draft],
  );
  const peek = useCallback((changes: readonly EngineChange[]): string | null | undefined => (verdicts.current.draft === draft ? verdicts.current.byChanges.get(JSON.stringify(changes)) : undefined), [draft]);
  const editCtx = useMemo<EditCtx | null>(() => (editing && draft ? { rules, document: draft, week } : null), [editing, draft, rules, week]);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const pointerEdit = useMemo(() => (editing && draft ? { rules, document: draft, judge, peek } : undefined), [editing, draft, rules, judge, peek]);
  const latest = useRef({ week, geo, plot, tool, selection: view.selection, canEdit, edit: pointerEdit });
  useLayoutEffect(() => {
    latest.current = { week, geo, plot, tool, selection: view.selection, canEdit, edit: pointerEdit };
  });
  const blockEls = useRef(new Map<string, HTMLDivElement>());

  const commit = useCallback(
    (vp: GeoViewport) => dispatch({ type: 'SET_VIEWPORT', viewport: modelOf(vp, latest.current.week.world, latest.current.plot) }),
    [dispatch],
  );

  const local = (e: { clientX: number; clientY: number }): { x: number; y: number } => {
    const r = plotRef.current?.getBoundingClientRect();
    return { x: e.clientX - (r?.left ?? 0), y: e.clientY - (r?.top ?? 0) };
  };

  const clearLift = () => {
    if (lift.current) clearTimeout(lift.current);
    lift.current = null;
  };
  const runEdit = useCallback(
    (changes: readonly EngineChange[]) => {
      const res = edit?.apply(changes);
      if (res && !res.ok) setRefusal(res.sentence);
      return res?.ok ?? false;
    },
    [edit],
  );
  // THE DROP BRIDGE: the dock's library drags a rule over this canvas; the canvas answers through the editor's own doors (`preview` / `applyMany`), exactly like any other edit.
  const bridge = useDropBridge();
  const dropApi = useRef<CanvasDropTarget | null>(null);
  const pointOnPlot = (at: Extract<DropAt, { kind: 'POINT' }>) => local({ clientX: at.x, clientY: at.y });
  useLayoutEffect(() => {
    const targetOf = (at: DropAt) => {
      const cur = latest.current;
      return at.kind === 'LANE' ? dropTargetOnLane(cur.week, cur.geo, at.lane) : dropTargetAt(cur.week, cur.geo, cur.plot, pointOnPlot(at));
    };
    dropApi.current = {
      hover: (payload: DropPayload, at: DropAt) => {
        const t = targetOf(at);
        if (!t || !editCtx) return (setDropView(null), null);
        const plan = planDrop(editCtx, payload, t);
        const refused = plan.ok ? (plan.changes.length === 0 ? null : (edit?.preview(plan.changes) ?? null)) : plan.sentence;
        const g = dropGhost(editCtx, payload, t, latest.current.geo);
        setDropView({ ghost: g.ghost, line: g.ghost.x, label: g.label, refused, pending: null, copy: false, lane: t.lane, day: t.day });
        return refused;
      },
      drop: (payload: DropPayload, at: DropAt) => {
        setDropView(null);
        const t = targetOf(at);
        if (!t || !editCtx) return { ok: false, sentence: DROP_REFUSALS.OUTSIDE };
        const plan = planDrop(editCtx, payload, t);
        if (!plan.ok) return (setRefusal(plan.sentence), { ok: false, sentence: plan.sentence });
        const said = edit?.preview(plan.changes) ?? null;
        if (said) return (setRefusal(said), { ok: false, sentence: said });
        const res = edit?.apply(plan.changes);
        if (!res || !res.ok) return { ok: false, sentence: res && !res.ok ? res.sentence : DROP_REFUSALS.OUTSIDE };
        setRefusal(null);
        const lane = editCtx.week.lanes[t.lane];
        return { ok: true, said: `${payload.kind === 'RULE' ? (editCtx.rules.get(payload.ruleId)?.nameAr ?? '') : payload.rule.nameAr} — ${seatLabel(lane.seatId, lane.seatNo, names)}` };
      },
      clear: () => setDropView(null),
      lanes: () => week.lanes.length,
      laneLabel: (lane) => (week.lanes[lane] ? seatLabel(week.lanes[lane].seatId, week.lanes[lane].seatNo, names) : ''),
    };
  });
  useEffect(() => {
    if (!bridge) return;
    bridge.register({
      hover: (p, a) => dropApi.current?.hover(p, a) ?? null,
      drop: (p, a) => dropApi.current?.drop(p, a) ?? { ok: false, sentence: DROP_REFUSALS.OUTSIDE },
      clear: () => dropApi.current?.clear(),
      lanes: () => dropApi.current?.lanes() ?? 0,
      laneLabel: (l) => dropApi.current?.laneLabel(l) ?? '',
    });
    return () => bridge.register(null);
  }, [bridge]);

  const step = (ev: PointerEv) => {
    const cur = latest.current;
    const res = reduceGesture(override.current ?? cur.tool, gesture.current, ev, { week: cur.week, geo: cur.geo, selection: cur.selection, canEdit: cur.canEdit, edit: cur.edit });
    gesture.current = res.gesture;
    for (const a of res.actions) dispatch(a);
    if (res.viewport) commit(res.viewport);
    setMarquee(res.marquee ?? null);
    setDrag(res.drag ?? null);
    if (res.refusal) setRefusal(res.refusal);
    else if (ev.type === 'down') setRefusal(null);
    if (res.draw) setDrawn(res.draw);
    else if (ev.type === 'down') setDrawn(null);
    if (res.commit) runEdit(res.commit);
    if (res.gesture.kind !== 'PRESS') clearLift();
    // A frame never waits for the engine: the ghost is drawn at once, and the verdict on a new target comes right after it.
    if (askLater.current) clearTimeout(askLater.current);
    askLater.current = null;
    const pending = res.drag?.pending;
    if (pending) {
      askLater.current = setTimeout(() => {
        askLater.current = null;
        cur.edit?.judge(pending);
        if (gesture.current.kind === 'DRAG') step({ ...ev, type: 'move' });
      }, 0);
    }
  };
  const run = (type: PointerEv['type'], e: React.PointerEvent) => {
    const p = local(e);
    lastPoint.current = p;
    const touch = e.pointerType === 'touch';
    step({ type, p, shift: e.shiftKey, alt: e.altKey, touch });
    if (type === 'down' && touch && gesture.current.kind === 'PRESS') lift.current = setTimeout(() => step({ type: 'lift', p: lastPoint.current, shift: false, alt: false, touch: true }), LIFT_MS);
  };
  const abort = () => {
    clearLift();
    gesture.current = IDLE;
    setDrag(null);
    setMarquee(null);
  };
  useEffect(
    () => () => {
      clearLift();
      if (askLater.current) clearTimeout(askLater.current);
    },
    [],
  );
  useEffect(() => {
    if (!refusal) return;
    const t = setTimeout(() => setRefusal(null), REFUSAL_MS);
    return () => clearTimeout(t);
  }, [refusal]);

  const onPointerDown = (e: React.PointerEvent) => {
    override.current = e.button === 1 || (e.button === 0 && spaceHeld.current) ? 'hand' : null;
    if (e.button === 1) e.preventDefault();
    pointers.current.set(e.pointerId, local(e));
    if (pointers.current.size > 1) {
      gesture.current = IDLE;
      setMarquee(null);
      return;
    }
    plotRef.current?.setPointerCapture?.(e.pointerId);
    run('down', e);
  };
  const onPointerMove = (e: React.PointerEvent) => {
    const here = local(e);
    if (pointers.current.has(e.pointerId)) {
      const before = [...pointers.current.values()];
      pointers.current.set(e.pointerId, here);
      if (pointers.current.size === 2 && before.length === 2) {
        const now = [...pointers.current.values()];
        const f = pinchFactor(Math.hypot(before[0].x - before[1].x, before[0].y - before[1].y), Math.hypot(now[0].x - now[1].x, now[0].y - now[1].y));
        const mid = { x: (now[0].x + now[1].x) / 2, y: (now[0].y + now[1].y) / 2 };
        commit(zoomAt(latest.current.geo, f, 1, mid, latest.current.week.world));
        return;
      }
    }
    if (gesture.current.kind !== 'IDLE') return run('move', e);
    const hit = blockAt(latest.current.week, latest.current.geo, here);
    const cur = latest.current;
    const next = cur.tool === 'move' ? moveCursor(cur.week, cur.geo, here, cur) : null;
    setCursor((c) => (c === next ? c : next));
    setHoverKey((k) => (k === (hit?.key ?? null) ? k : (hit?.key ?? null)));
  };
  const onPointerUp = (e: React.PointerEvent) => {
    const wasPinch = pointers.current.size > 1;
    pointers.current.delete(e.pointerId);
    if (wasPinch) return;
    run('up', e);
    override.current = null;
  };

  useEffect(() => {
    const el = plotRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const r = el.getBoundingClientRect();
      const cur = latest.current;
      commit(wheelViewport(cur.geo, cur.week, { dx: e.deltaX, dy: e.deltaY, zoom: e.ctrlKey || e.metaKey, at: { x: e.clientX - r.left, y: e.clientY - r.top } }));
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [commit]);

  const reveal = (b: Block) => {
    const vis = visibleWorld(geo);
    const x = b.x < vis.x || b.x + b.w > vis.x + vis.w ? Math.max(0, b.x - vis.w * 0.1) : vis.x;
    const y = b.y < vis.y || b.y + b.h > vis.y + vis.h ? Math.max(0, b.y - LANE_HEIGHT) : vis.y;
    if (x !== vis.x || y !== vis.y) commit({ ...geo, x, y });
  };

  /** The block the task bar hangs on: the last one pressed, else the first drawn block of the first selected rule. */
  const anchor = useMemo(() => {
    if (selectedRules.size === 0) return null;
    const focusedHere = visible.find((b) => b.key === focusKey && selectedRules.has(b.ruleId));
    return focusedHere ?? visible.find((b) => selectedRules.has(b.ruleId)) ?? null;
  }, [visible, focusKey, selectedRules]);
  useEffect(() => {
    const want = refocus.current;
    if (!want) return;
    refocus.current = null;
    const b = week.blocks.find((x) => x.ruleId === want.ruleId && x.lane === want.lane) ?? week.blocks.find((x) => x.ruleId === want.ruleId);
    if (b) {
      setFocusKey(b.key);
      blockEls.current.get(b.key)?.focus();
    }
  }, [week]);

  /** Run one op through the plan and the engine: nothing is written unless both say yes; a refusal is ONE sentence on the screen. */
  const runOp = (op: EditOp) => {
    if (!editCtx) return false;
    const plan = planOp(editCtx, op);
    if (!plan.ok) return (setRefusal(plan.sentence), false);
    if (plan.changes.length === 0) return false;
    setRefusal(null);
    return runEdit(plan.changes);
  };
  /** The drawn block's popover said what it is: ONE edit makes the rule and gives it to that seat; the engine's sentence (or the builder's) comes back to the popover and nothing is made. */
  const commitDraw = (buckets: BucketKey[], nameAr: string, once: boolean): string | null => {
    if (!drawn || !edit) return null;
    const seat = week.lanes[drawn.lane];
    const built = ruleOfSentence({ userIds: [seat.seatId], roleIds: [], buckets, from: hhmm(drawn.from), to: hhmm(drawn.to), weekdays: [weekdayOfDate(week.days[drawn.day].date)], nameAr: nameAr.trim() === '' ? undefined : nameAr.trim() }, freshRuleId());
    if (!built.ok) return built.errorAr;
    // «مرة وحدة»: the block's own date (the week's days are the store's calendar) and the hour it starts, in place of «كل <weekday>».
    const rule: Rule = once ? { ...built.value.rule, when: { kind: 'SCHEDULE', schedule: { kind: 'ONCE', date: week.days[drawn.day].date, at: hhmm(drawn.from) } } } : built.value.rule;
    const changes: EngineChange[] = [{ kind: 'SAVE_RULE', rule, ...(built.value.assignment && { assignment: built.value.assignment }) }];
    const said = edit.preview(changes);
    if (said) return said;
    const res = edit.apply(changes);
    if (!res.ok) return res.sentence;
    setDrawn(null);
    dispatch({ type: 'SELECT', item: { kind: 'RULE', id: built.value.rule.id }, mode: 'REPLACE' });
    return null;
  };
  const runAction = (a: ActionDef) => {
    setMenu(null);
    if (a.id === 'PROPERTIES') {
      const id = (menu?.block ?? anchor)?.ruleId;
      if (id) {
        dispatch({ type: 'SELECT', item: { kind: 'RULE', id }, mode: 'REPLACE' });
        dispatch({ type: 'SET_PANEL_OPEN', panel: 'INSPECTOR', open: true });
      }
      return;
    }
    if (a.op) runOp(a.op);
  };
  const onContextMenu = (e: React.MouseEvent) => {
    if (!editing) return;
    const hit = blockAt(latest.current.week, latest.current.geo, local(e));
    if (!hit) return;
    e.preventDefault();
    if (!selectedRules.has(hit.ruleId)) dispatch({ type: 'SELECT', item: { kind: 'RULE', id: hit.ruleId }, mode: 'REPLACE' });
    setMenu({ ...local(e), block: hit });
  };
  /** The selection the edits act on: all of it when the block is part of it, else just the block's rule. */
  const idsFor = (b: Block): string[] => (selectedRules.size > 1 && selectedRules.has(b.ruleId) ? [...selectedRules] : [b.ruleId]);

  const focused = useMemo(() => week.blocks.find((b) => b.key === focusKey) ?? null, [week, focusKey]);
  const onKeyDown = (e: React.KeyboardEvent) => {
    const under = (e.target as HTMLElement).closest?.('[data-block]')?.getAttribute('data-block');
    if (e.key === 'Escape' && (gesture.current.kind === 'DRAG' || gesture.current.kind === 'DRAW' || menu)) {
      abort();
      setMenu(null);
      return;
    }
    const intent = editing ? editIntent(e) : null;
    const at = (under ? week.blocks.find((b) => b.key === under) : null) ?? focused ?? anchor;
    if (intent && at) {
      e.preventDefault();
      refocus.current = { ruleId: at.ruleId, lane: at.lane };
      const ids = idsFor(at);
      if (intent.kind === 'TIME') runOp({ kind: 'MOVE', anchor: at, ruleIds: ids, delta: intent.dir * (intent.fine ? FINE_STEP : STEP), toLane: at.lane });
      else if (intent.kind === 'LANE') runOp({ kind: 'MOVE', anchor: at, ruleIds: [at.ruleId], delta: 0, toLane: Math.max(0, Math.min(week.lanes.length - 1, at.lane + intent.dir)) });
      else if (intent.kind === 'UNASSIGN') runOp({ kind: 'UNASSIGN', anchor: at, ruleIds: ids });
      else runOp({ kind: 'DUPLICATE', anchor: at });
      return;
    }
    if (e.key === ' ' && !under && !(e.target as HTMLElement).closest?.('input, textarea, select, button, [role="dialog"]')) {
      e.preventDefault();
      spaceHeld.current = true;
      return;
    }
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    const res = keyResult(week, (under ? week.blocks.find((b) => b.key === under) : null) ?? focused, e.key);
    if (res.kind === 'NONE') return;
    e.preventDefault();
    if (res.kind === 'ACTION') dispatch(res.action);
    else if (res.kind === 'ZOOM') commit(zoomAt(geo, res.factor, 1, { x: plot.width / 2, y: plot.height / 2 }, week.world));
    else {
      setFocusKey(res.to.key);
      dispatch({ type: 'SELECT', item: { kind: 'RULE', id: res.to.ruleId }, mode: 'REPLACE' });
      reveal(res.to);
      blockEls.current.get(res.to.key)?.focus();
    }
  };

  const tabStop = focusKey && visible.some((b) => b.key === focusKey) ? focusKey : (readingOrder(visible)[0]?.key ?? null);
  const hovered = visible.find((b) => b.key === (focusOn ? focusKey : hoverKey)) ?? null;
  const tipRule = hovered ? rules.get(hovered.ruleId) : undefined;
  const tipAt = hovered ? rectToScreen(geo, hovered) : null;

  const ruler = useMemo(() => rulerOf(week.days, geo.x, geo.zoomX, plot.width), [week.days, geo.x, geo.zoomX, plot.width]);
  const shownDays = week.days.filter((d) => d.offset + DAY_MINUTES > geo.x && d.offset < geo.x + plot.width / geo.zoomX);
  const toX = (minute: number) => (minute - geo.x) * geo.zoomX;
  const offRules = [...rules.values()].filter((r) => !r.enabled || week.unplaced.includes(r.id));
  const chosen = [...selectedRules].flatMap((id) => rules.get(id) ?? []);

  if (week.lanes.length === 0) return <p className="zre-cv-empty" role="status" data-canvas-empty>{NO_SEATS_AR}</p>;

  return (
    <div ref={rootRef} className="zre-cv" dir="ltr" role="group" aria-label={CANVAS_LABEL_AR} data-canvas data-tool={tool} data-read-only={canEdit ? undefined : ''} onKeyDown={onKeyDown} onKeyUp={(e) => e.key === ' ' && (spaceHeld.current = false)} onBlur={(e) => !e.currentTarget.contains(e.relatedTarget as Node | null) && (spaceHeld.current = false)}>
      <div className="zre-cv-ruler" style={{ height: RULER, paddingInlineStart: GUTTER }} aria-hidden data-ruler data-tick-step={ruler.step ?? undefined}>
        <div className="zre-cv-ruler-in">
          {ruler.days.map((d) => (
            <div key={d.date} className="zre-cv-day" style={{ left: d.left, width: d.width }} data-day={d.date}>
              <span className="zre-cv-day-name" style={{ top: d.box.top, maxInlineSize: d.width - 12 }}>
                {d.text}
              </span>
            </div>
          ))}
          {ruler.ticks.map((t) => (
            <span key={t.key} className="zre-cv-tick" style={{ left: t.left, top: t.box.top }} data-tick>
              {t.text}
            </span>
          ))}
        </div>
      </div>
      <div ref={bodyRef} className="zre-cv-body" style={{ minHeight: MIN_PLOT_HEIGHT }}>
        <div className="zre-cv-lanes" style={{ width: GUTTER }} aria-hidden>
          {week.lanes.map((l) => {
            const top = (l.y - geo.y) * geo.zoomY;
            if (top + l.h * geo.zoomY < 0 || top > plot.height) return null;
            const mark = worstOf(marks.lanes.get(l.seatId));
            return (
              <div key={l.seatId} className="zre-cv-lane-name" style={{ top, height: l.h * geo.zoomY }} data-lane={l.seatId} data-mark={mark ?? undefined} data-disabled={l.disabled ? '' : undefined}>
                {mark && <RiAlertLine className="h-4 w-4 shrink-0" aria-hidden />}
                <span>{seatLabel(l.seatId, l.seatNo, names)}</span>
              </div>
            );
          })}
        </div>
        <div
          ref={plotRef}
          className="zre-cv-plot"
          style={{ width: plot.width, height: plot.height, marginInlineStart: GUTTER }}
          data-plot
          tabIndex={-1}
          data-cursor={cursor ?? undefined}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={abort}
          onPointerLeave={() => setHoverKey(null)}
          onContextMenu={onContextMenu}
        >
          {week.lanes.map((l) => {
            const top = (l.y - geo.y) * geo.zoomY;
            if (top + l.h * geo.zoomY < 0 || top > plot.height) return null;
            return (
              <div key={l.seatId} className="zre-cv-lane" style={{ top, height: l.h * geo.zoomY }} data-lane-row={l.seatId} data-drop={drag && drag.lane === l.index ? (drag.refused ? 'REFUSED' : 'OK') : undefined}>
                {shownDays.flatMap((d) => (d.layout.lanes[l.index]?.working ?? []).map(([f, t]) => <i key={`${d.index}-${f}`} className="zre-cv-work" style={{ left: toX(d.offset + f), width: (t - f) * geo.zoomX }} />))}
              </div>
            );
          })}
          {shownDays.map((d) => (
            <i key={d.date} className="zre-cv-rule" style={{ left: toX(d.offset) }} aria-hidden />
          ))}
          {visible.map((b) => {
            const moveChains = documentMoves([...rules.values()]);
            const rule = rules.get(b.ruleId);
            if (!rule) return null;
            const r = rectToScreen(geo, b);
            const cs = marks.blocks.get(b.key);
            const mark = worstOf(cs);
            const seat = week.lanes[b.lane];
            const d = week.days[b.day];
            const label = blockLabel(rule, seatLabel(seat.seatId, seat.seatNo, names), b.from, b.to, cs ?? [], dayText(d.date, weekdayOfDate(d.date)), moveChains);
            return (
              <Pressable
                key={b.key}
                ref={(el) => {
                  if (el) blockEls.current.set(b.key, el);
                  else blockEls.current.delete(b.key);
                }}
                className="zre-cv-block"
                style={{ left: r.x, top: r.y, width: Math.max(2, r.w), height: Math.max(6, r.h), zIndex: b.z + 1 }}
                tabIndex={b.key === tabStop ? 0 : -1}
                aria-label={label}
                pressed={selectedRules.has(b.ruleId)}
                data-block={b.key}
                data-rule={b.ruleId}
                data-lane={seat.seatId}
                data-z={b.z}
                data-bucket={bucketOf(rule)}
                data-selected={selectedRules.has(b.ruleId) ? '' : undefined}
                data-mark={mark ?? undefined}
                data-gap={marks.gaps.has(b.ruleId) ? '' : undefined}
                data-one-off={rule.oneOff ? '' : undefined}
                data-off={rule.enabled ? undefined : ''}
                data-rejected={b.rejected ? '' : undefined}
                data-locked={rule.locked ? '' : undefined}
                onFocus={() => {
                  setFocusKey(b.key);
                  setFocusOn(true);
                }}
                onBlur={() => setFocusOn(false)}
                onPress={(additive) => clickActions({ ruleId: rule.id }, additive).forEach(dispatch)}
              >
                {r.w >= 56 && <span className="zre-cv-block-name">{rule.nameAr}</span>}
                {rule.oneOff && r.w >= 56 && <span className="zre-cv-badge">{ONE_OFF_AR}</span>}
                {editing && tool === 'move' && !rule.locked && r.w >= 24 && (
                  <>
                    <i className="zre-cv-grip" data-grip="from" aria-hidden />
                    <i className="zre-cv-grip" data-grip="to" aria-hidden />
                  </>
                )}
              </Pressable>
            );
          })}
          {drag && (
            <>
              <i className="zre-cv-dropline" style={{ left: drag.line }} data-dropline aria-hidden />
              <div className="zre-cv-ghost" style={{ left: drag.ghost.x, top: drag.ghost.y, width: Math.max(2, drag.ghost.w), height: Math.max(6, drag.ghost.h) }} data-ghost data-refused={drag.refused ? '' : undefined} data-copy={drag.copy ? '' : undefined} aria-hidden>
                <span>{drag.label}</span>
              </div>
            </>
          )}
          {marquee && <div className="zre-cv-marquee" style={{ left: marquee.x, top: marquee.y, width: marquee.w, height: marquee.h }} data-marquee aria-hidden />}
        </div>
      </div>
      {hovered && tipRule && tipAt && (
        <div className="zre-cv-tip" role="tooltip" style={{ left: GUTTER + Math.max(0, Math.min(tipAt.x, plot.width - 240)), top: RULER + tipAt.y + tipAt.h + 4 }} data-tip>
          <b>{tipRule.nameAr}</b>
          <span>{BUCKET_AR[bucketOf(tipRule)]}</span>
          {(marks.blocks.get(hovered.key) ?? []).map((c) => (
            <p key={c.key} data-tip-conflict={c.code}>
              {c.messageAr}
            </p>
          ))}
        </div>
      )}
      {drag?.refused && (
        <p className="zre-cv-why" data-ghost-why aria-hidden>
          {drag.refused}
        </p>
      )}
      {refusal && (
        <p className="zre-cv-refusal" role="alert" data-refusal>
          {refusal}
        </p>
      )}
      {editCtx && anchor && !drag && !menu && (
        <ContextualTaskBar
          actions={taskBarActions(editCtx, anchor, idsFor(anchor))}
          at={{ x: GUTTER + Math.max(0, Math.min(rectToScreen(geo, anchor).x, plot.width - 320)), y: Math.max(0, RULER + rectToScreen(geo, anchor).y - 40), w: 0, h: 0 }}
          seats={seatChoices(editCtx, anchor).map((lane) => ({ lane, label: seatChoiceLabel(editCtx, lane, names) }))}
          onRun={runAction}
          onSeat={(lane) => runOp({ kind: 'MOVE', anchor, ruleIds: [anchor.ruleId], delta: 0, toLane: lane })}
        />
      )}
      {editCtx && drawn && (
        <DrawPopover
          at={{ x: GUTTER + Math.max(0, Math.min(toX(week.days[drawn.day].offset + drawn.from), plot.width - 280)), y: RULER + Math.min(Math.max(0, (week.lanes[drawn.lane].y - geo.y) * geo.zoomY + week.lanes[drawn.lane].h * geo.zoomY + 4), Math.max(0, plot.height - 170)), w: 0, h: 0 }}
          title={`${seatLabel(week.lanes[drawn.lane].seatId, week.lanes[drawn.lane].seatNo, names)} — ${dayText(week.days[drawn.day].date, weekdayOfDate(week.days[drawn.day].date))} ${spanText(drawn.from, drawn.to)}`}
          onCommit={commitDraw}
          onCancel={() => setDrawn(null)}
        />
      )}
      {editCtx && menu && (
        <BlockContextMenu
          actions={menuActions(editCtx, menu.block, idsFor(menu.block))}
          at={{ x: GUTTER + menu.x, y: RULER + menu.y }}
          days={dayChoices(editCtx, menu.block).map((day) => ({ day, label: dayChoiceLabel(editCtx, day) }))}
          onRun={runAction}
          onDay={(day) => (setMenu(null), runOp({ kind: 'MOVE_DAY', anchor: menu.block, toDay: day }))}
          onClose={() => setMenu(null)}
        />
      )}
      {visible.length === 0 && rules.size > 0 && (
        <p className="zre-cv-hint" role="status" data-canvas-hint>
          {LIBRARY_HINT_AR}
        </p>
      )}
      {offRules.length > 0 && (
        <ul className="zre-cv-off" aria-label={OFF_RULES_AR} data-off-rules>
          {offRules.map((r) => (
            <li key={r.id}>
              <Pressable className="zre-cv-chip" pressed={selectedRules.has(r.id)} data-rule={r.id} data-off={r.enabled ? undefined : ''} onPress={(additive) => clickActions({ ruleId: r.id }, additive).forEach(dispatch)}>
                {r.nameAr}
                {!r.enabled && <span> · {OFF_AR}</span>}
              </Pressable>
            </li>
          ))}
        </ul>
      )}
      <p className="sr-only" role="status" aria-live="polite" data-selection-live>
        {selectionText(chosen)}
      </p>
    </div>
  );
}

