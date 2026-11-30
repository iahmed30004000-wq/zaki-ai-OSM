import { NextRequest, NextResponse } from 'next/server';
import { apiErrorResponse } from '@/lib/api-error';
import { requirePermission } from '@/lib/authorization';
import { requireContext } from '@/lib/geo-context';
import { rateLimit } from '@/lib/rate-limit';
import { MANUAL_BATCH_MAX } from '@/lib/confirmation-center/manual/manual-modes';
import { giveSelected, spreadQueue } from '@/lib/confirmation-center/manual/manual-door';

/**
 * POST /api/confirmation/distribution/manual/assign — the supervisor gives queue orders to an agent, or spreads the queue evenly.
 *
 *   { orderIds: string[], agentId: string }   «أعطي المحدّد لـ …»
 *   { spread: true, orderIds?: string[] }     «وزّع الطابور بالتساوي» (the selected ones, or the head of the queue) over the agents on duty who may pull
 *
 * WHO: `confirmation.reassign`, asked before the body is read (403 otherwise). The store is the session's. Every order goes through the transfer
 * door (its own key and audit line), after the queue check and the target's hand limit and no-attempt cap — see `manual-door.ts`. The «ليش» is
 * «manual assignment». Only open in the manual mode.
 */

const WRITES_PER_WINDOW = 30;
const WRITE_WINDOW_MS = 60_000;
const TOO_MANY = 'طلبات كتير ورا بعض — استنّى دقيقة وجرّب';
const BAD = 'اختاري الطلبات والموظفة';

const bad = (code = 'BAD_REQUEST', said = BAD) => NextResponse.json({ error: said, errorAr: said, code }, { status: 400 });
const ids = (v: unknown): string[] | null =>
  Array.isArray(v) && v.length > 0 && v.length <= MANUAL_BATCH_MAX && v.every((x) => typeof x === 'string' && x.length > 0 && x.length <= 64) ? (v as string[]) : null;

export async function POST(request: NextRequest) {
  try {
    const { user, companyId, storeId, country } = await requireContext();
    await requirePermission('confirmation.reassign');

    const limit = rateLimit(`distribution-manual-assign:${user.id}`, WRITES_PER_WINDOW, WRITE_WINDOW_MS);
    if (!limit.allowed) {
      return NextResponse.json({ error: TOO_MANY, errorAr: TOO_MANY, code: 'RATE_LIMITED' }, { status: 429, headers: { 'Retry-After': String(limit.retryAfterSec) } });
    }

    const body = (await request.json().catch(() => null)) as { orderIds?: unknown; agentId?: unknown; spread?: unknown } | null;
    if (!body || typeof body !== 'object') return bad();
    const ctx = { user, companyId, storeId, country };

    const outcome = body.spread === true
      ? await (async () => {
          if (body.orderIds !== undefined && !ids(body.orderIds)) return null;
          return spreadQueue(ctx, body.orderIds === undefined ? undefined : (body.orderIds as string[]));
        })()
      : await (async () => {
          const orderIds = ids(body.orderIds);
          if (!orderIds || typeof body.agentId !== 'string' || body.agentId.length === 0 || body.agentId.length > 64) return null;
          return giveSelected(ctx, orderIds, body.agentId);
        })();
    if (!outcome) return bad();
    if ('refused' in outcome && outcome.refused === true) {
      return NextResponse.json({ error: outcome.said, errorAr: outcome.said, code: outcome.code }, { status: outcome.status });
    }
    return NextResponse.json(outcome);
  } catch (error) {
    return apiErrorResponse(error);
  }
}
