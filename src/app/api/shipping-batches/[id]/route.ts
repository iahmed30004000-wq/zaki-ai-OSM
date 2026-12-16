import { shadowShelfAll } from '@/lib/erp/shadow-shelf';
import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { requireContext } from '@/lib/geo-context';
import { noteCustomersHandedOut } from '@/lib/pii-alert';

import { logAudit } from '@/lib/audit';
import { authorize, can } from '@/lib/authorization';
import { apiErrorResponse } from '@/lib/api-error';
import { redactCustomerForWarehouse } from '@/lib/operations';
import { totalsBeforeDiscount } from '@/lib/money';
import { BATCH_STATUSES, COURIER_NOT_HERE_AR, EMPTY_BATCH_AR, WITH_THE_COURIER, checkStep, countChangedMessage, pendingChangesMessage, unsentMessage, type BatchStatus } from '@/lib/batch-steps';
import { COURIER_KIND_SELECT } from '@/lib/waybill';
import { isAutomated } from '@/lib/couriers';
import { emitAppEvent } from '@/lib/apps/events';
import { orderSearchOr } from '@/lib/order-filters';

/** The batch was moved by someone else between the read and the write. */
class BatchMoved extends Error {}
/** The press found nothing to hand over: an empty trolley is not a handover. */
class EmptyBatch extends Error {}
/** A parcel changed between the list of members and the stamp — the whole press stops. */
class MembersMoved extends Error {}
/** A courier connected by API, and parcels of the batch that were never sent to it (no courier barcode). */
class UnsentParcels extends Error {
  constructor(readonly orderNumbers: string[]) {
    super('BATCH_UNSENT');
  }
}
/** Parcels with a cancel or a postponement still unanswered. */
class PendingChanges extends Error {
  constructor(readonly orderNumbers: string[]) {
    super('PENDING_CHANGES');
  }
}
/** F-19 · A-048: the trolley holds another number of parcels than the one she counted. */
class CountChanged extends Error {
  constructor(readonly expected: number, readonly found: number) {
    super('BATCH_COUNT_CHANGED');
  }
}

/**
 * PATCH /api/shipping-batches/[id] — update status/notes (company-scoped)
 * Body: { status?: 'READY'|'SHIPPED'|'CLOSED', notes?, acknowledgeUnsent?, expectedCount? }
 *
 * Marking a batch SHIPPED also stamps shippedAt on all its orders that are
 * still in READY_FOR_PICKUP (server timestamps only).
 *
 * F-19 · A-048: `expectedCount` is the number of parcels on the trolley she counted (the card's «N طلب»). The server counts the
 * trolley again INSIDE the transaction, after the batch row is won, and a different number refuses the press (409
 * BATCH_COUNT_CHANGED with both numbers) with nothing written. Absent, the press is the one it always was (scripts, the phone app).
 * The answer carries `handedOver`: how many parcels this press stamped «مشحون».
 *
 * F-19 · A-053: `deliveryProviderId` is no longer written here — a trolley's courier changes through the transfer door. A body
 * that names ANOTHER courier is refused (400 BATCH_COURIER_NOT_HERE); the trolley's own courier sent back is no change.
 */
/**
 * GET /api/shipping-batches/[id] — one batch with the orders it holds.
 *
 * The keys of the batches screen, which is the only thing that reads it —
 * and it reads only the order numbers and barcodes, to check parcels
 * against. `orders.view` used to be enough, with its scope ignored, and the
 * answer carried every customer's name and phone. The phone now goes only
 * with the address-book key, as on the labels and returns screens.
 */
