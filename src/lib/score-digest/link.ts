import { getUpdates, type BotUpdate } from './bot';

/**
 * LEARNING WHO THE BOT MAY WRITE TO.
 *
 * A bot cannot message a person by his @username: it needs the chat id Telegram gives it once that person opens the bot and presses
 * «Start». So the recipient's username is what the owner types, and the chat id is what the bot LEARNS — from the private message whose
 * sender's username is the same. Nobody else's message is ever accepted, and the id is never typed by a person.
 */

/** The chat id of the last private message from `username`, or null. Pure. */
export function chatIdFor(updates: BotUpdate[], username: string): string | null {
  const wanted = username.trim().replace(/^@/, '').toLowerCase();
  if (!wanted) return null;
  let found: string | null = null;
  for (const u of updates) {
    const m = u.message;
    if (!m?.chat || m.chat.type !== 'private') continue;
    if ((m.from?.username ?? '').toLowerCase() !== wanted) continue;
    found = String(m.chat.id);
  }
  return found;
}

export type LinkOutcome = { ok: true; chatId: string } | { ok: false; reason: 'NO_TOKEN' | 'BOT_ERROR' | 'NOT_STARTED' };

/** Reads what people sent the bot and finds the recipient's chat. Updates are confirmed once read, so the bot's queue never grows. */
export async function findRecipientChat(username: string): Promise<LinkOutcome> {
  const got = await getUpdates();
  if (!got.ok) return { ok: false, reason: got.errorCode === 'NO_TOKEN' ? 'NO_TOKEN' : 'BOT_ERROR' };
  const updates = got.result ?? [];
  const chatId = chatIdFor(updates, username);
  if (updates.length > 0) {
    // Confirm what was read; a message from somebody else is discarded with it.
    const last = Math.max(...updates.map((u) => u.update_id));
    await getUpdates(last + 1);
  }
  return chatId ? { ok: true, chatId } : { ok: false, reason: 'NOT_STARTED' };
}
