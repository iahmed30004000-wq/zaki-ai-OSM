import { db } from '@/lib/db';
import { getCompanyAnalytics, type DateFilter } from '@/lib/analytics';
import { customerFacts } from '@/lib/customer-insights';
import type { BusinessCalendar } from '@/lib/business-calendar';
import { teamPerformance } from '@/lib/team-performance';
import { REPORT_TTL_MS, heavyOnce } from '@/lib/heavy-lane';

/**
 * WHAT THE ASSISTANT'S DOORS READ, IN THE REPORTS LANE, ONCE PER QUESTION (F-48 / A-120).
 *
 * The three doors of the assistant («المساعد الذكي» chat · «مركز الذكاء» ask · the daily summary) used to run the heaviest report
 * (`getCompanyAnalytics`, a full pass over the window) on every press, on the main pool the confirmation screens share, and the
 * CUSTOMERS source read every customer of the store to count cities. Now each is `heavyOnce`: the lane runs it, the same question
 * asked inside the minute shares one computation, and a different store or window never shares one.
 *
 * THE KEY'S FIRST WORD IS OURS (`assistant-…`), never the dashboard's `analytics`: `heavyOnce` hands back what is kept under a key
 * without looking at its shape, and the dashboard keeps a whole `computeBundle` bundle under `analytics|…` — the same key here would
 * give one of the two screens the other's shape. The rest of the key names the question whole: company · store · window.
 * NEVER A PERSON: what is kept is user-independent; each door narrows it per person afterwards (`scopeContext`), on its own copy.
 */

const PERIODS: ReadonlySet<string> = new Set(['today', 'yesterday', '7d', '30d', 'month', 'last_month', 'all']);

/**
 * The window the doors may ask for: a NAMED period or «الكل». The chat door takes `period` as free text from the body; an unknown word
 * already meant the whole safety window (`getDateRange`'s default), so it is said as `all` — the key then names the question, and
 * nobody's own sentence is echoed to the next asker through the kept answer.
 */
function windowOf(filter: DateFilter): DateFilter {
  return { period: (PERIODS.has(String(filter.period)) ? filter.period : 'all') as DateFilter['period'] };
}

/** What the three doors read from the report, and nothing else: the 10 latest orders (customer name, phone) it also carries are NOT kept. */
export function assistantAnalytics(scope: { companyId: string; storeId: string | null }, filter: DateFilter) {
  const window = windowOf(filter);
  const key = ['assistant-analytics', scope.companyId, scope.storeId ?? '', window.period].map((w) => encodeURIComponent(String(w))).join('|');
  return heavyOnce(key, REPORT_TTL_MS, async () => {
    const { aiContext, productStats } = await getCompanyAnalytics(scope, window);
    return { aiContext, productStats };
  });
}

/**
 * The customer book's figures for the assistant's CUSTOMERS source — counters only (no name, no phone, no address), scored by the one
 * function the customers screen uses. Each customer is scored by their own counters, so the figures need the rows; what changes is
 * that the read happens in the lane, once per book per minute, and not once per question.
 */
export function assistantCustomerFacts(scope: { companyId: string; storeId: string | null }) {
  const key = ['assistant-customers', scope.companyId, scope.storeId ?? ''].join('|');
  return heavyOnce(key, REPORT_TTL_MS, async () => {
    const rows = await db.customer.findMany({
      where: { companyId: scope.companyId, ...(scope.storeId ? { storeId: scope.storeId } : {}) },
      select: {
        city: true,
        totalOrders: true,
        deliveredOrders: true,
        cancelledOrders: true,
        totalPurchaseValue: true,
        lastOrderDate: true,
      },
    });
    const facts = customerFacts(rows, new Date());
    // The door reads ten cities: the rest is not kept.
    return { ...facts, cities: facts.cities.slice(0, 10) };
  });
}

/**
 * The team's last 30 days for the assistant's TEAM source: the window is the instant of the first asker, so the question is named by
 * company · store · «30d», never by the instant, and runs once a minute in the lane. What it returns is what the door already gave the
 * model (`employees`).
 */
export function assistantTeam(
  scope: { companyId: string; storeId: string },
  calendar: BusinessCalendar
) {
  const key = ['assistant-team', scope.companyId, scope.storeId, '30d'].map((w) => encodeURIComponent(w)).join('|');
  return heavyOnce(key, REPORT_TTL_MS, async () => {
    const end = new Date();
    const start = new Date(end.getTime() - 30 * 864e5);
    const team = await teamPerformance({ companyId: scope.companyId, storeId: scope.storeId, calendar, start, end });
    return team.employees;
  });
}
