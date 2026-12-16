import { zonedParts, zonedTimeToInstant } from './business-calendar';

/**
 * THE MOMENT A POSTPONEMENT FROM THE DESK FALLS DUE (F-14 · A-024).
 *
 * The date field of «تأجيل» offers today, and the desk sent every postponement as 10:00 of the chosen day — so a postponement to
 * TODAY picked after ten was sent as a moment that had already passed, and the confirmation door refused it («موعد المتابعة يجب أن
 * يكون في المستقبل»): the only way through was «بكرة», and the customer who said «رنّيلي اليوم المسا» was called tomorrow.
 *
 * - Any day after today: 10:00 of that day, exactly as before (the browser's 10:00, as the desk always built it).
 * - Today — the STORE's today, read from the store's timezone on the server's clock: 10:00 of the store's today, or one hour from now,
 *   whichever is later. Accepted at any hour, and never in the past.
 * - Any other day (before today): as before — the door refuses a moment in the past, and that refusal is right.
 *
 * The hour of a postponement is the owner's question (D-10): mapping «الوقت المفضّل للعميل» to an hour is left for him. Until then it
 * is the old 10:00, with the hour from now as the floor of a same-day postponement. Pure: the clock and the zone are parameters.
 */

/** The hour a postponement to another day has always been sent at. */
export const POSTPONE_HOUR = 10;

/** A postponement to today falls due at least this long after now — the «+1 س» of the phone sheet's chips (`callbackChips`). */
export const SAME_DAY_FLOOR_MS = 60 * 60 * 1000;

const pad = (n: number) => String(n).padStart(2, '0');

/**
 * «yyyy-mm-dd» of the store's day at `nowMs`. With no zone (a screen drawn without the store's), the browser's own day — which is
 * the store's wherever the desk is used from the store's country.
 */
export function storeDayKey(nowMs: number, timeZone?: string | null): string {
  const at = new Date(nowMs);
  if (timeZone) {
    try {
      const p = zonedParts(at, timeZone);
      return `${p.year}-${pad(p.month)}-${pad(p.day)}`;
    } catch {
      // A name that is not a zone: the browser's day, below.
    }
  }
  return `${at.getFullYear()}-${pad(at.getMonth() + 1)}-${pad(at.getDate())}`;
}

/** The moment to send for a postponement to `date` («yyyy-mm-dd»), or null for a date that is not one. */
export function postponeMoment(date: string, nowMs: number, timeZone?: string | null): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  if (!m) return null;
  const at = new Date(`${date}T${pad(POSTPONE_HOUR)}:00:00`);
  if (Number.isNaN(at.getTime())) return null;
  if (date !== storeDayKey(nowMs, timeZone)) return at;
  let ten = at;
  if (timeZone) {
    try {
      ten = zonedTimeToInstant(timeZone, Number(m[1]), Number(m[2]), Number(m[3]), POSTPONE_HOUR, 0);
    } catch {
      // A name that is not a zone: the browser's 10:00, as for every other day.
    }
  }
  return new Date(Math.max(ten.getTime(), nowMs + SAME_DAY_FLOOR_MS));
}
