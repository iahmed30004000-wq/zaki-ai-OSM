import { LANE_HEIGHT, compareRects, laneIndexOf, laneRectsIn, type LayerRect, type Layout } from './layout';
import type { Point, Rect } from './types';

/**
 * HIT-TESTING AND CULLING (RE4b; pure). The inverse of the layout: a point gives the layers drawn on it, strongest (highest `z`) first; a rectangle gives every layer that touches
 * it. A rectangle contains its left edge and not its right (a minute belongs to the segment that starts on it). Culling a viewport is the same query — only the layers that
 * touch the view are handed to the screen, found by lane arithmetic and a binary search per lane, never by walking all of them.
 */

export type { Point, Rect } from './types';

const finite = (...ns: number[]): boolean => ns.every(Number.isFinite);

/** Every layer drawn at a world point, strongest first. Outside the world, or on a NaN: none. */
export function hitPoint(layout: Layout, p: Point): LayerRect[] {
  if (!finite(p.x, p.y) || p.x < 0 || p.x >= layout.world.w || p.y < 0 || p.y >= layout.world.h) return [];
  const lane = Math.floor(p.y / LANE_HEIGHT);
  return laneRectsIn(laneIndexOf(layout), lane, p.x, p.x, true)
    .filter((r) => p.y >= r.y && p.y < r.y + r.h)
    .sort((a, b) => b.z - a.z);
}

export function hitTopmost(layout: Layout, p: Point): LayerRect | null {
  return hitPoint(layout, p)[0] ?? null;
}

/** Every layer that touches a world rectangle, in layout order. An empty or inverted rectangle touches nothing. */
export function hitRect(layout: Layout, q: Rect): LayerRect[] {
  if (!finite(q.x, q.y, q.w, q.h) || q.w <= 0 || q.h <= 0 || layout.lanes.length === 0) return [];
  const first = Math.max(0, Math.floor(q.y / LANE_HEIGHT));
  const last = Math.min(layout.lanes.length - 1, Math.floor((q.y + q.h) / LANE_HEIGHT));
  const idx = laneIndexOf(layout);
  const out: LayerRect[] = [];
  for (let lane = first; lane <= last; lane++) for (const r of laneRectsIn(idx, lane, q.x, q.x + q.w)) if (r.y < q.y + q.h && r.y + r.h > q.y) out.push(r);
  return out.sort(compareRects);
}

/** The layers a viewport (a world rectangle) needs drawn. */
export const cullRects = hitRect;
