import type { Prisma } from '@prisma/client';
import { updateCompanySettings } from './company-settings';
import type { db } from './db';

type Client = Prisma.TransactionClient | typeof db;

/**
 * ═══════════════════════════════════════════════════════════════════════
 * «صندوق الفروقات» — THE OWNER'S SWITCH AND ITS THREE NUMBERS: `Company.settings.differencesBox`.
 *
 * Item د of «تصليح المطابقة والحالات»: one box with everything after the matching that needs a person, a counter on the home page for
 * whoever reviews the matching, and a daily alert until it reads zero (`differences-box.ts`). No column and no migration — stored as
 * `{ enabled, returnHandoverDays, pickupHours, missingStatementDays }` under a row lock (`updateCompanySettings`), cached a few seconds.
 *
 * ── OFF, AND EVERY NUMBER EMPTY, UNLESS PLAINLY SET ──
 *
 * «كل مفتاح ورقم بينزل فاضي أو مطفي. القيم بيحطها أحمد من الموقع.» A missing key, a broken document, a value that is not a real
 * `true`, and a read that FAILS are all OFF: no tab, no counter, no alert — the screens exactly as they are today. A number that is not a
 * whole number inside its limits is EMPTY, and an empty number switches off the one kind it measures (the kinds read from the
 * statements' own rows need no number).
 * ═══════════════════════════════════════════════════════════════════════
 */

export const DIFFERENCES_SETTINGS_KEY = 'differencesBox';
export const DIFFERENCES_CACHE_MS = 10_000;

/** The limits of each number — a value outside them is not saved and reads as empty. */
export const DIFFERENCES_LIMITS = {
  returnHandoverDays: { min: 1, max: 60 },
  // Never under a day: a courier's «picked up» or «at the hub» writes no activity, so a short silence proves nothing.
  pickupHours: { min: 24, max: 720 },
  missingStatementDays: { min: 1, max: 120 },
} as const;

export type DifferencesNumber = keyof typeof DIFFERENCES_LIMITS;

export interface DifferencesSettings {
  enabled: boolean;
  /** «الشركة سلّمتنا المرتجع والمخزن ما استلم بعد يومين» — days. Empty: the kind is off. */
  returnHandoverDays: number | null;
  /** «دفعة مرّ عليها ٤٨ ساعة والشركة ما استلمت طرد منها» — hours. Empty: the kind is off. */
  pickupHours: number | null;
  /** «مسلَّم من أكتر من ٧ أيام وما إجا بأي كشف» — days. Empty: the kind is off. */
  missingStatementDays: number | null;
}

export const DIFFERENCES_OFF: DifferencesSettings = { enabled: false, returnHandoverDays: null, pickupHours: null, missingStatementDays: null };

/** A whole number inside its limits, or null. */
export function differencesNumber(key: DifferencesNumber, raw: unknown): number | null {
  const n = typeof raw === 'number' ? raw : typeof raw === 'string' && raw.trim() !== '' ? Number(raw) : NaN;
  const { min, max } = DIFFERENCES_LIMITS[key];
  return Number.isInteger(n) && n >= min && n <= max ? n : null;
}

/** A stored value as this build understands it. */
export function parseDifferencesSettings(raw: unknown): DifferencesSettings {
  const o = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  return {
    enabled: o.enabled === true,
    returnHandoverDays: differencesNumber('returnHandoverDays', o.returnHandoverDays),
    pickupHours: differencesNumber('pickupHours', o.pickupHours),
    missingStatementDays: differencesNumber('missingStatementDays', o.missingStatementDays),
  };
}

const cache = new Map<string, { value: DifferencesSettings; at: number }>();

/** The settings for this company — cached, and OFF on any failure. */
export async function differencesSettings(client: Client, companyId: string, nowMs: number = Date.now()): Promise<DifferencesSettings> {
  const hit = cache.get(companyId);
  if (hit && nowMs - hit.at < DIFFERENCES_CACHE_MS) return hit.value;
  let value: DifferencesSettings = DIFFERENCES_OFF;
  try {
    const company = await client.company.findUnique({ where: { id: companyId }, select: { settings: true } });
    value = parseDifferencesSettings((company?.settings ? JSON.parse(company.settings) : {})[DIFFERENCES_SETTINGS_KEY]);
  } catch {
    value = DIFFERENCES_OFF;
  }
  cache.set(companyId, { value, at: nowMs });
  return value;
}

export function forgetDifferencesSettings(companyId?: string): void {
  if (companyId) cache.delete(companyId);
  else cache.clear();
}

/** Save all four at once (the card sends the whole form). Anything not understood is stored as off / empty. */
export async function saveDifferencesSettings(companyId: string, next: DifferencesSettings): Promise<DifferencesSettings> {
  const clean = parseDifferencesSettings(next);
  const stored = await updateCompanySettings<DifferencesSettings>(companyId, DIFFERENCES_SETTINGS_KEY, () => clean);
  const value = parseDifferencesSettings(stored);
  cache.set(companyId, { value, at: Date.now() });
  return value;
}
