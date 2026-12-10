import { NextResponse } from 'next/server';
import { notify } from '@/lib/notify';
import { db } from '@/lib/db';
import { requireContext } from '@/lib/geo-context';
import { ORDER_ACCESS_STATUS, assertOrderAccess } from '@/lib/rbac';
import { ORDER_WORK_DOOR } from '@/lib/order-work-door';
import { AlreadyBlocked, blockPhone } from '@/lib/blacklist';
import { CONFIRMATION_STATUSES, CONFIRMATION_STATUS_AR, FOLLOW_UP_REASONS, NO_ANSWER_CLOSE, NO_ANSWER_CLOSE_REASONS, REJECTION_REASONS, TERMINAL_CONFIRMATION_STATUSES, isValidTransition, type ConfirmationStatus } from '@/lib/confirmation-workflow';
import { logAudit } from '@/lib/audit';
import { apiError } from '@/lib/api-error';
import { can, authorize } from '@/lib/authorization';
import { endOrder } from '@/lib/order-cancel';
import { ON_OPEN_TROLLEY, ON_TROLLEY_AR, onOpenTrolley } from '@/lib/order-seal';
import { reserveOrderLines } from '@/lib/reservation';
import { emitAppEvent } from '@/lib/apps/events';
import { queueConversions } from '@/lib/conversions/emit';
import {
  needsContactFirst, CONTACT_FIRST_MESSAGE, needsRegionFirst, REGION_REQUIRED_MESSAGE, mustHoldToWork, NOT_HELD_MESSAGE,
  returnToThePool, returnsModeOn, returnedByHerOwnPress,
} from '@/lib/confirmation-queue';
import { DATE_RETURNED_REASON } from '@/lib/no-answer-returns';
import { announceEntryIssue, raiseWrongNumberIssue, WRONG_PHONE_REASON, type IssueOrder } from '@/lib/entry-issue';
import {
  OPEN_FOR_WRONG_NUMBER, WRONG_NUMBER_ISSUE_NOTE_AR, WRONG_NUMBER_REJECTION_NOTE_AR, wrongNumberEnd, wrongNumberSources, type WrongNumberEnd,
} from '@/lib/wrong-number';
import { callProofOn } from '@/lib/call-proof-switch';
import { assertCallProven, answerCallProofRefusal } from '@/lib/call-proof-guard';
import { CALL_PROOF_WORDS } from '@/lib/call-proof-words';
import { cadenceSince } from '@/lib/no-answer-cadence-switch';
import { confirmationRuleOnce, ruleAttempts, type ConfirmationRuleNumbers } from '@/lib/confirmation-rule-settings';
import { orderRuleOnce } from '@/lib/order-numbers';
import { queuePrioritySwitch } from '@/lib/queue-priority-switch';
import { CALL_REQUIRED_CODE, assertCallLoggedBeforeDecision } from '@/lib/call-before-decision';
import { logDeskRefusal } from '@/lib/desk-refusals';
import {
  TwinConfirmedRefusal, guardConfirmAgainstTwins, recordTwinAcknowledged, twinConfirmedBody, type ConfirmedTwin,
} from '@/lib/confirmed-twin';
import { VariantRequiredRefusal, assertVariantsChosen, variantRequiredBody } from '@/lib/variant-required';
import { missingForConfirm } from '@/lib/confirm-requirements';
import { missingBody } from '@/lib/required-before-confirm';
import { answerWinbackPriceRefusal, assertWinbackConfirmPrice, winbackRulesFor } from '@/lib/winback-confirm-guard';

/**
 * With «جدول المحاولات» on, the two no-answer close codes (`NO_ANSWER_CLOSE_REASONS`) are reasons only the system writes (the contact door closes at the fifth COUNTED attempt over two days, in its own transaction):
 * nobody can meet that rule by hand. Arabic in both keys, through an identifier — this door is a fixed door of `arabic-refusals.test.ts`.
 */
function noAnswerByHandAr(rule: ConfirmationRuleNumbers): string {
  // Request Q3b: the rule in force's attempts and days. The default (5 over two days) is main's sentence, letter for letter.
  const days = rule.minDays === 1 ? 'ولو بيوم واحد' : rule.minDays === 2 ? 'على يومين' : `على ${rule.minDays} أيام`;
  return `هالسبب النظام وحدو بيكتبو — بيسكّر الطلب لحالو بعد ${ruleAttempts(rule)} محاولات «لا يرد» محسوبة ${days}. اختر سبباً تانياً من القائمة.`;
}

/** The postponement cap's refusal — the rule in force's figure (request Q3b); with the default (2) it is main's sentence, letter for letter. */
function postponeLimitAr(max: number): string {
  return `هالطلب انأجّل ${max} مرات — ما بينأجّل مرة ${max === 2 ? 'تالتة' : 'كمان'}. اتصل فيه وخذ قرار: تأكيد أو رفض.`;
}

/**
 * Request C2: a date whose reason is «لا يرد» is refused while the plan is on, with this sentence and code. The postpone dialog does not offer the reason while the plan
 * is on (`NO_ANSWER_NOT_A_POSTPONE_HINT` in `postpone-reasons.ts` says why there).
 */
const NO_ANSWER_POSTPONE_AR = 'التأجيل بسبب «لا يرد» ممنوع — سجّلي «لا يرد» وبيرجع الطلب لحالو بموعده.';
const NO_ANSWER_POSTPONE_CODE = 'NO_ANSWER_NOT_A_POSTPONE';

/** The answer to a reason that is not on the list — one sentence, so the plan's code with the switch off can be answered with it byte for byte. */
const PICK_A_REASON_AR = 'اختر سبب الرفض من القائمة';

/**
 * POST /api/orders/[id]/confirmation — controlled confirmation workflow action.
 *
 * Body: {
 *   action: 'start' | 'contact_result' | 'confirm' | 'reject' | 'cancel' | 'schedule_follow_up' | 'resolve_follow_up'
 *   result?:        contact result (for contact_result)
 *   contactMethod?: for contact_result
 *   note?:          optional/required note
 *   nextFollowUpAt?: required for follow-up/postpone scheduling
 *   followUpReason?: structured follow-up reason
 *   rejectionReason?: structured reason (required for reject)
 *   acknowledgeTwin?: for confirm only — `true` says «I know this customer already has a confirmed order for the same product»
 *   expectedVersion: optimistic concurrency (mandatory — the version the client loaded)
 * }
 *
 * All transitions validated server-side; SUPER_ADMIN override requires reason + audit.
 */
