import { zonedParts, zonedTimeToInstant } from './business-calendar';

/**
 * ═══════════════════════════════════════════════════════════════════════
 * THE STORE'S DAY — ONE PLACE, FOR THE SERVER AND THE SCREENS (F-33 · A-114, A-115).
 *
 * Pure: no database, no clock of its own (the instant is a parameter), safe in a browser. The day arithmetic is the one the chart and
 * the profit screen already cut with (`eod-report.ts › dayRange`, `profit-to-date.ts › profitWindow`): a day of the store starts at
 * its own midnight in `Country.timezone`, and a clock change makes it 23 or 25 hours long, never a guess.
 *
 * Read only where «يوم التقارير بتوقيت المتجر» is on (`store-day-switch.ts`). With it off every caller keeps the cut it had: the
 * server's midnight on the server, and on a screen the UTC date the line always derived (`todayKey(now, null)` is exactly
 * `now.toISOString().slice(0, 10)`, kept so that an OFF screen sends byte-for-byte what it sent before).
 * ═══════════════════════════════════════════════════════════════════════
 */

const DAY = /^(\d{4})-(\d{2})-(\d{2})$/;
const pad = (n: number) => String(n).padStart(2, '0');

/** The store's calendar day (`yyyy-MM-dd`) of an instant. */
export function storeDayKey(at: Date, timeZone: string): string {
  const p = zonedParts(at, timeZone);
  return `${p.year}-${pad(p.month)}-${pad(p.day)}`;
}

/** `yyyy-MM-dd` moved by whole calendar days (month and year edges included). The key is returned unchanged when it is not a day. */
export function addDaysToKey(day: string, days: number): string {
  const m = DAY.exec(day);
  if (!m) return day;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]) + days));
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
}

/** `2026-13-40` has the shape of a day and is not one: the zone arithmetic would roll it into a real date and cut the wrong span. */
function isRealDay(m: RegExpExecArray): boolean {
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  return d.getUTCMonth() === Number(m[2]) - 1 && d.getUTCDate() === Number(m[3]);
}

/** The first instant of a day of the store. Null for anything that is not a real `yyyy-MM-dd`. */
export function storeDayStart(day: string, timeZone: string): Date | null {
  const m = DAY.exec(day);
  if (!m || !isRealDay(m)) return null;
  const at = zonedTimeToInstant(timeZone, Number(m[1]), Number(m[2]), Number(m[3]), 0, 0);
  return Number.isNaN(at.getTime()) ? null : at;
}

/** The LAST instant of a day of the store (the next day's first, minus a millisecond) — what an inclusive `lte` window ends on. */
export function storeDayEnd(day: string, timeZone: string): Date | null {
  if (!storeDayStart(day, timeZone)) return null;
  const next = storeDayStart(addDaysToKey(day, 1), timeZone);
  return next ? new Date(next.getTime() - 1) : null;
}

/**
 * «اليوم» on a screen: the store's day when the shell handed its zone (the switch on), else the UTC date the line has always taken.
 * `now` is a moment or a number of milliseconds, so a line that wrote `new Date(Date.now() + n).toISOString().slice(0, 10)` keeps its
 * exact old answer when the zone is null.
 */
export function todayKey(now: Date | number, timeZone: string | null | undefined): string {
  const at = new Date(now);
  return (timeZone && inZone(() => storeDayKey(at, timeZone))) || at.toISOString().slice(0, 10);
}

/**
 * A browser's `Intl` may not know a zone the server knows (an old phone, a trimmed time-zone table): it throws a RangeError. A screen
 * must not break over the day it opens on, so that answer is null and the caller falls back to the old UTC date.
 */
function inZone(read: () => string): string | null {
  try {
    return read();
  } catch {
    return null;
  }
}

/**
 * «بكرة» / «بعد N يوم» on a screen. Off (no zone): the old `(now + N × 24h).toISOString().slice(0, 10)`, exactly. On: the store's
 * today moved by N calendar days — so at 00:30 store time «بكرة» is tomorrow, not today.
 */
export function dayKeyAfter(now: Date | number, days: number, timeZone: string | null | undefined): string {
  const at = new Date(now);
  const zoned = timeZone ? inZone(() => addDaysToKey(storeDayKey(at, timeZone), days)) : null;
  return zoned ?? new Date(at.getTime() + days * 86_400_000).toISOString().slice(0, 10);
}

/** «هذا الشهر» on a screen (`yyyy-MM`): the store's month when the zone is handed, else the old UTC `toISOString().slice(0, 7)`. */
export function monthKey(now: Date | number, timeZone: string | null | undefined): string {
  return todayKey(now, timeZone).slice(0, 7);
}

/**
 * «آخر N يوم، اليوم معها» cut at the store's midnight: from the first instant of the store's day N−1 days ago to the last instant of
 * its today. The twin of the doors' `startOfLocalDay(localDayKey(from))` … `endOfLocalDay(localDayKey(now))`, for the switch on.
 */
export function lastStoreDays(now: Date, days: number, timeZone: string): { start: Date; end: Date } | null {
  const today = storeDayKey(now, timeZone);
  const start = storeDayStart(addDaysToKey(today, -(days - 1)), timeZone);
  const end = storeDayEnd(today, timeZone);
  return start && end ? { start, end } : null;
}

/**
 * «تاريخ الطلب» من … إلى … — the list's, the summary's and the arrows' one pair of bounds, inclusive of the whole closing day.
 *
 * No zone (the switch off, the default): the UTC days these three doors always cut, `from`T00:00Z … `to`T23:59:59.999Z, exactly.
 * The store's zone: the store's own days (an order at 00:30 in Amman is listed under the day it was taken); a day that is not a
 * real one gives no bound on its side.
 */
export function createdBetween(
  from: string | undefined,
  to: string | undefined,
  timeZone: string | null | undefined
): { gte?: Date; lte?: Date } {
  const createdAt: { gte?: Date; lte?: Date } = {};
  if (timeZone) {
    // The store's days. A day that is not a real one (`2026-02-30`) gives NO bound — never a UTC one beside the store's.
    const gte = from ? storeDayStart(from, timeZone) : null;
    const lte = to ? storeDayEnd(to, timeZone) : null;
    if (gte) createdAt.gte = gte;
    if (lte) createdAt.lte = lte;
    return createdAt;
  }
  if (from) createdAt.gte = new Date(`${from}T00:00:00.000Z`);
  if (to) createdAt.lte = new Date(`${to}T23:59:59.999Z`);
  return createdAt;
}

/**
 * «أكّدتها» on «شغلي», on the store's clock: the day she asked for (`?day=yyyy-MM-dd`) or the store's today when she asked for none
 * (or mistyped it), its first and last instants, and the first instant of the store's today (today's closed no-answers start there).
 * The twin of `startOfLocalDay` / `endOfLocalDay` / `localDayKey` on the server's clock, for the switch on.
 */
export function deskDayOf(
  dayAsked: string,
  now: Date,
  timeZone: string
): { day: string; from: Date; to: Date; todayStart: Date } {
  const today = storeDayKey(now, timeZone);
  const asked = DAY.test(dayAsked) && storeDayStart(dayAsked, timeZone) && storeDayEnd(dayAsked, timeZone) ? dayAsked : null;
  const day = asked ?? today;
  return { day, from: storeDayStart(day, timeZone)!, to: storeDayEnd(day, timeZone)!, todayStart: storeDayStart(today, timeZone)! };
}
