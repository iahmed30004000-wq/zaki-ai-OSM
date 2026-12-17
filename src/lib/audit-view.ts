/**
 * WHAT THE AUDIT SCREEN SAYS ABOUT A ROW — IN ARABIC, WITH A WAY TO THE THING IT NAMES.
 *
 * The log writes machine words on purpose (`ORDER_STATUS_CHANGED`, `Wallet`, a uuid):
 * they are stable keys, and nothing here changes what is written. This file is only
 * how the SCREEN reads them. Three rules decide every function below:
 *
 *   · NOTHING IS EVER HIDDEN BY A WORD WE DO NOT KNOW. A code with no Arabic falls back to
 *     the code itself — an audit row that reads blank is worse than one that reads in Latin;
 *   · a link is drawn only to a place that exists and is the record's own (an order, a product) —
 *     the permission to OPEN it is the page's, asked by the screen (`mayOpen`), not here;
 *   · the filter reads what the screen sends, and ignores what it does not understand rather
 *     than guessing — a typo'd date is «no date», not a 500.
 */

import { typed } from './text-search';

/** The record kinds the log carries, as people name them. */
export const ENTITY_AR: Record<string, string> = {
  Order: 'طلب', OrderChangeRequest: 'طلب تعديل', OrderChannel: 'قناة طلبات', Customer: 'عميل', CustomerBlock: 'حظر عميل',
  Product: 'منتج', ProductImage: 'صورة منتج', ProductReview: 'تقييم منتج', ProductionBatch: 'دفعة إنتاج', Category: 'تصنيف',
  Offer: 'عرض', User: 'مستخدم', Role: 'دور', Company: 'الشركة', Store: 'متجر', StorePage: 'صفحة متجر', StoreMenu: 'قائمة المتجر',
  StoreFont: 'خط المتجر', StoreRedirect: 'تحويل رابط', LandingPage: 'صفحة هبوط', Wallet: 'محفظة', WalletMovement: 'حركة محفظة',
  WalletTransfer: 'تحويل بين محافظ', CourierStatement: 'كشف مندوب', SettlementMatch: 'مطابقة كشف', DailyClosing: 'إغلاق يومي',
  Expense: 'مصروف', Payslip: 'قسيمة راتب', CommissionRule: 'قاعدة عمولة', CommissionEntry: 'عمولة', CommissionPayout: 'صرف عمولات',
  PenaltyRule: 'قاعدة غرامة', ConfirmationRule: 'قاعدة خاصة لمركز التأكيد', ConfirmationJobRole: 'دور بمركز التأكيد', DeliveryProvider: 'شركة شحن', DeliveryFee: 'أجرة توصيل', ShippingBatch: 'دفعة شحن',
  Region: 'منطقة', Country: 'دولة', AdAccount: 'حساب إعلانات', Campaign: 'حملة', TrackingPixel: 'بكسل تتبّع',
  CustomConversion: 'تحويل مخصّص', TelegramSource: 'مصدر تلجرام', TelegramWebhook: 'ويب هوك تلجرام', WhatsAppConnection: 'ربط واتساب',
  WhatsAppConversation: 'محادثة واتساب', WhatsAppMessage: 'رسالة واتساب', SystemToken: 'مفتاح نظام', SystemSetting: 'إعداد نظام',
  App: 'تطبيق', AppInstall: 'تثبيت تطبيق', JobRun: 'مهمة مجدولة', Partner: 'شريك', PartnerWithdrawal: 'مسحوب شريك', PartnerStandingAmount: 'مبلغ ثابت لمسحوبات شريك', Warehouse: 'مخزن',
};

