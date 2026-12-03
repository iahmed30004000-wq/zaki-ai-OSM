/**
 * POST /api/whatsapp/numbers/[id]/test — «اختبار» on one number: its token is asked of Meta now, and the row records the
 * answer (CONNECTED, or NEEDS_SETUP with Meta's reason in Arabic). `whatsapp.manage`. Never returns the token.
 */
import { NextResponse } from 'next/server';
import { requirePermission, tenantOf } from '@/lib/auth';
import { apiErrorResponse } from '@/lib/api-error';
import { rateLimit } from '@/lib/rate-limit';
import { testNumber } from '@/lib/whatsapp/numbers';

export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const user = await requirePermission('whatsapp.manage');
    const { companyId } = await tenantOf(user);
    const rl = rateLimit(`wa-number-test:${companyId}:${user.id}`, 6, 60 * 1000);
    if (!rl.allowed) {
      return NextResponse.json({ error: `محاولات كثيرة. أعد المحاولة بعد ${rl.retryAfterSec} ثانية` }, { status: 429 });
    }
    const { id } = await params;
    const r = await testNumber(companyId, id);
    if (!r.ok) return NextResponse.json({ ok: false, error: r.error, errorAr: r.error, code: r.code }, { status: r.status });
    return NextResponse.json({ ok: true });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
