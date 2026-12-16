import { NextResponse } from 'next/server';
import { z } from 'zod';
import { db } from '@/lib/db';
import { requireContext } from '@/lib/geo-context';
import { can, requirePermission } from '@/lib/authorization';
import { redactCustomerForWarehouse } from '@/lib/operations';
import { apiErrorResponse } from '@/lib/api-error';
import { zodMessage } from '@/lib/zod-message';
import {
  completionOf, doorUnits, expectedBackTotal, extraAction, needsExtraAction, settledLines,
} from '@/lib/partial-delivery';
import { noteCustomersHandedOut } from '@/lib/pii-alert';
import { readLimit, readPage } from '@/lib/numeric-input';
import { readOrderPage } from '@/lib/paged-read';
import { PENDING_ORDER_BY, RECEIVED_ORDER_BY, daysWaitedOf, returnsFilters, sinceOf, viewScope } from '@/lib/returns-filters';
import { returnsFacts } from '@/lib/returns-list';
import { receiveReturn } from '@/lib/return-receipt';
import { sourceWarehouseNames, withSourceWarehouseName } from '@/lib/order-source-warehouse';
import { reachesWarehouse } from '@/lib/warehouses';
import { returnsWarehouseFilter } from '@/lib/returns-warehouse-filter';
import { productsWhere } from '@/lib/order-filters';
import { announceDeskMoves, deskAnnounceMode, type DeskMove } from '@/lib/apps/desk-announce';

/**
 * Return receiving.
 *
 *   GET  /api/ops/returns?q=          returns announced but not yet received
 *   POST /api/ops/returns             record one physical receipt
 *
 * Nothing re-enters stock before the count-and-inspect acknowledgement: the
 * acknowledgement is required by the schema, and the stock movement is
 * written in the same transaction as the receipt. Missing units are computed
 * (expected - received - damaged), never typed by the receiver.
 *
 * THIS DESK SETTLES ONE HALF OF A PARTIAL DELIVERY — «مرة بيتمم للمستلم
 * ومرة للطلب الراجع». The other half is the money the customer paid at the
 * door, and it arrives with the courier's statement. Both endpoints report
 * `completion` so that nobody reads a half-settled order as a finished one:
 * the rule is `completionOf` in lib/partial-delivery.ts, and the screen reads
 * the same function.
 */

const receiveSchema = z.object({
  orderId: z.string().uuid(),
  receivedQty: z.number().int().min(0).max(10_000),
  damagedQty: z.number().int().min(0).max(10_000).default(0),
  /** Must be true: the receiver states they counted and inspected the goods. */
  countedAndInspected: z.literal(true, { message: 'يلزم إقرار العد والفحص قبل الاستلام' }),
  chargeCourierFee: z.boolean().default(false),
  note: z.string().trim().max(500).optional(),
  /**
   * The warehouse that received the parcel (the warehouse plan, W2b). Read only for a store placed in warehouses; absent
   * there = the warehouse the order left from. `.catch` because the old schema stripped any such field: a body the old
   * door accepted is never refused for it.
   */
  warehouseId: z.string().max(64).optional().nullable().catch(undefined),
  /**
   * 7/12 («تصحيح الألوان والمرتجع بالقطعة»): the piece-by-piece inspection — per line, the REAL combination and the state of each
   * piece that came back. Read only for an order with a line whose product has the switch ON. `.catch` so a malformed list is
   * answered by the receipt itself (`PIECES_REQUIRED`, a word), never by a schema error for a body the old door took.
   */
  pieces: z
    .array(
      z.object({
        orderItemId: z.string().max(64),
        pieces: z.array(z.object({ variantId: z.string().max(64), state: z.enum(['SOUND', 'DAMAGED', 'MISSING']) })).max(200),
      })
    )
    .max(50)
    .optional()
    .catch(undefined),
});

