import { DAY_MINUTES } from './day-grid';

/** SNAPPING (RE4b; pure): minutes onto a grid. Every step divides the day, so a snapped minute is a multiple of the step, or the day's end. */

export const SNAP_STEPS = [1, 5, 10, 15, 30, 60] as const;
export type SnapStep = (typeof SNAP_STEPS)[number];
export type SnapMode = 'round' | 'floor' | 'ceil';

/** The narrowest a snap cell may be on screen for a hand to land in it. */
const MIN_CELL_PX = 8;

export function snapMinute(minute: number, step: number, mode: SnapMode = 'round'): number {
  if (!Number.isFinite(minute) || !(step > 0)) return 0;
  const cell = Math[mode](minute / step) * step;
  return Math.min(DAY_MINUTES, Math.max(0, cell)) + 0;
}

/** Snap both ends of a dragged span, keep at least one step between them, and stay inside the day. */
export function snapSpan(a: number, b: number, step: number): [number, number] {
  let from = snapMinute(Math.min(a, b), step);
  let to = snapMinute(Math.max(a, b), step);
  if (to <= from) to = from + step;
  if (to > DAY_MINUTES) {
    to = DAY_MINUTES;
    from = Math.min(from, DAY_MINUTES - step);
  }
  return [from, to];
}

/** The finest step whose cell is wide enough on screen at this zoom (px per minute); the coarsest when none is. */
export function snapStepFor(pxPerMinute: number): SnapStep {
  return SNAP_STEPS.find((s) => s * pxPerMinute >= MIN_CELL_PX) ?? SNAP_STEPS[SNAP_STEPS.length - 1];
}
