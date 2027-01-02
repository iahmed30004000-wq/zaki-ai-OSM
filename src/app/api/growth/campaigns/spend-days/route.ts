import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { requireContext } from '@/lib/geo-context';
import { requirePermission } from '@/lib/authorization';
import { apiErrorResponse } from '@/lib/api-error';
import { logAudit } from '@/lib/audit';
import { inStore } from '@/lib/store-filter';
import { rateLimit } from '@/lib/rate-limit';
import { HAND_PULL_DAYS, readHandPullDays, syncDailyAdSpend } from '@/lib/ads/daily';
import { WITH_A_PLATFORM } from '@/lib/ads/manual';

/**
 * «الأيام المسحوبة» (26/12) — WHAT THE SPEND OF EVERY PERIOD IS BUILT FROM, AND A WAY TO PULL MORE OF IT.
 *
 * Every period but «كل الوقت» sums the per-day rows (`ad_spend_days`), and those exist only as far back as they were pulled: 31 days the
 * first time an account is seen, then the last 7 each run. An account that holds a week gives the same figure for «٧ أيام» and «٣٠ يوم»,
 * and nothing on the screen said so.
 *
 *   GET   `campaigns.view`   — per ad account of this store: how many days it holds, from which day to which, and when it was last pulled.
 *   POST  `campaigns.manage` — `{ days }` (her number, 7–90, default 31): pulls that many days now, through the same pull the schedule
 *         runs (`syncDailyAdSpend`). A cut answer (Meta's page cap) replaces nothing and says which account it was. Two presses a
 *         minute at most per store, because Meta rate-limits the whole account.
 *
 * It writes only `ad_spend_days` rows, through that pull: no campaign, order, account status or formula.
 * (The two presses a minute are counted per server process, like every in-memory limit here; the schedule already asks Meta for the same accounts.)
 */
const DAY_MS = 86_400_000;
/** The card counts days over the last 400 only (the hand pull never goes past 90): a store's whole ad history is never scanned for it. */
const LOOK_BACK_DAYS = 400;

export async function GET() {
  try {
    const { companyId, storeId } = await requireContext();
    await requirePermission('campaigns.view');
    const [accounts, perDay] = await Promise.all([
      db.adAccount.findMany({ where: { ...inStore(companyId, storeId), ...WITH_A_PLATFORM }, select: { id: true, accountName: true, accountId: true, platform: true }, orderBy: { createdAt: 'asc' } }),
      db.adSpendDay.groupBy({
        by: ['adAccountId', 'date'],
        where: { ...inStore(companyId, storeId), date: { gte: new Date(Date.now() - LOOK_BACK_DAYS * DAY_MS) } },
        _max: { pulledAt: true },
      }),
    ]);
    const held = new Map<string, { days: number; first: Date; last: Date; pulledAt: Date | null }>();
    for (const r of perDay) {
      const h = held.get(r.adAccountId);
      const pulled = r._max.pulledAt ?? null;
      if (!h) held.set(r.adAccountId, { days: 1, first: r.date, last: r.date, pulledAt: pulled });
      else {
        h.days += 1;
        if (r.date < h.first) h.first = r.date;
        if (r.date > h.last) h.last = r.date;
        if (pulled && (!h.pulledAt || pulled > h.pulledAt)) h.pulledAt = pulled;
      }
    }
    return NextResponse.json({
      limits: HAND_PULL_DAYS,
      accounts: accounts.map((a) => {
        const h = held.get(a.id);
        return {
          id: a.id,
          name: a.accountName ?? a.accountId,
          platform: a.platform,
          days: h?.days ?? 0,
          firstDay: h ? h.first.toISOString().slice(0, 10) : null,
          lastDay: h ? h.last.toISOString().slice(0, 10) : null,
          // The span the days cover, so a gap in the middle is visible beside the count.
          spanDays: h ? Math.round((h.last.getTime() - h.first.getTime()) / DAY_MS) + 1 : 0,
          pulledAt: h?.pulledAt ? h.pulledAt.toISOString() : null,
        };
      }),
    });
  } catch (e) {
    return apiErrorResponse(e);
  }
}

export async function POST(req: Request) {
  try {
    const { user, companyId, storeId } = await requireContext();
    await requirePermission('campaigns.manage');
    const body = (await req.json().catch(() => null)) as { days?: unknown } | null;
    const days = readHandPullDays(body?.days);

    const rl = rateLimit(`spend_days:${companyId}:${storeId ?? '-'}`, 2, 60_000);
    if (!rl.allowed) {
      return NextResponse.json({ error: `استنى ${rl.retryAfterSec} ثانية وجرّب — ميتا بتحدّ الطلبات.` }, { status: 429, headers: { 'Retry-After': String(rl.retryAfterSec) } });
    }

    const result = await syncDailyAdSpend({ companyId, storeId }, new Date(), { days });
    await logAudit({
      companyId, userId: user.id, action: 'CAMPAIGN_SPEND_DAYS_PULLED', entity: 'Store', entityId: storeId ?? companyId,
      newData: { days, rows: result.rows, errors: result.errors.length, truncated: result.truncated?.length ?? 0 },
    });
    return NextResponse.json({ days, ...result });
  } catch (e) {
    return apiErrorResponse(e);
  }
}
