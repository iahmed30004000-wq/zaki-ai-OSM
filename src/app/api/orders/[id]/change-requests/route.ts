import { NextResponse } from 'next/server';
import { afterResponse } from '@/lib/notify';
import { z } from 'zod';
import { db } from '@/lib/db';
import { readGameNumbers } from '@/lib/game-numbers-store';
import { requireContext } from '@/lib/geo-context';
import { assertOrderAccess, assertOrderReadable } from '@/lib/rbac';
import { ORDER_WORK_DOOR } from '@/lib/order-work-door';
import { can } from '@/lib/authorization';
import { apiErrorResponse } from '@/lib/api-error';
import { logAudit } from '@/lib/audit';
import { addBusinessMinutes } from '@/lib/business-calendar';
import { zodMessage } from '@/lib/zod-message';
import { rateLimit } from '@/lib/rate-limit';
import { CHANGEABLE_FIELDS, touchesMoney, withFrom } from '@/lib/change-request-fields';
import { CHANGE_INTENTS, INTENT_AR, INTENT_ASK_AR, carryOut, missingFor, type ChangeIntent } from '@/lib/change-request-intent';
import { createNotification } from '@/lib/notification';
import { deciderFor, mayDecide } from '@/lib/change-request-routing';
import { EDIT_WINDOW_NOTE_AR, EDIT_WINDOW_OWNER_NOTE_AR } from '@/lib/edit-confirmed-window';
import { awaitingNote } from '@/lib/self-decided-note';
import { orderSeal, handedToCourier, onOpenTrolley } from '@/lib/order-seal';
import { ORDER_NOT_FOUND } from '@/lib/order-refusals';
import { previewDraftSchema } from '@/lib/order-line-edit';
import { previewOrderEdit, type EditableOrderRow } from '@/lib/order-edit-facts';
import {
  LINES_ADD_REMOVE_AR,
  LINES_AND_FLAT_AR,
  LINES_NEED_EDIT_AR,
  LINES_NOT_CONFIRMED_AR,
  LINES_NOTHING_CHANGED_AR,
  PREVIEWS_PER_MINUTE,
  blockingRefusal,
  draftFromRaised,
  flatGoodsIn,
  previewRateKey,
  raisedLinesSchema,
  readsBack,
  splitLinesKey,
  storedLinesFrom,
  type RaisedLines,
} from '@/lib/change-request-raise-lines';
import type { LinesChange } from '@/lib/change-request-fields';
import { PRICE_NOT_CONFIRMED_AR, PRICE_NOT_CONFIRMED_CODE, PRICE_NOT_TYPED_AR, countLineVerdict, type CountVerdict } from '@/lib/price-confirmation';
import { visibleOffersFor } from '@/lib/count-price-offers';

/**
 * Change requests on an order (contract PART 2 / invariant 7).
 *
 *   GET  /api/orders/:id/change-requests
 *   POST /api/orders/:id/change-requests
 *
 * A confirmed order is read-only for the agent: a change goes through a
 * request. A BLOCKING request stops OUR forward transitions only; courier
 * events are always recorded and mark the request as "changed during
 * review". The SLA escalates — it never auto-approves.
 *
 * ONE EXCEPTION, THE OWNER'S, 2/11 (`orders.edit_confirmed`): the agent who
 * HOLDS a confirmed order and holds that key decides her own request on the
 * spot for as long as the order is in no batch and the courier has not taken
 * it — «يقدرو يعدلو ع الطلب لغاية مرحلة الشحنة… ودخلت باتش ما بقدرو يعدلو،
 * بصير يقدمو طلب تعديل». The request is still raised, decided by a named
 * person and carried out through the same doors; only the wait for somebody
 * else is gone. See `mayDecide` and edit-confirmed-window.ts.
 */

/** Business minutes before a pending request escalates (never auto-approves): the owner's `changeRequestSlaMinutes` («أرقام اللعبة»), 120 unless changed. */


