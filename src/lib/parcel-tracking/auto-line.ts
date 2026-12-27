import type { Prisma } from '@prisma/client';
import type { db as Db } from '../db';
import { DELIVERY_UNDO_ACTION } from '../delivery-undo-words';
import { AUTO_HOLD_AR, AUTO_MARK_WHERE, autoModeOf, type AutoDeliverySettings } from '../auto-delivery';
import { REFUSAL_AR, SINGLE_DOOR_STATES } from './deliver-many';
import { SHIPPING_STATUS_AR } from '../shipping-workflow';
import { storeDayStart, todayKey } from '../store-day';

type Client = typeof Db | Prisma.TransactionClient;

/**
 * «التسليم التلقائي» ON THE TRACKING SCREEN — the mark on a parcel the sweep delivered, and the line above the list:
 * «اليوم تسلّم تلقائي: كذا · بدّه شخص: كذا» with why. Read-only: nothing here writes, and nothing here decides — the sweep and the door do.
 */

/** A parcel the sweep delivered: its delivery row is signed with the sweep's name. */
export { AUTO_MARK_WHERE };

/**
 * Which of these orders the sweep delivered and nobody took back — one read for the page. A delivery a person undid is no longer the
 * sweep's: no mark, no red word (the company may still say «تم التوصيل» against a parcel back on the road).
 */
export async function autoDeliveredIds(db: Client, companyId: string, ids: readonly string[]): Promise<Set<string>> {
  if (ids.length === 0) return new Set();
  const rows = await db.orderActivity.findMany({
    where: { companyId, orderId: { in: [...ids] }, OR: [AUTO_MARK_WHERE, { action: DELIVERY_UNDO_ACTION }] },
    select: { orderId: true, action: true },
  });
  const undone = new Set(rows.filter((r) => r.action === DELIVERY_UNDO_ACTION).map((r) => r.orderId));
  return new Set(rows.filter((r) => r.action !== DELIVERY_UNDO_ACTION && !undone.has(r.orderId)).map((r) => r.orderId));
}

/** The `where` of «بس اللي تسلّموا تلقائي»: delivered by the sweep, never taken back. */
export const autoDeliveredWhere = (companyId: string) => ({
  activities: { some: { companyId, ...AUTO_MARK_WHERE }, none: { companyId, action: DELIVERY_UNDO_ACTION } },
  deliveredAt: { not: null },
});

/** Is some courier of this store still watched after it was taken off ON (`watchUntil`)? Its marks stay on the screen meanwhile. */
export function storeStillWatched(s: AutoDeliverySettings, storeId: string, now: Date): boolean {
  return Object.entries(s.watchUntil).some(([k, until]) => k.endsWith(`:${storeId}`) && Date.parse(until) > now.getTime());
}

/** The couriers of this store whose switch is not OFF. */
export function autoProvidersOf(s: AutoDeliverySettings, storeId: string): Set<string> {
  const out = new Set<string>();
  for (const [k, mode] of Object.entries(s.modes)) {
    const [providerId, store] = k.split(':');
    if (store === storeId && mode !== 'OFF') out.add(providerId);
  }
  return out;
}

export interface AutoLine {
  /** Delivered by the sweep since the store's midnight. */
  deliveredToday: number;
  /** On a courier ON, the company said «تم التوصيل», and it is still a person's. */
  held: number;
  /** On a courier on TRIAL: what ON would deliver now. */
  wouldDeliver: number;
  /** Why the held ones are held, most first. */
  reasons: { reason: string; count: number }[];
}

const NEXT_SWEEP_AR = 'بينتسلّم بالجولة الجاية';
const REASON_CAP = 2000;

export async function autoDeliveryLine(
  db: Client,
  input: {
    companyId: string;
    storeId: string;
    timeZone: string;
    now: Date;
    settings: AutoDeliverySettings;
    waiting: readonly { id: string; shippingStatus: string; deliveryProviderId: string; saidAt: Date }[];
  }
): Promise<AutoLine> {
  const dayStart = storeDayStart(todayKey(input.now, input.timeZone), input.timeZone) ?? new Date(input.now.getTime() - 86_400_000);
  // The reasons are read for the first few thousand; the rest are counted as the next sweep's (a backlog right after the switch).
  // Only the states the sweep delivers from (`auto-deliver.ts`): never a parcel that has not left us.
  const waiting = input.waiting.filter((w) => SINGLE_DOOR_STATES.includes(w.shippingStatus));
  const ids = waiting.slice(0, REASON_CAP).map((w) => w.id);
  // From the orders delivered today first (the order table's own index), then their delivery rows — never the whole activity table.
  const todays = (
    await db.order.findMany({
      where: { companyId: input.companyId, storeId: input.storeId, deliveredAt: { gte: dayStart }, activities: { none: { companyId: input.companyId, action: DELIVERY_UNDO_ACTION } } },
      select: { id: true },
    })
  ).map((o) => o.id);
  const [deliveredToday, undone, pending] = await Promise.all([
    todays.length
      ? db.orderActivity.count({ where: { companyId: input.companyId, orderId: { in: todays }, createdAt: { gte: dayStart }, ...AUTO_MARK_WHERE } })
      : 0,
    ids.length ? db.orderActivity.findMany({ where: { companyId: input.companyId, orderId: { in: ids }, action: DELIVERY_UNDO_ACTION }, select: { orderId: true } }) : [],
    ids.length ? db.orderChangeRequest.findMany({ where: { companyId: input.companyId, orderId: { in: ids }, status: 'PENDING', blocking: true }, select: { orderId: true } }) : [],
  ]);
  const undoneIds = new Set(undone.map((r) => r.orderId));
  const pendingIds = new Set(pending.map((r) => r.orderId));

  let held = 0;
  let wouldDeliver = 0;
  const reasons = new Map<string, number>();
  waiting.forEach((w, i) => {
    const mode = autoModeOf(input.settings, w.deliveryProviderId, input.storeId);
    const reason = i >= REASON_CAP
      ? null
      : undoneIds.has(w.id)
      ? AUTO_HOLD_AR.UNDONE
      : pendingIds.has(w.id)
        ? REFUSAL_AR.CHANGE_PENDING
        : w.shippingStatus === 'FAILED_DELIVERY'
          ? `حالته عندنا «${SHIPPING_STATUS_AR.FAILED_DELIVERY}»`
          : input.settings.delayMinutes > 0 && input.now.getTime() - w.saidAt.getTime() < input.settings.delayMinutes * 60_000
            ? AUTO_HOLD_AR.WAITING
            : null;
    if (mode === 'TRIAL') {
      if (!reason) wouldDeliver++;
      return;
    }
    if (mode !== 'ON') return;
    held++;
    const r = reason ?? NEXT_SWEEP_AR;
    reasons.set(r, (reasons.get(r) ?? 0) + 1);
  });
  return {
    deliveredToday,
    held,
    wouldDeliver,
    reasons: [...reasons].map(([reason, count]) => ({ reason, count })).sort((a, b) => b.count - a.count),
  };
}
