import type { EngineChange } from '@/lib/confirmation-center/rules-engine/guard';
import type { EngineDocument, Rule } from '@/lib/confirmation-center/rules-engine/model';
import { DAY_MINUTES, LANE_HEIGHT, hitTopmost, rectToScreen, screenToWorld, snapMinute, zoomAt, panBy, type Point, type Rect, type Viewport as GeoViewport } from '../geometry';
import type { SelectionItem, ViewAction } from '../model';
import { itemKey } from '../model';
import type { RailToolId } from '../rail/tools';
import { FINE_STEP, REFUSALS, STEP, planOp, snapDelta, type EditCtx, type EditOp } from './edit';
import { spanText } from './text';
import { cullWeek, type Block, type WeekLayout } from './world';

/**
 * ═══════════════════════════════════════════════════════════════════════
 * THE POINTER LAYER (RE4c; pure). One surface over the canvas turns pointer events into `pro/model` actions — it keeps no state of its own but the gesture in hand.
 *
 *   `reduceGesture(tool, gesture, event, ctx)` → `{ gesture, actions, viewport?, marquee? }`
 *
 * It looks the tool up in `POINTER_HANDLERS`, one handler per rail tool. THIS is where RE4c2 plugs in: «سحب/تحريك», «قصّ الوقت» and «نسخ ختم» are added as entries of that table (and their
 * `wired` flag in `rail/tools.ts`) — the surface, the hit-testing and the selection already here do not change. A tool with no handler does nothing.
 *
 * The three tools of this PR: اختيار (click = select, shift = add or remove, drag on an empty spot = a marquee) · يد (drag = pan) · تكبير (click = in, Alt-click = out, around the point).
 * ═══════════════════════════════════════════════════════════════════════
 */

/** Screen pixels from the canvas's top-left. */
export interface PointerEv {
  /** `lift`: a finger held still long enough (the surface times it) — the block under it is picked up. */
  type: 'down' | 'move' | 'up' | 'lift';
  p: Point;
  /** Select: add. While dragging or cutting: the fine step (5 minutes). */
  shift: boolean;
  /** While dragging: drop a COPY. */
  alt: boolean;
  touch?: boolean;
}

export type Gesture =
  | { kind: 'IDLE' }
  | { kind: 'PAN'; last: Point }
  | { kind: 'MARQUEE'; from: Point; to: Point; additive: boolean }
  /** A finger is down on a block and waits to be lifted (long-press); moving first means it was a scroll, not a pick-up. */
  | { kind: 'PRESS'; block: Block; mode: DragMode; from: Point }
  /** «رسم»: drawing a new block on one seat's lane, on one day, from minute `from` to minute `to` (both snapped; `to` may be before `from` while it is in hand). */
  | { kind: 'DRAW'; lane: number; day: number; from: number; to: number; start: Point; end: Point }
  | { kind: 'DRAG'; block: Block; mode: DragMode; from: Point; to: Point; moved: boolean };
export type DragMode = 'MOVE' | 'RESIZE_FROM' | 'RESIZE_TO';

export const IDLE: Gesture = { kind: 'IDLE' };

export interface PointerCtx {
  week: WeekLayout;
  geo: GeoViewport;
  selection: readonly SelectionItem[];
  /** A reader without `rules_edit` may still select and navigate; this is for the editing tools RE4c2 adds. */
  canEdit: boolean;
  /** What the editing tools need: the rules, the draft, and the editor's `preview` (the engine's verdict on changes, nothing written). Absent: the editing tools do nothing. */
  edit?: {
    rules: ReadonlyMap<string, Rule>;
    document: EngineDocument;
    judge: (changes: readonly EngineChange[]) => string | null;
    /** What `judge` already knows about these changes, without asking the engine: the sentence, null for «allowed», or undefined for «not asked yet». A frame of a drag reads this, so it never waits for the engine. */
    peek: (changes: readonly EngineChange[]) => string | null | undefined;
  };
}

