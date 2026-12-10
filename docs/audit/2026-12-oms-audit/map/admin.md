# admin — خريطة الشاشات والأبواب

المصدر: قراءة الكود (شاشة · بطاقة · route) + `admin/tmp/routes.txt` (مستخرج آلي، تحقّقت من صلاحياته يدوياً حيث ذُكر). الصلاحية بعمود «الصفحة» من `src/lib/route-registry.ts` (أي مفتاح من القائمة يكفي)، وصلاحية كل زر هي ما يطلبه الخادم فعلاً.
«سياق المتجر» = `requireContext()`: الشركة من الجلسة، والمتجر والبلد من كوكي `CONTEXT_COOKIE` (واحد للمتصفح كله — انظر A-123). «شركة» = `requireCompanyTenant()` (لا متجر).

## 1. الشاشات

### `/dashboard` — لوحة التحكم
- الملف: `src/app/(system)/(shell)/dashboard/page.tsx` → `src/components/screens/DashboardScreen.tsx` · الصفحة: `dashboard.view`
- رأس الصفحة: الوصف «ثلاث أرقام للمدة، اللي بدّو إياك هلق، ورسم الطلبات كل يوم»
  - مبدّل المدة (`DateRange`): «اليوم» · «أمس» · 7 أيام · 30 يوماً · هذا الشهر · مخصّص «من — إلى» → `GET /api/analytics?period=today|yesterday` أو `?startDate&endDate` (`reports.view`). «اليوم/أمس» يُقطعان بساعة الخادم (UTC)، والباقي يُحسب مفتاحه بتوقيت المتجر في المتصفح ثم يُقطع بساعة الخادم (A-114). يُحفظ الاختيار بـ`sessionStorage['reports.range']`.
  - زر «إدخال بالذكاء الاصطناعي» → يفتح `AiOrderModal` (`POST /api/orders/ai-intake` — منطقة مدقق الطلبات)
  - زر «طلب سريع» (يظهر لـ`orders.create`) → `CreateOrderModal` (`POST /api/orders` — منطقة مدقق الطلبات)
  - رابط «التفاصيل» → `/growth/performance` (يظهر لمن يفتحها)
- ثلاث بطاقات `KpiCard`: «صافي الربح» (يُرسم لـ`finance.view` فقط، والخادم يحجب المال بـ`projectAnalytics`) · «نسبة التأكيد» · «نسبة التوصيل» — كل واحدة مع مقارنة بالمدة السابقة وحكم صحّة. تحديث كل 30 ثانية (`useLiveRefresh everyMs: 30_000`) + عند العودة للنافذة. الجواب مخبّأ 60 ثانية بالخادم (`heavyOnce`).
- `WorkToday` («بدّو إياك هلق» + `MissionCard`) → `GET /api/me/work` كل 60 ثانية (خارج قائمتي — مدقق «شغلي»)؛ كل بطاقة رابط «افتح …» لمن يحقّ له.
- `DailyChart` (رسم الطلبات كل يوم: «انعمل» · «تأكّد» · «توصّل») → `GET /api/analytics/daily?from&to` (`reports.view`)، اليوم بتوقيت المتجر، كل 30 ثانية.
- الموبايل: نفس المحتوى بعمود واحد؛ الأزرار `min-h-11`.

