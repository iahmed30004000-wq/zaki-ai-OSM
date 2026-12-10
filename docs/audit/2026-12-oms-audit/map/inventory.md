# خريطة منطقة «البضاعة» (inventory) — الشاشات والأبواب

المصدر: قراءة الملفات نفسها (لا فهرس `map.json` وحده). كل سطر = عنصر تحكّم واحد. الصيغة:
`«الاسم كما يُرسم» — النوع/التحقق → METHOD /api/path (المفتاح الذي يسأله الخادم)`.
«الجوّال» = ما يتغيّر تحت 768px (`useIsPhone` / `hideOnPhone` / أصناف `md:`).
مفتاح فتح الصفحة من `src/lib/route-registry.ts:232-246, 303, 434-435`. ما لم أقرأه بالتفصيل مكتوب صراحةً.

---

## 1) `/products` — «المنتجات»
- الصفحة: `src/app/(system)/(shell)/products/page.tsx` → `src/components/screens/ProductsScreen.tsx` (+ `components/products/ProductEditDialog.tsx` · `CategoriseDialog.tsx` · `CategoryPicker`)
- مفتاح الصفحة: `products.view`. الأزرار «إضافة منتج/تعديل/حذف» تُرسم لكل من يفتح الصفحة (لا `useCan`)، والخادم يرفض — known RV97.
- التحميل: `GET /api/products` مرة واحدة عند الفتح (بلا `limit`، كل المنتجات بصورها ودفعاتها) + `GET /api/products/stats` + `GET /api/products/grades` (لحامل `insights.view`) + `GET /api/categories`. لا تحديث حيّ.
- وصف الصفحة: «كتالوج المنتجات مع الصور، تحليل تكاليف التصنيع متعدد التشغيلات والمخزون»
- رأس الصفحة:
  - «تشغيلات الإنتاج» — رابط → `/manufacturing` (داخل `AdvancedGroup` على الجوّال)
  - «إضافة منتج» — زر → يفتح نافذة «إضافة منتج جديد» (يفتحها أيضاً `?new=product`)
- بطاقات الأرقام: «المنتجات» · «القطع المباعة» · «القطع في المستودع» · «قيمة المخزون» (الأخيرة بمفتاح `costs.view` على الخادم)
- بطاقة «تقدير المنتجات: ممّا يُبنى، وما ينقص قبل أن ينطق» (قراءة فقط)
- بطاقة «جدول المنتجات»:
  - بحث «بحث بالاسم (عربي/إنجليزي) أو SKU...» — نص، فلترة محلية على ما حُمّل
  - «امسح البحث» — زر
  - «N منتجاً بلا تصنيف» / «أظهِر الكلّ» — فلتر محلي
  - «رتّبها لي» — زر → نافذة «ترتيب المنتجات بلا تصنيف»
  - الأعمدة: الصورة · اسم المنتج · SKU · الحالة · المخزون · التكلفة/وحدة · المبيعات (قطعة) · التقدير
  - إجراءات الصف: «التفاصيل والصور» → `/products/{id}` · «تعديل المنتج» → نافذة التعديل · «حذف المنتج» → تأكيد «حذف المنتج «…» نهائياً؟ / ستُحذف صوره أيضاً، ولا يمكن التراجع.» → `DELETE /api/products/{id}` (`products.delete`) — انظر A-055
- نافذة «إضافة منتج جديد»:
  - «اسم المنتج *» — نص، مطلوب
  - «SKU *» — نص، مطلوب (الخادم يحوّله لأحرف كبيرة؛ فريد على `(companyId, storeId, sku)`)
  - «السعر الأساسي ($)» — رقم (الرمز `$` مكتوب في العنوان مهما كانت عملة المتجر)
  - «حالة المنتج» — قائمة: نشط / غير نشط / نفد المخزون
  - «مصدر المنتج *» — «نصنّعه» / «جاهز نشتريه»
  - التصنيف — `CategoryPicker`
  - «الوصف» — نص طويل
  - الصور: «اختيار صور» · شارة «رئيسية» · «أزل الصورة»
  - «إلغاء» · «حفظ المنتج» → `POST /api/products` (`products.create`) ثم `POST /api/products/{id}/images` (`products.upload_images`)
- نافذة «تعديل المنتج: …» (`ProductEditDialog`، عنوان فرعي «الاسم والرمز والسعر والحالة والفئة والنوع»):
  - «الاسم بالعربية *» · «الاسم بالإنجليزية» · «رمز SKU *»
  - «السعر الأساسي» — `type="number" step="0.01"`
  - «الحالة» — نشط / غير نشط / نفد المخزون
  - «نوع المنتج» — «مصنّع — كلفته من تشغيلة إنتاج» / «جاهز — كلفته من استلام بضاعة»
  - التصنيف — `CategoryPicker` · «الوصف بالعربية» · «الوصف بالإنجليزية»
  - «إلغاء» · «حفظ التعديلات» → `PATCH /api/products/{id}` (`products.edit`؛ + `products.change_price` إذا تغيّر السعر؛ يرفض سعراً تحت عرض شغّال `BASE_BELOW_ACTIVE_OFFER`) — يرسل كل الحقول دائماً (A-066)
- نافذة «ترتيب المنتجات بلا تصنيف» (`CategoriseDialog`): قائمة منتجات، لكل منتج قائمة تصنيف · «طبّق على N منتجاً» → `POST /api/products/categorise` (`products.edit`؛ + `categories.manage` لإنشاء رفّ) · «إغلاق»
- الجوّال: الأعمدة الثانوية تُخفى (`hideOnPhone`)؛ أزرار الرأس الثانوية داخل `AdvancedGroup`.

## 2) `/products/[id]` — صفحة المنتج (صفحة واحدة من بطاقات، بلا تبويبات)
- الصفحة: `src/app/(system)/(shell)/products/[id]/page.tsx` → `src/components/screens/ProductDetailScreen.tsx` + `src/components/products/**`
- مفتاح الصفحة: `products.view` (الباب `GET /api/products/{id}` يسأل `authorize products.view` بنطاق المتجر). مفاتيح الواجهة: `products.edit` (canManage) · `products.upload_images` · `products.change_price` · `products.change_cost` · `offers.manage` · `inventory.view` · `inventory.adjust` · `production.view` · `production.manage` · `insights.view`.
- التحميل: `GET /api/products/{id}` عند الفتح وبعد كل حفظ (`loadProduct`)؛ كل بطاقة تحمّل بابها مرة عند التركيب. لا تحديث حيّ.
- الرأس: العنوان = اسم المنتج · شارة SKU · شارة الحالة · «عودة للمنتجات» → `/products` · «تعديل المنتج» (canManage) → `ProductEditDialog` أعلاه · شريط `ProductHeadline` (أرقام)
- بطاقة «معرض صور المنتج» (`products.upload_images`):
  - «رفع صور» → `POST /api/products/{id}/images` (حدّ عدد وحجم، فحص البايتات وإعادة ترميز)
  - الصورة الرئيسية — زر تكبير / «ارفع الصورة الرئيسية»
  - مصغّرات: زر «كبّر الصورة N» + طبقة أزرار تظهر بالـhover فقط: «تعيين كرئيسية» → `PATCH …/images {action:'setPrimary'}` (بلا تأكيد) · «تحريك يسار» / «تحريك يمين» → `PATCH …/images {action:'reorder'}` · «حذف» → تأكيد «حذف هذه الصورة نهائياً؟» → `DELETE /api/products/{id}/images/{imageId}` — لا فحص لنتيجة أي منها (A-065)
  - نافذة «معاينة الصورة»
