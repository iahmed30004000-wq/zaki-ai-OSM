/**
 * GET /api/landing-chats/[id]?after=<seq> — one landing chat thread and its lines (all, or those after `after` for the
 * open thread's poll). `whatsapp.view`. 404 when it is not this company's.
 */
import { NextResponse } from 'next/server';
import { requirePermission } from '@/lib/auth';
import { landingScope } from '@/lib/inbox/landing-scope';
import { apiErrorResponse } from '@/lib/api-error';
import { readLandingThread } from '@/lib/inbox/landing-threads';

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const user = await requirePermission('whatsapp.view');
    // The store chosen at the top: its threads only («كل متجر يشوف رسائله»).
    const { companyId, scope } = await landingScope(user);
    const { id } = await params;
    const after = new URL(req.url).searchParams.get('after') || undefined;
    const found = await readLandingThread(companyId, scope, id, after);
    if (!found) return NextResponse.json({ error: 'المحادثة غير موجودة' }, { status: 404 });
    return NextResponse.json(found, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
