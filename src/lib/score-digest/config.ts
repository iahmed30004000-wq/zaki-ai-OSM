import { db } from '../db';
import { updateCompanySettings } from '../company-settings';

/**
 * THE DAILY SCORE MESSAGE'S SETTINGS — one key of the company's settings JSON (`scoreDigest`), no migration.
 *
 * OFF until the owner switches it on. The bot's TOKEN is not here: it is a sealed integration setting (`TELEGRAM_SCORE_BOT_TOKEN`,
 * «الإعدادات ← الربط»). What is here is who gets the message, when, and where the bot has learned to reach him.
 */

export const MIN_HOUR = 6;

export const SCORE_DIGEST_KEY = 'scoreDigest';

export interface ScoreDigestConfig {
  enabled: boolean;
  /** Telegram username, no «@», lower case. */
  recipientUsername: string;
  /** The local hour (6–23) the message goes out, in `timezone`: the window is the local day so far, so an hour after midnight would report a day just begun. */
  hour: number;
  /** IANA zone the hour and the day are read in. */
  timezone: string;
  /** Who the bot learned when he pressed «Start» on it — never typed by a person. */
  chatId: string | null;
  /** The local day (YYYY-MM-DD) of the last message that went out, so a day is sent once. */
  lastSentDay: string | null;
  /** When the last failed try was (ISO). A failed day is tried again after `RETRY_GAP_MS`, not at every wake. */
  lastAttemptAt: string | null;
  /** Parts of a long message already sent on `progressDay`, so a retry does not send them twice. */
  progressDay: string | null;
  progressParts: number;
}

/** A failed send waits this long before the next try (the scorecard is read again each time). */
export const RETRY_GAP_MS = 30 * 60_000;

export const SCORE_DIGEST_DEFAULTS: ScoreDigestConfig = {
  enabled: false,
  recipientUsername: '',
  hour: 22,
  timezone: 'Asia/Amman',
  chatId: null,
  lastSentDay: null,
  lastAttemptAt: null,
  progressDay: null,
  progressParts: 0,
};

/** A Telegram username: 5–32 letters, digits or underscores. */
export const USERNAME_RE = /^[A-Za-z][A-Za-z0-9_]{4,31}$/;

export function cleanUsername(raw: unknown): string {
  return typeof raw === 'string' ? raw.trim().replace(/^@/, '').toLowerCase() : '';
}

export function isZone(zone: string): boolean {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: zone });
    return true;
  } catch {
    return false;
  }
}

/** Whatever is stored, made safe: a missing or broken value is the default (OFF). */
export function normalizeConfig(raw: unknown): ScoreDigestConfig {
  const r = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const username = cleanUsername(r.recipientUsername);
  const hour = typeof r.hour === 'number' && Number.isInteger(r.hour) && r.hour >= MIN_HOUR && r.hour <= 23 ? r.hour : SCORE_DIGEST_DEFAULTS.hour;
  const timezone = typeof r.timezone === 'string' && isZone(r.timezone) ? r.timezone : SCORE_DIGEST_DEFAULTS.timezone;
  return {
    enabled: r.enabled === true,
    recipientUsername: USERNAME_RE.test(username) ? username : '',
    hour,
    timezone,
    chatId: typeof r.chatId === 'string' && /^-?\d{1,20}$/.test(r.chatId) ? r.chatId : null,
    lastSentDay: typeof r.lastSentDay === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(r.lastSentDay) ? r.lastSentDay : null,
    lastAttemptAt: typeof r.lastAttemptAt === 'string' && !Number.isNaN(Date.parse(r.lastAttemptAt)) ? r.lastAttemptAt : null,
    progressDay: typeof r.progressDay === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(r.progressDay) ? r.progressDay : null,
    progressParts: typeof r.progressParts === 'number' && Number.isInteger(r.progressParts) && r.progressParts >= 0 && r.progressParts < 100 ? r.progressParts : 0,
  };
}

export function parseCompanySettings(settings: string | null | undefined): ScoreDigestConfig {
  try {
    const all = settings ? JSON.parse(settings) : {};
    return normalizeConfig(all?.[SCORE_DIGEST_KEY]);
  } catch {
    return normalizeConfig(undefined);
  }
}

export async function readConfig(companyId: string): Promise<ScoreDigestConfig> {
  const row = await db.company.findUnique({ where: { id: companyId }, select: { settings: true } });
  return parseCompanySettings(row?.settings);
}

/** Change some fields under the row lock; the rest of the company's settings are never touched. */
export async function patchConfig(companyId: string, patch: Partial<ScoreDigestConfig>): Promise<ScoreDigestConfig> {
  const next = await updateCompanySettings<ScoreDigestConfig>(companyId, SCORE_DIGEST_KEY, (current) => {
    const base = normalizeConfig(current);
    const merged = { ...base, ...patch };
    // A new person to send to means the old chat is not his.
    if (patch.recipientUsername !== undefined && patch.recipientUsername !== base.recipientUsername && patch.chatId === undefined) {
      Object.assign(merged, { chatId: null, lastAttemptAt: null, progressDay: null, progressParts: 0 });
      // Nobody to send to is not «on».
      if (!merged.recipientUsername) merged.enabled = false;
    }
    return normalizeConfig(merged);
  });
  return normalizeConfig(next);
}
