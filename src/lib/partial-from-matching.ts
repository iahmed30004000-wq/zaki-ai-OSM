import type { Prisma } from '@prisma/client';
import type { db } from './db';
import { UndoStopped, undoDelivery } from './delivery-undo';
import { PartialDeliveryRefused, recordPartialDelivery, type DeliveredLine, type PartialOutcome } from './partial-delivery';
import { pickupOpensBox } from './parcel-tracking/pickup-box';
import { ReceiptCorrectionRefused, reopenReceivedReturn } from './return-receipt-correction';
import { runMatching } from './settlement';

type Tx = Prisma.TransactionClient | typeof db;

/**
 * «تسليم جزئي» FROM THE MATCHING CARD (the owner, 8/12) — ONE OPERATION, ONE TRANSACTION.
 *
 * The card «فرق في المبلغ» says the fix is a partial delivery on the order itself, and it had no button for it. This is that button's
 * door: it records the partial delivery with the ordinary recorder (`recordPartialDelivery`, not a second path), and then runs the
 * statement's own matching again, so the card reads the new expected amount by itself.
 *
 *   · An order still on the road: the recorder, as the tracking screens call it.
 *   · An order the system already marks DELIVERED (the company said «تم توصيلها», only part was taken): the delivery is taken back
 *     first by the ordinary undo (`undoDelivery`, with the statement refusal lifted — and ONLY here), then recorded as a partial one.
 *     The stock is not touched by either (the units left the shelf once, and the refused ones come back when the returns desk counts
 *     them); the commission still only ACCRUED is voided by the undo (a partial delivery earns none); the customer's counters are
 *     put right by the undo and the recorder in turn.
 *
 * THE STATEMENT IS LOCKED FIRST (the same row the approval and the close lock), then read (and the order's own row after it — AU-F19-9): if its MATCHING is closed — before, or while this
 * waited for the row — nothing is written and the refusal says so. An approved statement whose matching is still open is NOT closed (8/12). The same holds for any OTHER
 * statement that names the order. Any refusal throws, and the transaction takes back everything it had written.
 */

export class MatchingPartialRefused extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string
  ) {
    super(message);
  }
}

export const MATCHING_PARTIAL_AR = {
  statementGone: 'الكشف غير موجود.',
  statementClosed: 'مطابقة الكشف مغلقة — ما بنقدر نغيّر تسليم الطلب من هون. التصحيح بعد الإغلاق بكشف تسوية.',
  otherClosed: 'هذا الطلب مذكور بكشف ثاني مطابقته مغلقة — ما بنقدر نغيّر تسليمه من هون.',
  notOnThisStatement: 'هذا الطلب مو مذكور بهذا الكشف.',
  orderGone: 'الطلب غير موجود.',
  wrongState: (word: string) => `الطلب بحالة «${word}» — التسليم الجزئي من المطابقة بيشتغل على الطلب اللي بالطريق أو المسجَّل «مسلَّم» بس.`,
  reason: 'تسليم جزئي من شاشة المطابقة — الشركة قالت «تم توصيلها» وبس جزء انسلّم',
} as const;

/** The shipping states the recorder settles (`SETTLEABLE` in partial-delivery.ts) — an order on the road. */
const ON_THE_ROAD = ['SHIPPED', 'OUT_FOR_DELIVERY', 'FAILED_DELIVERY'];

export interface MatchingPartialInput {
  scope: { companyId: string; storeId: string };
  user: { id: string; role: string };
  statementId: string;
  orderId: string;
  lines: DeliveredLine[];
  minorUnit: number;
  note?: string | null;
  /** The company's newest word as a status, read by the server (`newestSaidStatus`). */
  courierWord?: string | null;
  /**
   * «الاستلام كان غلط» (13/12): the order is RETURNED and the warehouse already received it whole, and the company says part was delivered. The reason
   * of the person who corrects it. Absent: an order that is RETURNED is refused as it always was.
   */
  correctReturnReceipt?: { reason: string };
  /** The returns desk's warehouse rule (`reachesWarehouse`), read by the door; needed with `correctReturnReceipt`. */
  mayUseWarehouse?: (w: { id: string; companyId: string; countryId: string }) => Promise<boolean>;
  /** Whether the person holds the undo key — read by the door; only an already-delivered order needs it. */
  mayUndo: boolean;
  /** The word for a state, for the refusal. */
  shippingWord: (status: string) => string;
}