- بطاقة «وصف المنتج وسعره»: الوصف · «السعر الأساسي» (قراءة)
- `ProductPerformance` (فقط `insights.view`) → `GET /api/products/grades?ids={id}` (قراءة)
- بطاقة «تشغيلات الإنتاج» (لا تُرسم لمنتج «جاهز»): أعمدة الرقم · الكمية · المتبقي · التكلفة الكلية · تكلفة الوحدة · التاريخ · «إدارة التشغيلات» → `/manufacturing`
- بطاقة «معلومات المنتج وبياناته» (`ProductStock` → `GET /api/products/{id}/stock`، `inventory.view`):
  - مربعات: بالمستودع · محجوز لطلبات · متاح للبيع · تكلفة الوحدة (ثابتة | متوسط مرجّح) · تكلفة الدفعة القادمة للخروج · قيمة المخزون (الكلفة بمفتاح `costs.view` على الخادم)
  - «تشغيلة إنتاج» (منتج مصنّع) → `/manufacturing` / «إضافة مخزون» (منتج جاهز) → `/inventory/balances?product={id}`
  - «سجل حركات هذا المخزون» → `/inventory/movements` (بلا فلتر المنتج — A-061)
  - `FixedCostEditor` (`products.change_cost`): «التكلفة الثابتة» — رقم · «احفظ» · «ثبّت على المتوسط الحالي» (تأكيد «تثبيت التكلفة على متوسط المخزون؟» → «ثبّت») · «امسح» (تأكيد «مسح التكلفة الثابتة؟» → «امسح») → `PUT /api/products/{id}/fixed-cost`
- بطاقة «الخصائص» (`ProductAttributes`): أسئلة التصنيف، لكل سؤال قائمة أولها «— بلا إجابة —» · «حفظ الخصائص» → `PATCH /api/products/{id}` `{attributes}` (`products.edit`)
- بطاقة «المقاسات والألوان» (`ProductVariants` → `GET /api/products/{id}/variants`، `products.view`):
  - «اسم الخيار» — نص (حتى 3 خيارات) · قيم الخيار «قيمة» — نص (حتى 30) + لون · «احذف هذا الخيار» · «أضف خيارًا»
  - متجر موزّع على مخازن فقط: «المخزن اللي عدّيته» — قائمة أولها «بلا عدّ — أسعار وأسماء بس» · «سبب العدّ» — نص
  - جدول التركيبات: التركيبة · «متاحة» (مربّع) · «فرق السعر» (رقم بالعملة) · «المخزون» (رقم صحيح ≥ 0) · محجوز (قراءة) · «SKU» (نص)
  - «حفظ المقاسات والألوان» → `PUT /api/products/{id}/variants` (`products.edit`؛ + `products.change_price` لتغيير فرق السعر) — متجر غير موزّع: يكتب عدد كل تركيبة كما في الشاشة (A-056)
- بطاقة «تصحيح الألوان والمرتجع بالقطعة» (`ProductPieceCorrection`):
  - مفتاح «فحص المرتجع قطعة قطعة وتصحيح الألوان المسجّلة»
  - «المنتج الجديد (يستلم القطع السليمة الراجعة)» — قائمة منتجات · «حفظ» → `PUT /api/products/{id}/piece-correction` (`products.piece_correction`)
  - ««الألوان الحقيقية» للطلبات المؤكَّدة قبل يوم» — تاريخ · «حفظ التاريخ» → `PUT /api/piece-correction/settings` (`products.piece_correction` أو `orders.real_colours`)
- بطاقة «شكل القطعة على البوليصة» (`ProductShapePicker`) → `GET/PUT /api/products/{id}/shape` (`products.view` / `products.edit`)
- بطاقة «عروض المنتج» (`ProductOffers` → `GET /api/offers?productId=`، `offers.view`؛ الأزرار لحامل `offers.manage`):
  - «توليد سريع» → 3 × `POST /api/offers` (1 و2 و3 قطع)
  - «عرض جديد» → يفتح النموذج فارغاً
  - لكل صف: مقبض السحب «اسحب «…» لتغيير ترتيبه» · «لأعلى» · «لأسفل» → `PATCH /api/offers {productId, order}` · «اجعله الافتراضي» → `PATCH /api/offers/{id} {isDefault:true}` · «إيقاف» / «تفعيل» → `PATCH /api/offers/{id} {status}` · «تعديل» → يفتح النموذج بنسخة الصف · «حذف» → تأكيد «حذف العرض «…»؟» → `DELETE /api/offers/{id}` (عرض عليه طلبات يُوقَف بدل الحذف)
  - النموذج: «اسم العرض» — نص · «عدد القطع» — رقم · «السعر (العملة)» — رقم (سقف: السعر الأساسي × العدد، من الخادم) · «السعر قبل الخصم» — رقم · «ينتهي العرض» — تاريخ (لا يُرسَل أبداً — A-060، known RV219) · مربّعات «العرض الافتراضي» · «السعر شامل التوصيل» · «العرض بعد الطلب» · «عرض مخفي — للبوت (وصفحات الهبوط إذا فعّلتها)» · «إلغاء» · «حفظ العرض» → `POST /api/offers` أو `PATCH /api/offers/{id}` (`offers.manage`) — أزرار الصفوف تبقى شغّالة والنموذج مفتوح (A-059)
- `ProductRecentOrders` — «أحدث الطلبات على هذا المنتج» · «كل الطلبات (N)» · أعمدة الطلب · العميل · المبلغ · الحالة · الموديريتور · التاريخ → `GET /api/products/{id}/orders` (`products.view`)
- الجوّال: البطاقات تتراصّ عموداً واحداً؛ أزرار المصغّرات بلا بديل لمس (A-065).

