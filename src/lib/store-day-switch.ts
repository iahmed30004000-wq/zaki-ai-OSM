import type { Prisma } from '@prisma/client';
import { updateCompanySettings } from './company-settings';
import { db } from './db';

type Client = Prisma.TransactionClient | typeof db;

/**
 * ═══════════════════════════════════════════════════════════════════════
 * «يوم التقارير بتوقيت المتجر» — WHERE THE SWITCH LIVES: `Company.settings.storeDayReports`.
 *
 * F-33 of the audit (A-114, A-115). «اليوم», «أمس» and every picked day of a report are cut at the SERVER's midnight (UTC) — three
 * hours after a store in Amman or Damascus starts its day. An order taken at 00:30 store time is «أمس» on the dashboard's tiles and
 * «اليوم» on the chart under them; «أكّدتها اليوم» on «شغلي» still lists yesterday while «أرقامي اليوم» has started from zero; and
 * between 00:00 and 03:00 store time the screens' «بكرة» is today. The fix moves every daily figure by that three-hour slice ONCE,
 * and the owner has not ruled on when (D-27) — so it is an OPTION, and OFF is today's cut, figure for figure.
 *
 * ON: one «اليوم» — the store's (`Country.timezone`): the reports' windows (`getDateRange(filter, timeZone)`), the campaigns' window,
 * the orders list's «تاريخ الطلب», «أكّدتها اليوم», the scorecard's window, and every client «اليوم» / «بكرة» (through the shell,
 * `StoreDayProvider`). NOTHING STORED CHANGES — only which day a displayed figure is counted on.
 *
 * The twin of `offer-follows-lines-switch.ts`: no column and no migration, `{ enabled, enabledAt }` written under the company row's
 * lock (`updateCompanySettings`), a real change audited in the same transaction, cached for a few seconds per company in this
 * process; a save replaces the cache.
 *
 * ── OFF UNLESS IT IS PLAINLY ON ──
 *
 * A missing key, a broken document, a stored value that is not a real `true` with a real date, and a read that FAILS are all OFF.
 * A switch that moves every daily figure must never turn itself on by an error.
 * ═══════════════════════════════════════════════════════════════════════
 */

export const STORE_DAY_REPORTS_KEY = 'storeDayReports';
export const STORE_DAY_REPORTS_CACHE_MS = 10_000;

export interface StoreDayReportsSwitch {
  enabled: boolean;
  /** When it went on (the SERVER's clock); null while it is off. */
  enabledAt: Date | null;
}

export const STORE_DAY_REPORTS_OFF: StoreDayReportsSwitch = { enabled: false, enabledAt: null };

interface Stored {
  enabled: boolean;
  enabledAt: string | null;
}

/**
 * ONE COPY FOR THE WHOLE PROCESS, ON `globalThis` (as `db.ts` keeps its client): the server is several bundles, each with its own copy
 * of this module, so a Map held here would be one per bundle — and the PUT's forget would reach only its own. Each entry holds the
 * read in flight, so a burst of report doors for one company costs ONE read, not one each.
 */
interface Slot {
  at: number;
  read: Promise<StoreDayReportsSwitch>;
}
const shared = globalThis as unknown as { __osmStoreDayReports?: Map<string, Slot>; __osmUsableZones?: Map<string, string | null> };
const cache = (shared.__osmStoreDayReports ??= new Map<string, Slot>());
/** Zones already checked by `Intl` — a handful per process, checked once each. */
const zones = (shared.__osmUsableZones ??= new Map<string, string | null>());
const MAX_ZONES = 200;

/** A stored value as this build understands it — anything but a plain «on, since a valid date» is off. */
export function parseStoreDayReports(raw: unknown): StoreDayReportsSwitch {
  const o = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  if (o.enabled !== true || typeof o.enabledAt !== 'string') return STORE_DAY_REPORTS_OFF;
  const when = new Date(o.enabledAt);
  return Number.isNaN(when.getTime()) ? STORE_DAY_REPORTS_OFF : { enabled: true, enabledAt: when };
}

