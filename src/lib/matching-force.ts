import type { Prisma } from '@prisma/client';
import type { db } from './db';
import { roundMinor } from './money';
import { explanationOf, EXPLANATION_SENTENCE } from './decision-words';
import { RETURN_FEE_ACTION } from './return-fee';
import { recordPartialDelivery, PartialDeliveryRefused } from './partial-delivery';
import { pickupOpensBox } from './parcel-tracking/pickup-box';
import { appendDeliveryAttempt } from './delivery-attempts';
import { consumeOrderStock } from './stock-consumption';
import { runMatching } from './settlement';
import { hasNoMoney } from './legacy-closeout';

type Tx = Prisma.TransactionClient | typeof db;

/**
 * «رفض عند الاستلام» AND «تسليم جزئي» FROM THE MATCHING CARD — THE TWO BUTTONS THAT ARE NEVER REFUSED (the owner, 15/12).
 *
 * The ordinary card button (`partial-from-matching.ts`) stops on a closed matching, on an order the statement of another company already
 * closed, on a state it does not know. The owner's word: for any order of a statement these two always work — the courier's word on the
 * line is the truth about the parcel, and the person standing at the screen is accountable for it (who and when are written, every press).
 *
 *   REFUSE   the parcel was refused at the door: the order becomes RETURNED (the returns desk receives it like any returned parcel), the
 *            return fee the person states is written as the fee the returns desk and the settlement already read (`RETURN_FEE_BY_STATEMENT`
 *            / `ReturnReceipt.courierFeeAmount`), and the loss — the fee — is the order's own line in profit (`MATCHING_FORCED_OUTCOME`).
 *   PARTIAL  part of the parcel was taken: the pieces typed become `deliveredQty`, the rest `returnedQty`, the order PARTIALLY_DELIVERED (the
 *            returns desk receives the rest), and the amount the person says was received is kept on the order's timeline.
 *
 * WHAT THESE DO NOT DO — the same promise the card's door keeps: no wallet movement, no `collectedAmount`, no commission entry, no row of
 * the statement is written or removed (its total stays exactly as the company sent it). An order that already carries recorded money keeps
 * it: the door says so in its answer and in the audit row (`moneyKept`), because reversing a wallet is a settlement statement's job.
 * Stock: an order on the road goes through the ordinary recorder (`recordPartialDelivery`); one the system already holds as delivered had
 * its stock consumed whole, and the refused pieces come back when the returns desk counts them — nothing here moves a batch twice.
 */

export const FORCE_KINDS = ['REFUSE', 'PARTIAL'] as const;
export type ForceKind = (typeof FORCE_KINDS)[number];

/** The timeline row of every forced outcome: the audit trail of the order AND the row profit reads for a forced refusal's loss. */
export const FORCED_OUTCOME_ACTION = 'MATCHING_FORCED_OUTCOME';

export const FORCE_AUDIT = { REFUSE: 'MATCHING_REFUSAL_FORCED', PARTIAL: 'MATCHING_PARTIAL_FORCED', REFUSED_PRESS: 'MATCHING_FORCE_REFUSED' } as const;

export const FORCE_AR = {
  statementGone: 'الكشف غير موجود.',
  orderGone: 'الطلب غير موجود.',
  notOnThisStatement: 'هذا الطلب مو مذكور بهذا الكشف.',
  reason: EXPLANATION_SENTENCE,
  feeBad: 'أجرة الشحن لازم تكون رقم من صفر وفوق.',
  feeTooBig: 'أجرة الشحن أكبر من قيمة الطلب — راجع الرقم.',
  amountBad: 'المبلغ المستلم لازم يكون رقم من صفر وفوق.',
  noLines: 'الطلب بلا بنود.',
  unknownLine: 'بند ما بينتمي لهذا الطلب.',
  quantityRange: (name: string, max: number) => `الكمية المسلَّمة من «${name}» لازم تكون بين صفر و${max}.`,
  nothingTaken: 'ما استُلمت ولا قطعة — هيك بيكون رفض كامل، استعمل زر «رفض عند الاستلام».',
  allTaken: 'استُلمت كل القطع — هيك بيكون تسليم كامل مش جزئي.',
  moneyKept: 'الطلب عليه مبلغ مسجَّل من قبل — ما انلمس. تصحيح المحفظة بكشف تسوية.',
} as const;

export class ForceRefused extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string
  ) {
    super(message);
  }
}