/**
 * READ IN PAGES, ONE VIEW AT A TIME, WITH WHAT THE CLERK CHOSE.
 *
 * «المرتجعات — صفحات + فلاتر + بحث». The pages were already here (#42); the choices were not.
 *
 *   ?view=pending|received       the parcels waiting to be counted in (default) · the ones that were
 *   ?status=<state>              RETURN_REQUESTED · RETURNED · FAILED_DELIVERY · PARTIALLY_DELIVERED   (pending only)
 *   ?courier=<id>|none           which delivery company carried it, or none
 *   ?age=fresh|few|week|old      how long since the courier last spoke of it                          (pending only)
 *   ?barcode=none                only the parcels with NO barcode (13/11: «وضيف للفلتر بلا باركود»)    (either view)
 *   ?warehouse=<id>|none         the warehouse the parcel left from, or none — a PLACED store only (F10, 25/11)        (either view)
 *   ?products=<id>,<id>          the parcels whose order has one of these products, as its head or on any line (16/12)     (either view)
 *   ?q=                          order number, reference, waybill, the customer's name — and phone, for whoever may read phones
 *   ?page= ?limit=               25 a page, 100 at most
 *
 * An unknown value is a 400 in Arabic, never a quiet «everything». The scope (company, store, the view) is spread at
 * the top of the question and what was chosen is ANDed onto it, so no choice can widen what the person is allowed to
 * see; the count and the rows are asked of that same `where`.
 */
