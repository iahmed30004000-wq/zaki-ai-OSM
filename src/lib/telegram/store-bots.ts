import crypto from 'crypto';
import { db } from '../db';
import { decryptSecret } from '../secrets';

/**
 * A STORE'S OWN TELEGRAM ORDERS BOT — «كل بلد إله لحاله … وما في أي إشي مشترك» (the owner, 2/12).
 *
 * The bot that reads the order messages was ONE for everything: Syria's and Jordan's groups through the same bot, the same
 * webhook, the same secret. A store may now have its own (`StoreTelegramBot`): its token and its webhook secret sealed with
 * the application's key, its own webhook address. This file is the door's side of it — which bot a message came through,
 * and whether that bot may speak for the store the message's chat belongs to. Saving one is
 * `app/api/telegram/store-bots/[storeId]/route.ts`; the screen is «الإعدادات ← الربط ← تلجرام ← بوت كل متجر».
 *
 * ── THE TWO RULES, AND THEY ARE THE WHOLE FEATURE ──
 *
 *   1. A store's own bot speaks for THAT store only. A message it delivers from a chat that belongs to another store (or to
 *      no store) is ignored: it is never borrowed into the wrong store's orders.
 *   2. The shared bot stands down for a store that has its own. Until a store has one, the shared bot keeps working for it
 *      exactly as before — that is the migration: nothing is copied (one Telegram bot has ONE webhook, so one bot cannot be
 *      «each store's own»), nothing is deleted, and each store moves when the owner gives it its own.
 *
 * Tokens and secrets never leave this file opened except to the Telegram client; nothing here logs or returns them.
 */

/** Which bot delivered an update: the shared one («الإعدادات ← الربط»), or one store's own. */
export type TelegramVia = { bot: 'shared' } | { bot: 'store'; storeId: string };

export const SHARED_BOT: TelegramVia = { bot: 'shared' };

/** Where a store's own bot posts its updates. The store id is in the path; the secret header proves it is that bot. */
export const storeWebhookPath = (storeId: string): string => `/api/webhooks/telegram/store/${storeId}`;

/** A bot token as BotFather writes it: the bot's numeric id, a colon, the secret part. Anything else is not one. */
const TOKEN = /^(\d{5,20}):[A-Za-z0-9_-]{30,64}$/;

/** The bot's numeric id from its token (the part before «:»), or null when the text is not a bot token. Pure. */
export function botIdOf(token: string | null | undefined): string | null {
  const m = TOKEN.exec((token ?? '').trim());
  return m ? m[1] : null;
}

/** A fresh webhook secret Telegram will echo in `X-Telegram-Bot-Api-Secret-Token` (its allowed alphabet, 64 characters). */
export function newWebhookSecret(): string {
  return crypto.randomBytes(32).toString('hex');
}

/** Timing-safe: does the header carry this store's own webhook secret? False when the store has no bot or it cannot be opened. */
export async function verifyStoreBotSecret(storeId: string, header: string | null): Promise<boolean> {
  if (!header) return false;
  const row = await db.storeTelegramBot.findUnique({ where: { storeId }, select: { webhookSecretEncrypted: true } });
  if (!row) return false;
  let secret: string;
  try {
    secret = decryptSecret(row.webhookSecretEncrypted);
  } catch {
    return false;
  }
  const a = Buffer.from(secret);
  const b = Buffer.from(header);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

/** Does this store read its orders through a bot of its own? (Then the shared bot stands down for it.) */
export async function storeHasOwnBot(storeId: string): Promise<boolean> {
  const row = await db.storeTelegramBot.findUnique({ where: { storeId }, select: { id: true } });
  return !!row;
}

/**
 * MAY THE BOT THAT DELIVERED THIS MESSAGE SPEAK FOR THE STORE ITS CHAT BELONGS TO?
 *
 * `sourceStoreId` is the store of the `telegram_sources` row the chat (and topic) resolved to — the same resolution as
 * always, topic first, so a topic of store B inside a group of store A is still store B's. Null = a source with no store.
 */
export async function botMaySpeakFor(via: TelegramVia, sourceStoreId: string | null): Promise<boolean> {
  if (via.bot === 'store') return sourceStoreId === via.storeId;
  // The shared bot: every store, as before — except one that has its own now.
  if (!sourceStoreId) return true;
  return !(await storeHasOwnBot(sourceStoreId));
}