export interface ForceInput {
  scope: { companyId: string; storeId: string };
  user: { id: string };
  statementId: string;
  orderId: string;
  kind: ForceKind;
  /** The person's reason, in words (the same rule as every correction: five real characters). */
  reason: string;
  minorUnit: number;
  /** REFUSE: the return fee the company deducted, typed or accepted from the prefill. */
  fee?: number;
  /** PARTIAL: the pieces taken, per line. */
  lines?: { itemId: string; deliveredQty: number }[];
  /** PARTIAL: what the person says was received, by hand. */
  receivedAmount?: number;
  /** The company's newest word as a status (`newestSaidStatus`), so a parcel at «بانتظار الاستلام» counts as on the road. */
  courierWord?: string | null;
}

export interface ForceDone {
  kind: ForceKind;
  status: 'RETURNED' | 'PARTIALLY_DELIVERED';
  was: string;
  fee: number | null;
  receivedAmount: number | null;
  /** True when the order carried recorded money that this press left alone. */
  moneyKept: boolean;
  deliveredUnits: number;
  returnedUnits: number;
  rematched: boolean;
}

const ON_THE_ROAD = ['SHIPPED', 'OUT_FOR_DELIVERY', 'FAILED_DELIVERY'];
/** `COLLECTED` is the word the order's own door writes: no money either (the same reading `judgeUndo` has). */
const NO_MONEY_WORD = 'COLLECTED';

/** The order's own number, rounded to the currency, or null when it is not a number ≥ 0. */
export function moneyOrNull(v: unknown, minorUnit: number): number | null {
  if (typeof v !== 'number' || !Number.isFinite(v) || v < 0) return null;
  return roundMinor(v, minorUnit);
}

