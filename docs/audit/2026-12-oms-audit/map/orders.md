Marks: [key] = the permission the screen asks before drawing; «server:» = what the door asks. Route file of every path = `src/app/api<path>/route.ts`. (skim) = labels and calls read, body not.

## 1. /orders
- URL /orders · page src/app/(system)/(shell)/orders/page.tsx → `<OrdersScreen />` · src/components/screens/OrdersScreen.tsx · gate `['orders.view']` (src/lib/route-registry.ts:162)
- URL /orders/[id] · src/app/(system)/(shell)/orders/[id]/page.tsx → `redirect('/orders?highlight=<id>')`; no screen of its own
- Header: title «الطلبات», description «كل الطلبات بحالتها ومَن يحملها — الحالة والفلتر يقرآن نفس الشيء»
  - «إدخال طلب سريع» [orders.create] → opens CreateOrderModal
  - fold «متقدم» (holds «تصدير · استيراد · إدخال بالذكاء»):
    - «تصدير» [reports.export] → opens GET /api/reports/export?<filters> in a new tab
    - «استيراد طلبات» [orders.import + orders.create] → ImportOrdersDialog
    - «ترحيل طلبات قديمة» [orders.import + orders.create + orders.migrate] → MigrateOrdersDialog
    - «إدخال بالذكاء الاصطناعي» [orders.create] → AiOrderModal
- Filters:
  - search box «ابحث برقم الطلب، الرمز، اسم العميل، أو الهاتف…» (aria «ابحث في الطلبات»); nothing is sent until the search button is pressed
  - scan button, title «امسح بوليصة الطلب — QR أو باركود»
  - select «فلتر الحالة» («كل الحالات» + states) · select «فلتر الجهة» («كل الجهات» + GET /api/orders/sources) · product picker «ابحث عن منتج…» · select «فلتر المحافظة» («كل المحافظات») · select «فلتر شركة الشحن» («كل شركات الشحن» · «بلا شركة شحن بعد») · date range «تاريخ الطلب» · select «فلتر ماسكه» («ماسكه: الكل» · «ما حدا ماسكه» · names) — drawn only when GET /api/orders/holders answers
  - toggle «متأخرة 10 أيام+ من الشحن» + select «عدد أيام التأخير» while it is on · «إعادة تعيين (n)» · saved views (not read)
- Figures: tiles and state counts from GET /api/orders/summary?<filters>, asked only when a filter changes
- List: checkbox «تحديد كل الطلبات في هذه الصفحة» · «عرض a–b من أصل N طلب (مفلترة)» · «إظهار كل النتائج (N)» (limit=500) / «العودة للعرض بالصفحات» · per row: checkbox «تحديد الطلب <رقم>», the row itself «افتح الطلب <رقم>» → the order window, print icon «اطبع بوليصة <رقم>» [ops.labels], customer-history button (not read) · pager → GET /api/orders?page=
- Bulk bar (while rows are ticked): «محدَّد: N طلب» · paper-size picker · «طباعة البوالص» [ops.labels] · «PDF» · «تصدير المحدَّد» [reports.export] → GET /api/reports/export?ids= · «إلغاء التحديد»
- Calls: once GET /api/delivery-providers, /api/orders/sources, /api/orders/holders · GET /api/orders?page&limit=25&q&status&productId&source&courierId&from&to&lateDays&regionId&holderId (250 ms after a filter change; again every 30 s and on focus / visibility / online) · GET /api/orders/summary
- Phone: quick create first; filters, the late toggle and the reset inside the fold «فلاتر (n)»; the bulk bar is a bottom strip with a fold «المزيد» («مقاس الورق · PDF · تصدير»); arrows of the order window are icons only

