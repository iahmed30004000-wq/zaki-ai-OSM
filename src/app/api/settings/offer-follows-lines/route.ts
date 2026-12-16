import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { requireContext } from '@/lib/geo-context';
import { requirePermission } from '@/lib/authorization';
import { apiErrorResponse } from '@/lib/api-error';
import { logAudit } from '@/lib/audit';
import {
  forgetOfferFollowsLines,
  offerFollowsLinesSwitch,
  saveOfferFollowsLines,
  type OfferFollowsLinesSwitch,
} from '@/lib/offer-follows-lines-switch';

/**
 * GET/PUT /api/settings/offer-follows-lines — «تعديل السطور بيربط الطلب بالعرض الجديد (شامل التوصيل والهدية)»
 * (`offer-follows-lines-switch.ts`, F-10 · A-007 · D-03).
 *
 * OFF by default, and OFF is the lines edit exactly as it is today.
 *
 * READ by anybody signed in to the company: the order's lines card says, before the press, which promise the order will keep, so
 * whoever edits an order — the agent at the work door included, who holds no settings key — must be able to ask. The answer is one
 * yes or no about the company's behaviour; no figure and no customer is in it.
 *
 * TURNED by whoever holds «تعديل قواعد العروض» (`offers.rules`) — the key of its neighbour on «إعدادات النظام», «العرض بعد الطلب».
 * The body is `{ enabled: boolean }` and nothing else: the moment it went on is the server's clock.
 */
function view(sw: OfferFollowsLinesSwitch) {
  return { enabled: sw.enabled, enabledAt: sw.enabledAt ? sw.enabledAt.toISOString() : null };
}

export async function GET() {
  try {
    const { companyId } = await requireContext();
    forgetOfferFollowsLines(companyId);
    return NextResponse.json({ offerFollowsLines: view(await offerFollowsLinesSwitch(db, companyId)) });
  } catch (error) {
    return apiErrorResponse(error);
  }
}

export async function PUT(req: Request) {
  try {
    const { user, companyId } = await requireContext();
    await requirePermission('offers.rules');

    const body = (await req.json().catch(() => null)) as { enabled?: unknown } | null;
    if (!body || typeof body.enabled !== 'boolean' || Object.keys(body).some((k) => k !== 'enabled')) {
      const errorAr = 'أرسل «مفعّل» نعم أو لا فقط.';
      return NextResponse.json({ error: errorAr, errorAr, code: 'INVALID_SWITCH' }, { status: 400 });
    }

    forgetOfferFollowsLines(companyId);
    const before = await offerFollowsLinesSwitch(db, companyId);
    const saved = await saveOfferFollowsLines(companyId, body.enabled);

    if (before.enabled !== saved.enabled) {
      await logAudit({
        companyId,
        userId: user.id,
        action: 'OFFER_FOLLOWS_LINES_SWITCHED',
        entity: 'Company',
        entityId: companyId,
        previousData: view(before),
        newData: view(saved),
      });
    }

    return NextResponse.json({ offerFollowsLines: view(saved) });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
