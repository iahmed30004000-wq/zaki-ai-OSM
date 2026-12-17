import { db } from '../db';
import { can } from '../authorization';
import { updateCompanySettings } from '../company-settings';
import { createNotification } from '../notification';
import { resolveAudience } from '../notification-audience';
import type { SessionUser } from '@/types/auth';
import { companyCountries, servesNumber } from './company-countries';
import { inboxScopeWhere } from './inbox-scope';
import { READ_QUIET_MS, readWithinQuiet } from './notice-rules';

export { READ_QUIET_MS };

/**
 * ═══════════════════════════════════════════════════════════════════════
 * «أنا بتابعها» — WHO FOLLOWS A WHATSAPP CONVERSATION, AND WHO HEARS WHEN THE CUSTOMER WRITES (the owner, 17/12).
 *
 * The follower is the conversation's existing assignee (`assignedUserId`, «مُسندة إلى»): «أنا بتابعها» puts the person who pressed
 * it there, «اتركها» takes her off, and the supervisor's «مُسندة إلى» keeps working as before. `assignedAt` says since when.
 *
 * ── THE NOTICE ──
 *
 * A customer's message to a conversation that had nothing unread (its unread count goes 0 → 1 — once per run of unread messages,
 * never once per line, as the landing chats do) tells:
 *   · its follower, when it has one who may still read the inbox;
 *   · otherwise the holders of `whatsapp.view` (a conversation nobody follows is the pool everybody reads; one whose follower can no
 *     longer read is told to those whose inbox is not narrowed to «المسندة إليه», who are the only ones who can open it).
 * Never the message's text, the customer's name or the number: the notice says a conversation moved and links to it.
 * The bot's own messages and the staff's replies are OUTBOUND and never reach here; a reaction adds nothing unread.
 *
 * ONE UNREAD NOTICE PER PERSON PER CONVERSATION: a person who has not read the last notice about it is not told again — a later
 * message (the webhook asks again once the quiet window has passed, `notice-rules.ts`) never piles a second one on the first.
 *
 * QUIET WHILE IT IS BEING READ: a conversation somebody opened and read within `READ_QUIET_MS` (`lastReadAt`, written by the read
 * door) is a live chat — the person on it sees the message on screen, so nothing rings. A screen left open on it reads every new
 * message within seconds (the inbox marks it read), which keeps the conversation quiet for as long as the chat goes on; and opening
 * or reading a conversation marks its notices read (`clearConversationNotices`), so a notice that rang anyway goes out of the bell.
 *
 * THE READING WALL: a number of a country the company's WhatsApp does not serve (`company-countries.ts`) is news for nobody — the
 * inbox does not show it. The other half of that wall, the store each person stands in (`here.ts`), lives in her own cookie and
 * cannot be read after the response: the notice carries no store, and the link opens «مش لهالمتجر» for whoever stands elsewhere.
 *
 * ── THE SWITCH ── «إشعار رسائل واتساب للمتابِعة» (`Company.settings.whatsappFollowerNotice`)
 *
 * The owner asked for the notice, so it is ON with no choice saved. Saving it off stores `{ on: false }`; saving it on removes the
 * key. A document that cannot be read counts as ON (the owner's ask stands; a broken read never silences the inbox) — and any value
 * other than an explicit `on: false` is ON. The switch is about the customer's messages only: a supervisor handing a conversation to
 * somebody always tells her.
 * ═══════════════════════════════════════════════════════════════════════
 */
export const FOLLOWER_NOTICE_KEY = 'whatsappFollowerNotice';

export const INBOX_PATH = '/growth/whatsapp/inbox';
/** The inbox, opening this conversation (`?c=` is the inbox's own way in, the one «واتساب OMS» uses). */
export const conversationLink = (conversationId: string) => `${INBOX_PATH}?c=${encodeURIComponent(conversationId)}`;

