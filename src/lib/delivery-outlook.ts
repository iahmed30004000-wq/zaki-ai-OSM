import { rateOf } from './order-state';

/**
 * WHAT A ROW'S CONFIRMATIONS BECAME AT THE DOOR — AND WHAT THEY ARE LIKELY TO BECOME.
 *
 * The owner (08/12), for the products, the team and the channels: «نسبة التسليم من الطلبات اللي أكدتها، وكم قيد التسليم
 * — مشحونة بس ما تسلّمت — وجنبها نسبة تقريبية».
 *
 *   نسبة التسليم      = المسلّم ÷ المؤكد
 *   قيد التسليم        = مؤكد ومع شركة الشحن، ما انحسم عند الباب لسّا
 *   التسليم المتوقع ≈ (المسلّم + قيد التسليم × نجاح الباب) ÷ المؤكد
 *
 * «نجاح الباب» is how the door has decided this row's parcels so far: delivered ÷ (delivered + came back). A row with fewer
 * than DOOR_MIN_SAMPLE decided parcels has no rate of its own worth multiplying by, so it borrows the whole store's for the
 * same window — and says so (`expectedFromStore`). Nothing to borrow either: no estimate (null), never a guess dressed as one.
 */

export const DOOR_MIN_SAMPLE = 10;

export interface DoorTally {
  confirmed: number;
  delivered: number;
  /** Shipped, still at the courier. */
  inDelivery: number;
  /** Refused, failed or coming back at the door. */
  cameBack: number;
}

/** delivered ÷ (delivered + came back) as a fraction, or null under the sample. */
export function doorSuccessOf(t: { delivered: number; cameBack: number }): number | null {
  const decided = t.delivered + t.cameBack;
  return decided >= DOOR_MIN_SAMPLE ? t.delivered / decided : null;
}

export interface DeliveryOutlook {
  inDelivery: number;
  /** delivered ÷ confirmed, a percentage. */
  deliveryRate: number | null;
  /** (delivered + inDelivery × door success) ÷ confirmed, a percentage. */
  expectedDeliveryRate: number | null;
  /** The door success multiplied by was the store's, not the row's own. */
  expectedFromStore: boolean;
}

export function deliveryOutlook(t: DoorTally, storeDoorSuccess: number | null): DeliveryOutlook {
  const deliveryRate = rateOf(t.delivered, t.confirmed);
  if (t.confirmed <= 0) return { inDelivery: t.inDelivery, deliveryRate: null, expectedDeliveryRate: null, expectedFromStore: false };
  /*
   * Nothing on the road: nothing to estimate. Not the delivery rate again — a row whose confirmations are all still on our
   * shelf has delivered 0%, and «≈ 0%» beside it would read as a forecast that none of them will arrive (seen on the local
   * copy, 08/12). The estimate is about the parcels at the courier, so it is written only when there are some.
   */
  if (t.inDelivery === 0) return { inDelivery: 0, deliveryRate, expectedDeliveryRate: null, expectedFromStore: false };
  const own = doorSuccessOf(t);
  const door = own ?? storeDoorSuccess;
  if (door === null) return { inDelivery: t.inDelivery, deliveryRate, expectedDeliveryRate: null, expectedFromStore: false };
  const expected = Math.min(100, Math.round(((t.delivered + t.inDelivery * door) / t.confirmed) * 100));
  return { inDelivery: t.inDelivery, deliveryRate, expectedDeliveryRate: expected, expectedFromStore: own === null };
}

/**
 * HIGHEST CONFIRMATION RATE FIRST — the owner's ranking, on any window.
 *
 * A row with fewer than ten decided orders is ranked after the rest (1 of 1 is 100% and means nothing — the same sample
 * `health.ts` refuses to judge); inside each part, rate first, then whoever confirmed more.
 */
export const RANK_MIN_DECIDED = 10;

export function byConfirmationRate<T extends { confirmationRate: number | null; decided: number; confirmed: number }>(rows: T[]): T[] {
  return [...rows].sort((a, b) => {
    const enoughA = a.decided >= RANK_MIN_DECIDED ? 1 : 0;
    const enoughB = b.decided >= RANK_MIN_DECIDED ? 1 : 0;
    if (enoughA !== enoughB) return enoughB - enoughA;
    const ra = a.confirmationRate ?? -1;
    const rb = b.confirmationRate ?? -1;
    return rb - ra || b.confirmed - a.confirmed;
  });
}