## 3) `/inventory/balances` — «أرصدة المخزون»
- الصفحة: `src/app/(system)/(shell)/inventory/balances/page.tsx` → `src/components/screens/InventoryBalancesScreen.tsx` (+ `components/inventory/ReceiveDialog.tsx` · `OpeningStockCount.tsx` · `PlacementSheet.tsx` · `OldStockHome.tsx` · `WarehouseTable.tsx`)
- مفتاح الصفحة: `inventory.view`؛ أزرار الكتابة: `inventory.adjust`.
- التحميل: `GET /api/inventory` مرة واحدة عند الفتح (كل منتجات المتجر بكل دفعاتها). لا تحديث حيّ.
- الوصف: «كم بقي من كل منتج، وكم يخرج منه يومياً، وكم يوماً يكفي ما بقي.»
- رأس الصفحة: «جرد مخزون» — زر → نافذة «جرد مخزون»
- شرائط (تظهر حسب حال المتجر):
  - `OpeningStockCountBanner` — «سجّل العدّ الافتتاحيّ» → نافذة «العدّ الافتتاحيّ للمخزون» (`GET /api/inventory/opening-count`، `inventory.view`)
  - `PlacementBanner` — «وزّع الرصيد على المخازن» → نافذة «توزيع الرصيد على المخازن» (`GET /api/inventory/placement`)
  - `OldStockBanner` — «ضمّ القديم لمخزنه» → نافذة «ضمّ البضاعة القديمة لمخزنها» (`GET /api/inventory/old-stock`، `inventory.adjust`)
- شرائح التنبيه (فلاتر محلية) + «اعرض الكل»
- بحث «ابحث باسم المنتج أو رمزه…» — نص (محلي) · «المخزن» — قائمة أولها «كل المخازن» (متجر موزّع)
- بطاقة لكل منتج: SKU · الاسم (رابط `/products/{id}`) · شارة «جاهز — يُستلم» / «مصنّع — تشغيلة» · شارة الصحة · أرقام «على الرف · محجوز · متاح · يومياً · تكفي (يوم) · الدرجة» · `WarehouseTable` (لكل مخزن) · «دخل N · خرج N»
  - «استلام» (منتج جاهز + `inventory.adjust`) → نافذة «استلام بضاعة — <الاسم>»
  - «من أين الدرجة؟» / «أخفِ البنود» — طيّ
- «سجل حركات المخزون» → `/inventory/movements`
- نافذة «استلام بضاعة — …» (`ReceiveDialog`):
  - «الرصيد الحالي» (قراءة)
  - «المخزن اللي دخلت عليه البضاعة» — قائمة (متجر موزّع)
  - «الكمية المستلمة» — `number min=1 step=1`
  - «تكلفة الوحدة في هذه الدفعة» — `number step=0.001`، «(مطلوبة)» إن لم يُكلَّف المنتج قط
  - «كلفتُها صفر — لماذا؟» — نص (يظهر مع كلفة صفر)
  - «ملاحظة» — نص
  - «إلغاء» · «استلام» / «جارٍ الاستلام…» → `POST /api/inventory {action:'receive'}` (`inventory.adjust`) — لا يسأل عن المقاسات/الألوان (عدّ التركيبات من بطاقة المنتج أو ورقة الجرد)
- نافذة «جرد مخزون»:
  - «المنتج *» — `ProductPicker`
  - متجر موزّع: «المخزن اللي عدّيته *» — قائمة · «الكمية الموجودة فعلياً بالمخزن *» — رقم → الخادم لا يكتب شيئاً ويجيب 409 `COUNT_DIFFERENCE_NEEDS_SECOND_HAND` (الفرق يمرّ من ورقة الجرد)
  - متجر غير موزّع: «المتاح في النظام» (قراءة، من قائمة التحميل) · «الكمية المتاحة المعدودة *» — رقم · صندوق «الفرق الذي سيُسجَّل» (محسوب محلياً — A-058)
  - «سبب الفرق *» — نص
  - «إلغاء» · «سجّل الجرد» → `POST /api/inventory {action:'recount'}` (`inventory.adjust`)
- نافذة «العدّ الافتتاحيّ للمخزون» (`OpeningCountDialog`): «من عدَّ المخزون *» — نص · «وقت العدّ *» — تاريخ/وقت (ليس في المستقبل) · «ملاحظة» · جدول «المنتج · المعدود · كلفة الوحدة» + «كلفة صفر — اكتب لماذا» · «إلغاء» · «سجّل العدّ» → `POST /api/inventory/opening-count` (`inventory.adjust`؛ مرة واحدة للمتجر: `ALREADY_COUNTED` / `STOCK_HAS_MOVED`) — Escape/اللمس الخارجي يرمي كل ما كُتب (A-133)
- نافذة «توزيع الرصيد على المخازن» (`PlacementSheet`، عنوان فرعي «مرة وحدة لهالمتجر: اكتب شو عدّيت بكل مخزن، والنظام بيقارن مع الدفتر»): «مين عدّ *» · «وقت العدّ *» · «ملاحظة» · بحث «ابحث باسم المنتج أو رمزه…» · «الكل / فيها فرق» · لكل منتج ولكل مخزن خانة عدد + خانات التركيبات · أرقام «لازم يتوزّع · المعدود · الفرق» (من `POST /api/inventory/placement/preview`، `inventory.view`) · «اعرض المزيد» · «إلغاء» · «وزّع» → `POST /api/inventory/placement` (`inventory.adjust`)
- نافذة «ضمّ البضاعة القديمة لمخزنها» (`OldStockHome`): «القديم طلع من مخزن» — اختيار · خانات «بيرجعلو» · «إلغاء» · «نفّذ — مرة وحدة» → `POST /api/inventory/old-stock` (`inventory.adjust`)
- الجوّال (`useIsPhone`): `AdvancedGroup` «كيف تُحسب السرعة؟»؛ البطاقة تعرض 3 أرقام والباقي تحت «باقي الأرقام»؛ «استلام» بعرض الشاشة؛ الرسم بصفحات `PHONE_PAGE = 20` + «اعرض المزيد (N)» (القراءة من الخادم كاملة في كل الأحوال).

## 4) `/inventory/movements` — «حركات المخزون»
- الصفحة: `src/app/(system)/(shell)/inventory/movements/page.tsx` → `src/components/screens/InventoryMovementsScreen.tsx`
- مفتاح الصفحة: `inventory.view`. قراءة فقط.
- «بحث» — نص، placeholder «اسم المنتج، الرمز، رقم الدفعة أو السبب» → `GET /api/inventory/movements?q=` (يسأل مع كل ضغطة — known RV2300)
- «النوع» — قائمة: «الكل» + إدخال / إنتاج · بيع · مرتجع · تسوية يدوية · تالف · ناقص — ما رجع · نقل · نقل — طالع من مخزن · نقل — داخل على مخزن · إخراج — … → `?type=`
- «المخزن» — قائمة أولها «كل المخازن» (متجر موزّع) → `?warehouse=`
- «بحث» — زر
- الأعمدة: التاريخ · المنتج · النوع · الكمية («مخفي» لنقل أعمى) · الرصيد بعدها · الدفعة · المخزن (موزّع) · السبب · سجّلها
- تحت الجدول عند `hasMore`: «تُعرض أحدث الحركات — ضيّق البحث لرؤية أقدم منها.» — لا زر صفحة تالية (A-061)
- الجوّال: أعمدة ثانوية مخفية (`hideOnPhone`).

