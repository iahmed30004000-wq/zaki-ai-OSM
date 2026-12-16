import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { requireContext } from '@/lib/geo-context';
import { requirePermission } from '@/lib/authorization';
import { apiErrorResponse } from '@/lib/api-error';
import { offerFollowsLinesSwitch, offerFollowsLinesView, saveOfferFollowsLines } from '@/lib/offer-follows-lines-switch';

/**
 * GET/PUT /api/settings/offer-follows-lines — «تعديل السطور بيربط الطلب بالعرض الجديد (شامل التوصيل والهدية)»
 * (`offer-follows-lines-switch.ts`, F-10 · A-007 · D-03).
 *
 * OFF by default, and OFF is the lines edit exactly as it is today.
 *
 * READ by anybody signed in to the company: the order's lines card says, before the press, which promise the order will keep, so
 * whoever edits an order — the agent at the work door included, who holds no settings key — must be able to ask. The answer is one
 * yes or no about the company's behaviour, and the store's own «السعر شامل التوصيل» policy (so the card can say what a save that
 * moves the offer will write); no figure and no customer is in it. Read through the short cache, as the edit door reads it.
 *
 * TURNED only by whoever holds «إعدادات النظام الحسّاسة» (`settings.manage`): the switch changes what a customer is charged, so
 * it asks the key of its twin «تسوية السطور النظيفة» (`per-line-settlement`). The body is `{ enabled: boolean }` and nothing
 * else: the moment it went on is the server's clock, and a real change is audited under the same lock as the save.
 */
export async function GET() {
  try {
    const { companyId, storeId } = await requireContext();
    const sw = await offerFollowsLinesSwitch(db, companyId);
    const store = await db.store.findFirst({ where: { id: storeId, companyId }, select: { priceIncludesDelivery: true } });
    return NextResponse.json({ offerFollowsLines: offerFollowsLinesView(sw), storeIncludesDelivery: store?.priceIncludesDelivery === true });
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

    const { saved } = await saveOfferFollowsLines(companyId, body.enabled, { userId: user.id });
    return NextResponse.json({ offerFollowsLines: offerFollowsLinesView(saved) });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
