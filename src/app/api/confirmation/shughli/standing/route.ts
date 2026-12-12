import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { requireContext } from '@/lib/geo-context';
import { requirePermission } from '@/lib/authorization';
import { apiErrorResponse } from '@/lib/api-error';
import { cachedPrizeStandings, cachedMySalesOf, myPrizeOf, teamShareOf } from '@/lib/commission-standing';

/**
 * GET /api/confirmation/shughli/standing — HER daily prize standing, her أب سيل / كروس سيل so far, and, if she supervises, her share this month, for «شغلي» (ج٦ of the commission plan).
 *
 * HERS AND NOBODY ELSE'S: the person is the session's and the request is not read. She is told her own figure and the leader's NUMBER, never a colleague's name.
 * The desk's own key (`confirmation.work`). It reads, and writes nothing: the day becomes money only when it closes (the hourly accrual), never here.
 */
export async function GET() {
  try {
    const { user, companyId, storeId } = await requireContext();
    await requirePermission('confirmation.work');
    const now = new Date();
    const standings = await cachedPrizeStandings(db, { companyId, storeId, now });
    return NextResponse.json({
      prizes: standings.map((s) => myPrizeOf(s, user.id)).filter((p) => p !== null),
      team: await teamShareOf(db, { companyId, storeId, userId: user.id, now }),
      sales: await cachedMySalesOf(db, { companyId, storeId, userId: user.id, now }),
    });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
