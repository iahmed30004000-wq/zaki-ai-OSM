import { clampViewport, fitZoomX, type Size, type Viewport as GeoViewport, type WorldSize } from '../geometry';
import { ZOOM_MAX, ZOOM_MIN, type Viewport as ModelViewport } from '../model';

/**
 * THE BRIDGE BETWEEN THE TWO VIEWPORTS (RE4c; pure). `pro/model` keeps the view's pan and zoom as three plain numbers (`x`,`y` = the screen offset of the world, `zoom` = a factor of the BASE
 * scale); `pro/geometry` works in world units per axis. The base scale is «the whole view on the screen's width» — `fitZoomX` (the week on the canvas's width, no day under `MIN_DAY_PX`) — on the time axis, and one pixel per lane unit on the other.
 * The model is the only state; this is how it is read as a geometry viewport and how a geometry gesture is written back into it.
 */

export const baseOf = (world: WorldSize, size: Size): { zoomX: number; zoomY: number } => {
  return { zoomX: fitZoomX(world, size), zoomY: 1 };
};

/**
 * The geometry viewport the model describes, kept inside the world. The base is «ملاءمة» (100 %), so the picture is never drawn smaller than it: a zoom under 1 would leave the week in a
 * strip of the canvas. Lanes that do not fill the height sit at the top (not centred under the ruler).
 */
export function geoOf(model: ModelViewport, world: WorldSize, size: Size): GeoViewport {
  const base = baseOf(world, size);
  const zoomX = base.zoomX * Math.max(1, model.zoom);
  const vp = clampViewport({ ...size, x: -model.x / zoomX, y: -model.y / base.zoomY, zoomX, zoomY: base.zoomY }, world);
  return vp.height / vp.zoomY >= world.h ? { ...vp, y: 0 } : vp;
}

/** The model viewport a geometry viewport stands for (zoom clamped to the model's limits). */
export function modelOf(geo: GeoViewport, world: WorldSize, size: Size): ModelViewport {
  const base = baseOf(world, size);
  const zoom = Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, geo.zoomX / base.zoomX));
  return { x: -geo.x * base.zoomX * zoom, y: -geo.y * base.zoomY, zoom };
}