### `/growth/performance` — لوحة الأداء (ما ليس مكتب الموظفات)
- `src/app/(system)/(shell)/growth/performance/page.tsx` → `PerformanceScreen.tsx` (1147 سطر) · الصفحة: `reports.view` (مطويّة تحت `/dashboard`)
- مبدّل المدة `DateRange` + «كل المدة» → كل الأبواب بـ`startDate/endDate` أو `period=all`
- تبويبات (`Tabs`): اللوحة · «eod» · «noanswer» · «scores» (لمن يرى السكور) · «landing» (لـ`landing_pages.view`) — التبويبات الثلاثة الأولى لمدققي التأكيد/الموظفين
- بطاقات اللوحة: «ربح كل منتج» (جدول: المنتج · الطلبات · مؤكد · نسبة التأكيد · موصَّل · نسبة التسليم · قيد التسليم · التسليم المتوقع · مرفوض على الهاتف · مرتجع من الباب · نسبة الإرجاع · إيراد الموصَّل · كلفة البضاعة · كلفة الشحن · صافي الربح · هامش الربح؛ ترتيب: الأكثر طلباً/ربحاً/توصيلاً/إرجاعاً) ← `GET /api/analytics/performance` (`reports.view`)
  - «أداء موظفي التأكيد» ← `GET /api/orders/confirmation/team` · «أداء المودريتورية» ← `GET /api/growth/attribution` (`reports.view`) · «أداء القنوات» ← `GET /api/settings/channels/performance` (`reports.view`) · «أداء شركات الشحن» ← `GET /api/orders/shipping/performance` (بلا مدة — يُرسل بلا `dateQuery`)
  - بطاقات صغيرة: «نسبة الإرجاع» · «لم يُحصَّل بعد» · «حالات الطلبات — كل التاريخ»
  - `LossPanel` (لـ`insights.view`): «قبل التأكيد» / «بعد الشحن» ← `GET /api/analytics/loss?period=` (`reports.view`؛ المال لـ`finance.view`)
- يعيد التحميل عند تغيّر المدة وعند العودة للنافذة؛ لا نموذج إدخال.

### `/growth/campaigns` — الحملات
- `…/growth/campaigns/page.tsx` → `CampaignsScreen.tsx` (951 سطر) · الصفحة: `campaigns.view`
- الوصف: «تكتب ما أنفقت، والباقي محسوب من طلباتك الفعلية.»
- شريط المدة (aria «المدة»): اليوم (الافتراضي) · أمس · 7 أيام · 30 يوماً · هذا الشهر · الشهر الماضي · كل الوقت + `DateRange` «من — إلى» → `GET /api/growth/campaigns?period=…|startDate&endDate` (`campaigns.view`)
- أرقام الرأس: «أُنفق» · «عاد» · «الفرق» (تلميح «قبل كلفة البضاعة والتوصيل») · «العائد على الإنفاق» · «طلبات · وصلت» — بعملة المتجر (`country.currencyCode`) — انظر A-110 و A-111
- أزرار الرأس: «اسحب الحملات» → `POST /api/growth/campaigns/import` (`campaigns.manage`) · «اسحب الإنفاق» → `POST /api/growth/campaigns/sync` (`campaigns.manage`) · «حملة جديدة» → نافذة الإنشاء
- بطاقات ذكية أعلى القائمة (لـ`insights.view`) + فلاتر + تحديد متعدّد: «حذف» جماعي → `POST /api/growth/campaigns/bulk` · «حذف المكرر» → `POST /api/growth/campaigns/duplicates` · سحب لترتيب → `POST /api/growth/campaigns/order` (كلها `campaigns.manage`)
- صف الحملة: «رابط الإعلان» (نسخ) · «اربط»/«تلقائي» (نافذة «اربط «…» بحملة في ميتا»: `GET /api/settings/ad-accounts/[id]` ثم `PATCH /api/growth/campaigns/[id]`؛ «فكّ الربط») · «تعديل» · «حذف» → `DELETE /api/growth/campaigns/[id]`
  - خانات الصف: «أُنفق · من ميتا|يدوي» · «عاد» · «الفرق» · «العائد» · «كلفة الطلب» · «كلفة الواصل» · طلبات/مؤكدة/وصلت/مرتجعة · «لم تكن تعمل في هذه المدة»
- نافذة الإنشاء/التعديل: «اسم الحملة» (نص، مطلوب) · «المنصّة» · «الحالة» (تعمل/متوقفة) · «الحساب الإعلاني» · «تذهب إلى» (صفحة هبوط، `GET /api/landing-pages`) · «المنتج» (`GET /api/products?pageSize=200`) · «تبدأ» · «تنتهي» (تاريخ؛ الخادم يرفض نهاية قبل البداية) · «ما أنفقته (عملة المتجر)» (رقم ≥ 0) · «ملاحظات» → «أنشئ الحملة» `POST /api/growth/campaigns` / «احفظ» `PATCH …/[id]` (`campaigns.manage`) · «إلغاء»
- الموبايل: شبكة الخانات 3 أعمدة بدل 6 (`grid-cols-3 sm:grid-cols-6`).

