import { ZOOM_MAX, type ViewAction } from '../model';

/**
 * THE ZOOM FIELD'S MATHS (RE4e; pure). The model's zoom is a factor of «ملاءمة» (RL-A): 1 = 100 % = the week on the canvas's width (or every day at its least width, when the width cannot hold that), up to
 * `ZOOM_MAX` (400 %). Under 100 % the picture would be drawn smaller than the canvas, so the field starts at 100. A change of zoom goes through the model's own `ZOOM_BY` with an anchor, so the point under
 * the anchor stays put; «ملاءمة» is `RESET_VIEWPORT`. The three levels (يوم · أسبوع · أسبوعين) are the canvas's range, not a zoom: they live in `canvas/world`.
 */
export const ZOOM_FIT = 1;

const EPS = 1e-9;
export const clampZoom = (zoom: number): number => Math.min(ZOOM_MAX, Math.max(ZOOM_FIT, zoom));
export const percentOf = (zoom: number): number => Math.round(zoom * 100);

/** Parses what was typed into the percent field («150», «150%», Arabic digits): a whole number, or null. */
export function parsePercent(text: string): number | null {
  const digits = [...text.replace(/[%٪\s]/g, '')];
  if (digits.length === 0 || !digits.every((d) => /[0-9٠-٩]/.test(d))) return null;
  return digits.reduce((n, d) => n * 10 + (d.charCodeAt(0) - (d >= '\u0660' ? 0x660 : 0x30)), 0);
}

/** The action that takes the view from `from` to `to` (clamped), anchored at a screen point; none when nothing would change. */
export function zoomTo(from: number, to: number, anchor: { x: number; y: number }): ViewAction | null {
  const target = clampZoom(to);
  return Math.abs(target - from) < EPS ? null : { type: 'ZOOM_BY', factor: target / from, anchor };
}
export const fitAction = (): ViewAction => ({ type: 'RESET_VIEWPORT' });
