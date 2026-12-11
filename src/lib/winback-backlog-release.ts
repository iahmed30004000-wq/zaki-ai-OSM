import { db } from './db';
import { fixedCostsOf } from './product-fixed-cost';
import { zonedParts } from './business-calendar';
import { winbackRule } from './winback-rule';
import { baseWhere, viewWhere } from './winback-filters';
import { customerWinbackVerdicts } from './winback-customer';
import { BULK_MAX, BULK_SCAN, customersWithALiveOrder, planBulk, readCandidates } from './winback-bulk';
import { handToList } from './winback-private-list';
import { winbackUnitCost } from './winback-prices';
import { offerOne, type WinbackCtx } from './winback-creator';
import { effectiveWinbackRule } from './winback-offers';
import { offerQuoter } from './winback-quote';
import { dealEvenly } from './winback-takers';
import { sharedPoolOn } from './winback-shared-pool';
import { backlogReleaseOf } from './winback-backlog-release-switch';
import { releaseDay, writeReleaseLine } from './winback-backlog-ledger';
import type { AutoDropStore } from './winback-auto-drop';
import type { CenterWinback } from './confirmation-center/settings-model';

/**
 * ═══════════════════════════════════════════════════════════════════════
 * THE AUTOMATIC BACKLOG RELEASE (RE2e) — «ليش ما في خيار اوتوماتيكي واعير وقت ويوم». Run by the SAME scheduled job as the lists (`jobs/definitions/winback-lists.ts`); no second scheduler.
 *
 * Only when `backlogReleaseOf` says ON (the store's win-back rules acting AND `winback.release` enabled — uncached, fail-closed): each store reads its OWN local clock
 * (`zonedParts` of its country's timezone); from the configured `HH:mm` of a local day, the old cancellations waiting in the WHOLE «ready» view (no N-days window — that is the backlog)
 * are raised OLDEST first (or NEWEST first when the store's setting `order` says so), at most `max` a local day, through the SAME stages as the auto-drop: the product's own offers (`offerQuoter`), the customer's verdict, the live-order guard,
 * `planBulk` (one per customer) and `offerOne` UNCHANGED (discount 0 — the price is only ever an offer of the store's). Destination: the shared pool when it is on, else the takers'
 * private lists, dealt evenly. Nobody to receive → nothing is released (and the job says why).
 *
 * The day's count is read from the audit ledger (`winback-backlog-ledger.ts`), never from memory: a restart does not release again, a second tick with the day's `max` reached does
 * nothing, and `max` above one run's cap is released over several ticks. Each created order is independent (`replacesOrderId` is unique), so a run that fails half-way is simply
 * continued by the next tick. The manager's «وزّع على الموظفات» is untouched. No customer field is written anywhere here.
 * ═══════════════════════════════════════════════════════════════════════
 */

export const BACKLOG_RELEASE_ACTOR_AR = 'نزول المتراكم تلقائي';
const POOL = 'shared-pool';

/** `yyyy-MM-dd` of the store's own local day. */
export function localDateOf(now: Date, timezone: string): string {
  const p = zonedParts(now, timezone);
  return `${p.year}-${String(p.month).padStart(2, '0')}-${String(p.day).padStart(2, '0')}`;
}

/** Has the store's local clock reached `time` (`HH:mm`) on its current local day? */
export function reachedLocalTime(now: Date, timezone: string, time: string): boolean {
  const p = zonedParts(now, timezone);
  const [h, m] = time.split(':').map(Number);
  return p.hour * 60 + p.minute >= h * 60 + m;
}

export interface ReleaseResult {
  released: number;
  /** Why nothing was released, when it is not simply «nothing is due» — shown in the job's detail. */
  noteAr: string | null;
}

export async function releaseBacklogForStore(
  store: AutoDropStore,
  policy: CenterWinback,
  takers: ReadonlyArray<{ id: string; listOpen: number }>,
  now: Date
): Promise<ReleaseResult> {
  const none = (noteAr: string | null = null): ReleaseResult => ({ released: 0, noteAr });
  const setting = await backlogReleaseOf(store.companyId, store.id);
  if (!setting) return none();
  if (!reachedLocalTime(now, store.country.timezone, setting.time)) return none();
  const scope = { companyId: store.companyId, storeId: store.id };
  const localDate = localDateOf(now, store.country.timezone);
  const day = await releaseDay(scope, localDate, now);
  const left = setting.max - day.released;
  if (day.drained || left <= 0) return none();

  const pool = await sharedPoolOn(store.companyId, store.id);
  if (!pool && takers.length === 0) return none('ما في موظفة بتاخد استرجاع وما في مخزن مشترك — ما نزل شي');

  const rule = effectiveWinbackRule(await winbackRule(store.companyId), policy);
  const read = await readCandidates({ ...baseWhere(scope, rule, now), AND: [viewWhere('ready', rule, now)] }, BULK_SCAN, setting.order === 'NEWEST' ? 'newest' : 'oldest');
  const done = { localDate, cancelledSeen: read.length, pool };
  if (read.length === 0) {
    await writeReleaseLine(scope, { ...done, released: 0, remainingForToday: left, failed: 0, drained: true });
    return none();
  }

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
  const plan = planBulk({ candidates, count: Math.min(left, BULK_MAX), agents: pool ? [{ id: POOL }] : takers, customers, liveCustomers, prices: {}, quote });
  if (plan.planned.length === 0) {
    // Everything that is left is refused for good reasons: the day is done. A run that planned nothing never failed an order, so there is nothing to retry.
    await writeReleaseLine(scope, { ...done, released: 0, remainingForToday: left, failed: 0, drained: true });
    return none();
  }
  const prefix = await db.country.findUnique({ where: { id: store.countryId }, select: { orderPrefix: true } });
  if (!prefix) return none();

  const ctx: WinbackCtx = {
    ...scope,
    country: { orderPrefix: prefix.orderPrefix, minorUnit: store.country.minorUnit, currencyCode: store.country.currencyCode },
    user: { id: null, name: BACKLOG_RELEASE_ACTOR_AR },
  };
  const dealt = pool ? plan.planned.map((item) => ({ item, agentId: null })) : dealEvenly(plan.planned, takers);
  let made = 0;
  let failed = 0;
  try {
    for (const { item, agentId } of dealt) {
      const customerId = candidates.find((c) => c.orderId === item.orderId)!.customerId;
      try {
        // Re-asked at the write: a manager's press may have just given this customer an order.
        if ((await customersWithALiveOrder(scope, [customerId])).has(customerId)) continue;
        const result = await offerOne(ctx, { orderId: item.orderId, discount: 0, note: BACKLOG_RELEASE_ACTOR_AR });
        if (!result.ok) {
          failed += 1;
          continue;
        }
        if (agentId === null || (await handToList(db, { ...scope, orderId: result.body.order.id, agentId, byUserId: null, now }))) made += 1;
        else failed += 1;
      } catch (e) {
        // One order never stops the next; a lost race (`replacesOrderId`) is another press that got there first.
        failed += 1;
        console.error('winback backlog release: one order failed', (e as { code?: string })?.code ?? (e as Error)?.name);
      }
    }
  } finally {
    // Written even if something unexpected escapes the loop: what was raised is counted, so a later tick cannot exceed the day's `max`.
    if (made > 0 || failed > 0) await writeReleaseLine(scope, { ...done, released: made, remainingForToday: Math.max(0, left - made), failed, drained: false });
  }
  return { released: made, noteAr: null };
}
