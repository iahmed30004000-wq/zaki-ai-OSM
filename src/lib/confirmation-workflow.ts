import { STATE_LABEL_AR } from './order-state';
/**
 * SALESFLOW — Phase D1: Confirmation Workflow Validator
 *
 * All confirmation status transitions are controlled server-side.
 * The frontend dropdown is UX only — arbitrary transitions are rejected here.
 * Server time is authoritative for all follow-up state.
 */

export const CONFIRMATION_STATUSES = [
  'NEW', 'IN_PROGRESS', 'NO_ANSWER', 'FOLLOW_UP_REQUIRED',
  'POSTPONED', 'CONFIRMED', 'REJECTED', 'CANCELLED',
] as const;
export type ConfirmationStatus = (typeof CONFIRMATION_STATUSES)[number];

/**
 * Explicit allowed transitions. Anything not listed here is rejected.
 * Any other move (the `cancel` action → CANCELLED included) passes only through the override of whoever holds
 * `orders.unlock`, with a note of at least five characters; the route checks that, not this table.
 *
 * ── «ألغِ» FROM A WAITING STATE (30/10) ──
 * `REJECTED` was listed under NEW and IN_PROGRESS only. An order whose last call ended «لا يرد», «طلب معاودة» or a
 * postponement sits in NO_ANSWER / FOLLOW_UP_REQUIRED / POSTPONED, and from there «ألغِ» (the `reject` action) was
 * refused with INVALID_TRANSITION although the contact-first rule was met. The only way out was to open the order,
 * record «العميل أجاب» (→ IN_PROGRESS) and cancel afterwards. None of the three is confirmed, so there is no stock
 * reserved that `endOrder` does not already release.
 *
 * ── «تأكيد» FROM A WAITING STATE (7/11, the owner: «الطلب ما بيتأكد حتى لو الزبون أكد معهم») ──
 * CONFIRMED was left closed from those three on 30/10 («only the cancel was asked for») and nothing opened it. But the desk
 * draws such an order back on her list the day its date comes (a postponement, a callback the customer asked for) with
 * «تأكيد الطلب» alive, and the customer says yes on that very call: the press was refused INVALID_TRANSITION, and the only
 * way through was to open the order, press «العميل أجاب» and confirm after it — a step no card of the desk offers. A yes is
 * a yes from wherever the order waits. Every other question the door asks of a yes is still asked, first and in the same
 * order (she holds it, she has rung, the governorate, the twin guard, the version): only the table opens.
 */
export const CONFIRMATION_TRANSITIONS: Record<ConfirmationStatus, ConfirmationStatus[]> = {
  NEW: ['IN_PROGRESS', 'NO_ANSWER', 'FOLLOW_UP_REQUIRED', 'POSTPONED', 'CONFIRMED', 'REJECTED'],
  IN_PROGRESS: ['NO_ANSWER', 'FOLLOW_UP_REQUIRED', 'POSTPONED', 'CONFIRMED', 'REJECTED'],
  NO_ANSWER: ['IN_PROGRESS', 'FOLLOW_UP_REQUIRED', 'CONFIRMED', 'REJECTED'],
  FOLLOW_UP_REQUIRED: ['IN_PROGRESS', 'CONFIRMED', 'REJECTED'],
  POSTPONED: ['IN_PROGRESS', 'CONFIRMED', 'REJECTED'],
  CONFIRMED: [],            // terminal for confirmation stage (D2 shipping takes over)
  REJECTED: [],             // terminal
  CANCELLED: [],            // terminal
};

export const TERMINAL_CONFIRMATION_STATUSES: ConfirmationStatus[] = ['CONFIRMED', 'REJECTED', 'CANCELLED'];

export function isValidTransition(from: string, to: string): boolean {
  const fromList = CONFIRMATION_TRANSITIONS[from as ConfirmationStatus];
  if (!fromList) return false; // unknown current status → fail closed
  return fromList.includes(to as ConfirmationStatus);
}