### `/growth/intelligence` — مركز الذكاء
- `…/growth/intelligence/page.tsx` → `IntelligenceScreen.tsx` + `components/growth/AskAi.tsx` · الصفحة: `growth.intelligence`
- تبويبات: «طوابير» · «خطر» · «استنزاف» · «أداء» ← `GET /api/growth/intelligence` (`growth.intelligence`، مخبّأ `heavyOnce`)
- `AskAi` (يظهر لـ`ai.use`): مصادر يختارها (SALES · PRODUCTS · TEAM · CUSTOMERS حسب صلاحياته، `GET /api/growth/intelligence/ask`) · مربّع «الصق برومبتك هنا، أو اسأل مباشرة…» · زر «حلّل» → `POST /api/growth/intelligence/ask` (`ai.use` + صلاحية كل مصدر؛ 10 أسئلة/دقيقة)

### `/assistant` — المساعد الذكي (خارج القائمة)
- `…/assistant/page.tsx` → `AssistantScreen.tsx` · الصفحة: `ai.use`
- بطاقة «ملخّص اليوم (التاريخ)» — «ملخّصٌ محسوبٌ من الطلبات الحقيقيّة وكلفة البضاعة — لا تقديرات.» ← `GET /api/ai/daily-summary` (`ai.use`؛ يُعطى لمن معه `finance.view` + كل البلدان، وغيره يقرأ السبب)
  - زر «أعد توليد الملخّص» → `POST /api/ai/daily-summary` (نفس الشرط؛ 3/دقيقة) — انظر A-113
  - أرقام: إجمالي الطلبات · الإيراد · صافي الربح (`<Money>` بعملة المتجر الحالي)
- المحادثة: «اسأل عن الإيراد، أو أكثر المنتجات ربحاً…» + «ابعت السؤال» → `POST /api/ai/chat` `{question, period:'all'}` (`ai.use`؛ 10/دقيقة)

### `/settings` — الإعدادات (الرئيسية)
- `…/settings/page.tsx` → `SettingsHomeScreen.tsx` · الصفحة: أي من `geo.view · settings.view · commission.view · whatsapp.manage · telegram.connect · apps.view`
- بطاقات روابط للشاشات الفرعية (تُرسم لمن يفتحها) · يقرأ `?connect=` بعد رجوع OAuth الحساب الإعلاني ويعرض نتيجته. لا إدخال.

### `/settings/geo` — البلدان والمتاجر
- `…/settings/geo/page.tsx` → `GeoSettingsScreen.tsx` (936) + `StoreIdentityCard` · `StorefrontSettings` · `WaybillPrintCard` · `geo/WarehousesCard` · الصفحة: `geo.view`
- «إخفاء/إظهار الشرح» (محلي) · «بلد جديد» → نموذج: «الاسم» · «الرمز (حرفان)» · العملة (`CurrencyPicker`) → `POST /api/geo/countries` (`geo.manage`)
- بطاقة البلد → «الإعدادات/إخفاء»:
  - العملة وعدد الكسور + «حفظ العملة» → `PATCH /api/geo/countries/[id]` (يُرفض 409 إذا على البلد طلبات)
  - «بداية الدوام» · «نهاية الدوام» (وقت؛ يُحفظ عند الخروج من الحقل؛ يُرفض إن لم تكن البداية قبل النهاية ويرجع الحقل)
  - «أيام العطلة» (سبعة أزرار، كل ضغطة `PATCH`)
  - «بادئة البلد (لمتجر ما إلو بادئة)» (نص، 1–6 أحرف/أرقام) · «المنطقة الزمنية» (نص IANA، يُتحقق بالخادم) — كلاهما يُحفظ عند الخروج من الحقل (A-122)
  - «السماح بالمخزون السالب (يُطبّق عند إنشاء الشحنة)» · «البلد مفعّل» (مفتاحان، `PATCH` فوري)
  - المحافظات: «اسم المحافظة» + «إضافة» → `POST /api/geo/countries/[id]/regions` · «حذف المحافظة …» → `DELETE …/regions/[regionId]` (`geo.manage`)
  - `WarehousesCard`: «مخزن جديد بـ…» + «إضافة» → `POST /api/geo/warehouses` · «تغيير الاسم» / «المخزن شغّال» → `PATCH /api/geo/warehouses/[id]` · «الأمناء» → «احفظ الأمناء» `PUT /api/geo/warehouses/[id]/keepers` (`geo.manage`)
