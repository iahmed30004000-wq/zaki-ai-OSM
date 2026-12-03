import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { requireContext } from '@/lib/geo-context';
import { can, requirePermission } from '@/lib/authorization';
import { apiErrorResponse } from '@/lib/api-error';
import { logAudit } from '@/lib/audit';
import { ruleFor } from '@/lib/phone-rules';
import { effectiveStatus, listConnections, pickConnection } from '@/lib/whatsapp/connection';
import {
  afterNoAnswer,
  forgetAfterNoAnswer,
  saveAfterNoAnswer,
  validateAfterNoAnswer,
} from '@/lib/whatsapp/after-no-answer';

/**
 * GET/PUT /api/settings/whatsapp-after-no-answer — «واتساب بعد لا يرد»: from the agent's WhatsApp or from the company's
 * number, per country (`after-no-answer.ts`).
 *
 * Read by whoever opens the WhatsApp settings (`whatsapp.manage`) or the system settings (`settings.view`). Written with
 * `settings.manage`, the owner's box for the company's keys, as «نظام الجولات» is: COMPANY sends from the company's number
 * in the company's name, and that is not a supervisor's choice.
 *
 * The answer carries the company's countries (by calling code, from its own Country rows) so the card draws one row per
 * country it actually works in, and whether the number is connected — until it is, every message goes from the agent's
 * WhatsApp whatever is saved here, and the card says so.
 */
type CountryRow = { dialCode: string; name: string; countryId: string; connected: boolean; number: string | null };

/**
 * Each country with THE NUMBER THAT SERVES IT (one number per country, 02/12): its own, else the company default
 * (`pickConnection`), and whether that number is connected now — so the card says per country whether «من رقم الشركة» can
 * actually leave, and from which number.
 */
async function countries(companyId: string): Promise<CountryRow[]> {
  const [rows, conns] = await Promise.all([
    db.country.findMany({ where: { companyId }, select: { id: true, code: true, name: true }, orderBy: { name: 'asc' } }),
    listConnections(companyId),
  ]);
  const seen = new Set<string>();
  const out: CountryRow[] = [];
  for (const r of rows) {
    const dialCode = ruleFor(r.code)?.dialCode;
    if (!dialCode || seen.has(dialCode)) continue;
    seen.add(dialCode);
    const conn = pickConnection(conns, r.id);
    out.push({
      dialCode,
      name: r.name,
      countryId: r.id,
      connected: (await effectiveStatus(conn)) === 'CONNECTED',
      number: conn?.phoneNumber ?? null,
    });
  }
  return out;
}

export async function GET() {
  try {
    const { user, companyId } = await requireContext();
    if (!can(user, 'whatsapp.manage') && !can(user, 'settings.view')) {
      await requirePermission('whatsapp.manage');
    }
    forgetAfterNoAnswer(companyId);
    const [setting, list] = await Promise.all([afterNoAnswer(db, companyId), countries(companyId)]);
    // `connected`: is ANY country's number connected — the card's one-line warning when none is.
    return NextResponse.json({ setting, countries: list, connected: list.some((c) => c.connected) });
  } catch (error) {
    return apiErrorResponse(error);
  }
}

export async function PUT(req: Request) {
  try {
    const { user, companyId } = await requireContext();
    await requirePermission('settings.manage');

    const body = await req.json().catch(() => null);
    const checked = validateAfterNoAnswer(body);
    if (!checked.ok) {
      return NextResponse.json({ error: checked.errorAr, errorAr: checked.errorAr, code: 'INVALID_SETTING' }, { status: 400 });
    }

    forgetAfterNoAnswer(companyId);
    const before = await afterNoAnswer(db, companyId);
    const saved = await saveAfterNoAnswer(companyId, checked.value);

    await logAudit({
      companyId,
      userId: user.id,
      action: 'WHATSAPP_AFTER_NO_ANSWER_SAVED',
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
