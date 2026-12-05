import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { requireContext } from '@/lib/geo-context';
import { requireRulesView, requireRulesEdit } from '@/lib/confirmation-center/rules-doors';
import { apiErrorResponse } from '@/lib/api-error';
import { logAudit } from '@/lib/audit';
import { GAME_NUMBER_DEFAULTS, GAME_NUMBER_DEFS, GAME_NUMBER_KEYS, validateGameNumbers, type GameNumberKey } from '@/lib/game-numbers';
import { forgetGameNumbers, readGameNumbers, saveGameNumbers } from '@/lib/game-numbers-store';

/**
 * GET/PUT /api/settings/game-numbers — «أرقام اللعبة»: the numbers the code used to lock, as the owner's settings (`game-numbers.ts`, GAME_MAP M12).
 * Seen with `confirmation.rules_view`; changed with `confirmation.rules_edit` — the box the owner holds for the company's keys, the same as the rule's numbers.
 *
 *  · GET → the numbers in force, the defaults, and for each key its label, hint, unit, group and range (the card prints them; nothing is typed twice).
 *  · PUT { numbers: { key: number, … } } → validated WHOLE (an Arabic sentence and the field on a refusal, nothing stored). What is sent is the full set the owner wants:
 *        a key equal to its default is simply not stored, so sending the default is «رجّع للافتراضي».
 * One audit row per change, with the before and the after.
 */
function answer(numbers: Record<GameNumberKey, number>) {
  return {
    gameNumbers: {
      numbers,
      defaults: GAME_NUMBER_DEFAULTS,
      fields: GAME_NUMBER_KEYS.map((key) => ({ key, ...GAME_NUMBER_DEFS[key] })),
    },
  };
}

export async function GET() {
  try {
    const { companyId } = await requireContext();
    await requireRulesView();
    forgetGameNumbers(companyId);
    return NextResponse.json(answer({ ...(await readGameNumbers(db, companyId)) }));
  } catch (error) {
    return apiErrorResponse(error);
  }
}

export async function PUT(req: Request) {
  try {
    const { user, companyId } = await requireContext();
    await requireRulesEdit();

    const body = (await req.json().catch(() => null)) as { numbers?: unknown } | null;
    const checked = validateGameNumbers(body && typeof body === 'object' ? body.numbers : undefined);
    if (!checked.ok) {
      return NextResponse.json({ error: checked.error, errorAr: checked.error, code: 'INVALID_GAME_NUMBERS', field: checked.field }, { status: 400 });
    }

    forgetGameNumbers(companyId);
    const before = await readGameNumbers(db, companyId);
    const saved = await saveGameNumbers(companyId, checked.changed);

    await logAudit({
      companyId, userId: user.id, action: 'GAME_NUMBERS_CHANGED', entity: 'Company', entityId: companyId,
      previousData: before, newData: saved,
    });
    return NextResponse.json(answer({ ...saved }));
  } catch (error) {
    return apiErrorResponse(error);
  }
}
