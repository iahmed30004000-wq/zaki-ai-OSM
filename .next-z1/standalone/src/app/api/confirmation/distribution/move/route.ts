import { NextRequest, NextResponse } from 'next/server';
import { apiErrorResponse } from '@/lib/api-error';
import { logAudit } from '@/lib/audit';
import { requirePermission } from '@/lib/authorization';
import { requireContext } from '@/lib/geo-context';
import { assertOrderReadable } from '@/lib/rbac';
import { ORDER_NOT_FOUND } from '@/lib/order-refusals';
import { rateLimit } from '@/lib/rate-limit';
import { POST as transferDoor } from '@/app/api/orders/[id]/transfer/route';
import { DELETE as releaseDoor } from '@/app/api/orders/[id]/claim/route';
import { modeOf, readBoard } from './board';

/**
 * «التوزيع» — the BOARD's two doors (stage 4, section 2.5 A4).
 *
 * GET  → the columns: the queue + one per agent on duty now (real attendance). Keys: `confirmation.supervise` AND `team.monitor`, both
 *        before anything is read — the live agent role holds `confirmation.supervise` alone, and an agent never receives a colleague's
 *        orders (the same pair the journey door asks).
 * POST → move ONE order: `{ orderId, toUserId | null, reason? }`; `null` = back to the queue. Key: `confirmation.reassign`, asked BEFORE
 *        the order is read (403 otherwise, nothing read, nothing written).
 *
 * NO SECOND WRITE PATH. The move is made by the EXISTING guarded doors, called in-process with the caller's own session: a person is
 * handed the order by `POST /api/orders/:id/transfer`, the queue takes it back by `DELETE /api/orders/:id/claim`. Every guard those doors
 * hold (rank, who can work an order, terminal states, version check, hand limit's pull rule, the key each one asks) still decides, and a
 * refusal is passed through as it came. This file adds exactly one thing: when the store runs RULES or AI, a hand move is an OVERRIDE of
 * the system's own decision and is written to the audit log — actor, time, from, to. In MANUAL a move is a plain assignment (the transfer
 * door's own audit row is all there is). Money, status and order creation are never touched.
 */

const WINDOW_MS = 60_000;
const READS = 60;
const MOVES = 60;
const TOO_MANY = 'طلبات كتير ورا بعض — استنّى دقيقة وجرّب';
const BAD = 'اختاري الطلب والموظفة (أو الطابور)';
const SAME = 'الطلب أصلاً هناك';
const DEFAULT_REASON = 'نقل من لوحة التوزيع';
/** The release door's verb. The door itself asks first (its key, and a written reason for pulling another's order back); this is not a dashboard delete. */
const RELEASE_VERB = 'DELETE';
export const OVERRIDE_ACTION = 'DISTRIBUTION_OVERRIDE';

const tooMany = (retryAfterSec: number) =>
  NextResponse.json({ error: TOO_MANY, errorAr: TOO_MANY, code: 'RATE_LIMITED' }, { status: 429, headers: { 'Retry-After': String(retryAfterSec) } });

export async function GET() {
  try {
    const { user, companyId, storeId, country } = await requireContext();
    await requirePermission('confirmation.supervise');
    await requirePermission('team.monitor');
    const limit = rateLimit(`distribution-board:${user.id}`, READS, WINDOW_MS);
    if (!limit.allowed) return tooMany(limit.retryAfterSec);
    return NextResponse.json(await readBoard({ companyId, storeId, country, now: new Date() }));
  } catch (error) {
    return apiErrorResponse(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const { user, companyId, storeId } = await requireContext();
    await requirePermission('confirmation.reassign');
    const limit = rateLimit(`distribution-move:${user.id}`, MOVES, WINDOW_MS);
    if (!limit.allowed) return tooMany(limit.retryAfterSec);

    const body = (await request.json().catch(() => null)) as { orderId?: unknown; toUserId?: unknown; reason?: unknown } | null;
    const orderId = typeof body?.orderId === 'string' && body.orderId.length > 0 && body.orderId.length <= 64 ? body.orderId : null;
    const toUserId = body?.toUserId === null ? null : typeof body?.toUserId === 'string' && body.toUserId.length > 0 && body.toUserId.length <= 64 ? body.toUserId : undefined;
    if (!orderId || toUserId === undefined) return NextResponse.json({ error: BAD, errorAr: BAD, code: 'BAD_MOVE' }, { status: 400 });
    const reason = typeof body?.reason === 'string' && body.reason.trim().length >= 3 ? body.reason.trim().slice(0, 300) : DEFAULT_REASON;

    const access = await assertOrderReadable(orderId, user, { companyId, storeId });
    if (!access.allowed) return NextResponse.json({ error: ORDER_NOT_FOUND, errorAr: ORDER_NOT_FOUND }, { status: 404 });
    const from = ((access.order.claimedById as string | null) ?? null) as string | null;
    if (from === toUserId) return NextResponse.json({ error: SAME, errorAr: SAME, code: 'SAME_PLACE' }, { status: 409 });

    const params = { params: Promise.resolve({ id: orderId }) };
    const done =
      toUserId === null
        ? await releaseDoor(new Request(`http://internal/api/orders/${encodeURIComponent(orderId)}/claim?reason=${encodeURIComponent(reason)}`, { method: RELEASE_VERB }), params)
        : await transferDoor(
            new Request(`http://internal/api/orders/${encodeURIComponent(orderId)}/transfer`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ targetUserId: toUserId, reason }),
            }),
            params
          );
    // A refusal of the existing door is the answer, as it came.
    if (!done.ok) return NextResponse.json(await done.json().catch(() => ({ error: 'ما انتقل الطلب' })), { status: done.status });

    const now = new Date();
    const mode = await modeOf(companyId, storeId, now).catch(() => 'MANUAL' as const);
    const override = mode !== 'MANUAL';
    let audited = !override;
    if (override) {
      try {
        await logAudit({
          companyId,
          userId: user.id,
          action: OVERRIDE_ACTION,
          entity: 'Order',
          entityId: orderId,
          previousData: { holderId: from, mode },
          newData: { holderId: toUserId, toQueue: toUserId === null, mode, by: user.id, at: now.toISOString(), reason },
        });
        audited = true;
      } catch (e) {
        console.warn('[distribution/move] the override could not be written to the audit log:', e instanceof Error ? e.name : 'unknown');
      }
    }
    return NextResponse.json({ success: true, mode, override, audited });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