## 5) `/inventory/transfers` — «نقل البضاعة»
- الصفحة: `src/app/(system)/(shell)/inventory/transfers/page.tsx` → `src/components/screens/StockTransfersScreen.tsx` (+ `components/inventory/TransferAcross.tsx` · `ShelfFigures.tsx` · `CombinationBoxes.tsx`)
- مفتاح الصفحة: `inventory.view`؛ الواجهة: `inventory.transfer` · `inventory.transfer_receive` · `inventory.difference_approve` (واعتماد النقل لبلد آخر: `inventory.transfer_abroad` على الخادم).
- التحميل: `GET /api/inventory/transfers` مع تحديث حيّ (`useLiveRefresh`).
- رأس الصفحة: «نقل جديد» (`inventory.transfer`) → نافذة «نقل جديد»
- «أي نقلات» — Segmented: الكل · مستني اعتماد المالك · بالطريق · فرق بدو اعتماد · مستلم · ملغى
- الأعمدة: التاريخ · من ← إلى · البضاعة · الحالة · مين (بعته/استلمه/ألغاه) · ملاحظة (مخفي على الجوّال)
- أزرار الصف (حسب الحالة واليد):
  - «اعتمد وابعت» → نافذة «اعتماد نقل لبلد تاني» → `POST /api/inventory/transfers/{id}/approve` (`inventory.transfer_abroad`)
  - «إلغاء» → نافذة «إلغاء النقل»: «سبب الإلغاء *» · «ألغِ النقل» → `POST …/{id}/cancel` (`inventory.transfer`)
  - «استلم» → نافذة «استلام نقل» (`inventory.transfer_receive`؛ المرسل لا يستلم: «بيستلمه حدا غيرك»)
  - «اعتمد الفرق» → نافذة «اعتماد فرق النقل» (`inventory.difference_approve`)
- قسم «بضاعة بالطريق» (قراءة)
- نافذة «نقل جديد» (`SendDialog`): «من مخزن» — Segmented · «إلى متجر» · «إلى مخزن» · سطور: `ProductPicker` + «الكمية» (رقم صحيح ≥ 1) + خانات التركيبات (إلزامية لمنتج له تركيبات؛ مجموعها = الكمية) + «شيل السطر N» · «زيد منتج» · «سعر الصرف» (نقل بين عملتين) · ربط المنتجات بين متجرين: «اربط بـ…» · «احفظ الربط» → `POST /api/inventory/pairs` · «فك الربط» → `DELETE /api/inventory/pairs/{id}` (`inventory.transfer`) · «ملاحظة» · «رجوع» · «أرسل» / «اطلب الاعتماد» → `POST /api/inventory/transfers` (`inventory.transfer`؛ معرّف من الواجهة يمنع التكرار) · أرقام الرف من `GET /api/inventory/shelf?warehouse=`
- نافذة «استلام نقل» (`ReceiveDialog`): لكل منتج «عدد «…» اللي وصل» — رقم (≤ المُرسَل: `COUNT_OVER_SENT`) + خانات التركيبات · كلف الوصول: نوع (شحن/جمرك/غيره) + «المبلغ» · «ليش كلفة «…» صفر؟» · «وصلت كلها ولا لأ؟» — Segmented «وصلت كلها» / «في ناقص أو تالف» · «رجوع» · «استلمت» → `POST …/{id}/receive` · بعدها «انستلم النقل» (انبعت / انعدّ / الفرق) · «تم»
- نافذة «اعتماد فرق النقل»: «نوع الفرق» — Segmented ضايع / تالف · «سبب الفرق *» → `POST …/{id}/difference`
- الجوّال: عمود «ملاحظة» مخفي؛ النوافذ بعرض الشاشة.

## 6) `/inventory/exits` — «إخراج بضاعة»
- الصفحة: `src/app/(system)/(shell)/inventory/exits/page.tsx` → `src/components/screens/StockExitsScreen.tsx`
- مفتاح الصفحة: `inventory.view`؛ الواجهة: `inventory.exit` · `inventory.exit_approve`. تحديث حيّ.
- رأس الصفحة: «طلب إخراج» (`inventory.exit`)
- «طريقة العرض» — Segmented: الطلبات · تقرير الشهر
- «أي طلبات» — Segmented: الكل · مستني اعتماد · طلع · مرفوض → `GET /api/inventory/exits`
- الأعمدة: التاريخ · السبب · البضاعة · الحالة · مين
- أزرار الصف: «اعتمد» · «ارفض» (`inventory.exit_approve`، يد ثانية) — أو النص «بيعتمده حدا غيرك»
- نافذة «طلب إخراج»: «من مخزن» — Segmented · «سبب الإخراج» — قائمة أولها «اختار السبب» · سطور: منتج + «الكمية» + خانات التركيبات + «شيل السطر N» · «زيد منتج» · «ملاحظة» / «ليش طالعة البضاعة؟ *» · «رجوع» · «اطلب» → `POST /api/inventory/exits` (`inventory.exit`)
- نافذة «اعتماد إخراج»: «اعتمد الإخراج» → `POST /api/inventory/exits/{id}/approve` (`inventory.exit_approve`)
- نافذة «رفض إخراج»: «سبب الرفض *» · «ارفض الإخراج» → `POST …/{id}/reject` (`inventory.exit_approve`)
- تقرير الشهر: «الشهر اللي قبله» / «الشهر اللي بعده» → `GET /api/inventory/exits/month?month=` · مربعات «طلبات طلعت · قطع طلعت · قيمتها بالكلفة» (الأخيرة بـ`costs.view`)
- الجوّال: أعمدة ثانوية مخفية.

## 7) `/inventory/counts` — «الجرد»
- الصفحة: `src/app/(system)/(shell)/inventory/counts/page.tsx` → `src/components/screens/StockCountsScreen.tsx`
- مفتاح الصفحة: `inventory.view`؛ الواجهة: `inventory.count` · `inventory.count_approve`. تحديث حيّ.
- الوصف: «الأمين بيعدّ اللي بالمخزن بلا ما يشوف رقم الدفتر، وحدا تاني بيشوف الفرق وبيعتمده.»
- رأس الصفحة: «ورقة جرد جديدة» (`inventory.count` ومخزن واحد على الأقل)
- «طريقة العرض» — Segmented: أوراق الجرد · كشف عهدة الأمين (الثانية لحامل `inventory.count_approve` فقط)
- «أي أوراق» — Segmented: الكل · عم ينعدّ · مستني اعتماد · معتمد · ملغى → `GET /api/inventory/counts`
- الأعمدة: انفتحت · المخزن · الحالة · مين · «افتح الورقة»
- نافذة «ورقة جرد جديدة»: «المخزن» — Segmented · «شو بينعدّ» — كل المنتجات / منتجات مختارة (+ `ProductPicker` و«زيد منتج») · «ملاحظة» · «رجوع» · «افتح الورقة» → `POST /api/inventory/counts` (`inventory.count`؛ ورقة مفتوحة واحدة لكل مخزن؛ المخزن يتجمّد: `WAREHOUSE_COUNTING`)
- نافذة «جرد <المخزن>» (`SheetDialog` → `GET /api/inventory/counts/{id}`):
  - لكل سطر: «عدد «<المنتج>»» — رقم صحيح ≥ 0؛ لمنتج بتركيبات: «عدد «<التركيبة>» بالسطر N» لكل تركيبة (مجموعها = عدد السطر)
  - «رجوع» — يغلق بلا سؤال (A-133)
  - «ألغي الورقة» → نافذة «إلغاء ورقة الجرد»: «سبب الإلغاء *» · «ألغي الورقة» → `POST …/{id}/void` (`inventory.count_approve`، أو `inventory.count` لفاتحتها وهي مفتوحة)
  - «احفظ العدّ» → `PATCH /api/inventory/counts/{id} {lines}` (`inventory.count`) — يرسل كل الخانات المملوءة (A-057)
  - «سلّم الجرد» → `PATCH` ثم `POST …/{id}/submit` (`inventory.count`؛ يرفض ورقة فيها سطر بلا عدّ `INCOMPLETE`؛ التجميد)
  - «اعتمد الجرد» → `POST …/{id}/approve` (`inventory.count_approve`؛ ليس لمن فتح/عدّ/سلّم — النص «إنت إلك إيد بهالجرد — بيعتمده حدا غيرك»)
  - عرض الاعتماد: المنتج · المفروض · انعدّ · الفرق · القيمة بالكلفة (الأخيرة بـ`costs.view`)
