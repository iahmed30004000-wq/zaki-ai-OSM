import { DAY_MINUTES } from './day-grid';
import type { Point, Rect, Size } from './types';

/**
 * THE VIEWPORT (RE4b; pure): pan and zoom as plain numbers, world ↔ screen.
 *
 * `x`,`y` = the world point at the screen's top-left; `zoomX` = screen pixels per minute, `zoomY` = screen pixels per lane unit (they zoom separately: the time axis far
 * more than the lanes). The view may leave the world by `PAN_MARGIN` world units on each side and no more; when the screen is larger than the world plus its margins the world
 * is centred. Zoom stays between `zoomLimits`: out to «the whole day and every lane», in to `MAX_ZOOM_X` px per minute.
 */

export interface Viewport extends Size {
  x: number;
  y: number;
  zoomX: number;
  zoomY: number;
}
export interface WorldSize {
  w: number;
  h: number;
}

export const PAN_MARGIN = 60;
export const MAX_ZOOM_X = 40;
export const MAX_ZOOM_Y = 6;
/** The narrowest a day's column may be drawn: under it a day's label and the hour ticks cannot be read. */
export const MIN_DAY_PX = 100;

export const worldToScreen = (vp: Viewport, p: Point): Point => ({ x: (p.x - vp.x) * vp.zoomX, y: (p.y - vp.y) * vp.zoomY });
export const screenToWorld = (vp: Viewport, p: Point): Point => ({ x: p.x / vp.zoomX + vp.x, y: p.y / vp.zoomY + vp.y });
export const rectToScreen = (vp: Viewport, r: Rect): Rect => ({ x: (r.x - vp.x) * vp.zoomX, y: (r.y - vp.y) * vp.zoomY, w: r.w * vp.zoomX, h: r.h * vp.zoomY });
export const visibleWorld = (vp: Viewport): Rect => ({ x: vp.x, y: vp.y, w: vp.width / vp.zoomX, h: vp.height / vp.zoomY });

export function zoomLimits(world: WorldSize, size: Size): { minX: number; maxX: number; minY: number; maxY: number } {
  const minX = size.width / (world.w + 2 * PAN_MARGIN);
  const minY = size.height / (world.h + 2 * PAN_MARGIN);
  return { minX, maxX: Math.max(MAX_ZOOM_X, minX), minY, maxY: Math.max(MAX_ZOOM_Y, minY) };
}

const place = (at: number, visible: number, size: number): number => {
  const lo = -PAN_MARGIN;
  const hi = size + PAN_MARGIN;
  return visible >= hi - lo ? (lo + hi - visible) / 2 : Math.min(Math.max(at, lo), hi - visible);
};

/** Keeps the view inside the world and its margin (centred when the screen is bigger). Clamping what is already inside changes nothing. */
export function clampViewport(vp: Viewport, world: WorldSize): Viewport {
  return { ...vp, x: place(vp.x, vp.width / vp.zoomX, world.w), y: place(vp.y, vp.height / vp.zoomY, world.h) };
}

/** The whole day and every lane in view. */
export function fitViewport(world: WorldSize, size: Size): Viewport {
  const { minX, minY } = zoomLimits(world, size);
  return clampViewport({ ...size, x: 0, y: 0, zoomX: minX, zoomY: minY }, world);
}

/**
 * «ملاءمة» (RL-A): screen pixels per minute at which the WHOLE world is exactly the screen's width — measured, never a fixed pixel world. When that would make a day narrower than
 * `MIN_DAY_PX`, the scale is the one that keeps every day at `MIN_DAY_PX` instead, and the world is wider than the screen: it scrolls inside the canvas.
 */
export const fitZoomX = (world: WorldSize, size: Size): number => Math.max(size.width / world.w, MIN_DAY_PX / DAY_MINUTES);

/** Drag the picture by `dx`,`dy` screen pixels: it moves by exactly that unless the world's edge stops it. */
export const panBy = (vp: Viewport, dx: number, dy: number, world: WorldSize): Viewport => clampViewport({ ...vp, x: vp.x - dx / vp.zoomX, y: vp.y - dy / vp.zoomY }, world);

/** Zoom by a factor per axis around a screen point: the world point under it stays put (unless the edge or the zoom limit prevents it). */
export function zoomAt(vp: Viewport, factorX: number, factorY: number, anchor: Point, world: WorldSize): Viewport {
  const lim = zoomLimits(world, vp);
  const zoomX = Math.min(lim.maxX, Math.max(lim.minX, vp.zoomX * factorX));
  const zoomY = Math.min(lim.maxY, Math.max(lim.minY, vp.zoomY * factorY));
  const at = screenToWorld(vp, anchor);
  return clampViewport({ ...vp, zoomX, zoomY, x: at.x - anchor.x / zoomX, y: at.y - anchor.y / zoomY }, world);
}
