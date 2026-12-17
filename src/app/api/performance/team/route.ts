import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { requireContext } from '@/lib/geo-context';
import { requirePermission } from '@/lib/authorization';
import { apiErrorResponse } from '@/lib/api-error';
import { performanceSettings } from '@/lib/performance-settings';
import { currentSpan } from '@/lib/commission-period';
import { scoreRole } from '@/lib/performance-metrics';
import { peersOf } from '@/lib/performance-people';
import { BANDS_FOR } from '@/lib/performance-score';
import { ROLE_LABELS } from '@/types/auth';
import { getDateRange, type DateFilter } from '@/lib/analytics';
import { reportDayZoneOf } from '@/lib/store-day-switch';

/**
 * GET /api/performance/team — the supervisor's view of the same numbers.
 *
 * The same function the card calls, over the same window, so a supervisor
 * and the person they are talking to are never looking at two different
 * figures for one month.
 *
 * Ordered BEST FIRST, always, and there is no parameter that reverses it.
 * A published list of the worst is a different product from a measuring
 * tool: people stop trying to improve the number and start trying to not
 * be last, and the number stops meaning anything. Somebody wanting to find
 * who needs help can read the bottom of a list sorted downward — what they
 * cannot do is hand out a ranking of failures.
 *
 * THE BOARD'S OWN WINDOW, WHEN IT SENDS ONE (the owner, 10/12: «أداء الموظفين من الأفضل فوق للأسوأ تحت»).
 * «لوحة الأداء» ranks its team table by this score, and that table answers the dates picked above it — so the
 * board asks with the same `startDate`/`endDate`/`period` the team door reads (`getDateRange`), and gets the
 * same function over the same days. Without them nothing changes: the score tab and the card keep the
 * period set in the score settings. «كل المدة» is read exactly as the team door reads it (capped by
 * `getDateRange`); a window with no start at all is measured from the beginning.
 */
function boardWindow(req: Request | undefined, timeZone: string | null): { start: Date; end: Date } | null {
  if (!req) return null;
  const q = new URL(req.url).searchParams;
  if (!q.has('startDate') && !q.has('endDate') && !q.has('period')) return null;
  const filter: DateFilter = {
    period: (q.get('period') as DateFilter['period']) || undefined,
    startDate: q.get('startDate') || undefined,
    endDate: q.get('endDate') || undefined,
  };
  // The store's midnight when «يوم التقارير بتوقيت المتجر» is on (F-33) — the team door's own cut; off, the server's as before.
  const { start, end } = getDateRange(filter, timeZone);
  return { start: start ?? new Date(0), end: end ?? new Date() };
}

export async function GET(req?: Request) {
  try {
    const ctx = await requireContext();
    const { companyId, storeId, country } = ctx;
    await requirePermission('team.monitor');

    const settings = await performanceSettings(companyId);
    const asked = boardWindow(req, req ? await reportDayZoneOf(ctx) : null);
    const span = asked ?? currentSpan(settings.period === 'WEEKLY' ? 'WEEKLY' : 'MONTHLY', new Date());
    const calendar = {
      workHoursStart: country.workHoursStart,
      workHoursEnd: country.workHoursEnd,
      weekendDays: country.weekendDays,
      timezone: country.timezone,
    };
    const scope = { companyId, storeId, start: span.start, end: span.end, calendar };

    const roles = await Promise.all(
      Object.keys(BANDS_FOR).map(async (role) => {
        const peers = await peersOf(db, { companyId, storeId, role });
        return {
          role,
          ar: ROLE_LABELS[role as keyof typeof ROLE_LABELS]?.ar ?? role,
          people: await scoreRole(scope, role, peers, settings.minSample),
        };
      })
    );

    return NextResponse.json({
      window: { start: span.start, end: span.end, period: asked ? 'BOARD' : settings.period },
      bars: { deliveryRate: settings.deliveryRateBar, issuesRate: settings.issuesRateBar },
      minSample: settings.minSample,
      roles: roles.filter((r) => r.people.length > 0),
    });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