export interface MatchingPartialDone {
  outcome: PartialOutcome;
  /** True when the order was DELIVERED and its delivery was taken back first. */
  undone: boolean;
  /** How many commission entries the undo voided. */
  voided: number;
  /** The statement's matching ran again, inside this transaction. */
  rematched: true;
  /** The received return was reopened first (and what it moved), when the person asked for it. */
  receiptCorrected: { receipt: { from: number; to: number }; takenOff: number } | null;
}

/**
 * WHAT STOPS THE DOOR IS THE MATCHING'S CLOSE, NOT THE APPROVAL (8/12). The approval moves the courier's money into the wallet and nothing else — the
 * orders are settled by the close — so while the matching is still open the correction of an order's delivery is still a question the card may ask.
 * This door writes the order's status and its collected amount and runs the matching again: it NEVER writes, reverses or re-runs a wallet movement
 * (the tests hold the wallet models to «not touched»). Once the matching is closed the way back is a settlement statement.
 */
const closedStatement = (s: { approvedAt?: Date | null; matchingClosedAt: Date | null; status?: string }) => s.matchingClosedAt != null;

export async function partialFromMatching(tx: Tx, input: MatchingPartialInput): Promise<MatchingPartialDone> {
  const { scope } = input;

  // 1. THE STATEMENT ROW, TAKEN — the approval and the close take it too, so one of the two goes first and the other reads the result.
  await tx.$queryRaw`SELECT "id" FROM "courier_statements" WHERE "id" = ${input.statementId} FOR UPDATE`;
  const statement = await tx.courierStatement.findFirst({
    where: { id: input.statementId, companyId: scope.companyId, storeId: scope.storeId },
    select: { id: true, status: true, approvedAt: true, matchingClosedAt: true },
  });
  if (!statement) throw new MatchingPartialRefused(404, 'STATEMENT_NOT_FOUND', MATCHING_PARTIAL_AR.statementGone);
  if (closedStatement(statement)) throw new MatchingPartialRefused(409, 'STATEMENT_CLOSED', MATCHING_PARTIAL_AR.statementClosed);

  /*
   * 2. THE ORDER'S OWN ROW, TAKEN — AFTER the statement, BEFORE it is read (AU-F19-9). The bulk door («استلم المحدد», `FOR UPDATE`) and
   * the single door (`FOR NO KEY UPDATE`) take this row before they read it; without it here, a press on the card and one from the bulk
   * door both read «not recorded» and both wrote. Whoever takes it second waits, then reads what the first wrote (READ COMMITTED re-reads
   * after the wait) and the recorder refuses «سُجِّل تسليم هذا الطلب مسبقاً». The ORDER of the locks is the one every statement door keeps
   * (the force path, the hand link, the parcel swap, the approval and the close): the statement, then the order — and it is the order this
   * door already took them in, since its first write (the undo's claim, the receipt correction's claim, the recorder's lines) comes after
   * the statement. `FOR NO KEY UPDATE`, as the single door: it waits for the bulk door and another press, not for a row that only points
   * to the order (KEY SHARE). Scoped to the session's company and store.
   */
  await tx.$queryRaw`SELECT "id" FROM "orders" WHERE "id" = ${input.orderId} AND "companyId" = ${scope.companyId} AND "storeId" = ${scope.storeId} FOR NO KEY UPDATE`;

  // The order, and that this statement speaks for it (the card it was pressed on).
  const order = await tx.order.findFirst({
    where: { id: input.orderId, companyId: scope.companyId, storeId: scope.storeId },
    select: { id: true, shippingStatus: true, merchantRef: true, trackingNumber: true },
  });
  if (!order) throw new MatchingPartialRefused(404, 'ORDER_NOT_FOUND', MATCHING_PARTIAL_AR.orderGone);

  const refs = [order.merchantRef, order.trackingNumber].filter((x): x is string => !!x);
  const [links, named] = await Promise.all([
    tx.settlementMatch.findMany({
      where: { companyId: scope.companyId, orderId: order.id },
      select: { statementId: true },
    }),
    refs.length === 0
      ? Promise.resolve([] as { statementId: string }[])
      : tx.statementLine.findMany({
          where: {
            statement: { companyId: scope.companyId, storeId: scope.storeId },
            OR: [{ merchantRef: { in: refs } }, { barcode: { in: refs } }],
          },
          select: { statementId: true },
        }),
  ]);
  const namers = new Set([...links.map((l) => l.statementId), ...named.map((l) => l.statementId)]);
  if (!namers.has(input.statementId)) throw new MatchingPartialRefused(409, 'NOT_ON_THIS_STATEMENT', MATCHING_PARTIAL_AR.notOnThisStatement);

  // 3. NO OTHER STATEMENT THAT NAMES IT MAY BE APPROVED OR CLOSED — its money and its settled orders are history.
  const others = [...namers].filter((id) => id !== input.statementId);
  if (others.length > 0) {
    const rows = await tx.courierStatement.findMany({
      where: { id: { in: others }, companyId: scope.companyId, storeId: scope.storeId },
      select: { approvedAt: true, matchingClosedAt: true, status: true },
    });
    if (rows.some(closedStatement)) throw new MatchingPartialRefused(409, 'OTHER_STATEMENT_CLOSED', MATCHING_PARTIAL_AR.otherClosed);
  }

  // 4. THE RECORDING — through the recorder the tracking screens use, after the undo when the order is already «مسلَّم».
  let undone = false;
  let voided = 0;
  const delivered = order.shippingStatus === 'DELIVERED';
  const onTheRoad = ON_THE_ROAD.includes(order.shippingStatus) || pickupOpensBox(order.shippingStatus, input.courierWord ?? null);

  let receiptCorrected: MatchingPartialDone['receiptCorrected'] = null;
  if (input.correctReturnReceipt && order.shippingStatus !== 'RETURNED') {
    throw new MatchingPartialRefused(409, 'NOT_RETURNED', 'الطلب مش مسجَّل «مرتجع» — ما في استلام نصلّحه.');
  }
  if (order.shippingStatus === 'RETURNED' && input.correctReturnReceipt) {
    if (!input.mayUndo) throw new MatchingPartialRefused(403, 'UNDO_FORBIDDEN', 'تصحيح استلام مرتجع بحاجة لمفتاح «التراجع عن التسليم».');
    try {
      const done = await reopenReceivedReturn(tx, { scope, user: input.user, orderId: order.id, lines: input.lines, reason: input.correctReturnReceipt.reason, mayUse: input.mayUseWarehouse ?? (async () => false) });
      receiptCorrected = { receipt: done.receipt, takenOff: done.takenOff };
    } catch (e) {
      if (e instanceof ReceiptCorrectionRefused) throw new MatchingPartialRefused(e.status, e.code, e.message);
      throw e;
    }
  } else if (delivered) {
    if (!input.mayUndo) throw new MatchingPartialRefused(403, 'UNDO_FORBIDDEN', 'تغيير تسليم مسجَّل بحاجة لمفتاح «التراجع عن التسليم».');
    try {
      const done = await undoDelivery(tx, {
        scope,
        user: input.user,
        orderId: order.id,
        reason: MATCHING_PARTIAL_AR.reason,
        viaOpenStatement: true,
      });
      undone = true;
      voided = done.voided;
    } catch (e) {
      if (e instanceof UndoStopped) throw new MatchingPartialRefused(e.status, e.body.code, e.body.error);
      throw e;
    }
  } else if (!onTheRoad) {
    throw new MatchingPartialRefused(409, 'WRONG_STATE', MATCHING_PARTIAL_AR.wrongState(input.shippingWord(order.shippingStatus)));
  }

  let outcome: PartialOutcome;
  try {
    outcome = await recordPartialDelivery(tx, {
      companyId: scope.companyId,
      storeId: scope.storeId,
      orderId: order.id,
      lines: input.lines,
      minorUnit: input.minorUnit,
      userId: input.user.id,
      note: input.note ?? null,
      // After the undo the order is on the road; for an order that never left it, the company's word still counts.
      courierWord: undone || receiptCorrected ? null : input.courierWord ?? null,
    });
  } catch (e) {
    if (e instanceof PartialDeliveryRefused) throw new MatchingPartialRefused(409, e.code, e.message);
    throw e;
  }

  // 5. THE CARD READS THE NEW FIGURE BY ITSELF: this statement's matching, run again — rows nobody answered are rebuilt, answers stay.
  await runMatching(tx, { companyId: scope.companyId, storeId: scope.storeId, statementId: input.statementId, minorUnit: input.minorUnit });

  return { outcome, undone, voided, rematched: true, receiptCorrected };
}
