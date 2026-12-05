import { NextResponse } from 'next/server';
import { apiErrorResponse } from '@/lib/api-error';
import { requirePermission } from '@/lib/authorization';
import { requireContext } from '@/lib/geo-context';
import { rateLimit } from '@/lib/rate-limit';
import { applyAiDecisions } from '@/lib/confirmation-center/ai-apply';
import { db } from '@/lib/db';
import { readGameNumbers } from '@/lib/game-numbers-store';
import { readAiView } from '@/lib/confirmation-center/ai-view';

/**
 * POST /api/confirmation/ai-distribution/apply  { ids: string[] } — «نفّذ الاقتراح» (one id) and «خلّي الذكاء يوزّع» (the ids on her screen).
 *
 * A PERSON'S PRESS, and no model is asked here. `confirmation.supervise` + `confirmation.reassign`, then each suggestion is judged again on the desk of this
 * moment (`ai-apply.ts`): the store still in AI mode, the order still the queue's, every limit. Each id answers for itself; one refused never stops the rest.
 */

const BAD_IDS_AR = 'اختار اقتراح واحد ع الأقل من القايمة.';
const TOO_MANY = 'طلبات كتير ورا بعض — استنّى دقيقة وجرّب';
const ID = /^[0-9a-f-]{16,64}$/i;

export async function POST(req: Request) {
  try {
    const { user, companyId, storeId, country } = await requireContext();
    await requirePermission('confirmation.supervise');
    const mover = await requirePermission('confirmation.reassign');
    const limit = rateLimit(`ai-apply:${companyId}:${user.id}`, 30, 60_000);
    if (!limit.allowed) {
      return NextResponse.json({ error: TOO_MANY, errorAr: TOO_MANY, code: 'RATE_LIMITED' }, { status: 429, headers: { 'Retry-After': String(limit.retryAfterSec) } });
    }

    const body = (await req.json().catch(() => null)) as { ids?: unknown } | null;
    const ids = body && Array.isArray(body.ids) ? body.ids : null;
    if (!ids || ids.length === 0 || ids.length > (await readGameNumbers(db, companyId)).aiApplyMax || !ids.every((id): id is string => typeof id === 'string' && ID.test(id))) {
      return NextResponse.json({ error: BAD_IDS_AR, errorAr: BAD_IDS_AR, code: 'BAD_IDS' }, { status: 400 });
    }

    const results = await applyAiDecisions({ user: mover, companyId, storeId, country, now: new Date() }, ids);
    const done = results.filter((r) => r.ok).length;
    const messageAr =
      done === results.length
        ? done === 1 ? 'اتنفّذ الاقتراح.' : `اتنفّذت ${done} اقتراحات.`
        : `اتنفّذ ${done} من ${results.length}. ${results.find((r) => !r.ok)?.errorAr ?? ''}`.trim();
    const view = await readAiView({ companyId, storeId, timezone: country.timezone, now: new Date() });
    return NextResponse.json({ results, applied: done, messageAr, ai: view });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
