import type { Prisma } from '@prisma/client';
import { db } from './db';
import { logAudit } from './audit';
import { fixedCostsOf } from './product-fixed-cost';
import { LOST_STATUSES } from './winback';
import { winbackRule } from './winback-rule';
import { baseWhere, viewWhere } from './winback-filters';
import { customerWinbackVerdicts } from './winback-customer';
import { customersWithALiveOrder, planBulk, readCandidates } from './winback-bulk';
import { handToList } from './winback-private-list';
import { winbackUnitCost } from './winback-prices';
import { offerOne, type WinbackCtx } from './winback-creator';
import { effectiveWinbackRule } from './winback-offers';
import { offerQuoter } from './winback-quote';
import { dealEvenly } from './winback-takers';
import type { CenterWinback } from './confirmation-center/settings-model';

/**
 * ═══════════════════════════════════════════════════════════════════════
 * «بينزل للاسترجاع بعد N يوم، وبيتوزّع بالتساوي» (the confirmation centre, 2.7) — run by the SAME scheduled job as the lists
 * (`jobs/definitions/winback-lists.ts`); there is no second scheduler.
 *
 * Only under a store's new win-back rules (`winbackPolicy`, asked by the job). A cancelled order that has JUST reached its N days — lost, or its return
 * received, no longer ago than N days plus `AUTO_DROP_GRACE_DAYS` — is raised as a win-back order by the ONE creator (`offerOne`, at
 * the product's own offers) and handed to a private list of whoever takes win-back and has the fewest open rows.
 *
 * NO BACKLOG IS EVER DUMPED: switching the rules on does not raise months of old cancellations. Older ones stay on «ملغاة سابقاً», where
 * a manager hands them out with «وزّع على الموظفات» as always. At most `AUTO_DROP_PER_RUN` a run, per store. Nobody takes win-back:
 * nothing is raised.
 *
 * Idempotent: an order already offered has its replacement (`replacesOrderId`, unique), so a second run finds nothing. The same
 * refusals as every other door: one per customer, never a customer closed for good or who said no twice, never one with a live order.
 * The log line carries counts and agents' ids, never a customer field.
 * ═══════════════════════════════════════════════════════════════════════
 */

/** How long after its N days an order may still drop by itself — room for a worker that was down over a weekend, never a backlog. */
export const AUTO_DROP_GRACE_DAYS = 2;
export const AUTO_DROP_PER_RUN = 50;
const SCAN = 500;
const DAY = 86_400_000;

export const AUTO_DROP_ACTOR_AR = 'نزول تلقائي';

/** Lost — or its return received — on or after `since`: with the «ready» view, that is «its N days ran out inside the grace». */
export function droppedSinceWhere(since: Date): Prisma.OrderWhereInput {
  return {
    OR: [
      { shippedAt: null, statusLogs: { some: { statusType: 'CONFIRMATION', newValue: { in: [...LOST_STATUSES] }, createdAt: { gte: since } } } },
      { shippedAt: { not: null }, returnReceipt: { is: { inspectedAt: { gte: since } } } },
    ],
  };
}

export interface AutoDropStore {
  id: string;
  companyId: string;
  countryId: string;
  country: {
    minorUnit: number;
    currencyCode: string;
    timezone: string;
    workHoursStart: string | null;
    workHoursEnd: string | null;
    weekendDays: number[];
  };
}

/** `policy` is the store's new rules, already asked (`winbackPolicy`); `takers` who take win-back there (`winbackTakers`). */
export async function autoDropForStore(
  store: AutoDropStore,
  policy: CenterWinback,
  takers: ReadonlyArray<{ id: string; listOpen: number }>,
  now: Date
): Promise<number> {
  if (takers.length === 0) return 0;
  const scope = { companyId: store.companyId, storeId: store.id };

  const rule = effectiveWinbackRule(await winbackRule(store.companyId), policy);
  const since = new Date(now.getTime() - (policy.afterDays + AUTO_DROP_GRACE_DAYS) * DAY);
  const read = await readCandidates({ ...baseWhere(scope, rule, now), AND: [viewWhere('ready', rule, now), droppedSinceWhere(since)] }, SCAN);
  if (read.length === 0) return 0;

  const figures = await fixedCostsOf(db, store.companyId, [...new Set(read.flatMap((c) => c.lines.map((l) => l.productId)))]);
  const candidates = read.map((c) => ({
    ...c,
    unitCost: winbackUnitCost(figures.get(c.lines[0]?.productId ?? ''), c.oldCost, c.lines.reduce((n, l) => n + l.quantity + l.freeQuantity, 0)).unit,
  }));
  const customerIds = candidates.map((c) => c.customerId);
  const [customers, liveCustomers, quote] = await Promise.all([
    customerWinbackVerdicts(db, scope, customerIds),
    customersWithALiveOrder(scope, customerIds),
    offerQuoter({ ...scope, policy, candidates, minorUnit: store.country.minorUnit, currency: store.country.currencyCode, now }),
  ]);
  const plan = planBulk({ candidates, count: AUTO_DROP_PER_RUN, agents: takers, customers, liveCustomers, prices: {}, quote });

  if (plan.planned.length === 0) return 0;
  const prefix = await db.country.findUnique({ where: { id: store.countryId }, select: { orderPrefix: true } });
  if (!prefix) return 0;

  const ctx: WinbackCtx = {
    ...scope,
    country: { orderPrefix: prefix.orderPrefix, minorUnit: store.country.minorUnit, currencyCode: store.country.currencyCode },
    user: { id: null, name: AUTO_DROP_ACTOR_AR },
  };
  const dealt = dealEvenly(plan.planned, takers);
  const perAgent: Record<string, number> = {};
  let made = 0;
  let failed = 0;
  for (const { item, agentId } of dealt) {
    const customerId = candidates.find((c) => c.orderId === item.orderId)!.customerId;
    try {
      // Re-asked at the write: a manager's press may have just given this customer an order.
      if ((await customersWithALiveOrder(scope, [customerId])).has(customerId)) continue;
      const done = await offerOne(ctx, { orderId: item.orderId, discount: 0, note: AUTO_DROP_ACTOR_AR });
      if (!done.ok) {
        failed += 1;
        continue;
      }
      if (await handToList(db, { ...scope, orderId: done.body.order.id, agentId, byUserId: null, now })) {
        made += 1;
        perAgent[agentId] = (perAgent[agentId] ?? 0) + 1;
      } else {
        failed += 1;
      }
    } catch (e) {
      // One order never stops the next. A lost race (`replacesOrderId`) is another press that got there first.
      failed += 1;
      console.error('winback auto-drop: one order failed', (e as { code?: string })?.code ?? (e as Error)?.name);
    }
  }
  if (made > 0 || failed > 0) {
    await logAudit({
      companyId: store.companyId,
      userId: null,
      action: 'WINBACK_AUTO_DROPPED',
      entity: 'Company',
      entityId: store.companyId,
      newData: { storeId: store.id, afterDays: policy.afterDays, made, failed, perAgent },
    });
  }
  return made;
}
