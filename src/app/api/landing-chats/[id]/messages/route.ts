/**
 * POST /api/landing-chats/[id]/messages — a staff reply in a landing chat thread. The first one pauses the bot for the
 * thread until «رجّع للبوت». Zaki pages picks it up within seconds and shows it in the customer's chat window under
 * «فريق الدعم». `whatsapp.send`, the conversations' own permission to answer. The text is never logged.
 */
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { requirePermission } from '@/lib/auth';
import { requireContext } from '@/lib/geo-context';
import { apiErrorResponse } from '@/lib/api-error';
import { replyAsStaff } from '@/lib/inbox/landing-threads';

const bodySchema = z.object({ text: z.string().trim().min(1).max(2000) }).strict();

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const user = await requirePermission('whatsapp.send');
    // The store she stands in is the wall (F-12, A-124): her store's threads, and a thread of no store only if she enters every store.
    const { companyId, storeId, seesAllStores } = await requireContext();
    const wall = { companyId, storeId, seesAll: seesAllStores === true };
    const { id } = await params;
    const parsed = bodySchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return NextResponse.json({ error: 'الرسالة غير صالحة' }, { status: 400 });
    const r = await replyAsStaff(wall, user, id, parsed.data.text);
    if (!r.ok) return NextResponse.json({ error: r.error }, { status: r.status });
    return NextResponse.json({ message: r.message, botPaused: r.botPaused }, { status: 201 });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
