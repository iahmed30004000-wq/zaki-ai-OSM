import { NextResponse } from 'next/server';
import { z } from 'zod';
import { db } from '@/lib/db';
import { requireContext } from '@/lib/geo-context';
import { can } from '@/lib/authorization';
import { apiErrorResponse } from '@/lib/api-error';
import { PieceRefusal, decideRequest } from '@/lib/piece-correction/requests';

/**
 * POST /api/piece-requests/[id]/decide { decision: 'APPROVE' | 'REJECT', note? } — `orders.piece_decide`.
 * APPROVE moves the piece's hold from its old combination to the new one (409 NO_FREE_PIECE when the new one has none free —
 * nothing moves and the request stays pending); REJECT changes nothing. Once only (409 ALREADY_DECIDED). Audited.
 */
const body = z.object({ decision: z.enum(['APPROVE', 'REJECT']), note: z.string().trim().max(300).optional() });

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const { user, companyId, storeId } = await requireContext();
    if (!can(user, 'orders.piece_decide')) {
      return NextResponse.json({ error: 'البت بطلبات تعديل الألوان ليس من صلاحيّاتك.', code: 'PIECE_DECIDE_FORBIDDEN' }, { status: 403 });
    }
    const parsed = body.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return NextResponse.json({ error: 'بيانات غير صالحة' }, { status: 400 });
    try {
      const out = await decideRequest(db, { companyId, storeId, userId: user.id, requestId: id, input: parsed.data });
      return NextResponse.json({ ok: true, status: out.status, changed: out.changes });
    } catch (e) {
      if (e instanceof PieceRefusal) return NextResponse.json(e.body, { status: e.status });
      throw e;
    }
  } catch (error) {
    return apiErrorResponse(error);
  }
}
