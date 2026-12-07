import { dayIn } from '@/lib/real-date';
import { dayRange } from '@/lib/eod-report';

/**
 * «الألوان الحقيقية» — WHEN THE BUTTON EXISTS (the owner, 7/12).
 *
 * The store has ONE cut-off date (`Store.realColoursBefore`, empty = the button is hidden everywhere). An order is open to it
 * when it was CONFIRMED on a calendar day BEFORE the cut-off's day — both read as days in the STORE's timezone, never the
 * server's or the browser's. An order confirmed on the cut-off day or after, an order never confirmed, and a store with no date
 * are all «hidden». Pure.
 */
export function realColoursOpen(p: { cutoff: Date | null | undefined; confirmedAt: Date | null | undefined; timeZone: string }): boolean {
  if (!p.cutoff || !p.confirmedAt) return false;
  return dayIn(p.confirmedAt, p.timeZone) < dayIn(p.cutoff, p.timeZone);
}

/** A date typed as «yyyy-mm-dd» → the instant stored: the middle of that day in the store's timezone (so it reads back as that day). */
export function cutoffFromDay(day: string, timeZone: string): Date | null {
  const r = dayRange(day, timeZone);
  if (!r) return null;
  return new Date((r.start.getTime() + r.end.getTime()) / 2);
}
