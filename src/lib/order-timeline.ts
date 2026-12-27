import type { Prisma } from '@prisma/client';
import { db } from './db';
import { STATE_LABEL_AR } from './order-state';
import { ATTEMPT_RESULT_AR, DELIVERY_FAILURE_REASON_LABELS, SHIPPING_STATUS_AR } from './shipping-workflow';
import { CONFIRMATION_STATUS_AR, NO_ANSWER_RESULTS } from './confirmation-workflow';
import { NOT_MENTIONED_ACTIVITY_AR } from './not-mentioned';
import { EXCHANGE_APPLIED_ACTION } from './settlement-difference';
import { SWAP_ACTION } from './superseded';
import { TWIN_ACTION } from './recent-twin-order';
import { DECISION_ACTION } from './confirmation-center/rules-engine/duplicates/intake';
import { INTAKE_DUPLICATE_ACTION, INTAKE_SUSPECT_ACTION } from './intake-flags';
import { TWIN_CONFIRM_ACK_ACTION } from './confirmed-twin';
import { TWIN_HELD_ACTION } from './twins-follow-the-pull';
import { ARRIVED_WITHOUT_REGION_ACTION, FROM_ABANDONED_CART_ACTION, VARIANTS_NOT_CHOSEN_ACTION } from './landing-order-schema';
import { DUE_RELEASE_REASON, REPULL_RELEASE_REASON, ROUND_RELEASE_REASON } from './no-answer-rounds';
import { DATE_RETURNED_REASON, IDLE_RETURNED_REASON, NO_ANSWER_RETURNED_REASON, ruleOfLine } from './no-answer-returns';
import { CUSTOMER_CALLED_BACK_REASON, TAKEN_ON_THE_LINE_REASON } from './customer-on-the-line';
import { MANAGER_RETURNED_REASON, NINETY_MINUTE_RELEASE_REASON, SYSTEM_ACTOR_AR, isAutomaticRelease, managerReturnedBy } from './auto-release';
import { POST_ORDER_ADDITION_AR } from './post-order-offer-copy';
import { COURIER_SAID, courierSaidTitle } from './couriers/courier-said';
import { readingLine } from './call-outcome';
import { cadenceSince } from './no-answer-cadence-switch';
import { cadenceCalOf, cadenceLimit, cadenceLineNumbers } from './no-answer-cadence';
import { readConfirmationRule } from './confirmation-rule-settings';
import { orderRuleOnce } from './order-numbers';
import { attemptWords } from './attempt-words';
import { DECISION_RESULTS } from './call-gate-rules';
import { arDate, arDateTime } from './format';
import { zonedParts } from './business-calendar';
import { DUPLICATE_VERDICT_AR } from './confirmation-center/rules-engine/registry';

type Tx = Prisma.TransactionClient | typeof db;

/**
 * ORDER TIMELINE — one merged, chronological history of an order.
 *
 * The repository writes events into five separate tables (status logs,
 * claim history, contact attempts, delivery attempts, activities) plus the
 * notes. Reading only one of them is how a screen ends up showing a history
 * that disagrees with the order's actual state, so the timeline merges all
 * of them and sorts once.
 *
 * «مساعد الاتصال» adds one more line: what the phone's own call log said about a
 * call she placed from «طلباتي» — picked up and for how long, or rang and
 * nobody answered. It is EVIDENCE and never an attempt: it is only read here,
 * and the attempt count and the rounds still come from what a person pressed.
 */

export type TimelineKind =
  | 'STATUS'
  | 'OWNERSHIP'
  | 'CONTACT'
  | 'DELIVERY'
  | 'NOTE'
  | 'ACTIVITY'
  | 'CHANGE_REQUEST'
  | 'ISSUE';

export interface TimelineEvent {
  id: string;
  kind: TimelineKind;
  at: Date;
  /** Short Arabic line for the panel. */
  title: string;
  detail?: string | null;
  actorId?: string | null;
  actorName?: string | null;
}

/**
 * The history is read by people, so it is written in their words.
 *
 * Every line here used to leak whatever the database happened to store: a
 * note headed "ملاحظة (internal)", a contact attempt reading
 * "محاولة اتصال 1 (PHONE): CONFIRMED", and — worst — an activity whose
 * entire detail was the raw metadata JSON, so the order history showed
 * {"source":"...","intakeMethod":"AI_PASTE"} to whoever opened it.
 */

/**
 * EVERY STORED STATUS VALUE AS A WORD.
 *
 * Exported because routes need it too: an Arabic sentence with
 * FOLLOW_UP_REQUIRED inside it is not an Arabic sentence, and
 * `arabic-refusals.test.ts` says so. Four other copies of this
 * vocabulary exist (OrderDetailModal, TrackingScreen, and the
 * confirmation route's own CONFIRMATION_AR) and they do not all agree —
 * IN_PROGRESS is «قيد التأكيد» here and «قيد المعالجة» there. That is a
 * terminology defect for the consistency pass, recorded not hidden.
 */
export const STATUS_VALUE_AR: Record<string, string> = {
  /*
   * THE TWO AXES' OWN WORDS, NOT A THIRD COPY OF THEM.
   *
   * This map used to re-list every core state and every shipping status by
   * hand, and one of them had drifted: `READY_FOR_PICKUP` read «جاهز
   * للاستلام» here while `SHIPPING_STATUS_AR` — which chose deliberately
   * between the two spellings it found in the wild — reads «بانتظار
   * الاستلام». So the same parcel was «جاهز للاستلام» in the order
   * dialog's timeline and «بانتظار الاستلام» on the tracking screen,
   * which is the whole defect `one-word-per-state` exists to prevent. It
   * could not catch this one: «جاهز للاستلام» was never added to its list
   * of retired spellings.
   *
   * The two owners agree wherever they overlap — that guard's first test
   * asserts it — so the spread order does not matter.
   */
  ...STATE_LABEL_AR,
  ...SHIPPING_STATUS_AR,

  // And the values neither axis names: the confirmation column, the
  // settlement column, and the words a change request carries.
  ...CONFIRMATION_STATUS_AR,
  PENDING: 'معلّق',
  PENDING_COLLECTION: 'لم يُحصَّل',
  COLLECTED: 'محصَّل',
  PARTIALLY_SETTLED: 'مسوّى جزئياً',
  SETTLED: 'مسوّى',
  UNSETTLED: 'غير مسوّى',
  REFUNDED: 'مُسترد',
  APPROVED: 'موافَق عليه',
  OPEN: 'مفتوح',
  CORRECTED: 'تم التصحيح',
};

const CLAIM_REASON_AR: Record<string, string> = {
  PULL_NEXT: 'سحب من الطابور',
  // «الزبون على الخط» (customer-on-the-line.ts): the customer rang back and the agent who picked up took his order.
  [CUSTOMER_CALLED_BACK_REASON]: 'الزبون اتصل — أخدته على الخط',
  // ...and the release it caused for the colleague who held it: nobody pressed it for her (`onTheLineWords` below names who did).
  [TAKEN_ON_THE_LINE_REASON]: 'اتسحب منها على الخط — الزبون اتصل وما كانت سجّلت عليه شي',
  MANUAL_CLAIM: 'استلام يدوي',
  ADMIN_OVERRIDE: 'تجاوز إداري',
  AUTO_RELEASE: 'تحرير تلقائي',
  // The ninety-minute release (`releaseStaleClaims`) — it showed as its English code (the owner's ruling 4/11).
  [NINETY_MINUTE_RELEASE_REASON]: 'تحرير تلقائي — ما انسجّلت عليه محاولة خلال 90 دقيقة عمل',
  // «نظام الجولات» (no-answer-rounds.ts): the three releases it adds, each with its reason in words.
  // No number in this one: rows written under the old three-hour rule carry the same reason, and a label that names the rule of
  // TODAY would tell their readers something that was not true when they were written (RV1413). The notice for a NEW release
  // (`AUTO_RELEASE_WHY`) may name its hours.
  [ROUND_RELEASE_REASON]: 'تحرير تلقائي — مرّت مدة التحرير على جولة بلا ردّ، ورجع للطابور',
  [REPULL_RELEASE_REASON]: 'تحرير تلقائي — انسحب من جديد وما انسجّلت عليه محاولة خلال 90 دقيقة عمل',
  [DUE_RELEASE_REASON]: 'تحرير تلقائي — مرّت 3 ساعات عمل على موعد الطلب وما انسجّلت عليه محاولة بعد الموعد، ورجع للطابور',
  // «أرجِع «لا يرد» للطابور» (return-no-answer-pile.ts): a supervisor let go of her pile. This is the fallback for a line that
  // does not say who (`managerReturnWords` below names the person when it does).
  [MANAGER_RETURNED_REASON]: 'أرجعها مشرف للطابور — ما حدا وصل لزبونها',
  // «الطلب يرجع للطابور فوراً» (no-answer-returns.ts): the order left her hand with her press — the system wrote the line, not she.
  // THE WORD IS THE RULE'S, and the stored reason is one string for two rules (the planner 15/11, answer 15): this map holds the older mode's word, byte for byte
  // as it was (`b1df2af3`) — what a line the older doors wrote reads, forever. A line the PLAN's door wrote carries `{ "rule": "plan" }` in its metadata (ruling 28, 15/11 22:30)
  // and reads `PLAN_RETURNED_WORDS_AR` below (`claimReasonWords`) — the rule that wrote the line decides, never the switch at read time.
  [NO_ANSWER_RETURNED_REASON]: 'رجع للطابور فوراً بعد «لا يرد» — بيجهز بعد 3 ساعات دوام',
  [DATE_RETURNED_REASON]: 'رجع للطابور بعد ما انحدد موعد — بيجهز بالموعد',
  // No figure in this one (18/11): the limit is 30 working minutes or 20 with «أولوية الطابور», and the line does not carry which one the release used — a label that names today's would tell a reader of an
  // older line something that was not true when it was written (the same ruling as RV1413 above). The NOTICE she got at the time said the figure (`idleWhy`).
  [IDLE_RETURNED_REASON]: 'تحرير تلقائي — مرّت مهلة الخمول وما انسجّلت عليه أي محاولة، ورجع للطابور',
  LOCK_EXPIRED: 'انتهت مدة القفل',
  REASSIGNED: 'إعادة إسناد',
};