/**
 * The confirmation states, in the words the screens already use. A refusal
 * that prints `FOLLOW_UP_REQUIRED` at somebody is a refusal in a second
 * language on top of the first.
 */
/*
 * THE ONE VOCABULARY, NOT A FIFTH COPY OF IT.
 *
 * The name stays `CONFIRMATION_AR` because the sentences below read it.
 * What changed is where the words come from: this copy said «قيد
 * المعالجة», «بحاجة متابعة», «مؤجَّل» and «مؤكَّد» where the rest of the
 * product says «قيد التأكيد», «يحتاج متابعة», «مؤجل» and «مؤكد».
 */
const CONFIRMATION_AR: Record<string, string> = CONFIRMATION_STATUS_AR;

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const { user, companyId, storeId, country } = await requireContext();
    // Request Q3b: the rule in force, asked at most ONCE for this press and only where a figure of it is needed (the plan's sentence, the postpone cap, the proof).
    // Request Q4d (21/11): FOR THIS ORDER — its own attempts and days, postpone cap and proof seconds when an owner's rule names its store, a product of its current
    // lines or its channel (`order-numbers.ts`). No such rule in the company: it is the base rule itself, and the order is not read again.
    const ruleNow = orderRuleOnce(db, companyId, id, confirmationRuleOnce(db, companyId));

    // Confirmation status authority (scope evaluated against the loaded order).
    // The work door: the order she holds is decided without «عرض الطلبات».
    const access = await assertOrderAccess(id, user, { companyId, storeId }, ORDER_WORK_DOOR);
    if (!access.allowed) {
      if (await isTheSecondHalfOfHerReturn(req, { companyId, orderId: id, userId: user.id })) return NextResponse.json(SECOND_HALF_ANSWER);
      return NextResponse.json({ error: 'الطلب غير موجود أو ليس بين يديك' }, { status: ORDER_ACCESS_STATUS[access.reason] });
    }
    const order = access.order;

    const confirmAuth = authorize(user, 'orders.confirm', order);
    if (!confirmAuth.allowed) {
      return NextResponse.json({ error: 'لا تملك صلاحية تغيير حالة التأكيد' }, { status: 403 });
    }

    /*
     * AN AGENT WORKS ONLY THE ORDER SHE HOLDS (the owner, 1/11) — see `mustHoldToWork`. Asked before anything is read from the body,
     * for EVERY action: an agent who could `confirm` an order nobody held, from the orders list, also left it with no holder, no
     * stage and no contact rule (`needsContactFirst` binds only a holder). Whoever can take or hand out any order (`orders.unlock`,
     * `orders.assign`) is not bound — and `confirmation.supervise` does NOT excuse anybody: the live agent role holds it.
     */
    if (mustHoldToWork((permission) => can(user, permission)) && order.claimedById !== user.id) {
      if (await isTheSecondHalfOfHerReturn(req, { companyId, orderId: id, userId: user.id })) return NextResponse.json(SECOND_HALF_ANSWER);
      await logDeskRefusal({ companyId, storeId, userId: user.id, orderId: id, code: 'NOT_HELD', door: 'confirmation' });
      return NextResponse.json({ error: NOT_HELD_MESSAGE, errorAr: NOT_HELD_MESSAGE, code: 'NOT_HELD' }, { status: 403 });
    }

    // ── Editing-lock enforcement: an ACTIVE foreign lock blocks edits ──
    // (users with orders.unlock may bypass, same as the generic PATCH)
    const lockActive =
      order.lockedById &&
      order.lockExpiresAt &&
      new Date(order.lockExpiresAt).getTime() > Date.now();
    if (lockActive && order.lockedById !== user.id && !can(user, 'orders.unlock')) {
      const holder = await db.user.findUnique({ where: { id: order.lockedById! }, select: { name: true } });
      return NextResponse.json(
        {
          error: `${holder?.name ?? 'موظف آخر'} يعمل على هذا الطلب الآن — انتظر حتى يتركه`,
          errorAr: `هذا الطلب يتم تعديله حالياً بواسطة ${holder?.name ?? 'مستخدم آخر'}.`,
          code: 'ORDER_LOCKED',
          locked: true,
          lockedBy: holder?.name ?? null,
        },
        { status: 423 }
      );
    }

    const body = await req.json();
    const {
      action, result, note, nextFollowUpAt, followUpReason, preferredTime,
      rejectionReason: sentRejectionReason, rejectionNote, expectedVersion, parcelInHand, acknowledgeTwin,
    } = body as {
      action?: string; result?: string; contactMethod?: string; note?: string;
      nextFollowUpAt?: string; followUpReason?: string; preferredTime?: string;
      rejectionReason?: string; rejectionNote?: string; expectedVersion?: number;
      /** «الطرد بين يديّ…» — a person's word that a packed parcel's box was opened. */
      parcelInHand?: boolean;
      /** «طلب تاني فعلاً» — her word, for `confirm` only, that she knows the customer has a confirmed twin. Only `true` counts. */
      acknowledgeTwin?: boolean;
    };

    // A wrong number that ends as a rejection writes its own reason (below); every other path keeps the one the person sent.
    let rejectionReason = sentRejectionReason;
    // «رقم خاطئ» (item D): which end the order's source picks — null for every other action and result.
    let wrongNumber: WrongNumberEnd | null = null;

    if (!action) return NextResponse.json({ error: 'لم يُحدَّد الإجراء' }, { status: 400 });

    /*
     * ── «لازم قبل التأكيد» — THE STORE'S OWN LIST, SAID ONCE (card v2, Part 5) ──
     *
     * Only for a store whose owner wrote a list (`missingForConfirm` answers null otherwise, and the guards below refuse as they always did — each with its own sentence).
     * With a list, a yes that lacks anything on it is refused whole, naming EVERYTHING that is missing, before any other guard speaks: «ما بينأكد — ناقص: المنطقة، العنوان».
     * Nothing is read from the body beyond the action, written or reserved.
     */
    if (action === 'confirm') {
      const missing = await missingForConfirm(db, {
        companyId,
        storeId: order.storeId ?? storeId,
        decider: user,
        order: {
          id: order.id,
          claimedAt: order.claimedAt ?? null,
          regionId: order.regionId ?? null,
          deliveryArea: order.deliveryArea ?? null,
          // Read only when the store's list asks for the address.
          address: order.deliveryAddress ?? (async () => (await db.customer.findUnique({ where: { id: order.customerId }, select: { address: true } }))?.address ?? null),
        },
      });
      if (missing && missing.length > 0) {
        return NextResponse.json(missingBody(missing), { status: 409 });
      }
    }

    /*
     * ── THE CONTACT COMES FIRST ──
     *
     * Checked HERE, before the action switch, because the rule is about
     * every disposal of a held order and not about any one of them: an
     * agent who can reach `confirm` without it can reach «تأجيل» without
     * it too, and «تأجيل» is the one that cost an hour and a half of work
     * (see `needsContactFirst`).
     *
     * The count and not the rows: the route never needs the attempts
     * themselves, and «does any exist» is one index read.
     */
    if (
      needsContactFirst({
        action,
        // A result that carries a date is also a postponement (RV5) — see `needsContactFirst`.
        schedulesFollowUp: !!nextFollowUpAt,
        // A reject for a reason that needs no word with the customer is not bound (the owner, 30/10).
        rejectionReason,
        isHolder: order.claimedById === user.id,
        hasAttempt:
          (await db.orderContactAttempt.count({ where: { orderId: order.id }, take: 1 })) > 0,
      })
    ) {
      // With «إثبات المكالمات» on, «أو اكبس لا يرد» is no longer a way out of this refusal — the copy says «اتصال» (the constant keeps its text for OFF).
      const contactFirstWords = (await callProofOn(db, companyId)) ? CALL_PROOF_WORDS.contactFirstV2 : CONTACT_FIRST_MESSAGE;
      await logDeskRefusal({ companyId, storeId, userId: user.id, orderId: id, code: 'CONTACT_FIRST', door: 'confirmation' });
      return NextResponse.json(
        {
          error: contactFirstWords,
          errorAr: contactFirstWords,
          code: 'CONTACT_FIRST',
        },
        { status: 409 }
      );
    }

    /*
     * ── NO YES AND NO NO WITHOUT HER OWN LOGGED CONTACT SINCE HER CLAIM (owner, 2026-12-08, «call logging» C1) ──
     *
     * `needsContactFirst` above asks «does ANY attempt exist» — a press of «اتصال» by anybody, ever. This asks the owner's rule: did SHE log a call, a WhatsApp
     * attempt or «الزبون ع الخط» on this order since her current claim (`call-before-decision.ts`). Bots never come through this door; the key
     * `orders.decide_without_call` and the store's switch (ON by default) lift it. Asked only for the two decisions it is about, before anything is read from the
     * order or written.
     */
    if (action === 'confirm' || action === 'reject') {
      const refused = await assertCallLoggedBeforeDecision(db, {
        decider: user,
        companyId,
        storeId: order.storeId ?? storeId,
        order: { id: order.id, claimedAt: order.claimedAt ?? null },
        decision: action === 'confirm' ? 'CONFIRM' : 'REJECT',
        rejectionReason,
      });
      if (refused) {
        await logDeskRefusal({ companyId, storeId, userId: user.id, orderId: id, code: CALL_REQUIRED_CODE, door: 'confirmation' });
        return NextResponse.json(refused.body, { status: refused.status });
      }
    }

    const from = order.confirmationStatus as ConfirmationStatus;
    const now = new Date();

    // ── Action → target status + validation ──
    let target: ConfirmationStatus | null = null;
    const updateData: Record<string, unknown> = {};

    switch (action) {
      case 'start': {
        // Claimed owner may mark processing
        if (from !== 'NEW') {
          return NextResponse.json({ error: `لا يمكن البدء من حالة «${CONFIRMATION_AR[from] ?? from}»` }, { status: 400 });
        }
        if (order.claimedById !== user.id && !authorize(user, 'orders.edit', order).allowed) {
          return NextResponse.json({ error: 'اسحب الطلب أولاً — لا يمكن العمل على طلب ليس بين يديك' }, { status: 403 });
        }
        target = 'IN_PROGRESS';
        break;
      }
      case 'contact_result': {
        /*
         * The same permission the contact-attempts door now asks for, and
         * for the same reason: this action records what happened on a
         * call. It rode on `orders.confirm` — «may change the confirmation
         * status» — which is a different act with a different risk, and
         * the owner could not separate them from «الصلاحيات».
         */
        if (!can(user, 'orders.contact_log')) {
          return NextResponse.json(
            { error: 'لا تملك صلاحية تسجيل نتيجة الاتصال.', code: 'CONTACT_LOG_NOT_ALLOWED' },
            { status: 403 }
          );
        }
        // Records result on the attempt just logged; updates workflow state
        if (!result || !['ANSWERED', 'NO_ANSWER', 'BUSY', 'WRONG_NUMBER', 'CALLBACK_REQUESTED', 'OTHER'].includes(result)) {
          return NextResponse.json({ error: 'نتيجة الاتصال غير صالحة' }, { status: 400 });
        }
        if (result === 'ANSWERED') target = 'IN_PROGRESS';
        else if (result === 'NO_ANSWER') target = 'NO_ANSWER';
        else if (result === 'BUSY') target = 'NO_ANSWER';
        else if (result === 'WRONG_NUMBER') {
          /*
           * A WRONG NUMBER IS NOT A NO-ANSWER (the owner, item D): by the order's source it goes to an entry issue (the number gets fixed, then the order is
           * NEW again) or it is REJECTED as «رقم خاطئ» through `endOrder`. Never `NO_ANSWER`, so it counts toward no plan and no close (`wrong-number.ts`).
           */
          wrongNumber = wrongNumberEnd(order, await wrongNumberSources(companyId));
          if (wrongNumber === 'REJECT') {
            target = 'REJECTED';
            rejectionReason = 'WRONG_NUMBER';
            updateData.rejectionReason = 'WRONG_NUMBER';
            updateData.rejectionNote = WRONG_NUMBER_REJECTION_NOTE_AR;
          }
        }
        else if (result === 'CALLBACK_REQUESTED') target = 'FOLLOW_UP_REQUIRED';
        else target = 'FOLLOW_UP_REQUIRED';
        break;
      }
      case 'confirm': {
        /*
         * NO GOVERNORATE, NO YES (the owner, 30/10) — see `needsRegionFirst`. Asked of the order's own `regionId`, before
         * anything is decided, reserved or written, and of EVERYONE: the override (`orders.unlock`) does not reach it,
         * because the fee cannot be priced whoever pressed the button.
         */
        if (needsRegionFirst(order)) {
          return NextResponse.json(
            { error: REGION_REQUIRED_MESSAGE, errorAr: REGION_REQUIRED_MESSAGE, code: 'REGION_REQUIRED' },
            { status: 409 }
          );
        }
        target = 'CONFIRMED';
        break;
      }
      case 'reject': {
        target = 'REJECTED';
        // The same question «cancel» asks below, answered by the same helper
        // (`endOrder`, further down): a reject writes the same dead end and
        // drops the same reservation, so with the override (orders.unlock) it
        // could free the units of a parcel already labelled or on a trolley.
        if (!rejectionReason || !(REJECTION_REASONS as readonly string[]).includes(rejectionReason)) {
          return NextResponse.json({ error: PICK_A_REASON_AR }, { status: 400 });
        }
        // The switch is asked ONLY for this action and these two reasons: nothing else on this door reads it. Off, or unreadable: the old code is accepted exactly as it always was.
        if ((NO_ANSWER_CLOSE_REASONS as readonly string[]).includes(rejectionReason)) {
          if (await cadenceSince(db, companyId)) {
            const NO_ANSWER_BY_HAND_AR = noAnswerByHandAr(await ruleNow());
            return NextResponse.json({ error: NO_ANSWER_BY_HAND_AR, errorAr: NO_ANSWER_BY_HAND_AR, code: 'SYSTEM_ONLY_REASON' }, { status: 409 });
          }
          // «خمس محاولات» belongs to the plan and did not exist before it: with the plan off a hand that sends it gets the answer any unknown value always got.
          if (rejectionReason === NO_ANSWER_CLOSE.five.reason) {
            return NextResponse.json({ error: PICK_A_REASON_AR }, { status: 400 });
          }
        }
        if (rejectionReason === 'OTHER' && (!note || note.trim().length < 5)) {
          return NextResponse.json({ error: 'سبب الرفض «أخرى» يحتاج ملاحظة — خمسة أحرف على الأقل' }, { status: 400 });
        }
        updateData.rejectionReason = rejectionReason;
        updateData.rejectionNote = rejectionNote?.trim() || null;
        break;
      }
      case 'schedule_follow_up': {
        target = nextFollowUpTarget(from);
        if (!target) {
          return NextResponse.json({ error: `لا يمكن جدولة متابعة من حالة «${CONFIRMATION_AR[from] ?? from}»` }, { status: 400 });
        }
        break;
      }
      case 'resolve_follow_up': {
        // Any active employee on the order resolves the pending follow-up
        if (!order.nextFollowUpAt || order.followUpStatus === 'COMPLETED' || order.followUpStatus === 'CANCELLED') {
          return NextResponse.json({ error: 'لا متابعة قائمة على هذا الطلب لتُغلَق' }, { status: 400 });
        }
        break;
      }
      case 'cancel': {
        // Cancelling has a key of its own (PR-6): `orders.cancel`, given by the migration to everybody who held
        // `orders.unlock` — the key it used to ride on — so nobody lost it and nobody gained it.
        if (!can(user, 'orders.cancel')) {
          return NextResponse.json({ error: 'الإلغاء للمدير وحده' }, { status: 403 });
        }
        // The gate is `endOrder`'s, below: until the press of «إغلاق الشحنة —
        // سُلّمت للشركة» the order is still ours; after it a cancel is a request
        // that tells the company (contract invariant 4, as moved by M6).
        if (!note || note.trim().length < 5) {
          return NextResponse.json({ error: 'الإلغاء يحتاج سبباً — خمسة أحرف على الأقل' }, { status: 400 });
        }
        target = 'CANCELLED';
        break;
      }
      default:
        return NextResponse.json({ error: 'إجراء غير معروف' }, { status: 400 });
    }

    // A win-back under its store's new rules: «تأكيد» is only on an offer the server priced — asked inside the confirming transaction below. Null for every other order.
    const winbackRules = await winbackRulesFor(db, companyId, order, now);

    // Follow-up scheduling validation (POSTPONED / FOLLOW_UP_REQUIRED / future contact)
    const followUpDate: Date | null = null;
    if (action === 'schedule_follow_up' || (action === 'contact_result' && nextFollowUpAt)) {
      /*
       * REQUEST C2 (18/11): «لا يرد» IS NEVER A POSTPONEMENT WHILE THE PLAN IS ON. A date whose reason is «لا يرد» used to be a way round the five attempts — it counted
       * no attempt and came back as a customer's promise ahead of the retries. With «إثبات المكالمات وجدول المحاولات» on it is refused before anything is read or
       * written: she records «لا يرد» and the plan brings the order back at its due. The plan off (or unreadable): asked of nothing, as on main.
       */
      if (nextFollowUpAt && followUpReason === 'NO_ANSWER' && (await cadenceSince(db, companyId))) {
        await logDeskRefusal({ companyId, storeId, userId: user.id, orderId: id, code: NO_ANSWER_POSTPONE_CODE, door: 'confirmation' });
        return NextResponse.json(
          { error: NO_ANSWER_POSTPONE_AR, errorAr: NO_ANSWER_POSTPONE_AR, code: NO_ANSWER_POSTPONE_CODE },
          { status: 409 }
        );
      }
      if (nextFollowUpAt) {
        const d = new Date(nextFollowUpAt);
        if (isNaN(d.getTime())) return NextResponse.json({ error: 'تاريخ المتابعة غير صالح' }, { status: 400 });
        if (d.getTime() < now.getTime() - 60_000) {
          return NextResponse.json({ error: 'موعد المتابعة يجب أن يكون في المستقبل' }, { status: 400 });
        }
        updateData.nextFollowUpAt = d;
        // Postpone details the confirmation screen shows back to the agent:
        // when the customer asked for, and how often they have asked.
        /*
         * EVERY DATE IS COUNTED, WHATEVER STATUS IT LANDS ON. The count and the cap used to be asked of «مؤجل» alone, so a date saved from «لا يرد»
         * (which lands «متابعة»), or moved on a «متابعة», was never counted: the cap of two had a way round it and no end. The one date that is not
         * a postponement of the customer's is a «لا يرد» retry that lands elsewhere than «مؤجل» (the plan off — with it on that reason is refused above).
         */
        const countsAsPostponement = target === 'POSTPONED' || followUpReason !== 'NO_ANSWER';
        if (countsAsPostponement) {
          // Step D2 (spec: «Postponed max 2»): with «أولوية الطابور» on, an order already postponed twice is not postponed a third time — the customer's answer is a decision, not another date.
          // Request C2 (18/11): with «إثبات المكالمات وجدول المحاولات» on the cap holds WHATEVER «أولوية الطابور» says (the plan is asked first; off, the line is main's).
          if ((await cadenceSince(db, companyId)) || (await queuePrioritySwitch(db, companyId)).enabled) {
            const seen = await db.order.findFirst({ where: { id, companyId }, select: { postponeCount: true } });
            const { postponeMax } = await ruleNow();
            if ((seen?.postponeCount ?? 0) >= postponeMax) {
              await logDeskRefusal({ companyId, storeId, userId: user.id, orderId: id, code: 'POSTPONE_LIMIT', door: 'confirmation' });
              return NextResponse.json({ error: postponeLimitAr(postponeMax), code: 'POSTPONE_LIMIT' }, { status: 409 });
            }
          }
          updateData.postponeCount = { increment: 1 };
        }
        if (target === 'POSTPONED') {
          updateData.postponedUntil = d;
          if (typeof preferredTime === 'string' && preferredTime.trim()) {
            updateData.postponePreferredTime = preferredTime.trim().slice(0, 40);
          }
        }
        updateData.followUpStatus = 'SCHEDULED';
        updateData.followUpReason =
          followUpReason && (FOLLOW_UP_REASONS as readonly string[]).includes(followUpReason)
            ? followUpReason
            : 'OTHER';
      } else if (target === 'POSTPONED' || target === 'FOLLOW_UP_REQUIRED') {
        return NextResponse.json(
          { error: 'التأجيل والمتابعة يحتاجان موعداً — بلا موعد يختفي الطلب ولا يُعيده شيء' }, { status: 400 }
        );
      }
    }

    // ── Transition validation (backend-enforced; frontend is UX only) ──
    // Self-transitions (from === to) are allowed for re-scheduling semantics —
    // e.g. re-postponing an already POSTPONED order must not 409.
    if (target && !isValidTransition(from, target) && from !== target) {
      // SUPER_ADMIN override path requires reason; recorded as workflow override
      const isOverride = can(user, 'orders.unlock') && note && note.trim().length >= 5;
      if (!isOverride) {
        return NextResponse.json(
          {
            error: `لا يمكن الانتقال من «${CONFIRMATION_AR[from] ?? from}» إلى «${CONFIRMATION_AR[target] ?? target}»`,
            // In Arabic, the two states in the screen's own words — the English codes were all the agent was shown.
            errorAr: `لا يمكن الانتقال من «${CONFIRMATION_AR[from] ?? from}» إلى «${CONFIRMATION_AR[target] ?? target}» — هذا الإجراء غير مسموح على حالة الطلب الآن.`,
            code: 'INVALID_TRANSITION',
          },
          { status: 409 }
        );
      }
    }

    /*
     * ── NOTHING MOVES AN ORDER OFF «CONFIRMED» WHILE IT SITS ON AN OPEN TROLLEY (the owner's ruling 4/11 overturns M6 here) ──
     *
     * The override above (`orders.unlock` with a reason) passes transitions the table refuses — CONFIRMED → FOLLOW_UP_REQUIRED by
     * «CALLBACK_REQUESTED», CONFIRMED → IN_PROGRESS by «ANSWERED» — and a follow-up or postponement date rides on several actions.
     * On a trolley still being filled either one leaves an unconfirmed (or postponed) order on it, and the press then hands that
     * order to the courier. So, before any write: a target other than CONFIRMED, or any date, is refused ON_OPEN_TROLLEY. The
     * trolley is read like every other door's (one it names but nobody can read is an open one). An ending (CANCELLED,
     * REJECTED) is `endOrder`'s, which asks the same question on its own read; a plain «confirm» changes nothing the press reads.
     */
    const movesOffConfirmed = !!target && target !== 'CONFIRMED' && target !== 'CANCELLED' && target !== 'REJECTED';
    const writesADate = updateData.nextFollowUpAt !== undefined || updateData.postponedUntil !== undefined;
    if (order.shippingBatchId && (movesOffConfirmed || writesADate)) {
      const trolley = await db.shippingBatch.findFirst({ where: { id: order.shippingBatchId, companyId }, select: { status: true } });
      if (onOpenTrolley({ shippingBatchId: order.shippingBatchId, batchStatus: trolley?.status ?? null })) {
        return NextResponse.json({ error: ON_TROLLEY_AR, errorAr: ON_TROLLEY_AR, code: ON_OPEN_TROLLEY }, { status: 409 });
      }
    }

    // ── Optimistic concurrency: expectedVersion is MANDATORY (same as PATCH) ──
    // Omitting it would silently disable lost-update protection on this write.
    if (typeof expectedVersion !== 'number') {
      return NextResponse.json(
        {
          error: 'تعذّر الحفظ — أعد فتح الطلب وحاول ثانية',
          errorAr: 'يلزم تمرير رقم النسخة (expectedVersion) لتحديث حالة التأكيد.',
          code: 'VERSION_REQUIRED',
        },
        { status: 400 }
      );
    }
    const versionGuard = { version: expectedVersion };

    /*
     * «رقم خاطئ» → ISSUE: one transaction — the OPEN issue, the order out of the hand and back to NEW, the status line — at the version she read. The same open
     * states `NO_ANSWER` was reachable from (a confirmed order stays the refusal it was); an order that already has an open issue is refused as the issues door does.
     * Nothing here prices, cancels or creates an order, and no model is asked.
     */
    if (wrongNumber === 'ISSUE') {
      if (!OPEN_FOR_WRONG_NUMBER.includes(from)) {
        return NextResponse.json(
          {
            error: `لا يمكن الانتقال من «${CONFIRMATION_AR[from] ?? from}» إلى «${CONFIRMATION_AR.NO_ANSWER}»`,
            errorAr: `لا يمكن الانتقال من «${CONFIRMATION_AR[from] ?? from}» إلى «${CONFIRMATION_AR.NO_ANSWER}» — هذا الإجراء غير مسموح على حالة الطلب الآن.`,
            code: 'INVALID_TRANSITION',
          },
          { status: 409 }
        );
      }
      const issueOrder: IssueOrder = {
        id, storeId: order.storeId, orderNumber: order.orderNumber, moderatorId: order.moderatorId ?? null, winbackListUserId: order.winbackListUserId ?? null,
      };
      const raised = await raiseWrongNumberIssue({
        companyId, order: issueOrder, raisedById: user.id, role: user.role, from, expectedVersion, noteAr: WRONG_NUMBER_ISSUE_NOTE_AR,
      });
      if (!raised) {
        return NextResponse.json({ error: 'هذا الطلب معلَّم أصلاً «رقم غلط — بانتظار التصحيح»', code: 'ISSUE_OPEN' }, { status: 409 });
      }
      await announceEntryIssue({ companyId, userId: user.id, order: issueOrder, issueId: raised.id, reason: WRONG_PHONE_REASON });
      await logAudit({
        companyId, userId: user.id, action: 'WRONG_NUMBER_TO_ISSUE',
        entity: 'Order', entityId: id,
        previousData: { confirmationStatus: from },
        newData: { issueId: raised.id, action, result },
      });
      return NextResponse.json({ success: true, order: await db.order.findUnique({ where: { id } }), wrongNumber: 'ISSUE' });
    }

    // ── Compose the update ──
    if (target) updateData.confirmationStatus = target;
    // Keep legacy combined status synchronized for list compatibility
    if (target === 'CONFIRMED') {
      updateData.status = 'CONFIRMED';
      updateData.confirmedAt = order.confirmedAt ?? now;
      updateData.confirmedById = user.id;
    } else if (target === 'REJECTED') {
      updateData.status = 'REJECTED';
    } else if (target === 'CANCELLED') {
      updateData.status = 'CANCELLED';
    }

    // Terminal decisions resolve any pending follow-up — folded into the same
    // update/transaction instead of a second unguarded write.
    if ((action === 'confirm' || action === 'reject') &&
        order.nextFollowUpAt && (!order.followUpStatus || order.followUpStatus === 'SCHEDULED')) {
      updateData.followUpStatus = 'COMPLETED';
      updateData.followUpResolvedAt = now;
      updateData.followUpResolvedById = user.id;
    }

    updateData.version = { increment: 1 };

    /**
     * AN ORDER THAT ENDS GOES THROUGH THE ONE HELPER.
     *
     * Reject and cancel are the same ending (and the same reservation
     * release), so they ask the same gate, take the parcel off a trolley,
     * count the customer's cancellation and — for a cancel — tell System 7,
     * exactly as the stand-down, the shipping screen and the PATCH do.
     */
    if (target === 'REJECTED' || target === 'CANCELLED') {
      const { version: _next, ...columns } = updateData;
      void _next;
      const ended = await endOrder({
        orderId: id,
        companyId,
        storeId: null,
        by: { id: user.id, name: user.name, role: user.role },
        door: 'CONFIRMATION',
        kind: 'CANCEL',
        endAs: target,
        data: columns,
        logNote: note?.trim() || rejectionReason || null,
        noteBody: null,
        expectedVersion,
        parcelInHand: parcelInHand === true,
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
    } else {
      /*
       * «الطلب يرجع للطابور فوراً» — A DATE SHE SAVES TAKES THE ORDER OUT OF HER HAND (the owner, 9/11). A postponement, «اتصل لاحقاً»,
       * or a result that carries a date: the order goes back to the shared queue in the same transaction as the write, and is ready AT its
       * date. Only the HOLDER's press (a supervisor setting a date on a colleague's order lets nothing go), and only with the mode on:
       * it is asked of the switches only when a date is being saved at all. The write below is untouched — status and dates are what the
       * action made them — and `returnToThePool` is conditional, so an order that moved in the same instant is left where it is.
       */
      // F12: a row of her PRIVATE win-back list stays on her list — a date never sends it to the pool.
      const releasesOnDate = writesADate && order.claimedById === user.id && !order.winbackListUserId && (await returnsModeOn(db, companyId));
      /*
       * «إثبات المكالمات» (step A of Confirmation Center v2) — two ways onto «لا يرد» that must not be a side door around the thirty seconds, asked only with the
       * company switch on (read here, and only when one of the two applies — no other action pays for the read):
       *   · `contact_result` that lands on «لا يرد» (NO_ANSWER, BUSY, and WRONG_NUMBER, which maps there too): the second half of a pair whose first half, the attempt
       *     line, already passed the proof at the contact door — here her own newest outcome line must be that result (`STATUS`);
       *   · a date saved with the reason «لا يرد» (`schedule_follow_up`, or a `contact_result` that is not itself a «لا يرد»): no line is written here, so it asks the
       *     proof itself (`ATTEMPT`) — otherwise «اتصال» then the postpone dialog's «لا يرد — إعادة المحاولة لاحقاً» would release the order with no wait.
       * Not asked of a supervisor's audited override — the exit this door already has: the transition table refused the move and an `orders.unlock` holder carried it with a written reason of five characters. Asked inside the
       * transaction below, before its first write; a refusal is a sentinel answered in the `catch`, nothing written.
       */
      const statusGuarded = action === 'contact_result' && target === 'NO_ANSWER';
      const reasonGuarded =
        !statusGuarded && !!nextFollowUpAt && followUpReason === 'NO_ANSWER' && (action === 'schedule_follow_up' || action === 'contact_result');
      // Only when the override was ACTUALLY used — the transition table refused the move and an `orders.unlock` holder carried it with a written reason (the exit above). A note on a valid move exempts nothing.
      const noteOverride =
        !!target && !isValidTransition(from, target) && from !== target && can(user, 'orders.unlock') && !!note && note.trim().length >= 5;
      const proofOn = (statusGuarded || reasonGuarded) && !noteOverride ? await callProofOn(db, companyId) : false;
      // The rule's proof seconds, read BEFORE the transaction (only the ATTEMPT question measures them; the STATUS one asks for her line, not the seconds).
      const proofSeconds = proofOn && !statusGuarded ? (await ruleNow()).proofSeconds : undefined;
      await db.$transaction(async (tx) => {
        if (proofOn) {
          await assertCallProven(tx, {
            companyId,
            orderId: id,
            employeeId: user.id,
            claimedAt: order.claimedAt ?? null,
            result: statusGuarded ? result! : 'NO_ANSWER',
            door: statusGuarded ? 'STATUS' : 'ATTEMPT',
            proofSeconds,
          });
        }
        /*
         * ── THE SECOND «نعم» FOR THE SAME CUSTOMER (the owner, 2/11) ──
         *
         * «الزبون بعت طلبو 3 مرات، عندي 3 بنات تأكيد، كل طلب سحبتو بنت مختلفة، بنزلو 3 طلبات مؤكدة». Three agents each held their own
         * copy, each was told nothing about the other two, and each confirmed. So `confirm` — and only `confirm` — asks, as the
         * FIRST thing this transaction does and before any write, whether this customer already has a confirmed order for the same
         * product that the courier has not taken (`guardConfirmAgainstTwins`: the per-customer lock, THEN the read — two agents
         * pressing at once queue at the lock and the second reads the first's yes).
         *
         * Every refusal above stays where it was and in its order: permission, the holder rule, the edit lock, contact-first,
         * region-first, the transition table, `expectedVersion`. This is the last question, asked after them and before the first write.
         * A replacement or a win-back is a repeat on purpose and is not asked.
         *
         * With twins and no word from her: nothing is written and the answer is 409 `TWIN_CONFIRMED` (a sentinel thrown here and
         * answered in the `catch`, never a 500). With `acknowledgeTwin: true`: the yes goes through and one history row records
         * that she knew, in her name, with the numbers she was told.
         */
        let knew: ConfirmedTwin[] = [];
        // NO YES WITHOUT EVERY PIECE'S SIZE AND COLOUR (the owner, 2026-12-07): the product's own variant definition decides, and
        // a product without variants is not asked. Nothing has been written yet.
        if (target === 'CONFIRMED') await assertVariantsChosen(tx, companyId, id);
        if (action === 'confirm') {
          const twins = await guardConfirmAgainstTwins(tx, {
            companyId,
            order: {
              id,
              customerId: order.customerId,
              productId: order.productId,
              storeId: order.storeId,
              replacesOrderId: order.replacesOrderId,
            },
            now,
          });
          if (twins.length > 0) {
            if (acknowledgeTwin !== true) throw new TwinConfirmedRefusal(twins);
            knew = twins;
          }
          // The quality gate of a win-back under the new rules: the offer she picked, at the price the server computes now — or no yes.
          if (winbackRules) {
            await assertWinbackConfirmPrice(tx, { companyId, orderId: id, policy: winbackRules, minorUnit: country.minorUnit, currencyCode: country.currencyCode, now });
          }
        }

        const res = await tx.order.updateMany({
          where: { id, companyId, ...versionGuard },
          data: updateData,
        });
        if (res.count !== 1) {
          throw new Error('VERSION_CONFLICT: This order was updated by another user. Please refresh before saving.');
        }
        if (knew.length > 0) {
          await recordTwinAcknowledged(tx, { companyId, orderId: id, userId: user.id, twins: knew });
        }

        // ── Reservation follows the decision, inside THIS transaction ──
        // Confirming reserves every line. Rejecting or cancelling releases
        // them — in `endOrder`, in its own transaction, so stock is never
        // held by a dead order.
        if (target === 'CONFIRMED') {
          await reserveOrderLines(tx, id, { allowNegativeStock: country.allowNegativeStock });
        }

        // ── Logs: StatusLog (always on transition) + Activity ──
        if (target && target !== from) {
          await tx.orderStatusLog.create({
            data: {
              companyId, orderId: id, statusType: 'CONFIRMATION',
              previousValue: from, newValue: target,
              changedById: user.id, changedByRole: user.role,
              note: note?.trim() || rejectionReason || null,
            },
          });
          await tx.orderActivity.create({
            data: {
              companyId, orderId: id, userId: user.id,
              action: 'STATUS_CHANGED', previousStatus: from, newStatus: target,
              metadata: JSON.stringify({ by: user.name, role: user.role, workflow: 'CONFIRMATION' }),
            },
          });
        }
        if (releasesOnDate) {
          await returnToThePool(tx, { companyId, orderId: id, holderId: user.id, reason: DATE_RETURNED_REASON });
        }
        return res;
      });
    }
    await logAudit({
      companyId, userId: user.id,
      action: target === 'CONFIRMED' ? 'ORDER_CONFIRMED' : target === 'REJECTED' ? 'ORDER_REJECTED' : 'CONFIRMATION_WORKFLOW_ACTION',
      entity: 'Order', entityId: id,
      previousData: { confirmationStatus: from, nextFollowUpAt: order.nextFollowUpAt },
      newData: { confirmationStatus: target, rejectionReason, followUpReason, action },
    });

    /**
     * A FAKE ORDER IS A PHONE, NOT JUST A ROW.
     *
     * The blacklist was complete — the model, the release-only history, and
     * enforcement on all four intake doors: the direct order, the AI intake,
     * the storefront and Telegram. Nothing ever put anybody ON it except a
     * person opening `/control/blacklist` and typing a number.
     *
     * So the moment somebody actually identifies a fake — «طلب وهميّ», the
     * one rejection reason that accuses nobody of changing their mind — the
     * work of stopping the next one was a separate errand, on another
     * screen, that nobody remembers after the twentieth call of the day.
     * The list stayed empty and the same number ordered again on Tuesday.
     *
     * ONLY `FAKE_ORDER`. A wrong number is our typing, an entry error is our
     * own mistake, and «لا يريد المنتج» is a customer exercising a choice —
     * none of the three is a reason to stop somebody buying. This is the
     * code whose whole meaning is «there is no real order here».
     *
     * Blocking never fails the rejection. The order was rejected; that is
     * recorded and committed. If the phone is already blocked, or is not a
     * phone we can canonicalise, the rejection still stands — and the block
     * is releasable in one click on the screen that always owned it.
     */
    if (target === 'REJECTED' && rejectionReason === 'FAKE_ORDER') {
      /**
       * Read here, not off `order`. `assertOrderAccess` loads the order's
       * own columns and no relations, so `order.customer` is undefined —
       * reaching for it would have made this whole branch a silent no-op
       * that typechecks perfectly.
       */
      const customer = await db.customer.findUnique({
        where: { id: order.customerId },
        select: { phone: true, fullName: true },
      });
      if (customer?.phone) {
        try {
          await blockPhone(db, {
            companyId,
            phone: customer.phone,
            name: customer.fullName ?? null,
            reason: `طلب وهميّ — ${order.orderNumber}${rejectionNote?.trim() ? `: ${rejectionNote.trim()}` : ''}`,
            blockedById: user.id,
          });
          await logAudit({
            companyId, userId: user.id, action: 'CUSTOMER_BLOCKED_ON_FAKE_ORDER',
            entity: 'Order', entityId: id,
            newData: { phone: customer.phone, orderNumber: order.orderNumber },
          });
        } catch (e) {
          // Already blocked is the ordinary case on a second fake from the
          // same number, and is not a failure of anything.
          if (!(e instanceof AlreadyBlocked)) {
            console.warn('blocking on fake order failed:', e);
          }
        }
      }
    }

    const fresh = await db.order.findUnique({ where: { id } });

    // Tell the installed apps, after the commit. Confirming is when a lead
    // becomes an order somebody will act on, which is the moment most
    // integrations actually care about.
    if (target === 'CONFIRMED') {
      // A cancellation is announced by `endOrder`, from the one place every
      // cancel door goes through — never twice, and never from here.
      await emitAppEvent(companyId, 'order.confirmed', {
        orderId: id,
        orderNumber: fresh?.orderNumber ?? null,
        confirmationStatus: target,
        previousStatus: from,
        total: Number(fresh?.totalAmount ?? 0),
        currency: fresh?.currency ?? null,
      });
    }

    // A confirmed order is the seller's second choice of conversion moment:
    // truer than a form submission, and still not money in hand.
    if (target === 'CONFIRMED') {
      await queueConversions(companyId, 'order.confirmed', id);
    }

    // A confirmation outcome goes to this store's confirmation supervisors
    // and to the moderator who entered the order (their commission rides on
    // it), never to the agent who just decided it. After commit; never
    // throws.
    if (target && (target === 'CONFIRMED' || target === 'REJECTED' || target === 'CANCELLED')) {
      notify({
        companyId,
        storeId: order.storeId ?? storeId,
        audience: { permission: 'confirmation.supervise', userIds: [order.moderatorId] },
        actorId: user.id,
        title: target === 'CONFIRMED' ? 'تأكيد طلب' : target === 'REJECTED' ? 'رفض طلب' : 'إلغاء طلب',
        message: `الطلب #${order.orderNumber} أصبح بالحالة ${target} بواسطة ${user.name}.`,
        type: 'SYSTEM_ALERT',
        link: `/orders?highlight=${order.id}`,
        orderId: order.id,
      });
    }

    return NextResponse.json({ success: true, order: fresh, ...(wrongNumber ? { wrongNumber } : {}) });
  } catch (error: any) {
    // The guard threw it inside the transaction (nothing was written); the answer is a refusal she can act on, not a 500.
    if (error instanceof TwinConfirmedRefusal) {
      return NextResponse.json(twinConfirmedBody(error.twins), { status: 409 });
    }
    // A «لا يرد» the proof refused (thrown inside the transaction, nothing written): a 409 she can act on.
    const proofRefused = await answerCallProofRefusal(error);
    if (proofRefused) return proofRefused;
    // A win-back whose price is not a server offer's (thrown inside the transaction, nothing written).
    const winbackRefused = answerWinbackPriceRefusal(error);
    if (winbackRefused) return winbackRefused;
    if (error instanceof VariantRequiredRefusal) return NextResponse.json(variantRequiredBody(error.sentence), { status: 409 });
    if (error?.message?.startsWith('VERSION_CONFLICT')) {
      return NextResponse.json(
        {
          error: 'عدّل هذا الطلبَ شخصٌ آخر قبلك — أعد تحميل الصفحة ثم احفظ',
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

/**
 * ═══════════════════════════════════════════════════════════════════════
 * THE ORDER SHEET’S «لا يرد» IS TWO CALLS, AND THE FIRST ONE MAY HAVE SENT THE ORDER BACK («الطلب يرجع للطابور فوراً»).
 *
 * `ConfirmationActions.submitAction` records the attempt (the contact door) and THEN asks this door to move the status to «لا يرد».
 * With the mode on, the contact door has already let the order go on her press — so this call finds an order that is no longer in her
 * hand, and would answer «ليس بين يديك» to a press that worked. The sheet would then say the status update failed.
 *
 * So, and only then, the second half of her own press is answered as done and WRITES NOTHING: the body must be exactly
 * `contact_result` with a result that reached nobody and no date (a date is `DATE_RETURNED`'s own door, a confirmation or a postponement
 * is refused as ever), the mode must be on, and the history must hold HER OWN `NO_ANSWER_RETURNED` line from the last two minutes. The
 * status stays what the pull made it: in the pool it decides nothing — readiness reads the attempts.
 * ═══════════════════════════════════════════════════════════════════════
 */
const SECOND_HALF_ANSWER = { success: true, returnedToQueue: true } as const;

async function isTheSecondHalfOfHerReturn(req: Request, args: { companyId: string; orderId: string; userId: string }): Promise<boolean> {
  const body = (await req.clone().json().catch(() => null)) as { action?: unknown; result?: unknown; nextFollowUpAt?: unknown } | null;
  if (!body || body.action !== 'contact_result' || (body.result !== 'NO_ANSWER' && body.result !== 'BUSY') || body.nextFollowUpAt) return false;
  if (!(await returnsModeOn(db, args.companyId))) return false;
  return returnedByHerOwnPress(db, args);
}

/**
 * Where an order lands when a callback is scheduled on it.
 *
 * An order already waiting on a follow-up used to land NOWHERE: the map
 * returned null for FOLLOW_UP_REQUIRED and the agent got "Cannot schedule
 * follow-up from status FOLLOW_UP_REQUIRED". But moving the date is the
 * most ordinary thing on this desk — she calls, the customer says "tomorrow
 * instead", and the system refused to write the new date.
 *
 * So both waiting states re-schedule onto themselves. POSTPONED already
 * did; FOLLOW_UP_REQUIRED now does too, and the route allows a
 * self-transition precisely for this.
 */
function nextFollowUpTarget(from: ConfirmationStatus): ConfirmationStatus | null {
  if (from === 'NEW' || from === 'IN_PROGRESS') return 'POSTPONED';
  if (from === 'NO_ANSWER') return 'FOLLOW_UP_REQUIRED';
  if (from === 'POSTPONED') return 'POSTPONED';                     // re-schedule
  if (from === 'FOLLOW_UP_REQUIRED') return 'FOLLOW_UP_REQUIRED';   // re-schedule
  return null;
}
