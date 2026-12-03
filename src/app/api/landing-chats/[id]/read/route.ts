/**
 * POST /api/landing-chats/[id]/read — the thread was read: its unread count back to zero, and the reader's notices of
 * «رسائل اللاندينج» read with it. `whatsapp.view` (reading is part of viewing).
 */
import { NextResponse } from 'next/server';
import { requirePermission } from '@/lib/auth';
import { landingScope } from '@/lib/inbox/landing-scope';
import { apiErrorResponse } from '@/lib/api-error';
import { markLandingThreadRead } from '@/lib/inbox/landing-threads';

export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const user = await requirePermission('whatsapp.view');
    // The store chosen at the top: its threads only («كل متجر يشوف رسائله»).
    const { companyId, scope } = await landingScope(user);
    const { id } = await params;
    const ok = await markLandingThreadRead(companyId, scope, user.id, id);
    if (!ok) return NextResponse.json({ error: 'المحادثة غير موجودة' }, { status: 404 });
    return NextResponse.json({ ok: true });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
