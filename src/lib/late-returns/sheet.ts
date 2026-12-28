import { buildXlsx, XLSX_CONTENT_TYPE, type Cell } from '../xlsx-writer';
import { zonedParts } from '../business-calendar';
import { daysWaitedOf } from '../age-piles';
import type { Candidate } from './candidates';

/**
 * THE SHEET THE COURIER RECEIVES — four columns and nothing else: the barcode, our order number, our date of the return, and how
 * many days since. No customer's name, phone or address, and no price: the courier needs to find the parcel, not the person.
 * The oldest first. Pure: the rows are handed in, the file comes out.
 */

export const SHEET_HEADER = ['رقم الطرد', 'رقم الطلب', 'تاريخ الرجوع', 'كم يوم'] as const;
export const SHEET_MIME = XLSX_CONTENT_TYPE;

const pad = (n: number) => String(n).padStart(2, '0');

/** A local day as YYYY-MM-DD in `timezone`. */
export function dayKeyOf(instant: Date, timezone: string): string {
  const p = zonedParts(instant, timezone);
  return `${p.year}-${pad(p.month)}-${pad(p.day)}`;
}

export function sheetRows(rows: Candidate[], now: Date, timezone: string): Cell[][] {
  return [...rows]
    .sort((a, b) => a.since.getTime() - b.since.getTime() || a.id.localeCompare(b.id))
    .map((r) => [r.trackingNumber, r.orderNumber, dayKeyOf(r.since, timezone), daysWaitedOf(r.since, now) ?? 0]);
}

export function buildSheet(rows: Candidate[], now: Date, timezone: string): { bytes: Buffer; fileName: string; count: number } {
  const body = sheetRows(rows, now, timezone);
  const bytes = buildXlsx({ name: 'مرتجعات متأخرة', header: [...SHEET_HEADER], rows: body, widths: [22, 18, 14, 8] });
  return { bytes, fileName: `late-returns-${dayKeyOf(now, timezone)}.xlsx`, count: body.length };
}
