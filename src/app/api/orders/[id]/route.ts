import { NextResponse } from 'next/server';
import { notify } from '@/lib/notify';
import { closingStages } from '@/lib/order-closing';
import { returnStateOf } from '@/lib/return-state';
import { z } from 'zod';
import { count, money as amount } from '@/lib/numeric-input';
import { db } from '@/lib/db';
import { requireContext } from '@/lib/geo-context';
import { reportDayZoneOf } from '@/lib/store-day-switch';
import { createdBetween } from '@/lib/store-day';
import { computeCod, roundMinor, totalsBeforeDiscount } from '@/lib/money';
import { PRICE_NOT_CONFIRMED_AR, PRICE_NOT_CONFIRMED_CODE, countVerdicts, type CountVerdict } from '@/lib/price-confirmation';
import { visibleOffersFor } from '@/lib/count-price-offers';
import { activeOffersForProducts, type OfferView } from '@/lib/offers';
import { offerBoundToLine } from '@/lib/offer-line-price';
import { winbackRulesFor, WINBACK_CONFIRM_ELSEWHERE_AR } from '@/lib/winback-confirm-guard';
import { hasEverShipped, hasLeftWarehouse, deriveCoreState, getZone, type StateSource } from '@/lib/order-state';
import { endOrder, releaseCourierParcel } from '@/lib/order-cancel';
import { consumeOrderStock } from '@/lib/stock-consumption';
import { ORDER_ACCESS_STATUS, assertOrderAccess, assertOrderReadable, applyQueueFilter } from '@/lib/rbac';
import { ORDER_WORK_DOOR } from '@/lib/order-work-door';
import { orderSheMayStillCorrect } from '@/lib/issue-ownership';
import { closeMarksAfterCorrection } from '@/lib/entry-issue';
import { logAudit } from '@/lib/audit';
import { assertCallLoggedBeforeDecision } from '@/lib/call-before-decision';
import { normalizePhoneNumber } from '@/lib/phone';
import { ordersWhere } from '@/lib/order-filters';
import { isValidPhoneFor, phoneErrorFor, phoneKeys, ruleFor } from '@/lib/phone-rules';
import { CONFIRMATION_STATUSES } from '@/lib/confirmation-workflow';
import { SHIPPING_STATUSES } from '@/lib/shipping-workflow';
import { apiError } from '@/lib/api-error';
import { noteCustomersHandedOut } from '@/lib/pii-alert';
import { authorize, can, getPermissionScope } from '@/lib/authorization';
import { maySeeOrderCost, projectOrder } from '@/lib/order-projection';
import { MAX_REASON, MIN_REASON, reasonRefusal } from '@/lib/order-edit-reason';
import { CHANGEABLE_FIELDS, CHANGE_FIELD_AR } from '@/lib/change-request-fields';
import { TERMINAL_CONFIRMATION_STATUSES } from '@/lib/confirmation-workflow';
import { CONTACT_FIRST_MESSAGE, needsContactFirst, needsRegionFirst, REGION_REQUIRED_MESSAGE } from '@/lib/confirmation-queue';

import { orderSeal, sealedFieldsIn, sealMessage, handedToCourier, onOpenTrolley, ON_OPEN_TROLLEY, ON_TROLLEY_AR } from '@/lib/order-seal';
import { UNKNOWN_BATCH_AR } from '@/lib/shipment-cancel';
import { courierActionAr, courierActionFor, courierMessage, sealedAmong } from '@/lib/couriers/change';
import { expandApproved, mayApply, strayFields } from '@/lib/change-request-apply';
import { zodMessage } from '@/lib/zod-message';
import { ORDER_NOT_FOUND, ORDER_VERSION_MISSING } from '@/lib/order-refusals';
import { PRICE_FORBIDDEN_AR, priceFieldsChanged, storedLinesOf } from '@/lib/order-price-gate';
import {
  PREP_REGION_CLEAR_AR, PREP_REGION_FEE_AR, PrepShortage, StockShort, prepFeeUnchanged, prepFieldsOnly, prepGoodsRefusal, prepItems,
  prepQuantityChanges, prepShortAr, prepTouched, prepWindow,
} from '@/lib/prep-edit';
import { availableStock, lockProductsStock, reserveOrderLines } from '@/lib/reservation';
import { shadowHold, shadowOrderOf, stillHeldOnCounter } from '@/lib/erp/shadow';
import { shadowShelf } from '@/lib/erp/shadow-shelf';
import { carryPieces, piecesOfOrder } from '@/lib/product-variants';
import { VariantRequiredRefusal, assertVariantsChosen, variantRefusalOf, variantRequiredBody } from '@/lib/variant-required';
import { missingForConfirm } from '@/lib/confirm-requirements';
import { missingBody } from '@/lib/required-before-confirm';
import { AREA_MAX_CHARS, checkArea } from '@/lib/delivery-area';
import { areaListForStore } from '@/lib/store-confirm-settings';
import { holdReleasedItsStock } from '@/lib/shipment-hold';
import {
  APPLIED_AR, AppliedMeanwhile, LinesChanged, blockedByStock, changedKeys, columnsDrift, costAfterEdit, costProductIds, linesAreStill,
  linesRequired, linesStale, nothingToApply, planLineApply, totalChanged, totalMoved,
  type LineApply,
} from '@/lib/order-line-apply';
import { carryStamp, stampLine } from '@/lib/line-upsell';
import { SETTLEMENT_OPEN, type EditableOrderRow } from '@/lib/order-edit-facts';
import { claimingRowWhere } from '@/lib/match-integrity';
import { describeLines, type ApprovedLineEdit, type LinesChange } from '@/lib/change-request-fields';
import { fixedCostsOf, unitCostsOf } from '@/lib/product-fixed-cost';
import { heldFor, reservationHoursLeft } from '@/lib/order-reservation';
import { resolveDeliveryFee } from '@/lib/delivery-fees';
import { offerFollowsLinesOn } from '@/lib/offer-follows-lines-switch';
import { OFFERS_UNREAD_AR, carryGiftsByProduct, planRebind, promiseAfter, unitsMovedByProduct, type RebindPlan } from '@/lib/order-offer-rebind';
import { readRebindFacts, type RebindFacts } from '@/lib/order-offer-rebind-read';
import { isBenchStore } from '@/lib/bench-store';
import { BENCH_FORWARD_SHIPPING, BENCH_STOPS_AR, BENCH_STOPS_CODE, benchStopsHere } from '@/lib/test-store';
import { sourceWarehouseNames } from '@/lib/order-source-warehouse';
import { appliedNoteOf, noteOnApply } from '@/lib/self-decided-note';

/** Why a quantity or a product is not changed in place for an order whose goods are reserved. */
const RESERVED_GOODS_EDIT_AR =
  'تعديل الكمية أو المنتج لطلب محجوز بيحتاج إلغاء الطلب وإنشاء جديد — لسا ما في تعديل بمكانو.';

/**
 * Why the single-line shorthand (price, quantity or product typed on the order itself) is refused
 * for an order that has more than one line: it would write one line's money over all of them.
 */
const MULTI_LINE_SHORTHAND_AR =
  'الطلب فيه أكثر من سطر. عدّل الأسطر من قائمة البنود: السعر والكمية والمنتج هنا بيغيّروا الطلب كلو كأنو سطر واحد.';

/** A discount cannot move while a courier statement holds the order's money. */
const DISCOUNT_STATEMENT_LINKED_AR =
  'الطلب مربوط بكشف شركة الشحن — الكشف هو اللي بيكتب المال، فما بيتغيّر الخصم من هون.';

/** Nor once a line has been delivered or sent back: that line is a record, not a draft. */
const DISCOUNT_LINE_SETTLED_AR = 'في سطر انسلّم أو ارتجع — ما بيتغيّر الخصم بعد التسليم.';

/** Legacy combined status whitelist (mirrors the UI status config) */
const ALLOWED_COMBINED_STATUSES = [
  'NEW', 'CONTACTING', 'NO_ANSWER', 'POSTPONED', 'CONFIRMED', 'REJECTED', 'CANCELLED',
  'READY_FOR_SHIPPING', 'SHIPPED', 'OUT_FOR_DELIVERY', 'DELIVERED', 'FAILED_DELIVERY',
  'RETURN_REQUESTED', 'RETURNED',
] as const;

/** Terminal combined statuses that notify company managers */
const TERMINAL_STATUSES = ['CONFIRMED', 'REJECTED', 'CANCELLED'] as const;

const parseableDate = z
  .string()
  .refine((v) => !isNaN(new Date(v).getTime()), { message: 'Invalid date' });

const patchSchema = z.object({
  status: z.enum(ALLOWED_COMBINED_STATUSES).optional(),
  moderatorId: z.string().max(64).optional().nullable(),
  internalNotes: z.string().trim().max(500).optional().nullable(),
  customerNotes: z.string().trim().max(500).optional().nullable(),
  // Customer fields are validated when present (trimmed strings)
  customerName: z.string().trim().min(2).max(80).optional(),
  customerPhone: z.string().trim().min(7).max(20).optional(),
  // The second number the customer answers on. Empty clears it.
  customerAltPhone: z.string().trim().max(20).nullable().optional(),
  customerAddress: z.string().trim().max(300).optional(),
  // The order's lines, replaced as a set: what is sent IS the order now, so
  // removing a product is simply leaving it out.
  items: z
    .array(
      z.object({
        productId: z.string().min(10).max(64),
        quantity: count(999, 1),
        unitPrice: amount(100000),
        // «تأكدت من السعر» — said by the screen for a line whose count she changed (`price-confirmation.ts`).
        priceChecked: z.boolean().optional(),
      })
    )
    .min(1)
    .max(20)
    .optional(),
  // The same word for the single-line shorthand: a new `quantity` arrives with its own `sellingPrice` and this.
  priceChecked: z.boolean().optional(),
  // Where this order came through. Correcting it is an ordinary edit: the
  // numbers are counted per channel and an order filed under the wrong one
  // is a wrong number, not a wrong label.
  channelId: z.string().uuid().nullable().optional(),
  // The governorate the order ships to. The delivery-fee table is keyed on
  // it, so it is editable here rather than only at intake.
  regionId: z.string().uuid().optional().nullable(),
  // The area inside the governorate (card v2, Part 5). The REFERENCE is never sent: the server sets it from the list the name was found in (null for free text).
  // Null or empty clears it. Changing the governorate clears it unless the same request sets one.
  deliveryArea: z.string().trim().max(AREA_MAX_CHARS).nullable().optional(),
  postponedUntil: parseableDate.nullable().optional(),
  trackingCode: z.string().trim().max(100).optional().nullable(),
  confirmationStatus: z.enum(CONFIRMATION_STATUSES).optional(),
  shippingStatus: z.enum(SHIPPING_STATUSES).optional(),
  /**
   * ORDER LINE EDITING — THE SAME READER THE CREATE DOOR USES.
   *
   * The comment here used to say «mirrors POST caps», and it did not. These
   * five fields were `z.coerce.number()`, which is `Number(value)`, and
   * `POST /api/orders` reads the SAME COLUMNS through `count()`/`money()`
   * from `numeric-input`. So `'0x10'` was sixteen units or sixteen dinars
   * on this door and a 400 on the create door — one column, two doors, two
   * notations, which is the shape `82ecac3` closed for `commissionRate`.
   * Measured: `Number('0x10')` is 16, `'0b11'` is 3, `'0o17'` is 15, and
   * `''` and `null` and `[]` are all 0.
   *
   * `.finite()` is gone from all four, and NOT because it was wrong: it
   * cannot fire. `money()`/`count()` are `z.preprocess(read, z.number()…)`
   * and zod 4's `z.number()` already refuses `Infinity` and `NaN` —
   * measured, and asserted by name in `a-column-has-one-rule.test.ts`. It
   * is also not expressible: `z.preprocess` returns a pipe with no
   * `.finite()` on it, so keeping it would not compile. A check that cannot
   * fire reads as policy while doing nothing, and ten of those have been
   * caught in this audit.
   *
   * THE BOUNDS, each with its reason rather than its inheritance:
   *
   *   · `sellingPrice` — `amount(100000)`, identical to the create door.
   *   · `quantity` — `count(999, 1)`, identical to the create door. It was
   *     `max(10000)` here, a ceiling ten times the create door's and
   *     declared nowhere else; no order could be CREATED above 999, so the
   *     only way past it was this door. Measured against the database
   *     before narrowing it: the largest quantity on any of the 56 orders
   *     is 3, so no stored row becomes unsavable.
   *   · `discountAmount` — `amount(100000)`. The create door does not
   *     accept this field at all, so there is no cap to match; 100000 is
   *     `sellingPrice`'s, and a discount is subtracted from a price, so the
   *     largest price the system accepts is the largest discount that can
   *     mean anything.
   *   · `shippingCost` — `amount(1_000_000)`, and this one DISAGREES with
   *     the create door's `amount(1000)` on purpose. 1000 cannot hold a
   *     shipping fee in Syrian pounds, where a fee is tens of thousands,
   *     and this is the door an operator corrects a real fee on after the
   *     courier tells them what it was — a cap that refuses the truth is
   *     worse here than a cap that permits a typo. 1_000_000 is not
   *     invented either: `PATCH /api/orders/[id]/shipping` declares
   *     `deliveryFee: money(1_000_000)` for the same economic quantity —
   *     a shipping fee a person types — so this borrows the one bound in
   *     the repository that was chosen for this currency. The create door's
   *     1000 is, in my reading, wrong for the same reason, and it is not
   *     mine to change; it is named in the report as the remaining
   *     disagreement.
   */
  sellingPrice: amount(100000).optional(),
  quantity: count(999, 1).optional(),
  discountAmount: amount(100000).optional(),
  shippingCost: amount(1_000_000).optional(),
  productId: z.string().min(10).max(64).optional(),
  expectedVersion: z.number().optional(),
  // Why this edit was made. Required — and only required — of an edit made
  // on company-wide authority that moves money, the customer's identity,
  // the destination or the state; see src/lib/order-edit-reason.ts. It is
  // written to the audit entry and the order's timeline, never to the order.
  reason: z.string().trim().max(MAX_REASON).optional(),
  // An approved change request, carried out. When present it is the ONLY
  // field besides expectedVersion: the values come from the approved
  // request on the server, never from this body.
  changeRequestId: z.string().uuid().optional(),
  /**
   * Set only after somebody has actually told the courier. It is not a
   * permission — it is a statement of fact, recorded on the order with the
   * name of whoever made it.
   */
  courierNotified: z.boolean().optional(),
  /**
   * «الطرد بين يديّ — فككتُه وأعدتُ قطعه للرف وأتلفتُ بوليصته». Only read when
   * the request ENDS the order and its parcel is packed: a person's word that
   * the box was opened, recorded with their name. Not a permission.
   */
  parcelInHand: z.boolean().optional(),
});

/**
 * Builds the same WHERE clause used by the orders list API (/api/orders)
 * so prev/next navigation matches the exact list context (filters + tenant + RBAC).
 */
async function buildNavigationWhere(order: { createdAt: Date; companyId: string }, searchParams: URLSearchParams) {
  const { user, companyId, storeId, country } = await requireContext();
  const where: any = { companyId, storeId };

  /**
   * ── THE ARROWS WALK THE LIST, AND THE LIST IS NOT THE READ ENVELOPE ──
   *
   * Two things were wrong here, and they compounded.
   *
   * The first is the role NAME list that used to stand where this comment
   * is: MODERATOR · CONFIRMATION_AGENT · FOLLOW_UP_AGENT. A guard that is
   * a list is incomplete the day it is written — a custom role with the
   * same scope under another name fell through it and walked every order
   * in the store. The scope engine already answers this question, so ask
   * it instead of asking what the role is called.
   *
   * The second is worse. It used `orderVisibilityWhere`, which is the READ
   * envelope — and the read envelope deliberately carries the unclaimed
   * queue, because an agent must be able to OPEN the order she is about to
   * pull. So an agent opened one order and arrowed through the whole pool,
   * with customer names and phones: exactly the queue C2 had just taken
   * out of her list, handed back by a button beside it.
   *
   * `orderListWhere` + `applyQueueFilter` is what the list itself uses.
   * The arrows now mirror what is on screen behind the dialog, which is
   * what «navigation matches the list context» said all along.
   */
  /*
   * THE SAME BUILDER THE LIST USES — this is what «matches the exact list
   * context» above finally means.
   *
   * It used to be a third, smaller copy that filtered on the LEGACY
   * `status` column, knew nothing of the governorate, the courier, the
   * source, the dates or «late», and therefore walked a different set of
   * orders from the one on screen behind the dialog.
   */
  const from = searchParams.get('from')?.trim();
  const to = searchParams.get('to')?.trim();
  // The list's own days (F-33): the store's when «يوم التقارير بتوقيت المتجر» is on; off — the default — the UTC days, as before.
  const createdAt = createdBetween(from, to, from || to ? await reportDayZoneOf({ companyId, country }) : null);

  const built = ordersWhere(searchParams, { createdAt });
  // A filter this route cannot parse is not worth refusing the order over:
  // the dialog still opens, and the arrows simply span the unfiltered list.
  if (built.ok) Object.assign(where, built.where);

  /*
   * And the envelope goes on LAST, exactly as `GET /api/orders` does it
   * (`applyQueueFilter(user, whereClause, queue)`): the filters build the
   * where, and the role's envelope is ANDed over the top of it. Merged by
   * the same function, in the same order, so the two cannot drift apart
   * again — which is how the arrows came to span a different set from the
   * list in the first place.
   */
  /*
   * ONE QUEUE IS NOT PASSED THROUGH, AND IT IS THE ONE THAT WIDENS.
   *
   * The others — `my_orders`, `assigned_to_me`, `processing` — narrow, so
   * honouring them keeps the arrows inside what is on screen. `available`
   * is the claimable pool, and it is the only value that ADDS orders the
   * role's own envelope excludes. Letting it through would hand back by
   * query string exactly what this function was rewritten to close: one
   * order opened with `?queue=available` on the URL and the arrows walk
   * the whole queue again.
   *
   * No screen asks for it on this route. A hand-written request can, and
   * that is the point.
   */
  const queue = searchParams.get('queue');
  return applyQueueFilter(user, where, queue === 'available' ? null : queue);
}

