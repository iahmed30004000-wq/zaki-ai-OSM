import { NextResponse } from 'next/server';
import { z } from 'zod';
import { db } from '@/lib/db';
import { requireContext } from '@/lib/geo-context';
import { can, requirePermission } from '@/lib/authorization';
import { apiErrorResponse } from '@/lib/api-error';
import { logAudit } from '@/lib/audit';
import { announceOrderChange } from '@/lib/statement-erp';
import { reachesWarehouse } from '@/lib/warehouses';
import { EXPLANATION_SENTENCE, explanationOf } from '@/lib/decision-words';
import { PartialDeliveryRefused, recordPartialDelivery } from '@/lib/partial-delivery';
import { newestSaidStatus } from '@/lib/parcel-tracking/newest-said';
import { MatchingPartialRefused, partialFromMatching } from '@/lib/partial-from-matching';
import { AcceptRefused, acceptCourierAfterPartial, type AcceptedAfterPartial } from '@/lib/accept-after-partial';
import { SHIPPING_STATUS_AR } from '@/lib/shipping-workflow';
import { doorMoney } from '@/lib/settlement';
import { roundMinor } from '@/lib/money';
import { zodMessage } from '@/lib/zod-message';
import { announceDeskMoves, deskAnnounceMode, type DeskAnnounceMode, type DeskMove } from '@/lib/apps/desk-announce';

/**
 * POST /api/ops/tracking/deliver — settle a parcel at the door.
 *
 * One endpoint for all three outcomes, because they are the same event seen
 * from different line counts: everything taken is DELIVERED, some taken is
 * PARTIALLY_DELIVERED, nothing taken is RETURNED. Splitting them into three
 * endpoints would invite three different fee rules.
 *
 * The refused units are REPORTED, not restocked. Stock re-entry is
 * count-and-inspect on /ops/returns, done when the parcel is physically
 * back — not when the courier says it is coming.
 */

/**
 * THE TWO COMMON OUTCOMES ARE A WORD, NOT A LINE LIST.
 *
 * Almost every parcel is «all of it» or «none of it». Making the screen
 * send a full line list for those means the client has to KNOW the lines
 * — a fetch before the click, and a chance to send the wrong set — to say
 * something the server can read off the order itself.
 *
 * `outcome` is that word. `lines` stays for the partial case, which is
 * the only one that genuinely needs counting. One endpoint still, and one
 * fee rule: `outcome` is expanded into lines here, three lines below, and
 * everything after it is the path it always was.
 */
const schema = z.union([
  z.object({
    orderId: z.string().uuid(),
    outcome: z.enum(['ALL', 'NONE']),
    note: z.string().trim().max(300).optional(),
    /**
     * «الشركة لسا ما قالت» (item أ): the press was made AGAINST a linked company's word, from the window that asks. Its reason is the
     * note, and it must be one (the one explanation rule); the audit row says so.
     */
    againstCourier: z.literal(true).optional(),
  }).refine((v) => !v.againstCourier || explanationOf(v.note) !== null, { message: EXPLANATION_SENTENCE, path: ['note'] }),
  z.object({
    orderId: z.string().uuid(),
    lines: z
      .array(z.object({ itemId: z.string().uuid(), deliveredQty: z.number().int().min(0).max(10_000) }))
      .min(1)
      .max(100),
    note: z.string().trim().max(300).optional(),
    /**
     * ASK WHAT THIS WOULD COLLECT, AND WRITE NOTHING.
     *
     * `DeliverDialog` showed the money a courier is about to be told to
     * collect, and it worked the figure out ITSELF — a second copy of the
     * door's rule, carried on `the-frontend-invariants.test.ts`'s DIVERGED
     * list. The two disagreed, measured:
     *
     *   an order with a thank-you-page upsell   door 29.5   screen 24.5
     *   the same, one of two units refused      door 18.5   screen 13.5
     *   Syrian pounds, whole units              door 21     screen 21.333…
     *
     * The upsell has no LINE, so the screen's loop over lines could never
     * see it, and nothing in the browser rounded by the store's currency.
     * The courier was told a figure five dinars short of what the door
     * would actually record.
     *
     * The contract forbids computing a COD in a browser at all, so the
     * answer is not a corrected copy — it is this: the same door, reading
     * the same order, running the SAME `doorMoney`, and returning the
     * figures for the screen to print.
     */
    preview: z.literal(true).optional(),
    /**
     * THE MATCHING CARD'S «تسليم جزئي» (8/12): the press came from a line of an OPEN statement. The same recorder runs — after the
     * ordinary undo when the order is already «مسلَّم» — and the statement's matching runs again, in ONE transaction that locks the
     * statement first (`lib/partial-from-matching.ts`). Needs the undo key as well; a statement whose matching is closed refuses (an approved one with the matching still open does not — 8/12).
     */
    viaStatement: z
      .object({
        statementId: z.string().uuid(),
        // «الاستلام كان غلط» (13/12): the warehouse received the whole parcel back, the company says part was delivered — the reason, five real characters at least.
        correctReturnReceipt: z.object({ reason: z.string().trim().max(300).refine((n) => explanationOf(n) !== null, EXPLANATION_SENTENCE) }).optional(),
        /**
         * «سجّل القطع واعتمد رقم الشركة» (13/12): the company calls the line «partial» and our order was never recorded so. After the pieces
         * are recorded and the matching has run again, THE ANSWER «اعتُمد رقم الشركة» is written in the same transaction, with this reason
         * (`lib/accept-after-partial.ts`). Needs `settlement.review` as well; any refusal takes the pieces back with it.
         */
        acceptCourierFigure: z.object({ note: z.string().trim().max(300).refine((n) => explanationOf(n) !== null, EXPLANATION_SENTENCE) }).optional(),
      })
      .optional(),
  }),
]);

