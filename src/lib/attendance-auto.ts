import type { db as Db } from './db';
import { hasFullAccess, can } from './authorization';
import type { SessionUser } from '@/types/auth';
import { shiftCalendar } from './employee-shift';
import { hhmmToMinutes } from './work-hours';
import { zonedParts } from './business-calendar';
import { markAttendance } from './attendance';

/**
 * ═══════════════════════════════════════════════════════════════════════
 * «بداية الدوام» BY ITSELF (the owner, 11/12/2026) — a girl of the confirmation desk who opens the system does not have to press «سجّل بداية دوامك».
 *
 * THE SAME RECORD, NOT A SECOND PATH: the mark is `markAttendance({kind:'CHECK_IN'})` — the very call the button's door (`/api/attendance/mark`) makes — so the desk, the
 * pull, the strip and the attendance table read it exactly as they read a pressed one. Its only difference is `source: 'AUTO'` and a note that says so. The button stays.
 *
 * WHEN: the header's own read of the day (`GET /api/attendance/mark`, drawn on every page of the system, so the first page she opens each day) finds that she has NO
 * CHECK_IN and NO CHECK_OUT today. A day she has already ended (CHECK_OUT) is never re-opened for her, and a day she already opened is never opened twice.
 * WHO: whoever can pull in the store (`confirmation.pull`) and is not the full-access owner — the desk's own definition (`desk-context.ts`).
 * SHIFT: inside HER window (her own shift, else the country's) when it can be read; a minute outside it records nothing. No readable window = no limit.
 *
 * THE STORE'S SWITCH: `Company.settings.confirmationAutoCheckIn.stores[storeId].enabled` — a key of its own, per store; NOTHING SAVED = ON (the owner asked for it). Unreadable
 * fails closed (off) and is never written over. Not cached: «إطفاء» reaches the next page. Server only; nothing of a customer or an order is read.
 * ═══════════════════════════════════════════════════════════════════════
 */
export const AUTO_CHECK_IN_KEY = 'confirmationAutoCheckIn';
export const AUTO_CHECK_IN_NOTE = 'بداية دوام تلقائية عند فتح النظام';

type Raw = Record<string, unknown>;
const isObject = (v: unknown): v is Raw => typeof v === 'object' && v !== null && !Array.isArray(v);

