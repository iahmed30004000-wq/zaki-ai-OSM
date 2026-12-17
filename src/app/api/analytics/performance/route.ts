import { apiErrorResponse } from '@/lib/api-error';
import { requireContext } from '@/lib/geo-context';
import { requirePermission } from '@/lib/authorization';
import { answerAnalytics } from '@/lib/analytics-answer';
import { reportDayZoneOf } from '@/lib/store-day-switch';

/**
 * GET /api/analytics/performance — the PERFORMANCE BOARD's numbers.
 *
 * «عرض التقارير» (`reports.view`), the key of the board (`/growth/performance`).
 * The same builder and the same projection as the dashboard's answer — money
 * still leaves only with `finance.view`, a colleague's numbers only with the
 * key of a screen that shows them — so the two boards never disagree about one
 * figure. A person who may open the board but not the dashboard (an accountant
 * with `reports.view` and no `dashboard.view`) reads it here. It has its own
 * route so the board does not lean on the dashboard's, and its own rate window.
 */
export async function GET(req: Request) {
  try {
    const ctx = await requireContext();
    const { companyId, storeId, user } = ctx;
    await requirePermission('reports.view');
    // «اليوم» is the store's when «يوم التقارير بتوقيت المتجر» is on (F-33); off — the default — null, the server's midnight as before.
    const timeZone = await reportDayZoneOf(ctx);
    return await answerAnalytics(req, { companyId, storeId, user, timeZone }, 'analytics-performance');
  } catch (error: any) {
    return apiErrorResponse(error);
  }
}
