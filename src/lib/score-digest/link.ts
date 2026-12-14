import { getUpdates, sendText, type BotUpdate } from './bot';

/**
 * LEARNING WHO THE BOT MAY WRITE TO.
 *
 * A bot cannot message a person by his @username: it needs the chat id Telegram gives it once that person opens the bot and presses
 * «Start». So the recipient's username is what the owner types, and the chat id is what the bot LEARNS — from the private message whose
 * sender's username is the same. Nobody else's message is ever accepted, and the id is never typed by a person.
 */

export interface Found {
  chatId: string;
  /** The update to confirm up to (inclusive): everything after it stays in the bot's queue for whoever it belongs to. */
  updateId: number;
}

/** The chat of the last private «/start» from `username` (any other text, group, or sender is ignored), or null. Pure. */
export function chatFor(updates: BotUpdate[], username: string): Found | null {
  const wanted = username.trim().replace(/^@/, '').toLowerCase();
  if (!wanted) return null;
  let found: Found | null = null;
  for (const u of updates) {
    const m = u.message;
    if (!m?.chat || m.chat.type !== 'private') continue;
    if ((m.from?.username ?? '').toLowerCase() !== wanted) continue;
    if (!/^\/start(\s|$|@)/.test((m.text ?? '').trim())) continue;
    found = { chatId: String(m.chat.id), updateId: u.update_id };
  }
  return found;
}

/** The chat id only (kept for callers that need nothing else). */
export const chatIdFor = (updates: BotUpdate[], username: string): string | null => chatFor(updates, username)?.chatId ?? null;

export type LinkOutcome = { ok: true; chatId: string } | { ok: false; reason: 'NO_TOKEN' | 'BOT_ERROR' | 'NOT_STARTED' };

/** Reads what people sent the bot and finds the recipient's chat. Updates are confirmed once read, so the bot's queue never grows. */
export async function findRecipientChat(username: string): Promise<LinkOutcome> {
  const got = await getUpdates();
  if (!got.ok) return { ok: false, reason: got.errorCode === 'NO_TOKEN' ? 'NO_TOKEN' : 'BOT_ERROR' };
  const found = chatFor(got.result ?? [], username);
  if (!found) {
    // A full batch with no match would starve the queue (the bot is public): only then is what was read let go.
    const batch = got.result ?? [];
    if (batch.length >= 100) await getUpdates(Math.max(...batch.map((u) => u.update_id)) + 1);
    return { ok: false, reason: 'NOT_STARTED' };
  }
  // Confirm only what was read up to his «/start»: a message from somebody else, after it, is still waiting for its own turn.
  await getUpdates(found.updateId + 1);
  // The chat hears it was linked, so a wrong person who took the name is seen by the owner (who sees nothing arrive) and by himself.
  await sendText(found.chatId, 'تم ربط هالمحادثة بملخص سكور التأكيد اليومي ✓');
  return { ok: true, chatId: found.chatId };
}