/** Reject reason codes (structured — not free text) */
export const REJECTION_REASONS = [
  'PRICE_TOO_HIGH', 'CUSTOMER_CHANGED_MIND', 'CUSTOMER_DOES_NOT_WANT_PRODUCT',
  'DUPLICATE_ORDER', 'WRONG_NUMBER', 'FAKE_ORDER', 'OUT_OF_SERVICE_AREA',
  // NOT the same as «السعر مرتفع», and the difference is a decision.
  // «غالي» says our price is beyond what this customer will pay; «لقاها
  // أرخص» says somebody else is selling it for less. The first is a
  // question about the customer, the second is a question about the
  // market — and rolling them together hides the only one that can be
  // answered by changing a number.
  'FOUND_CHEAPER_ELSEWHERE',
  // Its own distinct reason: the third no-answer closes the order by rule,
  // so it is never mixed with a customer's refusal in any report.
  'NO_ANSWER_3_ATTEMPTS',
  // The same fact under the five-attempt plan («جدول المحاولات»): the fifth COUNTED «لا يرد» over two local days. Its own code, so nobody
  // reads «three» for five. A reader of «closed because nobody answered» asks `NO_ANSWER_CLOSE` (below), never one of the two literals.
  'NO_ANSWER_5_ATTEMPTS',
  // Voiding an entry issue wrote FAKE_ORDER, and an entry issue is a
  // MODERATOR'S MISTAKE — a wrong number typed, a product mis-picked. Calling
  // it a fake order accuses a customer of something they did not do, and
  // every report that counts fake orders counted our own typing errors.
  // The contract already names this as its own thing: it is one of the
  // commission exclusions.
  'MODERATOR_DATA_ERROR',
  'OTHER',
] as const;

/**
 * REASONS A SERVER MAY NOT CHOOSE FOR A PERSON.
 *
 * `OTHER` means «none of these, and here is a sentence» — it is only ever a
 * human's answer, and the door that accepts it demands the sentence with it.
 * A server writing it fills the record with the one value that says nothing,
 * and every later analysis of why orders are lost reads it as a real answer.
 */
export const HUMAN_ONLY_REJECTION_REASONS = ['OTHER'] as const;

/**
 * REASONS ONLY THE SYSTEM EVER WRITES.
 *
 * None is a choice anybody makes: two are what unanswered calls come to (three,
 * or five under the plan), the third is what voiding an entry issue means. They
 * are real stored values that every report must be able to read — and offering
 * them in the picker would invite an agent to close an order as «our own
 * mistake» because it is the shortest way out of a hard call.
 */
export const SYSTEM_ONLY_REJECTION_REASONS = ['NO_ANSWER_3_ATTEMPTS', 'NO_ANSWER_5_ATTEMPTS', 'MODERATOR_DATA_ERROR'] as const;

/** What a person may choose — the whole list, less what the system owns. */
export const PICKABLE_REJECTION_REASONS = REJECTION_REASONS.filter(
  (r) => !(SYSTEM_ONLY_REJECTION_REASONS as readonly string[]).includes(r)
);

/**
 * REASONS THAT NEED NO WORD WITH THE CUSTOMER (30/10, the owner: «٥ تمام»).
 *
 * The contact-first rule (C1) stays, but a duplicate, a wrong number or a place we do not serve is a
 * fact about the ORDER, not an answer the customer gives — an agent who sees it should not have to press «لا يرد»
 * (a pretend attempt) just to close it. Three, and only three:
 *
 *   · `FAKE_ORDER` is left OUT too (the reviewer, 30/10): rejecting for it puts the customer's number on the
 *     blacklist (`blockPhone`, in the confirmation door) — a real effect outside this order, which one press with
 *     no attempt must not cause. It stays locked until an attempt is recorded.
 *   · `MODERATOR_DATA_ERROR` is left OUT on purpose. The owner listed it, but no screen offers it (it is in
 *     `SYSTEM_ONLY_REJECTION_REASONS`), so exempting it would only open a way round the rule through a value
 *     nobody can pick — a caller of the API could close any held order with it and no attempt.
 *   · `OTHER`, and every reason that is the customer's own word (price, changed mind, does not want it, found it
 *     cheaper) stay locked: they need the conversation.
 *   · `NO_ANSWER_3_ATTEMPTS` / `NO_ANSWER_5_ATTEMPTS` are the system's (three / five attempts), and each follows its attempts by definition.
 */