/**
 * THE SAME LINE UNDER THE PLAN («جدول المحاولات», a line with `rule: "plan"`): no number, because the plan's next attempt is thirty minutes, two hours or the next 10:00 away — the older mode's
 * «3 ساعات دوام» would be a rule that was not its own. The stored reason is the same string in both worlds (held-flow, `returnedByHerOwnPress`, the idle release read it).
 * A row's word is its OWN rule's (ruling 28): the plan's door stamped the line when it wrote it, so a plan line still reads this word with the switch since turned off, and an old line
 * (no mark) keeps the older word with the switch since turned on. The reader holds no switch at all.
 */
const PLAN_RETURNED_WORDS_AR = 'رجع للطابور فوراً بعد «لا يرد» — بيجهز لما يحين موعد محاولته الجاية';

const CONTACT_METHOD_AR: Record<string, string> = {
  PHONE: 'هاتف', WHATSAPP: 'واتساب', TELEGRAM: 'تلجرام', SMS: 'رسالة نصية', OTHER: 'أخرى',
};

const CONTACT_RESULT_AR: Record<string, string> = {
  CONFIRMED: 'وافق على الطلب', POSTPONED: 'طلب التأجيل', NO_ANSWER: 'لم يرد',
  REJECTED: 'رفض الطلب', CALLBACK_REQUESTED: 'طلب معاودة الاتصال',
  WRONG_NUMBER: 'الرقم خاطئ', BUSY: 'مشغول', UNREACHABLE: 'تعذّر الوصول',
};

const NOTE_KIND_AR: Record<string, string> = {
  internal: 'ملاحظة داخلية', customer: 'ملاحظة من العميل', system: 'ملاحظة النظام',
  // The kinds a note can be written with (`NOTE_KINDS`, order-notes.ts): they showed here as the English word.
  follow_up: 'ملاحظة متابعة', return: 'ملاحظة مرتجع', settlement: 'ملاحظة تسوية',
};

/**
 * A CODE NOBODY WROTE WORDS FOR NEVER REACHES THE PAGE IN ENGLISH (the owner, 17/12: «صلّح السجل»). An old row, or a writer
 * added tomorrow before its words: the line still shows that something happened, in Arabic, with its time and its person.
 * `every-line-of-the-order-timeline-reads-in-arabic.test.ts` holds every writer in `src` to a word of its own.
 */
export const UNKNOWN_EVENT_AR = 'حدث على الطلب';
const UNKNOWN_NOTE_AR = 'ملاحظة';

/** The words for a code, or the neutral word — never the code. */
const wordsOf = (table: Record<string, string>, code: string, fallback: string): string =>
  (Object.hasOwn(table, code) && table[code]) || fallback;

/** The ownership lines (`OrderClaimHistory.action`), in words (exported for the guard that holds the writers to it). */
export const CLAIM_ACTION_AR: Record<string, string> = {
  CLAIMED: 'استلام الطلب',
  RELEASED: 'تحرير الطلب',
  TRANSFERRED: 'نقل الطلب',
  OVERRIDDEN: 'تجاوز الملكية',
  UNLOCKED: 'فك القفل',
};

const ISSUE_REASON_AR: Record<string, string> = {
  WRONG_PHONE: 'رقم خاطئ', WRONG_ADDRESS: 'عنوان خاطئ', WRONG_PRODUCT: 'منتج خاطئ',
  MISSING_DATA: 'بيانات ناقصة', DUPLICATE: 'طلب مكرر', OTHER: 'أخرى',
};