/** What a drag shows while it is in hand (screen pixels): the ghost, the drop line, the time it would land on, and — when the engine would refuse it — its sentence. */
export interface DragView {
  ghost: Rect;
  line: number;
  label: string;
  refused: string | null;
  /** The engine has not been asked about this target yet: the surface asks it right after the frame (`judge`), then redraws. */
  pending: EngineChange[] | null;
  copy: boolean;
  /** The lane and day the pointer is over. */
  lane: number;
  day: number;
}

export interface GestureResult {
  gesture: Gesture;
  actions: ViewAction[];
  /** A new geometry viewport the surface must write back into the model (pan, zoom). */
  viewport?: GeoViewport;
  /** The marquee to draw, in screen pixels. */
  marquee?: Rect;
  drag?: DragView;
  /** The edit to make, ONE history step (`applyMany`): the engine has already said yes to it. */
  commit?: EngineChange[];
  /** A block drawn and let go: the canvas asks what it is (a bucket, a name) before anything is made. */
  draw?: { lane: number; day: number; from: number; to: number };
  /** An edit the engine (or the rules of the block) said no to: ONE sentence; nothing was written and the block is where it was. */
  refusal?: string;
}

export type PointerHandler = (gesture: Gesture, ev: PointerEv, ctx: PointerCtx) => GestureResult;

export const ZOOM_STEP = 1.5;
/** Under this many pixels a press-and-release is a click, not a drag. */
export const CLICK_SLOP = 4;

const nothing = (gesture: Gesture): GestureResult => ({ gesture, actions: [] });

/** The block drawn at a screen point, strongest first. */
export function blockAt(week: WeekLayout, geo: GeoViewport, p: Point): Block | null {
  const w = screenToWorld(geo, p);
  for (const d of week.days) {
    if (w.x < d.offset || w.x >= d.offset + 1440) continue;
    const r = hitTopmost(d.layout, { x: w.x - d.offset, y: w.y });
    return r ? { ...r, key: `${d.index}|${r.id}`, day: d.index, x: r.x + d.offset } : null;
  }
  return null;
}

const ruleItem = (id: string): SelectionItem => ({ kind: 'RULE', id });

/** What a click on a block (or on nothing) does to the selection. */
export function clickActions(block: Pick<Block, 'ruleId'> | null, additive: boolean): ViewAction[] {
  if (block) return [{ type: 'SELECT', item: ruleItem(block.ruleId), mode: additive ? 'TOGGLE' : 'REPLACE' }];
  return additive ? [] : [{ type: 'CLEAR_SELECTION' }];
}

const marqueeRect = (a: Point, b: Point): Rect => ({ x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(a.x - b.x), h: Math.abs(a.y - b.y) });

/** The rules whose blocks a screen rectangle touches (culled by the geometry), in the order of their first block. */
export function marqueeRules(week: WeekLayout, geo: GeoViewport, box: Rect): string[] {
  const topLeft = screenToWorld(geo, { x: box.x, y: box.y });
  const bottomRight = screenToWorld(geo, { x: box.x + box.w, y: box.y + box.h });
  const world: Rect = { x: topLeft.x, y: topLeft.y, w: bottomRight.x - topLeft.x, h: bottomRight.y - topLeft.y };
  return [...new Set(cullWeek(week, world).map((b) => b.ruleId))];
}