export async function POST(req: Request) {
  try {
    // The store too: the order was found by company alone, so an id from
    // another store of the same company could be delivered from this one.
    const { user, companyId, storeId, country } = await requireContext();
    // Recording what happened at the customer's door is its own box (PR-8). The migration gave it to every holder of
    // `ops.track`, the key it rode on, so nobody lost it and nobody gained it. Listing the parcels stays `ops.track`.
    await requirePermission('ops.deliver');

    const parsed = schema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) {
      return NextResponse.json({ error: zodMessage(parsed.error) }, { status: 400 });
    }

    /**
     * A word becomes the line list, read from the order rather than taken
     * from the request: «all of it» means every unit this order actually
     * has, not every unit a client thought it had.
     */
    const asked = parsed.data;
    let lines: { itemId: string; deliveredQty: number }[];
    if ('outcome' in asked) {
      const items = await db.orderItem.findMany({
        where: { orderId: asked.orderId, order: { companyId, storeId } },
        select: { id: true, quantity: true, freeQuantity: true },
      });
      if (items.length === 0) {
        return NextResponse.json({ error: 'لا بنود لهذا الطلب' }, { status: 404 });
      }
      lines = items.map((i) => ({
        itemId: i.id,
        deliveredQty: asked.outcome === 'ALL' ? i.quantity + i.freeQuantity : 0,
      }));
    } else {
      lines = asked.lines;
    }

    /*
     * THE PREVIEW ANSWERS AND STOPS. No transaction, no stock, no audit —
     * the person has not pressed anything yet. It is deliberately AFTER the
     * permission check and the `outcome` expansion, so what it prices is
     * exactly what a submit would price.
     */
    if ('preview' in asked && asked.preview) {
      const order = await db.order.findFirst({
        where: { id: asked.orderId, companyId, storeId },
        select: {
          priceIncludesDelivery: true,
          deliveryFee: true,
          addOns: { select: { quantity: true, price: true } },
          items: {
            select: { id: true, quantity: true, freeQuantity: true, unitPrice: true, discountShare: true, lineTotal: true },
          },
        },
      });
      if (!order) return NextResponse.json({ error: 'الطلب غير موجود' }, { status: 404 });

      const asKept = new Map(lines.map((l) => [l.itemId, l.deliveredQty]));
      const money = doorMoney(
        {
          items: order.items.map((i) => ({ ...i, deliveredQty: asKept.get(i.id) ?? 0 })),
          addOns: order.addOns,
          priceIncludesDelivery: order.priceIncludesDelivery,
          deliveryFee: order.deliveryFee,
        },
        country.minorUnit
      );
      return NextResponse.json({
        preview: {
          goods: money.goods,
          addOns: money.addOns,
          fee: money.fee,
          collected: money.collected,
          // What the company's statement line is measured against: the collected figure less the delivery fee the courier keeps
          // (`expectedAmountFor`'s own subtraction, done here so the screen never does arithmetic on money).
          net: roundMinor(money.collected - money.fee, country.minorUnit),
          anythingTaken: money.anythingTaken,
        },
      });
    }

    const viaStatement = 'viaStatement' in asked ? asked.viaStatement : undefined;
    // The matching card's operation needs BOTH keys, whatever the order's state: the button is not drawn without them, and the door says it again.
    if (viaStatement && !can(user, 'ops.undo_delivery')) {
      return NextResponse.json(
        { error: 'تغيير التسليم من شاشة المطابقة بيحتاج مفتاح «التراجع عن التسليم» كمان.', code: 'FORBIDDEN' },
        { status: 403 }
      );
    }

    // Correcting a received return touches the returns desk's own count and the shelf: its key too, before any write.
    if (viaStatement?.correctReturnReceipt) await requirePermission('ops.returns');
    // The answer rides the same press: it needs its own key, asked before anything is written.
    if (viaStatement?.acceptCourierFigure) await requirePermission('settlement.review');

    // F-20 — «تسليم ومرتجع المكاتب: مين بيسمع؟», read once for the press (`apps/desk-announce.ts`). The matching card's operation is not
    // one of the desks this option speaks for (BACKLOG F20-1): it is not even read there.
    const announceMode: DeskAnnounceMode = viaStatement ? 'OFF' : await deskAnnounceMode(db, companyId);
    const moves: DeskMove[] = [];

    try {
      let undone = false;
      let rematched = false;
      let receiptCorrected: { receipt: { from: number; to: number }; takenOff: number } | null = null;
      let accepted: AcceptedAfterPartial | null = null;
      // The company's newest word as the door read it inside the transaction — the audit row's fact, not the client's claim.
      let wordAtPress: string | null = null;
      const outcome = viaStatement
        ? await db
            .$transaction(
              async (tx) => {
                const done = await partialFromMatching(tx, {
                  scope: { companyId, storeId },
                  user: { id: user.id, role: user.role },
                  statementId: viaStatement.statementId,
                  orderId: parsed.data.orderId,
                  lines,
                  minorUnit: country.minorUnit,
                  note: parsed.data.note ?? null,
                  courierWord: await newestSaidStatus(tx, companyId, parsed.data.orderId),
                  mayUndo: true,
                  ...(viaStatement.correctReturnReceipt
                    ? { correctReturnReceipt: viaStatement.correctReturnReceipt, mayUseWarehouse: (w: { id: string; companyId: string; countryId: string }) => reachesWarehouse(user, companyId, w) }
                    : {}),
                  shippingWord: (st) => (SHIPPING_STATUS_AR as Record<string, string>)[st] ?? st,
                });
                undone = done.undone;
                rematched = done.rematched;
                receiptCorrected = done.receiptCorrected;
                // The answer, in this same transaction: a refusal throws and the pieces go with it.
                if (viaStatement.acceptCourierFigure) {
                  accepted = await acceptCourierAfterPartial(tx, {
                    companyId, storeId, userId: user.id, statementId: viaStatement.statementId, orderId: parsed.data.orderId,
                    note: viaStatement.acceptCourierFigure.note, minorUnit: country.minorUnit,
                  });
                }
                return done.outcome;
              },
              { timeout: 30_000, maxWait: 10_000 }
            )
        : await db.$transaction(async (tx) => {
            /*
             * F-19 · A-052 (RV1732) — THE ROW FIRST, THE SAME LOCK «استلم المحدد» TAKES FOR EACH PARCEL. Two presses on
             * one parcel — two people, or the row and «استلم المحدد», or «استلم» with «رفض / ملغى» — both read «not recorded» and
             * both wrote: the customer's counters twice, a parcel both delivered and returned. Whoever takes the lock second waits,
             * then reads what the first wrote (READ COMMITTED re-reads after the wait) and is refused «سُجِّل تسليم هذا الطلب مسبقاً».
             * `FOR NO KEY UPDATE` (round 1): it waits for the bulk door's `FOR UPDATE` and for another single press, but not for a
             * row that merely points to the order (a note, a status log: KEY SHARE) nor fights the receipt's own NO KEY UPDATE
             * later in the same transaction. Scoped to the session's company and store.
             */
            await tx.$queryRaw`SELECT "id" FROM "orders" WHERE "id" = ${parsed.data.orderId} AND "companyId" = ${companyId} AND "storeId" = ${storeId} FOR NO KEY UPDATE`;
            wordAtPress = await newestSaidStatus(tx, companyId, parsed.data.orderId);
            return recordPartialDelivery(tx, {
              courierWord: wordAtPress,
              companyId,
              storeId,
              orderId: parsed.data.orderId,
              lines,
              minorUnit: country.minorUnit,
              userId: user.id,
              note: parsed.data.note ?? null,
              ...(announceMode !== 'OFF' ? { announce: { mode: announceMode, moved: (m: DeskMove) => moves.push(m) } } : {}),
            });
          }, { timeout: 15_000, maxWait: 10_000 });

      await logAudit({
        companyId, userId: user.id, action: 'PARTIAL_DELIVERY_RECORDED',
        entity: 'Order', entityId: parsed.data.orderId,
        newData: {
          status: outcome.status,
          collectedAmount: outcome.collectedAmount,
          deliveryFee: outcome.deliveryFee,
          linesDelivered: outcome.linesDelivered,
          linesReturned: outcome.linesReturned,
          // Which of the two settlements this door visit left open.
          completion: outcome.completion.degree,
          awaiting: outcome.completion.awaiting,
          // The matching card's operation: from which statement, and whether a recorded delivery was taken back first.
          ...(viaStatement ? { viaStatement: viaStatement.statementId, deliveryUndone: undone, rematched } : {}),
          ...(receiptCorrected ? { receiptCorrected, correctionReason: viaStatement?.correctReturnReceipt?.reason } : {}),
          ...(accepted ? { courierFigureAccepted: (accepted as AcceptedAfterPartial).kind } : {}),
          // Pressed against the linked company's own word, with a written reason (the order's note carries it).
          ...('againstCourier' in asked && asked.againstCourier ? { againstCourierWord: true, courierWordAtPress: wordAtPress } : {}),
        },
      });

      // The answer's own trail, the very row the resolve door writes (the audit view reads it), beside the delivery's.
      const answered = accepted as AcceptedAfterPartial | null;
      if (answered?.kind === 'ACCEPTED') {
        await logAudit({
          companyId, userId: user.id, action: 'SETTLEMENT_DIFFERENCE_RESOLVED',
          entity: 'SettlementMatch', entityId: answered.matchId,
          previousData: { resolution: null },
          newData: { resolution: 'ACCEPTED_COURIER', ...answered.audit, viaPartialDelivery: true },
        });
      }

      // S30 — the money swap (SHADOW/ON of the country only; OFF: one settings read): a statement that names this order may now hold other figures than the ERP was told. After the commit, never fails the answer.
      await announceOrderChange({ companyId, countryId: country.id, orderId: parsed.data.orderId });

      // F-20 — after the commit, through the order window's own announcer and conversions queue. OFF: returns at once, reads nothing.
      await announceDeskMoves(companyId, announceMode, moves);

      return NextResponse.json({
        ...outcome,
        ...(viaStatement ? { deliveryUndone: undone, rematched } : {}),
        ...(receiptCorrected ? { receiptCorrected } : {}),
        ...(accepted ? { accepted } : {}),
        message:
          outcome.status === 'DELIVERED'
            ? `سُلِّم كاملاً — المتوقَّع ${outcome.collectedAmount} ${country.currencyCode}، بانتظار التحصيل`
            : outcome.status === 'RETURNED'
              ? 'لم يُستلم شيء — الطلب مرتجع'
              : // A PARTIAL DELIVERY SAYS SO OUT LOUD.
                //
                // «واذا اتمم واحد فهو اتمم جزءي، ما بنغلق غير كامل» — the
                // person at this screen has just finished their part and
                // would otherwise read the toast as the end of the order.
                // Naming the half that is still open is how the rule
                // reaches them at the moment it starts applying.
                `تسليم جزئي — المتوقَّع ${outcome.collectedAmount} ${country.currencyCode} بأجرة توصيل كاملة ${outcome.deliveryFee}. ` +
                `${outcome.refusedUnits} قطعة راجعة — ${outcome.completion.label}`,
      });
    } catch (e) {
      if (e instanceof PartialDeliveryRefused) {
        return NextResponse.json({ error: e.message, code: e.code }, { status: 409 });
      }
      if (e instanceof AcceptRefused) {
        return NextResponse.json({ error: e.message, errorAr: e.message, code: e.code }, { status: e.status });
      }
      if (e instanceof MatchingPartialRefused) {
        return NextResponse.json({ error: e.message, errorAr: e.message, code: e.code }, { status: e.status });
      }
      throw e;
    }
  } catch (error) {
    return apiErrorResponse(error);
  }
}