export async function forceMatchingOutcome(tx: Tx, input: ForceInput): Promise<ForceDone> {
  const { scope } = input;
  if (explanationOf(input.reason) === null) throw new ForceRefused(400, 'REASON', FORCE_AR.reason);

  // 1. THE STATEMENT: it must exist for this store. Its CLOSE is not asked — the point of this door. The row is locked like the approval and
  // the close lock it, so a close that is running reads this press's result and not the other way round.
  await tx.$queryRaw`SELECT "id" FROM "courier_statements" WHERE "id" = ${input.statementId} FOR UPDATE`;
  const statement = await tx.courierStatement.findFirst({
    where: { id: input.statementId, companyId: scope.companyId, storeId: scope.storeId },
    select: { id: true, matchingClosedAt: true },
  });
  if (!statement) throw new ForceRefused(404, 'STATEMENT_NOT_FOUND', FORCE_AR.statementGone);

  // 2. THE ORDER, and that this statement speaks for it.
  const order = await tx.order.findFirst({
    where: { id: input.orderId, companyId: scope.companyId, storeId: scope.storeId },
    select: {
      id: true, orderNumber: true, merchantRef: true, trackingNumber: true, shippingStatus: true, settlementStatus: true,
      collectedAmount: true, totalAmount: true, deliveryFee: true, customerId: true, deliveredAt: true, returnedAt: true,
      items: { select: { id: true, productName: true, quantity: true, freeQuantity: true, deliveredQty: true, returnedQty: true } },
      returnReceipt: { select: { id: true, courierFeeCharged: true, courierFeeAmount: true } },
    },
  });
  if (!order) throw new ForceRefused(404, 'ORDER_NOT_FOUND', FORCE_AR.orderGone);

  const refs = [order.merchantRef, order.trackingNumber].filter((x): x is string => !!x);
  const [link, line] = await Promise.all([
    tx.settlementMatch.findFirst({ where: { companyId: scope.companyId, orderId: order.id, statementId: input.statementId }, select: { id: true } }),
    refs.length === 0
      ? Promise.resolve(null)
      : tx.statementLine.findFirst({
          where: { statementId: input.statementId, OR: [{ merchantRef: { in: refs } }, { barcode: { in: refs } }] },
          select: { id: true },
        }),
  ]);
  if (!link && !line) throw new ForceRefused(409, 'NOT_ON_THIS_STATEMENT', FORCE_AR.notOnThisStatement);

  if (order.items.length === 0) throw new ForceRefused(409, 'NO_LINES', FORCE_AR.noLines);
  const shippedOf = (i: { quantity: number; freeQuantity: number }) => i.quantity + i.freeQuantity;
  const was = order.shippingStatus;
  const settlement = String(order.settlementStatus ?? 'PENDING');
  const hadMoney = (order.collectedAmount != null && Number(order.collectedAmount) > 0) || (!hasNoMoney(settlement) && settlement !== NO_MONEY_WORD);
  const onTheRoad = ON_THE_ROAD.includes(was) || pickupOpensBox(was, input.courierWord ?? null);
  const note = `${input.reason.trim()}`;

  let status: ForceDone['status'];
  let fee: number | null = null;
  let receivedAmount: number | null = null;
  let deliveredUnits = 0;
  let returnedUnits = 0;

  if (input.kind === 'REFUSE') {
    fee = moneyOrNull(input.fee ?? 0, input.minorUnit);
    if (fee === null) throw new ForceRefused(400, 'FEE', FORCE_AR.feeBad);
    // A return fee is a loss the parcel cannot exceed in value: the cap is read from the order, never a number in code.
    if (fee > Number(order.totalAmount ?? 0) + Number(order.deliveryFee ?? 0)) throw new ForceRefused(400, 'FEE_TOO_BIG', FORCE_AR.feeTooBig);
    status = 'RETURNED';
    returnedUnits = order.items.reduce((s, i) => s + shippedOf(i), 0);

    if (was === 'RETURNED') {
      // Already coming back: nothing to change on the order itself — only the fee, the trail and the audit below.
    } else if (onTheRoad) {
      try {
        await recordPartialDelivery(tx, {
          companyId: scope.companyId, storeId: scope.storeId, orderId: order.id, minorUnit: input.minorUnit, userId: input.user.id,
          lines: order.items.map((i) => ({ itemId: i.id, deliveredQty: 0 })), note, courierWord: input.courierWord ?? null,
        });
      } catch (e) {
        if (e instanceof PartialDeliveryRefused) throw new ForceRefused(409, e.code, e.message);
        throw e;
      }
    } else {
      // Held as delivered (or any other state): the order is rewritten as returned whole. Its stock was consumed whole when it left, and the
      // returns desk puts the pieces back when it counts them — no batch is touched here.
      for (const i of order.items) {
        await tx.orderItem.update({ where: { id: i.id }, data: { deliveredQty: 0, returnedQty: shippedOf(i) } });
      }
      await tx.order.update({
        where: { id: order.id },
        data: { shippingStatus: 'RETURNED', deliveredAt: null, returnedAt: new Date(), returnReason: note, version: { increment: 1 } },
      });
      if (was === 'DELIVERED' || was === 'PARTIALLY_DELIVERED') {
        // The customer's record: the delivery the door counted is taken back, the refusal counted (never below zero).
        await tx.customer.updateMany({ where: { id: order.customerId, deliveredOrders: { gt: 0 } }, data: { deliveredOrders: { decrement: 1 } } });
        await tx.customer.update({ where: { id: order.customerId }, data: { cancelledOrders: { increment: 1 } } });
      }
      await appendDeliveryAttempt(tx, {
        orderId: order.id, companyId: scope.companyId, result: 'FAILED', failureReason: 'CUSTOMER_REFUSED', note, deliveryProviderId: null, userId: input.user.id,
      });
    }

    // The fee, on the two roads the settlement already reads: the receipt when there is one, the timeline row the returns desk reads when not.
    if (order.returnReceipt) {
      await tx.returnReceipt.update({ where: { id: order.returnReceipt.id }, data: { courierFeeCharged: true, courierFeeAmount: fee } });
    }
    await tx.orderActivity.create({
      data: {
        companyId: scope.companyId, orderId: order.id, userId: input.user.id, action: RETURN_FEE_ACTION,
        metadata: JSON.stringify({ statement: input.statementId, fee, was: null, onReceipt: !!order.returnReceipt, forced: true }),
      },
    });
  } else {
    const given = new Map((input.lines ?? []).map((l) => [l.itemId, l.deliveredQty]));
    const byId = new Map(order.items.map((i) => [i.id, i]));
    for (const l of input.lines ?? []) {
      const item = byId.get(l.itemId);
      if (!item) throw new ForceRefused(400, 'UNKNOWN_LINE', FORCE_AR.unknownLine);
      if (!Number.isInteger(l.deliveredQty) || l.deliveredQty < 0 || l.deliveredQty > shippedOf(item)) {
        throw new ForceRefused(400, 'QUANTITY_OUT_OF_RANGE', FORCE_AR.quantityRange(item.productName, shippedOf(item)));
      }
    }
    deliveredUnits = order.items.reduce((s, i) => s + (given.get(i.id) ?? 0), 0);
    const total = order.items.reduce((s, i) => s + shippedOf(i), 0);
    returnedUnits = total - deliveredUnits;
    if (deliveredUnits === 0) throw new ForceRefused(400, 'NOTHING_TAKEN', FORCE_AR.nothingTaken);
    if (returnedUnits === 0) throw new ForceRefused(400, 'ALL_TAKEN', FORCE_AR.allTaken);
    receivedAmount = moneyOrNull(input.receivedAmount, input.minorUnit);
    if (receivedAmount === null) throw new ForceRefused(400, 'AMOUNT', FORCE_AR.amountBad);
    status = 'PARTIALLY_DELIVERED';

    if (onTheRoad) {
      try {
        await recordPartialDelivery(tx, {
          companyId: scope.companyId, storeId: scope.storeId, orderId: order.id, minorUnit: input.minorUnit, userId: input.user.id,
          lines: order.items.map((i) => ({ itemId: i.id, deliveredQty: given.get(i.id) ?? 0 })), note, courierWord: input.courierWord ?? null,
        });
      } catch (e) {
        if (e instanceof PartialDeliveryRefused) throw new ForceRefused(409, e.code, e.message);
        throw e;
      }
    } else if (was !== 'PARTIALLY_DELIVERED' || order.items.some((i) => (i.deliveredQty ?? -1) !== (given.get(i.id) ?? 0))) {
      for (const i of order.items) {
        const d = given.get(i.id) ?? 0;
        await tx.orderItem.update({ where: { id: i.id }, data: { deliveredQty: d, returnedQty: shippedOf(i) - d } });
      }
      await tx.order.update({
        where: { id: order.id },
        data: { shippingStatus: 'PARTIALLY_DELIVERED', deliveredAt: order.deliveredAt ?? new Date(), returnedAt: null, version: { increment: 1 } },
      });
      if (was === 'RETURNED') {
        await tx.customer.updateMany({ where: { id: order.customerId, cancelledOrders: { gt: 0 } }, data: { cancelledOrders: { decrement: 1 } } });
        await tx.customer.update({ where: { id: order.customerId }, data: { deliveredOrders: { increment: 1 } } });
      }
      // A parcel that came back whole was never consumed; the part taken leaves the shelf now. (Idempotent: a parcel already consumed is left alone.)
      await consumeOrderStock(tx, { orderId: order.id, companyId: scope.companyId, userId: input.user.id });
      await appendDeliveryAttempt(tx, {
        orderId: order.id, companyId: scope.companyId, result: 'PARTIALLY_DELIVERED', failureReason: null, note, deliveryProviderId: null, userId: input.user.id,
      });
    }
  }

  // The trail on the order's own timeline — and the row profit reads for a forced refusal's loss (kind REFUSE, `fee`).
  await tx.orderActivity.create({
    data: {
      companyId: scope.companyId, orderId: order.id, userId: input.user.id, action: FORCED_OUTCOME_ACTION, previousStatus: was, newStatus: status,
      metadata: JSON.stringify({
        kind: input.kind, statementId: input.statementId, reason: note, fee, receivedAmount, deliveredUnits, returnedUnits,
        matchingClosed: statement.matchingClosedAt != null, moneyKept: hadMoney,
      }),
    },
  });
  if (note) {
    await tx.orderNote.create({
      data: {
        companyId: scope.companyId, orderId: order.id, authorId: input.user.id, kind: 'internal',
        body: `${input.kind === 'REFUSE' ? 'رفض عند الاستلام' : 'تسليم جزئي'} من المطابقة: ${note}${fee != null ? ` — أجرة الشحن ${fee}` : ''}${receivedAmount != null ? ` — المستلم ${receivedAmount}` : ''}`,
      },
    });
  }

  // THE AUDIT ROW, in the same transaction: a press that is rolled back leaves no row claiming it happened. Who and when (`createdAt`).
  await tx.auditLog.create({
    data: {
      companyId: scope.companyId, userId: input.user.id, action: FORCE_AUDIT[input.kind], entity: 'Order', entityId: order.id,
      previousData: JSON.stringify({ shippingStatus: was, settlementStatus: order.settlementStatus ?? null, collectedAmount: order.collectedAmount ?? null }),
      newData: JSON.stringify({
        statementId: input.statementId, status, reason: note, fee, receivedAmount, deliveredUnits, returnedUnits,
        matchingClosed: statement.matchingClosedAt != null, moneyKept: hadMoney,
      }),
    },
  });

  // The card reads the new figure by itself — only while the matching is still open (a closed one is frozen, and this never rewrites it).
  let rematched = false;
  if (statement.matchingClosedAt == null) {
    await runMatching(tx, { companyId: scope.companyId, storeId: scope.storeId, statementId: input.statementId, minorUnit: input.minorUnit });
    rematched = true;
  }

  return { kind: input.kind, status, was, fee, receivedAmount, moneyKept: hadMoney, deliveredUnits, returnedUnits, rematched };
}
