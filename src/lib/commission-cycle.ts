import { zonedParts, zonedTimeToInstant } from './business-calendar';

/**
 * A SPAN OF «كل N يوم», COUNTED FROM A KNOWN START (ج٢ of the commission plan).
 *
 * The fixed spans (day / week / month) cannot say «every two weeks». A rule that does says how many days (`periodDays`) and the day the first span began
 * (`periodAnchor`); the spans are then [anchor + k·N, anchor + (k+1)·N) in the STORE'S own calendar, so the same instants fall in the same span whatever the
 * server's clock says. A span is paid only once it has MATURED — `settleLagDays` after its end — because a delivery rate or a delivered count is not final
 * while parcels are still on the road. Pure: no clock, no database; the instant is a parameter.
 *
 * Every number here is the rule's own data. These three are only what the editor PRE-FILLS (the owner's decision of 2026-12-11), never what the engine assumes
 * for a rule that names none: a rule with this period and no anchor is refused at the door.
 */
export const EVERY_N_DAYS = 'EVERY_N_DAYS';
export const DEFAULT_PERIOD_DAYS = 14;
export const DEFAULT_PERIOD_ANCHOR = '2026-12-12';
export const DEFAULT_SETTLE_LAG_DAYS = 10;
export const PERIOD_DAYS_BOUNDS = { min: 2, max: 366 } as const;
export const SETTLE_LAG_BOUNDS = { min: 0, max: 60 } as const;

const DAY_MS = 86_400_000;

export interface CycleRule {
  periodDays: number | null;
  /** A calendar date (stored as UTC midnight of that date). */
  periodAnchor: Date | null;
  settleLagDays: number | null;
}

/** The store's own calendar day of an instant, as a whole number of days. */
function storeDayNumber(instant: Date, timeZone: string): number {
  const p = zonedParts(instant, timeZone);
  return Math.round(Date.UTC(p.year, p.month - 1, p.day) / DAY_MS);
}

/** The instant the store's day number begins. */
function startOfStoreDay(dayNumber: number, timeZone: string): Date {
  const d = new Date(dayNumber * DAY_MS);
  return zonedTimeToInstant(timeZone, d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate(), 0, 0);
}

/**
 * The newest span of the rule that has closed AND matured by `now`, or null while the first has not (or the rule is not a well-formed «كل N يوم» one).
 * `index` is the span's place from the anchor — it is what makes one span one entry.
 */
export function maturedCycle(rule: CycleRule, timeZone: string, now: Date): { start: Date; end: Date; index: number } | null {
  const n = rule.periodDays;
  if (!rule.periodAnchor || !n || !Number.isInteger(n) || n < PERIOD_DAYS_BOUNDS.min) return null;
  const lag = rule.settleLagDays ?? DEFAULT_SETTLE_LAG_DAYS;
  const anchor = Math.round(rule.periodAnchor.getTime() / DAY_MS);
  const today = storeDayNumber(now, timeZone);
  // The largest k whose end (anchor + (k+1)·N) plus the lag is no later than today.
  const k = Math.floor((today - lag - anchor) / n) - 1;
  if (k < 0) return null;
  return { start: startOfStoreDay(anchor + k * n, timeZone), end: startOfStoreDay(anchor + (k + 1) * n, timeZone), index: k };
}

/** Why a rule's cycle fields are not acceptable at the door — null when they are (or when the rule has no such period). */
export function cycleProblem(rule: { period?: string | null; periodDays?: number | null; periodAnchor?: string | null; settleLagDays?: number | null }): string | null {
  if (rule.period !== EVERY_N_DAYS) {
    if (rule.periodDays != null || rule.periodAnchor != null || rule.settleLagDays != null) return 'أيام الفترة وتاريخ بدايتها لقاعدة «كل N يوم» فقط';
    return null;
  }
  if (!rule.periodDays || rule.periodDays < PERIOD_DAYS_BOUNDS.min || rule.periodDays > PERIOD_DAYS_BOUNDS.max) {
    return `عدد أيام الفترة من ${PERIOD_DAYS_BOUNDS.min} إلى ${PERIOD_DAYS_BOUNDS.max}`;
  }
  if (!rule.periodAnchor) return 'حدّد يوم بداية أول فترة';
  if (rule.settleLagDays != null && (rule.settleLagDays < SETTLE_LAG_BOUNDS.min || rule.settleLagDays > SETTLE_LAG_BOUNDS.max)) {
    return `أيام الانتظار بعد نهاية الفترة من ${SETTLE_LAG_BOUNDS.min} إلى ${SETTLE_LAG_BOUNDS.max}`;
  }
  return null;
}