/** Every `OrderActivity.action` a writer can put on an order, in words (exported for the guard that holds the writers to it). */
export const ACTIVITY_AR: Record<string, string> = {
  ORDER_CREATED: 'إنشاء الطلب',
  LANDING_OFFER_SWAPPED: 'الزبون بدّل العرض بعد الطلب',
  // A Zaki page that asks for «العنوان» only (the owner, 15/11): taken with no region, picked on the confirmation call.
  [ARRIVED_WITHOUT_REGION_ACTION]: 'الطلب وصل من صفحة الهبوط بدون مدينة — حدّد المحافظة وقت التأكيد',
  // An abandoned cart that became an order by itself (the owner, 17/11): no «اطلب» was pressed, so nothing typed is confirmed.
  [FROM_ABANDONED_CART_ACTION]: 'طلب من سلة مهجورة — الزبون ما كمّل الطلب، أكّد معه العنوان والمحافظة',
  // A product with variants ordered with no choice per piece (the owner, 2026-11-18): the call asks.
  [VARIANTS_NOT_CHOSEN_ACTION]: 'المقاس واللون لم يُحدَّدا لكل قطعة — اسأل الزبون وقت التأكيد',
  ORDER_PIECES_SET: 'تحديد المقاس واللون لكل قطعة',  // The landing confirmation chat's decisions (`v1/landing-chat.ts`, `CHAT_ACTION`), each in the assistant's name.
  LANDING_CHAT_CONFIRMED: 'مساعد الطلبات الآلي (صفحة الهبوط): الزبون أكّد الطلب',
  LANDING_CHAT_CANCELLED: 'مساعد الطلبات الآلي (صفحة الهبوط): الزبون تراجع عن الطلب',
  LANDING_CHAT_ADDRESS_CHANGED: 'مساعد الطلبات الآلي (صفحة الهبوط): الزبون غيّر العنوان',
  LANDING_CHAT_OFFER_CHANGED: 'مساعد الطلبات الآلي (صفحة الهبوط): الزبون غيّر العرض',
  LANDING_CHAT_FOLLOW_UP: 'مساعد الطلبات الآلي (صفحة الهبوط): الزبون طلب اتصالًا أو موظفًا',
  // The replies system's chat edits and cancels an order it took (`v1/order-amend.ts`): the difference is in the line, in words.
  EDITED_FROM_CHAT: 'تعديل من المحادثة (نظام الردود): الزبون عدّل طلبه',
  CANCELLED_FROM_CHAT: 'إلغاء من المحادثة (نظام الردود): الزبون تراجع عن الطلب',
  // The WhatsApp order bot (`whatsapp/bot/order-door.ts`, `BOT_ACTION`), each in its name.
  WHATSAPP_BOT_CONFIRMED: 'مساعد واتساب الآلي: الزبون أكّد الطلب',
  WHATSAPP_BOT_EDITED: 'مساعد واتساب الآلي: الزبون عدّل بياناته',
  WHATSAPP_BOT_OFFER_CHANGED: 'مساعد واتساب الآلي: الزبون غيّر العرض',
  ORDER_UPDATED: 'تعديل بيانات الطلب',
  // What the customer added on the thank-you screen: the same words the order dialog and the confirmation card use.
  UPSELL_ADDED: POST_ORDER_ADDITION_AR,
  CUSTOMER_UPDATED: 'تعديل بيانات العميل',
  MODERATOR_ASSIGNED: 'إسناد مودريتور',
  // «زبون راجع»: held for the agent who worked him last (order-reservation.ts) — she is named on the order itself.
  HELD_FOR_AGENT: 'حُجز للموظفة التي تعاملت مع هالزبون قبل',
  CALL_MADE: 'اتصال بالعميل',
  NOTE_ADDED: 'إضافة ملاحظة',
  SHIPPING_UPDATED: 'تحديث الشحن',
  DELIVERY_FEE_CHANGED: 'تغيير أجرة التوصيل',
  // «شامل التوصيل» told (or untold) on an order that already existed, before its parcel left: the flag and the total moved together.
  DELIVERY_INCLUDED_CHANGED: 'تغيير «شامل التوصيل»',
  PARTIAL_DELIVERY: 'تسليم جزئي',
  COURIER_ASSIGNED: 'إسناد شركة شحن',
  COURIER_TRANSFERRED: 'تحويل بين شركات الشحن',
  // What the courier's own feed moved (it used to show here as the raw English code).
  COURIER_STATUS_SYNCED: 'الشركة حدّثت حالة الطرد',
  COURIER_SEND_CLEARED: 'فكّ إرسال عالق للشركة',
  COURIER_TOLD_TO_CANCEL: 'إبلاغ الشركة بإلغاء الطرد',
  TAKEN_OFF_BATCH: 'أُخرج من الدفعة',
  // «لصق الباركودات»: the courier's barcode written from the batch screen's paste (batch-barcodes.ts).
  TRACKING_PASTED: 'انكتب باركود الشركة من لصق الدفعة',
  LABEL_STALE_REPRINT: 'بوليصة الطرد لم تعد تطابق الطلب — تُطبع من جديد',
  // «التجهيز»: corrected at the trolley by the person holding the packing table's pen, before «إغلاق الشحنة».
  PREP_EDITED_BEFORE_CLOSE: 'عُدِّل قبل إغلاق الشحنة',
  COURIER_CANCELLED_EDIT_NOT_SAVED: 'أُلغي الطرد عند الشركة ولم يُحفظ تعديل التجهيز',
  PARCEL_ATTESTED_IN_HAND: 'أكّد أن الطرد بين يديه',
  COURIER_CANCELLED_ORDER_MOVED: 'ألغت الشركة الطرد وتغيّر الطلب قبل الحفظ',
  // «كان من طرد طلب آخر»: the courier gave a box to another customer; both orders and the box's order say so.
  [SWAP_ACTION]: 'تبديل طرد عند الشركة',
  // «طلب مشابه»: the same customer asked for the same product minutes before — a flag for the caller, nothing refused.
  [TWIN_ACTION]: 'تنبيه: نفس العميل طلب نفس المنتج قبل دقائق',
  // «المكرر»: the owner's duplicates rule read this order against its twins — a decision on record, the cancel itself is not carried out yet.
  [DECISION_ACTION]: 'قرار المكرر: قواعد المالك قرأت الطلب مع توأمه (مسجّل، بدون إلغاء فعلي)',
  // «فلتر الاستقبال» (step C1): written after the order arrived, by nobody — a note for the caller, nothing refused.
  [INTAKE_DUPLICATE_ACTION]: 'تنبيه عند الاستقبال: نفس الزبون طلب نفس المنتج خلال 24 ساعة',
  [INTAKE_SUSPECT_ACTION]: 'تنبيه عند الاستقبال: رقم الزبون ما بيطابق شكل أرقام البلد',
  // «كرت الاسترجاع»: which of the product's offers she picked, before «تأكيد».
  WINBACK_OFFER_SELECTED: 'اختيار عرض على طلب الاسترجاع',
  // «طلب تاني فعلاً»: she confirmed past the refusal «الزبون عنده طلب مؤكَّد بنفس المنتج» — in her name, with the numbers she was shown.
  [TWIN_CONFIRM_ACK_ACTION]: 'أُكِّد الطلب مع العلم بوجود طلب مؤكَّد لنفس الزبون بنفس المنتج',
  // «زبون واحد، موظفة وحدة»: she pulled another order of the same customer, so this one waits for her (twins-follow-the-pull.ts).
  [TWIN_HELD_ACTION]: 'حُجز للموظفة اللي سحبت طلباً تانياً لنفس الزبون',
  SWAP_BOX_GIVEN: 'بضاعة هذا الطرد سُلِّمت لزبون طلب آخر',
  // «فرق في المبلغ»: what the approval did with the answer a person gave, in that person's name.
  SETTLEMENT_DECISION_APPLIED: 'سُوّي الطلب برقم الشركة بعد بتّ مكتوب',
  // «طلب تبديل»: the same settlement, under the name that says it was a replacement — so it is never read as a discount somebody gave.
  [EXCHANGE_APPLIED_ACTION]: 'سُوّي الطلب برقم الشركة — طلب تبديل: لا ثمن على الزبون، ولا يُحسب خصماً على أحد',
  SETTLEMENT_CLAIM_OPENED: 'بقي الطلب مطالبة على الشركة بالباقي',
  // F-24: the approval (or the close) matched the statement again and this order's line came out otherwise than on the matching card.
  SETTLEMENT_ROW_REJUDGED: 'تغيّرت نتيجة سطر الكشف عند الاعتماد — الطلب تغيّر بعد «طابق»',
  // «فرق تحصيل»: the company paid less than expected and the approval accepted its figure.
  SHORTFALL_PROPOSED: 'دفعت الشركة أقل من المتوقَّع — فرق تحصيل بانتظار قرار المالك أو المحاسب',
  SHORTFALL_ON_COMPANY: 'دفعت الشركة أقل من المتوقَّع — الفرق على الشركة',
  // «تراجع عن التسليم» (13/11): a delivery recorded by mistake, taken back. The settlement and shipping lines beside it say from what to what,
  // and the internal note beside it carries the reason; this says WHAT KIND of move it was.
  DELIVERY_UNDONE: 'تراجع عن تسجيل التسليم — رجع الطلب لحالتو قبل التسليم',
  // «تراجع عن المرتجع» (25/11): a return «رجعت» recorded by mistake, taken back. The shipping line beside it says from what to what.
  RETURN_UNDONE: 'تراجع عن تسجيل المرتجع — رجع الطلب لحالتو قبل «رجعت»',
  // «أقفل القديمة بلا باركود» (12/11): the mark the owner's press leaves on each order it closed. The settlement log line beside it says
  // from what to what; this says what KIND of close it was — and that no money moved, so a reader never wonders where the wallet line is.
  LEGACY_CLOSED_NO_MONEY: 'اتقفل كمحصَّل بقرار المالك — بلا حركة مال',
  // «تراجع عن إقفال القديمة» (25/11): the mark renamed (never deleted) when the owner took the close back, and the take-back itself.
  LEGACY_CLOSED_NO_MONEY_UNDONE: 'اتقفل كمحصَّل بقرار المالك — بلا حركة مال (انتراجع عن الإقفال بعدين)',
  LEGACY_CLOSE_TAKEN_BACK: 'تراجع عن «إقفال القديمة» — رجعت تسوية الطلب لحالتها قبل الإقفال، بلا حركة مال',
  // «طلبات لم يذكرها أي كشف»: what a person decided about it, on the order itself.
  ...NOT_MENTIONED_ACTIVITY_AR,
  // ── 17/12 («صلّح السجل»): every code a writer in src puts on the order, which showed here as the English code. ──
  // «أجّل الشحن» (`/api/ops/shipments/hold`, and the shipment list's own release).
  SHIP_HOLD_SET: 'إيقاف شحن الطلب',
  SHIP_HOLD_RELEASED: 'رفع إيقاف الشحن — رجع الطلب للشحن',
  // The claim doors write these beside their ownership line (`/api/orders/[id]/claim`, `/transfer`, «نفّذ الاقتراح»).
  CLAIMED: 'استلام الطلب',
  RELEASED: 'تحرير الطلب',
  TRANSFERRED: 'نقل الطلب',
  // An approved change that needed a new parcel (`/api/orders/[id]/reorder`): on the original and on the replacement; the note beside says which.
  CHANGE_REQUEST_REORDERED: 'تعديل معتمد صار بطلب بديل — الطلب الأصلي والبديل مربوطين',
  SHIPPING_STATUS_CHANGED: 'تغيير حالة الشحن',
  SHIPMENT_SENT_TO_COURIER: 'انبعت الطرد لشركة الشحن',
  DELIVERY_ATTEMPT: 'تسجيل محاولة توصيل',
  // The words of a row whose outcome cannot be read (an old row with no new status): neutral — the line itself reads
  // `newStatus` (`doorOutcomeTitle`), since this one door writes a full delivery, a partial one and a refusal alike.
  PARTIAL_DELIVERY_RECORDED: 'تسجيل نتيجة التسليم',
  DELIVERED_BY_STATEMENT: 'انسجّل التسليم من كشف الشركة',
  // «تحصيل يدوي من التتبع» — the same words the wallet movement carries (`movement-reference.ts`).
  MANUAL_COLLECTION: 'تحصيل يدوي من التتبع',
  WRITTEN_OFF_AS_LOSS: 'انقفل كخسارة — البضاعة ما رجعت',
  TRACKING_ALERT_ACKNOWLEDGED: 'تأكيد الاطلاع على تنبيه التتبّع',
  // «صلّح الطلب» on a statement's line (`matching-force.ts`): a refusal or a partial delivery the person decided.
  MATCHING_FORCED_OUTCOME: 'نتيجة انفرضت من مطابقة الكشف (رفض أو تسليم جزئي)',
  RETURN_FEE_BY_STATEMENT: 'أجرة المرتجع حسب كشف الشركة',
  RETURN_RECEIPT_CORRECTED: 'تصحيح استلام المرتجع',
  STOCK_SHORT_AT_DELIVERY: 'نقص بالمخزون وقت التسليم — بدها مراجعة',
  STOCK_PLACE_DIFFERENCE_AT_DELIVERY: 'فرق مكان: قطع طلعت من غير مخزن الطلب',
  ORDER_ISSUE_CORRECTED: 'تصحيح إشكال الإدخال',
  ORDER_PIECES_REAL_COLOURS: 'تسجيل الألوان الفعلية للقطع',
  // «المكرر» carried out (`duplicates/carry-out.ts`): the cancelled twin, and the call-back it had promised, written on the kept order.
  DUPLICATE_CANCELLED: 'انلغى لأنه مكرر — حسب قواعد المالك للمكرر',
  DUPLICATE_CALLBACK_NOTED: 'موعد اتصال كان على طلب مكرر انلغى — انكتب على هالطلب',
  // «قايمة الاسترجاع» (winback-private-list.ts, the list's «إلغاء نهائي», the price at the pull).
  WINBACK_LISTED: 'انحط بقايمة استرجاع موظفة',
  WINBACK_LIST_MOVED: 'انتقل لقايمة استرجاع موظفة تانية — ما حدا اشتغل عليه',
  WINBACK_NEVER: 'إلغاء نهائي من الاسترجاع — الزبون ما بينعرض مرة تانية',
  WINBACK_PRICED_AT_PULL: 'تسعير طلب الاسترجاع بعروض المتجر وقت السحب',
};