const createSchema = z.object({
  /**
   * WHICH OF THE THREE. Defaulted, because every request raised before this
   * existed was an edit and every caller that has not been taught the word
   * still means one.
   */
  intent: z.enum(CHANGE_INTENTS).default('EDIT'),
  // partialRecord, NOT record.
  //
  // In Zod 4 a record keyed by an enum is EXHAUSTIVE: it demands every key
  // in the enum. So this schema quietly required all ten changeable fields
  // on every request, and the only answer anybody could get was "اسم
  // العميل مطلوب" — no change request could be raised at all, from any
  // screen, since the upgrade.
  //
  // Optional now, and required only OF AN EDIT — `missingFor` says so, in
  // one place both this route and the dialog read, so a cancellation is
  // not refused for naming no field.
  changes: z
    .partialRecord(z.enum(CHANGEABLE_FIELDS), z.object({ to: z.union([z.string(), z.number()]).nullable() }))
    .optional(),
  /** The day a postponement is asking to wait until. */
  postponeUntil: z.string().datetime().optional(),
  /**
   * WHAT A CANCELLATION IS CARRIED OUT UNDER.
   *
   * One of the structured reasons — read later by the stand-down door, which
   * refuses to cancel without it. It was never defined here, so zod dropped
   * it, and every cancellation was stored without one and failed on the last
   * press. Optional in the schema, demanded of a CANCEL by `missingFor`.
   */
  cancelReason: z.string().trim().max(60).optional(),
  reason: z.string().trim().min(5, 'اذكر سبب التعديل').max(500),
  blocking: z.boolean().default(true),
  /** «تأكدت من السعر» — said by the screen when the request carries a new count with its price (`price-confirmation.ts`). */
  priceChecked: z.boolean().optional(),
});

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const { user, companyId, storeId } = await requireContext();
    const access = await assertOrderReadable(id, user, { companyId, storeId }, 'orders.view');
    if (!access.allowed) return NextResponse.json({ error: 'Order not found', errorAr: ORDER_NOT_FOUND }, { status: 404 });

    const requests = await db.orderChangeRequest.findMany({
      where: { orderId: id, companyId },
      orderBy: { createdAt: 'desc' },
    });
    return NextResponse.json({ requests });
  } catch (error) {
    return apiErrorResponse(error);
  }
}

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const { user, companyId, storeId, country } = await requireContext();

    // «طلب تعديل» on an order she holds — from «أكّدتها» or from its window —
    // through the work door (order-work-door.ts). Reading the list of requests
    // keeps the old door: no screen asks it.
    const access = await assertOrderAccess(id, user, { companyId, storeId }, ORDER_WORK_DOOR);
    if (!access.allowed) return NextResponse.json({ error: 'Order not found', errorAr: ORDER_NOT_FOUND }, { status: 404 });
    const order = access.order;

    // Raising a request has a key of its own (PR-6): `orders.request_change`, given to everybody who passed the work
    // door (`orders.view` or `confirmation.work`). Reading the list of requests keeps the old door.
    if (!can(user, 'orders.request_change')) {
      return NextResponse.json(
        { error: 'ما عندك صلاحية رفع طلب تعديل.', errorAr: 'ما عندك صلاحية رفع طلب تعديل.', code: 'REQUEST_CHANGE_FORBIDDEN' },
        { status: 403 }
      );
    }

    // `changes.lines` is read apart: the ten fields are parsed by the schema they always were, and the lines by theirs.
    const { rest, lines: rawLines } = splitLinesKey(await req.json().catch(() => null));
    const parsed = createSchema.safeParse(rest);
    if (!parsed.success) {
      return NextResponse.json({ error: zodMessage(parsed.error) }, { status: 400 });
    }

    const intent = parsed.data.intent as ChangeIntent;

    let raised: RaisedLines | null = null;
    if (rawLines !== undefined) {
      const lines = raisedLinesSchema.safeParse(rawLines);
      if (!lines.success) {
        const message = zodMessage(lines.error);
        return NextResponse.json({ error: message, errorAr: message, code: 'LINES_INVALID' }, { status: 400 });
      }
      raised = lines.data;
      if (intent !== 'EDIT') {
        return NextResponse.json({ error: LINES_NEED_EDIT_AR, errorAr: LINES_NEED_EDIT_AR, code: 'LINES_NEED_EDIT' }, { status: 400 });
      }
      // One request, one way to say the goods: the shorthand beside `lines` would be two answers to one question.
      if (flatGoodsIn(parsed.data.changes).length > 0) {
        return NextResponse.json({ error: LINES_AND_FLAT_AR, errorAr: LINES_AND_FLAT_AR, code: 'LINES_AND_FLAT' }, { status: 422 });
      }
      if ((raised.removed?.length ?? 0) > 0 || (raised.added?.length ?? 0) > 0) {
        return NextResponse.json({ error: LINES_ADD_REMOVE_AR, errorAr: LINES_ADD_REMOVE_AR, code: 'NOT_APPLICABLE' }, { status: 422 });
      }
    }

    const missing = missingFor(intent, {
      changes: raised ? { ...(parsed.data.changes ?? {}), lines: raised } : (parsed.data.changes ?? null),
      postponeUntil: parsed.data.postponeUntil ?? null,
      cancelReason: parsed.data.cancelReason ?? null,
      reason: parsed.data.reason,
    });
    if (missing) {
      return NextResponse.json(
        { error: missing, errorAr: missing, ...(intent === 'CANCEL' ? { code: 'CANCEL_REASON_REQUIRED' } : {}) },
        { status: 400 }
      );
    }

    /*
     * A NEW COUNT OF PIECES COMES WITH ITS PRICE, TYPED AND CHECKED — never the old price carried along, never one worked out here
     * (the owner, 6/12: «٣ بـ٢٥» made one piece read 8.33). The shorthand `quantity` needs its own `sellingPrice` (the line's total
     * for that count); a `lines` edit that names a quantity needs its `lineTotal`; and either needs the word `priceChecked`.
     * Everything else a request carries — a colour, an address, a note, the discount — is not asked.
     */
    const askedRaw = parsed.data.changes?.quantity?.to;
    // The dialog sends what was typed, a string: a whole count is read as one, anything else is not a count change this door can judge.
    const askedQuantity: number | undefined =
      typeof askedRaw === 'number' ? askedRaw : typeof askedRaw === 'string' && /^\d+$/.test(askedRaw.trim()) ? Number.parseInt(askedRaw.trim(), 10) : undefined;
    const flatCountChange = !raised && askedRaw !== undefined && askedRaw !== null && askedQuantity !== ((order as { quantity?: number }).quantity ?? 0);
    const askedPrice = parsed.data.changes?.sellingPrice?.to;
    const flatPriceTyped = askedPrice !== undefined && askedPrice !== null;
    const linesCountChange = !!raised && raised.edits.some((e) => e.quantity);
    const linesPriceTyped = !!raised && raised.edits.every((e) => !e.quantity || e.lineTotal || e.unitPrice);
    /*
     * THE FLAT COUNT, 7/12: a visible offer of exactly that many pieces whose price is the one asked needs no word; a count with
     * none needs the typed price AND the word (and that price is the count's own — not a price edit, so it does not wait for the
     * price key); a typed price against an existing offer is a price change like any other. `lines` edits are not offered by any
     * screen and stay as they were: a typed price and the word.
     */
    let flatVerdict: CountVerdict | null = null;
    if (intent === 'EDIT' && flatCountChange) {
      const asked = parsed.data.changes?.productId?.to;
      const product = typeof asked === 'string' ? asked : (order as { productId?: string }).productId;
      const offers = product ? await visibleOffersFor(db, companyId, [product], country.minorUnit) : [];
      flatVerdict = countLineVerdict(
        {
          productId: product ?? '',
          quantity: askedQuantity ?? -1,
          unitPrice: typeof askedPrice === 'number' ? askedPrice : null,
          priceChecked: parsed.data.priceChecked === true,
        },
        offers,
        country.minorUnit
      );
    }
    if (intent === 'EDIT' && ((flatCountChange && !flatPriceTyped) || (linesCountChange && !linesPriceTyped))) {
      return NextResponse.json({ error: PRICE_NOT_TYPED_AR, errorAr: PRICE_NOT_TYPED_AR, code: PRICE_NOT_CONFIRMED_CODE }, { status: 409 });
    }
    if (
      intent === 'EDIT' &&
      ((flatCountChange && flatVerdict === 'UNCONFIRMED') || (linesCountChange && parsed.data.priceChecked !== true))
    ) {
      return NextResponse.json({ error: PRICE_NOT_CONFIRMED_AR, errorAr: PRICE_NOT_CONFIRMED_AR, code: PRICE_NOT_CONFIRMED_CODE }, { status: 409 });
    }

    /**
     * WHERE THE PARCEL IS — READ ONCE, FOR EVERY QUESTION BELOW.
     *
     * The trolley's status decides whether the courier has taken it
     * («إغلاق الشحنة — سُلّمت للشركة»), so it is loaded before the first
     * answer rather than after the request is written.
     */
    const batch = await db.shippingBatch.findFirst({
      where: { orders: { some: { id } }, companyId },
      select: { status: true, batchNumber: true },
    });
    const handed = handedToCourier({
      shippingStatus: (order as { shippingStatus?: string }).shippingStatus ?? '',
      shippedAt: (order as { shippedAt?: Date | null }).shippedAt ?? null,
      batchStatus: batch?.status ?? null,
    });

    /**
     * REFUSED AT THE DOOR, NOT AN HOUR LATER BY A SUPERVISOR.
     *
     * A postponement once the parcel is with the courier is the one ask
     * that can never be carried out — there is nothing left to hold back.
     * Letting it be raised would put it in somebody's queue for two hours
     * so they could say the same sentence this says now, while the agent
     * believed the customer's date was booked.
     *
     * «With the courier» is the press of «إغلاق الشحنة — سُلّمت للشركة»,
     * not the printer (M6): a labelled parcel still on our floor can be
     * held, and a cancel of it is ours to make.
     */
    /*
     * AND NOTHING AT ALL WHILE IT SITS ON AN OPEN TROLLEY — the owner's ruling 4/11 overturns M6 here. Every intent, before
     * anything is written: a request on it is one the press «إغلاق الشحنة» would have to wait for. The order's own column and
     * the trolley read above — a trolley named by the column but unreadable is refused, not assumed open to asks.
     */
    const frozen = onOpenTrolley({
      shippingBatchId: (order as { shippingBatchId?: string | null }).shippingBatchId ?? null,
      batchStatus: batch?.status ?? null,
    });
    const refusal = carryOut(intent, { handedToCourier: handed, onOpenTrolley: frozen });
    if (refusal.kind === 'REFUSED') {
      return NextResponse.json(
        { error: refusal.reason, errorAr: refusal.reason, code: refusal.code ?? 'INTENT_IMPOSSIBLE' },
        { status: 409 }
      );
    }

    const open = await db.orderChangeRequest.findFirst({
      where: { orderId: id, status: 'PENDING' },
      select: { id: true },
    });
    if (open) {
      return NextResponse.json(
        { error: 'يوجد طلب تعديل قيد المراجعة على هذا الطلب', code: 'CHANGE_REQUEST_PENDING' },
        { status: 409 }
      );
    }

    /**
     * ONE CANCELLATION AT A TIME, AND ONE ALREADY DECIDED IS NOT RAISED AGAIN.
     *
     * An approved cancellation that has not been carried out is not «open» to
     * the check above (it is APPROVED, not PENDING), so a second one could be
     * raised beside it — and the review queue showed the same order twice,
     * one of them already «تم». Two cancels of one order are one cancel: the
     * answer is the press the first is waiting for.
     */
    if (intent === 'CANCEL') {
      const decided = await db.orderChangeRequest.findFirst({
        where: { orderId: id, companyId, intent: 'CANCEL', status: 'APPROVED', appliedAt: null },
        select: { id: true },
      });
      if (decided) {
        return NextResponse.json(
          {
            error: 'يوجد طلب إلغاء معتمَد لهذا الطلب ينتظر التنفيذ — نفّذه من «طلبات التعديل» بدل رفع طلب جديد.',
            code: 'CANCEL_ALREADY_APPROVED',
          },
          { status: 409 }
        );
      }
    }

    /**
     * THE LINES, JUDGED BY THE SAME ENGINE THE SCREEN PREVIEWED WITH — AND WRITTEN FROM ITS ANSWER.
     *
     * Only a request that carries `lines` comes through here; every other request is stored exactly as it always was.
     * The server runs `previewOrderEdit` on the draft the person sent, in the same breath as the write, so that:
     *
     *   · a blocking problem (the shelf cannot give it, the stored total disagrees with its own lines, a courier
     *     statement claims the order, the parcel is with the courier, a line already delivered…) is a refusal NOW,
     *     in the engine's own Arabic, and not an approval that fails an hour later;
     *   · every figure written is the preview's: the «before» of each line, the gifts, the total the decider will be
     *     shown. The body is never asked for any of them — a `from`, a gift or a snapshot in it is not read at all.
     *
     * The write of the request is the only write on this path: the preview reads and answers.
     */
    let storedLines: LinesChange | null = null;
    if (raised) {
      const candidate = previewDraftSchema.safeParse(draftFromRaised(raised, parsed.data.changes ?? {}));
      if (!candidate.success) {
        const message = zodMessage(candidate.error);
        return NextResponse.json({ error: message, errorAr: message, code: 'INVALID_DRAFT' }, { status: 400 });
      }
      // The same budget as the preview endpoint: raising is a way of asking «does the shelf cover it?» too, and the
      // refusal below answers it. Before the preview runs, so a flood costs a counter and not the reads.
      const limit = rateLimit(previewRateKey(companyId, user.id), PREVIEWS_PER_MINUTE, 60 * 1000);
      if (!limit.allowed) {
        const message = `طلبات كثيرة جداً. أعد المحاولة بعد ${limit.retryAfterSec} ثانية`;
        return NextResponse.json(
          { error: message, errorAr: message, code: 'RATE_LIMITED' },
          { status: 429, headers: { 'Retry-After': String(limit.retryAfterSec) } }
        );
      }
      const preview = await previewOrderEdit({
        order: order as EditableOrderRow,
        companyId,
        country,
        draft: candidate.data,
      });

      const blocked = blockingRefusal(preview.problems);
      if (blocked) {
        return NextResponse.json(
          {
            error: blocked.error,
            errorAr: blocked.error,
            code: 'LINES_BLOCKED',
            problems: blocked.reasons.map((p) => ({ code: p.code, messageAr: p.messageAr, lineId: p.lineId, productId: p.productId })),
          },
          { status: 409 }
        );
      }
      // Before confirmation an order is edited on its own screen; a request on it could never be applied (`NOT_CONFIRMED`).
      if (preview.door === 'DIRECT') {
        return NextResponse.json({ error: LINES_NOT_CONFIRMED_AR, errorAr: LINES_NOT_CONFIRMED_AR, code: 'NOT_CONFIRMED' }, { status: 409 });
      }

      storedLines = storedLinesFrom(preview, new Set(raised.edits.map((e) => e.lineId)));
      if (storedLines) {
        const unreadable = readsBack(storedLines);
        if (unreadable) {
          return NextResponse.json({ error: unreadable, errorAr: unreadable, code: 'LINES_INVALID' }, { status: 422 });
        }
      } else if (Object.keys(parsed.data.changes ?? {}).length === 0) {
        return NextResponse.json({ error: LINES_NOTHING_CHANGED_AR, errorAr: LINES_NOTHING_CHANGED_AR, code: 'NOTHING_CHANGED' }, { status: 400 });
      }
    }
    // What is stored and what is decided on: the ten fields as they always were, and — only if a line really changed — `lines`.
    const flatChanges = parsed.data.changes ?? {};
    const askedChanges: object = storedLines ? { ...flatChanges, lines: storedLines } : flatChanges;

    const cal = {
      workHoursStart: country.workHoursStart,
      workHoursEnd: country.workHoursEnd,
      weekendDays: country.weekendDays,
      timezone: country.timezone,
    };

    // What each field is changing FROM, read here rather than trusted from
    // the browser: the person deciding needs "3 instead of 2", and a "from"
    // the requester typed could say anything.
    const snapshot = await db.order.findFirst({
      where: { id, companyId },
      select: {
        quantity: true, productId: true, sellingPrice: true, discountAmount: true, customerNotes: true,
        // The governorate it ships to — what a «change the city» request
        // actually means, and the only one of the two the order can write.
        regionId: true,
        deliveryAddress: true,
        customer: { select: { fullName: true, phone: true, altPhone: true, address: true, city: true } },
      },
    });
    if (!snapshot) return NextResponse.json({ error: 'Order not found', errorAr: ORDER_NOT_FOUND }, { status: 404 });

    const created = await db.orderChangeRequest.create({
      data: {
        companyId,
        orderId: id,
        requestedById: user.id,
        requestedRole: user.role,
        intent,
        // `lines` is written beside the fields, never through `withFrom`: its «before» is the preview's, not the browser's.
        changes: { ...withFrom(snapshot, flatChanges), ...(storedLines ? { lines: storedLines } : {}) } as object,
        postponeUntil: parsed.data.postponeUntil ? new Date(parsed.data.postponeUntil) : null,
        // Only a cancellation has one; an edit or a postponement never stores a stray.
        cancelReason: intent === 'CANCEL' ? parsed.data.cancelReason : null,
        reason: parsed.data.reason,
        blocking: parsed.data.blocking,
        slaDueAt: addBusinessMinutes(new Date(), (await readGameNumbers(db, companyId)).changeRequestSlaMinutes, cal),
      },
    });

    /**
     * NOBODY WAITS FOR THEIR OWN PERMISSION.
     *
     * The rule this door exists for is real: a confirmed order is read-only
     * for the agent, and a change goes past a second pair of eyes. But the
     * second pair of eyes belonged to whoever may DECIDE — and when the
     * person raising the request is already that person, the queue was a
     * supervisor approving a note they had written thirty seconds earlier,
     * on a screen they had to go and open.
     *
     * So it decides itself, under two conditions, and only both together:
     *
     *   THE RAISER MAY DECIDE IT. `mayDecide` — the supervisor, or the agent
     *   actually holding the order before operations, or (2/11) the agent
     *   holding a CONFIRMED order who has `orders.edit_confirmed`, while the
     *   order is in no batch. An agent raising one on somebody else's order
     *   still waits, which is the whole rule.
     *
     *   THE PARCEL HAS NOT LEFT. Once the waybill is printed the change is
     *   not ours to make at all: it is a message to the courier, and the
     *   apply path refuses it until they have been told. Self-deciding there
     *   would only move the refusal one step later.
     *
     * It is recorded as a decision with a name and a reason, not as a row
     * that appeared already approved — «طُبِّق مباشرةً» is a fact about who
     * did what, and the audit and the reports read it like any other.
     */
    const seal = orderSeal({
      shippingBatch: batch,
      shippingStatus: (order as { shippingStatus?: string }).shippingStatus,
      shippedAt: (order as { shippedAt?: Date | null }).shippedAt ?? null,
      labelPrintedAt: (order as { labelPrintedAt?: Date | null }).labelPrintedAt ?? null,
    });
    const mine = mayDecide(user, {
      confirmationStatus: order.confirmationStatus,
      claimedById: (order as { claimedById?: string | null }).claimedById ?? null,
      // The handover, not the printer: a labelled parcel still on our
      // floor is the warehouse's to answer. `batch` is already loaded
      // above for the seal.
      handedToCourier: handed,
      // THE HOLDER'S OWN WINDOW ENDS AT BATCH ENTRY (`orders.edit_confirmed`, 2/11) — earlier than the seal and the handover.
      // The order's own column AND the batch read above: a batch named by the column but unreadable is not an open order.
      inBatch: !!(order as { shippingBatchId?: string | null }).shippingBatchId || batch !== null,
    }, {
      // A request that moves a figure is only decided by itself when its raiser holds `orders.change_price` too (PR-7):
      // otherwise it waits for somebody who does, exactly like a request raised by somebody who may not decide.
      // A count with its own price (an offer's, or typed for a count with none) is not a price edit: only a figure beyond that waits for the key.
      money: touchesMoney(
        flatVerdict === 'OFFER' || flatVerdict === 'TYPED'
          ? Object.fromEntries(Object.entries(askedChanges ?? {}).filter(([k]) => k !== 'quantity' && k !== 'sellingPrice'))
          : askedChanges
      ),
    });
    /*
     * THE LINE DEPENDS ON WHAT IS ASKED (M6).
     *
     * An EDIT is sealed by the printed waybill — what the driver will read is
     * fixed the moment it is stuck on the box. A CANCEL or a POSTPONEMENT is
     * not: until the courier has the parcel it can be opened and the waybill
     * torn up, so an asker who may decide it needs no second pair of eyes —
     * which also ends the deadlock where the owner could not approve his own
     * cancellation of a labelled parcel («لا يمكنك اعتماد طلب قدّمته بنفسك»).
     */
    const readyToApply = mine.allowed && (intent === 'EDIT' ? !seal.sealed : !handed);
    /*
     * WHICH RULE LET HER, said in the note. Only the holder's own window (`mine.via`) — a supervisor or the packing table
     * keeps the sentence they always had, byte for byte. The seal (an EDIT) and the handover (a cancel or a hold) above are
     * ON TOP of the window: a labelled order is still a request somebody else decides. The owner's window (3/11,
     * `OWNER_WINDOW`) is the same window and says so in its own sentence.
     */
    const viaEditWindow = readyToApply && (mine.via === 'EDIT_CONFIRMED' || mine.via === 'OWNER_WINDOW');

    if (readyToApply) {
      /*
       * APPROVED NOW, «APPLIED» ONLY ONCE IT IS (A-019, audit F-49). The carry-out is a second call (the order's PATCH, the
       * hold or the stand-down door); until it lands the note says the approval WAITS, and the door that carries it out
       * writes the sentence below in the same write as `appliedAt` (`noteOnApply`). Status, decider and time are as before.
       */
      await db.orderChangeRequest.update({
        where: { id: created.id },
        data: {
          status: 'APPROVED',
          decidedById: user.id,
          decidedAt: new Date(),
          decisionNote: awaitingNote(
            viaEditWindow
              ? mine.via === 'OWNER_WINDOW'
                ? EDIT_WINDOW_OWNER_NOTE_AR
                : EDIT_WINDOW_NOTE_AR
              : 'طُبِّق مباشرةً — رافعُه يملك البتَّ فيه، والطرد لم يُسلَّم لشركة الشحن بعد.'
          ),
        },
      });
    }

    // Tell whoever has to answer it.
    //
    // Without this the request sat on a screen until somebody happened to
    // open it. The agent presses «طلب تعديل» with a customer on the phone
    // and then has no idea whether anyone will ever look — so she calls a
    // supervisor anyway, and the whole mechanism becomes a slower way of
    // doing what she was already doing.
    //
    // It goes to the person the routing rule names: the agent holding the
    // order before confirmation, the supervisors after it. Never to the
    // requester — being told about your own request is noise.
    //
    // "Supervisors" is whoever may decide — control.change_requests, in
    // this store — not a list of role names. The list left out the delivery
    // manager, who decides these every day, and reached supervisors of
    // stores the order is not in.
    //
    // When the holder IS the requester (or has left, or lost this store),
    // the first call reaches nobody, and a request nobody hears about is
    // one nobody answers — she cannot approve her own. So it falls through
    // to the supervisors, who may always decide.
    //
    // The queue is closed to the holding agent (control.change_requests),
    // so her link is the list her order sits in.
    const decider = deciderFor({
      confirmationStatus: order.confirmationStatus,
      claimedById: (order as { claimedById?: string | null }).claimedById ?? null,
    });
    const notice = {
      companyId,
      storeId: order.storeId ?? storeId,
      actorId: user.id,
      type: 'SYSTEM_ALERT' as const,
      // The title says WHICH of the three, because «طلب تعديل» on a
      // cancellation reads as a field edit and gets answered like one.
      title: `طلب ${INTENT_AR[intent]} على ${order.orderNumber}`,
      message: `${user.name ?? 'موظف'}: ${parsed.data.reason}`,
      link: ['/control/change-requests', '/confirmation/mine', '/orders'],
    };
    afterResponse(async () => {
      // Nothing to announce when it was decided by the person who raised it.
      if (readyToApply) return;
      const told =
        decider.kind === 'HOLDING_AGENT'
          ? await createNotification({ ...notice, audience: { userIds: [decider.userId] } })
          : 0;
      if (!told) {
        // Everyone who may decide it — `control.change_requests` and nothing else (PR-7): the four role names that were
        // also told are the ones the migration gave the key to, and a name nobody can be unticked from is not an audience.
        await createNotification({
          ...notice,
          audience: { permission: 'control.change_requests' },
        });
      }
    });

    await logAudit({
      companyId,
      userId: user.id,
      action: 'CHANGE_REQUEST_RAISED',
      entity: 'Order',
      entityId: id,
      newData: {
        requestId: created.id, intent, changes: parsed.data.changes, reason: parsed.data.reason,
        ...(storedLines ? { lines: storedLines } : {}),
        ...(intent === 'CANCEL' ? { cancelReason: parsed.data.cancelReason } : {}),
      },
    });
    await db.orderNote.create({
      data: {
        companyId,
        orderId: id,
        authorId: user.id,
        kind: 'internal',
        body: `${INTENT_ASK_AR[intent]} — طلب: ${parsed.data.reason}`,
      },
    });

    return NextResponse.json(
      // `viaEditWindow`: the screen says «تم تطبيق التعديل» in the holder's words, and keeps the older sentences for everybody else.
      { request: created, orderStatus: order.confirmationStatus, readyToApply, viaEditWindow },
      { status: 201 }
    );
  } catch (error) {
    return apiErrorResponse(error);
  }
}
