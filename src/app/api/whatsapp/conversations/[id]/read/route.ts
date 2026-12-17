/**
 * POST /api/whatsapp/conversations/[id]/read — mark the conversation as read
 * (resets unreadCount) and best-effort mark the latest inbound message as
 * read on Meta. whatsapp.view permission (read marking is part of viewing).
 *
 * «أنا بتابعها» (17/12): the moment is kept (`lastReadAt`) — a customer's message within minutes of it is a live chat and rings
 * nobody — and the conversation's notices leave the bell: hers, and everybody's when nobody follows it (`following.ts`).
 */
import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { requireCompanyTenant, requirePermission } from '@/lib/auth';
import { getAccessToken, getPhoneNumberId } from '@/lib/whatsapp/config';
import { markMessageRead } from '@/lib/whatsapp/cloud-api';
import { apiErrorResponse } from '@/lib/api-error';
import { inboxScopeWhere } from '@/lib/whatsapp/inbox-scope';
import { clearConversationNotices } from '@/lib/whatsapp/following';

export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const viewer = await requirePermission('whatsapp.view');
    const { companyId } = await requireCompanyTenant();
    const { id } = await params;

    const mine = inboxScopeWhere(viewer);
    const conv = await db.whatsAppConversation.findFirst({ where: { id, companyId, ...(mine ? { AND: [mine] } : {}) } });
    if (!conv) return NextResponse.json({ error: 'المحادثة غير موجودة' }, { status: 404 });

    await db.whatsAppConversation.update({ where: { id }, data: { unreadCount: 0, lastReadAt: new Date() } });
    await clearConversationNotices({ companyId, conversationId: id, readerId: viewer.id, everybody: !conv.assignedUserId });

    // Best-effort Meta read receipt (never fails the request)
    try {
      const token = await getAccessToken();
      const phoneNumberId = await getPhoneNumberId();
      const lastInbound = await db.whatsAppMessage.findFirst({
        where: { conversationId: id, direction: 'INBOUND' },
        orderBy: { createdAt: 'desc' },
      });
      if (token && phoneNumberId && lastInbound && conv.lastMessageAt) {
        await markMessageRead({ phoneNumberId, token, messageId: lastInbound.externalMessageId });
      }
    } catch {
      /* ignore */
    }
    return NextResponse.json({ ok: true });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