/** A search is a reference, a name or a phone; anything longer is not one, and is cut rather than sent as a query. */
const MAX_SEARCH = 100;

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { user, companyId, storeId, country } = await requireContext();
    const { id } = await params;
    // `ops.batches` (PR-8): the packing key OR the tracking key before. The migration gave the box to both sets of holders.
    if (!can(user, 'ops.batches')) {
      return NextResponse.json({ error: 'دفعات الشحن ليست من صلاحيّاتك.', errorAr: 'دفعات الشحن ليست من صلاحيّاتك.' }, { status: 403 });
    }
    const maySeeCustomers = can(user, 'customers.view');
    // The SAME question the order's door asks (`authorize`, with the scope), not the key alone: a key held with a scope the door
    // refuses would otherwise draw a button that fails and show a phone nobody may correct.
    const mayEdit = can(user, 'ops.edit_in_batch') && authorize(user, 'ops.edit_in_batch', { companyId, storeId }).allowed;

    const batch = await db.shippingBatch.findFirst({
      where: { id, companyId, ...(storeId ? { storeId } : {}) },
      include: {
        provider: { select: { id: true, name: true, code: true, kind: true } },
        creator: { select: { id: true, name: true } },
        orders: {
          select: {
            id: true, orderNumber: true, merchantRef: true, totalAmount: true,
            trackingNumber: true, shippingStatus: true,
            // What the trolley screen shows beside each parcel, and what its edit form opens on (30/10).
            version: true, currency: true, confirmationStatus: true, regionId: true, discountAmount: true,
            customer: { select: { fullName: true, phone: true, altPhone: true, address: true, city: true } },
            region: { select: { id: true, name: true } },
            items: {
              select: { productId: true, productName: true, quantity: true, freeQuantity: true, lineTotal: true, discountShare: true, variantSummary: true },
              orderBy: { id: 'asc' },
            },
          },
          orderBy: { createdAt: 'asc' },
        },
      },
    });
    if (!batch) return NextResponse.json({ error: 'الدفعة غير موجودة' }, { status: 404 });

    // The packing table's pen (30/10): whoever may correct a name, a phone or an address on an OPEN trolley has to be shown
    // them. A closed trolley is history, and its contact details go only with the customers key as before.
    const maySeeContact = maySeeCustomers || (mayEdit && batch.status === 'READY');

    /*
     * «صندوق بحث داخل الباتش» (the owner, 3/11): `?q=` narrows the parcels to the ones that match — an order number, our
     * reference, the courier's barcode, a name, or a phone. The question is the orders list's own (`orderSearchOr`), asked
     * of THIS batch inside the session's company and store, so it finds here what it finds there and nothing of another
     * trolley. The phone is matched only for whoever is shown the phone: a box that finds a parcel by a number the row then
     * hides would still say whose number it is.
     */
    const search = new URL(req.url).searchParams.get('q')?.trim().slice(0, MAX_SEARCH) ?? '';
    const total = batch.orders.length;
    let members = batch.orders;
    if (search) {
      const found = await db.order.findMany({
        where: {
          shippingBatchId: batch.id,
          companyId,
          ...(storeId ? { storeId } : {}),
          AND: [{ OR: orderSearchOr(search, { withPhone: maySeeContact }) }],
        },
        select: { id: true },
      });
      const ids = new Set(found.map((o) => o.id));
      members = batch.orders.filter((o) => ids.has(o.id));
    }

    // What the response will actually carry: without the address-book key the
    // phone is gone from every parcel.
    // (`altPhone` is a number too: it goes where the first one goes.)
    const orders = members.map(({ discountAmount, items: lines, ...o }) => {
      const customer = redactCustomerForWarehouse(o.customer, maySeeContact);
      // Each line's total BEFORE the order's discount — the figure the edit form echoes back and the door ignores
      // (it rebuilds it from the stored line), so a quantity can be sent without the screen ever doing a sum.
      const before = totalsBeforeDiscount(lines ?? [], Number(discountAmount ?? 0), country?.minorUnit ?? 2);
      return {
        ...o,
        customer: maySeeContact ? customer : { ...customer, altPhone: undefined },
        // The goods of a parcel are shown while its trolley is open; a trolley already handed over is history.
        items: batch.status !== 'READY'
          ? []
          : (lines ?? []).map((l, i) => ({
              productId: l.productId, productName: l.productName, quantity: l.quantity, freeQuantity: l.freeQuantity, unitPrice: before[i],
            })),
      };
    });

    // A batch is a list of parcels, and every parcel carries a person — but
    // only those whose contact details LEFT count towards the harvest alarm.
    // It used to count the rows before the phone was taken off, so a
    // warehouse worker who was never shown a phone was still tallied as
    // having read every customer in the batch.
    await noteCustomersHandedOut({
      companyId, storeId, user, where: 'دفعة شحن', rows: orders.map((o) => o.customer).filter((c) => c.phone || c.altPhone || c.address),
    });

    // `canEditInBatch` is the key AND an open trolley: the screen draws «عدّل» only when both hold (the door asks again).
    // `currency` is the store's, so the price beside each parcel is written the way every other screen writes it.
    return NextResponse.json({
      batch: { ...batch, orders },
      canEditInBatch: mayEdit && batch.status === 'READY',
      // What was asked and out of how many, so the screen can say «3 من 20» — absent when nothing was asked.
      ...(search ? { search: { q: search, total } } : {}),
      currency: country ? { code: country.currencyCode, minorUnit: country.minorUnit } : null,
    });
  } catch (error) {
    return apiErrorResponse(error);
  }
}