export async function GET(req: Request) {
  try {
    const { user, companyId, storeId } = await requireContext();
    await requirePermission('ops.returns');
    const maySeeContact = can(user, 'customers.view');

    const searchParams = new URL(req.url).searchParams;
    const now = new Date();

    const parsed = returnsFilters(searchParams, { now, maySeeContact, companyId });
    if (!parsed.ok) return NextResponse.json({ error: parsed.error, errorAr: parsed.errorAr }, { status: 400 });

    /*
     * F10 (25/11) «من أي مخزن طلع المرتجع»: `?warehouse=` — a PLACED store only (`returns-warehouse-filter.ts`). Absent, it
     * asks nothing; for a store that is not placed it is not read. A warehouse this person does not reach is refused.
     */
    const place = await returnsWarehouseFilter(searchParams, { user, companyId, storeId });
    if (!place.ok) return NextResponse.json(place.body, { status: 400 });
    // ANDed with the other choices, like them — so the count and the rows ask it too.
    if (place.clause) parsed.clauses.push(place.clause);
    /*
     * «المنتج» (16/12): `?products=` is already one of the list's clauses (`returnsFilters`). The numbers beside the options
     * and the tabs follow it like they follow the warehouse — they count the parcels the desk is looking at.
     */
    const ofProducts = productsWhere(parsed.applied.products ?? [], companyId);
    const narrow = place.clause && ofProducts ? { AND: [place.clause, ofProducts] } : (place.clause ?? ofProducts);

    const scope = { companyId, storeId };
    // The scope stays at the TOP of the question — spread, never nested — and what was chosen is ANDed onto it.
    const where = { ...viewScope(parsed.view, scope), AND: parsed.clauses };
    const limit = readLimit(searchParams, 25, 100);
    const pending = parsed.view === 'pending';

    /*
     * Clamped to the last page that exists. Asking for page 9 of 3 is what a bookmark becomes after the queue is
     * worked down, and an empty screen reads as «there are no returns» — which is a lie about the three on page 3.
     */
    const [list, facts] = await Promise.all([
      readOrderPage<Record<string, any>>(db, {
        where,
        orderBy: pending ? PENDING_ORDER_BY : RECEIVED_ORDER_BY,
        page: readPage(searchParams),
        limit,
        select: {
          id: true, orderNumber: true, merchantRef: true, trackingNumber: true,
          shippingStatus: true, settlementStatus: true, returnReason: true, returnedAt: true,
          // The other three places a parcel's moment can live — read to say how long it has waited, not sent on.
          failedAt: true, deliveredAt: true, updatedAt: true,
          regionId: true, deliveryProviderId: true,
          // «طلع من مخزن كذا» (W4d): read to find the name — the desk's default receiver, shown only — never sent on.
          sourceWarehouseId: true,
          customer: { select: { fullName: true, phone: true } },
          region: { select: { id: true, name: true } },
          deliveryProvider: { select: { id: true, name: true } },
          items: { select: { id: true, productName: true, quantity: true, freeQuantity: true, deliveredQty: true, productId: true } },
          // Pending: the add-ons in the same box, counted by the desk. Received: the record of the count.
          ...(pending
            ? { addOns: { select: { id: true, productId: true, productName: true, quantity: true } } }
            : {
                returnReceipt: {
                  select: {
                    expectedQty: true, receivedQty: true, damagedQty: true, missingQty: true,
                    courierFeeCharged: true, inspectedById: true, inspectedAt: true, note: true,
                  },
                },
              }),
        },
      }),
      // The tabs and the numbers beside the options follow the warehouse: they count the parcels the desk is looking at.
      returnsFacts(db, { scope, view: parsed.view, now, ...(narrow ? { narrow } : {}) }),
    ]);
    const orders = list.rows;

    // Contact details left the building; the tally is the person's, not
    // this screen's. See noteCustomersHandedOut.
    await noteCustomersHandedOut({ companyId, storeId, user, where: 'قائمة المرتجعات', rows: orders });

    /** Who counted each parcel in — the names of the page's inspectors, in one read. */
    const inspectorIds = pending
      ? []
      : [...new Set(orders.map((o) => o.returnReceipt?.inspectedById as string | undefined).filter((id): id is string => !!id))];
    // The warehouses the page's parcels left from, in one read — none at all when no parcel has one (an unplaced store).
    const places = await sourceWarehouseNames(db, companyId, orders.map((o) => o.sourceWarehouseId as string | null | undefined));
    const inspectors = new Map(
      (inspectorIds.length > 0
        ? await db.user.findMany({ where: { id: { in: inspectorIds }, companyId }, select: { id: true, name: true } })
        : []
      ).map((u) => [u.id, u.name])
    );

    return NextResponse.json({
      count: orders.length,
      /*
       * The page, beside the rows. `count` is what is ON this page and
       * `pagination.total` is how many there are — two different facts
       * that a single number was being asked to carry.
       */
      pagination: { total: list.total, page: list.page, limit: list.limit, totalPages: list.totalPages },
      facts,
      applied: place.warehouse ? { ...parsed.applied, warehouse: place.warehouse } : parsed.applied,
      // The fee tick-box's own key (PR-8), so the screen draws no box the door would refuse.
      mayChargeFee: can(user, 'ops.return_fee'),
      // «استلام الكل»'s own key — granted to nobody; the owner's full access holds it. No key, no button.
      mayReceiveAll: can(user, 'ops.returns_receive_all'),
      // F-19 · A-051: the moment this list was read (the server's clock, taken before the reads) — «استلام الكل» sends it back, and
      // the walk then receives only what was in the list at that moment. Asked for by the screen (`?moment=1`), so every other
      // caller reads the body it always read; the pending view only: the record has nothing to receive.
      ...(pending && searchParams.get('moment') === '1' ? { countedAt: now.toISOString() } : {}),
      // `items` and `addOns` are deliberately NOT spread out below: `lines` is the same
      // fact in the shape the desk needs, and shipping both invites the
      // screen to reach for the raw one again.
      orders: orders.map(({ items, addOns, returnReceipt, failedAt, deliveredAt, updatedAt, ...whole }) => {
        // The id leaves; the name joins only when the parcel has a source warehouse (W4d).
        const o = withSourceWarehouseName(whole, places);
        const customer = redactCustomerForWarehouse(o.customer, maySeeContact);
        if (!pending) {
          // A record: what was counted, by whom and when. No lines, no extra action — nothing here can be received again.
          return {
            ...o,
            customer,
            receipt: returnReceipt
              ? { ...returnReceipt, inspectedBy: inspectors.get(returnReceipt.inspectedById) ?? null }
              : null,
          };
        }
        const extra = addOns ?? [];
        const units = doorUnits(items, extra);
        // Every row in this list is a return that has NOT been received yet,
        // so the goods half is open by construction.
        const completion = completionOf({
          deliveredUnits: units.delivered,
          refusedUnits: units.refused,
          settlementStatus: o.settlementStatus,
          hasReturnReceipt: false,
        });
        return {
          ...o,
          customer,
          expectedQty: expectedBackTotal(items, extra),
          /** Whole days since the courier last spoke of it — the number the age filter's piles are cut from. */
          daysWaited: daysWaitedOf(sinceOf({ returnedAt: o.returnedAt, failedAt, deliveredAt, updatedAt }), now),
          /**
           * WHICH PRODUCT, AND HOW MANY OF IT, IS COMING BACK.
           *
           * The clerk holds the parcel while reading this. The list used to
           * print every line at its full shipped quantity — «ماء الكمأ × 3»
           * for an order where the customer kept two — so the list and the
           * total in the next column said different things about the same
           * parcel, and the list was the one a person believes.
           */
          lines: settledLines(items, extra),
          completion,
          /**
           * THE EXTRA ACTION, DECIDED HERE AND WORDED HERE.
           *
           * The dialog renders what this says rather than deciding for
           * itself, the same way the collect dialog adds up the server's
           * `expectedCollection` instead of re-deriving it. Two copies of one
           * rule is how the list and the total came to disagree in the first
           * place.
           */
          action: needsExtraAction(items) ? extraAction(completion, 'GOODS') : null,
        };
      }),
    });
  } catch (error) {
    return apiErrorResponse(error);
  }
}

