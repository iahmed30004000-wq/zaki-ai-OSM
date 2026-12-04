import { clockText, dayText, weekdayOfDate } from './text';

/**
 * THE CANVAS HEADER'S LAYOUT (RL-A; pure): where each day's label and each hour tick sit, as boxes, so that NOTHING overlaps — decided from the measured pixel pitch, never from a fixed world.
 *
 * Two rows: the day labels on the first, the hour ticks on the second. A day label lives inside its day's column (a column is at least `MIN_DAY_PX` wide, so two labels never meet); a tick is
 * drawn only when the ticks of its step are `TICK_BOX` px or more apart — the step goes up (hour, 2 h, 3 h, 6 h, 12 h) until they are, and when even 12 h is too tight no tick is drawn at all.
 * Text width is an estimate (`CHAR_PX` per character): the same estimate decides what is drawn and what the tests check.
 */
export const CHAR_PX = 6.5;
export const LABEL_PAD = 6;
export const TICK_BOX = 46;
export const TICK_STEPS = [60, 120, 180, 360, 720] as const;
export const DAY_ROW = { top: 2, bottom: 20 } as const;
export const TICK_ROW = { top: 22, bottom: 38 } as const;

export interface Box {
  left: number;
  right: number;
  top: number;
  bottom: number;
}
export interface RulerDay {
  date: string;
  left: number;
  width: number;
  text: string;
  box: Box;
}
export interface RulerTick {
  key: string;
  text: string;
  left: number;
  box: Box;
}
export interface Ruler {
  days: RulerDay[];
  ticks: RulerTick[];
  /** The minutes between two ticks, or null when no step leaves room. */
  step: number | null;
}

export const intersects = (a: Box, b: Box): boolean => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;

/** The step of the ticks for a scale: the smallest one whose ticks are `TICK_BOX` apart. */
export const tickStepOf = (zoomX: number): number | null => TICK_STEPS.find((s) => s * zoomX >= TICK_BOX) ?? null;

/** Every label box of a ruler, in drawing order — what a test checks pairwise. */
export const boxesOf = (r: Ruler): Box[] => [...r.days.map((d) => d.box), ...r.ticks.map((t) => t.box)];

export function rulerOf(days: readonly { date: string; offset: number }[], x: number, zoomX: number, plotWidth: number, dayMinutes = 1440): Ruler {
  const toX = (minute: number) => (minute - x) * zoomX;
  const step = tickStepOf(zoomX);
  const out: Ruler = { days: [], ticks: [], step };
  for (const d of days) {
    const left = toX(d.offset);
    const width = dayMinutes * zoomX;
    if (left + width <= 0 || left >= plotWidth) continue;
    const text = dayText(d.date, weekdayOfDate(d.date));
    const w = Math.min(width - 2 * LABEL_PAD, text.length * CHAR_PX + 2 * LABEL_PAD);
    out.days.push({ date: d.date, left, width, text, box: { left: left + LABEL_PAD, right: left + LABEL_PAD + w, ...DAY_ROW } });
    if (step === null) continue;
    for (let m = step; m < dayMinutes; m += step) {
      const tl = left + m * zoomX;
      if (tl < 0 || tl > plotWidth) continue;
      const text2 = clockText(m);
      out.ticks.push({ key: `${d.date}|${m}`, text: text2, left: tl, box: { left: tl, right: tl + Math.min(TICK_BOX, step * zoomX), ...TICK_ROW } });
    }
  }
  return out;
}