export const INBOUND_TITLE_AR = 'رسالة واتساب جديدة';
export const INBOUND_TO_FOLLOWER_AR = 'الزبون كتب بمحادثة بتتابعيها.';
export const INBOUND_TO_VIEWERS_AR = 'الزبون كتب بمحادثة ما حدا بيتابعها — افتحيها واضغطي «أنا بتابعها».';
export const ASSIGNED_TITLE_AR = 'صارت عندك محادثة واتساب';
export const ASSIGNED_MESSAGE_AR = 'انسندتلك محادثة واتساب — رسايل الزبون الجديدة فيها بتوصلك.';
export const TAKEN_OVER_TITLE_AR = 'محادثة واتساب انتقلت';
export const takenOverMessage = (byName: string | null | undefined) =>
  `${byName || 'مشرفة'} صارت تتابع محادثة واتساب كنتِ بتتابعيها — ما عاد توصلك رسايلها.`;

/** A stored value as this build reads it: only an explicit `{ on: false }` is OFF. */
export function parseFollowerNotice(raw: unknown): boolean {
  if (raw && typeof raw === 'object' && !Array.isArray(raw) && (raw as { on?: unknown }).on === false) return false;
  return true;
}

/** The company's switch; a failed read is ON (see the head of this file). */
export async function followerNoticeOn(companyId: string): Promise<boolean> {
  try {
    const company = await db.company.findUnique({ where: { id: companyId }, select: { settings: true } });
    const all = company?.settings ? JSON.parse(company.settings) : {};
    return parseFollowerNotice(all?.[FOLLOWER_NOTICE_KEY]);
  } catch {
    return true;
  }
}

/** Save the switch under the settings lock; only this key of the document moves. ON removes the key (the default). */
export async function saveFollowerNotice(companyId: string, on: boolean): Promise<boolean> {
  const stored = await updateCompanySettings<{ on: false }>(companyId, FOLLOWER_NOTICE_KEY, () => (on ? undefined : { on: false }));
  return parseFollowerNotice(stored);
}

/**
 * A conversation the customer has just written to after everything in it was read. Kept in memory between the webhook and its
 * after-the-answer work only: the number is read for the countries wall and never written into a notice.
 */
export interface InboundNews {
  companyId: string;
  conversationId: string;
  /** Its follower at the moment the message was stored; null = nobody follows it. */
  followerId: string | null;
  /** The conversation's number (international digits), for `servesNumber` only. */
  customerPhone: string;
  /** When somebody last read it; null = never (or before 17/12). */
  lastReadAt: Date | null;
}

/** The follower, if she is still active in the company and may still read the inbox; else nobody. */
async function followerWhoMayRead(companyId: string, followerId: string | null): Promise<SessionUser[]> {
  if (!followerId) return [];
  const people = await resolveAudience({ companyId, storeId: null, audience: { userIds: [followerId] } });
  return people.filter((u) => u.id === followerId && can(u, 'whatsapp.view'));
}

/** Those of `people` who do not already hold an unread notice about this conversation (one read for all of them). */
async function notToldYet(companyId: string, link: string, people: SessionUser[]): Promise<SessionUser[]> {
  if (people.length === 0) return people;
  const holding = await db.notification.findMany({
    where: { companyId, type: 'WHATSAPP_MESSAGE', isRead: false, link, userId: { in: people.map((u) => u.id) } },
    select: { userId: true },
  });
  const told = new Set(holding.map((r) => r.userId));
  return people.filter((u) => !told.has(u.id));
}

/**
 * Tell whoever the conversation's news belongs to (see the head of this file). Runs after the webhook has answered. Never throws
 * (`createNotification` does not); answers how many people were told.
 */
