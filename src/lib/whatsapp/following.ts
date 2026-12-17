import { db } from '../db';
import { can } from '../authorization';
import { updateCompanySettings } from '../company-settings';
import { createNotification } from '../notification';
import { resolveAudience } from '../notification-audience';
import type { SessionUser } from '@/types/auth';
import { inboxScopeWhere } from './inbox-scope';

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

/** A conversation the customer has just written to after everything in it was read. Ids only. */
export interface InboundNews {
  companyId: string;
  conversationId: string;
  /** Its follower at the moment the message was stored; null = nobody follows it. */
  followerId: string | null;
}

/** The follower, if she is still active in the company and may still read the inbox; else nobody. */
async function followerWhoMayRead(companyId: string, followerId: string | null): Promise<SessionUser[]> {
  if (!followerId) return [];
  const people = await resolveAudience({ companyId, storeId: null, audience: { userIds: [followerId] } });
  return people.filter((u) => u.id === followerId && can(u, 'whatsapp.view'));
}

/**
 * Tell whoever the conversation's news belongs to (see the head of this file). Runs after the webhook has answered. Never throws
 * (`createNotification` does not); answers how many people were told.
 */
export async function tellInboundNews(news: readonly InboundNews[]): Promise<number> {
  let told = 0;
  const switchOf = new Map<string, Promise<boolean>>();
  for (const n of news) {
    try {
      let on = switchOf.get(n.companyId);
      if (!on) {
        on = followerNoticeOn(n.companyId);
        switchOf.set(n.companyId, on);
      }
      if (!(await on)) continue;
      const link = conversationLink(n.conversationId);
      const follower = await followerWhoMayRead(n.companyId, n.followerId);
      if (follower.length > 0) {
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
      const viewers = await resolveAudience({ companyId: n.companyId, storeId: null, audience: { permission: 'whatsapp.view' } });
      // A conversation that still names a follower (who can no longer read) is outside the inbox of «المسندة إليه»: only those
      // whose inbox is not narrowed can open it, so only they are told.
      const mayOpen = n.followerId ? viewers.filter((u) => inboxScopeWhere(u) === null) : viewers;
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