export async function GET(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const { user, companyId, storeId, country } = await requireContext();
    const { searchParams } = new URL(req.url);

    // ── Phase S: role-scoped access (same envelope as the list API) ──
    // Self-scoped roles may only read orders assigned/claimed/created by them
    // or claimable queue items — never another employee's private orders.
    // And the order she holds, through the work door (order-work-door.ts).
    const access = await assertOrderReadable(id, user, { companyId, storeId }, ORDER_WORK_DOOR);
    if (!access.allowed) {
      return NextResponse.json({ error: 'Order not found', errorAr: ORDER_NOT_FOUND }, { status: ORDER_ACCESS_STATUS[access.reason] });
    }

    const order = await db.order.findUnique({
      where: { id },
      include: {
        customer: true,
        product: true,
        offer: true,
        region: { select: { id: true, name: true } },
        // The real order lines. The legacy productId column holds only the
        // first one, so anything reading the order as a whole — partial
        // delivery, preparation, returns — needs these.
        items: {
          orderBy: { createdAt: 'asc' },
          select: {
            id: true, productId: true, productName: true,
            quantity: true, freeQuantity: true, unitPrice: true,
            discountShare: true, lineTotal: true, reservedQty: true,
            deliveredQty: true, returnedQty: true,
            // The size and colour of every piece, for a product with variants (null otherwise).
            variantSummary: true,
          },
        },
        deliveryProvider: { select: { id: true, name: true, code: true } },
        // The trolley's status: with it the screen can tell «the courier has
        // taken it» (the press of «إغلاق الشحنة — سُلّمت للشركة») from a
        // parcel that is only labelled and still on our floor.
        shippingBatch: { select: { id: true, batchNumber: true, status: true } },
        // The bench mark: a confirmed bench order reads «مؤكَّد — تيست، ما بينشحن» (`test-store.ts`, B2).
        store: { select: { isTest: true } },
        landingPage: { select: { id: true, name: true, slug: true } },
        addOns: { orderBy: { createdAt: 'asc' } },
        moderator: { select: { id: true, name: true, email: true, phone: true } },
        // What this order actually cost in commission, from the LEDGER.
        // `Order.moderatorCommission` is the retired column: it was written
        // at creation from a per-user rate that knew nothing about the
        // commission rules, so the detail screen showed a figure the
        // commission screen disagreed with. Reversals are included — they
        // are negative entries, so a returned order nets to zero here.
        commissions: { select: { id: true, userId: true, role: true, amount: true, status: true } },
        claimer: { select: { id: true, name: true } },
        // Who gave the yes (`confirmedById`) — an order can be confirmed with no holder, and the sheet says so rather than «متاح في الطابور».
        confirmer: { select: { id: true, name: true } },
        owner: { select: { id: true, name: true } },
        // Whom it is held for, while the hold stands (order-reservation.ts).
        assignee: { select: { id: true, name: true, status: true } },
        lockHolder: { select: { id: true, name: true } },
        signer: { select: { id: true, name: true } },
        claimHistory: {
          orderBy: { createdAt: 'desc' },
          include: { user: { select: { id: true, name: true } } },
        },
        callLogs: {
          include: { moderator: { select: { name: true } } },
          orderBy: { createdAt: 'desc' },
        },
        activities: {
          orderBy: { createdAt: 'desc' },
        },
        // Counts, not rows: the journey cards show how many attempts a stage
        // took, and the attempts themselves are in the merged event log.
        _count: { select: { contactAttempts: true, deliveryAttempts: true } },
        telegramMessages: {
          orderBy: { createdAt: 'desc' },
          select: { id: true, chatId: true, threadId: true, threadName: true, messageId: true, createdAt: true },
        },
      },
    });

    if (!order || order.companyId !== companyId) {
      return NextResponse.json({ error: 'Order not found', errorAr: ORDER_NOT_FOUND }, { status: 404 });
    }

    // Prev/next ids following the list order (createdAt DESC), scoped to the
    // same company + current list filters so navigation mirrors the list view.
    // "next" = newer (comes first in a DESC list), "previous" = older.
    let previousOrderId: string | null = null;
    let nextOrderId: string | null = null;
    /*
     * AND THE ARROWS THEMSELVES ARE A PERMISSION.
     *
     * Without `orders.navigate` no neighbour id leaves this route, so the
     * buttons have nothing to render and no hand-written request can walk
     * the list either — the ids were the whole mechanism.
     */
    if (can(user, 'orders.navigate')) {
      try {
      const ctxWhere = await buildNavigationWhere(order, searchParams);
      const tieBreaker = { id: 'desc' as const };
      const [newer, older] = await Promise.all([
        // Nearest newer order (created after this one) → "next" in DESC list
        db.order.findFirst({
          where: {
            AND: [
              ctxWhere,
              {
                OR: [
                  { createdAt: { gt: order.createdAt } },
                  { createdAt: order.createdAt, id: { lt: id } },
                ],
              },
            ],
          },
          orderBy: [{ createdAt: 'asc' }, tieBreaker],
          select: { id: true },
        }),
        // Nearest older order (created before this one) → "previous" in DESC list
        db.order.findFirst({
          where: {
            AND: [
              ctxWhere,
              {
                OR: [
                  { createdAt: { lt: order.createdAt } },
                  { createdAt: order.createdAt, id: { gt: id } },
                ],
              },
            ],
          },
          orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
          select: { id: true },
        }),
      ]);
      nextOrderId = newer?.id ?? null;
      previousOrderId = older?.id ?? null;
      } catch {
        // Navigation is best-effort; never fail the order fetch because of it
      }
    }

    // The SAME derived state every other screen shows. The stored `status`
    // column is legacy and drifts: an order can read CONFIRMED there while it
    // is already READY_TO_SHIP. One truth, computed in one place.
    const state = deriveCoreState(order as unknown as StateSource);

    /**
     * WHAT THE BUSINESS IS STILL WAITING FOR — beside the zone, not instead.
     *
     * «الكاش لحال والمرتجع لحال», and a partly delivered order runs both.
     * The zone already says nobody in operations is working on a delivered
     * parcel; it does not say whether its money arrived. Measured here: 3190
     * concluded parcels and none settled.
     *
     * The receipt is the authority for the goods half — a status saying
     * «تم إرجاعها» is the courier's word for a parcel that may still be on
     * his van, and closing an order on it would count goods back onto a
     * shelf that never received them.
     */
    const returnReceived =
      (await db.returnReceipt.count({ where: { orderId: order.id, companyId } })) > 0;
    // The receipt's own words (counts, date) are read only for a parcel that left and is coming back or came back — every other order says nothing new.
    const mayHaveReturned = !!order.shippedAt && ['RETURN_REQUESTED', 'RETURNED'].includes(order.shippingStatus);
    const receipt =
      mayHaveReturned && returnReceived
        ? await db.returnReceipt.findFirst({
            where: { orderId: order.id, companyId },
            select: { receivedQty: true, damagedQty: true, missingQty: true, inspectedAt: true },
          })
        : null;
    const returnState = returnStateOf({ shippingStatus: order.shippingStatus, shippedAt: order.shippedAt ?? null, receipt });
    const closing = closingStages({
      shippingStatus: order.shippingStatus,
      settlementStatus: order.settlementStatus,
      returnReceived,
      confirmationStatus: order.confirmationStatus,
    });

    // What the customer actually pays at the door, from the ONE cod function
    // (contract invariant: never computed in a screen). With a price that
    // includes delivery the fee is already inside the line prices, so the
    // detail screen can state that instead of listing a fee above a total
    // that does not contain it.
    const cod = computeCod({
      lines: (order.items ?? []).map((line) => ({
        quantity: line.quantity,
        unitPrice: Number(line.unitPrice),
      })),
      deliveryFee: Number(order.deliveryFee ?? order.shippingCost ?? 0),
      discount: Number(order.discountAmount ?? 0),
      priceIncludesDelivery: order.priceIncludesDelivery === true,
      minorUnit: country.minorUnit,
    });

    /*
     * WHAT EACH LINE COST BEFORE THE DISCOUNT, SAID BY THE SERVER.
     *
     * The lines editor sends each price box back as `items[].unitPrice`, and
     * the PATCH below reads that as the line BEFORE the order's discount and
     * spreads the discount again. The box opened on `lineTotal`, which is
     * after it, so a save with nothing touched took the discount twice. The
     * figure goes out beside the stored columns, so the card puts a number
     * in the box instead of adding two of them — see `totalsBeforeDiscount`
     * for why it is not always `lineTotal + discountShare`.
     */
    const beforeDiscount = totalsBeforeDiscount(
      order.items ?? [],
      Number(order.discountAmount ?? 0),
      country.minorUnit
    );
    const itemsBefore = (order.items ?? []).map((line, i) => ({ ...line, beforeDiscount: beforeDiscount[i] }));

    /*
     * WHICH LIVE OFFER EACH LINE WAS SOLD ON — READ ONLY, FOR THE LINES EDITOR.
     *
     * `OrderItem` has no offer column, so the offer is recognised by the figure: a whole number of a live offer's
     * bundles at that offer's price (`offerBoundToLine`, the same test `order-line-edit.ts` applies to the order's
     * one offer). `boundOfferId` is that offer's id, or null when the line fits none — a typed price, pieces left over,
     * an offer that has ended. `giftUnits` is what the bound offer gives for the line's bundles, or null when unbound,
     * and null means «not known», never «none»: a line this cannot recognise keeps the gift it already has.
     *
     * NOTHING IS WRITTEN OR CHANGED BY THIS. The stored columns go out beside it exactly as before, and when the read
     * of the live offers fails both keys are simply absent — the order must open whatever happens to the extras.
     */
    let liveOffers: Map<string, OfferView[]> | null = null;
    if (itemsBefore.length > 0) {
      try {
        liveOffers = await activeOffersForProducts(db, companyId, itemsBefore.map((l) => l.productId), country.minorUnit, new Date(), {
          withEvidence: false,
          includeHidden: true,
        });
        // A hidden rescue bundle (2026-12-04) is recognised on THIS order's lines only when it is the order's own
        // offer — the bot named it — and never offered as a reading of any other order's lines.
        for (const [productId, list] of liveOffers) {
          liveOffers.set(productId, list.filter((o) => o.hidden !== true || o.id === order.offerId));
        }
      } catch {
        liveOffers = null;
      }
    }
    const items = itemsBefore.map((line) => {
      if (!liveOffers) return line;
      const bound = offerBoundToLine(
        { quantity: line.quantity, freeQuantity: line.freeQuantity, total: line.beforeDiscount },
        liveOffers.get(line.productId) ?? [],
        country.minorUnit,
        order.offerId
      );
      return { ...line, boundOfferId: bound ? bound.offer.id : null, giftUnits: bound ? bound.gift : null };
    });

    // Decimal never leaves as a Decimal: the browser would receive a string
    // and `money()` would render it as NaN.
    const commission = Number(
      order.commissions.reduce((sum, e) => sum + Number(e.amount), 0).toFixed(country.minorUnit)
    );

    /*
     * One order, one person's contact details — and the same tally the
     * lists feed. Counted here too, or the hole is the obvious one: open
     * five hundred orders one at a time and no list endpoint sees any of
     * it. The same argument the customer profile already makes.
     */
    await noteCustomersHandedOut({
      companyId, storeId, user, where: 'تفاصيل الطلب', rows: [order],
    });

    // Whom it is held for while the hold stands, and how many hours it has left (order-reservation.ts) — said by the server, so no
    // screen reads a clock to say it.
    const asOf = new Date();
    const held = heldFor({ ...order, everClaimed: order.claimHistory.length > 0 }, asOf);
    const reservedFor = held ? { ...held, hoursLeft: reservationHoursLeft(order.assignedAt!, asOf) } : null;
    // The colleague's account status stays on the server: the screen is told whom it is held for, not what her account is.
    // The store row stays on the server too: the screen is told only whether it is a bench (B2), derived, never stored.
    const { assignee: _heldFor, store: _store, ...orderToSend } = order;
    const testStore = _store?.isTest === true;
    // «طلع من مخزن كذا» (W4d): the name, only when the order has a source warehouse — no read and no new key otherwise.
    const placeName = (await sourceWarehouseNames(db, companyId, [order.sourceWarehouseId])).get(order.sourceWarehouseId ?? '');
    // Whether a piece has no size/colour chosen (2026-12-07), for an order still alive: the window shuts «تأكيد» — and the lines' save on a
    // confirmed order — with the same sentence the door answers.
    const variantRequired = ['REJECTED', 'CANCELLED'].includes(order.confirmationStatus) ? null : await variantRefusalOf(db, companyId, order.id);

    return NextResponse.json({
      // Cost, profit and other people's commission only to those whose screens show money — see order-projection.ts.
      order: {
        ...projectOrder(
        { ...orderToSend, items, state, testStore, reservedFor, ...(placeName ? { sourceWarehouseName: placeName } : {}), zone: getZone(state), commission: maySeeOrderCost(user) ? commission : undefined, closing },
        user,
        ),
        // Said only for a parcel that left and is coming back or came back — every other order's body is what it was, byte for byte.
        ...(returnState.kind !== 'NONE' ? { returnState } : {}),
        ...(variantRequired ? { variantRequired } : {}),
      },
      // The store's own currency, so the detail screen shows the same money
      // the list does instead of a hard-coded dollar sign.
      currency: { code: country.currencyCode, minorUnit: country.minorUnit },
      /*
       * The country's calling code. The window shows the customer's number
       * in its local form, and `wa.me` takes full international digits
       * only — a link built in the browser from `079…` opens a chat with a
       * number that does not exist. The country is known here, not there.
       */
      dialCode: ruleFor(country.code)?.dialCode ?? null,
      cod: { ...cod, includesDelivery: order.priceIncludesDelivery === true },
      previousOrderId,
      nextOrderId,
    });
  } catch (error) {
    const { body, status } = apiError(error);
    return NextResponse.json(body, { status });
  }
}

