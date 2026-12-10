# shipping — map

Reading key: `→ METHOD /api/path [key the server asks]`. «phone» = under 768px (`useIsPhone`). No ops screen has a timer: lists reload on focus/visibility (`useLiveRefresh`), paged lists hold 25 rows (`usePagedList`, 250ms debounce). Each page file is `await guardRoute('<path>')` and then the screen.

## 1. `/ops/preparation` · src/app/(system)/(shell)/ops/preparation/page.tsx · src/components/screens/PreparationScreen.tsx · page key `ops.prepare`
- Load → GET /api/ops/preparation[?warehouse=] [`ops.prepare`].
- Figures: «منتجات للتجهيز» · «طلبات» · «نواقص» (red when above 0) · line «المخزون السالب مسموح مع تنبيه» / «المخزون السالب ممنوع — النقص يمنع الشحن».
- Select «المخزن اللي بتجهّز منه» (first option «كل المخازن»; placed stores only); note «في نقص بهالمخزن.» + transfer link (`inventory.transfer`).
- «رتّب لي الجولة» (assistant key only) → POST /api/ai/picking.
- Paper-size picker (title «مقاس البوليصة — يُحفظ على هذا الجهاز»; `ops.labels` only).
- Empty: «لا توجد طلبات مؤكدة بانتظار التجهيز.» or the bench store's note.
- Product card header (fold/unfold): `{n} طلب · مطلوب {n} · متاح {n}` + ` · نقص {n}`.
- Columns: «الطلب» (opens the order window for `orders.view`) · «العميل» · «المحافظة» · «المقاس واللون» · «الكمية» · «محجوز».
- Row icon «افتح الطلب» (title «افتح الطلب وعدّله — ما لم تكن بوليصته قد طُبعت»; `orders.view`) → order window.
- Row icon «اطبع البوليصة» (title «اطبع بوليصة هذا الطلب»; `ops.labels`) → POST /api/ops/labels [`ops.labels`]; refusals in a dialog `جُهِّزت N بوليصة، ولم تُجهَّز M`.
- Row icon «ألغِ الطلب» (title «ألغِ الطلب — يعود المحجوز من بضاعته إلى المخزون»; `orders.cancel`) → reject dialog → GET /api/orders/{id} then POST /api/orders/{id}/confirmation `{action:'cancel', note, expectedVersion}` (the confirmation door's own keys).
- Chip «طلب تعديل» (title «طلب تعديل بانتظار البتّ — راجعه قبل التغليف») → change-request review.
- Phone: three figures in one row; cards; the notice «طلب تعديل بانتظار البتّ» + «راجعه» first; actions as words «افتح الطلب» / «ألغِ الطلب»; no print button.

## 2. `/ops/shipments/new` · src/app/(system)/(shell)/ops/shipments/new/page.tsx · src/components/screens/ShipmentsNewScreen.tsx · page key `ops.ship`
- Load → GET /api/ops/references (couriers of the store, regions) and GET /api/ops/shipments?… [`ops.ship`]; every reload clears the selection.
- Tabs «جاهزة للشحن» / «مؤجَّلة الشحن» (count; title «كل المؤجَّل بالمتجر — مش حسب البحث»).
- «بحث» (placeholder «رقم الطلب · اسم الزبون · رقم التلفون · رقم التتبّع · المدينة»).
- Select «المخزن اللي طالعة منه الشحنة» («اختار المخزن»; placed stores).
- Select «شركة الشحن (للشحنة)» — the target courier; it prices the rows, it does not filter them.
- Select «المحافظة» («الكل») · dates «من» / «إلى».
- Goods filters «المنتج» · «المتغيّر (المقاس · اللون)» · «عدد القطع…» · «المنتجات بالطلب» · «امسح فلتر البضاعة».
- Columns: «الطلب» · «العميل» · «المحافظة» («لم تُحدَّد» · «المكتوب: …») · «المنتج» · «العنوان» (`customers.view`; «بلا عنوان») · «تفصيل التحصيل» («(بلا أجرة)») · «تنبيهات» («جاهز», or the blocks, hard in red).
- Row checkbox (selection) · row checkbox «أقرّ بالتنبيه وأتابع» (rows with a soft block).
- «إنشاء شحنة (N)» → confirm `شحن N طلباً مع {courier}[ من مخزن «…»]؟` (body «تُحجز لدى الشركة وتُحمَّل أجورُها، ولا تراجع بعدها — الإلغاء حركةٌ منفصلة.»; «أنشئ الشحنة») → POST /api/ops/shipments `{deliveryProviderId, orderIds, acknowledgedOrderIds, warehouseId?}` [`ops.ship`]; toasts «اختر شركة الشحن وطلباً واحداً على الأقل», «اختار المخزن اللي طالعة منه الشحنة», `تم إنشاء الدفعة X بـ N طلب`, «لم يُشحن أي طلب — أسباب كل طلب مكتوبة في «طلبات لم تُشحن»».
- After a batch: «رحّل إلى الشركة واجلب الباركود» / `أعد ترحيل الباقي (N)` → GET then POST /api/ops/shipments/{batchId}/dispatch [`ops.ship`]; «اطبع البوالص» → POST /api/ops/labels [`ops.labels`]; note «رحّل أولاً، ثم اطبع: …»; panel «طلبات لم تُشحن (N)».
- «CSV الجاهزة للشحن» / `CSV المحدَّدة (N)[ · للتوزيع بلا مبلغ]` → GET or POST /api/ops/shipments/export [`ops.ship` + `customers.view`].
- Row «أجّل» (title «لن يُشحن اليوم — تختار موعداً، وتعود بضاعتُه للبيع حتى ذلك الموعد») → dialog `{n} لن يُشحن اليوم`: «غداً» · «بعد يومين» · «بعد 3 أيام» · «بعد أسبوع» · date · «السبب (اختياري)» · «أجِّل شحنَه إلى هذا الموعد» → POST /api/ops/shipments/hold `{orderId, until, reason}` [`ops.ship`].
- Row «أرجِعه» (held tab; title «أعِده إلى قائمة الشحن») → POST /api/ops/shipments/hold `{orderId, release: true}`.
- Row «ألغِ» (title «ألغِ الطلب — تعود بضاعتُه للبيع») → reject dialog → POST /api/ops/shipments/stand-down (CANCEL) [`ops.ship`].
- Empties: «لا طلبات جاهزة للشحن بهذه الفلاتر» · «لا طلبات جاهزة للشحن الآن: كل ما تأكّد وتجهّز صار دفعةً أو شُحن.»
- Phone: folds «المحافظة · التاريخ» and «المنتج · المتغيّر · القطع»; the create button lives in a bottom bar «محدَّد: N طلب» with hints «اختر شركة الشحن من الأعلى أولاً.» / «اختار المخزن من فوق أولاً.»

## 3. `/ops/batches` · src/app/(system)/(shell)/ops/batches/page.tsx · src/components/screens/ShippingBatchesScreen.tsx · page key `ops.batches`
- Load → GET /api/shipping-batches?limit=100[&warehouse=] [`ops.batches`].
- Chips «الكل (N)» · «قيد التجميع (N)» · «سُلّمت (N)» · «مُنتهية (N)»; select «المخزن» («كل المخازن»); paper-size picker.
- Card: number, courier, `{n} طلب`, status.
- «طباعة بوالص الدفعة» → POST /api/ops/labels `{batchId}` [`ops.labels`].
- «تحقّق من الطرود» (title «امسح كل طرد قبل تسليمه — يقول لك إن كان من هذه الدفعة») → GET /api/shipping-batches/{id}; sheet `تحقّق من طرود {n}`: `{code} — {seen} من {count}` / `{code} ليس من هذه الدفعة — لا تسلّمه معها.`
- «PDF» · «CSV» · «إكسل» → GET /api/shipping-batches/{id}/export [`ops.batches` + `customers.view`].
- «رحّل إلى الشركة واجلب الباركود» (open batch of a courier by API; `جارٍ الترحيل… X من Y`) → /api/ops/shipments/{id}/dispatch [`ops.ship`]; result lines «تُخطّي N» · «فشل N» · «سألت الشركة وما عندها طرد لهالطلبات؟» → ask `{n}: تحقّقتُ مع الشركة — لا طرد عندهم` («شو قالت الشركة؟»; «فكّ الإرسال»; then «على الطلب باركود مسجّل» / «الباركود» / «أكّد») → POST /api/ops/shipments/clear-send [`ops.ship`].
- «لصق الباركودات» (`ops.ship`) → dialog `لصق باركودات {n}`: textarea «الباركودات», checkbox «استبدل الباركود القديم إذا الطلب عليه باركود تاني», «تحقّق» then `اكتب (N)` → POST /api/shipping-batches/{id}/tracking [`ops.ship`]. Manual courier note: «يدوية — اطبع البوالص».
- «إغلاق الشحنة — سُلّمت للشركة» (open, not empty; drawn with no key check) → PATCH /api/shipping-batches/{id} `{status:'SHIPPED'}` [`orders.change_status`]; on BATCH_UNSENT: `N طلب ما انرحّل للشركة` → «سلّم رغم ذلك» (same PATCH + `acknowledgeUnsent`); on PENDING_CHANGES: toast + «افتح طلبات التعديل».
- «خرج للتوصيل لكل الدفعة (N)» (both keys) → confirm «السائق أخذ الدفعة فعلاً؟» / «إي، أخذها» → POST /api/shipping-batches/{id}/out-for-delivery [`ops.batches` + `orders.change_status`].
- Empty open batch: note «الدفعة فاضية — بتتعبّى بأول شحنة… وإذا ما بدك إياها، احذفها.» + «احذف الدفعة» (`orders.change_status`) → confirm `نحذف {n}؟` → DELETE /api/shipping-batches/{id} [`orders.change_status`].
- Fold «طرود الدفعة وتفاصيلها — ألغِ أو أجّل قبل التسليم» / «طرود الدفعة — ابحث عن طلب» / «أخفِ الطرود»; «ابحث داخل الدفعة» → GET /api/shipping-batches/{id}?q=.
- Parcel row on an open batch: «ألغِ» · «أعِده للمتابعة» · «أجّل الشحن» → asks `ألغِ X؟` / `أعِد X للمتابعة؟` / `أجّل شحن X؟` («سبب الإلغاء» / «بعد كم يوم؟ (من 1 إلى 30)»; «نفِّذ») → POST /api/ops/shipments/stand-down or /api/ops/shipments/hold [`ops.ship`]; a printed parcel asks `الطرد X مطبوعة بوليصته` — type «أؤكد».
- Parcel row «عدّل» (`ops.edit_in_batch`) → sheet `تعديل {n}` («قبل إغلاق الشحنة فقط — يُكتب على الطلب مباشرةً ويُسجَّل باسمك»): «اسم العميل» · «رقم الهاتف» · «رقم إضافي (اختياري)» · «المحافظة» · «عنوان التوصيل» · quantity steppers → PATCH /api/orders/{id} (through `useOrderPatch`).
- Help fold «شو بيعمل كل زر ومتى بتضغطو؟». Empties: «لا دفعات هنا. تُنشأ الدفعة من شاشة «إنشاء شحنة» عند تسليم الطلبات لشركة.» · «لا دفعات بهذه الحالة» / «عرض الكل».
- Phone: the handover asks first (`تسليم {n} للشركة؟` · «بعد هالضغطة ما بيصير تلغي ولا تؤجّل طرداً من الدفعة — يصير طلب تغيير يُبلَّغ للشركة.» · «سُلّمت للشركة»), the desk does not; one button per line, print and verify side by side, files folded under «PDF · CSV · إكسل», paper size on its own row.

## 4. `/ops/tracking` · src/app/(system)/(shell)/ops/tracking/page.tsx · src/components/screens/TrackingScreen.tsx · page key `ops.track`
- Load → GET /api/ops/tracking (q, status, task, courier, region, age, said) [`ops.track`]; `?order=` fills the search.
- Filters: «الحالة» (default «قيد الشحن وبانتظار التحصيل» / «قيد الشحن»; «الكل») · «جهة الشحن» («كل الجهات») · «المحافظة» («كل المحافظات») · «مدّة الشحن» («أيّ مدّة») · what the courier said («أيّ كلمة»).
- Search (placeholder «رقم الطلب، المرجع، الباركود، اسم العميل أو الهاتف») · scan button «امسح بوليصة الشحنة — QR أو باركود».
- Line `N شحنة متأخرة`; capped notice «القائمة أكبر مما تقرؤه الشاشة في طلبٍ واحد — هذه أقدم 20000 شحنة. …»; task chips («الكل N» + one per task).
- Alert on a row + «أدركتُ الإجراء» → confirm «أدركتُ» → POST /api/ops/tracking/acknowledge [`ops.track`].
- Columns: «المرجع» · «العميل» · «الهاتف» · «الباركود» · «المحافظة» · «جهة الشحن» («طلع من مخزن …») · «حالة الشحن» · «أيام الشحن» («/ N», «/ بلا حد», «/ بلا أجرة») · «المحاولات» · «حالة التحصيل» (money sight) · «المبلغ» · «تواصل».
- Row «استلم» (title «استلم الطلب كاملاً — يُسجَّل ما حدث، والمبلغ يُكتب عند مطابقة كشف الشركة») → POST /api/ops/tracking/deliver `{orderId, outcome}` [`ops.deliver`].
- Row «رفض / ملغى» (title «رفضه أو أُلغي — لم يستلم شيئاً، ويصير مرتجعاً») → confirm `X — لم يستلم شيئاً؟` / «نعم، رفضه» → the same door.
- Row menu «المزيد»: «استلم جزءاً» → dialog «تسجيل التسليم» (GET /api/orders/{id}; «قيمة ما استُلم», «المتوقَّع تحصيله»; «تسليم جزئي» / «تسليم كامل» / «تسجيل كمرتجع») → POST /api/ops/tracking/deliver.
- «تحويل» → dialog «تحويل الشحنة» (`… — حالياً مع {courier}`; select «الجهة الجديدة» with «اختر…» and `{name} — مندوب|شركة شحن`; «ملاحظة (اختيارية)»; «تحويل الشحنة» / «استلام وتحويل»; attestation by typing «أؤكد») → GET /api/ops/references, POST /api/ops/tracking/transfer [`ops.transfer`, plus `ops.ship` before handover].
- «ملاحظة» → ask `ملاحظة على X` («ما الذي حدث؟»; «أضِفها») → POST /api/orders/{id}/notes.
- «أغلقه كخسارة» (a return awaited; `ops.write_off`) → dialog «إغلاق كخسارة» («سبب الخسارة *») → POST /api/ops/tracking/write-off [`ops.write_off`].
- «تراجع عن التسليم…» · «تراجع عن المرتجع…» (before the return is counted) · «تراجع عن الإقفال…» → dialog («اللي رح يرجع:», «واللي ما رح يتغيّر:», «سبب التراجع *», acknowledgement) → POST /api/ops/tracking/undo-delivery · /undo-return [`ops.track` + `ops.undo_delivery`] · /undo-legacy-close [`ops.track` + `ops.close_legacy`].
- Collect strip (`N مسلَّم بانتظار التحصيل`; «اعرضها» · «اختر الكل» · «إلغاء الاختيار» · alert «اختر طرود شركة وحدة»): «استلمت منه» → collect dialog → GET /api/finance/statements/manual, POST /api/finance/statements/{draft}/assemble, GET /api/finance/wallets?scope=collect, POST /api/ops/tracking/collect [`finance.cashbox`]; «أقفل المحدّد بلا حركة مال…» → POST /api/ops/tracking/close-legacy/picked; «أقفل القديمة بلا باركود…» → GET /api/ops/tracking/close-legacy?age=, POST /api/ops/tracking/close-legacy [`ops.track` + `ops.close_legacy`].
- Deliver strip (`الشركة بتقول «تم التوصيل» على N طرد بهالصفحة`; «حدّد كل اللي الشركة بتقول عنهم «تم التوصيل» بهالصفحة»): `استلم المحدد (N)` → confirm `استلم N طرد دفعة وحدة؟` / «نعم، سجّلها» → POST /api/ops/tracking/deliver-many [`ops.deliver`]; report «انسجّل N طرد» / «انسجّل N وما انسجّل M».
- Panel «تسليم المندوب» (`settlement.upload`) → GET /api/finance/statements/manual and the finance statement doors (outside this area). Dialog `فيه فرق — {ref}` (no call of its own found).
- Empty «لا شحناتٍ في هذا المرشِّح»; pager noun «شحنة».
- Phone: chips in one sliding strip; «المحاولات», «حالة التحصيل» and «تواصل» columns hidden (contact becomes a full-width row of the card); bulk actions in a bottom bar; the row menu «المزيد» opens within the screen.

## 5. `/ops/returns` · src/app/(system)/(shell)/ops/returns/page.tsx · src/components/screens/ReturnsScreen.tsx · page key `ops.returns`
- Load → GET /api/ops/returns [`ops.returns`] and GET /api/ops/returns/warehouses.
- Filters: «العرض» («بانتظار الاستلام» / «تم استلامها», with counts) · «الحالة» («كل الحالات» + four states) · «شركة الشحن» («كل الشركات») · «الباركود» («كل الطرود», «بلا باركود (N)») · «المخزن» («كل المخازن», «بلا مخزن») · «مدّة الانتظار» («أيّ مدّة»).
- Search (placeholder «امسح أو اكتب المرجع أو الاسم…») · scan button «امسح بوليصة المرتجع — QR أو باركود».
- Pending columns: «المرجع» · «العميل» · «شركة الشحن» · «المخزن» · «الهاتف» · «الباركود» · «السبب» · «المدّة» · «المتوقَّع رجوعه»; received view adds «الاستلام» · «عُدَّ في».
- «استلام الكل (N)» (`ops.returns_receive_all`, pending view) → dialog `استلام الكل (N)`: the sentence and five bullets, «ما في تراجع بعد الضغطة.», select «استلمتها بمخزن» («اختار المخزن»), checkbox «أقرّ إني عددت وفحصت المرتجعات», «نعم، استلم الكل» / «إيقاف» / «إلغاء» → POST /api/ops/returns/receive-all in chunks of 50 [`ops.returns` + `ops.returns_receive_all`].
- Row → dialog «استلام مرتجع»: piece table «المنتج» · «شُحن» · «استلمه» · «راجع» (GET /api/ops/returns/pieces?orderId=); select «استلمته بمخزن» («(طلع منه)»); numbers «سليم» / «تالف» («(من القطع)» when read-only) / «ناقص (محسوب)»; checkbox «احتساب أجرة إرجاع لشركة الشحن (تُؤخذ من جدول الأجور)» (`ops.return_fee`); «التعليقات»; «ملاحظة (اختياري)»; checkbox «أقرّ بأنني عددت البضاعة وفحصتها. لا تدخل البضاعة للمخزون قبل هذا الإقرار.» → POST /api/ops/returns [`ops.returns`].
- Empties: «لا مرتجعات بهذه الشروط» / «امسح الفلاتر» · «لم يُستلم أيّ مرتجع بعد».
- Phone: rows as cards (read in code only).

## 6. `/settings/couriers` · src/app/(system)/(shell)/settings/couriers/page.tsx · src/components/screens/CouriersScreen.tsx · page key `settings.view`
- Load → GET /api/delivery-providers.
- Add form: «الاسم» · «الرمز» · «الهاتف» · «النوع» («شركة شحن» / «مندوب») · «تعمل على منصّة» · «حفظ» / «إلغاء» → POST /api/delivery-providers [`settings.edit`].
- Columns «الجهة» · «النوع» · «الأجور» · «الرمز» · «الهاتف» · «الحالة» («نشطة» / «موقوفة»); row «عدّل» / «احفظ» / «ألغِ», the status switch, placing in the store → PATCH /api/delivery-providers/{id} [`settings.edit`]; «احذف» → DELETE the same.
- Empty «لا شركةَ شحنٍ لهذا المتجر بعد».
- Opened courier, tab «الأجور» (src/components/settings/CourierFees.tsx): GET /api/settings/delivery-fees and /places?courier= [`settings.view`]; columns «المحافظة» · «الأجرة» · «حد التأخير (أيام)» · «أجرة الإرجاع» · «رمزها عند الشركة»; dialogs `تعبئة N محافظة`, `تعديل أجرة {region}` with «السبب (إلزامي)» → PUT /api/settings/delivery-fees [`settings.delivery_fees`].
- Tab «الحساب والتكامل» (src/components/settings/CourierCredentials.tsx; `settings.manage`): dialog `حساب {name}` — «البريد / اسم المستخدم *» · «كلمة المرور *» · «رقم الشركة لديهم (Company ID) *» · «رقم مدينة الانطلاق *» · «اسم المُرسِل *» · «هاتف المُرسِل *» · «اسم النشاط» · «عنوان الانطلاق» · «رابط الـAPI (اتركه فارغاً للافتراضي)» · «حذف الحساب» → GET [`settings.view`] / PUT / DELETE /api/delivery-providers/{id}/credentials, POST …/credentials/test [`settings.manage`].
- Waybill print card (drawn in src/components/screens/GeoSettingsScreen.tsx:442): sections «التصميم» · «الشعار» («شعار المتجر» / «شعار خاص» / «بلا شعار») · «العناصر» · «معاينة البوليصة» → GET/PUT /api/geo/stores/{id}/waybill [`geo.view` / `geo.manage`], POST …/preview [`geo.view`].

## 7. The order window — section «الشحن والتوصيل» · src/components/orders/ShippingSection.tsx
- Reads GET /api/delivery-providers and GET /api/orders/{id}/delivery-attempts.
- Facts: «شركة التوصيل» («غير معيّنة») · «رقم التتبع» · «دفعة الشحن» · «طلع من مخزن» · «شُحن في» · «خرج للتوصيل» · «سُلّم في»; without the key: «الشحن والتوصيل للعرض فقط — تحريكه من صلاحية فريق الشحن.»
- State buttons → POST /api/orders/{id}/shipping `{action:'transition', to, expectedVersion}` [`orders.change_status`]: «بدء التغليف» · «جاهز للاستلام» · «تم الشحن» · «خرج للتوصيل» · «تم التسليم» · «فشل التوصيل» (dialog «تسجيل فشل التوصيل»: «سبب الفشل *», «تأكيد الفشل») · «طلب إرجاع» (dialog: «سبب الإرجاع *», «ملاحظة», «تأكيد الإرجاع») · «إعادة شحن» · «تم الإرجاع». An order not yet ready has no button.
- «رقم التتبع» (before «مشحون» only) → dialog «بيانات التتبع»: select «شركة التوصيل» («— بدون —») → `{action:'assign_provider'}`; «رقم التتبع», «رسوم التوصيل ($)» (number, step 0.01, locked without `orders.change_fee`, placeholder «غير مسجّلة»), «سبب تغيير الأجرة (اختياري)» → `{action:'update_tracking'}`; «إلغاء» / «حفظ».
- «سجل الشحن والتوصيل» · «تسجيل محاولة» → dialog «تسجيل محاولة توصيل» («النتيجة *», «ملاحظة» / «ملاحظة (إلزامية) *», «تسجيل») → POST /api/orders/{id}/delivery-attempts [`orders.change_status`]; empty «لا محاولات توصيل بعد.»

## 8. Courier-notify dialog · src/components/orders/CourierNotifyDialog.tsx (drawn in src/components/screens/ChangeRequestsScreen.tsx:821)
- Title `{n} عند شركة الشحن`; «الرسالة الجاهزة — إلى {courier}»; «انسخ الرسالة» / «نُسخت».
- «أبلغتُهم — ألغِ البوليصة وارفع الطلب البديل» → POST /api/orders/{id}/reorder; «أبلغتُهم — علّم الطلب منفَّذاً» / «أبلغتُهم — طبّق التعديل الآن» → PATCH /api/orders/{id} `{changeRequestId, …}` (the parent screen's calls; cancel and postpone go to /api/ops/shipments/stand-down and /hold).

## 9. Shared pieces
- src/components/labels/openWaybills.ts → POST /api/ops/labels, then the print page GET /api/ops/labels/print and the stamp POST /api/ops/labels/printed [`ops.labels`]; src/components/labels/LabelSize.tsx (option «مقاس مخصص»; «يُحفظ على هذا الجهاز ويُستعمل في كل شاشات الطباعة.») — used by Preparation, Batches, Orders.
- src/components/scan/ScanButton.tsx («مسح»; «أو اكتب المرجع»; «هذا ليس مرجعاً نعرفه.») — Returns, Tracking, Orders, finance search, the verify sheet.
- src/components/ops/: WarehousePicker, DelayShipmentDialog, DispatchResult, dispatchInChunks, BatchBarcodePaste, PrepEditSheet; src/components/screens/ops/PickingAssistant.tsx. Tracking dialogs live in src/components/screens/tracking/.

## API routes (all under src/app/api/ — the file is `<path>/route.ts`)
METHOD path · key(s) the server asks · what it writes · UI caller
- GET /api/delivery-providers · signed-in context only · read (store's couriers and unplaced ones) · CouriersScreen, ShippingSection
- POST /api/delivery-providers · `settings.edit` · a courier · CouriersScreen
- PATCH, DELETE /api/delivery-providers/[id] · `settings.edit` · edit, switch, place / delete · CouriersScreen
- GET /api/delivery-providers/[id]/credentials · `settings.view` · read · CourierCredentials
- PUT, DELETE /api/delivery-providers/[id]/credentials · `settings.manage` · the sealed account · CourierCredentials
- POST /api/delivery-providers/[id]/credentials/test · `settings.manage` · nothing (asks the courier) · CourierCredentials
- GET /api/ops/labels · `ops.labels` · read · no UI caller
- POST /api/ops/labels · `ops.labels` (+ `ops.labels_any`, `customers.view`) · no order column (checks each order, names the refused) · openWaybills
- GET /api/ops/labels/print · `ops.labels` · read (the sheet) · the print window
- POST /api/ops/labels/printed · `ops.labels` · `labelPrintedAt` where empty · the print window
- GET /api/ops/preparation · `ops.prepare` · read · PreparationScreen
- GET /api/ops/references · signed-in context only · read · ShipmentsNewScreen, TransferDialog
- GET /api/ops/returns · `ops.returns` (+ `customers.view`) · read · ReturnsScreen
- POST /api/ops/returns · `ops.returns` (+ `ops.return_fee`) · receipt, stock back, order «مرتجع», commission reversed · ReturnsScreen
- GET /api/ops/returns/pieces · `ops.returns` · read · ReturnPieces
- POST /api/ops/returns/receive-all · `ops.returns` + `ops.returns_receive_all` · up to 50 receipts a call · ReturnsScreen
- GET /api/ops/returns/warehouses · `ops.returns` · read · ReturnsScreen
- GET /api/ops/shipments · `ops.ship` (+ `customers.view` for the address) · read · ShipmentsNewScreen
- POST /api/ops/shipments · `ops.ship` · a batch if none is open; per order: batch, courier, fee, COD, «جاهز للاستلام», pending collection, hold cleared, source warehouse · ShipmentsNewScreen
- GET, POST /api/ops/shipments/[id]/dispatch · `ops.ship` · the send claim and the courier's barcode · dispatchInChunks
- POST /api/ops/shipments/clear-send · `ops.ship` · clears a stuck claim (or writes the barcode) · ShippingBatchesScreen
- GET, POST /api/ops/shipments/export · `ops.ship` + `customers.view` · a file (2000 orders at most) · ShipmentsNewScreen
- POST /api/ops/shipments/hold · `ops.ship` (or through a change request) · hold / release; off the trolley · ShipmentsNewScreen, ShippingBatchesScreen, ChangeRequestsScreen
- POST /api/ops/shipments/stand-down · `ops.ship` (or through a change request) · cancel / back to follow-up · the same three
- GET /api/ops/tracking · `ops.track` · read · TrackingScreen, finance ManualMatching
- POST /api/ops/tracking/acknowledge · `ops.track` · an alert acknowledged · TrackingScreen
- GET, POST /api/ops/tracking/close-legacy · `ops.track` + `ops.close_legacy` · closes old parcels with no money movement · CloseLegacyDialog
- POST /api/ops/tracking/close-legacy/picked · `ops.track` + `ops.close_legacy` · the same for the picked · ClosePickedDialog
- POST /api/ops/tracking/collect · `finance.cashbox` · settles the picked parcels of one courier · CollectDialog
- POST /api/ops/tracking/deliver · `ops.deliver` (+ `ops.undo_delivery` through a statement) · delivery full / partial / none: order, pieces, attempt, customer counters, stock · TrackingScreen, DeliverDialog, finance ManualMatching
- POST /api/ops/tracking/deliver-many · `ops.deliver` · the same for many, each row locked · TrackingScreen
- POST /api/ops/tracking/transfer · `ops.transfer` (+ `ops.ship` before handover) · moves the order or raises a replacement · TransferDialog
- POST /api/ops/tracking/undo-delivery, /undo-return · `ops.track` + `ops.undo_delivery` · takes the record back · UndoDeliveryDialog
- POST /api/ops/tracking/undo-legacy-close · `ops.track` + `ops.close_legacy` · takes the closing back · UndoDeliveryDialog
- POST /api/ops/tracking/write-off · `ops.write_off` · loss: stock taken, receipt, order · WriteOffDialog
- GET /api/orders/[id]/delivery-attempts · the order must be readable · read · ShippingSection
- POST /api/orders/[id]/delivery-attempts · `orders.change_status` · an attempt row · ShippingSection
- POST /api/orders/[id]/delivery-included · `orders.change_fee` (+ `orders.unlock`) · the «شامل التوصيل» flag, the COD, clears the seal · the order window
- POST /api/orders/[id]/shipping · `orders.change_status` (+ `orders.unlock`, `orders.change_fee`) · the state, the courier, the barcode, the fee; `assign_batch` has no UI caller · ShippingSection
- GET /api/orders/shipping · answers 410 · — · no UI caller
- GET /api/orders/shipping/performance · `reports.view` or `finance.view` or `orders.change_status` · read · caller not traced
- GET /api/settings/delivery-fees, /places · `settings.view` · read · CourierFees
- PUT /api/settings/delivery-fees · `settings.delivery_fees` · fee rows, with the reason · CourierFees
- GET /api/shipping-batches · `ops.batches` · read · ShippingBatchesScreen
- POST /api/shipping-batches · `orders.change_status` · a batch `SB-…` · no UI caller
- GET /api/shipping-batches/[id] · `ops.batches` (+ `customers.view`, `ops.edit_in_batch`) · read · ShippingBatchesScreen
- PATCH /api/shipping-batches/[id] · `orders.change_status` · the status step (the handover stamps the members), notes, courier (no UI caller for that field) · ShippingBatchesScreen
- DELETE /api/shipping-batches/[id] · `orders.change_status` · removes an empty open batch · ShippingBatchesScreen
- GET /api/shipping-batches/[id]/export · `ops.batches` + `customers.view` · a file · ShippingBatchesScreen
- POST /api/shipping-batches/[id]/out-for-delivery · `ops.batches` + `orders.change_status` · «مشحون» → «خرج للتوصيل» for the members · ShippingBatchesScreen
- POST /api/shipping-batches/[id]/tracking · `ops.ship` · pasted barcodes (a dry run first) · BatchBarcodePaste
- every method /api/webhooks/couriers/[token] · answers 410 · — · no UI caller
- GET, PUT /api/geo/stores/[id]/waybill · `geo.view` / `geo.manage` · the waybill design · WaybillPrintCard
- GET, PUT /api/geo/stores/[id]/waybill/layout · keys not recorded (same company door) · the layout · the waybill editor
- POST, DELETE /api/geo/stores/[id]/waybill/logo · `geo.manage` · the logo · WaybillPrintCard
- POST /api/geo/stores/[id]/waybill/preview · `geo.view` · nothing · WaybillPrintCard
Called by these screens but outside the area: POST /api/orders/{id}/notes, GET and PATCH /api/orders/{id}, POST /api/orders/{id}/confirmation, POST /api/orders/{id}/reorder, POST /api/ai/picking, /api/finance/statements/** and /api/finance/wallets.