- «كشف عهدة الأمين»: «أي مخزن» — Segmented · «أي مدة» — آخر 30 يوم / آخر 90 يوم / الكل → `GET /api/inventory/counts/statement` (`inventory.count_approve`) · مربعات «جرد معتمد · قطع زايدة · قطع ناقصة · الفرق بالكلفة»
- الجوّال: الورقة عمود بعرض الشاشة بلا تمرير أفقي (اختبار المستودع `the-stock-counts-screen-stays-blind.test.tsx:397`).

## 8) `/manufacturing` — «تشغيلات الإنتاج»
- الصفحة: `src/app/(system)/(shell)/manufacturing/page.tsx` → `src/components/screens/ManufacturingScreen.tsx` (+ `components/production/BatchCostDialog.tsx`)
- مفتاح الصفحة: `production.view`. الأزرار تُرسم بلا فحص مفتاح (known RV97)؛ الخادم يسأل `production.manage`.
- التحميل: `GET /api/production` (كل دفعات المتجر بكلفها — A-062 و A-063) + `GET /api/products`. لا تحديث حيّ.
- الوصف: «الباب الذي تدخل منه بضاعة المنتجات التي تصنّعها — كل تشغيلة ببنود كلفتها ومنها تُحسب تكلفة الوحدة التي يقرأها الربح.»
- رأس الصفحة: «المنتجات» → `/products` · «استلام بضاعة جاهزة» → `/inventory/balances` (الاثنان داخل `AdvancedGroup` «المنتجات · استلام بضاعة جاهزة» على الجوّال) · «تشغيلة جديدة» → نافذة
- بطاقة «قراءة هذه القائمة» (شرح)
- بطاقة «تشغيلات الإنتاج وحساب التكلفة»: تبويبات حسب الباب («الكل» …) · الأعمدة: رقم التشغيلة · من أي باب دخلت · المنتج · أُنتج · بِيع · متبقٍّ · الكلفة الكلية · كلفة الوحدة («بلا كلفة») · درجة الكلفة · التاريخ · تفاصيل
  - «عدّل الكلفة» → نافذة «كلفة التشغيلة <رقم>» · «المنتج» → `/products/{id}`
- نافذة «تشغيلة إنتاج جديدة»: «المنتج *» — `ProductPicker` (منتج «جاهز» يُرفض `WRONG_DOOR`) · «رقم التشغيلة *» — نص، فريد في الشركة · «المخزن اللي نزلت عليه التشغيلة *» (متجر موزّع) · «الكمية المنتَجة (قطعة) *» — رقم صحيح 1..1,000,000 · «كلفة التصنيع» · «كلفة التغليف» · «كلفة المواد الخام» · «فحص الجودة / أخرى» — أرقام · «بنود كلفة إضافية»: قائمة «+ أضف بنداً…» · «البند» · «كم كلّف» · «حذف البند» · «الكلفة الكلية» (محسوبة) · «احفظ الدفعة وأضفها للمخزون» → `POST /api/production` (`production.manage`)
- نافذة «كلفة التشغيلة …» (`BatchCostDialog`): المواد الخام · التصنيع · التغليف · أخرى — أرقام · بنود «بند» إضافية · «سبب التعديل» — نص · «إلغاء» · «احفظ الكلفة» → `PATCH /api/production/{id}` (`production.manage`؛ الكلفة فقط، لا الكمية؛ لا تمسّ الطلبات المكتوبة سابقاً — مكتوب في النافذة)
- لا باب حذف أو إبطال لتشغيلة.
- الجوّال: أعمدة «بِيع · الكلفة الكلية · التاريخ» خلف `AdvancedGroup` «تفاصيل».