/** The last word of an action code, as a verb. Applied to the row's own record kind. */
const VERB_AR: Record<string, string> = {
  CREATED: 'إنشاء', UPDATED: 'تعديل', DELETED: 'حذف', RECORDED: 'تسجيل', APPROVED: 'اعتماد', PUBLISHED: 'نشر',
  CHANGED: 'تغيير', SET: 'ضبط', ENDED: 'إنهاء', IMPORTED: 'استيراد', UPLOADED: 'رفع', RENAMED: 'تسمية جديدة',
  REVERTED: 'تراجع', SAVED: 'حفظ', REFUSED: 'رفض', DISABLED: 'تعطيل', ENABLED: 'تفعيل', DUPLICATED: 'نسخ',
  CONNECTED: 'ربط', DISCONNECTED: 'فصل', REMOVED: 'إزالة', RETIRED: 'إيقاف', STOPPED: 'إيقاف', REGISTERED: 'تسجيل',
  CHECKED: 'فحص', SYNCED: 'مزامنة', PAID: 'صرف', ACCRUED: 'استحقاق', COUNTED: 'جرد', RECEIVED: 'استلام',
  RESOLVED: 'تسوية', MATCHED: 'مطابقة', TRANSFERRED: 'نقل', REVERSED: 'عكس', CLEARED: 'مسح',
};