/**
 * «صلّح الطلب» on a statement's line (`matching-force.ts`) stores which outcome the person forced in `kind`: the line says it.
 * A row without a readable kind keeps the table's words, which name both.
 */
const FORCED_OUTCOME = 'MATCHING_FORCED_OUTCOME';
const FORCED_OUTCOME_KIND_AR: Record<string, string> = { REFUSE: 'رفض', PARTIAL: 'تسليم جزئي' };
const FORCED_OUTCOME_PREFIX_AR = 'نتيجة انفرضت من مطابقة الكشف';

/**
 * An activity's metadata as an object, or null. THE COLUMN IS TEXT (a JSON string); an older row may hold the object itself.
 * Parsed inside a try: a row that is not JSON reads as «no metadata» and breaks nothing.
 */
function metadataOf(metadata: unknown): Record<string, unknown> | null {
  let data: unknown = metadata;
  if (typeof data === 'string') {
    try {
      data = JSON.parse(data);
    } catch {
      return null;
    }
  }
  return data && typeof data === 'object' && !Array.isArray(data) ? (data as Record<string, unknown>) : null;
}

function forcedOutcomeTitle(meta: Record<string, unknown> | null): string {
  const kind = meta?.kind;
  return typeof kind === 'string' && Object.hasOwn(FORCED_OUTCOME_KIND_AR, kind)
    ? `${FORCED_OUTCOME_PREFIX_AR}: ${FORCED_OUTCOME_KIND_AR[kind]}`
    : ACTIVITY_AR[FORCED_OUTCOME];
}

/**
 * «تسجيل التسليم» (`partial-delivery.ts`, the tracking screen's door and the matching card's) writes ONE code for every outcome at
 * the door, and the history called each of them «تسجيل تسليم جزئي» — a full delivery too. The line reads the status the door left:
 * full, partial, or returned — the owner's three words. Returned is said plainly: the door's «رفض / ملغى» covers a refusal and a
 * cancellation alike, and the delivery-attempt line beside it already says which. A row without a status we know keeps the table's
 * neutral words. (The door's own note has its own words for the same three, `DOOR_OUTCOME_AR` in `partial-delivery.ts`.)
 */
const DOOR_OUTCOME = 'PARTIAL_DELIVERY_RECORDED';
const DOOR_OUTCOME_TITLE_AR: Record<string, string> = {
  DELIVERED: 'تسجيل تسليم كامل',
  PARTIALLY_DELIVERED: 'تسجيل تسليم جزئي',
  RETURNED: 'تسجيل مرتجع',
};

function doorOutcomeTitle(newStatus: string | null | undefined): string {
  return newStatus && Object.hasOwn(DOOR_OUTCOME_TITLE_AR, newStatus) ? DOOR_OUTCOME_TITLE_AR[newStatus] : ACTIVITY_AR[DOOR_OUTCOME];
}

/** An activity's line: the courier's own word, the forced outcome and the door's outcome read their row; every other code reads the table. */
function activityTitle(row: { action: string; metadata: unknown; newStatus?: string | null }, meta: Record<string, unknown> | null): string {
  // The courier's own word is the line itself: its metadata is stored as a string, which the table cannot read.
  if (row.action === COURIER_SAID) return courierSaidTitle(row.metadata);
  if (row.action === FORCED_OUTCOME) return forcedOutcomeTitle(meta);
  if (row.action === DOOR_OUTCOME) return doorOutcomeTitle(row.newStatus);
  return wordsOf(ACTIVITY_AR, row.action, UNKNOWN_EVENT_AR);
}

/** Under the words of a helper reading: where it comes from, and that it is not a logged attempt. */
const HELPER_READING_SOURCE_AR = 'من سجلّ مكالمات الهاتف — لا تُحسب محاولة';

const ar = (table: Record<string, string>, key: string | null | undefined): string =>
  (key && table[key]) || key || '—';

/** The fields of an activity's metadata worth showing, in words. */
const METADATA_AR: Record<string, string> = {
  source: 'المصدر', intakeMethod: 'طريقة الإدخال', createdBy: 'أدخله',
  updatedBy: 'عدّله', callResult: 'نتيجة الاتصال', notes: 'ملاحظات',
  caller: 'المتصل', role: 'الدور', fields: 'الحقول',
  feeBefore: 'الأجرة قبل', feeAfter: 'الأجرة بعد', feeReason: 'السبب',
  // An approved edit of the lines that could not move the estimated cost, because it was not known.
  costNote: 'التكلفة المقدَّرة',
  // «تعديل من المحادثة»: the difference in words, and the reason the system gave (`v1/order-amend.ts`).
  diff: 'التعديل', amendReason: 'سبب التعديل',
  // The addition after the order: what was added, how many, for how much, from which offer.
  product: 'المنتج', quantity: 'الكمية', total: 'المجموع', offerName: 'العرض', landingPage: 'الصفحة',
  // The confirmed orders she was told about when she confirmed past «الزبون عنده طلب مؤكَّد بنفس المنتج» (a list of numbers).
  twins: 'الطلبات المؤكَّدة المشابهة',
  // The order of the same customer she pulled, which this one was held with (a number, never the customer).
  withOrder: 'مع الطلب',
  // The paste of the courier's barcodes: which batch, and the barcode before and after.
  inBatch: 'الدفعة', barcodeBefore: 'الباركود قبل', barcodeAfter: 'الباركود بعد',
  // ── 17/12 («صلّح السجل»): each line says its own facts. Every key below is shown ONLY on the actions `METADATA_ONLY_ON` names. ──
  // «أجّل الشحن» (`/api/ops/shipments/hold`): until when, why, and what became of the goods; «أُخرج من الدفعة» when it left a trolley.
  until: 'موقوف لحد', reason: 'السبب', stock: 'البضاعة', fromTrolley: 'أُخرج من الدفعة',
  // A hold the batch lifted (`/api/ops/shipments`): which batch it went into, and the hold it ended.
  intoBatch: 'دخل الدفعة', heldUntil: 'كان موقوف لحد', heldReason: 'سبب الإيقاف',
  // «المكرر» carried out (`duplicates/carry-out.ts`): the order that was kept (its number, never the customer).
  keepOrderNumber: 'الطلب الباقي',
  // «صلّح الطلب» (`matching-force.ts`): the statement (its reference, read by its id — the id itself is never shown) and the pieces.
  statementId: 'الكشف', deliveredUnits: 'القطع المسلّمة', returnedUnits: 'القطع الراجعة',
  // ── 18/12 («ذيول السجل»): what the duplicates rule decided, and the call-back it moved onto the kept order (numbers and times, never the customer). ──
  verdict: 'القرار', promisedAt: 'موعد الاتصال الموعود', fromOrderNumbers: 'من الطلبات',
};

const HOLD_ACTIONS = ['SHIP_HOLD_SET', 'SHIP_HOLD_RELEASED'] as const;

/**
 * A KEY THAT MEANS ONE THING ON ONE ROW AND ANOTHER ON THE NEXT IS SHOWN ONLY WHERE ITS WORDS ARE TRUE. `reason`, `stock` and
 * `until` are written by many doors with other shapes — a code (`reason: 'SHAPE'` of the intake filter, `'RETURNING_CUSTOMER'`,
 * `'LINES_EDITED'`), `stock: 'NONE'` of the take-backs, a reason the internal note beside already carries — so each key here
 * shows on the listed actions and on no other row. A key not listed shows wherever it is labelled, as before.
 * `every-line-of-the-order-timeline-reads-in-arabic.test.ts` holds every literal a writer of these actions stores under a coded
 * key to words in `VALUE_AR`.
 */
export const METADATA_ONLY_ON: Record<string, readonly string[]> = {
  until: HOLD_ACTIONS,
  // 18/12: the reason a person TYPED for a change of «شامل التوصيل» or an edit of the order shows on its line — nothing else on the order carries it.
  // NOT the undo of a delivery or a return, the take-back of a legacy close or the correction of a return receipt: the internal note written beside each
  // of them already says the reason, and the line would repeat it (`one-event-one-line-and-each-line-its-facts.test.ts`).
  reason: [...HOLD_ACTIONS, 'WRITTEN_OFF_AS_LOSS', FORCED_OUTCOME, 'DELIVERY_INCLUDED_CHANGED', 'ORDER_UPDATED'],
  stock: HOLD_ACTIONS,
  fromTrolley: ['SHIP_HOLD_SET'],
  intoBatch: ['SHIP_HOLD_RELEASED'],
  heldUntil: ['SHIP_HOLD_RELEASED'],
  heldReason: ['SHIP_HOLD_RELEASED'],
  keepOrderNumber: ['DUPLICATE_CANCELLED'],
  verdict: [DECISION_ACTION, 'DUPLICATE_CANCELLED'],
  promisedAt: ['DUPLICATE_CALLBACK_NOTED'],
  fromOrderNumbers: ['DUPLICATE_CALLBACK_NOTED'],
  // On a decision row `twins` is a list of {id, orderNumber}; the confirmed-twin acknowledgement's is a list of numbers (the decision's are read by `duplicateTwinsWords`).
  twins: [TWIN_CONFIRM_ACK_ACTION],
  statementId: [FORCED_OUTCOME],
  deliveredUnits: [FORCED_OUTCOME],
  returnedUnits: [FORCED_OUTCOME],
};

