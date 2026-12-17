/**
 * POST /api/whatsapp/conversations/[id]/follow `{ follow: true | false }` — «أنا بتابعها» / «اتركها» (the owner, 17/12).
 *
 * The follower is the conversation's assignee (`assignedUserId`, the same field as «مُسندة إلى»); `assignedAt` says since when. Asked
 * with `whatsapp.send` (whoever answers the customer may follow), only on a conversation she can open (`in-reach.ts`).
 *
 *   · `follow: true` on a conversation nobody follows, or her own → she follows it (her own: nothing moves, the time stays).
 *     Somebody else follows it → 409 `FOLLOWED_BY_OTHER` «بتتابعها <اسمها>», unless she holds `whatsapp.assign` (a supervisor,
 *     who could give it to herself from «مُسندة إلى» anyway): then she takes it over (the screen asks first) and the one who followed
 *     it is told in one line (`tellPreviousFollower`, no customer data). The write is conditional on the follower it
 *     read, so two presses at the same moment cannot both win: the slower one is the same 409.
 *   · `follow: false` → only her own follow is left (`NOT_YOUR_FOLLOW` for somebody else's: taking a colleague off is «مُسندة إلى»,
 *     the supervisor's). Nobody follows → nothing to do, answered as done.
 *
 * Audited as WHATSAPP_CONVERSATION_FOLLOWED / _UNFOLLOWED, with the follower before and after (ids only).
 */
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { db } from '@/lib/db';
import { requireCompanyTenant, requirePermission } from '@/lib/auth';
import { can } from '@/lib/authorization';
import { apiErrorResponse } from '@/lib/api-error';
import { logAudit } from '@/lib/audit';
import { CONVERSATION_NOT_FOUND_AR, conversationInReach } from '@/lib/whatsapp/in-reach';
import { tellPreviousFollower } from '@/lib/whatsapp/following';
import { afterResponse } from '@/lib/notify';

const bodySchema = z.object({ follow: z.boolean() }).strict();

const followedByOther = (name: string | null | undefined) => `بتتابعها ${name || 'موظفة تانية'} — ما بتقدري تاخديها.`;
const NOT_YOUR_FOLLOW_AR = 'هاي المحادثة ما بتتابعيها إنتِ — بتتركها اللي بتتابعها، أو المشرفة من «مُسندة إلى».';

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { user, companyId } = await requireCompanyTenant();
    await requirePermission('whatsapp.send');
    const { id } = await params;
    const parsed = bodySchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) {
      return NextResponse.json({ error: 'الطلب غير صالح', errorAr: 'الطلب غير صالح' }, { status: 400 });
    }
    const conv = await conversationInReach(user, companyId, id);
    if (!conv) return NextResponse.json({ error: CONVERSATION_NOT_FOUND_AR, errorAr: CONVERSATION_NOT_FOUND_AR }, { status: 404 });

    const answer = (c: { assignedUserId: string | null; assignedAt: Date | null; assignedTo: { id: string; name: string } | null }) =>
      NextResponse.json({ ok: true, assignedUserId: c.assignedUserId, assignedAt: c.assignedAt, assignedTo: c.assignedTo });

    if (parsed.data.follow) {
      if (conv.assignedUserId === user.id) return answer(conv);
      if (conv.assignedUserId && !can(user, 'whatsapp.assign')) {
        const msg = followedByOther(conv.assignedTo?.name);
        return NextResponse.json({ error: msg, errorAr: msg, code: 'FOLLOWED_BY_OTHER', follower: conv.assignedTo }, { status: 409 });
      }
      const now = new Date();
      const done = await db.whatsAppConversation.updateMany({
        where: { id: conv.id, companyId, assignedUserId: conv.assignedUserId },
        data: { assignedUserId: user.id, assignedAt: now },
      });
      if (done.count === 0) {
        // Somebody else moved it between the read and the write.
        const fresh = await db.whatsAppConversation.findFirst({
          where: { id: conv.id, companyId },
          select: { assignedTo: { select: { id: true, name: true } } },
        });
        const msg = followedByOther(fresh?.assignedTo?.name);
        return NextResponse.json({ error: msg, errorAr: msg, code: 'FOLLOWED_BY_OTHER', follower: fresh?.assignedTo ?? null }, { status: 409 });
      }
      await logAudit({
        companyId, userId: user.id, action: 'WHATSAPP_CONVERSATION_FOLLOWED', entity: 'WhatsAppConversation', entityId: conv.id,
        previousData: { assignedUserId: conv.assignedUserId }, newData: { assignedUserId: user.id },
      }).catch(() => {});
      const previousId = conv.assignedUserId;
      if (previousId) {
        afterResponse(() => tellPreviousFollower({ companyId, conversationId: conv.id, previousId, actorId: user.id, actorName: user.name }));
      }
      return answer({ assignedUserId: user.id, assignedAt: now, assignedTo: { id: user.id, name: user.name } });
    }

    if (!conv.assignedUserId) return answer(conv);
    if (conv.assignedUserId !== user.id) {
      return NextResponse.json({ error: NOT_YOUR_FOLLOW_AR, errorAr: NOT_YOUR_FOLLOW_AR, code: 'NOT_YOUR_FOLLOW' }, { status: 409 });
    }
    const left = await db.whatsAppConversation.updateMany({
      where: { id: conv.id, companyId, assignedUserId: user.id },
      data: { assignedUserId: null, assignedAt: null },
    });
    if (left.count > 0) {
      await logAudit({
        companyId, userId: user.id, action: 'WHATSAPP_CONVERSATION_UNFOLLOWED', entity: 'WhatsAppConversation', entityId: conv.id,
        previousData: { assignedUserId: user.id }, newData: { assignedUserId: null },
      }).catch(() => {});
    }
    return answer({ assignedUserId: null, assignedAt: null, assignedTo: null });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