export const selectHandler: PointerHandler = (gesture, ev, ctx) => {
  if (ev.type === 'down') {
    const block = blockAt(ctx.week, ctx.geo, ev.p);
    if (block) return { gesture: IDLE, actions: clickActions(block, ev.shift) };
    return { gesture: { kind: 'MARQUEE', from: ev.p, to: ev.p, additive: ev.shift }, actions: [] };
  }
  if (gesture.kind !== 'MARQUEE') return nothing(gesture);
  const next: Gesture = { ...gesture, to: ev.p };
  const box = marqueeRect(gesture.from, ev.p);
  const dragged = box.w >= CLICK_SLOP || box.h >= CLICK_SLOP;
  if (ev.type === 'move') return { gesture: next, actions: [], marquee: dragged ? box : undefined };
  if (!dragged) return { gesture: IDLE, actions: clickActions(null, gesture.additive) };
  const items = marqueeRules(ctx.week, ctx.geo, box).map(ruleItem);
  const keep = gesture.additive ? ctx.selection.filter((i) => !items.some((n) => itemKey(n) === itemKey(i))) : [];
  return { gesture: IDLE, actions: [{ type: 'SELECT_SET', items: [...keep, ...items] }] };
};

export const handHandler: PointerHandler = (gesture, ev, ctx) => {
  if (ev.type === 'down') return { gesture: { kind: 'PAN', last: ev.p }, actions: [] };
  if (gesture.kind !== 'PAN') return nothing(gesture);
  if (ev.type === 'up') return { gesture: IDLE, actions: [] };
  return { gesture: { kind: 'PAN', last: ev.p }, actions: [], viewport: panBy(ctx.geo, ev.p.x - gesture.last.x, ev.p.y - gesture.last.y, ctx.week.world) };
};

export const zoomHandler: PointerHandler = (gesture, ev, ctx) => {
  if (ev.type !== 'down') return nothing(gesture);
  const f = ev.alt ? 1 / ZOOM_STEP : ZOOM_STEP;
  return { gesture: IDLE, actions: [], viewport: zoomAt(ctx.geo, f, 1, ev.p, ctx.week.world) };
};

// ───────────────────────── the editing tools (RE4c2) ─────────────────────────

/** Screen pixels from a block's edge in which a press takes the edge (resize) and not the block (move). */
export const EDGE_PX = 6;
const MIN_EDGE_BLOCK_PX = 24;

const ruleIdsOf = (selection: readonly SelectionItem[]): string[] => selection.flatMap((i) => (i.kind === 'RULE' ? [i.id] : []));
const editCtxOf = (ctx: PointerCtx): EditCtx | null => (ctx.canEdit && ctx.edit ? { rules: ctx.edit.rules, document: ctx.edit.document, week: ctx.week } : null);
const laneOf = (week: WeekLayout, wy: number): number => Math.max(0, Math.min(week.lanes.length - 1, Math.floor(wy / LANE_HEIGHT)));
const dayOf = (week: WeekLayout, wx: number): number => Math.max(0, Math.min(week.days.length - 1, Math.floor(wx / DAY_MINUTES)));

/** Which part of a block a press on it takes: its start edge, its end edge, or its body. */
export function grabOf(geo: GeoViewport, block: Block, p: Point): DragMode {
  const r = rectToScreen(geo, block);
  if (r.w < MIN_EDGE_BLOCK_PX) return 'MOVE';
  if (Math.abs(p.x - r.x) <= EDGE_PX) return 'RESIZE_FROM';
  if (Math.abs(p.x - (r.x + r.w)) <= EDGE_PX) return 'RESIZE_TO';
  return 'MOVE';
}

/** The cursor the move tool shows over a point: `not-allowed` on a locked rule, a resize arrow on an edge, `grab` on a body. */
export function moveCursor(week: WeekLayout, geo: GeoViewport, p: Point, ctx: Pick<PointerCtx, 'canEdit' | 'edit'>): 'default' | 'grab' | 'ew-resize' | 'not-allowed' {
  if (!ctx.canEdit || !ctx.edit) return 'default';
  const block = blockAt(week, geo, p);
  if (!block) return 'default';
  if (ctx.edit.rules.get(block.ruleId)?.locked) return 'not-allowed';
  return grabOf(geo, block, p) === 'MOVE' ? 'grab' : 'ew-resize';
}