## 9) `/settings/product-barcodes` — «باركود المنتجات»
- الصفحة: `src/app/(system)/(shell)/settings/product-barcodes/page.tsx` → `src/components/screens/ProductBarcodesScreen.tsx` + `src/components/settings/ProductVerifyEditor.tsx` (+ معاينة `components/verify/ProductVerifyView.tsx`)
- مفتاح الصفحة: `settings.view`؛ التعديل: `settings.edit` (بدونه «قراءة فقط — لا تملك صلاحية التعديل.»).
- التحميل: `GET /api/settings/product-verify-pages` (أول 500 منتج للشركة بالاسم + كل الصفحات)؛ تحديث حيّ يتوقف والمحرّر مفتوح.
- الوصف: «لكل منتج باركود خاص فيه وصفحة تحقق بتصمّمها إنت — والقطعة بتنفحص برمزها عليها.»
- القائمة: بحث «دوّر على منتج بالاسم أو الرمز» (محلي) · لكل منتج: «الصفحة شغالة» / «الصفحة موقوفة» · `/v/<slug>` / «بلا صفحة بعد» · «نسخ الرابط» · «صمّم الصفحة»
- المحرّر (`ProductVerifyEditor`):
  - «رجوع لقائمة المنتجات» — يغلق بلا سؤال (A-133)
  - بطاقة «الرابط والحالة»: مفتاح «الصفحة شغالة» → `PATCH …/product-verify-pages {id, active}` فوراً (لصفحة محفوظة) · «الرابط المختصر» — نص، أحرف إنكليزية صغيرة وأرقام وشرطة، حتى 40، فريد على كل الصفحات وكل روابطها القديمة (`SLUG_TAKEN` 409) · «نسخ»
  - بطاقة «المنتج والشكل»: «اسم المنتج على الصفحة» · «صورة المنتج (رابط https أو ارفع صورة)» + رفع → `POST …/product-verify-pages/image` (`settings.edit`، محدود المعدّل) · «رجّع صورة المنتج» · «الشعار (رابط https أو ارفع صورة)» · «رجّع شعار المتجر» · «اللون الأساسي» · «لون الخلفية» — لون (HEX)
  - بطاقة «النصوص والميزات»: «العنوان» · «وصف قصير» · «الميزات — كل ميزة بسطر (N على الأكثر)» · «رسالة «منتج أصلي»» · «رسالة «غير أصلي» (اختياري)»
  - بطاقة «أزرار التواصل والطلب»: «رقم واتساب (مع رمز البلد)» · زر «اطلب مرة تانية»: اختيار (بلا / صفحة الهبوط / رابط) + «الرابط» — https
  - «احفظ» / «اعمل الصفحة» → `PATCH` / `POST /api/settings/product-verify-pages` (`settings.edit`) · «حذف الصفحة» → تأكيد «حذف صفحة «…»؟» → `DELETE` (`settings.edit`)
  - «معاينة النتيجة:» — زران (أصلي / غير أصلي) يبدّلان المعاينة
  - بطاقة «باركود المنتج»: «نسخ الرابط» · «نزّل PNG» · «نزّل SVG» → `GET …/product-verify-pages/qr` (`settings.view`) · «طباعة ملصق»
  - بطاقة «QR لكل قطعة»: «حوّل لـ QR — حط رابط أو رمز (أي شي)» — نص (placeholder «https://… أو VH-1234») · «حوّل لـ QR» → `POST /api/settings/authenticity-codes` (`settings.edit`) · لكل رمز «نسخ» · «QR» · «طباعة كل الرموز»
- الجوّال: شبكة `auto-fit minmax(min(100%, 340px), 1fr)` — النموذج والمعاينة يتراصّان.

## 10) `/settings/authenticity` — «رموز الأصالة»
- الصفحة: `src/app/(system)/(shell)/settings/authenticity/page.tsx` → `src/components/screens/AuthenticityScreen.tsx` → `src/components/settings/AuthenticityCodesCard.tsx`
- مفتاح الصفحة: `settings.view`؛ الإضافة والحذف: `settings.edit` (بدونه «قراءة فقط — لا تملك صلاحية الإضافة أو الحذف.»).
- التحميل: `GET /api/settings/authenticity-codes` (أحدث 500 رمز + المتاجر + أول 500 منتج) مع تحديث حيّ.
- بطاقة «رموز الأصالة» («الرموز التي تظهر «أصلي» عند فحصها من صفحة التحقق العامة.»):
  - «رابط الفحص العام — شاركه مع أي شخص، لا يحتاج تسجيل دخول.» لكل متجر + «نسخ الرابط» (`/verify/<storeId>`)
  - «رمز جديد» — نص (placeholder «رمز جديد (باركود، أو رابط QR)»؛ حتى 300 حرفاً) · «ملاحظة» — نص («ملاحظة (اختياري، لك فقط)») · «المنتج» — قائمة أولها «لكل المنتجات (بدون منتج)» · «إضافة» → `POST /api/settings/authenticity-codes` (`settings.edit`)
  - «الرموز (N)» — N = عدد ما وصل (A-067) · «طباعة كل الرموز» → `GET …/authenticity-codes/qr?all=1` (`settings.view`)
  - لكل رمز: الرمز · الملاحظة · «المنتج: …» · «عدد الفحوصات: N» · «QR» → نافذة «QR للقطعة» («نزّل PNG» · «نزّل SVG» · «طباعة») · «نسخ رابط QR» (برابط أول متجر `stores[0]`) · «حذف» → تأكيد (النص: «أي فحص لاحق لهذا الرمز سيُظهر «غير أصلي» إلى أن يُضاف من جديد.») → `DELETE /api/settings/authenticity-codes` (`settings.edit`)

## 11) `/growth/bench` — «منصّة التجريب»
- الصفحة: `src/app/(system)/(shell)/growth/bench/page.tsx` → `src/components/screens/BenchScreen.tsx` + `BenchTestPanel.tsx`
- مفتاح الصفحة والبابين: `growth.intelligence`.
- التحميل: `GET /api/growth/bench` (يقرأ كل طلبات متاجر التجريب بلا `take` — `route.ts:109-111`).
- حالة فارغة «لا منصّة تجريب بعد» + «افتح البلدان والمتاجر» → `/settings/geo`
- بطاقة «ما يشترك فيه ما بِعتَه فعلاً» («عدٌّ على منتجاتك التي وصلت لعملاء — لا تنبّؤ بما سينجح»)
- بطاقة «جدول النتائج» («N منتجاً على المنصّة — الأحدث تجريباً أولاً»): الأعمدة المنتج · المنصّة (مخفي على الجوّال) · السعر · طلبات · الحكم · نسبة التأكيد · الصرف («ما انكتب») · تكلفة الطلب · وصلت · رجعت · نسبة الوصول («لم يُحسم بعد») · زر «الأرقام والصرف» → نافذة
- نافذة <اسم المنتج> («التيست: الحكم والأرقام والصرف»، `BenchTestPanel`):
  - «الصرف باليوم»: «اليوم» — تاريخ (≤ اليوم) · «المبلغ (العملة)» — رقم · «سجّل الصرف» → `POST /api/growth/bench {action:'spend'}`
  - لكل سطر صرف: «صحّح» («المبلغ الصحيح») → `{action:'correct'}` · «ألغِ» («سبب الإلغاء») → `{action:'void'}` · «رجوع»
  - «قواعد الحكم لهالمنتج»: صرف اليوم · هدف تكلفة الطلب · سقف التيست · أول يوم بينحكم فيه · يوم النجاح · طلبات قاعدة الفشل · مضاعف الفشل (× الهدف) — أرقام · «بداية التيست» — تاريخ · «احفظ القواعد» → `{action:'rules'}` · «رجّع الافتراضي» → `{action:'rules', rules:null}`
- (منطق `bench-*.ts` لم أقرأه بالتفصيل.)

## 12) الصفحات العامة للتحقق (بلا دخول)
- `/verify/[id]` — `src/app/verify/[id]/page.tsx` → `components/verify/VerifyBarcodeView.tsx` (+ `components/scan/ScanButton.tsx`): `id` = معرّف المتجر (UUID؛ أي UUID يرسم الصفحة) · `?code=` يُفحص تلقائياً · خانة الرمز + زر الفحص/المسح → `POST /api/public/verify-barcode/{id}` → `{ genuine }` فقط
- `/v/[slug]` — `src/app/v/[slug]/page.tsx` → `components/verify/ProductVerifyView.tsx`: رابط قديم → تحويل دائم (308) للحالي؛ صفحة موقوفة/غير موجودة → 404 · `?code=` يُفحص تلقائياً → `POST /api/public/verify-product/{publicId}` → `{ genuine }` فقط · أزرار واتساب و«اطلب مرة تانية» حسب تصميم المالك
- `/verify/p/[publicId]` — `src/app/verify/p/[publicId]/page.tsx`: تحويل دائم إلى `/v/<slug>` (مع `?code=`)

---

## جدول الأبواب (API)

`METHOD path · ملف الباب (تحت src/app) · ما يسأله · ما يكتبه · من يطلبه من الواجهة`

| METHOD path | route file | auth / permission | writes | UI caller |
|---|---|---|---|---|
| GET /api/products | api/products/route.ts | نطاق `products.view`؛ الكلفة بـ`costs.view` | — | ProductsScreen · ManufacturingScreen · `useProducts` (منتقي المنتج) |
| POST /api/products | api/products/route.ts | `products.create` | Product | ProductsScreen «حفظ المنتج» |
| GET /api/products/stats | api/products/stats/route.ts | نطاق `products.view`؛ القيمة بـ`costs.view` | — | ProductsScreen |
| GET /api/products/grades | api/products/grades/route.ts | نطاق `products.view`؛ المبيعات `reports.view`، الكلفة `costs.view` | — | ProductsScreen · ProductPerformance |
| POST /api/products/categorise | api/products/categorise/route.ts | `products.edit` (+`categories.manage` لإنشاء رفّ) | Product.categoryId، Category | CategoriseDialog |
| GET /api/products/[id] | api/products/[id]/route.ts | `authorize products.view` (نطاق المتجر) | — | ProductDetailScreen |
| PATCH /api/products/[id] | api/products/[id]/route.ts | `products.edit` (+`products.change_price` للسعر) | Product، سجل تدقيق | ProductEditDialog · ProductAttributes |
| DELETE /api/products/[id] | api/products/[id]/route.ts | `products.delete` | يحذف ملفات الصور ثم Product (CASCADE) | ProductsScreen «حذف المنتج» |
| PUT /api/products/[id]/fixed-cost | api/products/[id]/fixed-cost/route.ts | `products.change_cost` | Product.fixedCost، تدقيق | FixedCostEditor |
| POST · PATCH /api/products/[id]/images | api/products/[id]/images/route.ts | `products.upload_images` (محدود المعدّل) | ProductImage + ملفات | ProductDetailScreen · ProductsScreen |
| DELETE /api/products/[id]/images/[imageId] | api/products/[id]/images/[imageId]/route.ts | `products.upload_images` | ProductImage + ملف | ProductDetailScreen |
| GET /api/products/[id]/orders | api/products/[id]/orders/route.ts | `products.view` | — | ProductRecentOrders |
| GET /api/products/[id]/piece-correction | api/products/[id]/piece-correction/route.ts | `products.view` | — | ProductPieceCorrection |
| PUT /api/products/[id]/piece-correction | (نفسه) | `products.piece_correction` | إعداد التصحيح للمنتج | ProductPieceCorrection |
| GET · PUT /api/piece-correction/settings | api/piece-correction/settings/route.ts | `products.piece_correction` أو `orders.real_colours` | تاريخ «الألوان الحقيقية» | ProductPieceCorrection |
| GET · PUT /api/products/[id]/shape | api/products/[id]/shape/route.ts | `products.view` / `products.edit` (+ نطاق المتجر) | شكل القطعة | ProductShapePicker |
| GET /api/products/[id]/stock | api/products/[id]/stock/route.ts | `inventory.view`؛ الكلفة `costs.view` | — | ProductStock |
| GET /api/products/[id]/variants | api/products/[id]/variants/route.ts | `products.view` | — | ProductVariants |
| PUT /api/products/[id]/variants | (نفسه) | `products.edit` (+`products.change_price` لفرق السعر) | ProductOption/Value، ProductVariant (+ ProductVariantStock وحركته في متجر موزّع) | ProductVariants «حفظ المقاسات والألوان» |
| GET /api/offers | api/offers/route.ts | `offers.view` | — | ProductOffers |
| POST /api/offers | api/offers/route.ts | `offers.manage` | Offer | ProductOffers |
| PATCH /api/offers (ترتيب) | api/offers/route.ts | `offers.manage` | Offer.sortOrder (الكل أو لا شيء) | ProductOffers الأسهم/السحب |
| PATCH /api/offers/[id] | api/offers/[id]/route.ts | `offers.manage` | Offer (كل ما وصل) + إعادة بناء صفحات الهبوط | ProductOffers |
| DELETE /api/offers/[id] | api/offers/[id]/route.ts | `offers.manage` | يحذف، أو `INACTIVE` إن عليه طلبات | ProductOffers «حذف» |
| GET /api/categories | api/categories/route.ts | `categories.view` أو `categories.manage` أو `roles.edit` أو `users.edit` | — | CategoryPicker · CategoriseDialog · شاشة التصنيفات (خارج منطقتي) |
| POST · PATCH · DELETE /api/categories | api/categories/route.ts | `categories.manage` | Category (الحذف يُرفض 409 وفيه منتجات) | شاشة التصنيفات (لم أقرأها) |
| GET /api/inventory | api/inventory/route.ts | `inventory.view`؛ الكلفة `costs.view` | — | InventoryBalancesScreen |
| POST /api/inventory `receive` | api/inventory/route.ts | `inventory.adjust` | ProductionBatch + InventoryMovement | ReceiveDialog «استلام» |
| POST /api/inventory `recount` | api/inventory/route.ts | `inventory.adjust` | غير موزّع: دفعة `ADJ-` أو سحب + `MANUAL_ADJUSTMENT`؛ موزّع: لا شيء (409) | نافذة «جرد مخزون» |
| GET /api/inventory/movements | api/inventory/movements/route.ts | `inventory.view` | — | InventoryMovementsScreen |
| GET /api/inventory/shelf | api/inventory/shelf/route.ts | `inventory.view` | — | ShelfFigures (نوافذ النقل والإخراج) |
| GET /api/inventory/opening-count | api/inventory/opening-count/route.ts | `inventory.view` | — | OpeningStockCountBanner |
| POST /api/inventory/opening-count | (نفسه) | `inventory.adjust` | StockOpeningCount + دفعات + دفتر (مرة للمتجر) | «سجّل العدّ» |
| GET /api/inventory/placement | api/inventory/placement/route.ts | `inventory.view` | — | PlacementBanner |
| POST /api/inventory/placement/preview | api/inventory/placement/preview/route.ts | `inventory.view` | — | PlacementSheet |
| POST /api/inventory/placement | api/inventory/placement/route.ts | `inventory.adjust` | WarehousePlacement، تقسيم الدفعات، أماكن التركيبات | PlacementSheet «وزّع» |
| GET · POST /api/inventory/old-stock | api/inventory/old-stock/route.ts | `inventory.adjust` | مخزن القديم (مرة واحدة) | OldStockHome |
| GET /api/inventory/transfers | api/inventory/transfers/route.ts | `inventory.view`؛ الكلفة `costs.view` | — | StockTransfersScreen |
| POST /api/inventory/transfers | (نفسه) | `inventory.transfer` | StockTransfer + سطوره + الدفتر (خروج) | SendDialog |
| POST /api/inventory/transfers/[id]/approve | api/inventory/transfers/[id]/approve/route.ts | `inventory.transfer_abroad` | اعتماد وإرسال | «اعتمد وابعت» |
| POST /api/inventory/transfers/[id]/receive | …/[id]/receive/route.ts | `inventory.transfer_receive` (ليس المرسل) | استلام + دفعات الوجهة + الدفتر | «استلمت» |
| POST /api/inventory/transfers/[id]/cancel | …/[id]/cancel/route.ts | `inventory.transfer` | إرجاع للمصدر | «ألغِ النقل» |
| POST /api/inventory/transfers/[id]/difference | …/[id]/difference/route.ts | `inventory.difference_approve` | فرق: ضايع/تالف + الدفتر | «اعتمد الفرق» |
| GET · POST /api/inventory/pairs · DELETE /api/inventory/pairs/[id] | api/inventory/pairs/** | `inventory.transfer` | ربط منتجين بين متجرين | SendDialog / TransferAcross |
| GET /api/inventory/exits | api/inventory/exits/route.ts | `inventory.view`؛ الكلفة `costs.view` | — | StockExitsScreen |
| POST /api/inventory/exits | (نفسه) | `inventory.exit` | StockExit (معلّق) | «اطلب» |
| POST /api/inventory/exits/[id]/approve · reject | …/[id]/approve · reject/route.ts | `inventory.exit_approve` (يد ثانية) | سحب من الرف + الدفتر / رفض | «اعتمد الإخراج» · «ارفض الإخراج» |
| GET /api/inventory/exits/month | api/inventory/exits/month/route.ts | `inventory.view`؛ القيمة `costs.view` | — | تقرير الشهر |
| GET /api/inventory/counts | api/inventory/counts/route.ts | `inventory.view` | — | StockCountsScreen |
| POST /api/inventory/counts | (نفسه) | `inventory.count` | StockCount + سطوره (يجمّد المخزن) | «افتح الورقة» |
| GET /api/inventory/counts/[id] | api/inventory/counts/[id]/route.ts | `inventory.view` (أعمى للعادّ) | — | SheetDialog |
| PATCH /api/inventory/counts/[id] | (نفسه) | `inventory.count` | عدّ السطور وتركيباتها | «احفظ العدّ» · «سلّم الجرد» |
| POST /api/inventory/counts/[id]/submit | …/[id]/submit/route.ts | `inventory.count` | تجميد المتوقَّع والفرق | «سلّم الجرد» |
| POST /api/inventory/counts/[id]/approve | …/[id]/approve/route.ts | `inventory.count_approve` (يد ثانية) | يطبّق الفروق على الرف والدفتر والتركيبات | «اعتمد الجرد» |
| POST /api/inventory/counts/[id]/void | …/[id]/void/route.ts | `inventory.count_approve` أو `inventory.count` (الفاتحة) | إلغاء الورقة | «ألغي الورقة» |
| GET /api/inventory/counts/statement | api/inventory/counts/statement/route.ts | `inventory.count_approve`؛ القيمة `costs.view` | — | «كشف عهدة الأمين» |
| GET /api/production | api/production/route.ts | `production.view` (الكلفة بلا `costs.view` — A-062) | — | ManufacturingScreen |
| POST /api/production | api/production/route.ts | `production.manage` | ProductionBatch + سطور الكلفة + دفتر `PRODUCTION` | «احفظ الدفعة وأضفها للمخزون» |
| PATCH /api/production/[id] | api/production/[id]/route.ts | `production.manage` | كلفة الدفعة (وتوائمها المقسومة) + تدقيق | BatchCostDialog |
| GET /api/reviews | api/reviews/route.ts | `storefront.view` (بالمتجر) | — | شاشة تقييمات المتجر (خارج منطقتي) |
| PATCH /api/reviews/[id] | api/reviews/[id]/route.ts | `storefront.manage` (بالشركة فقط — A-130) | نشر/إخفاء تقييم | شاشة تقييمات المتجر |
| PUT /api/reviews/mode | api/reviews/mode/route.ts | `storefront.manage` | وضع مصدر التقييمات | شاشة تقييمات المتجر |
| GET /api/growth/bench | api/growth/bench/route.ts | `growth.intelligence` | — | BenchScreen |
| POST /api/growth/bench | (نفسه) | `growth.intelligence` | قواعد/صرف التجريب + تدقيق | BenchTestPanel |
| GET /api/settings/authenticity-codes | api/settings/authenticity-codes/route.ts | `settings.view` | — | AuthenticityCodesCard · ProductVerifyEditor |
| POST · DELETE /api/settings/authenticity-codes | (نفسه) | `settings.edit` | AuthenticityCode | «إضافة» · «حذف» · «حوّل لـ QR» |
| GET /api/settings/authenticity-codes/qr | …/qr/route.ts | `settings.view` | — | QR / طباعة |
| GET /api/settings/product-verify-pages | api/settings/product-verify-pages/route.ts | `settings.view` | — | ProductBarcodesScreen |
| POST · PATCH · DELETE /api/settings/product-verify-pages | (نفسه) | `settings.edit` | ProductVerifyPage (+ الروابط القديمة) + تدقيق | ProductVerifyEditor |
| POST /api/settings/product-verify-pages/image | …/image/route.ts | `settings.edit` (محدود المعدّل) | ملف صورة | ProductVerifyEditor |
| GET /api/settings/product-verify-pages/qr | …/qr/route.ts | `settings.view` | — | ProductVerifyEditor |
| POST /api/public/verify-barcode/[id] | api/public/verify-barcode/[id]/route.ts | بلا دخول · CORS * · جسم ≤ 2000 بايت · 20/د لكل IP (إن عُرف) + 600/د لكل متجر | `scanCount` / `lastScanAt` للرمز | /verify/[id] |
| POST /api/public/verify-product/[publicId] | api/public/verify-product/[publicId]/route.ts | بلا دخول · الحدود نفسها لكل صفحة | `scanCount` / `lastScanAt` | /v/[slug] |
| GET /api/public/verify-product/[publicId]/media/[file] | …/media/[file]/route.ts | بلا دخول؛ فقط ملفات الصفحة الشغّالة | — | /v/[slug] (صور) |

لا باب في هذه القائمة وجدته بلا مستدعٍ من الواجهة. أبواب تكتب المخزون من خارج منطقتي (قرأت نقاط الاستدعاء فقط): التأكيد (`orders/[id]/confirmation`) · تعديل السطور (`orders/[id]`) · التسليم (`orders/[id]/shipping`) · التأجيل (`ops/shipments/hold`) · استلام المرتجع (`lib/return-receipt.ts`) · تبديل الطرد (`lib/parcel-swap.ts`) · التسليم الجزئي (`lib/partial-delivery.ts`) · إقفال الكشف (`lib/statement-close.ts`) · الشطب (`ops/tracking/write-off`).