/** The switch for this company — cached, and OFF on any failure (a missing table in a test's fake included). */
export async function storeDayReportsSwitch(
  client: Client,
  companyId: string,
  nowMs: number = Date.now()
): Promise<StoreDayReportsSwitch> {
  const hit = cache.get(companyId);
  if (hit && nowMs - hit.at < STORE_DAY_REPORTS_CACHE_MS) return hit.read;
  const read = (async (): Promise<StoreDayReportsSwitch> => {
    try {
      const company = await client.company.findUnique({ where: { id: companyId }, select: { settings: true } });
      const settings = typeof company?.settings === 'string' && company.settings ? JSON.parse(company.settings) : {};
      return parseStoreDayReports(settings?.[STORE_DAY_REPORTS_KEY]);
    } catch {
      return STORE_DAY_REPORTS_OFF;
    }
  })();
  cache.set(companyId, { at: nowMs, read });
  return read;
}

/** A zone `Intl` can cut a day in — anything else is no zone (the old cut), never a throw in the middle of a report. */
export function usableZone(timeZone: string | null | undefined): string | null {
  if (!timeZone || typeof timeZone !== 'string') return null;
  const known = zones.get(timeZone);
  if (known !== undefined) return known;
  let answer: string | null;
  try {
    new Intl.DateTimeFormat('en-CA', { timeZone }).format(0);
    answer = timeZone;
  } catch {
    answer = null;
  }
  if (zones.size >= MAX_ZONES) zones.clear();
  zones.set(timeZone, answer);
  return answer;
}

/**
 * THE ONE QUESTION EVERY REPORT DOOR ASKS: in which zone is «اليوم» cut for this company?
 *
 * The store's zone when the switch is on (and the zone is a real one); null — the server's midnight, today's cut exactly — when
 * it is off, unreadable, or the zone is not usable. Every caller hands the answer on as it is: null means «as before».
 */
export async function reportDayZone(
  client: Client,
  companyId: string,
  timeZone: string | null | undefined
): Promise<string | null> {
  const sw = await storeDayReportsSwitch(client, companyId);
  return sw.enabled ? usableZone(timeZone) : null;
}

/**
 * The same question from a door's context (`requireContext()`): the company and the store's country. A context without a country
 * (a test's fake, a door that has none) is no zone — the old cut.
 */
export async function reportDayZoneOf(ctx: { companyId: string; country?: { timezone?: string | null } | null }): Promise<string | null> {
  return reportDayZone(db, ctx.companyId, ctx.country?.timezone);
}

/** Forget what was read — a save does it before it writes (a failed save leaves no stale copy), and so may a test. */
export function forgetStoreDayReports(companyId?: string): void {
  if (companyId) cache.delete(companyId);
  else cache.clear();
}

/** A switch as the audit row and the door's answer say it. */
export function storeDayReportsView(sw: StoreDayReportsSwitch): { enabled: boolean; enabledAt: string | null } {
  return { enabled: sw.enabled, enabledAt: sw.enabledAt ? sw.enabledAt.toISOString() : null };
}

/**
 * Turn it on or off. Turning it on while it is on keeps the first moment; off clears it.
 *
 * WHAT IT WAS is read UNDER THE COMPANY ROW'S LOCK (the `change` callback of `updateCompanySettings`), and a real change is
 * audited in the SAME transaction: a change after someone else's change is always recorded against what was really there, and
 * an audit row that cannot be written takes the save back with it.
 */
export async function saveStoreDayReports(
  companyId: string,
  enabled: boolean,
  who: { userId: string | null },
  now: Date = new Date()
): Promise<{ before: StoreDayReportsSwitch; saved: StoreDayReportsSwitch }> {
  let before: StoreDayReportsSwitch = STORE_DAY_REPORTS_OFF;
  // A save that fails leaves this process's copy unproven: forget it, so the next question reads the row.
  forgetStoreDayReports(companyId);
  const stored = await updateCompanySettings<Stored>(
    companyId,
    STORE_DAY_REPORTS_KEY,
    (current) => {
      before = parseStoreDayReports(current);
      if (!enabled) return { enabled: false, enabledAt: null };
      return { enabled: true, enabledAt: (before.enabled && before.enabledAt ? before.enabledAt : now).toISOString() };
    },
    async (tx, saved) => {
      const after = parseStoreDayReports(saved);
      if (after.enabled === before.enabled) return;
      await tx.auditLog.create({
        data: {
          companyId,
          userId: who.userId,
          action: 'STORE_DAY_REPORTS_SWITCHED',
          entity: 'Company',
          entityId: companyId,
          previousData: JSON.stringify(storeDayReportsView(before)),
          newData: JSON.stringify(storeDayReportsView(after)),
        },
      });
    }
  );
  const value = parseStoreDayReports(stored);
  cache.set(companyId, { at: Date.now(), read: Promise.resolve(value) });
  return { before, saved: value };
}
