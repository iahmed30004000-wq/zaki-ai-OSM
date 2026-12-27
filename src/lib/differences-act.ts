import { db } from './db';
import { logAudit } from './audit';
import { createNotification } from './notification';
import { shadowShelf } from './erp/shadow-shelf';
import { leavesTheTrolley, takenOffFrom } from './shipment-cancel';
import { differencesSettings } from './differences-box-settings';
import { NOT_MENTIONED_ACTIVITY } from './not-mentioned';
import { IN_TRANSIT_NOW_AR, cancelAtCourier, notSureAr, refusedAr } from './couriers/remote-cancel';
import {
  COURIER_ACTIVITIES,
  ORDER_KIND_READERS,
  namedOnAStatement,
  WAREHOUSE_TASK_ACTIVITY,
  forgetDifferencesCount,
  type OrderKind,
} from './differences-box';

/**
 * ═══════════════════════════════════════════════════════════════════════
 * THE THREE BUTTONS OF «الفروقات» THAT HAD NO DOOR (item د).
 *
 * The five kinds read from a statement's line are answered at the line's own card, by the doors that already answer it. These three are
 * facts about an order, and each gets one small door:
 *
 *   · «مهمة للمخزن» — a notice to whoever receives this store's returns, with the order NUMBER only, and a mark on the order;
 *   · «كشف ناقص؟» — «طالِب الشركة به» of the not-mentioned queue, written on the order (the statement screen reads the same mark);
 *   · «ما طلع مع الشركة» — the parcel the courier never took goes back to the shelf of packed parcels («للتجهيز»), off its trolley and
 *     with a hold of today, exactly where «أجّل الشحن» leaves a parcel taken off a trolley: no return, no refusal, no stock moved. And
 *     like «أجّل الشحن», the company is asked FIRST to cancel its waybill — outside any transaction — and only a clear yes lets the order
 *     move: a company that refuses has the parcel, and an answer nobody heard changes nothing. The next send makes a new waybill.
 *
 * Each asks the box AGAIN, for this one order, before it does anything: a row seen a minute ago is no licence. None writes a wallet.
 * ═══════════════════════════════════════════════════════════════════════
 */

export type ActOutcome =
  | { ok: true; orderNumber: string }
  | { ok: false; status: number; code: string; error: string };

const refuse = (status: number, code: string, error: string): ActOutcome => ({ ok: false, status, code, error });

export const NOT_A_DIFFERENCE_AR = 'هالطلب ما عاد بالفروقات بهالنوع — حدّث الصفحة.';
export const BOX_OFF_AR = 'صندوق «الفروقات» مطفي — بيتشغّل من «قواعد المال».';
export const MOVED_AR = 'الطلب تغيّر قبل ما ينحفظ — حدّث الصفحة.';
export const BACK_TO_SHELF_REASON = 'ما طلع مع الشركة';
export const CANCELLED_BUT_MOVED_AR = 'انلغت البوليصة عند الشركة، بس الطلب تغيّر قبل ما ينحفظ — راجع الطلب وابعته من جديد إذا لازم.';

class Moved extends Error {}

export async function actOnDifference(p: {
  kind: OrderKind;
  orderId: string;
  companyId: string;
  storeId: string;
  user: { id: string; role: string; name?: string | null };
  now?: Date;
}): Promise<ActOutcome> {
  const now = p.now ?? new Date();
  const settings = await differencesSettings(db, p.companyId);
  if (!settings.enabled) return refuse(409, 'DIFFERENCES_OFF', BOX_OFF_AR);
  // The box's own question, for this one order: still that kind, now — and not waiting on an earlier press.
  const still = (await ORDER_KIND_READERS[p.kind](db, { companyId: p.companyId, storeId: p.storeId, settings, now, orderIds: [p.orderId] })).rows[0];
  if (!still || still.orderId !== p.orderId) return refuse(409, 'NOT_A_DIFFERENCE', NOT_A_DIFFERENCE_AR);
  if (still.waitingSince) return refuse(409, 'ALREADY_HANDED_ON', 'انضغط زرّه من قبل وهو بانتظار غيرك — حدّث الصفحة.');
  const orderNumber = still.orderNumber ?? p.orderId;

  if (p.kind === 'RETURN_NOT_RECEIVED') {
    await db.orderActivity.create({
      data: { companyId: p.companyId, orderId: p.orderId, userId: p.user.id, action: WAREHOUSE_TASK_ACTIVITY, metadata: JSON.stringify({ via: 'differences' }) },
    });
    // The order's NUMBER, never a customer's name or phone («ولا اسم ولا هاتف زبون بالتنبيه أو اللوغ: رقم الطلب بس»).
    await createNotification({
      companyId: p.companyId,
      storeId: p.storeId,
      audience: { permission: 'ops.returns' },
      actorId: p.user.id,
      title: 'مرتجع سلّمته الشركة وما استلمه المخزن',
      message: `الطلب ${orderNumber}: عدّه وسجّل استلامه من «المرتجعات».`,
      type: 'RETURN_WAREHOUSE_TASK',
      link: '/ops/returns',
      orderId: p.orderId,
    });
  } else if (p.kind === 'MISSING_STATEMENT') {
    await db.orderActivity.create({
      data: { companyId: p.companyId, orderId: p.orderId, userId: p.user.id, action: NOT_MENTIONED_ACTIVITY.CHASE_COURIER, metadata: JSON.stringify({ via: 'differences' }) },
    });
  } else {
    const back = await backToTheShelf({ ...p, orderNumber, now });
    if (!back.ok) return back;
  }

  await logAudit({
    companyId: p.companyId,
    userId: p.user.id,
    action: 'DIFFERENCE_HANDLED',
    entity: 'Order',
    entityId: p.orderId,
    newData: { kind: p.kind, orderNumber },
  });
  forgetDifferencesCount(p.companyId, p.storeId);
  return { ok: true, orderNumber };
}