- صف المتجر: «بادئة رقم الطلب» · «السعر المُعلن يشمل التوصيل» · «إيقاف مؤقت/تفعيل» → `PATCH /api/geo/stores/[id]` · «الهوية والواجهة» (يفتح `StoreIdentityCard`/`StorefrontSettings` — الواجهة لمدقق المتجر) · «حذف المتجر — لا شيء مُدخَل عليه» (يطلب كتابة الاسم) → `DELETE /api/geo/stores/[id]` (`geo.manage`)
- «متجر في …» → نموذج: «اسم المتجر» · «المعرّف» · النوع · «منصّة تجريب» → `POST /api/geo/stores`
- بطاقة البوليصة (`WaybillPrintCard`) → `/api/geo/stores/[id]/waybill*` (مدقق الشحن يغطي الطباعة)

### `/settings/channels` — قنوات الطلبات
- `…/settings/channels/page.tsx` → `ChannelsScreen.tsx` · الصفحة: `settings.view`
- «قناة جديدة» → «اسم القناة» + «المنصة» → «أضف القناة» `POST /api/settings/channels` (`settings.edit`) · «إلغاء»
- صف القناة: مفتاح التفعيل · «تعديل» → «الاسم» → «احفظ التعديل» `PATCH /api/settings/channels/[id]` · «ألغِ التعديل» · «حذف — لا طلبات عليها» `DELETE …/[id]` (`settings.edit`)
- القراءة `GET /api/settings/channels` تُعطى لمن معه `orders.create` أو `orders.view` أو `settings.view`

### `/settings/tracking` — بكسل الإعلانات
- `…/settings/tracking/page.tsx` → `TrackingPixelsSection` · `AdAccountsCard` · `CustomConversionsCard` · `PagesLinkCard` · الصفحة: `settings.view`
- البكسلات: «رقم بكسل …» + الاسم + «أين يعمل» + «على أي متجر يعمل» («كل متاجر بلد…»/«متجر واحد») + «الهدف عند الطلب» → «أضف» `POST /api/settings/tracking-pixels` · «تعطيل/تفعيل» · «تعديل الاسم» → `PATCH …/[id]` · «حذف» → `DELETE …/[id]` (كلها `settings.tracking`؛ الرمز لا يرجع أبداً — `PIXEL_PUBLIC_SELECT`)
- الحسابات الإعلانية: «المنصّة» · «طريقة إضافة الحساب» (ربط تلقائي / إدخال يدوي بالكامل) · معرّف الحساب + الرمز → «اربط الحساب» `POST /api/settings/ad-accounts` · «احفظ الحساب اليدوي» `POST …/manual` · «حوّله إلى يدوي» `PATCH …/[id]` · حذف `DELETE …/[id]` (`settings.manage`) · ربط OAuth: `GET …/oauth/[platform]/start` ثم `…/callback`
- التحويلات (CAPI): الرمز + «حفظ»/«اربط»/«فصل» → `PUT /api/settings/tracking-pixels/[id]/capi` · «أضف تحويلاً» → `POST /api/settings/conversions` · «أوقف/شغّل» `PATCH …/[id]` · «حذف» `DELETE …/[id]` (`settings.tracking`)
- «صفحات ذكي» (`PagesLinkCard`): «حفظ» · «أوقف/شغّل» → `PUT /api/settings/pages-link` (`apps.manage`)

