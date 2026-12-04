import { hitTopmost, screenToWorld, zoomAt, panBy, type Point, type Rect, type Viewport as GeoViewport } from '../geometry';
import type { SelectionItem, ViewAction } from '../model';
import { itemKey } from '../model';
import type { RailToolId } from '../rail/tools';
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
  type: 'down' | 'move' | 'up';
  p: Point;
  shift: boolean;
  alt: boolean;
}

export type Gesture =
  | { kind: 'IDLE' }
  | { kind: 'PAN'; last: Point }
  | { kind: 'MARQUEE'; from: Point; to: Point; additive: boolean };

export const IDLE: Gesture = { kind: 'IDLE' };

export interface PointerCtx {
  week: WeekLayout;
  geo: GeoViewport;
  selection: readonly SelectionItem[];
  /** A reader without `rules_edit` may still select and navigate; this is for the editing tools RE4c2 adds. */
  canEdit: boolean;
}

export interface GestureResult {
  gesture: Gesture;
  actions: ViewAction[];
  /** A new geometry viewport the surface must write back into the model (pan, zoom). */
  viewport?: GeoViewport;
  /** The marquee to draw, in screen pixels. */
  marquee?: Rect;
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

export const POINTER_HANDLERS: Partial<Record<RailToolId, PointerHandler>> = { select: selectHandler, hand: handHandler, zoom: zoomHandler };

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

