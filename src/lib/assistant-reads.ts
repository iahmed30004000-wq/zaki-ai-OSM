import { db } from '@/lib/db';
import { getCompanyAnalytics, type DateFilter } from '@/lib/analytics';
import { customerFacts } from '@/lib/customer-insights';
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

/** A window the key can name: the filter's own words (a named period is the same question a minute apart), each cut short. */
function windowWords(filter: DateFilter): string[] {
  return [String(filter.period ?? '').slice(0, 16), String(filter.startDate ?? '').slice(0, 32), String(filter.endDate ?? '').slice(0, 32)];
}

export function assistantAnalytics(scope: { companyId: string; storeId: string | null }, filter: DateFilter) {
  const key = ['assistant-analytics', scope.companyId, scope.storeId ?? '', ...windowWords(filter)].join('|');
  return heavyOnce(key, REPORT_TTL_MS, () => getCompanyAnalytics(scope, filter));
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
    return customerFacts(rows, new Date());
  });
}
