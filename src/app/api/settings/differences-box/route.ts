import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { requireContext } from '@/lib/geo-context';
import { requirePermission } from '@/lib/authorization';
import { apiErrorResponse } from '@/lib/api-error';
import { logAudit } from '@/lib/audit';
import {
  DIFFERENCES_LIMITS,
  differencesNumber,
  differencesSettings,
  forgetDifferencesSettings,
  saveDifferencesSettings,
  type DifferencesNumber,
} from '@/lib/differences-box-settings';
import { forgetDifferencesCount } from '@/lib/differences-box';

/**
 * GET/PUT /api/settings/differences-box — «صندوق الفروقات» (item د): the switch and its three numbers (`differences-box-settings.ts`).
 *
 * OFF and empty by default; off is the screens exactly as today. Seen with `settings.view`, saved with `settings.manage` (the owner's box
 * for the company's keys). The body is the whole form: `{ enabled, returnHandoverDays, pickupHours, missingStatementDays }`, a number
 * or null each. A number outside its limits is refused with the limits said, never stored as something else.
 */
const NUMBERS: DifferencesNumber[] = ['returnHandoverDays', 'pickupHours', 'missingStatementDays'];

export async function GET() {
  try {
    const { companyId } = await requireContext();
    await requirePermission('settings.view');
    forgetDifferencesSettings(companyId);
    return NextResponse.json({ settings: await differencesSettings(db, companyId), limits: DIFFERENCES_LIMITS });
  } catch (error) {
    return apiErrorResponse(error);
  }
}

export async function PUT(req: Request) {
  try {
    const { user, companyId } = await requireContext();
    await requirePermission('settings.manage');
    const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
    const bad = (errorAr: string) => NextResponse.json({ error: errorAr, errorAr, code: 'INVALID_SETTINGS' }, { status: 400 });
    if (!body || typeof body.enabled !== 'boolean' || Object.keys(body).some((k) => k !== 'enabled' && !NUMBERS.includes(k as DifferencesNumber))) {
      return bad('أرسل «مفعّل» والأرقام التلاتة بس.');
    }
    const next = { enabled: body.enabled, returnHandoverDays: null, pickupHours: null, missingStatementDays: null } as Record<string, unknown>;
    for (const key of NUMBERS) {
      const raw = body[key];
      if (raw === null || raw === undefined || raw === '') continue;
      const n = differencesNumber(key, raw);
      const { min, max } = DIFFERENCES_LIMITS[key];
      if (n === null) return bad(`الرقم لازم يكون عدد صحيح بين ${min} و${max}، أو فاضي.`);
      next[key] = n;
    }

    forgetDifferencesSettings(companyId);
    const before = await differencesSettings(db, companyId);
    const saved = await saveDifferencesSettings(companyId, next as never);
    forgetDifferencesCount();

    await logAudit({
      companyId,
      userId: user.id,
      action: 'DIFFERENCES_BOX_SETTINGS',
      entity: 'Company',
      entityId: companyId,
      previousData: { ...before },
      newData: { ...saved },
    });
    return NextResponse.json({ settings: saved, limits: DIFFERENCES_LIMITS });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