## 2. The order window — src/components/orders/OrderDetailModal.tsx
- Opened from a row of /orders and from `?highlight=` (other screens open it too; not traced). Title «الطلب <رقم>»; subtitle «أُنشئ في … • قناة الطلب: … • المصدر: … • صفحة الهبوط: … • العرض: … • تيليجرام: …» (phone: the date and the channel only)
- Loads: GET /api/orders/[id]?<the list's filters> · GET /api/orders/[id]/timeline · GET /api/settings/channels
- Arrows «الطلب التالي» (title «الطلب التالي (الأحدث)») / «الطلب السابق» (title «الطلب السابق (الأقدم)») — drawn only when the server sent neighbour ids (server: `orders.navigate`) → GET /api/orders/[neighbour]
- Feedback line with a dismiss button; error panel with «إغلاق»
- Card «whose hands» — OrderResponsibility.tsx (GET /api/orders/[id]/transfer on every order change):
  - sentence: «بين يدي <الاسم> (أنت) · منذ …» / «لم يستلمه أحد بعد — متاح في الطابور» / «لم يستلمه أحد بعد — تابع لـ<الاسم>» / «انأكّد من غير ما حدا يستلمه — أكّده <الاسم>»
  - «استلمه أنا» [orders.unlock, not the holder] → field «السبب (لماذا تستلمه أنت)» (min 5) → «استلمه» → POST /api/orders/[id]/claim?mode=override {reason}
  - «سحبه منه» [orders.release; for another's order also orders.unlock; order not decided] → «السبب (لماذا يُسحب منه)» (min 3) → «أعِده للطابور» → DELETE /api/orders/[id]/claim?reason=
  - «تحويل لزميل» [the GET says mayTransfer; disabled with no candidate] → select «يُحوَّل إلى (موظفو التأكيد)» / «(زملاء بنفس الرتبة فقط)» + «السبب» (min 3) → «حوّل الطلب» → POST /api/orders/[id]/transfer {targetUserId, reason} · «إلغاء»
- Strip «حالة الطلب»: state badge · courier chip · tracking number · settlement chip · closing chips · lock chip with the holder's name (read-only)
- Phone only: «المحصَّل عند الباب» figure
- Card «معلومات العميل» — CustomerCard.tsx:
  - «طلبات سابقة (n)» → dialog «طلبات العميل السابقة» (GET /api/customers/[id]/history)
  - «تعديل» / «إغلاق» → POST /api/orders/[id]/lock, then the form
  - read rows: «الاسم» · «رقم الهاتف» · «تواصل» (contact strip: «اتصال», «رسالة نصية», «واتساب OMS», «واتساب الخارجي» — body not read) · «رقم إضافي» · «المحافظة» (or «لم تُحدَّد — لا يمكن حساب أجرة التوصيل · المكتوب: …») · «عنوان التوصيل»
  - switch «زبون جملة» [confirmation.rules_edit] → GET / PUT /api/customers/[id]/duplicates-exempt (asks before turning on: «علّمه جملة»)
  - form: «اسم العميل» text · «رقم الهاتف» text · «رقم إضافي (اختياري)» text · «المحافظة — <البلد>» select («— اختر المحافظة —») · «عنوان التوصيل» text — no validation in the browser
  - «حفظ بيانات العميل» → not confirmed: PATCH /api/orders/[id] {expectedVersion, customerName, customerPhone, customerAltPhone, customerAddress, regionId} (server: orders.edit · foreign lock 423 · version 409 · DUPLICATE_PHONE); confirmed: dialog «تعديل الطلب» / «طلب تعديل» with «ليش بدّه يتعدّل؟» (required) and «طبّق التعديل» / «ارفع الطلب» → POST /api/orders/[id]/change-requests · «إلغاء»
- Card «بيانات الطلب» — OrderLinesCard.tsx (chip «عرض: <الاسم>»):
  - lines: product name · «القطع: …» · «العدد × سعر القطعة + n هدية» · line total; row «سعر البيع» · «الكمية» · «الخصم» · «أجرة التوصيل» (or «تُحدَّد مع الشحنة»); «سعر البيع شامل التوصيل.»; «ملاحظات الطلب: …»
  - «تعديل» / «إغلاق» → the lock, then: lines editor (product, count, line price, «تأكدت من السعر», add a product — component read in part) · «الخصم على الطلب» number (min 0, step 0.01) · «بضاعة الطلب بعد الخصم (بدون التوصيل والإضافات)» preview · «حصة <منتج> من الخصم» · «ملاحظات الطلب» textarea
  - «حفظ بيانات الطلب» (disabled: busy · discount too big or invalid · a changed count without «تأكدت من السعر» · a confirmed order with a piece lacking size/colour) → not confirmed: PATCH /api/orders/[id] {expectedVersion, items[{productId, quantity, unitPrice, priceChecked}], discountAmount, customerNotes} (server: orders.edit · orders.change_price for a typed price · LINES_COMMITTED · PRICE_NOT_CONFIRMED); confirmed: one line → reason dialog → POST …/change-requests; several lines changed → refused in words; a price alone → refused in words · «إلغاء»
- Card «المقاس واللون لكل قطعة» — OrderPieces.tsx (products with variants only; GET /api/orders/[id]/pieces): selects «القطعة n» («(مجانًا)» for a gift piece) · «حفظ القطع» per line [orders.edit] → PUT /api/orders/[id]/pieces {itemId, units}
- Card «تصحيح الألوان» — OrderPieceCorrection.tsx: select «القطعة» · select «اللون الجديد» · «السبب» (max 300) · «إرسال الطلب» → POST /api/orders/[id]/piece-requests · pending rows «موافقة» / «رفض» (server: orders.piece_decide) → POST /api/piece-requests/[id]/decide · «الألوان الحقيقية» (server: orders.real_colours) → dialog with selects «القطعة n» and «حفظ الألوان» → POST /api/orders/[id]/real-colours
- Card «الشحن والتوصيل» — ShippingSection.tsx:
  - facts: «شركة التوصيل» · «رقم التتبع» · «دفعة الشحن» · «طلع من مخزن» · «شُحن في» · «خرج للتوصيل» · «سُلّم في» · «سبب الفشل» · «سبب الإرجاع»; without orders.change_status: «الشحن والتوصيل للعرض فقط — تحريكه من صلاحية فريق الشحن.»
  - by state: «بدء التغليف» · «جاهز للاستلام» · «تم الشحن» · «خرج للتوصيل» · «تم التسليم» · «فشل التوصيل» · «طلب إرجاع» · «إعادة شحن» · «تم الإرجاع» → POST /api/orders/[id]/shipping {action: 'transition', to, expectedVersion} (server: orders.change_status)
  - «رقم التتبع» → dialog «بيانات التتبع»: select «شركة التوصيل» («— بدون —») · «رقم التتبع» · «رسوم التوصيل ($)» number (disabled without orders.change_fee) · «سبب تغيير الأجرة (اختياري)» (max 300) · «حفظ» → POST …/shipping `assign_provider`, then `update_tracking` · «إلغاء»
  - «تسجيل محاولة» → dialog «تسجيل محاولة توصيل»: «النتيجة *» · «ملاحظة» (required for «أخرى») · «تسجيل» → POST /api/orders/[id]/delivery-attempts
  - dialog «تسجيل فشل التوصيل»: «سبب الفشل *» · «ملاحظة» · «تأكيد الفشل»; dialog «طلب إرجاع»: «سبب الإرجاع *» · «ملاحظة» · «تأكيد الإرجاع»
  - review-link button [orders.rating_link] → GET /api/orders/[id]/rating-link (not read)
- Stages strip (read-only)
- Card «ملاحظات داخلية» — OrderNotes.tsx: the thread · textarea «اكتب ملاحظة لمن يكمل هذا الطلب…» (2 characters at least; Enter sends, Shift+Enter breaks the line) · icon button «أضف الملاحظة (Enter)» [orders.note] → POST /api/orders/[id]/notes
- The call block (desk: end of the left column; phone: right after the customer):
  - card «تعديل هذا الطلب» / «طلبٌ على هذا الطلب» (confirmed order) [orders.request_change]: «تعديل · إلغاء · تأجيل» → dialog «تعديل طلب مؤكد» / «طلب على طلب مؤكد» (src/components/screens/confirmation/ActionDialogs.tsx:267): three choices «تعديل» · «إلغاء» · «تأجيل»; «الحقل المطلوب تعديله» select (اسم العميل · هاتف العميل · الهاتف البديل · العنوان · المحافظة · الكمية · المنتج · السعر (إجمالي الكمية) · الخصم · ملاحظات العميل); «القيمة الجديدة» (text · number min 0 · governorate select · product picker); for a count with no visible offer «سعر السطر كاملاً للعدد الجديد» + «تأكدت من السعر»; «سبب الإلغاء» select; «يُؤجَّل حتى» date (min today); «سبب التعديل» / «ما قاله العميل» textarea (required, 5 characters at least); «إرسال الطلب» / «طبّق الآن» → POST /api/orders/[id]/change-requests (+ PATCH /api/orders/[id] with `changeRequestId` when it applies at once)
  - three notices for whoever records calls [orders.confirm or confirmation.work]: duplicate suspect (GET …/duplicate-suspect) · intake flags (GET …/intake-flags) · shape risk [insights.view] (GET …/shape-risk) — not read
  - «الطلب مو بين يديك» with a sentence, in place of the panel, for an agent who does not hold the order
  - card «تسجيل نتيجة الاتصال» — ConfirmationActions.tsx (chips «محاولات: n», «متابعة: <التاريخ>», the workflow state); buttons, hidden once the order is confirmed, rejected or cancelled:
    - «العميل أجاب» → POST /api/orders/[id]/contact-attempts, then POST /api/orders/[id]/confirmation {action: 'contact_result', result: 'ANSWERED', expectedVersion}
    - «لا يرد» → the same with NO_ANSWER (shut by the call proof, with its sentence)
    - «تأجيل» → form «موعد المتابعة *» (datetime) + «ملاحظة المتابعة» → `schedule_follow_up`
    - «متابعة» → the same form
    - «تأكيد الطلب» (shut when a call of hers is required) → form «ملاحظة تأكيد (اختياري)» (alerts: governorate missing, a piece missing) → `confirm`
    - «العميل رفض» → form «سبب الرفض *» select + «ملاحظة إضافية» (required for «أخرى») → `reject`
    - «رقم خاطئ» → `contact_result` WRONG_NUMBER
    - form buttons «إلغاء» / «تأكيد»; dialog «الزبون عنده طلب مؤكَّد بنفس المنتج»: «رفضه كمكرر» · «طلب تاني فعلاً — أكّد» · «رجوع»
    - server: orders.confirm · the holder rule (NOT_HELD) · foreign lock 423 · version 409
    - phone: «تأكيد الطلب» first and full width, then a row named «نتيجة الاتصال», then the other three
- Right column:
  - «الملخص المالي»: product · «العرض / الكمية» · post-order additions · «ما يدفعه العميل»: «قيمة البضاعة» · «الخصم» · «أجرة التوصيل» («(داخلة في السعر)» / «تُحدَّد عند إنشاء الشحنة») · switch «شامل التوصيل» [orders.change_fee, before hand-over] → POST /api/orders/[id]/delivery-included (asks first: «اجعله شامل التوصيل» / «أضف التوصيل») · «المحصَّل عند الباب» · «تكاليفنا على هذا الطلب» [finance.view + costs.view]: «تكلفة البضاعة» · «العمولة»
  - «جهة الطلب»: «تعديل» / «إغلاق» [orders.assign] → select («— بلا قناة —» + channels) + «حفظ القناة» → PATCH /api/orders/[id] {expectedVersion, channelId}
  - «سجل الأحداث (n)» + «إظهار الكل (n)» / «إظهار الأحدث فقط»

## 3. CreateOrderModal — «طلب سريع جديد» (src/components/orders/CreateOrderModal.tsx; submit and labels read)
- GET /api/orders/form-options on opening
- «1. بيانات العميل»: phone (tel, required, «مثال: 09xxxxxxxx»; on leaving the box with 7 characters or more → GET /api/customers?q= fills the name, the address and the governorate and shows the existing-customer notice) · «اسم العميل الكامل *» · «رقم بديل» · select «المحافظة» (required, «اختر المحافظة») · address (required, «الشارع، البناء، المنطقة...»)
- «2. المنتجات»: lines editor (product, offer, count, price) · checkbox for delivery included
- fold «اختياري»: «3. التعيين والمصدر» — select «المودريتور المسؤول» («تعيين تلقائي / بدون») · select «قناة الطلب» («— اختر القناة —»); «4. الملاحظات» — «ملاحظات العميل (وقت التوصيل المفضل...)» · «ملاحظات داخلية»
- checkbox to confirm at once, for whoever may confirm (its label was not re-read)
- two buttons, cancel and submit (labels not re-read); submit is open when the name has 2 characters, the phone 7, and every line a product → POST /api/orders {customer fields, regionId, items[{productId, offerId, quantity, unitPrice}], priceIncludesDelivery, channelId, moderatorId, customerNotes, internalNotes, confirmNow?} (server: orders.create); with the box, then POST /api/orders/[id]/confirmation

## 4. AiOrderModal — «إدخال طلب بالذكاء الاصطناعي» (skim)
- paste button · textarea · parse button → POST /api/orders/ai-intake · review form «الاسم» · «الرقم» · «المحافظة — <البلد>» select · «العنوان» · product picker «ابحث عن منتج…» · «الكمية» · «الإجمالي (<العملة>)» · «المصدر / اسم الصفحة» · «الملاحظات» · «إلغاء» / confirm → POST /api/orders/ai-intake (server: orders.create)

## 5. ImportOrdersDialog — «استيراد طلبات من ملف» (skim)
- file box (.csv, .xlsx) → POST /api/orders/import (reads the file and shows every row with its problems) → one POST /api/orders per row with `viaImport` (server: orders.import + orders.create)

## 6. MigrateOrdersDialog — «ترحيل طلبات قديمة (مشحونة)» (skim)
- «ملفات الطلبات» (.xlsx, several) · a date per file «تاريخ شحن <الملف>» · select «آلية المطابقة» · select «شركة الشحن الافتراضية» («الباشا (افتراضي)») → POST /api/orders/import/migrate (server: orders.import + orders.migrate)

## 7. /customers (skim)
- URL /customers · page src/app/(system)/(shell)/customers/page.tsx → `<CustomersScreen />` · src/components/screens/CustomersScreen.tsx · gate `['customers.view','customers.view_basic']` (src/lib/route-registry.ts:166)
- «إضافة عميل» → dialog «إضافة عميل جديد» («توحيد رقم الهاتف يمنع تسجيل العميل مرتين»): «الاسم الكامل *» · «رقم الهاتف *» · «رقم بديل» · select «المحافظة — <البلد>» (required; «أخرى» opens «المحافظة / المدينة») · «العنوان التفصيلي» (required) · cancel / submit → POST /api/customers (server: customers.create)
- search «بحث بالاسم، رقم الهاتف، المحافظة...» · selects «الفئة» («كل العملاء (n)» …) · «المحافظة» («كل المحافظات») · «الترتيب» · reset
- facts «عميل» · «طلبوا» · «كرّروا الطلب» · «رفضوا طرداً» · «نسبة الاستلام»
- list → GET /api/customers?<query>; a row opens the read-only file «<الاسم>» «ملف العميل • الرقم الموحد: <الهاتف>»

## 8. /control/change-requests
- URL /control/change-requests · page src/app/(system)/(shell)/control/change-requests/page.tsx → `<ChangeRequestsScreen />` · src/components/screens/ChangeRequestsScreen.tsx · gate `['control.change_requests']` (src/lib/route-registry.ts:444)
- tabs «بانتظار القرار» / «بانتظار التطبيق» → GET /api/control/change-requests?status=PENDING|AWAITING_APPLY
- pending card: her own request → «اسحب طلبي» (asks, «اسحبه») → DELETE /api/control/change-requests/[id]; another's → «مراجعة واتخاذ القرار» → dialog «طلب تعديل · <رقم>» (src/components/orders/ChangeRequestReview.tsx): a note (max 500; required for a refusal) · close · refuse · approve → PATCH /api/control/change-requests/[id] {decision, note}; the lines preview reads GET /api/control/change-requests/[id]/preview
- approved card: «طبّق التعديل على الطلب» / «ألغِ الطلب» / «أبلغ شركة الشحن بالإلغاء» / «أجّل الشحن» (asks, «نفِّذ») → an edit: PATCH /api/orders/[id] {changeRequestId, expectedVersion}, or POST /api/orders/[id]/reorder for a replacement; a cancel or a postponement: POST /api/ops/shipments/stand-down or /hold (outside this area) and the courier-message dialog · «تراجع عن الموافقة» (asks «سبب التراجع», required, max 500) → PATCH /api/control/change-requests/[id]
- phone: not checked

## 9. /control/discount-alerts (skim)
- URL /control/discount-alerts · page src/app/(system)/(shell)/control/discount-alerts/page.tsx → `<DiscountAlertsScreen />` · src/components/screens/DiscountAlertsScreen.tsx · gate `['control.discount_alerts']` (src/lib/route-registry.ts:445)
- period select «آخر 7 أيام» / «آخر 30 يوماً» / «آخر 90 يوماً» · one more control beside it (not read) · tables «حسب الموظف» and «الطلبات (n)» · GET /api/control/discount-alerts?days= · read-only

## API routes of the area (54) — METHOD path · auth asked · what it writes · UI caller
Permissions come from the machine index (map.json) unless marked «read».
- GET,POST,PATCH /api/control/blacklist · control.blacklist, control.blacklist_manage · blacklist rows (not read) · BlacklistScreen
- GET /api/control/change-requests · control.change_requests_view (read) · nothing · ChangeRequestsScreen, ChangeRequestReview
- PATCH,DELETE /api/control/change-requests/[id] · decider routing `mayDecide`, `orders.change_price` for a money field, SELF_APPROVAL (read; the static key was not re-read) · the request's status, decider and note + an order note + a notification; DELETE withdraws · ChangeRequestsScreen, ChangeRequestReview
- GET /api/control/change-requests/[id]/preview · control.change_requests_view · nothing · LinesRequestReview
- GET /api/control/discount-alerts · control.discount_alerts (read) · nothing · DiscountAlertsScreen
- GET,POST /api/customers · customers.view or customers.view_basic; customers.create · a customer · CustomersScreen, CreateOrderModal
- GET,PUT /api/customers/[id]/duplicates-exempt · confirmation.rules_edit · the two exempt columns + audit · WholesaleSwitch
- GET /api/customers/[id]/history · customers.view scope + `assertOrderReadable` (read) · nothing · CustomerHistory.tsx:128 (the index says no caller; it missed the template string)
- GET,POST,PATCH /api/offers · offers.view, offers.manage · offers (not read) · ProductOffers, AfterOrderPanel, LandingPageEditorScreen
- PATCH,DELETE /api/offers/[id] · offers.manage · an offer (not read) · ProductOffers, AfterOrderPanel
- GET /api/orders · orders.view scope · nothing · OrdersScreen, CommandPalette
- POST /api/orders · orders.create; orders.import for `viaImport`; orders.assign for a moderator (read) · customer, order and lines, history, duplicates decision, app event · CreateOrderModal, ImportOrdersDialog
- GET /api/orders/[id] · `assertOrderReadable`; neighbour ids with orders.navigate · nothing · OrderDetailModal, ContactButtons
- PATCH /api/orders/[id] · orders.edit; orders.change_price; orders.assign; status keys; ops.edit_in_batch; foreign lock 423; version 409 (read) · order columns, lines (delete and create), customer, discount shares, history, an applied request · the cards (useOrderPatch), raiseEditRequest, raiseChangeRequest, ChangeRequestsScreen, PreparationScreen, DeliverDialog
- POST /api/orders/[id]/call-logs · orders.contact_log, orders.edit · a call log · no UI caller (the index's hit is a comment)
- GET,POST /api/orders/[id]/change-requests · orders.view; orders.request_change · a change request, or the at-once apply · raiseChangeRequest, raiseEditRequest
- POST /api/orders/[id]/change-requests/preview · orders.request_change · nothing · no UI caller
- POST,DELETE /api/orders/[id]/claim · orders.claim; orders.unlock for the override; orders.release · the holder + claim history · OrderResponsibility, OrderJourney
- POST /api/orders/[id]/confirmation · orders.confirm; holder rule; orders.unlock override; lock; version (read) · confirmation status and dates, reservation on a yes, `endOrder` on a no, status log · ConfirmationActions, confirm-now, ConfirmationMineScreen, PreparationScreen, the win-back screens
- GET,POST /api/orders/[id]/contact-attempts · orders.contact_log, orders.edit, orders.claim · one attempt line; the automatic close; no version, no lock (read) · ConfirmationActions, ConfirmationMineScreen, CallTracker, the win-back screens
- GET,POST /api/orders/[id]/delivery-attempts · orders.view; orders.change_status · a delivery attempt · ShippingSection
- POST /api/orders/[id]/delivery-included · orders.change_fee; lock 423; version · the flag and the totals · DeliveryIncludedBox
- GET /api/orders/[id]/duplicate-suspect · `assertOrderReadable` (read) · nothing · DuplicateSuspectNotice
- GET /api/orders/[id]/fill-hints · `assertOrderReadable` (read) · nothing · AddressField, AreaField
- GET,PATCH /api/orders/[id]/finance · finance.view or settlement.view; finance.update, settlement.approve · finance fields (not read) · none in the index (not traced)
- GET /api/orders/[id]/intake-flags · `assertOrderReadable` (read) · nothing · IntakeNotice
- POST,PUT,DELETE /api/orders/[id]/lock · orders.edit · the three lock columns + audit · useOrderOwnership, OrderDetailModal
- GET,POST /api/orders/[id]/notes · orders.note for a write · one note, append-only · OrderNotes, OrderNotesPeek, TrackingScreen
- GET,POST /api/orders/[id]/piece-requests · orders.view; orders.edit · a piece request · OrderPieceCorrection
- GET,PUT /api/orders/[id]/pieces · orders.view; orders.edit · the pieces of a line, its summary · OrderPieces, PiecesField
- GET /api/orders/[id]/rating-link · orders.rating_link · not read · RatingLinkButton
- GET,POST /api/orders/[id]/real-colours · orders.real_colours · the real colour per piece · OrderPieceCorrection
- POST /api/orders/[id]/reorder · control.change_requests, orders.edit · a replacement order · ChangeRequestsScreen
- GET /api/orders/[id]/shape-risk · `assertOrderReadable` (read) · nothing · ShapeRiskPanel, UpsellLine
- POST /api/orders/[id]/shipping · orders.change_status; orders.change_fee; ops.track; lock 423 unless orders.unlock; version · shipping status, courier, tracking, fee · ShippingSection
- GET /api/orders/[id]/timeline · `assertOrderReadable` (read) · nothing · OrderDetailModal, CardDetails
- GET,POST /api/orders/[id]/transfer · orders.release, confirmation.reassign, orders.assign · the holder + history · OrderResponsibility, OrderJourney
- POST /api/orders/ai-intake · orders.create, ai.assist; local-only AI · an order through the same engine (not read) · AiOrderModal
- GET /api/orders/confirmation/no-answer · team.monitor · nothing · the performance panels
- GET /api/orders/confirmation/performance · team.monitor · nothing · no UI caller
- GET /api/orders/confirmation/team · team.monitor · nothing · PerformanceScreen
- GET /api/orders/confirmation/team/[userId] · team.monitor · nothing · TeamMemberDrawer
- GET /api/orders/eta · a session; aggregates only (read) · nothing · useDeliveryEta
- GET /api/orders/follow-ups · a closed door, 410 (read) · nothing · no UI caller
- GET /api/orders/form-options · orders.create · nothing · CreateOrderModal
- GET /api/orders/holders · orders.view scope (read) · nothing · OrdersScreen
- GET,POST /api/orders/import · orders.create, orders.import · reads the file; the rows are created by POST /api/orders (not read) · ImportOrdersDialog
- POST /api/orders/import/migrate · orders.import + orders.migrate · confirmed, shipped orders with past dates (not read) · MigrateOrdersDialog
- POST /api/orders/quote · orders.create · nothing · through src/lib/order-quote.ts (its screen was not traced)
- GET /api/orders/shipping · a closed door, 410 (read) · nothing · no UI caller
- GET /api/orders/shipping/performance · reports.view, finance.view, orders.change_status · nothing · PerformanceScreen
- GET /api/orders/sources · orders.view scope (read) · nothing · OrdersScreen
- GET /api/orders/summary · orders.view scope (read) · nothing · OrdersScreen
- GET,PUT /api/piece-correction/settings · orders.real_colours, products.piece_correction · the switch per product (not read) · ProductPieceCorrection
- GET /api/piece-requests · orders.piece_decide · nothing · no UI caller
- POST /api/piece-requests/[id]/decide · orders.piece_decide · the request's status (conditional on PENDING), the piece's variant · OrderPieceCorrection
