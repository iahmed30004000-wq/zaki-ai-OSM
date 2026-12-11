import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { requireContext } from '@/lib/geo-context';
import { can } from '@/lib/authorization';
import { apiErrorResponse } from '@/lib/api-error';
import { logAudit } from '@/lib/audit';
import { rateLimit } from '@/lib/rate-limit';
import { catalogItem } from '@/lib/permission-catalog';
import { requireModeSwitch, requireRulesView } from '@/lib/confirmation-center/rules-doors';
import { AutoCheckInUnreadable, readAutoCheckIn, setAutoCheckIn } from '@/lib/attendance-auto';

/**
 * GET/PUT /api/settings/confirmation-center/auto-check-in — «بداية الدوام تلقائياً», FOR THE CURRENT STORE (`attendance-auto.ts`).
 *
 *  · GET (`confirmation.rules_view`) → whether a confirmation girl's first page of the day records her «بداية الدوام», and whether the viewer may move it.
 *  · PUT { enabled: boolean } (`confirmation.rules_view` AND `confirmation.mode_switch`, the same two keys as the girls' flow beside it) → at once, under the settings row lock;
 *    nothing else of the company's settings moves. Saying the value it already has writes nothing. One audit row per change. Nothing saved = ON.
 */
const PRESSES_PER_WINDOW = 30;
const WINDOW_MS = 60_000;
const TOO_MANY = 'طلبات كتير ورا بعض — استنّى دقيقة وجرّب';
const UNREADABLE_AR = 'إعدادات «بداية الدوام التلقائية» المحفوظة مش مفهومة لهالنسخة، فالميزة موقّفة وما بنكتب فوقها. راجع المبرمج.';
const SWITCH_KEY = 'confirmation.mode_switch';

const refuse = (status: number, code: string, errorAr: string) => NextResponse.json({ error: errorAr, errorAr, code }, { status });

function limited(key: string) {
  const limit = rateLimit(key, PRESSES_PER_WINDOW, WINDOW_MS);
  return limit.allowed ? null : NextResponse.json({ error: TOO_MANY, errorAr: TOO_MANY, code: 'RATE_LIMITED' }, { status: 429, headers: { 'Retry-After': String(limit.retryAfterSec) } });
}

const answer = (storeId: string, enabled: boolean, canSwitch: boolean, unreadable: boolean) => ({
  autoCheckIn: { storeId, enabled, canSwitch, unreadable, switchKeyLabel: catalogItem(SWITCH_KEY)?.ar ?? SWITCH_KEY },
});

export async function GET() {
  try {
    const { user, companyId, storeId } = await requireContext();
    const viewer = await requireRulesView();
    const slow = limited(`confirmation-auto-check-in:${user.id}`);
    if (slow) return slow;
    const stored = await readAutoCheckIn(db, companyId, storeId);
    return NextResponse.json(answer(storeId, stored.enabled, can(viewer, SWITCH_KEY), stored.unreadable));
  } catch (error) {
    return apiErrorResponse(error);
  }
}

export async function PUT(req: Request) {
  try {
    const { user, companyId, storeId } = await requireContext();
    await requireModeSwitch();
    const slow = limited(`confirmation-auto-check-in-save:${user.id}`);
    if (slow) return slow;
    if (!storeId) return refuse(400, 'STORE_REQUIRED', 'اختار متجر من فوق أول.');
    const body = (await req.json().catch(() => null)) as { enabled?: unknown } | null;
    if (typeof body?.enabled !== 'boolean') return refuse(400, 'INVALID_AUTO_CHECK_IN', 'الاختيار لازم يكون تشغيل أو إطفاء.');
    const { written, before } = await setAutoCheckIn(db, companyId, storeId, body.enabled);
    if (written) {
      await logAudit({
        companyId, userId: user.id, action: 'CONFIRMATION_AUTO_CHECK_IN_SWITCHED', entity: 'Store', entityId: storeId,
        previousData: { autoCheckIn: before }, newData: { autoCheckIn: body.enabled },
      });
    }
    return NextResponse.json(answer(storeId, body.enabled, true, false));
  } catch (error) {
    if (error instanceof AutoCheckInUnreadable) return refuse(409, 'AUTO_CHECK_IN_UNREADABLE', UNREADABLE_AR);
    return apiErrorResponse(error);
  }
}