/** Whole codes whose meaning is not their last word — security, orders, money. */
const ACTION_AR: Record<string, string> = {
  // S26b: the shadow counters found a difference from the legacy figure (detail codes are in the row; their Arabic summary is BACKLOG ERP-S26b-6)
  SHADOW_DIFF: 'فرق عدّاد المخزون',
  ERP_LINK_SWITCH: 'تغيير الربط مع الإدارة العامة', ERP_COUNTER_MODE: 'تغيير وضع المخزون لبلد',
  USER_LOGGED_IN: 'تسجيل دخول', USER_LOGGED_OUT: 'تسجيل خروج', USER_REGISTERED: 'تسجيل مستخدم جديد',
  INITIAL_SUPER_ADMIN_CREATED: 'إنشاء أوّل مدير', USER_CREATED_BY_ADMIN: 'إنشاء مستخدم من المدير',
  USER_PASSWORD_RESET_BY_ADMIN: 'إعادة تعيين كلمة مرور من المدير', PASSWORD_RESET_REQUESTED: 'طلب استعادة كلمة المرور',
  PASSWORD_RESET_COMPLETED: 'استعادة كلمة المرور', USER_PERMISSION_OVERRIDE_REMOVED: 'إزالة استثناء صلاحية',
  TWO_FACTOR_ENABLED: 'تفعيل التحقّق بخطوتين', TWO_FACTOR_FAILED: 'فشل التحقّق بخطوتين', TWO_FACTOR_RESET: 'إعادة ضبط التحقّق بخطوتين',
  TWO_FACTOR_RECOVERY_USED: 'استعمال رمز استرداد', TWO_FACTOR_DEVICE_TRUSTED: 'الوثوق بجهاز', PASSKEY_FAILED: 'فشل مفتاح المرور',
  PASSKEY_REGISTERED: 'تسجيل مفتاح مرور', PASSKEY_REMOVED: 'حذف مفتاح مرور', SUPER_ADMIN_OVERRIDE: 'تجاوز بصلاحية المدير الأعلى',
  ORDER_CREATED: 'إنشاء طلب', ORDER_CREATED_AI_INTAKE: 'إنشاء طلب من المساعد', ORDER_CREATED_TELEGRAM: 'إنشاء طلب من تلجرام',
  ORDER_UPDATED: 'تعديل طلب', ORDER_UPDATED_BY_CHANGE_REQUEST: 'تعديل طلب بموجب طلب تعديل', ORDER_UPDATED_IN_BATCH: 'تعديل طلب قبل إغلاق الشحنة', ORDER_CONFIRMED: 'تأكيد طلب',
  ORDER_REJECTED: 'رفض طلب', ORDER_STATUS_CHANGED: 'تغيير حالة طلب', ORDER_CLAIMED: 'سحب طلب', ORDER_RELEASED: 'إرجاع طلب للطابور',
  ORDER_TRANSFERRED: 'نقل طلب لموظف آخر', ORDER_LOCKED: 'قفل طلب', ORDER_UNLOCKED: 'فتح قفل طلب', ORDER_ISSUE_RAISED: 'رفع إشكال على طلب',
  ORDER_ISSUE_CORRECTED: 'تصحيح إشكال طلب', ORDER_VOIDED_AFTER_ISSUE: 'إبطال طلب بعد إشكال', ORDER_WRITTEN_OFF: 'شطب طلب', LEGACY_CLOSED_NO_MONEY: 'قفل طلبات قديمة بلا باركود كمحصَّلة (بلا حركة مال)', PICKED_CLOSED_NO_MONEY: 'قفل طلبات محدَّدة بيد المالك كمحصَّلة (بلا حركة مال)',
  ORDERS_EXPORTED: 'تصدير طلبات', SHIPPING_STATUS_CHANGED: 'تغيير حالة الشحن', SHIPPING_INFO_UPDATED: 'تعديل معلومات الشحن', DELIVERY_FEE_CHANGED: 'تغيير أجرة التوصيل',
  SHIPPING_BATCH_OUT_FOR_DELIVERY: 'خروج دفعة شحن للتوصيل',
  DELIVERY_UNDONE: 'تراجع عن تسجيل تسليم طلب', RETURN_UNDONE: 'تراجع عن تسجيل مرتجع طلب', LEGACY_CLOSE_TAKEN_BACK: 'تراجع عن «إقفال القديمة» على طلب (بلا حركة مال)',
  COURIER_SEND_CLEARED: 'فكّ إرسال عالق للشركة', SHIPMENT_CANCEL_COURIER_TOLD: 'إبلاغ الشركة بإلغاء طرد', PARCEL_ATTESTED_IN_HAND: 'تأكيد أن الطرد بين يدي المستودع', SHIP_HOLD_SET: 'إيقاف شحن طلب', SHIP_HOLD_RELEASED: 'رفع إيقاف شحن طلب', RETURN_RECEIVED: 'استلام مرتجع', RETURNS_RECEIVED_ALL: 'استلام كل المرتجعات دفعة واحدة', LABELS_PRINTED: 'طباعة بوالص',
  CHANGE_REQUEST_APPROVED: 'اعتماد طلب تعديل', CHANGE_REQUEST_REJECTED: 'رفض طلب تعديل', CHANGE_REQUEST_RAISED: 'رفع طلب تعديل',
  CHANGE_REQUEST_WITHDRAWN: 'سحب طلب تعديل', POSTPONED_RETURNED_TO_QUEUE: 'إرجاع مؤجَّل للطابور',
  // «أرجِع «لا يرد» للطابور» (`/api/confirmation/desks/[agentId]/return-no-answer`): a supervisor returned a colleague's pile; the row's record is her.
  DESK_NO_ANSWER_RETURNED: 'إرجاع كومة «لا يرد» لموظفة للطابور',
  // «الطلب يرجع للطابور فوراً (تجريبي)» (`/api/settings/no-answer-returns`): the owner's second switch beside «نظام الجولات».
  NO_ANSWER_RETURNS_SWITCHED: 'تشغيل أو إيقاف «الطلب يرجع للطابور فوراً»',
  // «تسوية السطور النظيفة عند الاعتماد» (`/api/settings/per-line-settlement`): the owner's switch for settling a statement's clean orders at the approval; and the press that settles them on an already-approved statement (`.../settle-clean`).
  PER_LINE_SETTLEMENT_SWITCHED: 'تشغيل أو إيقاف «تسوية السطور النظيفة عند الاعتماد»',
  // «تسليم ومرتجع المكاتب: مين بيسمع؟» (`/api/settings/desk-announcements`, F-20): who hears a delivery or a return recorded at the desks.
  DESK_ANNOUNCEMENTS_SWITCHED: 'تغيير «تسليم ومرتجع المكاتب: مين بيسمع؟»',
  // «تعديل السطور بيربط الطلب بالعرض الجديد» (`/api/settings/offer-follows-lines`, F-10): whether a lines edit re-binds the order's offer.
  OFFER_FOLLOWS_LINES_SWITCHED: 'تشغيل أو إيقاف «تعديل السطور بيربط الطلب بالعرض الجديد»',
  // «قيد عكسي ما بيقبل حركة إلها صاحب» (`/api/settings/reversal-refuses-owned`, F-27): whether the wallet screen refuses a reversal of money that has an owner.
  REVERSAL_OWNER_SWITCHED: 'تشغيل أو إيقاف «قيد عكسي ما بيقبل حركة إلها صاحب»',
  // «يوم التقارير بتوقيت المتجر» (`/api/settings/store-day-reports`, F-33): whether every report's day is cut at the store's midnight.
  STORE_DAY_REPORTS_SWITCHED: 'تشغيل أو إيقاف «يوم التقارير بتوقيت المتجر»',
  STATEMENT_CLEAN_LINES_SETTLED: 'تسوية الطلبات النظيفة لكشف معتمد',
  // «إثبات المكالمات وجدول المحاولات» (`/api/settings/call-proof`, step A of Confirmation Center v2): the owner's switch; and a «لا يرد» the server refused for want of a logged «اتصال» press.
  CALL_PROOF_SWITCHED: 'تشغيل أو إيقاف «إثبات المكالمات وجدول المحاولات»',
  // «لازم مكالمة مسجّلة قبل التأكيد أو الرفض» (`/api/settings/call-before-decision`, «call logging» C1): the store's switch.
  CALL_BEFORE_DECISION_SWITCHED: 'تشغيل أو إيقاف «لازم مكالمة مسجّلة قبل التأكيد أو الرفض» لمتجر',
  INTAKE_FILTER_SWITCHED: 'تشغيل أو إيقاف «فلتر الاستقبال»',
  QUEUE_PRIORITY_SWITCHED: 'تشغيل أو إيقاف «أولوية الطابور»',
  EOD_REPORT_SUBMITTED: 'إرسال تقرير نهاية اليوم',
  QUEUE_MODES_CHANGED: 'تعديل ساعات وضعَي الطابور',
  // «أرقام القاعدة» (`/api/settings/confirmation-rule`, request Q3a of 19/11): a save of the rule's numbers, and a «رجّع» (back to a version, or a pending change cancelled).
  CONFIRMATION_RULE_CHANGED: 'تعديل أرقام قاعدة مركز التأكيد',
  CONFIRMATION_RULE_REVERTED: 'رجوع لنسخة سابقة من أرقام قاعدة مركز التأكيد (أو إلغاء تعديل معلّق)',
  // A store's centre settings (`/api/settings/confirmation-center`, stage 1 of the rebuild): a save, the distribution mode included, and a «رجّع».
  CONFIRMATION_CENTER_CHANGED: 'تعديل إعدادات مركز التأكيد لمتجر',
  CONFIRMATION_SEATS_CHANGED: 'تعديل أدوار مكتب التأكيد وقواعد كل دور لمتجر',
  CONFIRMATION_CENTER_REVERTED: 'رجوع لنسخة سابقة من إعدادات مركز التأكيد لمتجر (أو إلغاء تعديل معلّق)',
  // The girls' flow of a store (`…/confirmation-center/agent-flow`, 30/11): turned to the new centre or back, with from and to.
  CONFIRMATION_AGENT_FLOW_SWITCHED: 'تشغيل أو إطفاء شاشة البنات الجديدة لمتجر',
  // The rules engine of a store (`…/confirmation-center/rules-engine`, RE2a1): a save, a «رجّع» or a cancel; and its one switch, with from and to.
  RULES_ENGINE_CHANGED: 'تعديل قواعد المحرك الجديد لمتجر (حفظ أو رجّع أو إلغاء تعديل معلّق)',
  RULES_ENGINE_SWITCHED: 'تشغيل أو إطفاء المحرك الجديد لمتجر',
  RULES_EDITOR_SWITCHED: 'تشغيل أو إطفاء المحرر الجديد لصفحة قواعد التأكيد لمتجر',
  WINBACK_RULES_SWITCHED: 'تشغيل أو إطفاء قواعد الاسترجاع الجديدة لمتجر',
  WINBACK_POOL_SWITCHED: 'تشغيل أو إطفاء مخزن الاسترجاع المشترك لمتجر',
  // The ends job (RE2f): a one-off rule of the rules engine ended by itself — its date, duration, count or condition — written once, with the reason.
  RULES_ENGINE_ONEOFF_ENDED: 'انتهاء قاعدة عابرة بالمحرك الجديد (تاريخ أو مدة أو عدد أو شرط)',
  // The distribution mode of a store (`…/confirmation/distribution/mode`, 30/11): who switched it, from what, to what.
  CONFIRMATION_MODE_SWITCHED: 'تبديل وضع توزيع طلبات التأكيد لمتجر',
  // «قواعد خاصة» (`/api/confirmation/rules` and `…/[id]`, request Q4c of 21/11): a rule of the owner's written, stopped (never deleted), renamed, or re-dated.
  CONFIRMATION_OWN_RULE_CREATED: 'إنشاء قاعدة خاصة لمركز التأكيد',
  CONFIRMATION_OWN_RULE_STOPPED: 'إيقاف قاعدة خاصة لمركز التأكيد',
  CONFIRMATION_OWN_RULE_RENAMED: 'تغيير اسم قاعدة خاصة لمركز التأكيد',
  CONFIRMATION_OWN_RULE_DATES_CHANGED: 'تغيير مدة قاعدة خاصة لمركز التأكيد',
  CONFIRMATION_OWN_RULE_ROLES_CHANGED: 'تغيير أدوار قاعدة خاصة لمركز التأكيد',
  CONFIRMATION_JOB_ROLE_CREATED: 'إنشاء دور بمركز التأكيد',
  CONFIRMATION_JOB_ROLE_CHANGED: 'تغيير دور أو مناوباته',
  CONFIRMATION_JOB_ROLE_STOPPED: 'توقيف دور بمركز التأكيد',
  CONFIRMATION_JOB_ROLE_STARTED: 'ترجيع دور بمركز التأكيد',
  // «نفّذ الاقتراح» (stage 7): a person handed an order to the agent the AI suggested; the row carries the decision and its reason.
  ORDER_AI_SUGGESTION_APPLIED: 'تنفيذ اقتراح توزيع من الذكاء',
  INTEGRATION_SETTING_SAVED: 'حفظ إعداد ربط (واتساب أو تيليجرام)',
  INTEGRATION_SETTING_CLEARED: 'مسح إعداد ربط محفوظ بالموقع',
  LEAD_CONVERTED: 'تحويل ليد لطلب',
  LEAD_DISMISSED: 'إزالة ليد من القايمة',
  LEADS_V2_SWITCHED: 'تشغيل أو إيقاف «ليدز الصفحات»',
  WINBACK_V2_SWITCHED: 'تشغيل أو إيقاف «الاسترجاع اليومي»',
  WINBACK_ASSIGNED: 'تحديد مين بيتصل بطلب للاسترجاع',
  WINBACK_CALLED: 'تسجيل نتيجة اتصال استرجاع',
  WINBACK_OFFER_SELECTED: 'اختيار عرض على طلب استرجاع',
  WINBACK_AUTO_DROPPED: 'نزول طلبات ملغاة للاسترجاع تلقائياً',
  WINBACK_BACKLOG_RELEASED: 'نزول المتراكم من الملغاة تلقائياً (حسب الوقت والعدد)',
  WINBACK_RELEASE_CHANGED: 'تغيير إعداد نزول المتراكم تلقائي (وقت، عدد، تشغيل)',
  AGENT_COMMISSION_CHANGED: 'تعديل «حاسبة عمولة الموظفات (تقدير)»',
  CALL_PROOF_REFUSED: 'رفض تسجيل «لا يرد» لأنه ما في ضغطة «اتصال» مسجّلة (أو ما مرّت 30 ثانية)',
  WALLET_TRANSFER: 'تحويل بين محافظ', WALLET_MOVEMENT_RECORDED: 'تسجيل حركة محفظة', WALLET_MOVEMENT_REVERSED: 'عكس حركة محفظة',
  // «القيد العكسي على تحويل» (`PATCH /api/finance/transfers/:id`, and the reversal of one leg from the wallet): both legs, one reason.
  WALLET_TRANSFER_REVERSED: 'عكس تحويل بين محافظ',
  // «الشركاء والنسب» and «سحب شريك» (`/api/finance/partners`, `/api/finance/partners/draws`): the shares of the net profit, and a partner's withdrawal.
  PARTNERS_SAVED: 'حفظ الشركاء ونسبهم', PARTNER_DRAW_RECORDED: 'تسجيل سحب شريك',
  // «المسحوبات» (`/api/finance/partners/withdrawals`, 22/11): a record of what a partner took, its cancel, and the standing amounts.
  PARTNER_WITHDRAWAL_RECORDED: 'تسجيل مسحوب شريك', PARTNER_WITHDRAWAL_CANCELLED: 'إلغاء مسحوب شريك', PARTNER_STANDING_SAVED: 'حفظ المبالغ الثابتة لمسحوبات شريك',
  // «أسعار الصرف» (`/api/finance/exchange-rates`, 23/11 F8): the owner's typed rates (the Syrian pound, an override).
  EXCHANGE_RATES_SAVED: 'حفظ أسعار الصرف اليدوية',
  // «عبّي السعر للقديم بسعر اليوم» (F8, the owner's exception): old draws priced at today's rate, and one such row edited or cleared.
  PARTNER_DRAWS_BACKFILLED: 'تعبئة «ما يعادله» لسحوبات قديمة بسعر اليوم (استثناء)', PARTNER_DRAW_EQUIVALENT_EDITED: 'تعديل أو مسح «ما يعادله» لسحب انعبّى بسعر اليوم',
  WALLET_OPENING_COUNTED: 'جرد افتتاحي لمحفظة', WALLET_STOPPED: 'إيقاف محفظة', DAILY_CLOSING_RECORDED: 'تسجيل إغلاق يومي',
  DAILY_CLOSING_APPROVED: 'اعتماد إغلاق يومي', STATEMENT_APPROVED: 'اعتماد كشف', STATEMENT_IMPORTED: 'استيراد كشف',
  STATEMENT_MATCHED: 'مطابقة كشف', SETTLEMENT_DIFFERENCE_RESOLVED: 'تسوية فرق كشف', SETTLEMENT_DIFFERENCES_RESOLVED_BULK: 'بتّ جماعي في فروق كشف', SETTLEMENT_UNLINKED_LINES_PARKED: 'تركين كل أسطر كشف بلا طلب (قيد المراجعة)', COMMISSION_PAID: 'صرف عمولات',
  STATEMENT_UNMENTIONED_ORDER_ANSWERED: 'قرار بشأن طلب لم يذكره كشف', STATEMENT_LINE_LINKED_BY_HAND: 'ربط سطر كشف بطلب يدوياً',
  SALARY_PAID: 'صرف راتب', EXPENSE_RECORDED: 'تسجيل مصروف', EXPENSE_VOIDED: 'إلغاء مصروف', STOCK_RECEIVED: 'استلام مخزون', STOCK_RECOUNTED: 'إعادة جرد مخزون',
  // The warehouses (`/api/geo/warehouses/**`): created, renamed and stopped read «verb + مخزن»; these two do not end in a verb that says it.
  WAREHOUSE_STARTED: 'تشغيل مخزن', WAREHOUSE_KEEPERS_SET: 'تحديد أمناء مخزن', STOCK_PLACED_IN_WAREHOUSES: 'توزيع المخزون على المخازن',
  // The stock transfers between a store's warehouses (`/api/inventory/transfers/**`, W3a).
  STOCK_TRANSFER_SENT: 'إرسال نقل بضاعة', STOCK_TRANSFER_RECEIVED: 'استلام نقل بضاعة', STOCK_TRANSFER_CANCELLED: 'إلغاء نقل بضاعة',
  STOCK_TRANSFER_DIFFERENCE_APPROVED: 'اعتماد فرق نقل بضاعة',
  // 20/11 (W7b): the owner's press on a transfer to another country.
  STOCK_TRANSFER_APPROVED: 'اعتماد نقل بضاعة لبلد تاني',
  // Goods out of a warehouse for good (`/api/inventory/exits/**`, W6a).
  STOCK_EXIT_REQUESTED: 'طلب إخراج بضاعة', STOCK_EXIT_APPROVED: 'اعتماد إخراج بضاعة', STOCK_EXIT_REJECTED: 'رفض إخراج بضاعة',
  // Count sheets of a warehouse (`/api/inventory/counts/**`, W5a).
  STOCK_COUNT_OPENED: 'فتح ورقة جرد', STOCK_COUNT_ANSWERED: 'كتابة عدّ بورقة جرد', STOCK_COUNT_SUBMITTED: 'تسليم ورقة جرد',
  STOCK_COUNT_APPROVED: 'اعتماد ورقة جرد', STOCK_COUNT_VOIDED: 'إلغاء ورقة جرد',
  // The same article in two stores (`/api/inventory/pairs/**`, W7a).
  PRODUCT_PAIR_SAVED: 'ربط منتج بتوأمه بمتجر تاني', PRODUCT_PAIR_REMOVED: 'شيل ربط منتج بتوأمه',
  STOCK_OPENING_COUNTED: 'جرد افتتاحي للمخزون', SYSTEM_TOKEN_CREATED: 'إنشاء مفتاح نظام', SYSTEM_TOKEN_REVOKED: 'إلغاء مفتاح نظام',
  CUSTOMER_BLOCKED: 'حظر عميل', CUSTOMER_BLOCK_RELEASED: 'رفع حظر عميل', CUSTOMER_BULK_VIEW: 'اطّلاع جماعي على عملاء',
  SETTINGS_UPDATED: 'تعديل إعدادات', JOB_RUN_MANUAL: 'تشغيل مهمة يدوياً', TELEGRAM_MESSAGE_CORRECTED: 'تعديل رسالة تلجرام يدوياً',
  // «ملاحظات داخلية» and «أنا بتابعها» in the WhatsApp inbox (17/12), and its switch «إشعار رسائل واتساب للمتابِعة» (`/api/settings/whatsapp-follower-notice`).
  WHATSAPP_NOTE_ADDED: 'كتابة ملاحظة داخلية على محادثة واتساب',
  WHATSAPP_CONVERSATION_FOLLOWED: 'متابعة محادثة واتساب («أنا بتابعها»)',
  WHATSAPP_CONVERSATION_UNFOLLOWED: 'ترك متابعة محادثة واتساب («اتركها»)',
  WHATSAPP_FOLLOWER_NOTICE_SWITCHED: 'تشغيل أو إيقاف «إشعار رسائل واتساب للمتابِعة»',
  // A Telegram or WhatsApp message the database refused for good, answered 200 so it is not sent for ever (`inbound-dropped.ts`, AU-F31-1).
  INBOUND_MESSAGE_DROPPED: 'رسالة واردة ما انحفظت (رفضتها قاعدة البيانات نهائياً)',
};

