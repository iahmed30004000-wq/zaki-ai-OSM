import type { SessionUser } from '@/types/auth';
import { can, getPermissionScope } from '@/lib/authorization';
import { applyQueueFilter } from '@/lib/rbac';
import { ordersWhere } from '@/lib/order-filters';
import { createdBetween } from './store-day';

/**
 * THE ORDERS LIST'S WHOLE QUESTION — the filters AND the person's envelope — FOR THE COUNTS AND THE CARDS ABOVE IT.
 *
 * The counts above the list and the cards beside them (`GET /api/orders/summary`) must ask exactly the question
 * `GET /api/orders` asks, or a chip says «مؤكد (40)» to an agent whose list, pressed, shows 12: the counts would be a window
 * onto orders she cannot open. `orderVisibilityWhere` is the read permission as well as the list filter.
 *
 * ⚠️ It is the list route's own steps, in its own order, with the same two shared builders (`ordersWhere`,
 * `applyQueueFilter`). The list route keeps its inline copy on purpose for now (two source-text guards read it there);
 * the two are held to the same ROWS by `the-counts-are-the-rows-she-can-open.test.ts`, which runs both real doors with the
 * real envelope, and a change to one that is not made to the other fails it.
 *
 * What it does, in order — the same order the list does it in:
 *   · `from`/`to` become the created-at range (the whole closing day included);
 *   · `ordersWhere` builds every filter (src/lib/order-filters.ts);
 *   · the tenant goes around it;
 *   · `applyQueueFilter` wraps it with the queue asked for — except `available`, the one queue that WIDENS, which is the
 *     supervisor's or whoever sees every order anyway.
 */
export type OrderListQuery = { ok: true; where: Record<string, any> } | { ok: false; error: string };

export function orderListQuery(
  ctx: {
    user: SessionUser;
    companyId: string;
    storeId: string;
    /** The store's zone when «يوم التقارير بتوقيت المتجر» is on (F-33); absent or null — the default — the UTC days, as before. */
    timeZone?: string | null;
  },
  searchParams: URLSearchParams
): OrderListQuery {
  const { user, companyId, storeId } = ctx;
  const from = searchParams.get('from')?.trim();
  const to = searchParams.get('to')?.trim();
  const createdAt = createdBetween(from, to, ctx.timeZone);

  const built = ordersWhere(searchParams, { createdAt });
  if (!built.ok) return { ok: false, error: built.error };
  const whereClause: any = { companyId, storeId, ...built.where };

  /*
   * EXCEPT THE ONE QUEUE THAT WIDENS.
   *
   * `available` is the unclaimed pool, the only queue that ADDS orders the
   * person's own envelope leaves out. The arrows door already refuses it
   * (orders/[id]/route.ts); this door honoured it, so an agent who typed
   * `?queue=available&limit=500` got the whole pool with names, phones and
   * addresses — the list the confirmation queue gives her only as a count.
   * It is the supervisor's, or someone who sees every order anyway.
   */
  const queue = searchParams.get('queue');
  const mayAskPool = can(user, 'confirmation.supervise') || getPermissionScope(user, 'orders.view')?.scope === 'ALL_COMPANY';
  return { ok: true, where: applyQueueFilter(user, whereClause, queue === 'available' && !mayAskPool ? null : queue) };
}
