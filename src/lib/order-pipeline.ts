import type { Prisma } from '@prisma/client';
import { CONFIRMATION_REFUSED, DELIVERED_SHIPPING } from './order-state';
import { DOOR_FAILED_SHIPPING, DOOR_RETURNED_SHIPPING } from './cod-vitals';

/**
 * WHERE EACH ORDER STANDS NOW — ONE TILE PER ORDER.
 *
 * The owner (08/12): «اللوحة لازم تكون ديناميكية: لو طلب جديد وانسحب بيصير قيد، لو تأكد بينسحب من القيد بيصير مؤكد، لو
 * انلغى بيصير ملغي، لو انشحن بينسحب من المؤكد للمشحون، لو رُفض بيصير ملغي بعد الشحن، ولو المرفوض استلمه مسؤول المخزون بيصير
 * تم استلام الطلب الملغي».
 *
 * The status tiles used to count two columns apart: «مؤكد» was every order ever confirmed (a delivered one too), «مشحون»
 * every one that ever left, «مرفوض» the refusals on the phone. One order sat in three tiles, and the tiles added up to
 * nothing. Here each order is in exactly ONE stage — where it is today — and the stages add up to the orders of the window:
 *
 *   جديد ← قيد التأكيد ← مؤكد ← مشحون ← مسلّم
 *                    ↘ مؤجل       ↘ ملغي بعد الشحن ← تم استلام المرتجع
 *                    ↘ ملغي قبل الشحن
 *
 * «مشحون» starts at the press that hands the trolley to the company (SHIPPED): a parcel on our own floor waiting for the
 * pickup is still «مؤكد». «تم استلام المرتجع» is the counting desk's receipt (`ReturnReceipt`), not the courier's word
 * RETURNED — the same line `order-outcome.ts` draws for «مرتجع — بانتظار الاستلام». A reading of the stored fields, never stored.
 */

export const PIPELINE = [
  'NEW',
  'CONFIRMING',
  'CONFIRMED',
  'POSTPONED',
  'CANCELLED_BEFORE_SHIPPING',
  'SHIPPED',
  'DELIVERED',
  'CANCELLED_AFTER_SHIPPING',
  'RETURN_RECEIVED',
] as const;
export type PipelineStage = (typeof PIPELINE)[number];

export const PIPELINE_LABEL_AR: Record<PipelineStage, string> = {
  NEW: 'جديد',
  CONFIRMING: 'قيد التأكيد',
  CONFIRMED: 'مؤكد',
  POSTPONED: 'مؤجل',
  CANCELLED_BEFORE_SHIPPING: 'ملغي قبل الشحن',
  SHIPPED: 'مشحون',
  DELIVERED: 'مسلّم',
  CANCELLED_AFTER_SHIPPING: 'ملغي بعد الشحن',
  RETURN_RECEIVED: 'تم استلام المرتجع',
};

/** What each tile holds, for the «?» under it. */
export const PIPELINE_RULE_AR: Record<PipelineStage, string> = {
  NEW: 'ما حدا سحبه لسّا.',
  CONFIRMING: 'انسحب وعم ينشغل عليه — أو ما ردّ ولسّا بالمتابعة.',
  CONFIRMED: 'تأكّد وما انشحن لسّا — بالتجهيز أو على الرف بانتظار الشركة.',
  POSTPONED: 'الزبون طلب يتأجّل.',
  CANCELLED_BEFORE_SHIPPING: 'انرفض على التلفون أو انلغى قبل ما يطلع من المخزن.',
  SHIPPED: 'مع شركة الشحن وما انحسم عند الباب لسّا.',
  DELIVERED: 'استلمه الزبون (كلّه أو جزء منه).',
  CANCELLED_AFTER_SHIPPING: 'رُفض عند الباب أو انطلب رجوعه، وما وصل المخزن لسّا.',
  RETURN_RECEIVED: 'رجع واستلمه المخزن.',
};

/** At the courier and not yet decided at the door. */
export const IN_DELIVERY_SHIPPING = ['SHIPPED', 'OUT_FOR_DELIVERY'] as const;
/** Decided at the door against us: refused, failed, or coming back. */
export const CAME_BACK_SHIPPING = [...DOOR_FAILED_SHIPPING, ...DOOR_RETURNED_SHIPPING] as const;

