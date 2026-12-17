/**
 * «ملاحظات داخلية» ON A WHATSAPP CONVERSATION (the owner, 17/12) — between the staff only.
 *
 *   GET  /api/whatsapp/conversations/[id]/notes   the latest 50 notes, oldest first, and `hasOlder` (`whatsapp.view`);
 *        `?beforeAt=<iso>&beforeId=<id>` = the 50 before that note («أقدم»: a cursor on (createdAt, id), so two notes of the same
 *        millisecond are neither skipped nor shown twice)
 *   POST /api/whatsapp/conversations/[id]/notes   append one (`whatsapp.send`: whoever may answer the customer may write one;
 *        at most 30 a minute per person)
 *
 * Both only on a conversation the person can open (`in-reach.ts` — the same wall as reading it); anything else is «غير موجودة».
 * Append-only, like the order notes: there is no PATCH and no DELETE, a correction is a new note. A note never leaves the building:
 * nothing sends it to Meta, the order bot or any model — in the app this door is the only reader of the table (a test holds it so;
 * the ERP's test-copy neutraliser blanks the bodies).
 * The audit row says a note was written and how long it is, never its words (they may carry what the customer said).
 */
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { db } from '@/lib/db';
import { requireCompanyTenant, requirePermission, tenantOf } from '@/lib/auth';
import { apiErrorResponse } from '@/lib/api-error';
import { logAudit } from '@/lib/audit';
import { zodMessage } from '@/lib/zod-message';
import { rateLimit } from '@/lib/rate-limit';
import { CONVERSATION_NOT_FOUND_AR, conversationInReach } from '@/lib/whatsapp/in-reach';

const bodySchema = z
  .object({ body: z.string().trim().min(2, 'الملاحظة قصيرة جدًا').max(2000, 'الملاحظة أطول من 2000 حرف') })
  .strict();

/** One page of notes; «أقدم» asks for the page before. */
const NOTES_PAGE = 50;
const NOTES_PER_MINUTE = 30;

const view = (n: { id: string; body: string; authorId: string | null; createdAt: Date; author?: { name: string } | null }) => ({
  id: n.id,
  body: n.body,
  authorId: n.authorId,
  authorName: n.author?.name ?? null,
  createdAt: n.createdAt,
});

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const viewer = await requirePermission('whatsapp.view');
    const { companyId } = await tenantOf(viewer);
    const { id } = await params;
    const conv = await conversationInReach(viewer, companyId, id);
    if (!conv) return NextResponse.json({ error: CONVERSATION_NOT_FOUND_AR, errorAr: CONVERSATION_NOT_FOUND_AR }, { status: 404 });

    const { searchParams } = new URL(req.url);
    const beforeAt = new Date(searchParams.get('beforeAt') ?? '');
    const beforeId = searchParams.get('beforeId')?.trim() ?? '';
    const cursor =
      Number.isFinite(beforeAt.getTime()) && beforeId
        ? { OR: [{ createdAt: { lt: beforeAt } }, { createdAt: beforeAt, id: { lt: beforeId } }] }
        : null;

    const rows = await db.whatsAppConversationNote.findMany({
      where: { conversationId: conv.id, companyId, ...(cursor ? { AND: [cursor] } : {}) },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: NOTES_PAGE + 1,
      include: { author: { select: { name: true } } },
    });
    const page = rows.slice(0, NOTES_PAGE);
    return NextResponse.json({ count: page.length, hasOlder: rows.length > NOTES_PAGE, notes: page.reverse().map(view) });
  } catch (error) {
    return apiErrorResponse(error);
  }
}

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { user, companyId } = await requireCompanyTenant();
    await requirePermission('whatsapp.send');
    const rl = rateLimit(`wa-note:${user.id}`, NOTES_PER_MINUTE, 60_000);
    if (!rl.allowed) {
      const msg = `ملاحظات كثيرة ورا بعض — جرّبي بعد ${rl.retryAfterSec} ثانية.`;
      return NextResponse.json({ error: msg, errorAr: msg }, { status: 429 });
    }
    const { id } = await params;
    const conv = await conversationInReach(user, companyId, id);
    if (!conv) return NextResponse.json({ error: CONVERSATION_NOT_FOUND_AR, errorAr: CONVERSATION_NOT_FOUND_AR }, { status: 404 });

    const parsed = bodySchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) {
      const msg = zodMessage(parsed.error);
      return NextResponse.json({ error: msg, errorAr: msg }, { status: 400 });
    }

    const note = await db.whatsAppConversationNote.create({
      data: { companyId, conversationId: conv.id, body: parsed.data.body, authorId: user.id },
    });
    await logAudit({
      companyId,
      userId: user.id,
      action: 'WHATSAPP_NOTE_ADDED',
      entity: 'WhatsAppConversation',
      entityId: conv.id,
      newData: { noteId: note.id, length: note.body.length },
    }).catch(() => {});
    return NextResponse.json({ note: view({ ...note, author: { name: user.name } }) }, { status: 201 });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
