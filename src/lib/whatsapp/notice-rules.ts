/**
 * WHEN A CUSTOMER'S WHATSAPP MESSAGE IS NEWS FOR SOMEBODY (`following.ts`) — kept apart so the webhook (`inbound.ts`) can ask it
 * without loading the notification machinery.
 *
 * A customer's message within `READ_QUIET_MS` of the last read is a live chat: the person on it sees it on screen, nothing rings.
 * The first unread message of a run is news; so is any later unread message once the conversation has not been read for longer
 * than the quiet window (or never) — otherwise a message that arrived inside the window would leave the count above zero and every
 * message after it unannounced until somebody opened the conversation. A person who still holds an unread notice about the
 * conversation is not told again (`tellInboundNews`): one unread notice per person per conversation, never a pile.
 */
export const READ_QUIET_MS = 5 * 60 * 1000;

/** Was the conversation read within the quiet window before `at`? */
export function readWithinQuiet(lastReadAt: Date | string | null | undefined, at: Date): boolean {
  if (!lastReadAt) return false;
  return at.getTime() - new Date(lastReadAt).getTime() < READ_QUIET_MS;
}

/** Is a customer's (non-reaction) message that brought the unread count to `unread` worth asking `tellInboundNews` about? */
export function isInboundNews(unread: number, lastReadAt: Date | string | null | undefined, at: Date): boolean {
  if (unread === 1) return true;
  return unread > 1 && !readWithinQuiet(lastReadAt, at);
}
