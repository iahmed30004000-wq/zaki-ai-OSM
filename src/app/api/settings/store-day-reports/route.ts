import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { requireContext } from '@/lib/geo-context';
import { requirePermission } from '@/lib/authorization';
import { apiErrorResponse } from '@/lib/api-error';
import { saveStoreDayReports, storeDayReportsSwitch, storeDayReportsView } from '@/lib/store-day-switch';

/**
 * GET/PUT /api/settings/store-day-reports — «يوم التقارير بتوقيت المتجر» (`store-day-switch.ts`, F-33 · A-114 · A-115 · D-27).
 *
 * OFF by default, and OFF is every report's day exactly as it is today: cut at the server's midnight (UTC).
 *
 * READ by anybody signed in to the company: one yes or no about how the company's days are cut, with no figure and no customer in
 * it. Read through the short cache, as the reports read it.
 *
 * TURNED only by whoever holds «إعدادات النظام الحسّاسة» (`settings.manage`): it moves every daily figure of every report by the
 * three-hour slice at once. The body is `{ enabled: boolean }` and nothing else: the moment it went on is the server's clock, and a
 * real change is audited under the same lock as the save.
 */
export async function GET() {
  try {
    const { companyId } = await requireContext();
    const sw = await storeDayReportsSwitch(db, companyId);
    return NextResponse.json({ storeDayReports: storeDayReportsView(sw) });
  } catch (error) {
    return apiErrorResponse(error);
  }
}

export async function PUT(req: Request) {
  try {
    const { user, companyId } = await requireContext();
    await requirePermission('settings.manage');

    const body = (await req.json().catch(() => null)) as { enabled?: unknown } | null;
    if (!body || typeof body.enabled !== 'boolean' || Object.keys(body).some((k) => k !== 'enabled')) {
      const errorAr = 'أرسل «مفعّل» نعم أو لا فقط.';
      return NextResponse.json({ error: errorAr, errorAr, code: 'INVALID_SWITCH' }, { status: 400 });
    }

    const { saved } = await saveStoreDayReports(companyId, body.enabled, { userId: user.id });
    return NextResponse.json({ storeDayReports: storeDayReportsView(saved) });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