/** The edit a drag in hand means at its current point, and the ghost it draws. */
export function dragOf(g: Extract<Gesture, { kind: 'DRAG' }>, ev: Pick<PointerEv, 'p' | 'shift' | 'alt'>, ctx: PointerCtx): { op: EditOp; view: Omit<DragView, 'refused' | 'pending'> } {
  const b = g.block;
  const step = ev.shift ? FINE_STEP : STEP;
  const raw = (ev.p.x - g.from.x) / ctx.geo.zoomX;
  const w = screenToWorld(ctx.geo, ev.p);
  const lane = laneOf(ctx.week, w.y);
  const day = dayOf(ctx.week, w.x);
  const len = b.to - b.from;
  const slide = (d: number): number => Math.max(0, Math.min(DAY_MINUTES - len, b.from + d)) - b.from;
  const picked = ruleIdsOf(ctx.selection);
  let op: EditOp;
  let world: Rect;
  if (g.mode === 'MOVE') {
    const y = (ev.alt ? lane : b.lane) * LANE_HEIGHT + (b.y - b.lane * LANE_HEIGHT);
    if (ev.alt) {
      // A copy lands on the day under the pointer: only the distance within that day moves its hours.
      const asked = snapDelta(b.from, raw - (day - b.day) * DAY_MINUTES, step);
      op = { kind: 'COPY_TO', anchor: b, toLane: lane, toDay: day, delta: asked };
      world = { x: ctx.week.days[day].offset + b.from + slide(asked), y, w: b.w, h: b.h };
    } else {
      // The op carries what was asked (the plan clamps it to the day, or refuses a rule that has no hours to move); the ghost shows where it would land.
      const asked = snapDelta(b.from, raw, step);
      const multi = picked.length > 1 && picked.includes(b.ruleId);
      op = { kind: 'MOVE', anchor: b, ruleIds: multi ? picked : [b.ruleId], delta: asked, toLane: multi ? b.lane : lane };
      world = { x: b.x + slide(asked), y: (multi ? b.lane : lane) * LANE_HEIGHT + (b.y - b.lane * LANE_HEIGHT), w: b.w, h: b.h };
    }
  } else if (g.mode === 'RESIZE_FROM') {
    const delta = Math.min(len - FINE_STEP, Math.max(-b.from, snapDelta(b.from, raw, step)));
    op = { kind: 'RESIZE', anchor: b, edge: 'from', delta };
    world = { x: b.x + delta, y: b.y, w: b.w - delta, h: b.h };
  } else {
    const delta = Math.max(FINE_STEP - len, Math.min(DAY_MINUTES - 1 - b.to, snapDelta(b.to, raw, step)));
    op = { kind: 'RESIZE', anchor: b, edge: 'to', delta };
    world = { x: b.x, y: b.y, w: b.w + delta, h: b.h };
  }
  const ghost = rectToScreen(ctx.geo, world);
  const from = Math.round(world.x - ctx.week.days[dayOf(ctx.week, world.x + 1)].offset);
  return { op, view: { ghost, line: ghost.x, label: spanText(from, from + Math.round(world.w)), copy: ev.alt && g.mode === 'MOVE', lane, day } };
}

/** The verdict on an op: the changes to make (maybe none) or the sentence that refuses it — the block's own rules first, then the engine's. */
function verdictOf(ctx: PointerCtx, op: EditOp, asking = true): { changes: EngineChange[]; refused: string | null; pending: boolean } {
  const e = editCtxOf(ctx);
  if (!e || !ctx.edit) return { changes: [], refused: null, pending: false };
  const plan = planOp(e, op);
  if (!plan.ok) return { changes: [], refused: plan.sentence, pending: false };
  if (plan.changes.length === 0) return { changes: [], refused: null, pending: false };
  const known = asking ? ctx.edit.judge(plan.changes) : ctx.edit.peek(plan.changes);
  return { changes: plan.changes, refused: known ?? null, pending: known === undefined };
}
const finish = (v: { changes: EngineChange[]; refused: string | null }): GestureResult => (v.refused ? { gesture: IDLE, actions: [], refusal: v.refused } : { gesture: IDLE, actions: [], ...(v.changes.length > 0 && { commit: v.changes }) });