/** The keys that hold a date: shown as the day, in the app's Arabic words (`arDate`), never as the stored ISO text. */
const DATE_KEYS = new Set(['until', 'heldUntil']);

/**
 * The day a stored instant names, in words. The hold doors write the day the person chose as an instant, and their own message
 * reads its calendar day as written (`String(until).slice(0, 10)`): the same day here, whatever the server's clock zone. A value
 * that is not a date shows nothing rather than itself.
 */
function dayWords(raw: unknown): string | null {
  if (typeof raw !== 'string' && !(raw instanceof Date)) return null;
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return null;
  return arDate(new Date(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
}

/**
 * The stored VALUES that are English words or codes, in Arabic. A value nobody wrote a word for is shown as it is
 * (a store's own name is a source too), never blanked: a change that happened must stay visible. The one exception is a key
 * whose value is always a CODE (`CODED_METADATA_KEYS`): there a code with no words is left out, never printed.
 */
export const VALUE_AR: Record<string, Record<string, string>> = {
  // POLL / WEBHOOK: how the courier's word reached us (couriers/apply-event writes it on every status the feed moved).
  source: { 'Landing Page': 'صفحة هبوط', 'post-order offer': 'عرض بعد الطلب', 'public visitor': 'زائر', POLL: 'استعلام من الشركة', WEBHOOK: 'إشعار من الشركة' },
  intakeMethod: { AI_PASTE: 'لصق نص بالذكاء', MANUAL: 'يدوي', IMPORT: 'استيراد' },
  createdBy: { 'public visitor': 'زائر' },
  // What the hold did to the goods (`/api/ops/shipments/hold` and the batch's lift).
  stock: { KEPT: 'بقيت على حالها', RELEASED: 'انفكّ حجزها ورجعت للبيع', RESERVED_AGAIN: 'انحجزت من جديد للطلب' },
  // The owner's own words for each verdict of the duplicates rules (the registry's, so a new verdict has its words in one place).
  verdict: DUPLICATE_VERDICT_AR,
};

/** The keys whose stored value is a CODE: a code with no words here is never shown (the guard holds every writer to words). */
export const CODED_METADATA_KEYS: readonly string[] = ['stock', 'verdict'];

const FIELD_AR: Record<string, string> = {
  customerName: 'اسم العميل', customerPhone: 'رقم الهاتف', customerAltPhone: 'الرقم الإضافي', customerAddress: 'العنوان', items: 'كميات الأسطر',
  regionId: 'المحافظة', sellingPrice: 'السعر', quantity: 'الكمية',
  discountAmount: 'الخصم', shippingCost: 'أجرة الشحن', productId: 'المنتج',
};

/**
 * The moments a call-back was promised for, in words: the day and the hour in the order's COUNTRY zone (the instants are stored
 * as instants; the server's own clock zone would name the wrong hour). A zone nobody knows, or one the platform refuses, falls
 * back to the server's clock rather than to the stored ISO text. Anything that is not a date shows nothing.
 */
function momentsWords(raw: unknown, zone: string | null): string | null {
  const list = Array.isArray(raw) ? raw : [raw];
  const words = list.flatMap((v) => {
    if (typeof v !== 'string' && !(v instanceof Date)) return [];
    const d = new Date(v);
    if (Number.isNaN(d.getTime())) return [];
    if (zone) {
      try {
        const p = zonedParts(d, zone);
        return [`${arDate(new Date(p.year, p.month - 1, p.day))} · ${String(p.hour).padStart(2, '0')}:${String(p.minute).padStart(2, '0')}`];
      } catch {
        // an unknown zone name: the server's clock, below
      }
    }
    return [arDateTime(d)];
  });
  return words.length ? words.join('، ') : null;
}

/** The twins a duplicates decision read the order against: their NUMBERS only (the rows carry `{ id, orderNumber }`), never an id. */
function duplicateTwinsWords(meta: Record<string, unknown> | null): string | null {
  const twins = meta?.twins;
  if (!Array.isArray(twins)) return null;
  const numbers = twins.flatMap((t) => {
    const n = t && typeof t === 'object' ? (t as { orderNumber?: unknown }).orderNumber : null;
    return typeof n === 'string' && n ? [n] : [];
  });
  return numbers.length ? `التوأم: ${numbers.join('، ')}` : null;
}

/**
 * Metadata as a sentence, never as JSON. Anything the tables above do not
 * name is dropped rather than dumped: a key nobody wrote a label for is a
 * key nobody meant to show.
 */
function readableMetadata(
  action: string,
  data: Record<string, unknown> | null,
  statementRef: ReadonlyMap<string, string>,
  zone: string | null = null
): string | null {
  if (!data) return null;
  const parts: string[] = [];
  for (const [key, raw] of Object.entries(data)) {
    const label = METADATA_AR[key];
    if (!label || raw === null || raw === undefined || raw === '') continue;
    // A key that belongs to some actions only is not read on any other row (`METADATA_ONLY_ON`).
    if (Object.hasOwn(METADATA_ONLY_ON, key) && !METADATA_ONLY_ON[key].includes(action)) continue;
    // An object under a labelled key (a nested record) is not a sentence: dropped rather than printed as [object Object].
    if (typeof raw === 'object' && !Array.isArray(raw)) continue;
    const value = key === 'promisedAt'
      ? momentsWords(raw, zone)
      : Array.isArray(raw)
      ? raw.map((v) => (typeof v === 'string' ? ar(FIELD_AR, v) : String(v))).join('، ')
      : typeof raw === 'boolean'
        ? (raw ? 'نعم' : 'لا')
        : key === 'callResult'
          ? ar(CONTACT_RESULT_AR, String(raw))
          : DATE_KEYS.has(key)
            ? dayWords(raw)
            : key === 'statementId'
              ? statementRef.get(String(raw)) ?? null
              : CODED_METADATA_KEYS.includes(key)
                ? VALUE_AR[key]?.[String(raw)] ?? null
                : (VALUE_AR[key]?.[String(raw)] ?? String(raw));
    if (value && value.trim()) parts.push(`${label}: ${value}`);
  }
  return parts.length ? parts.join(' · ') : null;
}

/**
 * «الزبون على الخط» — A TAKE FROM A COLLEAGUE WRITES TWO LINES (customer-on-the-line.ts), AND EACH NAMES THE OTHER PERSON.
 *
 *   · the CLAIMED line of the one who took it carries `fromUserId` in its metadata: «الزبون اتصل — أخدته على الخط من <name>»;
 *   · the RELEASED line of the one it was taken from keeps her in `userId` (the column cannot be empty) and `takenBy` in its
 *     metadata. The actor of THAT line is the one who pressed, not the one who lost the order, so it never reads as though she
 *     had let it go: «تحرير الطلب — <taker>: اتسحب من <name> على الخط…».
 *
 * The words say what the system KNOWS — nothing was logged on the order since she pulled it («ما سجّلت عليه شي») — and never that she
 * did not call: a call nobody logged would make that a permanent lie on the order's history (review of #216).
 *
 * Read from the metadata TEXT, inside a try: a row that is not JSON keeps its static label and breaks nothing.
 */
function onTheLinePeople(row: { reason?: string | null; metadata?: string | null }): { fromUserId?: string; takenBy?: string } {
  if (row.reason !== CUSTOMER_CALLED_BACK_REASON && row.reason !== TAKEN_ON_THE_LINE_REASON) return {};
  try {
    const m = JSON.parse(row.metadata ?? 'null') as { fromUserId?: unknown; takenBy?: unknown } | null;
    return {
      ...(m && typeof m.fromUserId === 'string' ? { fromUserId: m.fromUserId } : {}),
      ...(m && typeof m.takenBy === 'string' ? { takenBy: m.takenBy } : {}),
    };
  } catch {
    return {};
  }
}

/** A claim-history row in the words of «الزبون على الخط»: the other person named, the taker as the actor of the release she caused. */
function onTheLineWords<T extends { userId: string; reason: string | null; metadata: string | null }>(row: T, nameOf: Map<string, string>): T {
  const { fromUserId, takenBy } = onTheLinePeople(row);
  if (row.reason === CUSTOMER_CALLED_BACK_REASON && fromUserId && nameOf.has(fromUserId)) {
    return { ...row, reason: `الزبون اتصل — أخدته على الخط من ${nameOf.get(fromUserId)}` };
  }
  if (row.reason === TAKEN_ON_THE_LINE_REASON && takenBy && nameOf.has(takenBy) && nameOf.has(row.userId)) {
    return { ...row, userId: takenBy, reason: `اتسحب من ${nameOf.get(row.userId)} على الخط — الزبون اتصل وما كانت سجّلت عليه شي` };
  }
  return row;
}

/**
 * «أرجِع «لا يرد» للطابور» — A SUPERVISOR'S RETURN IS THE SUPERVISOR'S (return-no-answer-pile.ts).
 *
 * The line is written in the HOLDER's name (`userId`: the column cannot be empty), so drawn as it stands it reads as though she
 * had let her own order go — the very misreading `auto-release.ts` closed for the system's releases. Its metadata names who
 * pressed: the actor becomes that person, and the sentence says it («أرجعها <name>»). Nobody to name (a line without a readable
 * `by`) keeps the static label above and the holder as the actor.
 *
 * The name the line was written with is the fallback: an account hard-deleted since is not in the users read, and the history
 * must still say who.
 */
function managerReturnWords<T extends { action: string; userId: string; reason: string | null; metadata: string | null }>(
  row: T,
  nameOf: Map<string, string>
): T {
  const by = managerReturnedBy(row);
  if (!by) return row;
  const name = nameOf.get(by.id) ?? by.name;
  if (name && !nameOf.has(by.id)) nameOf.set(by.id, name);
  return { ...row, userId: by.id, ...(name ? { reason: `أرجعها ${name} للطابور — ما حدا وصل لزبونها` } : {}) };
}

/**
 * The words of a claim-history line's reason. Only «رجع للطابور فوراً» has two: the line's own metadata says which rule wrote it (`ruleOfLine`), a line with no mark — every line the
 * older doors wrote — reads the older word, and every other reason reads its one word.
 */
/**
 * Request C2 (DoD 6: no screen prints «جولة» under the plan): an OLD rounds release (written before the plan stopped them) reads without the word while the plan is on. With
 * the plan off the line reads as it always did (`CLAIM_REASON_AR`).
 */
const ROUND_RELEASE_UNDER_PLAN_AR = 'تحرير تلقائي — مرّت مدة التحرير بلا ردّ، ورجع للطابور';

/**
 * What the timeline needs of the plan: the number each «لا يرد» line counted as, or null for a press that did not count, and the rule's attempts (request Q3b: «محاولة N
 * من M» says the rule in force's M). Null as a whole = the plan is off.
 */
type TimelinePlan = { numbers: Map<object, number | null>; limit: number };

/**
 * ONE COUNTER ON THE TIMELINE TOO (request C2, decision 9). With «إثبات المكالمات وجدول المحاولات» on, the order's lines are folded by the plan's own function
 * (`cadenceLineNumbers`, the door's and the desk's fold, with the dues the lines stored) and each «لا يرد» line reads «محاولة N من 5» — the attempt it COUNTED as — or
 * «ضغطة ما انحسبت» when it did not; another result reads «اتصال» with no number (the line's running `attemptNumber` is not an attempt of the plan). The plan off, or no
 * line, or no country on the order: null, and every title is main's.
 */
async function planOfTimeline(
  tx: Tx,
  orderId: string,
  contacts: readonly { companyId: string; createdAt: Date; result: string; attemptNumber: number; nextFollowUpAt: Date | null }[]
): Promise<TimelinePlan | null> {
  if (!contacts.length) return null;
  const since = await cadenceSince(tx, contacts[0].companyId);
  if (!since) return null;
  const order = await tx.order.findUnique({
    where: { id: orderId },
    select: { country: { select: { timezone: true, weekendDays: true, workHoursStart: true, workHoursEnd: true } } },
  });
  if (!order?.country) return null;
  // Request Q3b: the rule in force, read once for this timeline (cached) — the lines are numbered by the rule the door judges the next press by.
  // Request Q4d (21/11): THIS ORDER's rule — its own attempts and days when an owner's rule names its store, a product of its current lines or its channel.
  const companyId = contacts[0].companyId;
  const rule = await orderRuleOnce(tx, companyId, orderId, () => readConfirmationRule(tx, companyId))();
  return { numbers: cadenceLineNumbers(contacts, cadenceCalOf(since, order.country, rule)) as Map<object, number | null>, limit: cadenceLimit(rule) };
}

/** The words before «عبر …» of a contact line: main's «محاولة اتصال N» with the plan off; the plan's counted attempt with it on. */
function contactLineWords(row: { attemptNumber: number; result: string }, plan: TimelinePlan | null): string {
  if (!plan) return `محاولة اتصال ${row.attemptNumber}`;
  if (!(NO_ANSWER_RESULTS as readonly string[]).includes(row.result)) return 'اتصال';
  const n = plan.numbers.get(row);
  return typeof n === 'number' ? attemptWords(n, plan.limit) : 'ضغطة ما انحسبت محاولة';
}

/**
 * AU-F05-2 (c3) — A DECISION THE DOOR NEVER SAVED SAYS SO. The order window (`ConfirmationActions.submitAction`) writes her line
 * (`PHONE · CONFIRMED` / `PHONE · REJECTED`) BEFORE the confirmation door answers; a refusal (VERSION_CONFLICT, CALL_REQUIRED, a missing
 * field, the twin question…) leaves the line on the log claiming a decision that never happened. NOTHING WRITTEN CHANGES: the timeline
 * reads the line beside the status log.
 *
 * A window decision line is SAVED when a `CONFIRMATION` status log of the same value, by the same person (`changedById` = the line's
 * `employeeId`), lies in HER window: after her PREVIOUS window decision line and before her NEXT one (both exclusive; the start or the end
 * of time when there is none). A log a little BEFORE the line counts too — older code asked the door first and wrote the line after, and
 * no date cut-off is drawn; today her own log of that value before her line exists only when the order was already in that state, and
 * the window hides the decision buttons then. A colleague's line never bounds her window. A retry from the same dialog writes no second
 * line, so the later log still saves the first one.
 * Ties: her lines are ordered by `createdAt`, then `id`; lines of the same instant share it, and a log of that very instant belongs to the
 * LAST of them (the earlier ones end just before it).
 * Only the window's method is read: the bots (`v1/landing-chat.ts › recordAttempt`, used by `order-amend.ts` and `whatsapp/bot/order-door.ts`)
 * write `OTHER` in the same transaction as their log, and are never marked.
 */
const UNSAVED_DECISION_SUFFIX_AR = ' — لم يُحفظ القرار';
const WINDOW_DECISION_METHOD = 'PHONE';

type DecisionLine = { id: string; employeeId: string; contactMethod: string; result: string; createdAt: Date };
type DecisionLog = { changedById: string; statusType: string; newValue: string | null; createdAt: Date };

function unsavedDecisionLines<L extends DecisionLine>(contacts: readonly L[], statusLogs: readonly DecisionLog[]): Set<L> {
  // Her CONFIRMATION logs, once: person + value → the instants, ascending.
  const logsOf = new Map<string, number[]>();
  for (const s of statusLogs) {
    if (s.statusType !== 'CONFIRMATION' || s.newValue === null) continue;
    const key = `${s.changedById}|${s.newValue}`;
    const list = logsOf.get(key);
    if (list) list.push(s.createdAt.getTime());
    else logsOf.set(key, [s.createdAt.getTime()]);
  }
  for (const list of logsOf.values()) list.sort((a, b) => a - b);

  // Her window decision lines, in one order: createdAt, then id.
  const decisions = contacts
    .filter((l) => l.contactMethod === WINDOW_DECISION_METHOD && (DECISION_RESULTS as readonly string[]).includes(l.result))
    .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime() || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));

  const unsaved = new Set<L>();
  const previousOf = new Map<string, L>();
  // Each line is judged when her NEXT line is met (or at the end), so one pass knows both neighbours.
  const judge = (l: L, prev: L | undefined, next: L | undefined) => {
    const at = l.createdAt.getTime();
    const lo = prev?.createdAt.getTime() ?? -Infinity;
    const loInclusive = prev !== undefined && lo === at; // a tie: the log of that instant is the later line's
    const hi = next?.createdAt.getTime() ?? Infinity;
    const saved = (logsOf.get(`${l.employeeId}|${l.result}`) ?? []).some((t) => (t > lo || (loInclusive && t === lo)) && t < hi);
    if (!saved) unsaved.add(l);
  };
  const beforeOf = new Map<L, L | undefined>();
  for (const l of decisions) {
    const prev = previousOf.get(l.employeeId);
    beforeOf.set(l, prev);
    if (prev) judge(prev, beforeOf.get(prev), l);
    previousOf.set(l.employeeId, l);
  }
  for (const last of previousOf.values()) judge(last, beforeOf.get(last), undefined);
  return unsaved;
}

