import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { requireContext } from '@/lib/geo-context';
import { can, requirePermission } from '@/lib/authorization';
import { apiErrorResponse } from '@/lib/api-error';
import { logAudit } from '@/lib/audit';
import { updateCompanySettings } from '@/lib/company-settings';
import { SHIPPING_ESTIMATE_KEY, SHIPPING_ESTIMATE_MAX, estimateOfStore, readEstimateNumbers, type StoredShippingEstimate } from '@/lib/shipping-estimate';

/**
 * GET/PUT /api/settings/shipping-estimate — «كلفة شحن مقدّرة» (`shipping-estimate.ts`, 26/12).
 *
 * The two numbers of THIS store (what a delivered parcel and a returned parcel cost the shipping company, in the store's currency), saved in
 * `Company.settings.shippingEstimate` — no column, no migration. A display figure only: nothing here is read by any profit, revenue or statement.
 *
 *   GET  `finance.view` (or `settings.delivery_fees`, so the editor can read what it edits) — it is a courier-cost figure: the board draws it
 *        for the finance key only and withholds its money columns from everyone else, so the two numbers are not given to a reader of the counts alone.
 *        Nothing saved = `estimate: null`.
 *   PUT  `settings.delivery_fees`  — the key of the courier fee table (the same money-adjacent setting). Body `{ perDelivered, perReturned }`, both
 *        numbers from 0 to 10,000; `{ clear: true }` removes this store's numbers. Audited.
 */
const view = (e: StoredShippingEstimate | null) => ({ estimate: e, max: SHIPPING_ESTIMATE_MAX });

export async function GET() {
  try {
    const { user, companyId, storeId } = await requireContext();
    if (!can(user, 'finance.view')) await requirePermission('settings.delivery_fees');
    if (!storeId) return NextResponse.json(view(null));
    const company = await db.company.findUnique({ where: { id: companyId }, select: { settings: true } });
    let settings: unknown = null;
    try {
      settings = typeof company?.settings === 'string' && company.settings ? JSON.parse(company.settings) : null;
    } catch {
      settings = null; // an unreadable document is «nothing saved»
    }
    return NextResponse.json(view(estimateOfStore(settings, storeId)));
  } catch (e) {
    return apiErrorResponse(e);
  }
}

export async function PUT(req: Request) {
  try {
    const { user, companyId, storeId } = await requireContext();
    await requirePermission('settings.delivery_fees');
    if (!storeId) return NextResponse.json({ error: 'اختر متجراً أولاً', errorAr: 'اختر متجراً أولاً', code: 'STORE_REQUIRED' }, { status: 400 });

    const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
    const clear = body?.clear === true;
    const numbers = clear ? null : readEstimateNumbers(body);
    if (!clear && !numbers) {
      const errorAr = `اكتب رقمين من 0 لـ${SHIPPING_ESTIMATE_MAX}: كلفة الطرد المسلَّم وكلفة الطرد المرتجع.`;
      return NextResponse.json({ error: errorAr, errorAr, code: 'INVALID_ESTIMATE' }, { status: 400 });
    }

    type Doc = Record<string, StoredShippingEstimate>;
    let saved: StoredShippingEstimate | null = null;
    await updateCompanySettings<Doc>(companyId, SHIPPING_ESTIMATE_KEY, (current) => {
      const next: Doc = { ...(current && typeof current === 'object' ? current : {}) };
      if (clear) delete next[storeId];
      else {
        saved = { ...numbers!, updatedAt: new Date().toISOString(), updatedById: user.id };
        next[storeId] = saved;
      }
      return Object.keys(next).length ? next : undefined;
    });
    await logAudit({
      companyId, userId: user.id, action: clear ? 'SHIPPING_ESTIMATE_CLEARED' : 'SHIPPING_ESTIMATE_SET', entity: 'Store', entityId: storeId,
      newData: clear ? {} : { perDelivered: numbers!.perDelivered, perReturned: numbers!.perReturned },
    });
    return NextResponse.json(view(saved));
  } catch (e) {
    return apiErrorResponse(e);
  }
}
