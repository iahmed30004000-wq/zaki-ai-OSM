import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { requireContext } from '@/lib/geo-context';
import { requireRulesView, requireRulesEdit } from '@/lib/confirmation-center/rules-doors';
import { apiErrorResponse } from '@/lib/api-error';
import { logAudit } from '@/lib/audit';
import { callGateOn, forgetCallGate, saveCallGate } from '@/lib/call-before-decision-switch';

/**
 * GET/PUT /api/settings/call-before-decision — «لازم مكالمة مسجّلة قبل التأكيد أو الرفض», the STORE's switch (`call-before-decision-switch.ts`).
 *
 * ON by default: with nothing saved, a girl cannot confirm or reject an order unless she logged a call, a WhatsApp attempt or «الزبون ع الخط» on it since her claim. The owner
 * turns it off for ONE store (the one in the session's context) and no other. Turning it is `confirmation.rules_edit`, the box the owner holds for the desk's rules; seen by whoever
 * opens the rules page (`confirmation.rules_view`). The body is `{ enabled: boolean }` and nothing else.
 */
const NEEDS_A_STORE = 'اختاري متجر أول — هالخيار لكل متجر لحاله.';

export async function GET() {
  try {
    const { companyId, storeId } = await requireContext();
    await requireRulesView();
    if (!storeId) return NextResponse.json({ error: NEEDS_A_STORE, errorAr: NEEDS_A_STORE, code: 'STORE_REQUIRED' }, { status: 409 });
    forgetCallGate(companyId, storeId);
    return NextResponse.json({ callBeforeDecision: { enabled: await callGateOn(db, companyId, storeId) } });
  } catch (error) {
    return apiErrorResponse(error);
  }
}

export async function PUT(req: Request) {
  try {
    const { user, companyId, storeId } = await requireContext();
    await requireRulesEdit();
    if (!storeId) return NextResponse.json({ error: NEEDS_A_STORE, errorAr: NEEDS_A_STORE, code: 'STORE_REQUIRED' }, { status: 409 });

    const body = (await req.json().catch(() => null)) as { enabled?: unknown } | null;
    if (!body || typeof body.enabled !== 'boolean' || Object.keys(body).some((k) => k !== 'enabled')) {
      const errorAr = 'أرسل «مفعّل» نعم أو لا فقط.';
      return NextResponse.json({ error: errorAr, errorAr, code: 'INVALID_SWITCH' }, { status: 400 });
    }

    forgetCallGate(companyId, storeId);
    const before = await callGateOn(db, companyId, storeId);
    const saved = await saveCallGate(companyId, storeId, body.enabled, user.id);

    await logAudit({
      companyId,
      userId: user.id,
      action: 'CALL_BEFORE_DECISION_SWITCHED',
      entity: 'Store',
      entityId: storeId,
      previousData: { enabled: before },
      newData: { enabled: saved },
    });

    return NextResponse.json({ callBeforeDecision: { enabled: saved } });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
