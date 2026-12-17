import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { requireContext } from '@/lib/geo-context';
import { requirePermission } from '@/lib/authorization';
import { apiErrorResponse } from '@/lib/api-error';
import { readReversalOwnerSwitch, reversalOwnerSwitchView, saveReversalOwnerSwitch } from '@/lib/reversal-owner-switch';

/**
 * GET/PUT /api/settings/reversal-refuses-owned — «قيد عكسي ما بيقبل حركة إلها صاحب» (`reversal-owner-switch.ts`, F-27 · A-074 · D-20 «أ»).
 *
 * OFF by default, and OFF is the wallet screen's «قيد عكسي» exactly as it is today (its dialog says what it leaves). ON, a reversal of
 * the money of a hand collection, a statement receipt, a payslip or a commission payout is refused with the sentence that names the
 * right way back.
 *
 * Gated like its neighbour on «قواعد المال», «تسوية السطور النظيفة» (`per-line-settlement`): SEEN by whoever opens the settings
 * (`settings.view`), TURNED only by whoever holds «إعدادات النظام الحسّاسة» (`settings.manage`). The body is `{ enabled: boolean }` and
 * nothing else: the moment it went on is the server's clock, and a real change is audited under the same lock as the save.
 */
export async function GET() {
  try {
    const { companyId } = await requireContext();
    await requirePermission('settings.view');
    return NextResponse.json({ reversalRefusesOwned: reversalOwnerSwitchView(await readReversalOwnerSwitch(db, companyId)) });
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

    const { saved } = await saveReversalOwnerSwitch(companyId, body.enabled, { userId: user.id });
    return NextResponse.json({ reversalRefusesOwned: reversalOwnerSwitchView(saved) });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