export const NO_CONVERSATION_REJECTION_REASONS = [
  'DUPLICATE_ORDER', 'WRONG_NUMBER', 'OUT_OF_SERVICE_AREA',
] as const;

/** Does closing an order for this reason need a contact attempt first? Anything unknown does. */
export function rejectionNeedsConversation(reason: string | null | undefined): boolean {
  return !(NO_CONVERSATION_REJECTION_REASONS as readonly string[]).includes(reason ?? '');
}

/**
 * EVERY REASON IN WORDS, INCLUDING THE ONES NOBODY PICKS.
 *
 * One map, because the screen used to keep its own copy of eight while the
 * list here held ten — so a stored value the screen had never heard of
 * rendered as a raw English constant to an Arabic reader. The same divergence
 * that the delivery-attempt vocabulary already cost once.
 */
/**
 * ONE WORD PER CONFIRMATION STATUS — AND THE CORE AXIS'S WORD WHERE IT
 * NAMES THE SAME STATE.
 *
 * This vocabulary was written FOUR times, and the copies disagreed on
 * five of the eight values:
 *
 *   NO_ANSWER           لا يرد (six files)  ·  لا يجيب (the order dialog)
 *   IN_PROGRESS         قيد التأكيد  ·  قيد المعالجة
 *   FOLLOW_UP_REQUIRED  يحتاج متابعة  ·  يتطلب متابعة  ·  بحاجة متابعة
 *   POSTPONED           مؤجل  ·  مؤجَّل
 *   CONFIRMED           مؤكد  ·  مؤكَّد
 *
 * So an agent read «لا يجيب» in the order dialog and «لا يرد» in the list
 * about the same order, and «يحتاج متابعة» in its timeline while the
 * server refused in «بحاجة متابعة».
 *
 * WHICH WORD WINS is not a taste: `shipping-workflow.ts` wrote the rule
 * when it settled the shipping axis — «where a core state carries the
 * same name, its word wins». Six of these are core states under another
 * name, so six of these read from `STATE_LABEL_AR` rather than repeating
 * it. The two the core axis does not name are spelled here, once.
 */
export const CONFIRMATION_STATUS_AR: Record<ConfirmationStatus, string> = {
  NEW: STATE_LABEL_AR.NEW,
  // The confirmation axis's name for what the core axis calls CLAIMED.
  IN_PROGRESS: STATE_LABEL_AR.CLAIMED,
  NO_ANSWER: STATE_LABEL_AR.NO_ANSWER,
  POSTPONED: STATE_LABEL_AR.POSTPONED,
  CONFIRMED: STATE_LABEL_AR.CONFIRMED,
  CANCELLED: STATE_LABEL_AR.CANCELLED,
  FOLLOW_UP_REQUIRED: 'يحتاج متابعة',
  REJECTED: 'مرفوض',
};

