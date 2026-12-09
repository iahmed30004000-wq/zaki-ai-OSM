import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { requireContext } from '@/lib/geo-context';
import { can, requirePermission } from '@/lib/authorization';
import { apiErrorResponse } from '@/lib/api-error';
import { logAudit } from '@/lib/audit';
import {
  companyCountries,
  companyDialCountries,
  forgetCompanyCountries,
  saveCompanyCountries,
  validateCompanyCountries,
} from '@/lib/whatsapp/company-countries';

/**
 * GET/PUT /api/settings/whatsapp-countries — «دول رقم الشركة»: which countries the company's WhatsApp number serves
 * (`company-countries.ts`).
 *
 * Read and written by the same people as «واتساب بعد لا يرد» (its route next door): read with `whatsapp.manage` or
 * `settings.view`, written with `settings.manage` — which customers the company's number writes to in the company's name is
 * the owner's choice. The answer carries the company's countries by calling code so the card draws one box per country.
 */
export async function GET() {
  try {
    const { user, companyId } = await requireContext();
    if (!can(user, 'whatsapp.manage') && !can(user, 'settings.view')) {
      await requirePermission('whatsapp.manage');
    }
    forgetCompanyCountries(companyId);
    const [setting, countries] = await Promise.all([companyCountries(db, companyId), companyDialCountries(db, companyId)]);
    return NextResponse.json({ setting, countries });
  } catch (error) {
    return apiErrorResponse(error);
  }
}

export async function PUT(req: Request) {
  try {
    const { user, companyId } = await requireContext();
    await requirePermission('settings.manage');

    const body = await req.json().catch(() => null);
    const checked = validateCompanyCountries(body);
    if (!checked.ok) {
      return NextResponse.json({ error: checked.errorAr, errorAr: checked.errorAr, code: 'INVALID_SETTING' }, { status: 400 });
    }

    forgetCompanyCountries(companyId);
    const before = await companyCountries(db, companyId);
    const saved = await saveCompanyCountries(companyId, checked.value);

    await logAudit({
      companyId,
      userId: user.id,
      action: 'WHATSAPP_COMPANY_COUNTRIES_SAVED',
      entity: 'Company',
      entityId: companyId,
      previousData: before,
      newData: saved,
    });

    return NextResponse.json({ setting: saved });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