export async function PATCH(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const { user, companyId, storeId, country } = await requireContext();

    // Server-side Zod validation — never trust client input
    const parsed = patchSchema.safeParse(await req.json());
    if (!parsed.success) {
      return NextResponse.json(
        { error: zodMessage(parsed.error) },
        { status: 400 }
      );
    }
    // ── An approved change request, carried out ──
    //
    // The browser names the request and nothing else; the edit is rebuilt
    // here from what was approved. Anything else in the body is refused,
    // because this authority passes the seal and must not carry a second
    // change through with it.
    let data: z.infer<typeof patchSchema> = parsed.data;
    let viaRequest: { id: string; orderId: string; reason: string; decisionNote: string | null; requestedById: string } | null = null;
    // The lines an approved request carries (the `lines` key), read strictly by `expandApproved`. Empty for the older shorthand.
    let approvedLines: { edits: ApprovedLineEdit[]; snapshot: LinesChange['snapshot'] | null } = { edits: [], snapshot: null };
    /** Somebody has told the courier, and is saying so. */
    const courierTold = parsed.data.courierNotified === true;
    if (parsed.data.changeRequestId) {
      const stray = strayFields(parsed.data as Record<string, unknown>);
      if (stray.length > 0) {
        return NextResponse.json(
          { error: 'تطبيق طلب التعديل لا يقبل حقولاً أخرى معه', code: 'STRAY_FIELDS', fields: stray },
          { status: 400 }
        );
      }
      const request = await db.orderChangeRequest.findFirst({
        where: { id: parsed.data.changeRequestId, companyId },
        select: { id: true, orderId: true, status: true, appliedAt: true, changes: true, reason: true, decisionNote: true, requestedById: true },
      });
      if (!request) return NextResponse.json({ error: 'طلب التعديل غير موجود' }, { status: 404 });
      const expanded = expandApproved(request);
      if (!expanded.ok) {
        return NextResponse.json({ error: expanded.error, code: expanded.code }, { status: expanded.status });
      }
      const rebuilt = patchSchema.safeParse({ ...expanded.fields, expectedVersion: parsed.data.expectedVersion });
      if (!rebuilt.success) {
        // What was approved no longer passes the order's own rules — a phone
        // that was valid then and is not now, say. Refuse rather than bend.
        return NextResponse.json({ error: zodMessage(rebuilt.error), code: 'APPROVED_VALUE_INVALID' }, { status: 422 });
      }
      data = rebuilt.data;
      viaRequest = request;
      approvedLines = { edits: expanded.lineEdits ?? [], snapshot: expanded.linesSnapshot ?? null };
    }

    const {
      status, moderatorId, internalNotes, customerNotes, postponedUntil, trackingCode,
      confirmationStatus, shippingStatus, expectedVersion,
      customerName, customerPhone, customerAltPhone, customerAddress, regionId, deliveryArea,
      discountAmount, shippingCost, items: itemsAsSent, channelId,
      reason: editReason, parcelInHand,
    } = data;
    // `let`: an approved request that touches the goods is carried out through the LINES (see `planLineApply`), and then the
    // order-wide shorthand fields are set aside so the lines are the only description of the goods.
    let { sellingPrice, quantity, productId } = data;
    // `let`: the packing table's edit rebuilds the lines' money on the server (see `prepItems`) before anything reads them.
    let items = itemsAsSent;

    // ── Authorization chain: visibility/assignment (RBAC engine) → canonical
    // orders.edit permission with scope evaluation (ASSIGNED scope enforces
    // own-assignment, so no separate any/own check is needed) ──
    // The work door: the order she holds opens without «عرض الطلبات».
    /*
     * ── THE PACKING TABLE'S OWN PEN (`ops.edit_in_batch`, 30/10) ──
     *
     * The owner: «تعديل حصري لموظفة التجهيز … قبل ما تغلق الباتش، وبعد ما تغلق ما تقدر تعدل شي».
     *
     * A key holder whose request is made of nothing but name · phone · second phone · address · governorate · quantities
     * is let through the `CHANGE_REQUEST_REQUIRED` rule below — and only while the order is CONFIRMED and sits in a batch
     * that is still OPEN. Everything else about the request is the ordinary door's: any other field, an order outside
     * the window, an order of another company or store, a person without the key. In those cases `prep` stays null and
     * nothing in this block has happened.
     *
     * The window shutting is answered here too, in the seal's own words: a holder who reaches an order whose batch was
     * closed between her reading it and her saving it is told so, instead of being sent to a «not found» she cannot
     * explain.
     */
    let prep: {
      order: Record<string, any>;
      batchNumber: string;
      before: { productId: string; quantity: number }[];
      names: Record<string, string>;
    } | null = null;
    // `ops.batches` is asked here too: the catalogue's `requires` is a hint on the permissions screen, not something saving a role enforces.
    if (!viaRequest && can(user, 'ops.edit_in_batch') && can(user, 'ops.batches') && prepFieldsOnly(data as Record<string, unknown>)) {
      const candidate = await db.order.findUnique({ where: { id } });
      if (
        candidate &&
        candidate.companyId === companyId &&
        candidate.storeId === storeId &&
        authorize(user, 'ops.edit_in_batch', candidate).allowed
      ) {
        const batch = candidate.shippingBatchId
          ? await db.shippingBatch.findFirst({ where: { id: candidate.shippingBatchId, companyId }, select: { status: true, batchNumber: true } })
          : null;
        const row = candidate as { shippedAt?: Date | null; labelPrintedAt?: Date | null };
        const gate = prepWindow(
          {
            confirmationStatus: candidate.confirmationStatus,
            shippingStatus: candidate.shippingStatus,
            shippedAt: row.shippedAt ?? null,
            shippingBatchId: candidate.shippingBatchId ?? null,
          },
          batch
        );
        if (gate.open) {
          // A governorate is chosen from here, never cleared: the delivery fee is keyed on it.
          if (regionId === null) {
            return NextResponse.json({ error: PREP_REGION_CLEAR_AR, errorAr: PREP_REGION_CLEAR_AR, code: 'PREP_REGION_CLEAR' }, { status: 409 });
          }
          prep = { order: candidate, batchNumber: batch?.batchNumber ?? '', before: [], names: {} };
        } else if (gate.why === 'HANDED_OVER') {
          const seal = orderSeal({
            shippingBatch: batch,
            shippingStatus: candidate.shippingStatus,
            shippedAt: row.shippedAt ?? null,
            labelPrintedAt: row.labelPrintedAt ?? null,
          });
          const touched = prepTouched(data as Record<string, unknown>);
          const message = sealMessage(batch?.batchNumber, touched, seal.reason ?? 'BATCH');
          return NextResponse.json(
            { error: message, errorAr: message, code: 'ORDER_SEALED', fields: touched, batchNumber: batch?.batchNumber },
            { status: 409 }
          );
        }
      }
    }

    const access = prep
      ? ({ allowed: true, order: prep.order } as const)
      : await assertOrderAccess(id, user, { companyId, storeId }, ORDER_WORK_DOOR);
    // She raised the open issue on it, so it left her hand and her «المسندة إليه» no longer reaches it — the correction alone still does (`issue-ownership.ts`).
    let correcting =
      !access.allowed && access.reason === 'NOT_ASSIGNED' && !viaRequest
        ? await orderSheMayStillCorrect(user, { companyId, storeId }, id, data)
        : null;
    const existing = access.allowed ? access.order : correcting;
    if (!existing) {
      return NextResponse.json({ error: 'Order not found or not assigned to you', errorAr: ORDER_NOT_FOUND }, { status: ORDER_ACCESS_STATUS[access.allowed ? 'NOT_FOUND' : access.reason] });
    }

    if (viaRequest) {
      const verdict = mayApply(user, viaRequest, {
        id: existing.id,
        confirmationStatus: existing.confirmationStatus,
        claimedById: existing.claimedById ?? null,
        // The handover, not the printer: a labelled parcel still on our
        // floor is the warehouse's to carry out. The batch is read below
        // for the seal; this asks the order's own state, and the seal
        // check that follows covers the batch.
        handedToCourier: handedToCourier({
          shippingStatus: existing.shippingStatus,
          shippedAt: (existing as { shippedAt?: Date | null }).shippedAt ?? null,
        }),
        // THE HOLDER'S OWN WINDOW ends at batch entry (`orders.edit_confirmed`, 2/11): the same fact the raising route used
        // when it decided the request on the spot, so a request she decided herself is not refused here at the last press —
        // and one decided before the order entered a batch is refused here, by the same predicate.
        inBatch: !!existing.shippingBatchId,
      });
      if (!verdict.ok) {
        return NextResponse.json({ error: verdict.error, code: verdict.code }, { status: verdict.status });
      }
    }

    /*
     * ═══════════════════════════════════════════════════════════════════
     * AN ORDER ON AN OPEN TROLLEY IS FROZEN — the owner's ruling 4/11 overturns M6 here.
     *
     * «مجرد ما الطلبات تترحل ع الباتش ما حد يقدر يلغي أي شي… عشان اقدر اغلق الشحنة». Read once (the trolley named by the
     * order's own column; one that cannot be read counts as open), and asked of everything this door would carry out on it:
     * an approved request (here, before its lines are even planned), and below, after the ending block, the override of the
     * statuses and a postponement date — an ending itself is `endOrder`'s, which refuses it on its own read. The packing
     * table's own pen (`prep`, `ops.edit_in_batch`) is the warehouse's tool and is not asked. A direct edit of a confirmed
     * order's fields keeps its own answer (CHANGE_REQUEST_REQUIRED, further down) — and the request it points to is refused
     * at the raising door.
     * ═══════════════════════════════════════════════════════════════════
     */
    const trolleyRow =
      !prep && existing.shippingBatchId
        ? await db.shippingBatch.findFirst({ where: { id: existing.shippingBatchId, companyId }, select: { status: true } })
        : null;
    const frozenOnTrolley =
      !prep && onOpenTrolley({ shippingBatchId: existing.shippingBatchId, batchStatus: trolleyRow?.status ?? null });
    const refuseOnTrolley = () =>
      NextResponse.json({ error: ON_TROLLEY_AR, errorAr: ON_TROLLEY_AR, code: ON_OPEN_TROLLEY }, { status: 409 });
    if (frozenOnTrolley && viaRequest) return refuseOnTrolley();

    /*
     * ═══════════════════════════════════════════════════════════════════
     * AN APPROVED REQUEST THAT TOUCHES THE GOODS IS CARRIED OUT THROUGH THE LINES (طلب التعديل متعدد الحقول، المرحلة ٤).
     *
     * The owner: «الكمية أكيد بتتطلب أغير معها السعر… وأي تأثير مالي أو مخزون بدك تاخدو بعين الاعتبار» and «اي قرار بعد الان
     * اتخذو دون الرجوع الي».
     *
     * Until now an approved quantity or product on a CONFIRMED order could not be applied at all: this door wrote the order's
     * own columns and left the lines, and the units reserved against them, as they were — so it refused (`RESERVED_GOODS_EDIT`).
     * Every such request was raised, approved, and failed on the last step.
     *
     * Now the request becomes the full set of lines, in the order they were priced in, and goes through the lines save below —
     * the same `computeCod`, the same discount split — with three things that save never did: the reservation follows the new
     * lines in the SAME transaction (a shelf that cannot cover them rolls everything back), the gift is the one the decider
     * saw, and the order's gift total and estimated cost follow. The older shorthand (a quantity, a product or a price on an
     * order with ONE line) is translated into an edit of that line; with more than one line it keeps its old refusals.
     *
     * Nothing is guessed: a line that is no longer as the request recorded it, a total that moved, two delivery fees on one
     * order, a courier statement that claims it, a line already delivered, a parcel the company holds — each is refused with
     * its own code (see `order-line-apply.ts`), and nothing is written.
     * ═══════════════════════════════════════════════════════════════════
     */
    // (A version the screen did not load is answered by the version check below — VERSION_CONFLICT is the right word then,
    // and no line is read for a decision the order has already moved past.)
    // A request whose shorthand keys all say what the order already says, and which carries no `lines`, touches no line: it is
    // a plain edit of the customer's fields and is not judged as an edit of the goods (a statement-linked order may have its
    // name corrected; a quantity «changed» to the one it has asks the shelf nothing). A key that CHANGES something —
    // beside which a price kept as it is stays a price — makes it a goods request, and all its keys go to the plan.
    const touchesGoods =
      approvedLines.edits.length > 0 ||
      (quantity !== undefined && quantity !== existing.quantity) ||
      (productId !== undefined && productId !== existing.productId) ||
      (sellingPrice !== undefined && sellingPrice !== Number(existing.sellingPrice ?? 0));
    const planned =
      viaRequest !== null && touchesGoods && expectedVersion === existing.version
        ? await planLineApply({
            order: existing as unknown as EditableOrderRow,
            companyId,
            country: { code: country.code, minorUnit: country.minorUnit, allowNegativeStock: country.allowNegativeStock === true },
            edits: approvedLines.edits,
            snapshot: approvedLines.snapshot,
            // Every shorthand key the request CARRIED, equal to the order's own or not: «keep the price at 50» is a price.
            flat: {
              ...(quantity !== undefined ? { quantity } : {}),
              ...(productId !== undefined ? { productId } : {}),
              ...(sellingPrice !== undefined ? { sellingPrice } : {}),
            },
            ...(discountAmount !== undefined ? { discountAmount } : {}),
          })
        : null;
    if (planned && !planned.ok) {
      return NextResponse.json(
        { error: planned.error, errorAr: planned.error, code: planned.code, ...(planned.code === 'CANCEL_AND_REORDER' ? { action: 'CANCEL_AND_REORDER' } : {}) },
        { status: planned.status }
      );
    }
    const lineApply: LineApply | null = planned && planned.ok ? planned.apply : null;
    if (lineApply) {
      // The lines are the description of the goods from here on: the order-wide shorthand would only say the same thing again.
      items = lineApply.items;
      quantity = undefined;
      productId = undefined;
      sellingPrice = undefined;
      data = { ...data, items: lineApply.items, quantity: undefined, productId: undefined, sellingPrice: undefined };
    }
    /** The lines the write leaves, as the shelf is asked about them. */
    const nextForShelf = lineApply
      ? lineApply.items.map((it, i) => ({ productId: it.productId, quantity: it.quantity, freeQuantity: lineApply.gifts[i] }))
      : [];

    // The approved request IS the authority here — decided by somebody who
    // could reach the courier, for this order and these fields. Without one,
    // the ordinary orders.edit scope applies exactly as before.
    let editAuth = viaRequest || prep || correcting ? { allowed: true as const } : authorize(user, 'orders.edit', existing);
    // The same one exception when the view reaches the order and «تعديل» («المسندة إليه») does not.
    if (!editAuth.allowed && editAuth.reason === 'OUT_OF_SCOPE') {
      correcting = await orderSheMayStillCorrect(user, { companyId, storeId }, id, data);
      if (correcting) editAuth = { allowed: true as const };
    }
    if (!editAuth.allowed) {
      // Secure policy: out-of-scope/other-tenant orders are reported as missing
      if (editAuth.reason === 'NO_TENANT' || editAuth.reason === 'OUT_OF_SCOPE') {
        return NextResponse.json({ error: 'Order not found', errorAr: ORDER_NOT_FOUND }, { status: 404 });
      }
      return NextResponse.json(
        { error: 'Forbidden: missing required permission orders.edit', errorAr: 'لا تملك صلاحية تعديل الطلبات.' }, { status: 403 }
      );
    }

    /*
     * ═══════════════════════════════════════════════════════════════════
     * THE PRICE IS ITS OWN KEY — `orders.change_price` (perm-plan PR-6).
     *
     * The price, the discount and a line's price used to ride on `orders.edit`: whoever could fix an address could also
     * fix the figure the customer pays. They are asked separately now, with the scope `orders.edit` had (the migration
     * copied it), and ONLY when the request really moves one — the lines card posts every price box back on every save,
     * so a person without the key can still change a quantity or a note (`priceFieldsChanged` says what counts).
     *
     * An approved change request is the authority here, as it is for `orders.edit` above: who may DECIDE a price change
     * is the change-request desk's question, not this door's.
     *
     * The people who hold the key cost nothing: `authorize` is a lookup, and the lines and the catalogue are read only
     * for somebody who does not.
     * ═══════════════════════════════════════════════════════════════════
     */
    /*
     * THE PACKING TABLE'S LINES: QUANTITY ONLY, THE MONEY REBUILT HERE.
     *
     * What the browser sent as each line's price is ignored: the line keeps the piece price it already had, times the new
     * quantity (`prepItems`). So the price gate just below finds no price moved, and a request cannot use this key to
     * pass a price through. A product swapped, added or dropped is refused by name.
     */
    if (prep && items !== undefined) {
      const heldRows = await db.orderItem.findMany({
        where: { orderId: id, companyId },
        orderBy: { id: 'asc' },
        select: { productId: true, productName: true, quantity: true, freeQuantity: true, lineTotal: true, discountShare: true },
      });
      const heldLines = storedLinesOf(heldRows, Number(existing.discountAmount ?? 0), country.minorUnit);
      const rebuilt = prepItems(heldLines, items, country.minorUnit);
      if (!rebuilt.ok) {
        return NextResponse.json({ error: rebuilt.error, errorAr: rebuilt.error, code: 'PREP_GOODS_ONLY' }, { status: 409 });
      }
      if (prepQuantityChanges(heldLines, rebuilt.items).length === 0) {
        // Every quantity is what it was: no line is rewritten and nothing is re-reserved.
        items = undefined;
      } else {
        /*
         * ONLY AN ORDINARY ORDER'S QUANTITY IS CHANGED IN PLACE.
         *
         * A discount is a fixed amount that is not re-split when a quantity moves; a gift unit is not derived again; an
         * add-on the customer accepted is reserved apart from the lines; and a product on two lines cannot be told
         * apart from the screen. Any of them ⇒ the request path, which has a person deciding.
         */
        const addOns = await db.orderAddOn.findMany({ where: { orderId: id, companyId }, select: { quantity: true } });
        const refusal = prepGoodsRefusal({
          discount: Number(existing.discountAmount ?? 0),
          lines: heldRows.map((r) => ({ productId: r.productId, freeQuantity: Number(r.freeQuantity ?? 0), discountShare: Number(r.discountShare ?? 0) })),
          addOns: addOns.length,
        });
        if (refusal) {
          return NextResponse.json({ error: refusal, errorAr: refusal, code: 'PREP_COMPLEX_ORDER' }, { status: 409 });
        }
        prep.before = heldLines.map((l) => ({ productId: l.productId, quantity: l.quantity }));
        prep.names = Object.fromEntries(heldRows.map((r) => [r.productId, r.productName]));
        items = rebuilt.items;
      }
    }

    /*
     * A NEW GOVERNORATE MAY NOT CHANGE WHAT THE COURIER CHARGES.
     *
     * The fee was snapshotted when the order went on the trolley, from the courier's table for the OLD governorate, and the
     * total collected carries it. Moving the order to a governorate whose fee differs would leave a total that no longer
     * matches the table — so it is refused, in words, and nothing is written. The same fee goes through.
     */
    if (prep && regionId && regionId !== existing.regionId) {
      const storedFee = Number(existing.deliveryFee ?? existing.shippingCost ?? 0);
      const wanted = existing.deliveryProviderId
        ? await resolveDeliveryFee(db, { deliveryProviderId: existing.deliveryProviderId, regionId, minorUnit: country.minorUnit })
        : null;
      if (!wanted || !prepFeeUnchanged(storedFee, wanted.fee, country.minorUnit)) {
        return NextResponse.json({ error: PREP_REGION_FEE_AR, errorAr: PREP_REGION_FEE_AR, code: 'PREP_REGION_FEE' }, { status: 409 });
      }
    }

    /*
     * WHAT EACH CHANGED COUNT IS — read once, used by the price key just below and by the «تأكدت من السعر» guard further down
     * (the owner, 6/12 and 7/12). A line whose count differs from the stored one is priced by a VISIBLE offer of that count (the
     * system's price), or typed and pressed for a count that has none; anything else is refused there. Not asked of an approved
     * request (it was asked when it was raised) nor of the packing table's pen (`prep`, rebuilt on the server).
     */
    type CountCheck = { verdicts: Map<number, CountVerdict>; stored: { productId: string; quantity: number }[]; flat: boolean };
    let countCheckRead: CountCheck | null | undefined;
    /** Read at most once, and only when something asks (the price key, or the guard below, after the refusals that come first). */
    const readCountCheck = async (): Promise<CountCheck | null> => {
      if (countCheckRead !== undefined) return countCheckRead;
      countCheckRead = null;
      if (viaRequest || prep) return countCheckRead;
      if (items !== undefined) {
        const stored = await db.orderItem.findMany({
          where: { orderId: id, companyId },
          orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
          select: { productId: true, quantity: true },
        });
        const anyCountMoved = countVerdicts(stored, items, [], country.minorUnit).size > 0;
        const offers = anyCountMoved ? await visibleOffersFor(db, companyId, [...new Set(items.map((l) => l.productId))], country.minorUnit) : [];
        countCheckRead = { verdicts: countVerdicts(stored, items, offers, country.minorUnit), stored, flat: false };
      } else if (quantity !== undefined && quantity !== existing.quantity) {
        const product = productId ?? existing.productId;
        const offers = await visibleOffersFor(db, companyId, [product], country.minorUnit);
        const stored = [{ productId: product, quantity: existing.quantity }];
        countCheckRead = {
          verdicts: countVerdicts(stored, [{ productId: product, quantity, unitPrice: sellingPrice, priceChecked: data.priceChecked === true }], offers, country.minorUnit),
          stored,
          flat: true,
        };
      }
      return countCheckRead;
    };
    if (!viaRequest && (sellingPrice !== undefined || discountAmount !== undefined || items !== undefined)) {
      const priceAuth = authorize(user, 'orders.change_price', existing);
      if (!priceAuth.allowed) {
        const lineRows =
          items !== undefined
            ? await db.orderItem.findMany({
                where: { orderId: id, companyId },
                select: { productId: true, quantity: true, lineTotal: true, discountShare: true },
              })
            : [];
        const discountNow = Number(existing.discountAmount ?? 0);
        const storedLines = storedLinesOf(lineRows, discountNow, country.minorUnit);
        const unseen = (items ?? []).map((l) => l.productId).filter((pid) => !storedLines.some((l) => l.productId === pid));
        const catalogue = unseen.length
          ? await db.product.findMany({ where: { id: { in: unseen }, companyId }, select: { id: true, basePrice: true } })
          : [];
        // A count priced by a visible offer, or typed and pressed for a count with none, is that count's price — not a price edit.
        const countPriced = (v: CountVerdict | undefined) => v === 'OFFER' || v === 'TYPED';
        const check = await readCountCheck();
        const exemptItems = new Set([...(check && !check.flat ? check.verdicts : [])].filter(([, v]) => countPriced(v)).map(([i]) => i));
        const flatExempt = !!check && check.flat && countPriced(check.verdicts.get(0));
        const moved = priceFieldsChanged(
          { sellingPrice, quantity, discountAmount, items },
          {
            exemptItems,
            sellingPriceExempt: flatExempt,
            stored: { sellingPrice: Number(existing.sellingPrice ?? 0), quantity: Number(existing.quantity ?? 0), discountAmount: discountNow },
            lines: storedLines,
            catalogPrice: (pid) => {
              const row = catalogue.find((c) => c.id === pid);
              return row && Number(row.basePrice) > 0 ? Number(row.basePrice) : null;
            },
            minorUnit: country.minorUnit,
          }
        );
        if (moved.length > 0) {
          return NextResponse.json(
            { error: PRICE_FORBIDDEN_AR, errorAr: PRICE_FORBIDDEN_AR, code: 'PRICE_FORBIDDEN', fields: moved },
            { status: 403 }
          );
        }
      }
    }

    // ── Editing-lock enforcement: an ACTIVE foreign lock blocks edits ──
    const lockActive =
      existing.lockedById &&
      existing.lockExpiresAt &&
      new Date(existing.lockExpiresAt).getTime() > Date.now();
    if (lockActive && existing.lockedById !== user.id) {
      const holder = await db.user.findUnique({ where: { id: existing.lockedById! }, select: { name: true } });
      return NextResponse.json(
        {
          error: `This order is currently being edited by ${holder?.name ?? 'another user'}.`,
          errorAr: `هذا الطلب يتم تعديله حالياً بواسطة ${holder?.name ?? 'مستخدم آخر'}.`,
          code: 'ORDER_LOCKED',
        },
        { status: 423 }
      );
    }

    // ── Separation of duties: status-category permissions ──
    const changingCombined = status && status !== existing.status;
    const changingConfirmation = confirmationStatus !== undefined && confirmationStatus !== existing.confirmationStatus;
    const changingShipping = shippingStatus !== undefined && shippingStatus !== existing.shippingStatus;
    /*
     * ═══════════════════════════════════════════════════════════════════
     * THE CONFIRMATION STATUS HAS ONE DOOR, AND THIS IS NOT IT.
     *
     * `/api/orders/[id]/confirmation` is where a confirmation status
     * moves: it holds the transition table, the «call the customer
     * first» rule (C1), the terminal lock on CONFIRMED / REJECTED /
     * CANCELLED, and the override that needs `orders.unlock` with a
     * written reason.
     *
     * THIS route accepted `status` and `confirmationStatus` too, and
     * checked only `orders.confirm` — no table, no contact-first, no
     * terminal lock. `CONFIRMATION_AGENT` and `MODERATOR` both hold
     * `orders.confirm`, so whoever held a confirmed order could move it
     * back to NEW or cancel it outright through here, and none of the
     * three rules next door applied. Two doors to one decision, and one
     * of them with none of the rules.
     *
     * No screen sends either field through this route — checked across
     * `src/components`: every status change already goes through the
     * confirmation door. So this closes a path nothing used and the
     * rules stop depending on which door somebody knocks on.
     *
     * The ONE exception is the override that already exists next door:
     * `orders.unlock` («تجاوز أقفال التحرير») with a reason in writing,
     * which is recorded the same way.
     *
     * AN ENDING IS HELD TO THE SAME PAIR WHICHEVER FIELD NAMES IT. The check
     * below covers `status` and `confirmationStatus`; `shippingStatus:
     * 'CANCELLED'` alone is not among them, and it now ends the order through
     * `endOrder` (see further down). So the ending block asks for
     * `orders.unlock` and a written reason itself — a weaker pair here would be
     * a cancellation by a role that cannot cancel anywhere else.
     * ═══════════════════════════════════════════════════════════════════
     */
    if (changingCombined || changingConfirmation) {
      if (!can(user, 'orders.unlock')) {
        return NextResponse.json(
          {
            // No English twin: the `code` is what a caller reads, and
            // `arabic-refusals.test.ts` holds a falling cap on English
            // sentences in this API. A sentence nobody shows and nothing
            // parses is the kind that keeps that number up.
            errorAr:
              'حالة التأكيد بتتغيّر من باب التأكيد نفسه — فيه قاعدة الاتصال أوّلاً وجدول الانتقالات وقفل الحالات النهائيّة.',
            code: 'USE_CONFIRMATION_DOOR',
          },
          { status: 409 }
        );
      }
      // With the override, still only with a reason in writing — the same
      // floor the confirmation door's own override stands on.
      if (!editReason || editReason.trim().length < MIN_REASON) {
        return NextResponse.json(
          {
            errorAr: 'تجاوز باب التأكيد بيحتاج سبباً مكتوباً.',
            code: 'REASON_REQUIRED',
          },
          { status: 400 }
        );
      }
    }
    if (changingCombined || changingConfirmation) {
      const confirmAuth = authorize(user, 'orders.confirm', existing);
      if (!confirmAuth.allowed) {
        return NextResponse.json(
          { error: 'Forbidden: you are not allowed to change order confirmation status', errorAr: 'لا تملك صلاحية تغيير حالة التأكيد.' }, { status: 403 }
        );
      }
    }
    /*
     * ═══════════════════════════════════════════════════════════════════
     * NO GOVERNORATE, NO YES — AT THIS DOOR TOO (the owner, 30/10).
     *
     * The confirmation door asks `needsRegionFirst` before it confirms; the override above (`orders.unlock`) reaches
     * the same decision from here, and it must not be the way round. Asked of the governorate the order WILL have: the
     * one this very request sets, else the one it already has — so «set the governorate and confirm» in one request is
     * fine, and «confirm» alone on an order with none is not. Nothing has been written yet.
     *
     * AND A CONFIRMED ORDER KEEPS ITS GOVERNORATE. Clearing it (`regionId: null`) is the same hole from the other side:
     * the order stays confirmed and the fee goes. It is refused with the same code, whichever way the clear arrives —
     * a direct save, the packing table's pen, or an approved change request carried out through this route.
     * ═══════════════════════════════════════════════════════════════════
     */
    const becomesConfirmed =
      (changingCombined && status === 'CONFIRMED') || (changingConfirmation && confirmationStatus === 'CONFIRMED');
    const staysConfirmed = existing.confirmationStatus === 'CONFIRMED' || existing.status === 'CONFIRMED';
    if (
      (becomesConfirmed && needsRegionFirst({ regionId: regionId !== undefined ? regionId : existing.regionId })) ||
      (staysConfirmed && regionId === null)
    ) {
      return NextResponse.json(
        { error: REGION_REQUIRED_MESSAGE, errorAr: REGION_REQUIRED_MESSAGE, code: 'REGION_REQUIRED' },
        { status: 409 }
      );
    }
    /*
     * «لازم قبل التأكيد» AT THIS DOOR TOO (card v2, Part 5): a store whose owner wrote a list does not get a yes through the override either. Asked of the order AS IT WILL BE — the
     * governorate, area and address this same request sets, else what it already has. Null (no list written) changes nothing here.
     */
    if (becomesConfirmed && !staysConfirmed) {
      const nextRegion = regionId !== undefined ? regionId : existing.regionId;
      const regionMoves = regionId !== undefined && regionId !== existing.regionId;
      const missing = await missingForConfirm(db, {
        companyId,
        storeId: existing.storeId ?? storeId,
        decider: user,
        order: {
          id: existing.id,
          claimedAt: existing.claimedAt ?? null,
          regionId: nextRegion ?? null,
          deliveryArea: deliveryArea !== undefined ? deliveryArea : regionMoves ? null : existing.deliveryArea ?? null,
          address:
            customerAddress !== undefined
              ? customerAddress
              : existing.deliveryAddress ?? (async () => (await db.customer.findUnique({ where: { id: existing.customerId }, select: { address: true } }))?.address ?? null),
        },
      });
      if (missing && missing.length > 0) return NextResponse.json(missingBody(missing), { status: 409 });
    }
    // A WIN-BACK UNDER ITS STORE'S NEW RULES IS CONFIRMED AT THE CONFIRMATION DOOR ALONE, where its price is checked against the
    // server's offers (`winback-confirm-guard.ts`). The override above is not a way round it. Nothing is read for any other order.
    if (becomesConfirmed && !staysConfirmed && (await winbackRulesFor(db, companyId, existing))) {
      return NextResponse.json(
        { error: WINBACK_CONFIRM_ELSEWHERE_AR, errorAr: WINBACK_CONFIRM_ELSEWHERE_AR, code: 'WINBACK_USE_CONFIRMATION_DOOR' },
        { status: 409 }
      );
    }
    /*
     * THE AUDITED OVERRIDE IS NOT A WAY AROUND THE CALL RULE (owner, 2026-12-08, «call logging» C1). The confirmation door asks `call-before-decision.ts` before a yes or a no;
     * this route reaches the same two decisions with `orders.unlock` and a written reason, so it asks the same guard, with the same exemptions (the key
     * `orders.decide_without_call`, the store's switch, automation). Asked before anything is written; a plain edit asks nothing.
     */
    const decidesHere: 'CONFIRM' | 'REJECT' | null =
      becomesConfirmed && !staysConfirmed
        ? 'CONFIRM'
        : (changingCombined && status === 'REJECTED') || (changingConfirmation && confirmationStatus === 'REJECTED')
          ? 'REJECT'
          : null;
    if (decidesHere) {
      const refused = await assertCallLoggedBeforeDecision(db, {
        decider: user,
        companyId,
        storeId: existing.storeId ?? storeId,
        order: { id: existing.id, claimedAt: existing.claimedAt ?? null },
        decision: decidesHere,
      });
      if (refused) return NextResponse.json(refused.body, { status: refused.status });
    }
    if (changingShipping) {
      const shippingAuth = authorize(user, 'orders.change_status', existing);
      if (!shippingAuth.allowed) {
        return NextResponse.json(
          { error: 'Forbidden: you are not allowed to change shipping status', errorAr: 'لا تملك صلاحية تغيير حالة الشحن.' }, { status: 403 }
        );
      }
    }

    // ── Optimistic concurrency: expectedVersion is MANDATORY (Phase S) ──
    // Omitting it used to fall back to the just-read version, silently disabling
    // lost-update protection. All API clients must send the version they loaded.
    if (typeof expectedVersion !== 'number') {
      return NextResponse.json(
        {
          error: 'expectedVersion is required for order updates.', errorAr: ORDER_VERSION_MISSING,
          code: 'VERSION_REQUIRED',
        },
        { status: 400 }
      );
    }
    if (expectedVersion !== existing.version) {
      return NextResponse.json(
        {
          error: 'This order was updated by another user. Please refresh before saving.',
          errorAr: 'تم تعديل هذا الطلب بواسطة مستخدم آخر. يرجى تحديث الصفحة قبل الحفظ.',
          code: 'VERSION_CONFLICT',
          currentVersion: existing.version,
        },
        { status: 409 }
      );
    }

    /*
     * ═══════════════════════════════════════════════════════════════════
     * AN ENDING IS THE ONE HELPER'S — THIS ROUTE NO LONGER PERFORMS ONE.
     *
     * `status: 'CANCELLED' | 'REJECTED'` (the combined word), and the same
     * ending sent as `confirmationStatus` or `shippingStatus: 'CANCELLED'`,
     * used to be written here by this route's own transaction: its own idea of
     * the end state, its own reservation release, and the only customer count
     * of a cancellation in the product. Five other doors ended an order five
     * other ways. They all go through `endOrder` now: the gate (until
     * «إغلاق الشحنة — سُلّمت للشركة» the order is still ours), the word of
     * the person who opened the box, the company told for a barcode it holds,
     * ONE end state and the event for System 7.
     *
     * The ending travels ALONE: a request that also edits the price or the
     * address and ends the order in the same breath has no single meaning.
     * ═══════════════════════════════════════════════════════════════════
     */
    const endsByCombined = (status === 'REJECTED' || status === 'CANCELLED') && status !== existing.status;
    const endsBySeparate =
      (shippingStatus === 'CANCELLED' && shippingStatus !== existing.shippingStatus) ||
      ((confirmationStatus === 'CANCELLED' || confirmationStatus === 'REJECTED') &&
        confirmationStatus !== existing.confirmationStatus);
    if (endsByCombined || endsBySeparate) {
      /*
       * THE KEY AND THE REASON THE ORDINARY DOOR ASKS — NOT A WEAKER PAIR.
       *
       * `shippingStatus: 'CANCELLED'` alone needs only `orders.edit` and
       * `orders.change_status` at the checks above, and it used to write one
       * column. It now ends the order — CANCELLED, the reservation released,
       * the customer counted, System 7 told — which at the confirmation door
       * takes `orders.cancel` and a written reason (the key moved off `orders.unlock` with PR-6; the migration gave it
       * to every holder of the old one). An ending is one act whichever field names it, so it asks the same of whoever
       * presses it.
       */
      if (!can(user, 'orders.cancel')) {
        return NextResponse.json(
          { errorAr: 'الإلغاء للمدير وحده.', code: 'CANCEL_REQUIRED' },
          { status: 403 }
        );
      }
      if (!editReason || editReason.trim().length < MIN_REASON) {
        return NextResponse.json(
          { errorAr: 'الإلغاء بيحتاج سبباً مكتوباً — خمسة أحرف على الأقل.', code: 'REASON_REQUIRED' },
          { status: 400 }
        );
      }
      const alsoEditing = [
        customerName, customerPhone, customerAltPhone, customerAddress, regionId, deliveryArea, sellingPrice, quantity,
        discountAmount, shippingCost, productId, items, channelId, moderatorId, internalNotes, customerNotes,
        postponedUntil, trackingCode,
      ].some((v) => v !== undefined);
      if (alsoEditing) {
        return NextResponse.json(
          { errorAr: 'الإلغاء بيمشي لحاله — ما بينجمع مع تعديل ثاني بنفس الطلب.', code: 'CANCEL_ALONE' },
          { status: 400 }
        );
      }
      const ended = await endOrder({
        orderId: id,
        companyId,
        storeId,
        by: { id: user.id, name: user.name, role: user.role },
        door: 'PATCH',
        kind: 'CANCEL',
        endAs: confirmationStatus === 'REJECTED' || status === 'REJECTED' ? 'REJECTED' : 'CANCELLED',
        logNote: editReason?.trim() || null,
        expectedVersion,
        parcelInHand: parcelInHand === true,
        viaRequest: null,
      });
      if (!ended.ok) {
        return NextResponse.json(
          {
            error: ended.error,
            errorAr: ended.error,
            code: ended.code,
            ...(ended.attestation ? { attestation: ended.attestation } : {}),
          },
          { status: ended.status }
        );
      }
      await logAudit({
        companyId, userId: user.id, action: 'ORDER_UPDATED',
        entity: 'Order', entityId: id,
        previousData: { status: existing.status, confirmationStatus: existing.confirmationStatus, shippingStatus: existing.shippingStatus },
        newData: { ended: true, by: user.name, ...(editReason ? { reason: editReason } : {}) },
      });
      const endedOrder = await db.order.findUnique({ where: { id } });
      // Tell this store's confirmation supervisors and the moderator whose
      // commission rides on it — the same sentence the ordinary terminal
      // status sends. After commit; never throws.
      notify({
        companyId,
        storeId: existing.storeId ?? storeId,
        audience: { permission: 'confirmation.supervise', userIds: [existing.moderatorId] },
        actorId: user.id,
        title: endedOrder?.confirmationStatus === 'REJECTED' ? 'رفض طلب' : 'إلغاء طلب',
        message: `الطلب #${existing.orderNumber} أصبح بالحالة ${endedOrder?.confirmationStatus ?? 'CANCELLED'} بواسطة ${user.name}.`,
        type: 'SYSTEM_ALERT',
        link: `/orders?highlight=${existing.id}`,
        orderId: existing.id,
      });
      return NextResponse.json({ success: true, order: endedOrder });
    }

    // The trolley's freeze (read above): no override of the statuses and no postponement date on an order on an open trolley.
    // An ending never reaches here — it went to `endOrder` just above, which refuses it on its own fresh read of the trolley.
    if (frozenOnTrolley && (changingCombined || changingConfirmation || postponedUntil !== undefined)) {
      return refuseOnTrolley();
    }

    const previousStatus = existing.status;
    const updateData: any = {};

    if (status && status !== previousStatus) {
      updateData.status = status;

      if (status === 'CONFIRMED') {
        updateData.confirmedAt = new Date();
        updateData.confirmationStatus = 'CONFIRMED';
      }

      if (status === 'SHIPPED') {
        updateData.shippedAt = new Date();
        updateData.shippingStatus = 'SHIPPED';
        updateData.settlementStatus = 'PENDING_COLLECTION';
      }

      if (status === 'DELIVERED') {
        updateData.deliveredAt = new Date();
        updateData.shippingStatus = 'DELIVERED';
        updateData.settlementStatus = 'COLLECTED';
      }

    }

    // Explicit separate-status updates (Phase D completes the workflow, fields exist now)
    // FIX: an explicit differing shippingStatus must actually be written — the
    // previous `!changingShipping` guard made every real change dead code.
    if (shippingStatus !== undefined && !changingCombined) {
      updateData.shippingStatus = shippingStatus;
    }
    if (confirmationStatus !== undefined && !changingCombined) {
      updateData.confirmationStatus = confirmationStatus;
      if (confirmationStatus === 'CONFIRMED') updateData.confirmedAt = existing.confirmedAt || new Date();
    }

    // ── Derived-status enforcement: side-effects of a combined status touch
    // shipping/settlement categories — require the shipping authority even if
    // the caller only changed the legacy combined status. ──
    const derivedShippingWrite =
      (updateData.shippingStatus !== undefined || updateData.settlementStatus !== undefined) &&
      changingCombined;
    if (derivedShippingWrite) {
      const shippingAuth = authorize(user, 'orders.change_status', existing);
      if (!shippingAuth.allowed) {
        return NextResponse.json(
          { error: 'Forbidden: orders.change_status required', errorAr: 'لا تملك صلاحية تغيير حالة الطلب.' }, { status: 403 }
        );
      }
    }

    /*
     * A BENCH ORDER STOPS AT CONFIRMATION (B2, 18/11 — `test-store.ts`). This door writes `shippingStatus` too — by the
     * field itself and by the combined `status: 'SHIPPED'` — so it asks the same question as the shipping door, of the
     * ORDER's store: no step toward a courier for a bench order not already on a trolley or gone. Cancelling and the
     * statuses after the handover are not steps toward a courier and are not asked.
     */
    if (
      typeof updateData.shippingStatus === 'string' &&
      updateData.shippingStatus !== existing.shippingStatus &&
      BENCH_FORWARD_SHIPPING.includes(updateData.shippingStatus) &&
      benchStopsHere({
        shippingBatchId: existing.shippingBatchId ?? null,
        shippingStatus: String(existing.shippingStatus),
        shippedAt: existing.shippedAt ?? null,
      }) &&
      (await isBenchStore(db, { companyId, storeId: existing.storeId ?? storeId }))
    ) {
      return NextResponse.json({ error: BENCH_STOPS_AR, errorAr: BENCH_STOPS_AR, code: BENCH_STOPS_CODE }, { status: 409 });
    }

    if (moderatorId !== undefined) {
      // Tenant-validate the moderator (same rule as POST /orders) — a client
      // can never attach a moderator from another company, even with a valid
      // user id. null/unset clears the assignment (existing behavior kept).
      if (moderatorId) {
        const mod = await db.user.findFirst({ where: { id: moderatorId, companyId }, select: { id: true } });
        if (!mod) {
          return NextResponse.json({ error: 'الموديريتور غير موجود في هذه الشركة' }, { status: 404 });
        }
      }
      updateData.moderatorId = moderatorId || null;
    }
    if (internalNotes !== undefined) {
      updateData.internalNotes = internalNotes;
    }
    if (customerNotes !== undefined) {
      updateData.customerNotes = customerNotes;
    }
    // A corrected address is the PARCEL's too: the waybill and the courier read the order's own address before the
    // customer row's, so leaving the order's copy untouched would print the old street under the new one.
    if (customerAddress !== undefined) {
      updateData.deliveryAddress = customerAddress;
    }
    if (postponedUntil !== undefined) {
      updateData.postponedUntil = postponedUntil ? new Date(postponedUntil) : null;
    }
    if (channelId !== undefined) {
      // The channel is the order's attribution — which campaign, page or
      // person the sale is credited to, and what every source report reads.
      // A confirmation agent editing the order she is working on must not be
      // able to move that credit; it is a different authority from fixing an
      // address or a quantity.
      if (!can(user, 'orders.assign')) {
        return NextResponse.json(
          {
            error: 'لا تملك صلاحية تغيير جهة الطلب',
            errorAr: 'لا تملك صلاحية تغيير جهة الطلب',
            code: 'CHANNEL_FORBIDDEN',
          },
          { status: 403 }
        );
      }
      if (channelId === null) {
        updateData.channelId = null;
      } else {
        const channel = await db.orderChannel.findFirst({
          where: { id: channelId, companyId },
          select: { id: true, name: true },
        });
        if (!channel) {
          return NextResponse.json({ error: 'القناة غير موجودة' }, { status: 404 });
        }
        updateData.channelId = channel.id;
        updateData.source = channel.name;
      }
    }
    /*
     * THE TRACKING NUMBER HAS ONE DOOR, AND IT IS NOT THIS ONE.
     *
     * This field wrote `trackingNumber` on `orders.edit` alone: no shipping
     * key, no «before it ships» rule, no check that another parcel does not
     * already carry the number. The shipping door (`POST …/shipping`,
     * update_tracking) has all three, and no screen sends the field here.
     */
    if (trackingCode !== undefined) {
      return NextResponse.json(
        {
          error: 'رقم التتبّع بيتغيّر من شاشة الشحن.',
          errorAr: 'رقم التتبّع بيتغيّر من شاشة الشحن.',
          code: 'TRACKING_VIA_SHIPPING',
        },
        { status: 400 }
      );
    }

    // Shipping and delivery cost belong to the shipping authority, not to
    // whoever may edit the order. The agent on the phone fixes a wrong
    // address; she does not decide what the parcel costs to send.
    if (shippingCost !== undefined && !can(user, 'orders.change_fee')) {
      return NextResponse.json(
        {
          error: 'لا تملك صلاحية تعديل الشحن والتوصيل',
          errorAr: 'لا تملك صلاحية تعديل الشحن والتوصيل',
          code: 'SHIPPING_FORBIDDEN',
        },
        { status: 403 }
      );
    }

    // ── The seal: a batch that has been handed over ──
    //
    // Once "استلمت شركة الشحن" is pressed the parcels have left the
    // building, and the address the driver holds, the goods in the box and
    // the amount he collects are all fixed somewhere we do not control.
    // What was a direct edit becomes a change request: somebody who can
    // still reach the courier decides, and says what has to happen if the
    // change is no longer possible. Silence never approves it.
    /**
     * AN APPROVED REQUEST NO LONGER WALKS PAST THE SEAL IN SILENCE.
     *
     * It used to: `viaRequest ? [] : …`, on the reasoning that a human had
     * decided and a human deciding would have rung the courier. Nothing
     * checked that they had. So the ordinary case was a supervisor approving
     * a new address, somebody pressing «طبّق», our record saying one street
     * and the box on the van saying another — and the seal's own comment
     * explaining exactly why that is worthless: «the waybill IS the address».
     *
     * The approval is still what lets the change through. What it no longer
     * does is let it through BEFORE the courier is told. The block below
     * composes the message and refuses; the same request, sent back with
     * `courierNotified`, applies and records who told them.
     */
    /*
     * ── AN APPROVED CHANGE OF QUANTITY OR PRODUCT IS NOT MADE IN PLACE ON A RESERVED ORDER (28/10, a TEMPORARY ruling) ──
     *
     * The owner: «اي قرار بعد الان اتخذو دون الرجوع الي». This door writes the order's own
     * columns for a quantity or a product and does not touch its LINES (`OrderItem`) or the
     * units reserved against them — so the shelf keeps counting the OLD goods and the next
     * sale can be oversold. `items` was already refused for a reserved order
     * (`LINES_COMMITTED` below); the single-line shorthand was not. The request stays as it
     * is (approved, not applied), and the answer says what to do. An address, a phone, a
     * note or a discount carry no goods, so they are made in place as before. Remove this
     * the day the lines and the reservation follow the edit (RV in the backlog).
     */
    const asksForOtherGoods =
      (quantity !== undefined && quantity !== existing.quantity) ||
      (productId !== undefined && productId !== existing.productId);
    if (viaRequest && asksForOtherGoods) {
      const reservedLine = await db.orderItem.findFirst({
        where: { orderId: id, reservedQty: { gt: 0 } },
        select: { id: true },
      });
      if (reservedLine) {
        return NextResponse.json(
          { error: RESERVED_GOODS_EDIT_AR, errorAr: RESERVED_GOODS_EDIT_AR, code: 'RESERVED_GOODS_EDIT' },
          { status: 409 }
        );
      }
    }

    const sealedAsked = viaRequest && courierTold ? [] : sealedFieldsIn(data as Record<string, unknown>);
    if (sealedAsked.length > 0) {
      const batch = await db.shippingBatch.findFirst({
        where: { orders: { some: { id } }, companyId },
        select: { status: true, batchNumber: true },
      });
      // The order's own state counts too: a parcel can leave on its own
      // while the batch it came from is still open and taking work.
      const seal = orderSeal({
        shippingBatch: batch,
        shippingStatus: existing.shippingStatus,
        shippedAt: (existing as { shippedAt?: Date | null }).shippedAt ?? null,
        labelPrintedAt: (existing as { labelPrintedAt?: Date | null }).labelPrintedAt ?? null,
      });
      /*
       * AN APPROVED EDIT ON A PARCEL THE COMPANY HAS NOT TAKEN IS MADE IN PLACE (28/10).
       *
       * The printed waybill used to seal an approved request too, and the answer was
       * «tell the courier» — for a box still on our own floor, with no courier to tell.
       * The owner ruled it the other way: until «إغلاق الشحنة — سُلّمت للشركة» the
       * approved edit is made on the SAME order and the waybill is printed again.
       * `seal.sealed` with the trolley not pressed is exactly the LABELLED reason; the
       * edit goes through below, and the stale waybill is reset after this block. A
       * DIRECT edit (no request) still gets the old refusal — it never had a decision.
       */
      const madeInPlace =
        (!!viaRequest || !!prep) &&
        !handedToCourier({
          shippingStatus: existing.shippingStatus,
          shippedAt: (existing as { shippedAt?: Date | null }).shippedAt ?? null,
          batchStatus: batch?.status ?? null,
        });
      if (seal.sealed && !madeInPlace) {
        /**
         * A REQUEST GETS THE MESSAGE. A DIRECT EDIT GETS THE OLD REFUSAL.
         *
         * Somebody editing a sealed order by hand has not been through any
         * decision, and the answer to them is unchanged: raise a request.
         * Somebody applying an APPROVED one has, and what is missing is not
         * authority but a phone call — so they get the sentence to send and
         * a door that opens once they have sent it.
         */
        if (viaRequest) {
          const action = courierActionFor(sealedAsked);
          const provider = existing.deliveryProviderId
            ? await db.deliveryProvider.findFirst({
                where: { id: existing.deliveryProviderId, companyId },
                select: { name: true, phone: true },
              })
            : null;
          return NextResponse.json(
            {
              error: courierActionAr(action),
              errorAr: courierActionAr(action),
              code: 'COURIER_ACTION_REQUIRED',
              action,
              fields: sealedAmong(sealedAsked),
              courier: provider ? { name: provider.name, phone: provider.phone } : null,
              message: courierMessage({
                action: action === 'NONE' ? 'CONTACT_CHANGE' : action,
                orderNumber: existing.orderNumber,
                trackingNumber: (existing as { trackingNumber?: string | null }).trackingNumber ?? null,
                storeName: null,
                changes: Object.fromEntries(
                  sealedAmong(sealedAsked).map((f) => [f, String((data as Record<string, unknown>)[f] ?? '')])
                ),
              }),
              batchNumber: seal.batchNumber,
            },
            { status: 409 }
          );
        }
        return NextResponse.json(
          {
            error: sealMessage(seal.batchNumber, sealedAsked, seal.reason),
            errorAr: sealMessage(seal.batchNumber, sealedAsked, seal.reason),
            code: 'ORDER_SEALED',
            fields: sealedAsked,
            batchNumber: seal.batchNumber,
          },
          { status: 409 }
        );
      }
    }

    /*
     * ── THE EDIT WAS MADE IN PLACE: THE OLD WAYBILL IS STALE, AND SO IS THE COMPANY'S COPY ──
     *
     * Reached by an APPROVED request that changes what the driver reads (the
     * address, the goods, the price, the fee) on a parcel that was not handed
     * over. Two things stop agreeing with the order, and both are put right in
     * THIS write rather than left for somebody to remember:
     *
     *   · the printed waybill: it is cleared, so the label list offers it again
     *     and the next print shows the order as it is now («تنعاد طباعة البوليصة»);
     *   · a parcel the company already has a barcode for: the company is asked to
     *     cancel it first (outside the transaction, a clear yes or nothing), and
     *     the barcode and the send claim go with it — the next dispatch makes a
     *     new one from the new order.
     *
     * Both are the same helpers the hold and the transfer use, not copies.
     */
    let letTheCompanyGo = false;
    const changedForTheDriver = sealedFieldsIn(data as Record<string, unknown>);
    const row = existing as { labelPrintedAt?: Date | null; trackingNumber?: string | null; courierSendStartedAt?: Date | null; shippedAt?: Date | null };
    if ((viaRequest || prep) && changedForTheDriver.length > 0 && (row.labelPrintedAt || row.trackingNumber || row.courierSendStartedAt)) {
      const batchRow = existing.shippingBatchId
        ? await db.shippingBatch.findFirst({ where: { id: existing.shippingBatchId, companyId }, select: { status: true } })
        : null;
      // A batch named but unreadable is not assumed open.
      if (existing.shippingBatchId && !batchRow) {
        return NextResponse.json({ error: UNKNOWN_BATCH_AR, errorAr: UNKNOWN_BATCH_AR, code: 'UNKNOWN_BATCH' }, { status: 409 });
      }
      letTheCompanyGo = !handedToCourier({
        shippingStatus: existing.shippingStatus,
        shippedAt: row.shippedAt ?? null,
        batchStatus: batchRow?.status ?? null,
      });
    }

    /*
     * AND IT COMES AFTER THE SEAL ON PURPOSE.
     *
     * A sealed order already answers «ارفع طلب تعديل» with the batch
     * number and the courier's sentence in it — a better answer than this
     * one, and the screens read its code. This is the gap the seal never
     * covered: CONFIRMED, label not printed, nothing sealed, and edited in
     * place.
     */
    /*
     * ═══════════════════════════════════════════════════════════════════
     * ONCE IT IS CONFIRMED, AN EDIT IS A REQUEST.
     *
     * The owner's rule, in his words: «لما يتأكد الطلب، الموظف ما بيقدر
     * يعدله ولا يغير حالته — التعديل يصير طلب تعديل، والقرار إلي».
     *
     * The whole pipeline for that already existed — `OrderChangeRequest`,
     * the routing, «طلبات التعديل», the apply path — and it was reached
     * from exactly two places: the agent's own queue, and the
     * «تعديل · إلغاء · تأجيل» card. Meanwhile «تعديل» on the customer
     * card and on the lines card in the order window saved straight
     * through this route, in every state, and only a SEALED order was
     * refused. So a confirmed order whose label had not been printed was
     * edited in place, by anybody holding `orders.edit`, with no request
     * and nobody deciding.
     *
     * Confirmation is the line (`BEFORE_OPERATIONS`): before it the order
     * is still the agent's and a direct edit is right; after it the order
     * belongs to operations and the answer is a request.
     *
     * An APPROVED request coming back to be applied carries
     * `changeRequestId`, so `viaRequest` is how the pipeline gets
     * through — this refuses the door, not the decision.
     *
     * 2/11 — THE OWNER'S AMENDMENT, FOR THE KEY HOLDER: «بدي التعديل التأجيل أو
     * الالغاء … أضيفهم كصلاحية انو يقدرو يعدلو ع الطلب لغاية مرحلة الشحنة».
     * The ruling above stands for everybody who is not that agent, and this
     * door still refuses a direct edit for her too: what changed is who
     * DECIDES the request (`mayDecide`, the holder with `orders.edit_confirmed`
     * while the order is in no batch), so her edit is a request decided on the
     * spot and carried out HERE with its `changeRequestId` — through the same
     * money path, seal and audit as any approved request. The decider is asked
     * again above (`mayApply`), with the batch.
     * ═══════════════════════════════════════════════════════════════════
     */
    /*
     * ═══════════════════════════════════════════════════════════════════
     * AND BEFORE CONFIRMATION, THE AGENT HOLDING IT HAS TO HAVE TRIED.
     *
     * «تأكيد الطلب» and «تأجيل» and «ألغِ» were locked until the order
     * carried a contact attempt (C1) — and «افتح وعدّل» was not. So an
     * agent who had rung nobody could open the order, change the quantity,
     * the price or the address, and save. The rule existed and the widest
     * door in it was open.
     *
     * It binds exactly the person the queue handed the order to, which is
     * what `needsContactFirst` has always said: a supervisor correcting a
     * record is not being asked to ring a customer first.
     *
     * «رقم خطأ» unlocks it, like the others — it IS an attempt, and it is
     * the finding that most often makes an edit the right next move.
     * ═══════════════════════════════════════════════════════════════════
     */
    if (!viaRequest && existing.claimedById === user.id) {
      /*
       * `items` COUNTS HERE TOO — the same word the terminal check below adds,
       * for the same reason: the lines are the product, the quantity and the
       * price, said for more than one line. The seal and the reason rule
       * already count them. Without it a PATCH carrying only `items` replaced
       * the lines before the holder had tried to reach the customer; the
       * crash in the lines write hid that, and mending the crash alone would
       * have opened it.
       */
      const asked = [...CHANGEABLE_FIELDS, 'items' as const].filter(
        (f) => (data as Record<string, unknown>)[f] !== undefined
      );
      if (asked.length > 0) {
        const attempts = await db.orderContactAttempt.count({ where: { orderId: id } });
        if (needsContactFirst({ action: 'edit', isHolder: true, hasAttempt: attempts > 0 })) {
          return NextResponse.json(
            { errorAr: CONTACT_FIRST_MESSAGE, code: 'CONTACT_FIRST', fields: asked },
            { status: 409 }
          );
        }
      }
    }

    if (
      !viaRequest &&
      // The packing table's pen: confirmed, in an OPEN batch, and the fields are the ones its key may change.
      !prep &&
      /*
       * THE THREE TERMINAL STATUSES BY NAME, not «anything not in
       * BEFORE_OPERATIONS». The complement of a list is a list nobody
       * maintains: a sixth status added to the workflow tomorrow would
       * fall on the REFUSING side of it by accident, and an order being
       * contacted would start answering «raise a change request».
       * `TERMINAL_CONFIRMATION_STATUSES` is the same set the confirmation
       * door locks, so the two read alike.
       */
      (TERMINAL_CONFIRMATION_STATUSES as string[]).includes(existing.confirmationStatus)
    ) {
      /*
       * `items` TOO — the order's lines are the same product, quantity and
       * price as the single fields, said for more than one line. The list
       * above held only the single fields, so a confirmed order's lines could
       * be replaced directly whenever nothing on them was reserved yet. The
       * lines card already turns a confirmed order's save into a request;
       * this is the server saying the same.
       */
      const asked = [...CHANGEABLE_FIELDS, 'items' as const].filter(
        (f) => (data as Record<string, unknown>)[f] !== undefined
      );
      if (asked.length > 0) {
        return NextResponse.json(
          {
            errorAr: 'الطلب مؤكَّد — التعديل بيصير بطلب تعديل.',
            code: 'CHANGE_REQUEST_REQUIRED',
            fields: asked,
            fieldsAr: asked.map((f) => (f === 'items' ? 'أسطر الطلب' : CHANGE_FIELD_AR[f])),
          },
          { status: 409 }
        );
      }
    }

    // ── An edit made on company-wide authority says why ──
    // The change-request door already writes its reason into the audit. This
    // is the other door — the owner on an order of his own, the super admin
    // on anybody's — and it recorded who and what, never why. The rule and
    // its field list live in src/lib/order-edit-reason.ts; the edit screen
    // asks the same question, so this is the floor, not the prompt.
    //
    // It comes AFTER the seal on purpose: an edit the seal will refuse
    // outright must not first make somebody type out a justification for it.
    const submittedFields = Object.entries(data)
      .filter(([, v]) => v !== undefined)
      .map(([k]) => k);
    const refusal = reasonRefusal(
      {
        companyWideAuthority: getPermissionScope(user, 'orders.edit')?.scope === 'ALL_COMPANY',
        viaChangeRequest: !!viaRequest,
        changedFields: submittedFields,
      },
      editReason
    );
    if (refusal) {
      return NextResponse.json({ error: refusal, errorAr: refusal, code: 'REASON_REQUIRED' }, { status: 400 });
    }

    // ── Order line editing (price / quantity / discount / shipping / product) ──
    // totalAmount mirrors the create formula: sellingPrice * quantity + shippingCost − discount
    const editingLine =
      sellingPrice !== undefined ||
      quantity !== undefined ||
      discountAmount !== undefined ||
      shippingCost !== undefined ||
      productId !== undefined ||
      items !== undefined;

    // The lines this edit leaves the order with. An explicit array replaces
    // them; otherwise the existing lines carry on, adjusted by whatever
    // single-line fields were sent.
    let nextLines: { productId: string; quantity: number; unitPrice: number }[] = [];
    /** The order's estimated cost was not known (0), so an edit of the lines could not move it. */
    let costKept = false;
    let lineProducts = new Map<string, { id: string; name: string }>();
    let lineMoney: ReturnType<typeof computeCod> | null = null;
    /** A discount arrived with no lines and moves no goods: the order's lines must carry it as well (see the write below). */
    let respreadDiscount = false;
    /**
     * «تعديل السطور بيربط الطلب بالعرض الجديد» (F-10 · A-007 · D-03 «أ»), read only while the company's switch is ON and only for a save
     * of the lines whose goods moved: the plan (`order-offer-rebind.ts`), the gifts the lines will carry, and the rows it was made from.
     * Null whenever the switch is OFF — and then nothing below differs from the door as it was.
     */
    let rebind: {
      plan: RebindPlan;
      gifts: number[];
      storedRows: Array<{ id: string; productId: string; quantity: number; freeQuantity: number }>;
      /** Each stored line's total before the order's discount, same index. */
      storedTotals: number[];
      includesBefore: boolean;
      includesAfter: boolean;
      offerBefore: string | null;
    } | null = null;

    /*
     * A CHANGED COUNT NEVER CARRIES THE OLD PRICE ALONG (the owner, 6/12 — `price-confirmation.ts`).
     *
     * A line whose quantity differs from the stored one must arrive with its price AND the word that she checked it; the
     * shorthand `quantity` must arrive with its own `sellingPrice` and the word. Not asked of an approved request (it was asked
     * when it was raised) nor of the packing table's pen (`prep`, a quantity at the trolley, rebuilt on the server): the screen
     * of the person with the order in hand asks, and this is what the server holds it to.
     */
    const countCheck = await readCountCheck();
    if (countCheck && [...countCheck.verdicts.values()].includes('UNCONFIRMED')) {
      return NextResponse.json(
        { error: PRICE_NOT_CONFIRMED_AR, errorAr: PRICE_NOT_CONFIRMED_AR, code: PRICE_NOT_CONFIRMED_CODE },
        { status: 409 }
      );
    }
    /** «who changed the count, to what, at what price, and where the price came from» — written on the order's timeline with the edit. */
    const countPrices = countCheck
      ? [...countCheck.verdicts]
          .filter(([, v]) => v === 'OFFER' || v === 'TYPED' || v === 'OVERRIDE')
          .map(([i, v]) => {
            const line = countCheck.flat ? { productId: productId ?? existing.productId, quantity, unitPrice: sellingPrice } : items?.[i];
            return { productId: line?.productId, quantity: line?.quantity, price: line?.unitPrice, source: v };
          })
      : [];
    // The word is the door's; what is written below never carries it.
    if (items) items = items.map(({ priceChecked: _checked, ...line }) => line);

    if (editingLine) {
      if (items) {
        // Replacing the set deletes the rows it drops, and those rows carry
        // the reservation and what was actually delivered or returned. Once
        // stock has been held against a line, or the parcel has left, the
        // line is a record of something that happened — not a draft.
        const committed = await db.orderItem.findFirst({
          where: {
            orderId: id,
            // The packing table's edit, and an approved request, re-reserve in the same write (below); a delivered or
            // returned line is still a record. (a request only ever reaches here with the lines it built itself.)
            OR: [...(prep || viaRequest ? [] : [{ reservedQty: { gt: 0 } }]), { deliveredQty: { gt: 0 } }, { returnedQty: { gt: 0 } }],
          },
          select: { id: true },
        });
        if (committed || hasEverShipped(existing as StateSource)) {
          return NextResponse.json(
            {
              error: 'لا يمكن تعديل بنود طلب حُجزت بضاعته أو خرج للشحن — عدّل الكميات من شاشة المرتجعات',
              code: 'LINES_COMMITTED',
            },
            { status: 409 }
          );
        }

        const ids = [...new Set(items.map((l) => l.productId))];
        const rows = await db.product.findMany({
          where: { id: { in: ids }, companyId },
          select: { id: true, name: true },
        });
        if (rows.length !== ids.length) {
          return NextResponse.json({ error: 'أحد المنتجات غير موجود في هذه الشركة' }, { status: 404 });
        }
        lineProducts = new Map(rows.map((r) => [r.id, r]));
        nextLines = items.map((l) => ({ ...l }));
      } else {
        /*
         * THE SINGLE-LINE SHORTHAND: price is the TOTAL for the quantity,
         * the same meaning intake gives it.
         *
         * AND THAT IS WHY A QUANTITY CHANGE HAS TO BE SCALED.
         *
         * This read `unitPrice: sellingPrice ?? existing.sellingPrice` and
         * handed the OLD line total to a line whose quantity had changed.
         * `computeCod` is given `unitPrice / quantity` just below, so the
         * division by the NEW quantity cancelled the multiplication back
         * out and the amount due never moved: a quantity raised from three
         * to five kept the total at thirty-six, which is five pieces at
         * 7.200 each instead of three at 12.000 — a discount nobody
         * approved, applied by the act of asking for more.
         *
         * MEASURED on ORD-2026-0044 as it stands: quantity 3, sellingPrice
         * 36.000, so the piece is 12.000. Raising it to 5 must read 60.000.
         *
         * So the piece price is recovered from the quantity it was SET for
         * — the old one — and multiplied by the new. `freeQuantity` is not
         * in this arithmetic and must not be: measured on the same rows,
         * `quantity` is what is PAID for (3 x 12.000 = 36.000) and the free
         * piece rides on top.
         *
         * WHEN A PRICE IS SENT TOO, it is taken as given and not scaled.
         * It is the new line total for the new quantity — that is exactly
         * what the screen says beside the field, «هذا سعر السطر كاملاً
         * للكمية الحالية، لا سعر القطعة» — so scaling it as well would
         * apply the quantity twice.
         */
        /*
         * ── ONE LINE ONLY (SF-RV57, 30/10) ──
         *
         * The shorthand rebuilds the order as ONE line out of the order's own columns —
         * `quantity` is the SUM of the lines and `sellingPrice` their subtotal. A price, a
         * quantity or a product typed here on an order with two lines therefore rewrote the
         * whole order's money as if it were a single piece of goods, while the line rows
         * (which the shorthand never writes) kept the old figures: the total and the lines
         * disagreed. The safest answer is to refuse that change and send the person to the
         * lines list; a discount or a delivery fee alone changes no line and still passes.
         * The owner: «اي قرار بعد الان اتخذو دون الرجوع الي».
         */
        const changesTheGoods =
          (sellingPrice !== undefined && sellingPrice !== Number(existing.sellingPrice ?? 0)) ||
          (quantity !== undefined && quantity !== existing.quantity) ||
          (productId !== undefined && productId !== existing.productId);
        if (changesTheGoods) {
          // A SECOND line: the first one skipped, is there another?
          const secondLine = await db.orderItem.findFirst({
            where: { orderId: id },
            orderBy: { id: 'asc' },
            skip: 1,
            select: { id: true },
          });
          if (secondLine) {
            return NextResponse.json(
              { error: MULTI_LINE_SHORTHAND_AR, errorAr: MULTI_LINE_SHORTHAND_AR, code: 'MULTI_LINE_SHORTHAND' },
              { status: 409 }
            );
          }
        }
        /*
         * ── AND WITH ONE LINE TOO, THE COLUMNS AND THE LINES NEVER PART (30/10, ORD-2026-0733) ──
         *
         * Everything below rebuilds the order's own `quantity`, `sellingPrice` and `totalAmount` FROM THOSE COLUMNS and writes
         * NO line: so a direct «quantity 10» on an order of one line «1 × 15» left the order reading 10 for 150 while the line,
         * which the shipping screen prices the parcel from (`codForOrder`) and the shelf holds against, still said one for 15.
         * The owner: «اي قرار بعد الان اتخذو دون الرجوع الي». Decided, the cautious way and the smaller one (no figure is
         * computed differently; a write that would leave the two apart is refused instead):
         *
         *   · a DIRECT shorthand that moves the goods of an order WITH lines is refused (`LINES_REQUIRED`) — the lines save
         *     (`items`, which every screen sends) writes the lines and the columns from one `computeCod`;
         *   · an APPROVED request reaches here only when the plan could not carry it onto the one line — refused the same way,
         *     never written onto the columns alone;
         *   · a shorthand that names the goods without moving them (the same figures again) may not write over a stored total
         *     that already disagrees with the lines (`COD_DRIFT` / `FEE_SOURCE_DRIFT`, by the preview's own rule) — that is
         *     how a request on ORD-2026-0733 would have been stamped «applied» with the line left at one;
         *   · and NO shorthand — a discount or a fee alone included — rebuilds the total from two columns that do not describe
         *     the lines (`LINES_DRIFT`): a storefront basket keeps its largest line there, and a discount of 3 on 20 + 5 wrote
         *     19.500 against the lines' 24.500. (A discount alone over a drifting total keeps the preview's rule — it warns —
         *     and a fee alone is how two fee figures are made one again; neither is refused for the total.)
         *
         * An order with no line rows at all (an old one) keeps the shorthand: its columns are its only record.
         */
        const rows = await db.orderItem.findMany({
          where: { orderId: id, companyId },
          orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
          select: { quantity: true, freeQuantity: true, unitPrice: true, discountShare: true, lineTotal: true },
        });
        if (rows.length > 0) {
          const addOnRows = await db.orderAddOn.findMany({
            where: { orderId: id, companyId },
            select: { quantity: true, price: true },
          });
          const drift = columnsDrift({
            order: {
              quantity: Number(existing.quantity ?? 0),
              sellingPrice: Number(existing.sellingPrice ?? 0),
              totalAmount: Number(existing.totalAmount ?? 0),
              discount: Number(existing.discountAmount ?? 0),
              shippingCost: Number(existing.shippingCost ?? 0),
              // The fee the courier table wrote, when one did: a second figure, read as `readOrderEditFacts` reads it.
              deliveryFee: existing.deliveryFee === null || existing.deliveryFee === undefined ? null : Number(existing.deliveryFee),
              priceIncludesDelivery: existing.priceIncludesDelivery === true,
            },
            rows,
            addOns: addOnRows,
            minorUnit: country.minorUnit,
            goods: sellingPrice !== undefined || quantity !== undefined || productId !== undefined,
          });
          // The direct door is told to send the lines; a request that met drift is told the drift, which is its reason.
          const refused = changesTheGoods && (!viaRequest || !drift) ? linesRequired() : drift;
          if (refused) {
            return NextResponse.json({ error: refused.error, errorAr: refused.error, code: refused.code }, { status: refused.status });
          }
        }
        /*
         * A discount that is the one the order already has changes nothing — and rewriting the lines for it would only be a
         * chance to disturb them. Only a CHANGED discount is spread again.
         */
        respreadDiscount =
          !changesTheGoods &&
          discountAmount !== undefined &&
          roundMinor(discountAmount, country.minorUnit) !== roundMinor(Number(existing.discountAmount ?? 0), country.minorUnit);
        if (respreadDiscount) {
          /*
           * THE STATEMENT WRITES THE MONEY, AND A DELIVERED LINE IS A RECORD (the owner's rule; the reviewer's finding).
           * A discount alone never went through the plan of the lines, so neither question was asked of it. The same two
           * facts the lines' own plan reads (`order-edit-facts.ts`): a courier statement claims the order, or its
           * settlement has moved; or a line has been delivered or sent back. Then the discount is refused, in words,
           * and nothing is written.
           */
          const claimed = await db.settlementMatch.count({
            where: { companyId, orderId: id, statementLineId: { not: null }, OR: claimingRowWhere() },
          });
          if (claimed > 0 || !SETTLEMENT_OPEN.includes(String(existing.settlementStatus))) {
            return NextResponse.json(
              { error: DISCOUNT_STATEMENT_LINKED_AR, errorAr: DISCOUNT_STATEMENT_LINKED_AR, code: 'DISCOUNT_STATEMENT_LINKED' },
              { status: 409 }
            );
          }
          const settled = await db.orderItem.findFirst({
            where: { orderId: id, OR: [{ deliveredQty: { not: null } }, { returnedQty: { not: null } }] },
            select: { id: true },
          });
          if (settled) {
            return NextResponse.json(
              { error: DISCOUNT_LINE_SETTLED_AR, errorAr: DISCOUNT_LINE_SETTLED_AR, code: 'DISCOUNT_LINE_SETTLED' },
              { status: 409 }
            );
          }
        }
        const nextQuantity = quantity ?? existing.quantity;
        // The quantity the stored total was priced for. Zero cannot be a
        // divisor, and an order with no quantity has no piece price to
        // recover, so its total carries over untouched.
        const pricedFor = Number(existing.quantity) || 0;
        const storedTotal = Number(existing.sellingPrice ?? 0);
        const lineTotal =
          sellingPrice ??
          (pricedFor > 0 ? (storedTotal / pricedFor) * nextQuantity : storedTotal);
        nextLines = [
          {
            productId: productId ?? existing.productId,
            quantity: nextQuantity,
            unitPrice: lineTotal,
          },
        ];
      }

      const nextDiscount = discountAmount ?? Number(existing.discountAmount ?? 0);
      // The packing table's edit never sets the fee; the one the order is collected with is the snapshot the shipment
      // wrote (`deliveryFee`, from the courier's table), or the order's own where there is none — the same source the
      // batching door totals it from.
      const nextShipping = prep
        ? Number(existing.deliveryFee ?? existing.shippingCost ?? 0)
        : shippingCost ?? Number(existing.shippingCost ?? 0);

      // ONE COD function — never a second formula. The one that used to live
      // here read `sellingPrice * quantity`, multiplying a price that is
      // already the line's total by the quantity again, and added the
      // delivery fee even on a store whose prices include it.
      // The add-ons the customer accepted stay part of what is collected.
      // Editing a line rebuilt the total from the lines alone, which quietly
      // dropped them — the same loss shipment creation had.
      /*
       * ── THE OFFER FOLLOWS THE LINES — ONLY WITH THE COMPANY'S SWITCH ON (F-10 · A-007, the owner's D-03 not yet answered) ──
       *
       * An edit of the lines saved counts and prices only: the order kept the offer it was taken on, its «السعر شامل التوصيل», its
       * gift total and its cost estimate, so a fee was added on top of an offer that includes delivery, or not added to one that
       * does not. With «تعديل السطور بيربط الطلب بالعرض الجديد» ON (`offer-follows-lines-switch.ts`, read fail-closed), a save of
       * the lines whose GOODS moved — the direct save and an approved request alike, never the packing table's pen — binds the
       * order to the offer its new lines are sold on (`order-offer-rebind.ts`: read from the figure, as the window reads it), and
       * when that offer MOVED re-derives «شامل التوصيل» by the rule of a manual order (an offer's yes, else the store's policy).
       * The total below is then `computeCod` with that promise — the same one function, no other arithmetic. The gift stays the
       * product's (the owner's rule of 21/10, P-01); the order's gift total and cost estimate follow the lines, as an approved
       * request already makes them. OFF — the default — reads nothing here but the switch, and writes what the door always wrote.
       */
      let nextIncludesDelivery = existing.priceIncludesDelivery === true;
      /**
       * The switch, read once for this save (fail-closed): the guard on an approved request's total below asks it too. An
       * approved request re-binds only when it carries its lines' SNAPSHOT — the one whose decider saw the re-bound total. A
       * shorthand request (`quantity`/`sellingPrice`, no snapshot) is written as it was approved, exactly as with the switch
       * OFF: nobody saw a re-bound total for it (BACKLOG AU-F10-7).
       */
      const followsLines = !!items && !prep && !(viaRequest && !approvedLines.snapshot) && (await offerFollowsLinesOn(db, companyId));
      if (followsLines) {
        // `orderId` alone, like the write's own reads below: the order was found in this company above (BACKLOG AU-F10-5).
        const storedRows = await db.orderItem.findMany({
          where: { orderId: id },
          orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
          select: { id: true, productId: true, quantity: true, freeQuantity: true, lineTotal: true, discountShare: true },
        });
        const storedBefore = storedLinesOf(storedRows, Number(existing.discountAmount ?? 0), country.minorUnit);
        const stored = storedBefore.map((l) => ({ productId: l.productId, quantity: l.quantity, total: l.beforeDiscount }));
        const next = nextLines.map((l) => ({ productId: l.productId, quantity: l.quantity, total: l.unitPrice }));
        const orderOfferId: string | null = existing.offerId ?? null;
        const orderStoreId: string = existing.storeId ?? storeId;
        let facts: RebindFacts;
        try {
          // The same reader every preview of a lines edit uses (`readOrderEditFacts`), so the total shown is the total written.
          facts = await readRebindFacts(db, {
            companyId,
            storeId: orderStoreId,
            productIds: [...stored, ...next].map((l) => l.productId),
            orderOfferId,
            minorUnit: country.minorUnit,
          });
        } catch {
          // The offers cannot be read: nothing honest can be said about which one the order is sold on — nothing is saved.
          return NextResponse.json({ error: OFFERS_UNREAD_AR, errorAr: OFFERS_UNREAD_AR, code: 'OFFERS_UNREAD' }, { status: 503 });
        }
        const plan = planRebind({
          stored,
          next,
          offersByProduct: facts.offersByProduct,
          minorUnit: country.minorUnit,
          orderOfferId,
          orderOffer: facts.orderOffer,
        });
        if (plan.goodsMoved) {
          const includesBefore = existing.priceIncludesDelivery === true;
          nextIncludesDelivery = promiseAfter(plan, facts.storeIncludes, includesBefore);
          rebind = {
            plan,
            gifts: lineApply ? lineApply.gifts : carryGiftsByProduct(storedRows, nextLines),
            storedRows,
            storedTotals: storedBefore.map((l) => l.beforeDiscount),
            includesBefore,
            includesAfter: nextIncludesDelivery,
            offerBefore: orderOfferId,
          };
        }
      }

      const acceptedAddOns = await db.orderAddOn.findMany({
        where: { orderId: id, companyId },
        select: { quantity: true, price: true },
      });
      const money = computeCod({
        lines: nextLines.map((l) => ({
          quantity: l.quantity,
          unitPrice: l.quantity > 0 ? l.unitPrice / l.quantity : l.unitPrice,
        })),
        discount: nextDiscount,
        deliveryFee: nextShipping,
        priceIncludesDelivery: nextIncludesDelivery,
        minorUnit: country.minorUnit,
        addOns: acceptedAddOns.map((a) => ({ quantity: a.quantity, unitPrice: Number(a.price) })),
      });

      if (nextDiscount > money.subtotal) {
        return NextResponse.json({ error: 'الخصم لا يمكن أن يتجاوز إجمالي قيمة الطلب' }, { status: 400 });
      }

      updateData.sellingPrice = money.subtotal;
      updateData.quantity = nextLines.reduce((sum, l) => sum + l.quantity, 0);
      updateData.discountAmount = money.discount;
      if (!prep) updateData.shippingCost = nextShipping;
      updateData.totalAmount = money.cod;
      // The order is named after its first line, as it is at intake. An approved request keeps the name it has while that
      // product is still among the lines: the first line is by (createdAt, id) and every line of a save shares one
      // createdAt, so "first" would otherwise move to another product at random each time the lines are written.
      const mainStays = !!lineApply && nextLines.some((l) => l.productId === existing.productId);
      updateData.productId = mainStays ? existing.productId : nextLines[0].productId;
      if (items) {
        updateData.productNameSnapshot = mainStays
          ? existing.productNameSnapshot
          : lineProducts.get(nextLines[0].productId)?.name ?? existing.productNameSnapshot;
      }
      lineMoney = money;

      /*
       * F-10, SWITCH ON: AN APPROVED REQUEST IS WRITTEN AT THE TOTAL ITS DECIDER SAW, OR NOT AT ALL. The plan asked it of the
       * preview; this asks it of the figure about to be written — a switch turned on between the raising and the approval would
       * otherwise store a total nobody approved.
       */
      if (followsLines && lineApply && totalMoved(approvedLines.snapshot, money.cod, country.minorUnit)) {
        const { error: changed, code: changedCode, status: changedStatus } = totalChanged();
        return NextResponse.json({ error: changed, errorAr: changed, code: changedCode }, { status: changedStatus });
      }

      if (rebind) {
        // The order's offer and its promise, only when the offer moved — and only the column that really changes.
        if (rebind.plan.offerMoved) {
          if (rebind.offerBefore !== rebind.plan.offerId) updateData.offerId = rebind.plan.offerId;
          if (rebind.includesAfter !== rebind.includesBefore) updateData.priceIncludesDelivery = rebind.includesAfter;
        }
        if (!lineApply) {
          /*
           * THE TWO WRITES OF AN APPROVED REQUEST, ON THE DIRECT SAVE TOO: the order's gift total is the sum of its lines' gifts (the
           * gifts carried by product, read here and checked again inside the write), and its cost estimate moves by the units that
           * moved — per product, since a direct save carries no line ids to pair — through the same `costAfterEdit`, at the same
           * figures (`unitCostsOf` / `fixedCostsOf`). A cost struck at nothing is left, and the timeline says so.
           */
          const giftTotal = rebind.gifts.reduce((sum, g) => sum + g, 0);
          if (giftTotal !== Number(existing.freeQuantity ?? 0)) updateData.freeQuantity = giftTotal;
          const planned = rebind;
          const unitsMoved = unitsMovedByProduct(
            planned.storedRows.map((r, i) => ({ productId: r.productId, quantity: r.quantity, freeQuantity: r.freeQuantity, total: planned.storedTotals[i] ?? 0 })),
            nextLines.map((l, i) => ({ productId: l.productId, quantity: l.quantity, freeQuantity: planned.gifts[i] ?? 0, total: l.unitPrice }))
          );
          if (unitsMoved.length > 0) {
            const costIds = costProductIds(unitsMoved);
            const costs = await unitCostsOf(db, companyId, costIds);
            const figures = await fixedCostsOf(db, companyId, costIds);
            const recost = costAfterEdit(
              Number(existing.estimatedCostOfGoods ?? 0),
              rebind.storedRows.reduce((sum, r) => sum + r.quantity + r.freeQuantity, 0),
              unitsMoved,
              (pid) => costs.get(pid) ?? 0,
              country.minorUnit,
              (pid) => figures.get(pid)
            );
            if (recost.cost !== Number(existing.estimatedCostOfGoods ?? 0)) updateData.estimatedCostOfGoods = recost.cost;
            costKept = recost.kept;
          }
        }
      }

      if (lineApply) {
        // The gift is real stock: the courier is told quantity + gift (`dispatch.ts`) and the shelf holds both, so the
        // order's own total of gifts follows the lines it is made of, in the SAME write.
        updateData.freeQuantity = lineApply.gifts.reduce((sum, g) => sum + g, 0);
        // What the goods cost us follows too — but only by the lines that MOVED, at what one unit of their products costs
        // today (`unitCostsOf`: the product's FIXED figure when an admin set one, else the average of its batches; the
        // figure was struck once, from that day's costs; a line nobody touched keeps its share of it, and a product with
        // neither a figure nor a batch left does not turn into free goods). Every unit that leaves the shelf counts, the
        // gift included. `fixedCostsOf` is asked only to tell a ZERO figure (a real answer: nothing goes on) from «nothing known».
        const costIds = costProductIds(lineApply.audit);
        const costs = await unitCostsOf(db, companyId, costIds);
        const figures = await fixedCostsOf(db, companyId, costIds);
        const recost = costAfterEdit(
          Number(existing.estimatedCostOfGoods ?? 0),
          lineApply.stored.reduce((sum, l) => sum + l.quantity + l.freeQuantity, 0),
          lineApply.audit,
          (pid) => costs.get(pid) ?? 0,
          country.minorUnit,
          (pid) => figures.get(pid)
        );
        updateData.estimatedCostOfGoods = recost.cost;
        // A cost struck at nothing has no per-unit figure to move; it is left, and the timeline says so.
        costKept = recost.kept;
      }
    }
    if (productId !== undefined && productId !== existing.productId) {
      const product = await db.product.findFirst({ where: { id: productId, companyId }, select: { id: true, name: true } });
      if (!product) {
        return NextResponse.json({ error: 'المنتج غير موجود في هذه الشركة' }, { status: 404 });
      }
      updateData.productId = productId;
      updateData.productNameSnapshot = product.name;
    }

    // Region edit — must belong to THIS order's country, so a Jordanian
    // order can never be pointed at a Syrian governorate.
    let regionName: string | undefined;
    if (regionId !== undefined) {
      if (regionId === null) {
        updateData.regionId = null;
      } else {
        const region = await db.region.findFirst({
          where: { id: regionId, countryId: existing.countryId, isActive: true },
          select: { id: true, name: true },
        });
        if (!region) {
          return NextResponse.json(
            { error: 'المحافظة غير موجودة في بلد هذا الطلب', code: 'REGION_NOT_IN_COUNTRY' },
            { status: 400 }
          );
        }
        updateData.regionId = region.id;
        regionName = region.name;
      }
    }

    /*
     * THE AREA (card v2, Part 5). An area belongs to its governorate: a request that moves the governorate and names no area clears the old one (it may not exist in the new
     * place), and a request that names one is checked against the governorate the order WILL have — Basha's list in Syria, the store's list in Jordan when it has one, free text
     * otherwise (`delivery-area.ts`). The reference is the list entry it came from, null for free text. Nothing here prices anything.
     */
    const regionMoved = regionId !== undefined && regionId !== existing.regionId;
    if (deliveryArea !== undefined && deliveryArea !== null && deliveryArea.trim() !== '') {
      const effectiveRegionId = regionId !== undefined ? regionId : existing.regionId;
      const effectiveRegionName = effectiveRegionId
        ? regionName ?? (await db.region.findUnique({ where: { id: effectiveRegionId }, select: { name: true } }))?.name ?? null
        : null;
      const countryRow = existing.countryId ? await db.country.findUnique({ where: { id: existing.countryId }, select: { code: true } }) : null;
      const checked = checkArea(
        {
          countryCode: countryRow?.code ?? '',
          governorate: effectiveRegionName,
          storeList: await areaListForStore(companyId, existing.storeId ?? storeId),
          used: [],
        },
        deliveryArea
      );
      if (!checked.ok) {
        return NextResponse.json({ error: checked.errorAr, errorAr: checked.errorAr, code: checked.code }, { status: 400 });
      }
      updateData.deliveryArea = checked.name;
      updateData.deliveryAreaRef = checked.ref;
    } else if (deliveryArea !== undefined || (regionMoved && existing.deliveryArea)) {
      updateData.deliveryArea = null;
      updateData.deliveryAreaRef = null;
    }

    // Customer information edit (name / phone / address) — applied to the linked Customer row
    const editingCustomer =
      customerName !== undefined || customerPhone !== undefined || customerAddress !== undefined ||
      customerAltPhone !== undefined || regionName !== undefined;
    // A corrected phone has to actually be a phone for this country —
    // otherwise "fixing" a wrong number just writes a different wrong one.
    if (customerPhone !== undefined && !isValidPhoneFor(country.code, customerPhone)) {
      return NextResponse.json(
        { error: phoneErrorFor(country.code), code: 'INVALID_PHONE', field: 'customerPhone' },
        { status: 400 }
      );
    }
    // The second number is optional, but a number that is there must be real.
    if (customerAltPhone && !isValidPhoneFor(country.code, customerAltPhone)) {
      return NextResponse.json(
        { error: phoneErrorFor(country.code), code: 'INVALID_PHONE', field: 'customerAltPhone' },
        { status: 400 }
      );
    }

    if (editingCustomer && customerPhone !== undefined) {
      const normalized = normalizePhoneNumber(customerPhone, country.code);
      const dupe = await db.customer.findFirst({
        where: { companyId, phone: { in: phoneKeys(normalized) }, id: { not: existing.customerId } },
        select: { id: true, fullName: true },
      });
      if (dupe) {
        // Another customer's NAME goes only to someone who may read customers; the packing table's pen alone does not.
        const mayNameThem = !prep || can(user, 'customers.view');
        return NextResponse.json(
          { error: mayNameThem ? `رقم الهاتف مستخدم بالفعل للعميل: ${dupe.fullName}` : 'رقم الهاتف مستخدم لعميل آخر', code: 'DUPLICATE_PHONE' },
          { status: 409 }
        );
      }
    }

    // What the customer's own row is given — built here so the question below asks it of the very write the transaction makes.
    const custData: any = {};
    if (editingCustomer) {
      if (customerName !== undefined) custData.fullName = customerName;
      if (customerAddress !== undefined) custData.address = customerAddress;
      // Keep the written city in step with the chosen governorate.
      if (regionName !== undefined) custData.city = regionName;
      if (customerPhone !== undefined) {
        custData.phone = normalizePhoneNumber(customerPhone, country.code);
        custData.rawPhone = customerPhone;
      }
      if (customerAltPhone !== undefined) {
        custData.altPhone = customerAltPhone?.trim() || null;
      }
    }

    /*
     * ── AN APPROVED REQUEST THAT CHANGES NOTHING IS NOT STAMPED «APPLIED» (30/10) ──
     *
     * The stamp (`appliedAt`, inside the write below, #120) says «this decision is now written on the order». A request whose
     * every value is what the order already holds — «quantity 10» on an order that already reads 10 — reached it with a
     * write of the very same figures, and the queue moved it to «مطبَّق» while nothing had changed (and on ORD-2026-0733 the
     * line it was about still said one). So the write is asked, as it is about to go, whether it moves any column of the
     * order or of the customer's row; if it moves none, nothing is written, nothing is stamped, and the answer says why.
     * A line the plan rewrites is a change by itself. Asked BEFORE the company is told to cancel a parcel for it.
     */
    if (viaRequest && !lineApply) {
      const moves = changedKeys(existing as unknown as Record<string, unknown>, updateData, country.minorUnit);
      let customerMoves = false;
      if (moves.length === 0 && Object.keys(custData).length > 0) {
        const held = await db.customer.findUnique({
          where: { id: existing.customerId },
          select: { fullName: true, address: true, city: true, phone: true, rawPhone: true, altPhone: true },
        });
        // A row that cannot be read is not shown to be unchanged.
        customerMoves = !held || changedKeys(held as Record<string, unknown>, custData, country.minorUnit).length > 0;
      }
      if (moves.length === 0 && !customerMoves) {
        const none = nothingToApply();
        return NextResponse.json({ error: none.error, errorAr: none.error, code: none.code }, { status: none.status });
      }
    }

    // Atomic versioned save — the gate: version must match or the write fails.
    // (Never trust client ownership fields: only operational fields are taken from the body.)
    // The write + side effects (stock deduction, customer counters) + logs are
    // one transaction so a lost race can never half-apply them.
    const previousSettlementStatus = existing.settlementStatus;
    /*
     * THE COMPANY IS ASKED LAST — after every refusal above — and OUTSIDE the transaction.
     * (See the comment at `letTheCompanyGo`.) Only a clear yes clears the barcode.
     */
    let courierLetGo: { courier: string | null; barcode: string } | null = null;
    /*
     * THE SHELF IS ASKED BEFORE THE COMPANY IS. A quantity the shelf cannot cover is refused here, before the courier is
     * told to cancel a parcel for an edit that cannot be saved. (The write below asks again, inside the transaction, for
     * the race; if THAT fails after the company has said yes, it is said out loud — see the catch below.)
     */
    if (prep && items && country.allowNegativeStock !== true) {
      const short: string[] = [];
      for (const line of items) {
        const free = await availableStock(db, companyId, line.productId, id);
        if (free < line.quantity) short.push(prep.names[line.productId] ?? line.productId);
      }
      if (short.length > 0) throw new PrepShortage(short);
    }
    // And the same for an approved request: asked again, fresh, per PRODUCT (the sum of its lines, its gifts and the
    // add-ons the customer accepted), before the company is told to cancel a parcel for an edit the shelf cannot carry.
    if (lineApply && letTheCompanyGo) {
      const blocked = await blockedByStock(db, {
        companyId,
        orderId: id,
        stored: lineApply.stored,
        next: nextForShelf,
        addOns: lineApply.addOns,
        names: lineApply.names,
        allowNegativeStock: lineApply.allowNegativeStock,
      });
      if (blocked.length > 0) throw new StockShort(blocked);
    }
    if (letTheCompanyGo) {
      const released = await releaseCourierParcel({
        companyId,
        deliveryProviderId: existing.deliveryProviderId ?? null,
        trackingNumber: row.trackingNumber ?? null,
        courierSendStartedAt: row.courierSendStartedAt ?? null,
      });
      if (!released.ok) {
        return NextResponse.json({ error: released.error, errorAr: released.error, code: released.code }, { status: released.status });
      }
      Object.assign(updateData, released.cleared);
      if (released.remote.kind === 'CANCELLED') courierLetGo = { courier: released.remote.courier, barcode: released.remote.barcode };
      // The waybill on the box says the old order: it is cleared, and printed again.
      if (row.labelPrintedAt) updateData.labelPrintedAt = null;
    }
    const waybillReset = letTheCompanyGo && !!row.labelPrintedAt;
    try {
    await db.$transaction(async (tx) => {
      const saved = await tx.order.updateMany({
        where: { id, version: expectedVersion },
        data: { ...updateData, version: { increment: 1 } },
      });
      if (saved.count !== 1) {
        // The company already said yes to the cancel: never silent about that.
        if (courierLetGo) {
          await db.orderActivity
            .create({
              data: {
                companyId, orderId: id, userId: user.id, action: 'COURIER_CANCELLED_ORDER_MOVED',
                metadata: JSON.stringify({ barcode: courierLetGo.barcode, courier: courierLetGo.courier, door: 'EDIT' }),
              },
            })
            .catch(() => undefined);
        }
        throw new Error('VERSION_CONFLICT: This order was updated by another user. Please refresh before saving.');
      }
      // The edit may clear the waybill (a courier let go) or change the shipping status: the counters follow in this commit (S26c-2) — before any line is rewritten below; one read outside SHADOW.
      await shadowShelf(tx, id);

      /*
       * THE REQUEST IS STAMPED APPLIED IN THIS WRITE, NOT AFTER IT.
       *
       * It was stamped after the commit and after the audit: a crash in between left an order edited and a request still
       * «approved, not applied», and applying it again found lines that were no longer the ones it named (LINES_STALE, with no
       * way out). Here the stamp and the edit stand or fall together. And "appliedAt: null" in the filter makes two people
       * pressing «طبّق» on one approval a race with one winner: the loser's whole write goes back (ALREADY_APPLIED).
       */
      if (viaRequest) {
        // …and only while it still says yes: a take-back («تراجع عن الموافقة», 4/11) that landed first rolls this back too.
        // A request its raiser approved on the spot said «waiting» until now; it says «طُبِّق مباشرةً» in this same write (A-019).
        const stamp = await tx.orderChangeRequest.updateMany({
          where: { id: viaRequest.id, status: 'APPROVED', appliedAt: null },
          data: { appliedAt: new Date(), appliedById: user.id, ...noteOnApply(viaRequest.decisionNote) },
        });
        if (stamp.count !== 1) throw new AppliedMeanwhile();
      }

      /*
       * ── A DISCOUNT ALONE IS WRITTEN ON THE LINES TOO (30/10) ──
       *
       * The owner: «الخصم على الطلب ما بتجاوب … لا تنسى الحساب والمخزون».
       *
       * A discount with no lines in the request — and that is the ONLY form a discount takes once an order is confirmed:
       * an approved request carries `discountAmount` and nothing else — rebuilt the order's total from ONE synthetic line
       * and wrote the order alone. The lines kept the shares they had, and creating the shipment prices the parcel from the
       * LINES (`codForOrder` sums `discountShare`), so the courier was told the old price, and a partial return refunded by
       * the old shares. MEASURED in `the-discount-answers.test.ts`: 0 → 10 approved left both shares at 0 and `codForOrder`
       * at 48.500 against the order's 38.500.
       *
       * So the shares are spread afresh, by the same `computeCod`, over what each line cost BEFORE the discount it has now
       * (`totalsBeforeDiscount`, the figure the screen opens its boxes on) — and each line is UPDATED IN PLACE, only its
       * `discountShare` and `lineTotal`. Never deleted and recreated: the units a line holds on the shelf, its gift and
       * who added it are the line's own, and a discount has no business with any of them.
       */
      if (respreadDiscount && !items && lineMoney) {
        const stored = await tx.orderItem.findMany({
          where: { orderId: id },
          orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
          select: { id: true, quantity: true, lineTotal: true, discountShare: true },
        });
        if (stored.length > 0) {
          const before = totalsBeforeDiscount(stored, Number(existing.discountAmount ?? 0), country.minorUnit);
          const spread = computeCod({
            lines: stored.map((row, i) => {
              const was = before[i] ?? 0;
              return { quantity: row.quantity, unitPrice: row.quantity > 0 ? was / row.quantity : was };
            }),
            discount: lineMoney.discount,
            minorUnit: country.minorUnit,
          });
          for (const [i, row] of stored.entries()) {
            await tx.orderItem.update({
              where: { id: row.id },
              data: {
                discountShare: spread.discountShares[i] ?? 0,
                lineTotal: spread.lineTotals[i] ?? 0,
                // The price BEFORE the discount, as the lines' own save writes it: `codForOrder` trusts `lineTotal + share`
                // only where it equals `quantity × unitPrice`, and an offer's line is written at the price before the offer.
                unitPrice: row.quantity > 0 ? (before[i] ?? 0) / row.quantity : (before[i] ?? 0),
              },
            });
          }
        }
      }

      // The lines themselves, only when an explicit set was sent. Replacing
      // them wholesale is what the screen does — a product removed from the
      // list is removed from the order — and it happens in this transaction
      // so the order's totals and its lines can never disagree.
      if (items && lineMoney) {
        /*
         * ── THE GIFT SURVIVES THE EDIT ──
         *
         * The owner, 21/10: «الهدية ما بتنحسب من المخزون». One half of
         * that was this rewrite.
         *
         * Replacing the lines wholesale is right — a product removed from
         * the screen is removed from the order — but the new rows were
         * built without `freeQuantity`, so the column was silently reset
         * to zero. An order that came from a landing page **with** a
         * gift, correctly recorded by `public-order.ts:152`, lost it the
         * first time anybody touched its lines. That is during
         * CONFIRMATION, which is to say: on its way to almost every
         * order that carried one.
         *
         * What it held is carried over by product. This door binds no
         * offer (its item schema has no `offerId`), so deriving the gift
         * afresh would be inventing one; keeping what the order already
         * had is the honest answer, and a line for a product that was not
         * on the order before starts at none.
         *
         * READ HERE, NOT OFF `existing`. That is the row `assertOrderAccess`
         * loaded — the order's own columns and no relations — so
         * `existing.items` was undefined, `.map` threw inside this
         * transaction, and every lines save since 21/10 rolled back as
         * «حدث خطأ داخلي», at every scope. The confirmation door met the same
         * row in its FAKE_ORDER branch and says so beside its customer read.
         * Inside the transaction and before the delete, so what is carried is
         * what the rows held at the moment they are replaced.
         *
         * ONE PRODUCT, ONE GIFT — HOWEVER MANY LINES CARRY IT. A Map built
         * straight from the rows let the LAST stored row of a product decide,
         * in whatever order the database returned them, and handed that
         * figure to every new line of the product: كريم 3+1 beside كريم 1+0
         * came back 0+0 or 1+1, and a second كريم added beside 3+1 got a gift
         * of its own. The cart keeps (product, offer) as a line's identity,
         * both doors accept a product twice, and «أضف منتجاً آخر» can pick one
         * already on the order — and the reservation, the picking list, the
         * waybill and the draw at delivery all read quantity + freeQuantity.
         * So the product's gifts are SUMMED, and the sum goes once, to its
         * first line in the set that was sent; its other lines start at none.
         */
        const storedLines = await tx.orderItem.findMany({
          where: { orderId: id },
          select: { id: true, productId: true, quantity: true, freeQuantity: true, addedById: true, addedStage: true, entryQuantity: true, raisedById: true, variantSummary: true, reservedQty: true },
        });
        // THE PRODUCT LOCKS OF THE WHOLE EDIT, UP FRONT, in key order (S26c; the owner agreed 11/12): this write may reserve twice (below, and again for a postponed order's
        // lines), and the counters written beside each reservation (`erp/shadow.ts`) must never meet a counter row between two product locks. The very locks the reserver takes
        // (re-entrant), taken once and first, only when a reservation will follow — the goods the order holds now and the goods it will hold.
        if (prep || (lineApply && lineApply.keepReserved.some((k) => k === null))) {
          await lockProductsStock(tx, companyId, [...new Set([...storedLines.map((s) => s.productId), ...nextLines.map((l) => l.productId)])]);
        }
        // The pieces of a product with variants, read before the rows go — carried below to a line that kept its units.
        const pieces = storedLines.some((s) => s.variantSummary) ? await piecesOfOrder(tx, id) : [];
        /*
         * AN APPROVED REQUEST WRITES THE LINES IT WAS MADE AGAINST — OR NOTHING.
         *
         * The plan was made from rows read before this write; a line added or changed since by a door that does not
         * move the order's version would otherwise be deleted here on the strength of a decision about other lines.
         * The rows are looked at once more, now, inside the write. And the gift is the one the request fixed, line by line,
         * not "carried by product": two lines of one product keep their own.
         */
        if (lineApply && !linesAreStill(storedLines, lineApply.stored)) throw new LinesChanged();
        const giftByProduct = new Map<string, number>();
        for (const it of storedLines) {
          giftByProduct.set(it.productId, (giftByProduct.get(it.productId) ?? 0) + it.freeQuantity);
        }
        const gifts = lineApply
          ? lineApply.gifts
          : nextLines.map((line) => {
              const gift = giftByProduct.get(line.productId) ?? 0;
              giftByProduct.delete(line.productId);
              return gift;
            });
        /*
         * F-10, SWITCH ON: the gift total and the cost estimate written on the order above were planned from the rows read before
         * this write. Rows that moved meanwhile (a door that does not move the version) would make them stale: nothing is saved.
         */
        if (rebind && !lineApply && (!linesAreStill(storedLines, rebind.storedRows) || rebind.gifts.some((g, i) => g !== gifts[i]))) {
          throw new Error('VERSION_CONFLICT: the lines moved under the edit');
        }
        // Who added a line, and at which stage, is a fact about the line's past (the cross-sell credit reads it): an
        // approved quantity does not make the person who applied it the one who added the goods.
        const addedBy = new Map(storedLines.map((s) => [s.id, s]));
        // THE COUNTERS, TOLD BEFORE THE LINES GO (S26c-3c): the rows below are deleted and written new, so what the old ones held is let go here, while they still exist (the counters name the line by its id), and what a kept
        // line holds is held again by the new row after it is written. An order that holds nothing, or a country that is OFF, pays nothing more than the one guarded read (none when nothing is held).
        const heldLines = storedLines.filter((l) => l.reservedQty > 0);
        const shadowed = heldLines.length > 0 ? await shadowOrderOf(tx, id) : null;
        if (shadowed) await shadowHold(tx, id, heldLines.map((l) => ({ kind: 'LINE' as const, id: l.id, delta: -l.reservedQty })), shadowed);
        // A direct save (no approved request) carries what a girl earned on a line (see `carryStamp`): the stored line of the same product, one for one.
        const unspent = [...storedLines];
        const takeStored = (productId: string) => {
          const at = unspent.findIndex((l) => l.productId === productId);
          return at < 0 ? undefined : unspent.splice(at, 1)[0];
        };
        await tx.orderItem.deleteMany({ where: { orderId: id } });
        await tx.orderItem.createMany({
          data: nextLines.map((line, i) => {
            const kept = lineApply ? addedBy.get(lineApply.lineIds[i]) : undefined;
            return {
              companyId,
              orderId: id,
              productId: line.productId,
              productName: lineProducts.get(line.productId)?.name ?? '',
              quantity: line.quantity,
              freeQuantity: gifts[i],
              unitPrice: line.quantity > 0 ? line.unitPrice / line.quantity : line.unitPrice,
              discountShare: lineMoney!.discountShares[i] ?? 0,
              lineTotal: lineMoney!.lineTotals[i] ?? 0,
              // A line whose units did not move keeps the stock it holds (a price alone must not cost it its reservation).
              ...(lineApply && lineApply.keepReserved[i] !== null ? { reservedQty: lineApply.keepReserved[i] as number } : {}),
              addedById: kept ? kept.addedById : user.id,
              addedStage: kept ? kept.addedStage : 'EDIT',
              // أب سيل: the quantity the line came with, and the girl who raised it above that (the one who ASKED, not the supervisor who approved) — line-upsell.ts.
              ...(lineApply
                ? stampLine(kept, { productId: line.productId, quantity: line.quantity }, viaRequest?.requestedById ?? user.id)
                : carryStamp(takeStored(line.productId), { productId: line.productId, quantity: line.quantity })),
            };
          }),
        });
        /*
         * THE PIECES FOLLOW THEIR LINE (product variants, the owner 2026-11-18). A line of a product with variants whose
         * units did not change keeps the size and colour of every piece; one whose units changed loses them, and the
         * order's history says the call must ask again. Before the reservation below, so the pieces are what it reads.
         */
        if (pieces.length > 0) await carryPieces(tx, { companyId, orderId: id, before: pieces });
        // …and the hold a kept line carries over to its new row (`keepReserved`) is held on the counters by that row (the pieces are written by now, which is what the counters read).
        // …but never while the old ones are still held (the release above may have been skipped: a lock timeout, a refusal): that would count the units twice.
        if (shadowed && !(await stillHeldOnCounter(tx, shadowed.companyId, id, heldLines.map((l) => l.id)))) {
          const carried = await tx.orderItem.findMany({ where: { orderId: id, reservedQty: { gt: 0 } }, select: { id: true, reservedQty: true } });
          await shadowHold(tx, id, carried.map((l) => ({ kind: 'LINE' as const, id: l.id, delta: l.reservedQty, before: 0 })), shadowed);
        }
        /*
         * THE SHELF FOLLOWS THE QUANTITY — the one reserver, not a second one.
         *
         * The rows above are new, so they hold nothing; `reserveOrderLines` takes what each line needs against what the
         * shelf has left (the add-ons the customer accepted keep theirs). A line the shelf cannot cover rolls the whole
         * write back — unless the country lets stock go negative, where the shortage is recorded and flagged as everywhere.
         */
        if (prep) {
          const held = await reserveOrderLines(tx, id, { allowNegativeStock: country.allowNegativeStock === true });
          if (country.allowNegativeStock !== true && held.shortages.length > 0) {
            throw new PrepShortage([...new Set(held.shortages.map((x) => x.productName))]);
          }
        }
        // (When no line's units moved — a price alone — nothing is reserved again and nothing is asked of the shelf.)
        if (lineApply && lineApply.keepReserved.some((k) => k === null)) {
          /*
           * EXCEPT ON A POSTPONED ORDER WHOSE GOODS THE HOLD GAVE BACK (RV635). «ما تحجز رصيد الا بعد ما اشيلو من التأجيل»:
           * the hold door released its units and takes them again when the hold is lifted, from the lines as they are THEN.
           * Reserving here took them back while it still sat postponed (ORD-1: 4 released, 4 → 5 approved, 5 reserved). The
           * lines change; the reservation waits for «أرجِعه». A packed parcel kept its goods through the hold, and is reserved
           * as before. The shelf is still asked just below: an edit it cannot cover is refused, held or not, as it was.
           */
          if (!holdReleasedItsStock(existing as never)) {
            await reserveOrderLines(tx, id, { allowNegativeStock: country.allowNegativeStock === true });
          }
          /*
           * AND THEN THE SHELF IS ASKED PER PRODUCT, not per line. `reserveOrderLines` tests each line on its own, so a product
           * on two lines of 3 and 4 against 5 on the shelf has both reserved and 7 promised. The stock is locked by now;
           * the sum of each product (its lines, its gifts, the add-ons) is held against the shelf, and a shortage bigger than
           * the one the order already had stops the whole write — the lines go back as they were, with their reservation.
           */
          const blocked = await blockedByStock(tx, {
            companyId,
            orderId: id,
            stored: lineApply.stored,
            next: nextForShelf,
            addOns: lineApply.addOns,
            names: lineApply.names,
            allowNegativeStock: lineApply.allowNegativeStock,
          });
          if (blocked.length > 0) throw new StockShort(blocked);
        }
      }

      // Customer information edit — same transaction as the order write (the row's new values were built above)
      if (editingCustomer && Object.keys(custData).length > 0) {
        // «رقم غلط — بانتظار التصحيح»: the save that changes the phone is the way back (entry-issue.ts). Asked BEFORE the row is written.
        await closeMarksAfterCorrection(tx, {
          companyId, orderId: id, userId: user.id, customerId: existing.customerId,
          next: { phone: custData.phone, fullName: custData.fullName, address: custData.address, city: custData.city },
        });
        await tx.customer.update({ where: { id: existing.customerId }, data: custData });
      }

      // Side effects (run on tx so they commit atomically with the write)
      if (status === 'CONFIRMED' && status !== previousStatus) {
        await tx.customer.update({
          where: { id: existing.customerId },
          data: { confirmedOrders: { increment: 1 } },
        });
      }

      if (status === 'DELIVERED' && status !== previousStatus) {
        // 1. Update customer delivered stats
        await tx.customer.update({
          where: { id: existing.customerId },
          data: {
            deliveredOrders: { increment: 1 },
            totalPurchaseValue: { increment: existing.totalAmount },
          },
        });

        /*
         * 2. THE GOODS LEAVE THE SHELF — AND THIS DOOR NO LONGER DOES THE
         *    ARITHMETIC ITSELF.
         *
         * What stood here was a hand-rolled deduction: find the OLDEST batch
         * with stock left, take `Math.min(existing.quantity,
         * activeBatch.quantityRemaining)` out of it, write one SALE line,
         * done. Five things were wrong with it, and the first is the one
         * that matters.
         *
         *   ONE BATCH. A ten-unit order against batches of 3 and 8 took 3
         *   and stopped. Seven units were handed to the customer and stayed
         *   on the books — no error raised, no second batch consulted, on
         *   hand reading 8 when it was 1. `drawDownStock` walks EVERY batch
         *   oldest-first and reports the shortfall it could not cover.
         *
         *   NO IDEMPOTENCY. The only thing stopping a second deduction was
         *   `status !== previousStatus` — and the legacy `status` column is
         *   NOT what the other delivery doors write. Measured on this
         *   database: 26 orders are DELIVERED or PARTIALLY_DELIVERED with
         *   their SALE already in the ledger, and all 26 still read
         *   `status: 'SHIPPED'`, because `partial-delivery.ts`, the
         *   statement sweep in `/api/finance/statements/[id]` and
         *   `/api/ops/tracking/write-off` each set `shippingStatus` and
         *   leave `status` alone. One PATCH of `status: 'DELIVERED'` on any
         *   of them passed the gate and took 52 units off the shelf a
         *   second time. `consumeOrderStock` asks the ledger —
         *   `alreadyMoved` — and returns `alreadyDone` touching nothing.
         *
         *   ONE PRODUCT. `existing.productId` is the legacy denormalised
         *   column; a two-line order deducted its first product and ignored
         *   the rest. `consumeOrderStock` loops `order.items`.
         *
         *   NO GIFTS. `existing.quantity` excludes `freeQuantity`, so a 3+1
         *   offer deducted 3 and left the gift on the shelf. Three such
         *   orders are on this database. The helper asks for
         *   `quantity + freeQuantity`, which is what `reservation.ts` HELD,
         *   so the hold and the draw finally agree.
         *
         *   A BALANCE THAT IS NOT THE BALANCE. `balanceAfter` was
         *   `activeBatch.quantityRemaining - deductQty` — ONE batch's
         *   remainder. With batches of 3 and 8 and an order for 2 it wrote
         *   1 while the product held 9. `onHandTotal` sums the batches.
         *
         * AND WHAT THE OLD BLOCK WROTE IS NOT LOST: `quantitySold` is
         * incremented by `drawDownStock` on every batch it draws from, the
         * SALE line still carries `storeId`, `referenceId` and
         * `createdById`, and the customer counters above are this door's own
         * and untouched. One field IS dropped — `batchId` on the movement —
         * because a draw across two batches has no single batch and naming
         * one would be a false record; every SALE row on this database
         * already carries none.
         *
         * The claim that the missing `companyId`/`storeId` on that query let
         * units come off another tenant's shelf was OVERSTATED, and is not
         * why this block is gone: `productId` is a unique uuid (0 duplicates
         * of 12), every product belongs to one store (1 distinct), and
         * batch-vs-product store and company diverge on 0 of 5 batches. The
         * query was tenant-scoped in effect, BY THE PRODUCT. It is now
         * scoped by declaration too, because the helper passes both.
         */
        await consumeOrderStock(tx, {
          orderId: id,
          companyId,
          // No stock rule is passed: a delivery is recorded whatever the shelf says, and a short one is
          // written as a review line (P0-13) — the same for every door, so none can disagree.
          userId: user.id,
        });
      }

      // A REJECTED or CANCELLED ending is not written here any more: it went
      // through `endOrder` above — the customer's count and the release of the
      // reservation live there, once, for every door.

      /*
       * NO YES, AND NO EDIT OF A YES, UNLESS EVERY PIECE HAS EVERY VARIANT DIMENSION CHOSEN (the owner, 2026-12-07).
       *
       * Asked of the order as this very write leaves it — the lines are final here, the pieces carried — and only when this
       * request makes the order confirmed or rewrites the lines of one that already is. A product without variants asks
       * nothing; a rejection rolls the whole write back.
       */
      const isConfirmedNow = updateData.confirmationStatus === 'CONFIRMED' || existing.confirmationStatus === 'CONFIRMED';
      const becomesConfirmedNow = updateData.confirmationStatus === 'CONFIRMED' && existing.confirmationStatus !== 'CONFIRMED';
      if (isConfirmedNow && (becomesConfirmedNow || (items && lineMoney))) {
        await assertVariantsChosen(tx, companyId, id);
      }

      // Status logs — one per changed category (mirrors the confirmation route)
      const newConfirmationStatus: string | undefined = updateData.confirmationStatus;
      const newShippingStatus: string | undefined = updateData.shippingStatus;
      const newSettlementStatus: string | undefined = updateData.settlementStatus;

      if (newConfirmationStatus !== undefined && newConfirmationStatus !== existing.confirmationStatus) {
        await tx.orderStatusLog.create({
          data: {
            companyId, orderId: id, statusType: 'CONFIRMATION',
            previousValue: existing.confirmationStatus, newValue: newConfirmationStatus,
            changedById: user.id, changedByRole: user.role,
            note: changingCombined ? `Combined status → ${status}` : null,
          },
        });
      }
      if (newShippingStatus !== undefined && newShippingStatus !== existing.shippingStatus) {
        await tx.orderStatusLog.create({
          data: {
            companyId, orderId: id, statusType: 'SHIPPING',
            previousValue: existing.shippingStatus, newValue: newShippingStatus,
            changedById: user.id, changedByRole: user.role,
            note: changingCombined ? `Combined status → ${status}` : null,
          },
        });
      }
      if (newSettlementStatus !== undefined && newSettlementStatus !== previousSettlementStatus) {
        await tx.orderStatusLog.create({
          data: {
            companyId, orderId: id, statusType: 'SETTLEMENT',
            previousValue: previousSettlementStatus, newValue: newSettlementStatus,
            changedById: user.id, changedByRole: user.role,
            note: changingCombined ? `Combined status → ${status}` : null,
          },
        });
      }

      // Record activity timeline
      if (status && status !== previousStatus) {
        await tx.orderActivity.create({
          data: {
            companyId,
            orderId: id,
            userId: user.id,
            action: 'STATUS_CHANGED',
            previousStatus,
            newStatus: status,
            metadata: JSON.stringify({
              updatedBy: user.name,
              role: user.role,
              trackingCode: trackingCode || null,
              ...(editReason ? { reason: editReason } : {}),
            }),
          },
        });
      }

      // Record activity for data edits (price/qty/discount/shipping/customer info)
      if (editingLine || editingCustomer) {
        const changedFields = [
          ...(sellingPrice !== undefined ? ['sellingPrice'] : []),
          ...(quantity !== undefined ? ['quantity'] : []),
          ...(discountAmount !== undefined ? ['discountAmount'] : []),
          ...(shippingCost !== undefined ? ['shippingCost'] : []),
          ...(productId !== undefined ? ['productId'] : []),
          ...(lineApply ? ['items'] : []),
          ...(customerName !== undefined ? ['customerName'] : []),
          ...(customerPhone !== undefined ? ['customerPhone'] : []),
          ...(customerAltPhone !== undefined ? ['customerAltPhone'] : []),
          ...(customerAddress !== undefined ? ['customerAddress'] : []),
        ];
        await tx.orderActivity.create({
          data: {
            companyId,
            orderId: id,
            userId: user.id,
            action: 'ORDER_UPDATED',
            metadata: JSON.stringify({
              updatedBy: user.name,
              role: user.role,
              fields: changedFields,
              ...(countPrices.length > 0 ? { countPrices } : {}),
              // The timeline is what the next person reads on the order
              // itself; the audit log is where nobody looks until it matters.
              ...(editReason ? { reason: editReason } : {}),
              // ONE entry for the whole edit of the lines, with what each line was and became — the goods and the money,
              // and nothing of the customer. The request that authorised it is named, so the two can be read together.
              ...(lineApply && viaRequest
                ? {
                    requestId: viaRequest.id,
                    lines: lineApply.audit,
                    totalBefore: lineApply.before.cod,
                    totalAfter: lineApply.after.cod,
                    ...(costKept ? { costNote: 'بقيت كما هي — التكلفة المخزَّنة غير معروفة' } : {}),
                  }
                : {}),
              // F-10, switch ON: the offer the order is now sold on and its delivery promise, when they moved — said on the order itself.
              ...(rebind && rebind.plan.offerMoved
                ? {
                    offerFollowsLines: {
                      offerFrom: rebind.offerBefore,
                      offerTo: rebind.plan.offerId,
                      deliveryIncludedFrom: rebind.includesBefore,
                      deliveryIncludedTo: rebind.includesAfter,
                    },
                  }
                : {}),
              ...(rebind && !lineApply && costKept ? { costNote: 'بقيت كما هي — التكلفة المخزَّنة غير معروفة' } : {}),
            }),
          },
        });
      }
      if (waybillReset) {
        // Said on the order itself: the waybill on the box no longer matches it, and a new one is to be printed.
        await tx.orderActivity.create({
          data: {
            companyId, orderId: id, userId: user.id, action: 'LABEL_STALE_REPRINT',
            metadata: JSON.stringify({
              fields: sealedFieldsIn(data as Record<string, unknown>),
              courierCancelled: courierLetGo !== null,
              requestId: viaRequest?.id ?? null,
            }),
          },
        });
      }
      if (prep) {
        // Said on the order itself, by name: who corrected it at the trolley, and what. Quantities only — no customer data here.
        await tx.orderActivity.create({
          data: {
            companyId, orderId: id, userId: user.id, action: 'PREP_EDITED_BEFORE_CLOSE',
            metadata: JSON.stringify({
              updatedBy: user.name,
              role: user.role,
              fields: prepTouched(data as Record<string, unknown>),
              batch: prep.batchNumber,
              quantities: prepQuantityChanges(prep.before, items ?? []),
              ...(editReason ? { reason: editReason } : {}),
            }),
          },
        });
      }
    });
    } catch (failed) {
      // The shelf ran short between the check and the write, AFTER the company had cancelled the parcel: the edit is not
      // saved and that is said on the order and to the person, never as «nothing was saved».
      if ((failed instanceof PrepShortage || failed instanceof LinesChanged || failed instanceof AppliedMeanwhile) && courierLetGo) {
        await db.orderActivity
          .create({
            data: {
              companyId, orderId: id, userId: user.id, action: 'COURIER_CANCELLED_EDIT_NOT_SAVED',
              metadata: JSON.stringify({ barcode: courierLetGo.barcode, courier: courierLetGo.courier, door: lineApply ? 'LINE_EDIT' : 'PREP_EDIT' }),
            },
          })
          .catch(() => undefined);
        /*
         * THE ROLLBACK GAVE THE ORDER BACK ITS DEAD BARCODE. The company has cancelled that parcel, but the rollback restored
         * `trackingNumber` and the send claim, and the dispatch door refuses an order that carries a barcode — so «أعد إرسال
         * الطرد» would be a sentence nobody could follow. They are cleared here, and ONLY if the order still carries the very
         * barcode the company cancelled: a newer one (somebody re-sent it meanwhile) is a live parcel and is left alone.
         */
        await db.order
          .updateMany({
            where: { id, trackingNumber: courierLetGo.barcode },
            data: { trackingNumber: null, courierSendStartedAt: null },
          })
          .catch(() => undefined);
        if (failed instanceof LinesChanged) throw new LinesChanged(true);
        if (failed instanceof AppliedMeanwhile) throw new AppliedMeanwhile(true);
        throw failed instanceof StockShort ? new StockShort(failed.names, true) : new PrepShortage(failed.names, true);
      }
      throw failed;
    }

    const updatedOrder = await db.order.findUnique({ where: { id } });

    await logAudit({
      companyId,
      userId: user.id,
      action: viaRequest ? 'ORDER_UPDATED_BY_CHANGE_REQUEST' : prep ? 'ORDER_UPDATED_IN_BATCH' : 'ORDER_UPDATED',
      entity: 'Order',
      entityId: id,
      previousData: existing,
      newData: viaRequest
        ? {
            ...updatedOrder,
            // Who carried it out is the audit's own userId; WHY is the
            // request's reason and the decision on it. An edit that passed
            // the seal must say what allowed it.
            changeRequest: { id: viaRequest.id, reason: viaRequest.reason, decision: appliedNoteOf(viaRequest.decisionNote) ?? viaRequest.decisionNote },
            // What the approved lines were and became, per line (the same entry the order's timeline carries).
            ...(lineApply ? { lineEdits: lineApply.audit, totalBefore: lineApply.before.cod, totalAfter: lineApply.after.cod } : {}),
            // …and in words, as the decider read it, for whoever opens the audit in a month and wants a sentence.
            ...(lineApply && approvedLines.edits.length > 0
              ? { lineSummary: describeLines({ edits: approvedLines.edits }, { minorUnit: country.minorUnit, names: Object.fromEntries(lineApply.names) }) }
              : {}),
          }
        // The packing table's pen: who, what, and the quantities before and after — the order row is the rest.
        : prep
          ? {
              ...updatedOrder,
              prepEdit: {
                by: user.name,
                fields: prepTouched(data as Record<string, unknown>),
                batch: prep.batchNumber,
                quantities: prepQuantityChanges(prep.before, items ?? []),
                ...(editReason ? { reason: editReason } : {}),
              },
            }
        // The other door into somebody else's order. The reason is demanded
        // above for exactly these edits, so it is here whenever it applies.
        : editReason
          ? { ...updatedOrder, editReason }
          : updatedOrder,
    });

    if (viaRequest) {
      // Stamped applied inside the write (above), once; reaching here means this press is the one that did it.
      const stamped = { count: 1 };

      /**
       * AND WHO TOLD THE COURIER, IF ANYBODY HAD TO.
       *
       * `courierNotified` is the only reason a sealed order accepted this
       * write, so it is recorded as a statement with a name on it rather
       * than as a flag. Somebody reading the order in a week has to be able
       * to see that the parcel on the van and the record here were
       * reconciled by a person, and which person.
       */
      if (stamped.count === 1 && courierTold) {
        await db.orderNote.create({
          data: {
            companyId,
            orderId: id,
            authorId: user.id,
            kind: 'internal',
            body: `أُبلغت شركة الشحن بالتعديل قبل تطبيقه — ${viaRequest.reason}`,
          },
        });
      }

      // AND THE PERSON WHO ASKED HEARS THAT IT IS DONE.
      //
      // «اعتُمد» and «كُتب على الطلب» are two different days for her: an
      // approval waits in «بانتظار التطبيق» until somebody carries it out,
      // and until then the order still says what it said. Telling her only
      // about the approval means she believes the customer's address changed
      // at the moment it did not.
      //
      // Inside the `stamped` guard, so a second concurrent apply — which
      // changes nothing — does not send a second message either.
      if (stamped.count === 1 && viaRequest.requestedById !== user.id) {
        notify({
          companyId,
          storeId: existing.storeId ?? storeId,
          audience: { userIds: [viaRequest.requestedById] },
          actorId: user.id,
          title: `طُبِّق تعديلك على ${existing.orderNumber}`,
          message: `${user.name ?? 'المشرف'} كتبه على الطلب: ${viaRequest.reason}`,
          type: 'SYSTEM_ALERT',
          link: `/orders?highlight=${existing.id}`,
        });
      }
    }

    // A confirmation outcome goes to this store's confirmation supervisors
    // and to the moderator who entered the order — their commission rides
    // on it. Not to whoever just pressed the button. After commit; never
    // throws.
    if (status && status !== previousStatus && (TERMINAL_STATUSES as readonly string[]).includes(status)) {
      notify({
        companyId,
        storeId: existing.storeId ?? storeId,
        // The moderator the order belonged to AND the one it belongs to now:
        // one edit can move the order and decide it, and the commission
        // follows the new owner while the old one saw it until a moment ago.
        audience: {
          permission: 'confirmation.supervise',
          userIds: [existing.moderatorId, updatedOrder?.moderatorId],
        },
        actorId: user.id,
        title: status === 'CONFIRMED' ? 'تأكيد طلب' : status === 'REJECTED' ? 'رفض طلب' : 'إلغاء طلب',
        message: `الطلب #${existing.orderNumber} أصبح بالحالة ${status} بواسطة ${user.name}.`,
        type: 'SYSTEM_ALERT',
        link: `/orders?highlight=${existing.id}`,
        // Told only if the order still opens for them — the old moderator too: a link that answers «غير موجود» tells nothing.
        orderId: existing.id,
      });
    }

    // The packing table's pen is answered with the few fields its screen needs — never the order row, which carries the
    // cost, the profit and the commission.
    if ((prep || viaRequest) && updatedOrder) {
      const { id: orderId, orderNumber, version, quantity: qty, sellingPrice: price, totalAmount, regionId: region } = updatedOrder;
      return NextResponse.json({ success: true, order: { id: orderId, orderNumber, version, quantity: qty, sellingPrice: price, totalAmount, regionId: region } });
    }
    return NextResponse.json({ success: true, order: updatedOrder });
  } catch (error: any) {
    if (error instanceof VariantRequiredRefusal) return NextResponse.json(variantRequiredBody(error.sentence), { status: 409 });
    if (error instanceof PrepShortage) {
      const message = prepShortAr(error.names, error.courierCancelled);
      return NextResponse.json({ error: message, errorAr: message, code: error.code }, { status: 409 });
    }
    if (error instanceof AppliedMeanwhile) {
      const message = error.courierCancelled
        ? `أُلغي الطرد عند شركة الشحن ولم يُحفظ التعديل: ${APPLIED_AR}. أعد إرسال الطرد للشركة.`
        : APPLIED_AR;
      return NextResponse.json({ error: message, errorAr: message, code: 'ALREADY_APPLIED' }, { status: 409 });
    }
    if (error instanceof LinesChanged) {
      const stale = linesStale();
      const message = error.courierCancelled
        ? `أُلغي الطرد عند شركة الشحن ولم يُحفظ التعديل: ${stale.error} أعد إرسال الطرد للشركة.`
        : stale.error;
      return NextResponse.json({ error: message, errorAr: message, code: stale.code }, { status: stale.status });
    }
    /*
     * F-10, switch ON: the offer the lines were re-bound to was deleted between the read and the write (a foreign-key refusal on
     * the order's `offerId`). Nothing was written — the transaction went back — and the person is told to look again.
     */
    const offerKeyGone =
      error?.code === 'P2003' && /offer/i.test(String(error?.meta?.field_name ?? error?.meta?.constraint ?? error?.message ?? ''));
    // Re-raise version conflicts in their legacy response shape
    if (offerKeyGone || error?.message?.startsWith('VERSION_CONFLICT')) {
      return NextResponse.json(
        {
          error: 'This order was updated by another user. Please refresh before saving.',
          errorAr: 'تم تعديل هذا الطلب بواسطة مستخدم آخر. يرجى تحديث الصفحة قبل الحفظ.',
          code: 'VERSION_CONFLICT',
        },
        { status: 409 }
      );
    }
    const { body, status } = apiError(error);
    return NextResponse.json(body, { status });
  }
}