export const REJECTION_REASON_AR: Record<string, string> = {
  PRICE_TOO_HIGH: 'السعر مرتفع',
  CUSTOMER_CHANGED_MIND: 'غيّر رأيه',
  CUSTOMER_DOES_NOT_WANT_PRODUCT: 'لا يريد المنتج',
  DUPLICATE_ORDER: 'طلب مكرّر',
  WRONG_NUMBER: 'رقم خاطئ',
  FAKE_ORDER: 'طلب وهميّ',
  OUT_OF_SERVICE_AREA: 'خارج نطاق التغطية',
  FOUND_CHEAPER_ELSEWHERE: 'وجدها أرخص عند غيرنا',
  NO_ANSWER_3_ATTEMPTS: 'أُغلق بعد ثلاث محاولات بلا ردّ',
  NO_ANSWER_5_ATTEMPTS: 'أُغلق بعد خمس محاولات بلا ردّ',
  MODERATOR_DATA_ERROR: 'خطأ إدخال من المُعدِّل',
  OTHER: 'سبب آخر',
  // Written by the system alone (WINBACK_NO_ANSWER_CLOSE below); it is not in REJECTION_REASONS, so no door accepts it from a hand.
  WINBACK_NO_ANSWER: 'استرجاع بلا ردّ — إلغاء نهائي',
};

/**
 * THE CODE OF THE FORMER WIN-BACK RULE (the confirmation centre, 2.5-D: its first «لا يرد» ended it). Nothing writes it any more — a win-back's «لا يرد» is every order's
 * (the owner, 3/12) — and the orders it closed are still read by it. Not a member of REJECTION_REASONS: no picker offers it.
 */
export const WINBACK_NO_ANSWER_CLOSE = { reason: 'WINBACK_NO_ANSWER', note: 'AUTO_CLOSE_WINBACK_NO_ANSWER' } as const;

/**
 * No-answer attempts before the order closes itself on the OLD path (switch off, rounds off): three. This is NOT the live default of a store on the confirmation centre —
 * its plan (`confirmation-rule.ts`, attempts = 5 by default) decides there; this constant is only what the old path and the fallbacks of the desk read.
 */
export const NO_ANSWER_LIMIT = 3;
/** HOW THE NO-ANSWER RULE CLOSES AN ORDER — per rule: the code it stores and the status-log note it writes. `three` = today's rule (switch off, rounds); `five` = the plan. */
export const NO_ANSWER_CLOSE = {
  three: { reason: 'NO_ANSWER_3_ATTEMPTS', note: 'AUTO_CLOSE_NO_ANSWER_3_ATTEMPTS' },
  five: { reason: 'NO_ANSWER_5_ATTEMPTS', note: 'AUTO_CLOSE_NO_ANSWER_5_ATTEMPTS' },
} as const;
/** Both ways in: a reader of «closed because nobody answered» matches these two codes and these two notes, never one literal. */
export const NO_ANSWER_CLOSE_REASONS = [NO_ANSWER_CLOSE.three.reason, NO_ANSWER_CLOSE.five.reason] as const;
export const NO_ANSWER_CLOSE_NOTES = [NO_ANSWER_CLOSE.three.note, NO_ANSWER_CLOSE.five.note] as const;
/**
 * WHAT A PERSON READS when the store's own plan closes an order (owner, 4/12, item 9): the plan's total attempts (the pull's + the saved ones), never a fixed «خمس».
 * Only this text depends on the count — the stored code and the status-log note stay `NO_ANSWER_CLOSE.five`, so reports, winback eligibility and the desk's counters read them unchanged.
 */
export const planCloseText = (attempts: number): string => `أُغلق بعد ${attempts} محاولات «لا رد» حسب الخطة`;
export type RejectionReason = (typeof REJECTION_REASONS)[number];

/** Follow-up reasons */
export const FOLLOW_UP_REASONS = [
  'NO_ANSWER', 'CUSTOMER_REQUESTED_CALLBACK', 'POSTPONED', 'FAILED_CONFIRMATION', 'OTHER',
] as const;
export type FollowUpReason = (typeof FOLLOW_UP_REASONS)[number];