export interface PipelineSource {
  confirmationStatus: string;
  shippingStatus: string;
  /** Somebody holds it (`claimedById`): a NEW order that was pulled is already being worked. */
  claimed: boolean;
  /** The counting desk wrote a receipt for it. */
  returnReceived: boolean;
}

const has = (list: readonly string[], v: string) => list.includes(v);

export function pipelineStage(o: PipelineSource): PipelineStage {
  const s = o.shippingStatus;
  // Once the parcel has left, the door decides — whatever the confirmation column still says.
  if (has(DELIVERED_SHIPPING, s)) return 'DELIVERED';
  if (has(CAME_BACK_SHIPPING, s)) return o.returnReceived ? 'RETURN_RECEIVED' : 'CANCELLED_AFTER_SHIPPING';
  if (has(IN_DELIVERY_SHIPPING, s)) return 'SHIPPED';
  if (s === 'CANCELLED') return 'CANCELLED_BEFORE_SHIPPING';

  const c = o.confirmationStatus;
  if (has(CONFIRMATION_REFUSED, c)) return 'CANCELLED_BEFORE_SHIPPING';
  if (c === 'CONFIRMED') return 'CONFIRMED';
  if (c === 'POSTPONED') return 'POSTPONED';
  if (c === 'NEW' && !o.claimed) return 'NEW';
  // IN_PROGRESS, NO_ANSWER, FOLLOW_UP_REQUIRED, and a NEW order somebody pulled.
  return 'CONFIRMING';
}

type Db = { order: { groupBy: (args: any) => Promise<any[]> } };

export interface PipelineCount {
  total: number;
  stages: { key: PipelineStage; label: string; rule: string; count: number }[];
}

/**
 * How many orders of `where` sit in each stage. Three GROUP BYs over the two status columns: all of them, the NEW ones
 * somebody holds, and the ones back from the door with a receipt — every row counted once, so the stages add up to `total`.
 */
export async function countPipeline(db: Db, where: Prisma.OrderWhereInput): Promise<PipelineCount> {
  const by = ['confirmationStatus', 'shippingStatus'];
  const [all, claimedNew, received] = await Promise.all([
    db.order.groupBy({ by, where, _count: { _all: true } }),
    db.order.groupBy({ by, where: { AND: [where, { confirmationStatus: 'NEW', claimedById: { not: null } }] }, _count: { _all: true } }),
    db.order.groupBy({
      by,
      where: { AND: [where, { shippingStatus: { in: [...CAME_BACK_SHIPPING] } }, { returnReceipt: { isNot: null } }] },
      _count: { _all: true },
    }),
  ]);
  const keyOf = (g: { confirmationStatus: string; shippingStatus: string }) => `${g.confirmationStatus}|${g.shippingStatus}`;
  const tally = (rows: any[]) => new Map<string, number>(rows.map((r) => [keyOf(r), r._count._all as number]));
  const claimedOf = tally(claimedNew);
  const receivedOf = tally(received);

  const counts = new Map<PipelineStage, number>(PIPELINE.map((k) => [k, 0]));
  const add = (k: PipelineStage, n: number) => n > 0 && counts.set(k, (counts.get(k) ?? 0) + n);
  let total = 0;
  for (const g of all) {
    const n: number = g._count._all;
    total += n;
    const src = { confirmationStatus: g.confirmationStatus, shippingStatus: g.shippingStatus };
    const k = keyOf(g);
    const claimed = Math.min(n, claimedOf.get(k) ?? 0);
    const back = Math.min(n - claimed, receivedOf.get(k) ?? 0);
    add(pipelineStage({ ...src, claimed: true, returnReceived: false }), claimed);
    add(pipelineStage({ ...src, claimed: false, returnReceived: true }), back);
    add(pipelineStage({ ...src, claimed: false, returnReceived: false }), n - claimed - back);
  }

  return {
    total,
    stages: PIPELINE.map((key) => ({ key, label: PIPELINE_LABEL_AR[key], rule: PIPELINE_RULE_AR[key], count: counts.get(key) ?? 0 })),
  };
}