function claimReasonWords(row: { reason: string | null; metadata: string | null }, plan: TimelinePlan | null = null): string | null {
  if (!row.reason) return null;
  if (plan && row.reason === ROUND_RELEASE_REASON) return ROUND_RELEASE_UNDER_PLAN_AR;
  if (row.reason === NO_ANSWER_RETURNED_REASON && ruleOfLine(row) === 'plan') return PLAN_RETURNED_WORDS_AR;
  // A reason a person TYPED shows as typed; a CODE nobody wrote words for (an old writer, a new one before its words) is left out, never printed in English.
  if (!Object.hasOwn(CLAIM_REASON_AR, row.reason) && CODE_SHAPED_REASON.test(row.reason)) return null;
  return ar(CLAIM_REASON_AR, row.reason);
}

/** A stored code (`SOME_REASON`, `PULL_NEXT`): capitals, digits and underscores, nothing a person types in a sentence. */
const CODE_SHAPED_REASON = /^[A-Z][A-Z0-9_]+$/;

/** «نقل الطلب»: whom it went to — the transfer door and «نفّذ الاقتراح» both store `newOwner` (an id) in the line's metadata. */
function transferTargetId(row: { action: string; metadata: string | null }): string | null {
  if (row.action !== 'TRANSFERRED') return null;
  try {
    const m = JSON.parse(row.metadata ?? 'null') as { newOwner?: unknown } | null;
    return m && typeof m.newOwner === 'string' && m.newOwner ? m.newOwner : null;
  } catch {
    return null;
  }
}