export async function POST(req: Request) {
  try {
    const { user, companyId, storeId, country } = await requireContext();
    await requirePermission('ops.returns');

    const parsed = receiveSchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) {
      return NextResponse.json({ error: zodMessage(parsed.error) }, { status: 400 });
    }
    const input = parsed.data;

    /*
     * CHARGING THE COURIER A RETURN FEE IS ITS OWN BOX (`ops.return_fee`, PR-8).
     *
     * Receiving a return is the desk's job and stays on `ops.returns`; putting a fee on the courier is a money decision
     * that rode on it. The migration gave the box to everybody who held `ops.returns`, so nobody lost the checkbox. A
     * receiver without it can still receive the return — she just cannot tick the fee — so the refusal is on the fee and
     * nothing else is held back. Asked before the order is even read: nothing is written for a refused request.
     */
    if (input.chargeCourierFee && !can(user, 'ops.return_fee')) {
      return NextResponse.json(
        { error: 'احتساب أجرة الإرجاع على الشركة ليس من صلاحيّاتك — استلم المرتجع بدونه.', errorAr: 'احتساب أجرة الإرجاع على الشركة ليس من صلاحيّاتك — استلم المرتجع بدونه.', code: 'RETURN_FEE_FORBIDDEN' },
        { status: 403 }
      );
    }

    /*
     * THE RECEIPT ITSELF IS ONE FUNCTION (`receiveReturn`, lib/return-receipt.ts): the checks, the transaction — the
     * receipt, the shelf, the reservation, the order's state, the commission reversed, the note — and the audit row.
     * «استلام الكل» calls the same function per parcel, so the two doors cannot drift apart. A refusal comes back with the
     * exact body and status this door has always answered.
     */
    // F-20 — «تسليم ومرتجع المكاتب: مين بيسمع؟», read once for the press (`apps/desk-announce.ts`).
    const announceMode = await deskAnnounceMode(db, companyId);
    const moves: DeskMove[] = [];
    const result = await receiveReturn(
      { user, companyId, storeId, minorUnit: country.minorUnit, mayUse: (w) => reachesWarehouse(user, companyId, w) },
      {
        orderId: input.orderId,
        receivedQty: input.receivedQty,
        damagedQty: input.damagedQty,
        chargeCourierFee: input.chargeCourierFee,
        note: input.note,
        ...(input.warehouseId ? { warehouseId: input.warehouseId } : {}),
        ...(input.pieces ? { pieces: input.pieces } : {}),
      },
      announceMode !== 'OFF' ? { announce: { mode: announceMode, moved: (m: DeskMove) => moves.push(m) } } : undefined
    );
    if (!result.ok) return NextResponse.json(result.body, { status: result.status });
    // F-20 — after the commit, by the order window's own announcer. OFF: returns at once, reads nothing.
    await announceDeskMoves(companyId, announceMode, moves);
    const { receipt, missingQty, courierFeeAmount, completion, pieces, heldOpen } = result;
    // `pieces` only when the inspection ran — the answer for any other order is the one it always was.
    return NextResponse.json({ receipt, missingQty, courierFeeAmount, completion, ...(pieces ? { pieces } : {}), ...(heldOpen ? { heldOpen: true } : {}) }, { status: 201 });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
