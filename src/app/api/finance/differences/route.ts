import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { requireContext } from '@/lib/geo-context';
import { can, requirePermission } from '@/lib/authorization';
import { apiErrorResponse } from '@/lib/api-error';
import { differencesSettings } from '@/lib/differences-box-settings';
import { DIFF_WORDS, listDifferences, rememberDifferencesCount } from '@/lib/differences-box';

/**
 * GET /api/finance/differences — «الفروقات» (item د): everything after the matching that needs a person, in this store, largest first.
 *
 * Read with the key of the matching itself (`settlement.review`): the box is a view over the lines that key answers. It carries order
 * NUMBERS and amounts — never a customer's name or phone — and the statement each line is on. Off (the owner's switch): `{ enabled:
 * false }` and nothing is read.
 */
export async function GET() {
  try {
    const { user, companyId, storeId, country } = await requireContext();
    await requirePermission('settlement.review');
    const settings = await differencesSettings(db, companyId);
    if (!settings.enabled) return NextResponse.json({ enabled: false, rows: [], count: 0, truncated: false });
    const list = await listDifferences(db, { companyId, storeId, minorUnit: country.minorUnit, settings });
    rememberDifferencesCount(companyId, storeId, list.count);
    return NextResponse.json({
      enabled: true,
      ...list,
      words: DIFF_WORDS,
      settings,
      // Which buttons this person may press here (each door asks again).
      may: { ack: can(user, 'settlement.approve'), ship: can(user, 'ops.ship') },
    });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
