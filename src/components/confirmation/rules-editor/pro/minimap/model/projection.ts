import { LANE_HEIGHT, type Layout } from '../../geometry/layout';
import type { Point, Rect, Size } from '../../geometry/types';
import { clampViewport, visibleWorld, type Viewport, type WorldSize } from '../../geometry/viewport';

/**
 * THE MINIMAP MODEL (RE4b; pure): the layout projected into a small box, the visible-viewport rectangle on it, and the math of clicking or dragging it.
 *
 * The two axes scale on their own — the day always fills the box's width; a lane is never taller than `MAX_MINI_LANE_PX` (a desk of two lanes does not become a fat slab).
 * The rectangles come out in the layout's order, one per layer, so a screen can draw them without searching.
 */

export const MAX_MINI_LANE_PX = 12;

export interface MiniRect extends Rect {
  id: string;
  lane: number;
  z: number;
  rejected: boolean;
}

export interface Minimap {
  box: Size;
  scaleX: number;
  scaleY: number;
  /** The height the world really takes in the box (≤ `box.height`). */
  height: number;
  rects: MiniRect[];
  /** The visible world, cut to the world, in minimap pixels. */
  viewport: Rect;
}

export function minimapOf(layout: Layout, vp: Viewport, box: Size): Minimap {
  const { w, h } = layout.world;
  const scaleX = box.width / w;
  const scaleY = h === 0 ? 0 : Math.min(box.height / h, MAX_MINI_LANE_PX / LANE_HEIGHT);
  const rects = layout.rects.map((r) => ({ id: r.id, lane: r.lane, z: r.z, rejected: r.rejected, x: r.x * scaleX, y: r.y * scaleY, w: r.w * scaleX, h: r.h * scaleY }));
  const v = visibleWorld(vp);
  const x0 = Math.min(w, Math.max(0, v.x));
  const x1 = Math.min(w, Math.max(0, v.x + v.w));
  const y0 = Math.min(h, Math.max(0, v.y));
  const y1 = Math.min(h, Math.max(0, v.y + v.h));
  return { box, scaleX, scaleY, height: h * scaleY, rects, viewport: { x: x0 * scaleX, y: y0 * scaleY, w: (x1 - x0) * scaleX, h: (y1 - y0) * scaleY } };
}

export const worldToMini = (mm: Minimap, p: Point): Point => ({ x: p.x * mm.scaleX, y: p.y * mm.scaleY });
export const miniToWorld = (mm: Minimap, p: Point): Point => ({ x: mm.scaleX === 0 ? 0 : p.x / mm.scaleX, y: mm.scaleY === 0 ? 0 : p.y / mm.scaleY });

/** A click: the view moves so the clicked point is in its middle (the world's edge stops it); the zoom is untouched. */
export function navigateTo(mm: Minimap, vp: Viewport, mini: Point, world: WorldSize): Viewport {
  const at = miniToWorld(mm, mini);
  const v = visibleWorld(vp);
  return clampViewport({ ...vp, x: at.x - v.w / 2, y: at.y - v.h / 2 }, world);
}

/** A drag of the rectangle from one minimap point to another: the view moves by the same distance in the world. */
export function dragViewport(mm: Minimap, vp: Viewport, from: Point, to: Point, world: WorldSize): Viewport {
  const a = miniToWorld(mm, from);
  const b = miniToWorld(mm, to);
  return clampViewport({ ...vp, x: vp.x + (b.x - a.x), y: vp.y + (b.y - a.y) }, world);
}