/**
 * «الزبون ع الخط» — THE CUSTOMER RANG US (owner, 2026-12-08, «call logging» C3).
 *
 * Its own result, written ONLY by the two doors where the customer is on the line (`takeOnTheLine`, and the new-order form's «أكّده الآن»), never accepted from a client
 * (it is deliberately NOT in `CONTACT_RESULTS`, the list the contact-attempts door validates a body against). It is a contact, so it satisfies the call-before-decision gate
 * (`call-before-decision.ts`); it is NOT an outgoing call, so it is `NOT_A_CALL` everywhere a call is counted: it is no «لا يرد» (so it never consumes the attempt quota nor advances
 * the plan — every scheduler reads `NO_ANSWER_RESULTS`), it is no «ANSWERED» (so it never lifts the answer rate), and the scorecard counts it in its own column.
 */
export const CUSTOMER_CALLBACK_RESULT = 'CUSTOMER_CALLBACK';

export const CONTACT_METHODS = ['PHONE', 'WHATSAPP', 'SMS', 'OTHER'] as const;
export const CONTACT_RESULTS = [
  'ANSWERED', 'NO_ANSWER', 'BUSY', 'WRONG_NUMBER', 'CALLBACK_REQUESTED', 'CONFIRMED', 'REJECTED',
  // Writing to somebody is a contact attempt with its own outcome, and it is
  // NOT «answered». Filing a sent message under ANSWERED inflates the answer
  // rate — the number that decides whether the problem is the script or the
  // hour of day — with messages nobody has replied to yet.
  //
  // It is deliberately not counted toward the 1/2/3 no-answer close either:
  // that counter reads NO_ANSWER and BUSY, and closing an order because
  // three messages were sent would punish the agent for trying twice more.
  'MESSAGE_SENT',
  /*
   * A BUTTON WAS PRESSED. NOTHING MORE IS CLAIMED.
   *
   * Pressing «اتصال» used to be filed as `ANSWERED` — the strongest
   * outcome in this list — because the screen had nothing weaker to say.
   * So the answer rate, the number that decides whether the problem is
   * the script or the hour of the day, counted every DIALLED call as a
   * conversation. The same comment two lines up says exactly why that is
   * wrong, about messages.
   *
   * What the browser actually knows is that the dialler (or WhatsApp)
   * was opened on this number, by this employee, at this moment. That is
   * worth recording — it is the contact log, and without it a call made
   * from the orders list leaves no trace at all — and it is worth
   * recording as NOTHING MORE.
   *
   * So it is not counted: not toward the answer rate (that reads
   * ANSWERED), and not toward the 1/2/3 no-answer close (that reads
   * NO_ANSWER and BUSY). The outcome is still recorded by the person who
   * knows it, with «لا يرد» or «تأكيد» after the call ends.
   */
  'OPENED',
  /*
   * A PHONE THAT IS OFF, OR OUT OF COVERAGE.
   *
   * There was no word for it. The agent rings, hears the network's own
   * recording, and has to file it as `NO_ANSWER` — which says the customer
   * did not pick up, a different fact about a different person. The two
   * look the same in a counter and read differently to whoever opens the
   * order next: one is somebody ignoring the phone, the other is a phone
   * that cannot ring at all, and the second is what a wrong digit looks
   * like.
   *
   * It counts toward the three like the others (`NO_ANSWER_RESULTS`):
   * three calls that never reached anybody is the same evidence whichever
   * way the line failed.
   */
  'UNREACHABLE',
  'OTHER',
] as const;

/**
 * THE RESULTS THAT MEAN «NOBODY WAS REACHED», AND THEREFORE COUNT.
 *
 * Two places read this — the counter in the contact-attempts door and the
 * close it triggers — and they used to carry a copy each: the counter read
 * `['NO_ANSWER', 'BUSY']` and the close fired only on `NO_ANSWER`. So a
 * third BUSY counted to the limit and then closed nothing, and the order
 * sat at «3/3» for ever with no door out of it.
 */
export const NO_ANSWER_RESULTS = ['NO_ANSWER', 'BUSY', 'UNREACHABLE'] as const;