### `/settings/ai` — الذكاء الاصطناعي والنصوص
- `…/settings/ai/page.tsx` → `AiSettingsScreen.tsx` (920) + `ai/AssistantsTable` · `ai/AiSpendCapCard` · `settings/MessageTemplatesCard` · الصفحة: `settings.view`
- أقسام (aria «أقسام الشاشة»): «المزوّد والمفتاح» · «المساعدون» · «النصوص والقوالب»
- المزوّد: اختيار المزوّد والنموذج · «اختبار الاتصال» `POST /api/settings/ai/test` (`settings.manage`) · حسابات النظام (مفتاح لكل مزوّد، عنوان الخادم المحلي، الخادم المتوافق) → «احفظ حسابات النظام» `PUT /api/settings/ai/system` · «اختبار خادمك» · «احذف المفتاح» (`settings.manage`؛ المفاتيح لا تُرسم بعد الحفظ)
- «السقف اليومي (رمز)» · «السقف الشهري (رمز)» (عدد صحيح 1…مليار أو فارغ) → «احفظ السقف» `PUT /api/settings/ai` `{spendCap}`
- المساعدون (`AssistantsTable`): لكل مساعد مزوّد + «نموذج …» → `PATCH /api/settings/ai` · «ما يقرؤه مركز الذكاء» (خانات اختيار)
- النصوص: لكل مهمّة مربّع نص + «أعد النص الأصلي» · «استرجع» (نسخة سابقة) → «احفظ الإعدادات والنصوص» `PUT /api/settings/ai` (`settings.manage`)
- القوالب (`MessageTemplatesCard`، لـ`settings.messages`): «اسم القالب» · «الموقف» · «القناة» · «اللغة» · «مفعّل» · «احذف القالب» · «قالب في «…»» → «احفظ القوالب» `PUT /api/settings/messages` (القائمة كلها)
- الشاشة تعيد القراءة عند كل عودة للنافذة (`useLiveRefresh(load)`) — A-112.

### `/settings/system` — إعدادات النظام
- `…/settings/system/page.tsx` → `SystemSettingsScreen.tsx` + `PostOrderOfferCard` · الصفحة: `settings.view`
- «بيانات الشركة»: «اسم الشركة» (2–120 حرفاً) → «احفظ» `PATCH /api/settings` (`settings.edit`)
- «العرض بعد الطلب»: مهلة العرض + التفعيل → «احفظ» `PUT /api/settings/post-order-offer` (`offers.rules`)

### `/admin/staff-rules` — قواعد الموظفين
- `…/admin/staff-rules/page.tsx` → `StaffRulesScreen.tsx` · الصفحة: `settings.view`
- «سكور الموظفين» (`PerformanceSettingsCard`): الأوزان مقفلة · «عتبة نسبة التسليم المقبولة» · «عتبة نسبة الإشكالات» … (أرقام 0–100) → «احفظ العتبات» `PUT /api/settings/performance` (`team.settings`)
- «قواعد الخصم» (`PenaltyRulesCard`): نموذج قاعدة + «أضف قاعدة» `POST /api/settings/penalty-rules` · مفتاح تشغيل/إيقاف `PATCH` (`penalties.rules`) — الموبايل: بطاقات بدل جدول (`useIsPhone`)

### `/admin/jobs` — المهام المجدولة
- `…/admin/jobs/page.tsx` → `JobsScreen.tsx` · الصفحة: `settings.view`
- جدول المهام (24) + «آخر التشغيلات» (المهمة · الحالة · البدء · عدد · التفصيل) ← `GET /api/admin/jobs` (`settings.view`) عند الفتح والعودة للنافذة
- «شغّلها كلَّها بالترتيب» → `POST /api/admin/jobs {job:'*'}` · «شغّلها الآن» → `POST {job}` · «أعد تفعيلها» → `POST {job, action:'unpark'}` (كلها `settings.jobs`؛ الأزرار تُرسم لـ`settings.jobs`). تشغيل ثانٍ لنفس المهمة يرجع 409 `ALREADY_RUNNING`.

### `/apps/store` و `/apps/installed`
- `AppStoreScreen.tsx` · `InstalledAppsScreen.tsx` + `apps/SystemTokensPanel.tsx` · الصفحة: `apps.view`
- المتجر: «سجّل تطبيقاً» (اسم التطبيق* · الرمز* · المطوّر · عنوان الويبهوك* · وصف → «سجّل» `POST /api/apps`) · «تثبيت» / «إيقاف» / «تفعيل» / «إزالة» → `POST /api/apps/installs` · «سرّ التوقيع — يُعرض مرة واحدة فقط» («انسخ السرّ» · «حفظته»)
- المثبتة: قائمة + سجل الإرسال ← `GET /api/apps` · مفاتيح النظام: «مفتاح جديد» → «اسم المفتاح» + الصلاحيات → «أنشئ المفتاح» `POST /api/settings/system-tokens` · «انسخ» · «أخفِه» · «أوقفه» `DELETE` (`apps.tokens`)
- `/api/apps/**` خارج قائمة أبوابي — لم أدقّقها.