/**
 * DELETE /api/shipping-batches/[id] — take away a batch that holds NO order (the owner, 17/11: BATCH-2026-0020, «قيد التجميع», 0 طلب).
 *
 * A trolley empties when its last parcel leaves it — a cancel, a postponement, a move to another courier — and nothing asked whether
 * the batch was now empty, nor could anything remove it: the statuses only go forward and an empty batch cannot be handed over. It
 * stayed on the screen with every button greyed and no word on why. It is still the courier's OPEN batch (the next «إنشاء شحنة» for
 * that courier fills it), so leaving it is harmless; this is for who does not want it.
 *
 * ONE CONDITION, IN ONE STATEMENT: the row goes only if it is still READY and still holds no order — the same shape as the forward-only
 * step of the PATCH. A parcel that arrived between the screen and the press finds the condition false and the batch stays. Nothing else
 * is touched (orders never point at a batch they left), and nothing with an order on it, handed over or closed, can be removed here.
 */
export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const { user, companyId, storeId } = await requireContext();
    // The same key as every other press on a batch's status.
    if (!can(user, 'orders.change_status')) {
      return NextResponse.json({ error: 'هذا الإجراء ليس من صلاحيّاتك. راجع مدير النظام إن كان من شغلك.', errorAr: 'هذا الإجراء ليس من صلاحيّاتك. راجع مدير النظام إن كان من شغلك.' }, { status: 403 });
    }

    const removed = await db.shippingBatch.deleteMany({ where: { id, companyId, storeId, status: 'READY', orders: { none: {} } } });
    if (removed.count === 0) {
      const batch = await db.shippingBatch.findFirst({
        where: { id, companyId, storeId },
        select: { status: true, _count: { select: { orders: true } } },
      });
      if (!batch) return NextResponse.json({ error: 'الدفعة غير موجودة. أعد تحميل القائمة.', errorAr: 'الدفعة غير موجودة. أعد تحميل القائمة.' }, { status: 404 });
      if (batch._count.orders > 0) {
        return NextResponse.json({ error: 'الدفعة فيها طلبات — ما بتنحذف.', errorAr: 'الدفعة فيها طلبات — ما بتنحذف.', code: 'BATCH_NOT_EMPTY' }, { status: 409 });
      }
      return NextResponse.json({ error: 'الدفعة مش «قيد التجميع» — ما بتنحذف.', errorAr: 'الدفعة مش «قيد التجميع» — ما بتنحذف.', code: 'BATCH_NOT_OPEN' }, { status: 409 });
    }

    await logAudit({
      companyId, userId: user.id, action: 'SHIPPING_BATCH_DELETED_EMPTY',
      entity: 'ShippingBatch', entityId: id,
      previousData: { status: 'READY', orders: 0 },
      newData: { by: user.name },
    });

    return NextResponse.json({ success: true });
  } catch (error) {
    return apiErrorResponse(error);
  }
}

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const { user, companyId, storeId } = await requireContext();
    if (!can(user, 'orders.change_status')) {
      return NextResponse.json({ error: 'Forbidden', errorAr: 'هذا الإجراء ليس من صلاحيّاتك. راجع مدير النظام إن كان من عملك.' }, { status: 403 });
    }

    const batch = await db.shippingBatch.findFirst({ where: { id, companyId, storeId } });
    if (!batch) return NextResponse.json({ error: 'Batch not found', errorAr: 'الدفعة غير موجودة. أعد تحميل القائمة.' }, { status: 404 });

    const body: unknown = await req.json().catch(() => null);
    if (!body || typeof body !== 'object') {
      const bad = 'الطلب ما فيه شي مفهوم — حدّث الصفحة وجرّب من جديد.';
      return NextResponse.json({ error: bad, errorAr: bad, code: 'BAD_BODY' }, { status: 400 });
    }
    const { status, notes, deliveryProviderId, acknowledgeUnsent, expectedCount } = body as {
      status?: string; notes?: string; deliveryProviderId?: string | null; acknowledgeUnsent?: boolean; expectedCount?: unknown;
    };
    /*
     * F-19 · A-053 — THE COURIER IS NOT CHANGED HERE. This door rewrote the trolley's courier in any state and touched no order, so a
     * send went through one courier while the orders named another. No screen sent it; the transfer door moves a parcel to another
     * courier with its fee and its waybill. A body that names another courier is refused by name, never silently dropped; the
     * trolley's own courier sent back (an old client echoing the batch with a note) is no change and is not looked up (F-12 · A-126).
     */
    if (deliveryProviderId !== undefined && (deliveryProviderId ?? null) !== (batch.deliveryProviderId ?? null)) {
      return NextResponse.json({ error: 'deliveryProviderId is not accepted', errorAr: COURIER_NOT_HERE_AR, code: 'BATCH_COURIER_NOT_HERE' }, { status: 400 });
    }
    // F-19 · A-048: the count she saw, when the client sends one. Absent (or null) = today's press.
    const counted = expectedCount === undefined || expectedCount === null ? null : expectedCount;
    if (counted !== null && !(typeof counted === 'number' && Number.isInteger(counted) && counted >= 0)) {
      const bad = 'عدد الطرود اللي انعدّ مش رقم صحيح.';
      return NextResponse.json({ error: bad, errorAr: bad, code: 'BAD_EXPECTED_COUNT' }, { status: 400 });
    }
    // How many parcels were handed over with no courier barcode, said yes to by the person: written to the audit row.
    let unsentHandedOver = 0;
    // Parcels the courier's feed had already moved on when the batch was handed over with none left waiting.
    let alreadyWithCourier = 0;

    const updateData: Record<string, unknown> = {};
    /*
     * ONE STEP, FORWARD, AS A CONDITION.
     *
     * The status is no longer written to whatever the row holds: it is
     * written only if the row STILL holds what this request read
     * (`status: batch.status` in the update below), inside one transaction
     * with the orders' stamp. Two presses at once, or a press on a stale
     * screen, find the condition false and stop — nobody gets a second
     * stamp and nobody reopens a closed trolley.
     */
    let step: BatchStatus | null = null;
    if (status !== undefined) {
      if (!(BATCH_STATUSES as readonly string[]).includes(status)) {
        return NextResponse.json({ error: 'حالة الدفعة غير معروفة', errorAr: 'حالة الدفعة غير معروفة', code: 'BATCH_STATUS_UNKNOWN' }, { status: 400 });
      }
      const verdict = checkStep(batch.status, status as BatchStatus);
      if (!verdict.ok) {
        // Asking for the state it is already in, together with a note or the
        // trolley's own courier, is an ordinary save; alone it is a second press.
        const alone = notes === undefined && deliveryProviderId === undefined;
        if (verdict.code !== 'BATCH_STEP_DONE' || alone) {
          return NextResponse.json({ error: verdict.message, errorAr: verdict.message, code: verdict.code }, { status: 409 });
        }
      } else {
        step = status as BatchStatus;
        updateData.status = step;
        if (step === 'SHIPPED' && !batch.shippedAt) updateData.shippedAt = new Date();
      }
    }
    if (notes !== undefined) updateData.notes = notes?.trim() || null;

    let updated;
    let members: { id: string; orderNumber: string; totalAmount: number; currency: string; trackingNumber: string | null }[] = [];
    try {
      updated = await db.$transaction(async (tx) => {
        if (step === 'SHIPPED') {
          /*
           * F-19 · A-048 (round 1) — THE TROLLEY IS HELD FROM HERE TO THE COMMIT. `FOR UPDATE`, not the `FOR NO KEY UPDATE` the
           * batch's own write below takes: a parcel joining this trolley («إنشاء شحنة») holds KEY SHARE on the batch row (its
           * foreign key), so a join still in flight is waited for and then read below, and a join that starts now waits for the
           * handover. The batch is this transaction's FIRST lock — before any order row — and a join locks only an order that is
           * not on this trolley yet, which the stamp never touches, so the two cannot wait on each other.
           */
          await tx.$queryRaw`SELECT "id" FROM "shipping_batches" WHERE "id" = ${id} AND "companyId" = ${companyId} FOR UPDATE`;
        }
        const won = await tx.shippingBatch.updateMany({
          where: { id, companyId, storeId, status: batch.status },
          data: updateData,
        });
        if (won.count !== 1) throw new BatchMoved();

        if (step === 'SHIPPED') {
          /*
           * F-19 · A-048 — THE PRESS CARRIES WHAT SHE COUNTED, AND STAMPS WHAT IT COUNTED. Other people's «إنشاء شحنة» join the
           * same open trolley by design (ONE OPEN TROLLEY PER COURIER), so the trolley at the press may hold parcels she never
           * saw — still on the table. The trolley is read ONCE, under the lock above: its length is compared with her count the
           * way the card counts it (every order on the trolley, `_count.orders`) — a different number stops the whole press and
           * says both — and the members stamped below are taken from this same read, never from a second one.
           */
          const trolley = await tx.order.findMany({
            where: { shippingBatchId: id, companyId, storeId },
            select: { id: true, orderNumber: true, totalAmount: true, currency: true, trackingNumber: true, shippingStatus: true },
          });
          if (counted !== null && trolley.length !== counted) throw new CountChanged(counted, trolley.length);

          /*
           * THE PRESS NAMES WHAT IT WOULD LEAVE BEHIND. A parcel with a
           * cancel or a postponement still waiting for an answer is being
           * handed to the courier against a decision that has not been
           * made. Inside the transaction, after the batch is won, so a
           * request raised a moment ago is seen and the whole press rolls
           * back.
           */
          const waiting = await tx.orderChangeRequest.findMany({
            where: {
              companyId,
              intent: { in: ['CANCEL', 'POSTPONE'] },
              OR: [{ status: 'PENDING' }, { status: 'APPROVED', appliedAt: null }],
              order: { shippingBatchId: id },
            },
            select: { order: { select: { orderNumber: true } } },
          });
          if (waiting.length > 0) {
            throw new PendingChanges([...new Set(waiting.map((w) => w.order.orderNumber))]);
          }

          /*
           * THE PRESS IS ONE TRANSACTION, AND IT ANSWERS FOR EVERY MEMBER.
           *
           * «إغلاق الشحنة — سُلّمت للشركة» is the line after which cancelling
           * stops being ours (M6), so it must be exactly what it says:
           *
           *   · the members are READ first and named — an empty trolley is not
           *     a handover and is refused, not stamped over nothing;
           *   · they are stamped in ONE conditional update whose count must
           *     equal the number read — a parcel cancelled or held a moment
           *     ago makes the count short and the whole press rolls back,
           *     instead of handing over a manifest nobody checked;
           *   · each gets its status-log row (the timeline said nothing about
           *     the handover) and, after the commit, `order.shipped`;
           *   · and it only goes forward (READY → SHIPPED) — the batch row
           *     above won its condition or none of this ran.
           */
          members = trolley
            .filter((o) => o.shippingStatus === 'READY_FOR_PICKUP')
            .map((o) => ({ id: o.id, orderNumber: o.orderNumber, totalAmount: o.totalAmount, currency: o.currency, trackingNumber: o.trackingNumber }));
          if (members.length === 0) {
            /*
             * THE COURIER GOT THERE FIRST. Since the courier's own feed moves a parcel on (READY_FOR_PICKUP →
             * OUT_FOR_DELIVERY, `apply-event.ts`), a batch whose every parcel the driver already scanned has no member
             * left «waiting for pickup» — and the press refused it as empty forever (BATCH-2026-0046, 07/12). Those
             * parcels were handed over: the batch closes, and no order is touched — each already holds a later status
             * and its own `shippedAt`, so nothing is stamped, logged or announced a second time. A trolley that never
             * held a parcel the courier has is still empty and still refused.
             */
            alreadyWithCourier = await tx.order.count({
              where: { shippingBatchId: id, companyId, storeId, shippingStatus: { in: [...WITH_THE_COURIER] } },
            });
            if (alreadyWithCourier === 0) throw new EmptyBatch();
          } else {
            /*
             * A COURIER CONNECTED BY API IS SENT TO BEFORE THE HANDOVER.
             *
             * After this press the dispatch refuses the batch for good (it only sends a READY one), so a parcel handed over
             * without its courier barcode can never get one from here and its waybill can never be printed — 147 orders
             * of BATCH-2026-0004 went that way on 31/10. The press therefore stops and names them; the person who means
             * it (the courier's API is down today) sends `acknowledgeUnsent` and the number goes to the audit row.
             * A courier worked by hand has no barcode to wait for and is not asked.
             */
            const courier = batch.deliveryProviderId
              ? await tx.deliveryProvider.findFirst({ where: { id: batch.deliveryProviderId, companyId }, select: COURIER_KIND_SELECT })
              : null;
            if (courier && isAutomated(courier)) {
              const unsent = members.filter((m) => !m.trackingNumber);
              if (unsent.length > 0) {
                if (acknowledgeUnsent !== true) throw new UnsentParcels(unsent.map((m) => m.orderNumber));
                unsentHandedOver = unsent.length;
              }
            }

            const stamped = await tx.order.updateMany({
              where: { id: { in: members.map((m) => m.id) }, shippingBatchId: id, companyId, storeId, shippingStatus: 'READY_FOR_PICKUP' },
              data: { shippingStatus: 'SHIPPED', shippedAt: new Date(), version: { increment: 1 } },
            });
            if (stamped.count !== members.length) throw new MembersMoved();
            // the parcels left the building: the counters follow in this commit (S26c-2; a SHADOW country only — one read otherwise)
            await shadowShelfAll(tx, members.map((m) => m.id));

            await tx.orderStatusLog.createMany({
              data: members.map((m) => ({
                companyId, orderId: m.id, statusType: 'SHIPPING',
                previousValue: 'READY_FOR_PICKUP', newValue: 'SHIPPED',
                changedById: user.id, changedByRole: user.role,
                note: `سُلّمت الدفعة ${batch.batchNumber}`,
              })),
            });
          }
        }
        return tx.shippingBatch.findUniqueOrThrow({ where: { id } });
      }, { timeout: 30_000, maxWait: 5_000 }); // a whole trolley, and in a SHADOW country its counters (S26c-2): more than Prisma's 5 s default
    } catch (e) {
      if (e instanceof BatchMoved) {
        return NextResponse.json(
          { error: 'الدفعة تغيّرت قبل ما يخلص طلبك — حدّث الصفحة', errorAr: 'الدفعة تغيّرت قبل ما يخلص طلبك — حدّث الصفحة', code: 'BATCH_MOVED' },
          { status: 409 }
        );
      }
      if (e instanceof EmptyBatch) {
        return NextResponse.json({ error: EMPTY_BATCH_AR, errorAr: EMPTY_BATCH_AR, code: 'EMPTY_BATCH' }, { status: 409 });
      }
      if (e instanceof MembersMoved) {
        const moved = 'تغيّر طرد من الدفعة أثناء الضغط (أُلغي أو أُجِّل) — ما انسلّم شي. حدّث الصفحة وجرّب من جديد.';
        return NextResponse.json({ error: moved, errorAr: moved, code: 'MEMBERS_MOVED' }, { status: 409 });
      }
      if (e instanceof UnsentParcels) {
        const message = unsentMessage(e.orderNumbers);
        return NextResponse.json(
          { error: message, errorAr: message, code: 'BATCH_UNSENT', unsent: e.orderNumbers.length, orders: e.orderNumbers.slice(0, 20) },
          { status: 409 }
        );
      }
      if (e instanceof CountChanged) {
        const message = countChangedMessage(e.expected, e.found);
        return NextResponse.json(
          { error: message, errorAr: message, code: 'BATCH_COUNT_CHANGED', expected: e.expected, found: e.found },
          { status: 409 }
        );
      }
      if (e instanceof PendingChanges) {
        const message = pendingChangesMessage(e.orderNumbers);
        return NextResponse.json(
          { error: message, errorAr: message, code: 'PENDING_CHANGES', orders: e.orderNumbers },
          { status: 409 }
        );
      }
      throw e;
    }

    // Tell the installed apps, after the commit and never able to undo it:
    // a parcel that left, left. One announcement per parcel the press stamped.
    for (const m of members) {
      await emitAppEvent(companyId, 'order.shipped', {
        orderId: m.id,
        orderNumber: m.orderNumber,
        shippingStatus: 'SHIPPED',
        previousStatus: 'READY_FOR_PICKUP',
        total: Number(m.totalAmount),
        currency: m.currency,
        trackingNumber: m.trackingNumber ?? null,
      });
    }

    await logAudit({
      companyId, userId: user.id, action: 'SHIPPING_BATCH_UPDATED',
      entity: 'ShippingBatch', entityId: id,
      previousData: { status: batch.status },
      newData: { status: step ?? batch.status, by: user.name, ...(unsentHandedOver > 0 ? { handedOverUnsent: unsentHandedOver } : {}), ...(alreadyWithCourier > 0 ? { alreadyWithCourier } : {}) },
    });

    // F-19 · A-048: the answer says how many parcels this press handed over.
    return NextResponse.json({ success: true, batch: updated, ...(step === 'SHIPPED' ? { handedOver: members.length } : {}) });
  } catch (error) {
    // F-19 · A-053: every unnamed error is named the way the rest of the file answers (an expired session is a 401, not «حدث خطأ داخلي»).
    return apiErrorResponse(error);
  }
}
