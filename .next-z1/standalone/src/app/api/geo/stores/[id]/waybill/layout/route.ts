import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { requireCompanyTenant } from '@/lib/auth';
import { requirePermission } from '@/lib/authorization';
import { apiErrorResponse } from '@/lib/api-error';
import { logAudit } from '@/lib/audit';
import { updateCompanySettings } from '@/lib/company-settings';
import { storeLogoForPrint } from '@/lib/label-sheet';
import { layoutProblems, problemsAr } from '@/lib/waybill-custom';
import { orientationOf, parseLayout } from '@/lib/waybill-layout';
import {
  WAYBILL_PRINT_SETTINGS_KEY, isOwnWaybillLogo, keptOf, readDocument, readWaybillPrint, storeEntry, type CustomLayouts,
  type WaybillPrintDocument,
} from '@/lib/waybill-print-settings';

/**
 * «تصميمي» OF ONE STORE — the door of «صمّم بإيدك» (`src/lib/waybill-layout.ts`).
 *
 *   GET  → { layouts: { tall, wide }, store: { name, supportPhone }, logos: { store, own } }     key `geo.view`
 *   PUT  { layout } → saves it under the orientation of its paper                                key `geo.manage`
 *
 * The same keys as the card it opens from. A save takes the structure and nothing else (no markup, no stylesheet), checks
 * it strictly, then draws it on its own paper with the renderer: a courier's part that cannot be printed whole there at
 * the floors refuses the save. It writes one orientation of one store; the card's choices, the logo, the other
 * orientation, other stores and other settings stay as they are — and the design that prints does not change.
 * No order and no customer is read here.
 */

interface Ctx {
  params: Promise<{ id: string }>;
}

const refuse = (status: number, code: string, errorAr: string) => NextResponse.json({ error: errorAr, errorAr, code }, { status });

async function ownStore(id: string, companyId: string) {
  return db.store.findFirst({ where: { id, companyId }, select: { id: true, name: true, logo: true, supportPhone: true } });
}

const both = (c: CustomLayouts | undefined) => ({ tall: c?.tall ?? null, wide: c?.wide ?? null });

export async function GET(_req: Request, { params }: Ctx) {
  try {
    const { id } = await params;
    const { companyId } = await requireCompanyTenant();
    await requirePermission('geo.view');
    const store = await ownStore(id, companyId);
    if (!store) return refuse(404, 'STORE_NOT_FOUND', 'المتجر غير موجود');

    const entry = storeEntry(await readWaybillPrint(db, companyId), store.id);
    return NextResponse.json({
      layouts: both(entry?.custom),
      store: { name: store.name, supportPhone: store.supportPhone ?? null },
      logos: {
        store: storeLogoForPrint(store.logo),
        own: isOwnWaybillLogo(entry?.ownLogo, companyId, store.id) ? entry!.ownLogo! : null,
      },
    });
  } catch (error) {
    return apiErrorResponse(error);
  }
}

export async function PUT(req: Request, { params }: Ctx) {
  try {
    const { id } = await params;
    const { user, companyId } = await requireCompanyTenant();
    await requirePermission('geo.manage');
    const store = await ownStore(id, companyId);
    if (!store) return refuse(404, 'STORE_NOT_FOUND', 'المتجر غير موجود');

    const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
    if (!body || Object.keys(body).some((k) => k !== 'layout')) return refuse(400, 'INVALID_LAYOUT', 'ابعت التصميم وحده.');
    const read = parseLayout(body.layout);
    if (!read.ok) return refuse(400, read.code, read.errorAr);
    const layout = read.value;
    const orient = orientationOf(layout.paper);

    // Checked with every part on and with a logo when the store has one: a switch turned on later changes nothing here.
    const before = storeEntry(await readWaybillPrint(db, companyId), store.id);
    const logoUrl = storeLogoForPrint(store.logo) ?? (isOwnWaybillLogo(before?.ownLogo, companyId, store.id) ? before!.ownLogo! : null);
    const tight = layoutProblems(layout, layout.paper, { name: store.name, supportPhone: store.supportPhone ?? null, logoUrl });
    if (tight.length) return refuse(400, 'LAYOUT_TOO_SMALL', problemsAr(tight, layout.paper));

    const saved = await updateCompanySettings<WaybillPrintDocument>(companyId, WAYBILL_PRINT_SETTINGS_KEY, (current) => {
      const doc = readDocument(current) ?? { v: 1, stores: {} };
      const was = doc.stores[store.id];
      return {
        v: 1,
        stores: {
          ...doc.stores,
          // A store that never chose anything stays on the current waybill: saving a layout selects nothing.
          [store.id]: { ...(was ?? { hide: [], logo: 'store' }), custom: { ...keptOf(doc, store.id).custom, [orient]: layout } },
        },
      };
    });
    await logAudit({
      companyId,
      userId: user.id,
      action: 'WAYBILL_LAYOUT_SAVED',
      entity: 'Store',
      entityId: store.id,
      previousData: { layout: before?.custom?.[orient] ?? null },
      newData: { orient, layout },
    });
    return NextResponse.json({ layouts: both(storeEntry(saved ?? null, store.id)?.custom) });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