### الجرس (الإشعارات) — `components/shell/NotificationsProvider.tsx`
- `GET /api/notifications` كل 60 ثانية (لا يسأل والتبويب مخفي، ولا فوق طلب معلّق) وعند العودة → القائمة (آخر 50) + `unreadCount` + `byRoute`
- «تعليم كمقروء» لإشعار → `PATCH {notificationId}` · «تعليم الكل كمقروء» → `PATCH {markAllRead:true}` — كلاهما لسطور الشخص نفسه بهذا المتجر أو بلا متجر

### مبدّل البلد/المتجر — `shell/Header.tsx` · `shell/EntryPicker.tsx` (`/entry?change=1`) · `shell/EditingStoreBar.tsx`
- رقعة المتجر بالرأس (اسم المتجر · البلد · العملة) تُرسم مرة على الخادم (`(shell)/layout.tsx:54`) → رابط «تبديل البلد أو المتجر»
- «اختر البلد» ثم «اختر المتجر» → `POST /api/context {countryId, storeId}` ثم `router.replace('/')` + `refresh` بهذا التبويب فقط
- «عم تعدّل: …» + قائمة «بدّل المتجر» (شاشات `/store/*`) → `POST /api/context` ثم `window.location.reload()`

## 2. جدول الأبواب

`METHOD path · الملف (تحت src/app/api) · الصلاحية · ماذا يكتب · من يناديه`

