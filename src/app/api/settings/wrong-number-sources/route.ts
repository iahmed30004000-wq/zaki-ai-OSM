import { NextResponse } from 'next/server';
import { requireContext } from '@/lib/geo-context';
import { can, requirePermission } from '@/lib/authorization';
import { apiErrorResponse } from '@/lib/api-error';
import { logAudit } from '@/lib/audit';
import {
  DEFAULT_WRONG_NUMBER_SOURCES,
  WRONG_NUMBER_RULE_AR,
  saveWrongNumberSources,
  validateWrongNumberSources,
  wrongNumberSources,
} from '@/lib/wrong-number';

/**
 * GET/PUT /api/settings/wrong-number-sources — «رقم خاطئ»: which order sources go to an issue instead of a rejection (`wrong-number.ts`).
 *
 * Read by whoever opens the settings (`settings.view`); written with `settings.manage`, the owner's box — what a wrong number does to a customer's order
 * is not a supervisor's choice. The body is `{ sources: string[] }`, validated whole (names 1..60 characters, at most 20); nothing else is stored.
 */
export async function GET() {
  try {
    const { user, companyId } = await requireContext();
    await requirePermission('settings.view');
    return NextResponse.json({
      // The card needs no session of its own: the server says whether this person may save (the PUT asks again).
      canManage: can(user, 'settings.manage'),
      sources: await wrongNumberSources(companyId),
      defaults: [...DEFAULT_WRONG_NUMBER_SOURCES],
      sentence: WRONG_NUMBER_RULE_AR,
    });
  } catch (error) {
    return apiErrorResponse(error);
  }
}

export async function PUT(req: Request) {
  try {
    const { user, companyId } = await requireContext();
    await requirePermission('settings.manage');

    const checked = validateWrongNumberSources(await req.json().catch(() => null));
    if (!checked.ok) {
      return NextResponse.json({ error: checked.errorAr, errorAr: checked.errorAr, code: 'INVALID_SETTING' }, { status: 400 });
    }

    const before = await wrongNumberSources(companyId);
    const saved = await saveWrongNumberSources(companyId, checked.sources);

    await logAudit({
      companyId,
      userId: user.id,
      action: 'WRONG_NUMBER_SOURCES_SAVED',
      entity: 'Company',
      entityId: companyId,
      previousData: { sources: before },
      newData: { sources: saved },
    });

    return NextResponse.json({ sources: saved });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
