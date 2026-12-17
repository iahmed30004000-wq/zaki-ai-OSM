import type { SessionUser } from '@/types/auth';
import { db } from '../db';
import { servesNumber } from './company-countries';
import { whatsappHere } from './here';
import { inboxScopeWhere } from './inbox-scope';

/**
 * THE CONVERSATION, IF THIS PERSON CAN OPEN IT — the same wall as reading it (`GET /api/whatsapp/conversations/[id]`): her company,
 * the scope of her `whatsapp.view` («المسندة إليه» = hers and the unassigned ones, `inbox-scope.ts`), and «الواتساب للأردن بس»
 * (`here.ts`: the store she stands in, and a number of a served country). Null = «غير موجودة» (never says which wall stopped it).
 *
 * Read by the doors that hang something on a conversation she has open — its internal notes and «أنا بتابعها» — so a note or a
 * follow cannot reach a conversation the inbox would not show her.
 */
export async function conversationInReach(user: SessionUser, companyId: string, id: string) {
  const mine = inboxScopeWhere(user);
  const conv = await db.whatsAppConversation.findFirst({
    where: { id, companyId, ...(mine ? { AND: [mine] } : {}) },
    select: {
      id: true,
      customerPhone: true,
      assignedUserId: true,
      assignedAt: true,
      assignedTo: { select: { id: true, name: true } },
    },
  });
  if (!conv) return null;
  const wh = await whatsappHere(user.id, companyId);
  if (!wh.here || !servesNumber({ only: wh.only }, conv.customerPhone)) return null;
  return conv;
}

export const CONVERSATION_NOT_FOUND_AR = 'المحادثة غير موجودة';
