import { NextResponse } from 'next/server';
import { requireContext } from '@/lib/geo-context';
import { requirePermission } from '@/lib/authorization';
import { apiErrorResponse } from '@/lib/api-error';
import { logAudit } from '@/lib/audit';
import { syncAdSpend } from '@/lib/ads/sync';
import { syncDailyAdSpend, type DailySyncResult } from '@/lib/ads/daily';

/**
 * POST /api/growth/campaigns/sync — pull the spend now.
 *
 * The button. The work itself lives in `syncAdSpend`, because it also runs
 * on a schedule before anybody arrives in the morning: when it lived here
 * the spend was only ever pulled if somebody opened this screen, and a shop
 * whose owner did not look for a week showed a week of campaigns whose
 * profit was computed from a cost of zero.
 *
 * And the per-day grain beside it (`syncDailyAdSpend`, the same store, the same key): every period but «كل الوقت» reads the spend
 * from those days (F-34 · A-110), so a press that refreshed only the campaign's lifetime total would change nothing she sees on
 * «اليوم». Its failure is its own line, as in the scheduled pull — it never makes the campaign sync look failed.
 */
export async function POST() {
  try {
    const { user, companyId, storeId } = await requireContext();
    await requirePermission('campaigns.manage');

    const result = await syncAdSpend({ companyId, storeId });
    let daily: DailySyncResult;
    try {
      daily = await syncDailyAdSpend({ companyId, storeId });
    } catch (e) {
      daily = { rows: 0, errors: [(e as Error)?.name || 'error'] };
    }

    if (result.updated > 0) {
      await logAudit({
        companyId,
        userId: user.id,
        action: 'CAMPAIGN_SPEND_SYNCED',
        entity: 'Campaign',
        entityId: storeId ?? '',
        newData: { updated: result.updated, accounts: result.accounts.length },
      });
    }

    return NextResponse.json({ ...result, daily });
  } catch (e) {
    return apiErrorResponse(e);
  }
}
