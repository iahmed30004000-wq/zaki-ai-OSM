/**
 * POST /api/whatsapp/conversations/[id]/assign — assign/reassign/unassign a
 * conversation. whatsapp.assign permission. Target users must belong to the
 * SAME company (tenant-scoped) — cross-company assignment is rejected.
 *
 * The assignee is the conversation's follower («أنا بتابعها», 17/12): `assignedAt` starts again when she changes, stays when the
 * same person is chosen again, and is cleared with her. A person given a conversation by somebody else is told (`tellAssignee`).
 */
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { db } from '@/lib/db';
import { requireCompanyTenant, requirePermission } from '@/lib/auth';
import { logAudit } from '@/lib/audit';
import { apiErrorResponse } from '@/lib/api-error';
import { CONVERSATION_NOT_FOUND_AR, conversationInReach } from '@/lib/whatsapp/in-reach';
import { tellAssignee } from '@/lib/whatsapp/following';
import { afterResponse } from '@/lib/notify';

const bodySchema = z.object({
  userId: z.string().min(1).max(64).nullable(),
}).strict();

export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { user, companyId } = await requireCompanyTenant();
    await requirePermission('whatsapp.assign');
    const { id } = await params;
    const body = bodySchema.parse(await req.json());

    // The same wall as reading it, its notes and «أنا بتابعها»: company, «المسندة إليه», and the served countries (`in-reach.ts`).
    const conv = await conversationInReach(user, companyId, id);
    if (!conv) return NextResponse.json({ error: CONVERSATION_NOT_FOUND_AR, errorAr: CONVERSATION_NOT_FOUND_AR }, { status: 404 });

    if (body.userId) {
      const target = await db.user.findFirst({ where: { id: body.userId, companyId } });
      if (!target) {
        // Cross-tenant or unknown user — never leaks existence
        return NextResponse.json({ error: 'الموظف غير موجود' }, { status: 400 });
      }
    }

    const updated = await db.whatsAppConversation.update({
      where: { id },
      data: {
        assignedUserId: body.userId,
        assignedAt: !body.userId ? null : body.userId === conv.assignedUserId ? (conv.assignedAt ?? new Date()) : new Date(),
      },
      include: { assignedTo: { select: { id: true, name: true } } },
    });
    logAudit({
      companyId, userId: user.id, action: 'whatsapp.conversation.assign', entity: 'WhatsAppConversation',
      entityId: id, previousData: { assignedUserId: conv.assignedUserId }, newData: { assignedUserId: body.userId },
    }).catch(() => {});
    if (body.userId && body.userId !== conv.assignedUserId) {
      const assigneeId = body.userId;
      afterResponse(() => tellAssignee({ companyId, conversationId: id, assigneeId, actorId: user.id }));
    }
    return NextResponse.json({
      ok: true,
      assignedUserId: updated.assignedUserId,
      assignedAt: updated.assignedAt,
      assignedTo: updated.assignedTo,
    });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