/** «ما طلع مع الشركة»: SHIPPED → READY_FOR_PICKUP, off the trolley, held until today — only while nothing about it has moved. */
async function backToTheShelf(p: {
  orderId: string;
  companyId: string;
  storeId: string;
  user: { id: string; role: string };
  orderNumber: string;
  now: Date;
}): Promise<ActOutcome> {
  const o = await db.order.findFirst({
    where: { id: p.orderId, companyId: p.companyId, storeId: p.storeId },
    select: {
      id: true, shippingStatus: true, shippedAt: true, shippingBatchId: true, version: true,
      trackingNumber: true, labelPrintedAt: true, deliveryProviderId: true, merchantRef: true, courierSendStartedAt: true,
      shippingBatch: { select: { batchNumber: true } },
    },
  });
  if (!o || o.shippingStatus !== 'SHIPPED' || !o.shippedAt) return refuse(409, 'NOT_A_DIFFERENCE', NOT_A_DIFFERENCE_AR);
  const shippedAt = o.shippedAt;

  // The company first, outside any transaction (a courier's server can hang): a refusal means it HAS the parcel.
  const remote = await cancelAtCourier({
    companyId: p.companyId,
    deliveryProviderId: o.deliveryProviderId,
    trackingNumber: o.trackingNumber,
    courierSendStartedAt: o.courierSendStartedAt,
  });
  if (remote.kind === 'IN_FLIGHT') return refuse(409, 'SEND_IN_FLIGHT', IN_TRANSIT_NOW_AR);
  if (remote.kind === 'REFUSED') return refuse(409, 'COURIER_REFUSED', refusedAr(remote.courier, remote.said));
  if (remote.kind === 'UNKNOWN') return refuse(409, 'COURIER_UNSURE', notSureAr(remote.courier));
  const cancelled = remote.kind === 'CANCELLED';

  try {
    await db.$transaction(async (tx) => {
      // Written only while the order is exactly as read: still SHIPPED, the same hand-over, the same trolley, the same version.
      const res = await tx.order.updateMany({
        where: {
          id: o.id, companyId: p.companyId, storeId: p.storeId, shippingStatus: 'SHIPPED',
          shippedAt, shippingBatchId: o.shippingBatchId, version: o.version, deliveredAt: null, returnedAt: null,
        },
        data: {
          ...leavesTheTrolley(),
          shippingStatus: 'READY_FOR_PICKUP',
          shippedAt: null,
          // The shipment list finds a packed parcel with no trolley by its hold — today's, so it is ready for the next trolley at once.
          shipHoldUntil: p.now,
          shipHoldReason: BACK_TO_SHELF_REASON,
          // Their waybill is cancelled: the barcode and the printed label go with it (the next send makes and prints new ones).
          ...(cancelled ? { trackingNumber: null, courierSendStartedAt: null, labelPrintedAt: null } : {}),
          version: { increment: 1 },
        },
      });
      if (res.count !== 1) throw new Moved();
      // And the courier wrote nothing about it meanwhile, and no statement came to name it (both asked again inside the write).
      const heard = await tx.orderActivity.count({
        where: { companyId: p.companyId, orderId: o.id, action: { in: [...COURIER_ACTIVITIES] }, createdAt: { gte: shippedAt } },
      });
      if (heard > 0) throw new Moved();
      if ((await namedOnAStatement(tx, p.companyId, [o])).size > 0) throw new Moved();
      await shadowShelf(tx, o.id); // back in the building: the counters follow in this commit (S26c-2; a SHADOW country only)
      await tx.orderStatusLog.create({
        data: {
          companyId: p.companyId, orderId: o.id, statusType: 'SHIPPING',
          previousValue: 'SHIPPED', newValue: 'READY_FOR_PICKUP',
          changedById: p.user.id, changedByRole: p.user.role,
          note: BACK_TO_SHELF_REASON,
        },
      });
      await tx.orderActivity.create({
        data: {
          companyId: p.companyId, orderId: o.id, userId: p.user.id,
          action: 'TAKEN_OFF_BATCH',
          previousStatus: 'SHIPPED', newStatus: 'READY_FOR_PICKUP',
          metadata: JSON.stringify({
            ...takenOffFrom({
              shippingStatus: o.shippingStatus,
              labelPrintedAt: o.labelPrintedAt,
              trackingNumber: o.trackingNumber,
              deliveryProviderId: o.deliveryProviderId,
              batchNumber: o.shippingBatch?.batchNumber ?? null,
              courierName: cancelled ? remote.courier : null,
            }),
            door: 'NOT_PICKED_UP',
            courierCancelled: cancelled,
            // The box stays packed and labelled: nothing goes back on the shelf, and it is no return.
            stock: 'KEPT',
          }),
        },
      });
    });
  } catch (e) {
    if (e instanceof Moved) {
      if (!cancelled) return refuse(409, 'ORDER_MOVED_ON', MOVED_AR);
      // Their waybill is gone and the order is not where we left it: said plainly, and kept in the audit.
      await logAudit({
        companyId: p.companyId, userId: p.user.id, action: 'DIFFERENCE_COURIER_CANCELLED_ORDER_MOVED', entity: 'Order', entityId: o.id,
        newData: { kind: 'NOT_PICKED_UP', orderNumber: p.orderNumber },
      });
      return refuse(409, 'COURIER_CANCELLED_ORDER_MOVED', CANCELLED_BUT_MOVED_AR);
    }
    throw e;
  }
  return { ok: true, orderNumber: p.orderNumber };
}