const looksLikeCode = (s: string) => /^[A-Z][A-Z0-9_]*$/.test(s);

/** One short Arabic phrase for what happened. Falls back to the code itself — never blank. */
export function describeAction(action: string, entity: string): string {
  if (ACTION_AR[action]) return ACTION_AR[action];
  if (looksLikeCode(action)) {
    const verb = VERB_AR[action.split('_').pop() ?? ''];
    const what = ENTITY_AR[entity];
    if (verb && what) return `${verb} ${what}`;
    if (verb) return verb;
  }
  return action;
}

export const entityLabel = (entity: string): string => ENTITY_AR[entity] ?? entity;

/**
 * Where the record named by a row lives, if it has a page of its own. Only the two that do:
 * an order (`/orders/<id>` — the canonical address) and a product (`/products/<id>`).
 * Everything else is plain text; a link that lands on a list is a promise the row cannot keep.
 */
export function entityHref(entity: string, entityId: string): string | null {
  if (!/^[0-9a-f-]{8,}$/i.test(entityId)) return null;
  if (entity === 'Order') return `/orders/${entityId}`;
  if (entity === 'Product') return `/products/${entityId}`;
  return null;
}

export interface AuditQuery {
  user?: string;
  entity?: string;
  q?: string;
  from?: string;
  to?: string;
}

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const day = (v: string | null): string | undefined => (v && DAY.test(v) && !Number.isNaN(Date.parse(v)) ? v : undefined);
const word = (v: string | null, max = 80): string | undefined => {
  const t = (v ?? '').trim();
  return t && t !== 'all' ? t.slice(0, max) : undefined;
};