/** «إلى <name>» on a transfer line: the colleague it went to. Nobody readable (a deleted account, an older line) says nothing. */
function transferWords(row: { action: string; metadata: string | null }, nameOf: ReadonlyMap<string, string>): string | null {
  const to = transferTargetId(row);
  const name = to ? nameOf.get(to) : undefined;
  return name ? `إلى ${name}` : null;
}

/** The status log's note when «دخلت الدفعة» wrote it (`ops/shipments`): `batch 12` — in words, with the same number. */
function statusNoteWords(note: string | null): string | null {
  const m = note ? /^batch (\d+)$/.exec(note.trim()) : null;
  return m ? `دفعة ${m[1]}` : note;
}

/**
 * ONE EVENT, ONE LINE (the owner, 17/12: «صلّح السجل»). Some doors write an event into its own table AND an activity row of the
 * same meaning, and the history showed both, one under the other with the same title:
 *
 *   · CLAIMED / RELEASED / TRANSFERRED — the claim door, the transfer door and «نفّذ الاقتراح» write the ownership line
 *     (`orderClaimHistory`, which carries the reason in words) and an activity of the same action, by the same person;
 *   · SHIPPING_STATUS_CHANGED — `recordShippingMove` writes the status line («الشحن: … ← …», with its note) and the activity,
 *     from and to the same values, by the same person;
 *   · DELIVERY_ATTEMPT — the delivery-attempt door writes the attempt (number, result, reason, note) and the activity naming
 *     the same attempt number, by the same person.
 *
 * The activity copy is dropped ONLY when its twin is on this timeline: the same action (or the same from/to, or the same
 * attempt number), the same person, within `TWIN_WINDOW_MS` (the two rows are written one after the other by one press). Each
 * twin answers for ONE activity row, the closest pairs first (`twinnedActivities`); an activity whose twin is absent (an older row, a twin written by nobody) is
 * the only record of its event, and it stays. Nothing is written or deleted: the audit screen, the agents' numbers and the
 * events for the replies system read the tables, not this.
 *
 * «نفّذ الاقتراح» (`ai-apply.ts`) writes its ownership line in the AGENT's name and its activity in the name of the person who
 * pressed: two people, so its activity is not a twin and keeps naming who pressed.
 */
const TWIN_WINDOW_MS = 60_000;
const OWNERSHIP_TWINS = new Set(['CLAIMED', 'RELEASED', 'TRANSFERRED']);

/** The key an activity row shares with its twin in another table, or null for an action that has no twin. */
function activityTwinKey(
  row: { action: string; userId: string | null; previousStatus?: string | null; newStatus?: string | null },
  meta: Record<string, unknown> | null
): string | null {
  if (!row.userId) return null;
  if (OWNERSHIP_TWINS.has(row.action)) return `own|${row.action}|${row.userId}`;
  if (row.action === 'SHIPPING_STATUS_CHANGED') {
    if (!row.previousStatus || !row.newStatus) return null;
    return `ship|${row.previousStatus}|${row.newStatus}|${row.userId}`;
  }
  if (row.action === 'DELIVERY_ATTEMPT') {
    const n = meta?.attemptNumber;
    return typeof n === 'number' ? `dl|${n}|${row.userId}` : null;
  }
  return null;
}

const byId = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/**
 * The activity rows whose twin is on the timeline. NOT GREEDY IN TIME ORDER (review of #837): a copy taken first could steal the
 * twin of a later copy — «نفّذ الاقتراح» at t0 (the copy in the presser's name, its ownership line in the agent's), then a
 * hand transfer by the same presser at t30: the t0 copy would take the t30 line and vanish, the one record of who pressed, and
 * the t30 copy would show twice. So every (copy, twin) of one key within the window is listed, the closest pairs are taken
 * first (ties: the earlier pair, then the ids), and a pair counts only while both its sides are still free. One answer
 * whatever order the rows arrive in.
 */
function twinnedActivities<A extends { id: string; createdAt: Date; action: string; userId: string | null; previousStatus?: string | null; newStatus?: string | null }>(
  activities: readonly A[],
  metaOf: ReadonlyMap<A, Record<string, unknown> | null>,
  twins: readonly { id: string; key: string; at: Date }[]
): Set<A> {
  const twinsOf = new Map<string, { id: string; at: number }[]>();
  for (const t of twins) {
    const list = twinsOf.get(t.key);
    const twin = { id: t.id, at: t.at.getTime() };
    if (list) list.push(twin);
    else twinsOf.set(t.key, [twin]);
  }
  const pairs: { row: A; twin: string; gap: number; first: number }[] = [];
  for (const row of activities) {
    const key = activityTwinKey(row, metaOf.get(row) ?? null);
    const at = row.createdAt.getTime();
    for (const twin of (key && twinsOf.get(key)) || []) {
      const gap = Math.abs(twin.at - at);
      if (gap <= TWIN_WINDOW_MS) pairs.push({ row, twin: twin.id, gap, first: Math.min(twin.at, at) });
    }
  }
  pairs.sort((a, b) => a.gap - b.gap || a.first - b.first || byId(a.row.id, b.row.id) || byId(a.twin, b.twin));
  const dropped = new Set<A>();
  const taken = new Set<string>();
  for (const p of pairs) {
    if (dropped.has(p.row) || taken.has(p.twin)) continue;
    dropped.add(p.row);
    taken.add(p.twin);
  }
  return dropped;
}

/**
 * A DELIVERY ATTEMPT'S LINE IS NOW ITS ONLY LINE (its activity copy, which read «تسجيل محاولة توصيل», is not drawn beside it), so
 * it reads in words of its own: the attempt's results that the status words do not name (`FAILED`, `RESCHEDULED`, `OTHER` read
 * as themselves before) take the attempt's own words (`ATTEMPT_RESULT_AR`), and a failure reason written as a code (the
 * statement's «صلّح الطلب» writes `CUSTOMER_REFUSED`, an attempt with no reason `OTHER`) reads its label. A reason a person
 * typed is shown as typed; a result nobody wrote words for is left out of the title, never shown raw.
 */
function deliveryLineTitle(row: { attemptNumber: number; result: string }): string {
  const words = (Object.hasOwn(STATUS_VALUE_AR, row.result) && STATUS_VALUE_AR[row.result]) || (Object.hasOwn(ATTEMPT_RESULT_AR, row.result) && ATTEMPT_RESULT_AR[row.result]);
  return words ? `محاولة توصيل ${row.attemptNumber} — ${words}` : `محاولة توصيل ${row.attemptNumber}`;
}

function deliveryLineDetail(row: { failureReason: string | null; note: string | null }): string | null {
  const reason = row.failureReason;
  if (!reason) return row.note;
  return Object.hasOwn(DELIVERY_FAILURE_REASON_LABELS, reason) ? DELIVERY_FAILURE_REASON_LABELS[reason].ar : reason;
}

