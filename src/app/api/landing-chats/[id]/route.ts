/**
 * GET /api/landing-chats/[id]?after=<seq> — one landing chat thread and its lines (all, or those after `after` for the
 * open thread's poll). `whatsapp.view`. 404 when it is not behind her wall (another store's, or one of no store
 * for somebody who does not enter every store).
 */
import { NextResponse } from 'next/server';
import { requirePermission } from '@/lib/auth';
import { requireContext } from '@/lib/geo-context';
import { apiErrorResponse } from '@/lib/api-error';
import { readLandingThread } from '@/lib/inbox/landing-threads';

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    await requirePermission('whatsapp.view');
    // The store she stands in is the wall (F-12, A-124): her store's threads, and a thread of no store only if she enters every store.
    const { companyId, storeId, seesAllStores } = await requireContext();
    const wall = { companyId, storeId, seesAll: seesAllStores === true };
    const { id } = await params;
    const after = new URL(req.url).searchParams.get('after') || undefined;
    const found = await readLandingThread(wall, id, after);
    if (!found) return NextResponse.json({ error: 'المحادثة غير موجودة' }, { status: 404 });
    return NextResponse.json(found, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
