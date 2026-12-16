import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { requireContext } from '@/lib/geo-context';
import { can, requirePermission } from '@/lib/authorization';
import { apiErrorResponse } from '@/lib/api-error';
import { logAudit } from '@/lib/audit';
import { DeskAnnounceNeedsTracking, deskAnnounceMode, forgetDeskAnnounceMode, saveDeskAnnounceMode } from '@/lib/apps/desk-announce';
import { DESK_ANNOUNCE_MODES, type DeskAnnounceMode } from '@/lib/apps/desk-announce-mode';

/**
 * GET/PUT /api/settings/desk-announcements — «تسليم ومرتجع المكاتب: مين بيسمع؟» (F-20, D-16), the company's option
 * (`lib/apps/desk-announce.ts`).
 *
 * OFF by default, and OFF is the desks exactly as they are today. Read by whoever sees the installed apps (`apps.view`) — the card sits
 * on «التطبيقات المثبتة», beside the log of what was sent. Turned by whoever manages the apps (`apps.manage`); the third answer also tells
 * the ad platform, so it asks the tracking key as well (`settings.tracking`, the key of the conversions it would queue) — to choose it,
 * AND to move away from it once it is stored: switching the ad platform off is a tracking decision too. The stored answer is judged
 * under the company row's lock (`saveDeskAnnounceMode`).
 *
 * The body is `{ mode }` and nothing else.
 */
export async function GET() {
  try {
    const { companyId } = await requireContext();
    await requirePermission('apps.view');
    // The settings card reads the stored answer, never the desks' few-second cache (and refreshes that cache as it reads).
    forgetDeskAnnounceMode(companyId);
    return NextResponse.json({ mode: await deskAnnounceMode(db, companyId) });
  } catch (error) {
    return apiErrorResponse(error);
  }
}

export async function PUT(req: Request) {
  try {
    const { user, companyId } = await requireContext();
    await requirePermission('apps.manage');

    const body = (await req.json().catch(() => null)) as { mode?: unknown } | null;
    const mode = body?.mode;
    if (!body || typeof mode !== 'string' || !(DESK_ANNOUNCE_MODES as readonly string[]).includes(mode) || Object.keys(body).some((k) => k !== 'mode')) {
      const errorAr = 'اختار وحدة من التلات: ما حدا · التطبيقات بس · التطبيقات ومنصة الإعلانات.';
      return NextResponse.json({ error: errorAr, errorAr, code: 'INVALID_MODE' }, { status: 400 });
    }
    const mayTellAdPlatform = can(user, 'settings.tracking');
    let saved: Awaited<ReturnType<typeof saveDeskAnnounceMode>>;
    try {
      saved = await saveDeskAnnounceMode(companyId, mode as DeskAnnounceMode, mayTellAdPlatform);
    } catch (e) {
      if (!(e instanceof DeskAnnounceNeedsTracking)) throw e;
      const errorAr = 'تبليغ منصة الإعلانات (تشغيله أو طفيه) بيحتاج صلاحية «التتبع» كمان — اطلبها من المالك.';
      return NextResponse.json({ error: errorAr, errorAr, code: 'FORBIDDEN' }, { status: 403 });
    }
    if (saved.before !== saved.after) {
      await logAudit({
        companyId,
        userId: user.id,
        action: 'DESK_ANNOUNCEMENTS_SWITCHED',
        entity: 'Company',
        entityId: companyId,
        previousData: { mode: saved.before },
        newData: { mode: saved.after },
      });
    }
    return NextResponse.json({ mode: saved.after });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