export async function orderTimeline(tx: Tx, orderId: string): Promise<TimelineEvent[]> {
  const [statusLogs, claims, contacts, callLogs, readings, deliveries, notes, activities, changeRequests, issues] = await Promise.all([
    tx.orderStatusLog.findMany({ where: { orderId }, orderBy: { createdAt: 'asc' } }),
    tx.orderClaimHistory.findMany({ where: { orderId }, orderBy: { createdAt: 'asc' } }),
    tx.orderContactAttempt.findMany({ where: { orderId }, orderBy: { createdAt: 'asc' } }),
    tx.callLog.findMany({ where: { orderId }, orderBy: { createdAt: 'asc' } }),
    tx.callHelperReading.findMany({ where: { orderId }, orderBy: { startedAt: 'asc' } }),
    tx.deliveryAttempt.findMany({ where: { orderId }, orderBy: { createdAt: 'asc' } }),
    tx.orderNote.findMany({ where: { orderId }, orderBy: { createdAt: 'asc' } }),
    tx.orderActivity.findMany({ where: { orderId }, orderBy: { createdAt: 'asc' } }),
    tx.orderChangeRequest.findMany({ where: { orderId }, orderBy: { createdAt: 'asc' } }),
    tx.orderIssue.findMany({ where: { orderId }, orderBy: { createdAt: 'asc' } }),
  ]);

  const actorIds = new Set<string>();
  for (const row of statusLogs) actorIds.add(row.changedById);
  for (const row of claims) actorIds.add(row.userId);
  // «الزبون على الخط»: the colleague an order was taken from, and the one who took it, are named in the two lines of a take.
  for (const row of claims) for (const id of Object.values(onTheLinePeople(row))) actorIds.add(id);
  // «أرجِع «لا يرد» للطابور»: the supervisor who pressed it (the line itself is in the holder's name).
  for (const row of claims) {
    const by = managerReturnedBy(row);
    if (by) actorIds.add(by.id);
  }
  // «نقل الطلب»: whom it went to is named on the line.
  for (const row of claims) {
    const to = transferTargetId(row);
    if (to) actorIds.add(to);
  }
  for (const row of contacts) actorIds.add(row.employeeId);
  for (const row of callLogs) if (row.moderatorId) actorIds.add(row.moderatorId);
  for (const row of readings) actorIds.add(row.userId);
  for (const row of notes) if (row.authorId) actorIds.add(row.authorId);
  for (const row of activities) if (row.userId) actorIds.add(row.userId);
  // The person who recorded a delivery attempt is named on its line (its activity copy, which named her, is not drawn).
  for (const row of deliveries) if (row.deliveryAgentId) actorIds.add(row.deliveryAgentId);
  for (const row of changeRequests) actorIds.add(row.requestedById);
  for (const row of issues) actorIds.add(row.raisedById);

  // Every activity's metadata, parsed once (the twin key, the title and the details all read it).
  const metaOf = new Map(activities.map((row) => [row, metadataOf(row.metadata)]));
  // «صلّح الطلب»: the statement each forced outcome was decided on, by its reference (its id is never shown) — only a statement of
  // THIS order's company and store. Read only when such a line exists: the order's store, then one statement read.
  const forcedIds = [
    ...new Set(
      activities
        .filter((row) => row.action === FORCED_OUTCOME)
        .map((row) => metaOf.get(row)?.statementId)
        .filter((id): id is string => typeof id === 'string')
    ),
  ];
  // «موعد اتصال» moved onto the kept order by the duplicates rule: its hour is read in the order's country zone — read only when such a line exists.
  const wantsZone = activities.some((row) => row.action === 'DUPLICATE_CALLBACK_NOTED' && metaOf.get(row)?.promisedAt !== undefined);
  const [users, statements, zone] = await Promise.all([
    actorIds.size ? tx.user.findMany({ where: { id: { in: [...actorIds] } }, select: { id: true, name: true } }) : [],
    forcedIds.length
      ? tx.order.findUnique({ where: { id: orderId }, select: { companyId: true, storeId: true } }).then((order) =>
          // An order with no store has no statement of its store: nothing is read, and no reference is shown.
          order?.storeId
            ? tx.courierStatement.findMany({
                where: { id: { in: forcedIds }, companyId: order.companyId, storeId: order.storeId },
                select: { id: true, reference: true },
              })
            : []
        )
      : [],
    wantsZone
      ? tx.order.findUnique({ where: { id: orderId }, select: { country: { select: { timezone: true } } } }).then((o) => o?.country?.timezone ?? null)
      : Promise.resolve<string | null>(null),
  ]);
  const nameOf = new Map(users.map((u) => [u.id, u.name]));
  const statementRef = new Map<string, string>(statements.map((st) => [st.id, st.reference]));
  // One event, one line: the activity copies whose twin is on this timeline (read only — nothing is written).
  const twinned = twinnedActivities(activities, metaOf, [
    ...claims.map((row) => ({ id: `cl_${row.id}`, key: `own|${row.action}|${row.userId}`, at: row.createdAt })),
    ...statusLogs
      .filter((row) => row.statusType === 'SHIPPING')
      .map((row) => ({ id: `st_${row.id}`, key: `ship|${row.previousValue}|${row.newValue}|${row.changedById}`, at: row.createdAt })),
    ...deliveries
      .filter((row) => row.deliveryAgentId)
      .map((row) => ({ id: `dl_${row.id}`, key: `dl|${row.attemptNumber}|${row.deliveryAgentId}`, at: row.createdAt })),
  ]);
  const claimRows = claims.map((row) => managerReturnWords(onTheLineWords(row, nameOf), nameOf));
  // Request C2 (decision 9, one counter): null with «إثبات المكالمات وجدول المحاولات» off — then every line below is main's.
  const plan = await planOfTimeline(tx, orderId, contacts);
  // AU-F05-2: the window's decision lines the door never saved (read only — nothing is written).
  const unsaved = unsavedDecisionLines(contacts, statusLogs);

  const STATUS_TYPE: Record<string, string> = {
    CONFIRMATION: 'التأكيد',
    SHIPPING: 'الشحن',
    SETTLEMENT: 'التسوية',
    LEGACY: 'الحالة',
  };

  const events: TimelineEvent[] = [
    ...statusLogs.map((row) => ({
      id: `st_${row.id}`,
      kind: 'STATUS' as const,
      at: row.createdAt,
      title: `${STATUS_TYPE[row.statusType] ?? row.statusType}: ${ar(STATUS_VALUE_AR, row.previousValue)} ← ${ar(STATUS_VALUE_AR, row.newValue)}`,
      detail: statusNoteWords(row.note),
      actorId: row.changedById,
      actorName: nameOf.get(row.changedById) ?? null,
    })),
    ...claimRows.map((row) => {
      /*
       * A RELEASE NOBODY PRESSED IS THE SYSTEM'S (the owner's ruling 4/11). Its `userId` is the agent who held the order — the
       * column cannot be empty — and drawn as the actor it read as though she had let it go. `auto-release.ts`.
       */
      const automatic = isAutomaticRelease(row);
      return {
        id: `cl_${row.id}`,
        kind: 'OWNERSHIP' as const,
        at: row.createdAt,
        title: wordsOf(CLAIM_ACTION_AR, row.action, UNKNOWN_EVENT_AR),
        detail: [transferWords(row, nameOf), claimReasonWords(row, plan)].filter(Boolean).join(' — ') || null,
        actorId: automatic ? null : row.userId,
        actorName: automatic ? SYSTEM_ACTOR_AR : nameOf.get(row.userId) ?? null,
      };
    }),
    ...contacts.map((row) => ({
      id: `ct_${row.id}`,
      kind: 'CONTACT' as const,
      at: row.createdAt,
      title: `${contactLineWords(row, plan)} عبر ${ar(CONTACT_METHOD_AR, row.contactMethod)} — ${ar(CONTACT_RESULT_AR, row.result)}${unsaved.has(row) ? UNSAVED_DECISION_SUFFIX_AR : ''}`,
      detail: row.note,
      actorId: row.employeeId,
      actorName: nameOf.get(row.employeeId) ?? null,
    })),
    ...callLogs.map((row) => ({
      id: `cg_${row.id}`,
      kind: 'CONTACT' as const,
      at: row.callDate ?? row.createdAt,
      title: `مكالمة — ${ar(CONTACT_RESULT_AR, row.result)}`,
      detail: row.notes,
      actorId: row.moderatorId,
      actorName: row.moderatorId ? nameOf.get(row.moderatorId) ?? null : null,
    })),
    // «مساعد الاتصال»: the same words the call sheet shows (`readingLine`), at the moment the call was placed, in the name of the
    // one who placed it. A CONTACT line with no attempt number: nothing here is counted, and nothing is written.
    ...readings.map((row) => ({
      id: `ch_${row.id}`,
      kind: 'CONTACT' as const,
      at: row.startedAt,
      title: `مساعد الاتصال: ${readingLine(row)}`,
      detail: HELPER_READING_SOURCE_AR,
      actorId: row.userId,
      actorName: nameOf.get(row.userId) ?? null,
    })),
    ...deliveries.map((row) => ({
      id: `dl_${row.id}`,
      kind: 'DELIVERY' as const,
      at: row.createdAt,
      title: deliveryLineTitle(row),
      detail: deliveryLineDetail(row),
      actorId: row.deliveryAgentId,
      actorName: row.deliveryAgentId ? nameOf.get(row.deliveryAgentId) ?? null : null,
    })),
    ...notes.map((row) => ({
      id: `nt_${row.id}`,
      kind: 'NOTE' as const,
      at: row.createdAt,
      title: wordsOf(NOTE_KIND_AR, row.kind, UNKNOWN_NOTE_AR),
      detail: row.body,
      actorId: row.authorId,
      actorName: row.authorId ? nameOf.get(row.authorId) ?? null : null,
    })),
    ...changeRequests.map((row) => ({
      id: `cr_${row.id}`,
      kind: 'CHANGE_REQUEST' as const,
      at: row.createdAt,
      title: `طلب تعديل — ${ar(STATUS_VALUE_AR, row.status)}`,
      detail: row.reason,
      actorId: row.requestedById,
      actorName: nameOf.get(row.requestedById) ?? null,
    })),
    ...issues.map((row) => ({
      id: `is_${row.id}`,
      kind: 'ISSUE' as const,
      at: row.createdAt,
      title: `إشكال إدخال: ${ar(ISSUE_REASON_AR, row.reason)} — ${ar(STATUS_VALUE_AR, row.status)}`,
      detail: row.note,
      actorId: row.raisedById,
      actorName: nameOf.get(row.raisedById) ?? null,
    })),
    // Activities repeat some of the above; keep only the ones nothing else covers (`twinnedActivities`).
    ...activities
      .filter((row) => row.action !== 'STATUS_CHANGED' && !twinned.has(row))
      .map((row) => ({
        id: `ac_${row.id}`,
        kind: 'ACTIVITY' as const,
        at: row.createdAt,
        title: activityTitle(row, metaOf.get(row) ?? null),
        detail:
          [readableMetadata(row.action, metaOf.get(row) ?? null, statementRef, zone), row.action === DECISION_ACTION ? duplicateTwinsWords(metaOf.get(row) ?? null) : null]
            .filter(Boolean)
            .join(' · ') || null,
        actorId: row.userId,
        actorName: row.userId ? nameOf.get(row.userId) ?? null : null,
      })),
  ];

  return events.sort((a, b) => a.at.getTime() - b.at.getTime());
}