| الباب | الملف | الصلاحية | يكتب | المنادي |
|---|---|---|---|---|
| GET/PATCH `/api/settings` | settings/route.ts | شركة · `settings.view` / `settings.edit` | `company.name` | SystemSettingsScreen |
| GET/POST `/api/settings/ad-accounts` | settings/ad-accounts/route.ts | سياق · `settings.view` / `settings.manage` | `adAccount.upsert` (رمز مختوم) | AdAccountsCard |
| GET/PATCH/DELETE `/api/settings/ad-accounts/[id]` | …/[id]/route.ts | `settings.view` / `settings.manage` | adAccount · campaign.updateMany | AdAccountsCard · CampaignsScreen (GET) |
| POST `/api/settings/ad-accounts/manual` | …/manual/route.ts | `settings.manage` | adAccount.create | AdAccountsCard |
| GET `…/oauth/[platform]/start` · `…/callback` | …/oauth/… | `settings.manage` (state HMAC مربوط بالشركة والمتجر، 10 دقائق) | adAccount.upsert | AdAccountsCard → المنصّة |
| GET/PUT `/api/settings/agent-commission` | …/agent-commission | `settings.view` / `settings.manage` | Company.settings | AgentCommissionCard (مدقق المال) |
| GET/PUT/PATCH `/api/settings/ai` | settings/ai/route.ts | `settings.view` / `settings.manage` | Company.settings (ai) | AiSettingsScreen · AiSpendCapCard · AssistantsTable |
| GET/PUT `/api/settings/ai/system` | settings/ai/system | `settings.view` / `settings.manage` | system_settings (مفاتيح مختومة) | AiSettingsScreen |
| POST `/api/settings/ai/test` | settings/ai/test | شركة · `settings.manage` · حدّ نداءات | — | AiSettingsScreen |
| GET/POST/DELETE `/api/settings/authenticity-codes` (+`/qr`) | …/authenticity-codes | `settings.view` / `settings.edit` | authenticityCode | AuthenticityCodesCard |
| GET/PUT `/api/settings/call-before-decision` · `call-proof` · `game-numbers` · `intake-filter` · `leads-v2` · `queue-modes` · `queue-priority` · `winback-v2` | settings/<name>/route.ts | `confirmation.rules_view` / `+confirmation.rules_edit` (`requireRulesView/Edit`) | Company.settings | بطاقات `/confirmation/rules` |
| GET/PUT/POST `/api/settings/confirmation-rule` (+`/editors`) | …/confirmation-rule | `confirmation.rules_view/edit` | Company.settings (بنسخة) | ConfirmationRuleEditor |
| GET/POST `/api/settings/channels` · PATCH/DELETE `…/[id]` | settings/channels | شركة · قراءة: `orders.create`/`orders.view`/`settings.view` · كتابة: `settings.edit` | orderChannel | ChannelsScreen · نماذج الطلب |
| GET `/api/settings/channels/performance` | …/performance | `reports.view` · `heavyOnce` | — | PerformanceScreen |
| GET/POST `/api/settings/conversions` · PATCH/DELETE `…/[id]` | settings/conversions | شركة · `settings.view` / `settings.tracking` | customConversion | CustomConversionsCard |
| GET/PUT/DELETE `/api/settings/integrations` · POST `…/test` | settings/integrations | حسب المفتاح: `whatsapp.manage` / `telegram.connect` / … | system/integration settings | IntegrationFieldsCard (مدقق واتساب/تيليغرام) |
| GET/PUT `/api/settings/launch-flags` | …/launch-flags | `settings.view` / `settings.edit` | Company.settings.launchFlags | no UI caller |
| GET/PUT `/api/settings/messages` | …/messages | `settings.messages` | Company.settings (قوالب، القائمة كلها) | MessageTemplatesCard |
| GET/PUT `/api/settings/no-answer-rounds` · `no-answer-returns` | … | `settings.view` / `settings.manage` — PUT يرجع 409 «متقاعد» | — | بطاقات قواعد التأكيد |
| GET/PUT `/api/settings/pages-link` | …/pages-link | شركة · `apps.manage` | app · appInstall | PagesLinkCard |
| GET/POST/PATCH `/api/settings/penalty-rules` | …/penalty-rules | `settings.view` / `penalties.rules` | penaltyRule | PenaltyRulesCard |
| GET/PUT `/api/settings/per-line-settlement` | … | `settings.view` / `settings.manage` | Company.settings | PerLineSettlementCard (مدقق المال) |
| GET/PUT `/api/settings/performance` | …/performance | `settings.view` / `team.settings` | Company.settings | PerformanceSettingsCard |
| GET/PUT `/api/settings/post-order-offer` | … | `settings.view` / `offers.rules` | Company.settings | PostOrderOfferCard |
| `/api/settings/product-verify-pages` (+`/image` `/qr`) | … | `settings.view` / `settings.edit` | productVerifyPage | ProductVerifyEditor |
| GET/PUT `/api/settings/store-confirm` · `wrong-number-sources` | … | `settings.view` / `settings.manage` (المتجر من جسم الطلب) | إعدادات المتجر | StoreConfirmCard · WrongNumberSourcesCard |
| GET/POST/DELETE `/api/settings/system-tokens` | … | شركة · `apps.tokens` | systemToken | SystemTokensPanel |
| GET/POST `/api/settings/tracking-pixels` · PATCH/DELETE `…/[id]` · PUT `…/[id]/capi` | … | شركة · `settings.view` / `settings.tracking` | trackingPixel (رمز مختوم، يرجع التلميح فقط) | TrackingPixelsSection · CustomConversionsCard |
| GET/PUT `/api/settings/whatsapp-after-no-answer` · `whatsapp-countries` | … | `whatsapp.manage` أو `settings.manage` | Company.settings | مدقق واتساب |
| GET/POST `/api/geo/countries` · PATCH `…/[id]` | geo/countries | شركة · `geo.view` / `geo.manage` | country | GeoSettingsScreen · EntryPicker |
| GET/POST `…/countries/[id]/regions` · DELETE `…/[regionId]` | … | `geo.view` / `geo.manage` | region | GeoSettingsScreen |
| GET `/api/geo/regions` | geo/regions | سياق فقط | — | نماذج الطلب |
| GET/POST `/api/geo/stores` · PATCH/DELETE `…/[id]` · GET `…/usage` | geo/stores | `geo.view` / `geo.manage` | store · storePage | GeoSettingsScreen · StoreIdentityCard |
| POST/DELETE `…/stores/[id]/logo` · `favicon` | `brandImageRoute` (store-brand.ts) | (لم أقرأ `store-brand.ts`) | ملف + store | StoreBrandField |
| `…/stores/[id]/waybill` (+`/layout` `/logo` `/preview`) | … | `geo.view` / `geo.manage` | Company.settings | WaybillPrintCard |
| GET/POST `/api/geo/warehouses` · PATCH `…/[id]` · GET/PUT `…/[id]/keepers` | geo/warehouses | `geo.view` / `geo.manage` | warehouse · userWarehouseAccess | WarehousesCard |
| GET/POST `/api/stores/fonts` · PATCH/DELETE `…/[id]` | stores/fonts | `landing_pages.edit` | storeFont | محرّر المتجر (مدقق المتجر) |
| GET `/api/growth/attribution` | … | `reports.view` · `heavyOnce` | — | PerformanceScreen |
| GET/POST `/api/growth/bench` | … | `growth.intelligence` | Company.settings | BenchScreen |
| GET/POST `/api/growth/campaigns` · PATCH/DELETE `…/[id]` · POST `…/bulk` `…/duplicates` `…/order` `…/sync` `…/import` | growth/campaigns | `campaigns.view` / `campaigns.manage` | campaign · order.updateMany (دمج المكرر) | CampaignsScreen |
| GET `/api/growth/intelligence` | … | `growth.intelligence` · `heavyOnce` | — | IntelligenceScreen |
| GET/POST `/api/growth/intelligence/ask` | … | `ai.use` + صلاحية كل مصدر | — (يرسل للنموذج) | AskAi |
| GET `/api/growth/landing-analytics` | … | `reports.view` + `landing_pages.view` | — | PerformanceScreen (landing) |
| GET/PATCH `/api/growth/storefronts` · GET `/api/growth/stores` | … | `geo.manage` / `reports.view` / `storefront.view` | store | StoresScreen |
| GET `/api/analytics` | analytics/route.ts | `reports.view` · 30/دقيقة · `heavyOnce` | — | DashboardScreen |
| GET `/api/analytics/daily` | … | `reports.view` · `heavyOnce` | — | DailyChart |
| GET `/api/analytics/loss` | … | `reports.view` (المال `finance.view`) | — | LossPanel |
| GET `/api/analytics/performance` | … | `reports.view` | — | PerformanceScreen |
| GET `/api/reports/export` | reports/export | `reports.export` · 30/دقيقة · سقف 10000 صف و90 يوماً · تدقيق | — (CSV فيه اسم وهاتف الزبون) | أزرار التصدير |
| POST `/api/ai/chat` | ai/chat | `ai.use` · 10/دقيقة | — | AssistantScreen |
| GET/POST `/api/ai/daily-summary` | ai/daily-summary | `ai.use` + `finance.view` + كل البلدان · 3/دقيقة | aiDailySummary.upsert | AssistantScreen |
| POST `/api/ai/confirmation` · `picking` · `landing-build` · `landing-copy` · `landing-match` | ai/… | `requireAssistant(…)` · 10/دقيقة | — | شاشات أصحابها |
| GET/PATCH `/api/notifications` | notifications/route.ts | سياق (سطور الشخص نفسه) | notification.updateMany | NotificationsProvider |
| GET/POST `/api/admin/jobs` | admin/jobs | `settings.view` / `settings.jobs` | job_runs (عبر `runJob`) · تدقيق | JobsScreen |
| GET `/api/admin/pulse` | admin/pulse | `settings.jobs` | — | (لم أجد مناديـاً بالواجهة) |
| GET `/api/health` · `/health/live` · `/health/worker` | health/… | بلا جلسة — يرجع up/down فقط | — | Coolify / المراقبة |
| GET/POST `/api/context` | context/route.ts | شركة | الكوكي فقط | EntryPicker · EditingStoreBar · StoresScreen |
| GET `/api/media/[...key]` | media/[...key] | مستخدم نشط من نفس الشركة؛ المسار `companies/{companyId}/products/…` | — | صور المنتجات |
| GET/POST `/api/palette` · POST `/api/palette/today` | palette/… | سياق · 60/دقيقة · كل نتيجة بصلاحيتها (`ai.assist` للملخّص) | — | CommandPalette |
