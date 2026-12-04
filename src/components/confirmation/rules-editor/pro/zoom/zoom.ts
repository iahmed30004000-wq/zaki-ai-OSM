import { ZOOM_MAX, ZOOM_MIN, type ViewAction } from '../model';

/**
 * THE ZOOM FIELD'S MATHS (RE4e; pure). The model's zoom is a number between `ZOOM_MIN` and `ZOOM_MAX` (25 %–400 %); the three levels are fixed points on it. A change of zoom goes
 * through the model's own `ZOOM_BY` with an anchor, so the point under the anchor stays put; «ملاءمة» is `RESET_VIEWPORT` (the whole day in view).
 */
export const ZOOM_LEVELS = [
  { key: 'DAY', labelAr: 'يوم', zoom: 1 },
  { key: 'WEEK', labelAr: 'أسبوع', zoom: 0.5 },
  { key: 'TWO_WEEKS', labelAr: 'أسبوعين', zoom: 0.25 },
] as const;
export type ZoomLevelKey = (typeof ZOOM_LEVELS)[number]['key'];

const EPS = 1e-9;
export const clampZoom = (zoom: number): number => Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, zoom));
export const percentOf = (zoom: number): number => Math.round(zoom * 100);
export const levelOf = (zoom: number): ZoomLevelKey | null => ZOOM_LEVELS.find((l) => Math.abs(l.zoom - zoom) < EPS)?.key ?? null;

/** Parses what was typed into the percent field («150», «150%», Arabic digits); null when it is not a number. */
export function parsePercent(text: string): number | null {
  const latin = text.replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))).replace('%', '').replace('٪', '').trim();
  if (!/^\d+(\.\d+)?$/.test(latin)) return null;
  return Number(latin);
}

/** The action that takes the view from `from` to `to` (clamped), anchored at a screen point; none when nothing would change. */
export function zoomTo(from: number, to: number, anchor: { x: number; y: number }): ViewAction | null {
  const target = clampZoom(to);
  return Math.abs(target - from) < EPS ? null : { type: 'ZOOM_BY', factor: target / from, anchor };
}
export const fitAction = (): ViewAction => ({ type: 'RESET_VIEWPORT' });