function wholeOf(text: string | null | undefined): Raw | null {
  if (!text) return {};
  try {
    const parsed: unknown = JSON.parse(text);
    return isObject(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

function partsOf(all: Raw, storeId: string): { root: Raw; stores: Raw; own: Raw } | null {
  const root = all[AUTO_CHECK_IN_KEY] ?? {};
  if (!isObject(root)) return null;
  const stores = root.stores ?? {};
  if (!isObject(stores)) return null;
  const own = stores[storeId] ?? {};
  return isObject(own) ? { root, stores, own } : null;
}

/** On for this store? Nothing saved = on; a value this build cannot read = off. */
export function autoCheckInOf(settings: string | null | undefined, storeId: string): { enabled: boolean; unreadable: boolean } {
  const all = wholeOf(settings);
  const parts = all && partsOf(all, storeId);
  if (!parts || (parts.own.enabled !== undefined && typeof parts.own.enabled !== 'boolean')) return { enabled: false, unreadable: true };
  return { enabled: parts.own.enabled !== false, unreadable: false };
}

export async function readAutoCheckIn(client: typeof Db, companyId: string, storeId: string): Promise<{ enabled: boolean; unreadable: boolean }> {
  const company = await client.company.findUnique({ where: { id: companyId }, select: { settings: true } });
  return autoCheckInOf(company?.settings, storeId);
}

export class AutoCheckInUnreadable extends Error {
  constructor() {
    super('AUTO_CHECK_IN_UNREADABLE');
    this.name = 'AutoCheckInUnreadable';
  }
}

/** Set one store's switch under the company's settings row lock; every other key and store is written back as it was read. Throws rather than write over what it cannot read. */
export function setAutoCheckIn(client: typeof Db, companyId: string, storeId: string, enabled: boolean): Promise<{ written: boolean; before: boolean }> {
  return client.$transaction(async (tx) => {
    const rows = await tx.$queryRaw<{ settings: string | null }[]>`SELECT "settings" FROM "companies" WHERE "id" = ${companyId} FOR UPDATE`;
    const all = wholeOf(rows[0]?.settings);
    const parts = all && partsOf(all, storeId);
    const before = autoCheckInOf(rows[0]?.settings, storeId);
    if (!all || !parts || before.unreadable) throw new AutoCheckInUnreadable();
    if (before.enabled === enabled) return { written: false, before: before.enabled };
    all[AUTO_CHECK_IN_KEY] = { ...parts.root, v: 1, stores: { ...parts.stores, [storeId]: { ...parts.own, enabled } } };
    await tx.company.update({ where: { id: companyId }, data: { settings: JSON.stringify(all) } });
    return { written: true, before: before.enabled };
  });
}

export interface AutoCheckInAsk {
  client: typeof Db;
  user: SessionUser;
  companyId: string;
  storeId: string | null | undefined;
  country: { timezone: string; workHoursStart: string; workHoursEnd: string; weekendDays: number[] };
  /** The person's marks of the last 26 hours, any kind — the caller has read them already. */
  marks: ReadonlyArray<{ kind: string; at: Date }>;
  now: Date;
}

/** Is `minute` inside the window `start`..`end` (HH:mm)? A window that cannot be read has no limit. */
export function insideWindow(minute: number, start: unknown, end: unknown): boolean {
  const from = hhmmToMinutes(start);
  const to = hhmmToMinutes(end);
  if (from === null || to === null || to <= from) return true;
  return minute >= from && minute < to;
}

/**
 * Record the day's CHECK_IN for her when every condition holds; true when one was written. NEVER THROWS: attendance is a report, and the page that asked must still draw.
 */
export async function autoCheckInIfDue(ask: AutoCheckInAsk): Promise<boolean> {
  try {
    const { client, user, companyId, storeId, country, now } = ask;
    if (!storeId || hasFullAccess(user) || !can(user, 'confirmation.pull')) return false;
    const day = (at: Date) => {
      const p = zonedParts(at, country.timezone);
      return `${p.year}-${p.month}-${p.day}`;
    };
    const today = day(now);
    // Opened before (pressed or automatic) or ended already: nothing to open.
    if (ask.marks.some((m) => (m.kind === 'CHECK_IN' || m.kind === 'CHECK_OUT') && day(m.at) === today)) return false;
    const [mine, setting] = await Promise.all([
      client.user.findUnique({ where: { id: user.id }, select: { shiftStart: true, shiftEnd: true, restDays: true } }),
      readAutoCheckIn(client, companyId, storeId),
    ]);
    if (!setting.enabled) return false;
    const window = shiftCalendar(mine, { workHoursStart: country.workHoursStart, workHoursEnd: country.workHoursEnd, weekendDays: country.weekendDays, timezone: country.timezone });
    const local = zonedParts(now, country.timezone);
    if (!insideWindow(local.hour * 60 + local.minute, window.workHoursStart, window.workHoursEnd)) return false;
    // Two pages opened together read the same empty day: the button's own 60-second same-kind guard (`/api/attendance/mark`) keeps them to one mark.
    const lately = await client.attendanceMark.findFirst({ where: { userId: user.id, kind: 'CHECK_IN', at: { gte: new Date(now.getTime() - 60_000) } }, select: { id: true } });
    if (lately) return false;
    await markAttendance({ companyId, userId: user.id, kind: 'CHECK_IN', source: 'AUTO', note: AUTO_CHECK_IN_NOTE });
    return true;
  } catch {
    return false;
  }
}