/** What the screen asked, read strictly: anything it cannot understand is «not asked». */
export function readAuditQuery(params: URLSearchParams): AuditQuery {
  return {
    user: word(params.get('user')),
    entity: word(params.get('entity')),
    q: word(params.get('q')),
    from: day(params.get('from')),
    to: day(params.get('to')),
  };
}

/**
 * The `where` for `auditLog.findMany`. The company is not optional and not the caller's to widen.
 * `q` finds an action code, the record's id, or the Arabic words of an action or a record kind
 * (typing «حذف» or «طلب» finds the codes that read so).
 * Day bounds follow the orders list: the whole of both days, in UTC.
 */
export function auditWhere(companyId: string, query: AuditQuery) {
  const and: Record<string, unknown>[] = [];
  if (query.user) and.push(query.user === 'system' ? { userId: null } : { userId: query.user });
  if (query.entity) and.push({ entity: query.entity });
  if (query.from || query.to) {
    and.push({
      createdAt: {
        ...(query.from ? { gte: new Date(`${query.from}T00:00:00.000Z`) } : {}),
        ...(query.to ? { lte: new Date(`${query.to}T23:59:59.999Z`) } : {}),
      },
    });
  }
  if (query.q) {
    const needle = query.q;
    const byArabic = Object.entries(ACTION_AR)
      .filter(([, ar]) => ar.includes(needle))
      .map(([code]) => code);
    const byEntity = Object.entries(ENTITY_AR)
      .filter(([, ar]) => ar.includes(needle))
      .map(([e]) => e);
    const byVerb = Object.entries(VERB_AR)
      .filter(([, ar]) => ar.includes(needle))
      .map(([code]) => ({ action: { endsWith: `_${code}` } }));
    and.push({
      OR: [
        { action: typed(needle.replace(/\s+/g, '_')) },
        ...byVerb,
        { entityId: { startsWith: needle, mode: 'insensitive' } },
        ...(byArabic.length ? [{ action: { in: byArabic } }] : []),
        ...(byEntity.length ? [{ entity: { in: byEntity } }] : []),
      ],
    });
  }
  return { companyId, ...(and.length ? { AND: and } : {}) };
}

/**
 * What changed, as a line a person can read: the first few plain fields of the saved JSON as
 * «key: value». The full text stays on the row's tooltip — this is the glance, not the record.
 * Not JSON, or JSON with nothing plain in it, falls back to the text cut short.
 */
export function summariseChange(raw: string | null | undefined, max = 90): string {
  if (!raw) return '—';
  try {
    const value: unknown = JSON.parse(raw);
    if (value && typeof value === 'object' && !Array.isArray(value)) {
      const parts = Object.entries(value as Record<string, unknown>)
        .filter(([, v]) => ['string', 'number', 'boolean'].includes(typeof v) && String(v) !== '')
        .slice(0, 4)
        .map(([k, v]) => `${k}: ${String(v)}`);
      if (parts.length) {
        const line = parts.join(' · ');
        return line.length > max ? `${line.slice(0, max)}…` : line;
      }
    }
  } catch {
    /* not JSON — shown as it is */
  }
  return raw.length > max ? `${raw.slice(0, max)}…` : raw;
}