export const moveHandler: PointerHandler = (gesture, ev, ctx) => {
  if (gesture.kind === 'MARQUEE' || (gesture.kind === 'IDLE' && ev.type === 'down' && !blockAt(ctx.week, ctx.geo, ev.p))) return selectHandler(gesture, ev, ctx);
  if (!editCtxOf(ctx)) return selectHandler(gesture, ev, ctx);
  if (ev.type === 'down') {
    const block = blockAt(ctx.week, ctx.geo, ev.p) as Block;
    const already = ruleIdsOf(ctx.selection).includes(block.ruleId);
    const locked = ctx.edit?.rules.get(block.ruleId)?.locked ?? false;
    const actions = already && !ev.shift ? [] : clickActions(block, ev.shift);
    if (locked) return { gesture: IDLE, actions };
    const mode = grabOf(ctx.geo, block, ev.p);
    return { gesture: ev.touch ? { kind: 'PRESS', block, mode, from: ev.p } : { kind: 'DRAG', block, mode, from: ev.p, to: ev.p, moved: false }, actions };
  }
  if (gesture.kind === 'PRESS') {
    if (ev.type === 'lift') return { gesture: { kind: 'DRAG', block: gesture.block, mode: gesture.mode, from: gesture.from, to: ev.p, moved: true }, actions: [] };
    if (ev.type === 'move' && Math.hypot(ev.p.x - gesture.from.x, ev.p.y - gesture.from.y) < CLICK_SLOP) return nothing(gesture);
    return { gesture: IDLE, actions: ev.type === 'up' ? clickActions(gesture.block, ev.shift) : [] };
  }
  if (gesture.kind !== 'DRAG') return nothing(gesture);
  const moved = gesture.moved || Math.hypot(ev.p.x - gesture.from.x, ev.p.y - gesture.from.y) >= CLICK_SLOP;
  const next: Gesture = { ...gesture, to: ev.p, moved };
  if (ev.type === 'move' || ev.type === 'lift') {
    if (!moved) return nothing(next);
    const { op, view } = dragOf({ ...gesture, moved }, ev, ctx);
    const v = verdictOf(ctx, op, false);
    return { gesture: next, actions: [], drag: { ...view, refused: v.refused, pending: v.pending ? v.changes : null } };
  }
  if (!moved) return { gesture: IDLE, actions: clickActions(gesture.block, ev.shift) };
  return finish(verdictOf(ctx, dragOf({ ...gesture, moved }, ev, ctx).op));
};


/** The minimum a drawn block may be: one fine step. A press that goes less than this is a click, and a click draws nothing. */
export const MIN_DRAW = FINE_STEP;