export async function tellInboundNews(news: readonly InboundNews[], now: Date = new Date()): Promise<number> {
  let told = 0;
  // Read once per company within one delivery: the switch, the countries the number serves, and the inbox's people.
  const switchOf = new Map<string, Promise<boolean>>();
  const viewersOf = new Map<string, Promise<SessionUser[]>>();
  const once = <T>(m: Map<string, Promise<T>>, key: string, read: () => Promise<T>) => {
    let p = m.get(key);
    if (!p) {
      p = read();
      m.set(key, p);
    }
    return p;
  };
  for (const n of news) {
    try {
      if (readWithinQuiet(n.lastReadAt, now)) continue;
      if (!(await once(switchOf, n.companyId, () => followerNoticeOn(n.companyId)))) continue;
      if (!servesNumber(await companyCountries(db, n.companyId), n.customerPhone)) continue;
      const link = conversationLink(n.conversationId);
      const able = await followerWhoMayRead(n.companyId, n.followerId);
      if (able.length > 0) {
        // Only she is told — and not again while her last notice about it is unread.
        const follower = await notToldYet(n.companyId, link, able);
        if (follower.length === 0) continue;
        told += await createNotification({
          companyId: n.companyId,
          storeId: null,
          audience: { userIds: [n.followerId] },
          recipients: follower,
          type: 'WHATSAPP_MESSAGE',
          title: INBOUND_TITLE_AR,
          message: INBOUND_TO_FOLLOWER_AR,
          link,
        });
        continue;
      }
      const viewers = await once(viewersOf, n.companyId, () =>
        resolveAudience({ companyId: n.companyId, storeId: null, audience: { permission: 'whatsapp.view' } })
      );
      // A conversation that still names a follower (who can no longer read) is outside the inbox of «المسندة إليه»: only those
      // whose inbox is not narrowed can open it, so only they are told.
      const mayOpen = await notToldYet(n.companyId, link, n.followerId ? viewers.filter((u) => inboxScopeWhere(u) === null) : viewers);
      if (mayOpen.length === 0) continue;
      told += await createNotification({
        companyId: n.companyId,
        storeId: null,
        audience: { permission: 'whatsapp.view' },
        recipients: mayOpen,
        type: 'WHATSAPP_MESSAGE',
        title: INBOUND_TITLE_AR,
        message: INBOUND_TO_VIEWERS_AR,
        link,
      });
    } catch (e) {
      console.error('[whatsapp] the follower notice failed (non-fatal):', (e as Error)?.name || 'unknown');
    }
  }
  return told;
}

/** A supervisor gave the conversation to somebody (not herself): that person is told — whatever the switch says. */
export async function tellAssignee(opts: { companyId: string; conversationId: string; assigneeId: string; actorId: string }): Promise<number> {
  if (opts.assigneeId === opts.actorId) return 0;
  try {
    const follower = await followerWhoMayRead(opts.companyId, opts.assigneeId);
    if (follower.length === 0) return 0;
    return await createNotification({
      companyId: opts.companyId,
      storeId: null,
      audience: { userIds: [opts.assigneeId] },
      recipients: follower,
      actorId: opts.actorId,
      type: 'WHATSAPP_MESSAGE',
      title: ASSIGNED_TITLE_AR,
      message: ASSIGNED_MESSAGE_AR,
      link: conversationLink(opts.conversationId),
    });
  } catch {
    return 0;
  }
}

/**
 * A supervisor took a conversation over from its follower («أنا بتابعها» with `whatsapp.assign`): the one who followed it is told,
 * in one line — who took it, nothing about the customer.
 */
export async function tellPreviousFollower(opts: {
  companyId: string;
  conversationId: string;
  previousId: string;
  actorId: string;
  actorName: string | null | undefined;
}): Promise<number> {
  if (opts.previousId === opts.actorId) return 0;
  try {
    const was = await followerWhoMayRead(opts.companyId, opts.previousId);
    if (was.length === 0) return 0;
    return await createNotification({
      companyId: opts.companyId,
      storeId: null,
      audience: { userIds: [opts.previousId] },
      recipients: was,
      actorId: opts.actorId,
      type: 'WHATSAPP_MESSAGE',
      title: TAKEN_OVER_TITLE_AR,
      message: takenOverMessage(opts.actorName),
      link: conversationLink(opts.conversationId),
    });
  } catch {
    return 0;
  }
}

/**
 * Opening or reading a conversation puts its notices out of the bell (as the landing chats do): the reader's own, and — when nobody
 * follows it, so the notice went to the whole inbox — everybody's. Never throws: a bell that stays lit is not worth a failed read.
 */
export async function clearConversationNotices(opts: {
  companyId: string;
  conversationId: string;
  readerId: string;
  everybody: boolean;
}): Promise<number> {
  try {
    const { count } = await db.notification.updateMany({
      where: {
        companyId: opts.companyId,
        isRead: false,
        type: 'WHATSAPP_MESSAGE',
        link: conversationLink(opts.conversationId),
        ...(opts.everybody ? {} : { userId: opts.readerId }),
      },
      data: { isRead: true },
    });
    return count;
  } catch {
    return 0;
  }
}
