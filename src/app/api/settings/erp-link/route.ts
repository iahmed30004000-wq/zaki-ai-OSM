import { NextResponse } from 'next/server';
import { z } from 'zod';
import { requireCompanyTenant } from '@/lib/auth';
import { hasFullAccess } from '@/lib/authorization';
import { apiErrorResponse } from '@/lib/api-error';
import { changeApprovalWithoutReceipt, changeCountryMode, changeLink, changeMoneyMode, readSwitches } from '@/lib/erp/switches';

/**
 * «الربط مع الإدارة العامة» AND «وضع المخزون لكل بلد» — THE OWNER SETS THEM FROM THE SITE (S26c-5).
 *
 * GET  /api/settings/erp-link — the link (on/off, this company) and each country's mode with whether «شغّال» may be chosen and, if not, why.
 * PUT  /api/settings/erp-link — `{ kind: 'link', on }`, `{ kind: 'country', countryId, mode }` (the stock counter) or `{ kind: 'money', countryId, mode }` (the money swap, S29)
 *       (`OFF` · `SHADOW` · `ON`); answers the new state. Every change is audited.
 *
 * OWNER ONLY (every key, `hasFullAccess`): these decide whether order facts flow out and whether a stock counter is written. ON is refused (409) until the country's opening count is done —
 * the door refuses it on its own; the screen's greyed button is only the explanation. The money mode's ON is refused (409, LINK_OFF) while the link is off.
 * No order, stock or figure is touched by turning a switch.
 */
const ownerOnly = () => NextResponse.json({ error: 'ربط الإدارة العامة ووضع المخزون للمالك وحده.', code: 'OWNER_ONLY' }, { status: 403 });

const body = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('link'), on: z.boolean() }),
  // 2/1/2027: «اعتماد الكشف بلا إيصال» — the company's switch (ON is refused while the link is off).
  z.object({ kind: z.literal('approvalNoReceipt'), on: z.boolean() }),
  z.object({ kind: z.literal('country'), countryId: z.string().min(1).max(100), mode: z.string().max(20) }),
  z.object({ kind: z.literal('money'), countryId: z.string().min(1).max(100), mode: z.string().max(20) }),
]);

export async function GET() {
  try {
    const { user, companyId } = await requireCompanyTenant();
    if (!hasFullAccess(user)) return ownerOnly();
    return NextResponse.json(await readSwitches(companyId));
  } catch (e) {
    return apiErrorResponse(e);
  }
}

export async function PUT(req: Request) {
  try {
    const { user, companyId } = await requireCompanyTenant();
    if (!hasFullAccess(user)) return ownerOnly();
    const parsed = body.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return NextResponse.json({ error: 'البيانات غير صالحة.', code: 'BAD_BODY' }, { status: 400 });
    const r = parsed.data.kind === 'link'
      ? await changeLink(companyId, user.id, parsed.data.on)
      : parsed.data.kind === 'approvalNoReceipt'
        ? await changeApprovalWithoutReceipt(companyId, user.id, parsed.data.on)
        : parsed.data.kind === 'money'
        ? await changeMoneyMode(companyId, user.id, parsed.data.countryId, parsed.data.mode)
        : await changeCountryMode(companyId, user.id, parsed.data.countryId, parsed.data.mode);
    if (!r.ok) return NextResponse.json({ error: r.error, code: r.code }, { status: r.status });
    return NextResponse.json(r.view);
  } catch (e) {
    return apiErrorResponse(e);
  }
}
