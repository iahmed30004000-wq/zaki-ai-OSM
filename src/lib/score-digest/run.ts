import { db } from '../db';
import { readScorecard } from '../agent-scorecard';
import { zonedParts, zonedTimeToInstant } from '../business-calendar';
import { formatDigest, dayLabel, type DigestStore, type DigestGirl } from './format';
import { patchConfig, RETRY_GAP_MS, type ScoreDigestConfig } from './config';
import { runInHeavyLane } from '../heavy-lane';
import { sendText } from './bot';
import { findRecipientChat } from './link';

/**
 * THE DAILY SCORE MESSAGE FOR ONE COMPANY — read, format, send.
 *
 * Every store of the company, one section each, with only the girls who worked THAT store (the scorecard is asked per store, so two
 * stores' girls are never added together). The day is the local day of the settings' zone, from its midnight to now. Read only; the one
 * write is the day's mark on the settings, after the message went out.
 */

const pad = (n: number) => String(n).padStart(2, '0');

export interface DigestDay {
  key: string;
  label: string;
  start: Date;
}

/** The local day `now` falls in, in `timezone`: its key, its Arabic label and its first instant. */
export function localDay(now: Date, timezone: string): DigestDay {
  const p = zonedParts(now, timezone);
  return {
    key: `${p.year}-${pad(p.month)}-${pad(p.day)}`,
    label: dayLabel(p),
    start: zonedTimeToInstant(timezone, p.year, p.month, p.day, 0, 0),
  };
}

/** True from `hour` o'clock (local) to the end of the day, when this day has not been sent. */
export function isDue(cfg: ScoreDigestConfig, now: Date): boolean {
  if (!cfg.enabled) return false;
  const p = zonedParts(now, cfg.timezone);
  if (p.hour < cfg.hour) return false;
  if (cfg.lastSentDay === localDay(now, cfg.timezone).key) return false;
  // A try that failed is not repeated at every wake: the scorecard is read again each time.
  if (cfg.lastAttemptAt && now.getTime() - Date.parse(cfg.lastAttemptAt) < RETRY_GAP_MS) return false;
  return true;
}

/** The numbers, store by store. Test and automation rows never appear; a girl is listed once per store. */
export async function buildDigest(companyId: string, cfg: ScoreDigestConfig, now: Date): Promise<{ day: DigestDay; stores: DigestStore[] }> {
  const day = localDay(now, cfg.timezone);
  const stores = await db.store.findMany({
    where: { companyId, isTest: false },
    orderBy: { name: 'asc' },
    select: { id: true, name: true, country: { select: { workHoursStart: true, workHoursEnd: true, weekendDays: true, timezone: true } } },
  });

  const out: DigestStore[] = [];
  for (const s of stores) {
    // On the reports' own connections (the heavy lane), like the scorecard screen: 22:00 is when the girls are still working.
    const card = await runInHeavyLane(() =>
      readScorecard(db, { companyId, storeId: s.id, start: day.start, end: now, calendar: s.country, grain: 'day' }, now),
    );
    const byGirl = new Map<string, DigestGirl>();
    for (const r of card.rows) {
      if (r.kind !== 'AGENT') continue;
      const g = byGirl.get(r.userId) ?? { name: r.name, pulled: 0, confirmed: 0, refused: 0 };
      g.pulled += r.claims;
      g.confirmed += r.confirmed;
      g.refused += r.rejected;
      byGirl.set(r.userId, g);
    }
    out.push({ storeName: s.name, girls: [...byGirl.values()] });
  }
  return { day, stores: out };
}

export type SendOutcome = { sent: true; parts: number } | { sent: false; reason: 'NO_RECIPIENT' | 'NOT_STARTED' | 'NO_TOKEN' | 'BOT_ERROR' };

/**
 * Sends the message to the recipient. With no chat yet the bot looks for his «Start» first; a recipient who has not pressed it is a plain
 * answer, not an error. `mark` writes the day as sent (the daily run does, the owner's test does not).
 */
export async function sendDigest(companyId: string, cfg: ScoreDigestConfig, now: Date, mark: boolean): Promise<SendOutcome> {
  if (!cfg.recipientUsername) return { sent: false, reason: 'NO_RECIPIENT' };
  let chatId = cfg.chatId;
  if (!chatId) {
    const link = await findRecipientChat(cfg.recipientUsername);
    if (!link.ok) {
      if (mark) await patchConfig(companyId, { lastAttemptAt: now.toISOString() });
      return { sent: false, reason: link.reason };
    }
    chatId = link.chatId;
    await patchConfig(companyId, { chatId });
  }

  const { day, stores } = await buildDigest(companyId, cfg, now);
  const parts = formatDigest(day.label, stores);
  // A retry of the same day resumes after the parts that already went out.
  const from = cfg.progressDay === day.key ? Math.min(cfg.progressParts, parts.length) : 0;
  for (let i = from; i < parts.length; i++) {
    const res = await sendText(chatId, parts[i]);
    if (!res.ok) {
      if (mark) await patchConfig(companyId, { lastAttemptAt: now.toISOString(), progressDay: day.key, progressParts: i });
      return { sent: false, reason: res.errorCode === 'NO_TOKEN' ? 'NO_TOKEN' : 'BOT_ERROR' };
    }
  }
  if (mark) await patchConfig(companyId, { lastSentDay: day.key, lastAttemptAt: null, progressDay: null, progressParts: 0 });
  return { sent: true, parts: parts.length };
}