/** «رسم»: a press on a seat's lane starts a block, the drag stretches it (within the day it began on), the release hands it over (`draw`) — nothing is made until the popover says what it is. */
export const drawHandler: PointerHandler = (gesture, ev, ctx) => {
  if (!editCtxOf(ctx)) return nothing(gesture);
  const step = ev.shift ? FINE_STEP : STEP;
  if (ev.type === 'down') {
    const w = screenToWorld(ctx.geo, ev.p);
    if (w.y < 0 || w.y >= ctx.week.lanes.length * LANE_HEIGHT || w.x < 0 || w.x >= ctx.week.world.w) return nothing(gesture);
    const day = dayOf(ctx.week, w.x);
    const at = snapMinute(w.x - ctx.week.days[day].offset, step);
    return { gesture: { kind: 'DRAW', lane: laneOf(ctx.week, w.y), day, from: at, to: at, start: ev.p, end: ev.p }, actions: [] };
  }
  if (gesture.kind !== 'DRAW') return nothing(gesture);
  const offset = ctx.week.days[gesture.day].offset;
  const w = screenToWorld(ctx.geo, ev.p);
  const to = Math.max(0, Math.min(DAY_MINUTES - 1, snapMinute(w.x - offset, step)));
  const lo = Math.min(gesture.from, to);
  const hi = Math.max(gesture.from, to);
  const next: Gesture = { ...gesture, to, end: ev.p };
  const dragged = Math.hypot(ev.p.x - gesture.start.x, ev.p.y - gesture.start.y) >= CLICK_SLOP && hi - lo >= MIN_DRAW;
  const ghost = rectToScreen(ctx.geo, { x: offset + lo, y: gesture.lane * LANE_HEIGHT + 4, w: hi - lo, h: LANE_HEIGHT - 8 });
  if (ev.type === 'up') return dragged ? { gesture: IDLE, actions: [], draw: { lane: gesture.lane, day: gesture.day, from: lo, to: hi } } : { gesture: IDLE, actions: [] };
  if (!dragged) return { gesture: next, actions: [] };
  return { gesture: next, actions: [], drag: { ghost, line: ghost.x, label: spanText(lo, hi), refused: null, pending: null, copy: false, lane: gesture.lane, day: gesture.day } };
};

/** «قصّ الوقت»: a press on a block at an hour splits it there — one new rule, the same settings. */
export const cutHandler: PointerHandler = (gesture, ev, ctx) => {
  if (ev.type !== 'down' || !editCtxOf(ctx)) return nothing(gesture);
  const block = blockAt(ctx.week, ctx.geo, ev.p);
  if (!block) return nothing(gesture);
  const at = snapMinute(screenToWorld(ctx.geo, ev.p).x - ctx.week.days[block.day].offset, ev.shift ? FINE_STEP : STEP);
  return finish(verdictOf(ctx, { kind: 'SPLIT', anchor: block, at }));
};

/** «نسخ ختم»: the selected rule is stamped, as a copy, where the press lands — that lane, that day, the same hours. */
export const stampHandler: PointerHandler = (gesture, ev, ctx) => {
  if (ev.type !== 'down' || !editCtxOf(ctx)) return nothing(gesture);
  const id = ruleIdsOf(ctx.selection)[0];
  const anchor = id ? ctx.week.blocks.find((b) => b.ruleId === id) : undefined;
  if (!anchor) return { gesture: IDLE, actions: [], refusal: REFUSALS.NOTHING_SELECTED };
  const w = screenToWorld(ctx.geo, ev.p);
  return finish(verdictOf(ctx, { kind: 'COPY_TO', anchor, toLane: laneOf(ctx.week, w.y), toDay: dayOf(ctx.week, w.x), delta: 0 }));
};

export const POINTER_HANDLERS: Partial<Record<RailToolId, PointerHandler>> = { select: selectHandler, move: moveHandler, draw: drawHandler, cut: cutHandler, stamp: stampHandler, hand: handHandler, zoom: zoomHandler };

export function reduceGesture(tool: RailToolId, gesture: Gesture, ev: PointerEv, ctx: PointerCtx): GestureResult {
  const handler = POINTER_HANDLERS[tool];
  return handler ? handler(gesture, ev, ctx) : nothing(IDLE);
}

/** Wheel and pinch: a ctrl/meta wheel (and a pinch, which the browser reports as one) zooms around the pointer; a plain wheel pans. */
export function wheelViewport(geo: GeoViewport, week: WeekLayout, e: { dx: number; dy: number; zoom: boolean; at: Point }): GeoViewport {
  if (e.zoom) return zoomAt(geo, Math.exp(-e.dy / 300), 1, e.at, week.world);
  return panBy(geo, -e.dx, -e.dy, week.world);
}

/** Two fingers: the ratio of the distances between them is the zoom factor. */
export const pinchFactor = (prev: number, now: number): number => (prev > 0 && now > 0 ? now / prev : 1);

