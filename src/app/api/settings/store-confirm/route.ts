import { NextResponse } from 'next/server';
import { requireContext } from '@/lib/geo-context';
import { can, requirePermission } from '@/lib/authorization';
import { apiErrorResponse } from '@/lib/api-error';
import { logAudit } from '@/lib/audit';
import { db } from '@/lib/db';
import { DEFAULT_REQUIRED, FIELD_WORDS_AR, REQUIRED_FIELDS, parseRequired } from '@/lib/required-before-confirm';
import { areaListText, parseAreaLines } from '@/lib/area-list';
import { areaListForStore, requiredForStore, saveAreaListForStore, saveRequiredForStore } from '@/lib/store-confirm-settings';

/**
 * GET/PUT /api/settings/store-confirm — «لازم قبل التأكيد» and «قايمة المناطق» of each store (card v2, Part 5).
 *
 *   GET            → the company's stores, each with its list of required fields and its area list as text.
 *   PUT { storeId, required?: string[], areaText?: string }
 *                  → saves what is sent for that store. `required` is validated against the five known names; `areaText` is «المحافظة | المنطقة» per line ('' removes the list).
 *
 * Read by whoever opens the settings (`settings.view`); written with `settings.manage` — what a store makes its girls fill before a yes is the owner's choice, not a supervisor's.
 * Nothing here touches an order. The confirmation door and the edit door read the saved list (`store-confirm-settings.ts`).
 */
export async function GET() {
  try {
    const { user, companyId } = await requireContext();
    await requirePermission('settings.view');
    const stores = await db.store.findMany({
      where: { companyId, isTest: false },
      orderBy: { name: 'asc' },
      select: { id: true, name: true, country: { select: { code: true, name: true } } },
    });
    const rows = [];
    for (const s of stores) {
      rows.push({
        id: s.id,
        name: s.name,
        countryCode: s.country?.code ?? null,
        required: await requiredForStore(companyId, s.id),
        areaText: areaListText(await areaListForStore(companyId, s.id)),
      });
    }
    return NextResponse.json({
      canManage: can(user, 'settings.manage'),
      fields: REQUIRED_FIELDS.map((f) => ({ key: f, label: FIELD_WORDS_AR[f] })),
      defaults: [...DEFAULT_REQUIRED],
      stores: rows,
    });
  } catch (error) {
    return apiErrorResponse(error);
  }
}

export async function PUT(req: Request) {
  try {
    const { user, companyId } = await requireContext();
    await requirePermission('settings.manage');

    const body = (await req.json().catch(() => null)) as { storeId?: unknown; required?: unknown; areaText?: unknown } | null;
    const storeId = typeof body?.storeId === 'string' ? body.storeId : '';
    const store = storeId ? await db.store.findFirst({ where: { id: storeId, companyId }, select: { id: true } }) : null;
    if (!store) return NextResponse.json({ error: 'المتجر غير موجود', errorAr: 'المتجر غير موجود', code: 'STORE_NOT_FOUND' }, { status: 404 });

    const out: { required?: string[]; areaCount?: number } = {};

    if (body?.required !== undefined) {
      if (!Array.isArray(body.required) || body.required.some((x) => typeof x !== 'string' || !(REQUIRED_FIELDS as readonly string[]).includes(x))) {
        return NextResponse.json({ error: 'قايمة الحقول مش صحيحة', errorAr: 'قايمة الحقول مش صحيحة', code: 'INVALID_SETTING' }, { status: 400 });
      }
      const before = await requiredForStore(companyId, store.id);
      const saved = await saveRequiredForStore(companyId, store.id, parseRequired(body.required));
      await logAudit({
        companyId, userId: user.id, action: 'REQUIRED_BEFORE_CONFIRM_SAVED', entity: 'Store', entityId: store.id,
        previousData: { required: before }, newData: { required: saved },
      });
      out.required = saved;
    }

    if (body?.areaText !== undefined) {
      const parsed = parseAreaLines(body.areaText);
      if (!parsed.ok) return NextResponse.json({ error: parsed.errorAr, errorAr: parsed.errorAr, code: 'INVALID_SETTING', line: parsed.line ?? null }, { status: 400 });
      const before = await areaListForStore(companyId, store.id);
      const saved = await saveAreaListForStore(companyId, store.id, parsed.entries);
      await logAudit({
        companyId, userId: user.id, action: 'AREA_LIST_SAVED', entity: 'Store', entityId: store.id,
        previousData: { count: before.length }, newData: { count: saved.length },
      });
      out.areaCount = saved.length;
    }

    return NextResponse.json(out);
  } catch (error) {
    return apiErrorResponse(error);
  }
}
