import { NextResponse } from 'next/server';
import { z } from 'zod';
import { requireContext } from '@/lib/geo-context';
import { can, requirePermission } from '@/lib/authorization';
import { apiErrorResponse } from '@/lib/api-error';
import { logAudit } from '@/lib/audit';
import { zodMessage } from '@/lib/zod-message';
import { rateLimit } from '@/lib/rate-limit';
import { lateReturnsView } from '@/lib/late-returns/view';
import { requestScan, sendNow } from '@/lib/late-returns/door';

/**
 * GET/POST /api/ops/returns/late — «المتأخر عند الشركات» on the returns screen (board task 2, `lib/late-returns/`).
 *
 * GET (`ops.returns`): one block per courier of this store whose setting is not OFF — the sheet's count, the three inside lists,
 * the last send. POST `{ providerId, action }`:
 *   · `scan` (`ops.returns`) — «افحص هلق»: the job asks the courier again on its next wake;
 *   · `send` (`ops.returns` AND `whatsapp.send`) — «ابعت هلق», after the screen's confirm: the last check's sheet to each person
 *     not yet sent to today.
 * Each press is in the audit log. Nothing here changes an order, a return, stock or money.
 */
const body = z.object({ providerId: z.string().uuid(), action: z.enum(['scan', 'send']) });

export async function GET() {
  try {
    const { user, companyId, storeId } = await requireContext();
    await requirePermission('ops.returns');
    const couriers = await lateReturnsView({ companyId, storeId, userId: user.id });
    return NextResponse.json({ couriers, maySend: can(user, 'whatsapp.send') });
  } catch (error) {
    return apiErrorResponse(error);
  }
}

export async function POST(req: Request) {
  try {
    const { user, companyId, storeId } = await requireContext();
    await requirePermission('ops.returns');
    const parsed = body.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return NextResponse.json({ error: zodMessage(parsed.error) }, { status: 400 });
    const { providerId, action } = parsed.data;
    if (action === 'send') await requirePermission('whatsapp.send');

    const rl = rateLimit(`late-returns:${companyId}:${user.id}`, 6, 60_000);
    if (!rl.allowed) return NextResponse.json({ error: `ضغطات كتير — جرّب بعد ${rl.retryAfterSec} ثانية` }, { status: 429 });

    const now = new Date();
    if (action === 'scan') {
      const r = await requestScan({ companyId, storeId, providerId, now });
      if (!r.ok) return NextResponse.json({ error: r.error }, { status: r.status });
      await logAudit({ companyId, userId: user.id, action: 'LATE_RETURNS_SCAN_REQUESTED', entity: 'DeliveryProvider', entityId: providerId, newData: { storeId } });
      return NextResponse.json({ ok: true });
    }

    const r = await sendNow({ companyId, storeId, providerId, userId: user.id, now });
    if (!r.ok) return NextResponse.json({ error: r.error }, { status: r.status });
    // The send writes its own audit line (who, how many, to whom by name, and each outcome).
    return NextResponse.json({
      ok: true,
      outcome: r.result.outcome,
      // Said in words the screen can read without matching a code: nothing was late at the courier, so nothing went.
      sheetWasEmpty: r.result.outcome === 'EMPTY',
      count: r.result.count,
      recipients: r.result.recipients.map((x) => ({ name: x.name, status: x.status, kind: x.kind ?? null })),
    });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
