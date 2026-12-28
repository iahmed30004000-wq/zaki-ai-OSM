import { NextResponse } from 'next/server';
import { requireContext } from '@/lib/geo-context';
import { requirePermission } from '@/lib/authorization';
import { rateLimit } from '@/lib/rate-limit';
import { apiErrorResponse } from '@/lib/api-error';
import { downloadSheet } from '@/lib/late-returns/door';
import { SHEET_MIME } from '@/lib/late-returns/sheet';

/**
 * GET /api/ops/returns/late/sheet?providerId= — «نزّل الكشف»: the very file the courier would receive (barcode, order number, our
 * date of the return, days), from the last check, read fresh. `ops.returns`. No customer's name, phone, address or price in it.
 */
export async function GET(req: Request) {
  try {
    const { user, companyId, storeId } = await requireContext();
    await requirePermission('ops.returns');
    const rl = rateLimit(`late-returns-sheet:${companyId}:${user.id}`, 10, 60_000);
    if (!rl.allowed) return NextResponse.json({ error: `تنزيلات كتير — جرّب بعد ${rl.retryAfterSec} ثانية` }, { status: 429 });
    const providerId = new URL(req.url).searchParams.get('providerId') ?? '';
    if (!/^[0-9a-f-]{36}$/i.test(providerId)) return NextResponse.json({ error: 'شركة الشحن مش من شركات هالمتجر' }, { status: 400 });
    const r = await downloadSheet({ companyId, storeId, providerId, now: new Date() });
    if (!r.ok) return NextResponse.json({ error: r.error }, { status: r.status });
    return new NextResponse(new Uint8Array(r.bytes), {
      status: 200,
      headers: {
        'Content-Type': SHEET_MIME,
        'Content-Disposition': `attachment; filename="${r.fileName}"`,
        'Cache-Control': 'no-store',
      },
    });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
