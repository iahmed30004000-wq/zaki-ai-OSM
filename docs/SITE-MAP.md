# خريطة النظام — SITE-MAP

> مصدرها الكود نفسه: `src/lib/route-registry.ts` (`ALL_ROUTES`) · `rules-engine/registry.ts` · `settings-model.ts` · مسارات `src/app/api/settings/**`.
> `[new]` = جديد بهذا الـPR. `⚠️ no screen` = مفتاح بلا شاشة. الأرقام: `min..max` (افتراضي).
> المفاتيح = مفاتيح الصلاحيات. الشاشات اللي مش بالقائمة الجانبية مذكورة بقسم «شاشات بلا قائمة».

## ١. الشاشات (route-registry)

### التشغيل والطلبات
- `/dashboard` — لوحة التحكم، أرقام اليوم (dashboard.view)
- `/orders` — قائمة الطلبات والفلترة (orders.view)
- `/abandoned-carts` — السلال المتروكة وتحويلها (orders.view)
- `/customers` — العملاء وسجلهم (customers.view)
- `/growth/telegram/orders` — طلبات تلجرام الواردة (telegram.view)
- `/growth/whatsapp/inbox` — صندوق واتساب وبوت الطلبات (whatsapp.view)
- `/growth/landing-chats` — محادثات تأكيد صفحات الهبوط (whatsapp.view) — بتبيّن وبتردّ بس على محادثات المتجر اللي الموظفة واقفة فيه؛ المحادثة اللي ما إلها متجر بس إلها طلب بتنحسب على متجر الطلب، واللي ما إلها لا متجر ولا طلب بتبين بس لمين بيدخل كل المتاجر (المالك والمدير)، وباقي الناس بيشوفوا جملة وحدة فوق القائمة بعددها وكيف تنربط («اربط مفتاح صفحة الهبوط بمتجر من مفاتيح النظام»)؛ عدّاد «غير مقروء» والجرس على نفس الحد (F-12)

### مركز التأكيد
- `/confirmation/mine` — «شغلي»: طلبات الموظفة وزر «اسحبي التالي» (confirmation.work / pull) — ضغطة على طلب واحد بتقرا هالطلب بس (`GET /api/confirmation/mine?only=<id>`: البطاقة + مكان كل طلب بالتابات من الخادم) وبتتعدّل بمكانها؛ القراءة الكاملة بالفتح والتحديث والرجوع للتاب ولما يختلف توزيع الخادم عن اللي بالشاشة (F-48 / A-028)
- `/confirmation/queue` — الطلبات الجديدة بالطابور (confirmation.supervise)
- `/confirmation/distribution` — التوزيع وشريط الوضع RULES/MANUAL/AI (confirmation.supervise)
- `/confirmation/follow-up` — المتابعة وقاعدة استرجاع الملغى (confirmation.supervise)
- `/confirmation/winback-list` — قايمة الاسترجاع الشخصية للموظفة (confirmation.work)
- `/confirmation/rules` — محرر القواعد (confirmation.rules_view؛ تعديل: rules_edit؛ مفاتيح: mode_switch)

### العمليات والشحن
- `/ops/preparation` — التجهيز والتغليف (ops.prepare)
- `/ops/shipments/new` — إنشاء شحنة (ops.ship) · «أقرّ بالتنبيه وأتابع» بينمسح مع التحديد كل ما القائمة انقرت من جديد (F-19، 16/12): التنبيه اللي ظهر بالتحميل الجديد لازم ينقرا وينعلّم من جديد
- `/ops/batches` — دفعات الشحن (ops.batches) · «إغلاق الشحنة — سُلّمت للشركة» (F-19، 16/12، بلا migration) بيسأل عالجوال والمكتب سؤال واحد فيه عدد الطلبات على الكرت («على الدفعة N طلب — عدّهم قبل ما تسلّم»)، والضغطة بتبعت العدد (`expectedCount`): إذا الدفعة صار فيها عدد تاني (حدا ضاف شحنة لنفس الشركة) بترفض بالرقمين وما بينسلّم شي، والكرت بينقرا من جديد؛ ضغطة بلا عدد (سكربت أو تطبيق الجوال) متل قبل · شركة الشحن تبع الدفعة ما بتتغيّر من باب الدفعة (`BATCH_COURIER_NOT_HERE`) — «تحويل» من متابعة الطرود هو الطريق
- `/ops/tracking` — متابعة الطرود (ops.track) · فلتر «المنتج» (16/12): منتج أو أكتر من منتجات المتجر بالبحث بالاسم، بيطلّع الطلبات اللي المنتج راسها أو بأي سطر منها، مع باقي الفلاتر، ومحفوظ بالعنوان (`?products=id1,id2`) والعدّادات فوق بتلحقه؛ المنتجات من `/api/ops/tracking/products` (ops.track، اسم ورمز بلا سعر) · (F-19، 16/12) بعد «تراجع عن التسليم» الطرد بيرجع «مشحون» وقسم المرتجعات ما بيستلمو هيك (`NOT_A_RETURN`): نافذة «تراجع عن الإقفال» وسطرها «بعدها» بيسمّوا الخطوة بالنص — «سجّل «رفض / ملغى» بمتابعة الطرود أو استنّى كلمة الشركة» قبل الاستلام. وزر «استلم» الواحد بياخد قفل الطرد (`FOR NO KEY UPDATE`) متل «استلم المحدد»
- `/ops/returns` — المرتجعات واستلامها (ops.returns) · (F-19، 16/12، بلا migration) الاستلام بس لطرد بحالة من حالات القائمة (طلب إرجاع · مرتجع · فشل التوصيل · مسلَّم جزئياً) أو «مسلَّم» لسا ما تسوّى (D-14 «أ» لحد ما أحمد يجاوب)؛ غير هيك `NOT_A_RETURN` وما بينكتب شي · «استلام الكل» بيستلم بس اللي كان بالقائمة لحظة ما انقرت القائمة اللي عدّت منها (`countedAt` من جواب القائمة مع `?moment=1`)، واللي دخل بعدها بيضل بالقائمة وبينقال «دخل بعد العدّ: N» بسطر النتيجة (D-15 «أ»)؛ ضغطة بلا لحظة متل قبل · فلتر «المنتج» (16/12) نفسه تبع متابعة الشحن، بالعرضين، والتبويبات والأرقام بتلحقه، و«استلام الكل» بيختفي وفي منتج مختار (ما بيمشي على المنتجات)؛ المنتجات من `/api/ops/returns/products` (ops.returns) · عدّ طرد بصفر (ما وصل ولا قطعة) ما بيرجّع شي متاح: الطرد بيضل «مشحون، راجع لسا ما وصل» لحد ما يوصل (نفس الإيصال بينكمّل) أو ينشطب كخسارة من باب الشطب (`/api/ops/tracking/write-off`)؛ بدون شاشة أو خيار جديد (PR-5، `docs/ops/STOCK-BUCKETS.md`) · نافذة «استلام مرتجع» (16/12، بلا migration، **عرض بس — حساب المخزون ما تغيّر**): «استلمته بمخزن» بيفتح على **المخزن اللي طلع منو الطلب** لما يكون بالقائمة (السليم بيرجع عليه)، وإلا مخزن الشخص الوحيد · لكل منتج راجع «المتاح هلق · المحجوز · الإجمالي · المتاح بعد الاستلام» **للمخزن اللي بيستلم بس** (ولمتجر بلا مخازن رفّه الوحيد): المتاح = `free`، المحجوز = المؤكد اللي لا تسلّم ولا انلغى ومعه اللي مع شركة الشحن (`booked + withCourier + returning`)، الإجمالي = المتاح + المحجوز، و«المتاح بعد الاستلام» = المتاح + القطع «سليم» («تالف» ما بيزيد)؛ كلها من حقول دلاء المخزون نفسها (`lib/returns-desk-stock.ts` ← `stock-buckets.bucketsOf`) عبر الباب `GET /api/ops/returns/pieces?orderId=&warehouseId=` (ops.returns؛ السطور بقراءة وحدة بفتح النافذة `&stock=0`، والأرقام بـ`&stockOnly=1` أول ما ينعرف المخزن وكل ما يتغيّر، والقراءة القديمة بتنلغى، وبلا «راجع من طرد مستهلَك» `withoutOwedBack`؛ الأرقام بدها كمان «عرض المخزون» `inventory.view` وإلا النافذة بتقول «أرقام المخزون بدها صلاحية «عرض المخزون»»؛ مخزن ما انسمّى ومخزن الطلب موقوف أو مش واصلو ← السطور بلا أرقام، 403/404 بس لمخزن مسمّى) · **لون كل قطعة لأي منتج إله أكتر من لون فعّال**: اللون المسجّل مختار سلفاً، والقطعة اللي ما انسجّل لونها فاضية و«تأكيد الاستلام» مقفول لحد ما ينختار لونها؛ الأرقام للون المختار. **بلا المفتاح «تصحيح الألوان والمرتجع بالقطعة» اللون للأرقام بس**: ما بينبعت، والاستلام بالعدد متل قبل بالزبط، وسطر تحت الاختيار بيقول «اللون هون للأرقام بس — ليرجع المرتجع على لونه الحقيقي شغّل «تصحيح الألوان والمرتجع بالقطعة» للمنتج». مع المفتاح: متل قبل (القطع بتنبعت)، وترتيب سليم/تالف ما بيمشي بين المنتجات ← النافذة بتقول قبل الضغط إنو الاستلام رح ينرفض. «تأكيد الاستلام» مقفول لحد ما تنقرا السطور. منتج بلون واحد أو بلا ألوان: متل قبل. باقي الطرد (منتج بلا ألوان أو إضافة) بخانتين «سليم/تالف — باقي القطع»، والتالف ما بيتعدّى اللي ضل من السليم

### المنتجات والمخزون
- `/products` — المنتجات والعروض (products.view) — عمود «المخزون» وبطاقة «القطع في المستودع» = اللي فعلاً بالمبنى (متاح + محجوز)، وتحتها «مشحون» (مع شركة الشحن: من ضغطة «سُلّمت للشركة» لحد التسليم أو استلام المرتجع)؛ الرقم بيجي من `/api/products/stats` وبيطلع «—» إذا ما انقرأ (ما في رقم قديم بداله)
- `/products/[id]` — بطاقة المخزون: متاح · محجوز · مشحون (مع المندوب / راجع) · بالمستودع · الكل، ورأس الصفحة «متاح X من Y بالمستودع»؛ من `/api/products/[id]/stock` (`buckets`)، والحقول القديمة (`onHand` · `reserved` · `available`) بمعناها · بطاقة الألوان: «عالرف» (اللي بتعدّه الأمينة؛ المشحون ما بينمسح بالحفظ) · «محجوز» · «مشحون» (منها راجع) · «متاح» لكل تركيبة؛ من `/api/products/[id]/variants/stock` (قراءة بس، `products.view`)، وإذا ما انقرأ بتقفل خانات العدد وبتقول ليش (ما في رقم بالتخمين)؛ ولمتجر موزّع: لون فيه قطع طالعة بطلبات ما سمّت مخزن خانتو مقفولة بجملة والباب بيرفض حفظ عدّو (409) — العدّ من ورقة الجرد
- `/manufacturing` — تشغيلات الإنتاج (production.view) · الكلفة بمفتاح «عرض التكلفة والهامش» (costs.view، F-12 · A-062): اللي ما معه ما بيوصله من `/api/production` (القائمة والإنشاء وتعديل الكلفة) ولا رقم كلفة (`seesCost: false`)، والشاشة ما بترسم «الكلفة الكلية» ولا «كلفة الوحدة» ولا «عدّل الكلفة»، وعمود «درجة الكلفة» بيقول «—» وليش، وقراءة القائمة ما بتنبّه على كلفة ما بيشوفها؛ بدون خيار جديد — المفتاح نفسه تبع «أرصدة المخزون» و«المنتجات»
- `/inventory/balances` — أرصدة المخزون (inventory.view) — لمتجر موزّع على مخازن: بطاقة المتجر «بالمستودع · محجوز · مشحون · متاح» وكل مخزن بنفس الأربعة مع «منّو مغلّف بانتظار التسليم»؛ المتجر غير الموزّع بيضل «على الرف · محجوز · متاح» بنفس أرقامه
- `/inventory/movements` — حركات المخزون (inventory.view) — «حركات أقدم» بتجيب الصفحة اللي بعدها لحد بداية الدفتر (مؤشّر بالوقت والمعرّف)، و`?product=` بيفتح حركات منتج واحد (رابط «سجل حركات هذا المخزون» بصفحة المنتج) مع «كل الحركات» للرجوع
- `/inventory/transfers` — نقل البضاعة بين المستودعات (inventory.view)
- `/inventory/exits` — إخراج بضاعة (inventory.view)
- `/inventory/counts` — الجرد (inventory.view) — المتوقع على الرف = الدفعات ناقص اللي طلع عن الرف (طُبعت بوليصته أو انسلّم للشركة أو دفعته مسلّمة)؛ نفس القاعدة بالعدّ السريع وبطاقة الألوان

### المال
- `/finance/agents` — عهدة المندوبين (settlement.view / review)
- `/finance/collection` — التحصيل والكشوف (settlement.upload) · قائمة الكشوف بصفحات (25) وبحث برقم الكشف أو اسم الملف وفلتر الحالة والتاريخ، وعمود تاريخ (الاستيراد + فترة الملف) ورابط «افتح بالمطابقة»
- `/finance/matching` — مطابقة كشوف الشحن (settlement.review) · «ابحث برقم الكشف» فوق قائمة الكشف تلاقي كشفاً أقدم من آخر مئة، ويفتح الكشف اللي اسمه الرابط (`?statement=`) · البطاقات منفصلة (خط أثقل وتناوب لون السطح)، والسطر المبتوت بيصير سطر واحد (رقم الطلب · القرار · الرقم) بيفتح بلمسة، وإعادة التحميل بعد كل قرار بتبدّل الأسطر مكانها فما بيرجع للأول، وسهما «السطر المفتوح السابق/التالي» · «رفض عند الاستلام» و«تسليم جزئي» (بالقوة) بعمود «رفض / جزئي» ببطاقات «مطابق» و«فرق في المبلغ» و«مستبعدة — مرتجع أو مؤجل» (مش بـ«في الكشف وليس عندنا» ولا «طلبات لم يذكرها أي كشف»: ما فيهم طلب على هالكشف): دايماً على أي سطر فيه طلب، حتى لو الطلب مسلَّم أو مطابقة الكشف مغلقة أو السطر انجاوب (مفتاحا `settlement.review` و`ops.deliver`) — الرفض بيحوّل الطلب مرتجع ويكتب أجرة الشحن اللي بتعدّلها (بتبدأ من سطر الشركة السالب، وإلا من جدول أجور الشركة بـ«شركات الشحن») ويكتبها على سجل الطلب، والجزئي بيكتب القطع المستلمة والمبلغ بإيدك والباقي مرتجع؛ مجموع الكشف ما بينلمس ولا محفظة، وأجرة الرفض (خسارة الطلب) بتنحسب بالربح ضمن «الشحن»، والطلب اللي عليه مبلغ مسجَّل بيحتفظ فيه (والعمولة المستحقة عليه كمان — تصحيحهم بكشف تسوية)، واللي بيرفضوه بس: طلب ما انشحن، وطلب المستودع عدّ مرتجعه (بيتصحّح من «صلّح الطلب»)، وتغيير تسليم مسجَّل بدون مفتاح «التراجع عن التسليم»، وكل ضغطة بتنكتب بالسجل مين ومتى (`MATCHING_REFUSAL_FORCED` · `MATCHING_PARTIAL_FORCED` · `MATCHING_FORCE_REFUSED`) · طلب مرتجع وسطر الشركة بالسالب (أجرة المرتجع، مثل −3.00) يقبل «اعتُمد رقم الشركة»: الرقم بينكتب أجرة مرتجع على إيصال الطلب (نفس مسار أجرة المرتجع)، الطلب بيضل مرتجع، لا مبلغ محصَّل ولا حركة محفظة؛ السطر الموجب على مرتجع لسا مرفوض. · الشركة بتقول «جزئي» وطلبنا لسا بالطريق: زر «سجّل القطع واعتمد رقم الشركة» بالكرت — نفس نموذج «تسليم جزئي» (رقم لكل بند، الهدية داخلة) ورقم الشركة جنب رقم طلبنا حسب القطع، وسبب مكتوب؛ ضغطة وحدة بتسجّل القطع وبتعتمد رقم الشركة (محصَّل كما هو)، القطع الراجعة بتدخل المخزون من شاشة المرتجعات متل أي تسليم جزئي. · «صلّح الطلب» على مرتجع المستودع استلمه كامل والشركة بتقول جزء انسلّم: خطوة وحدة «صحّح الاستلام وسجّل التسليم الجزئي» (سبب مطلوب؛ المسلَّم بينزل من دفعات الاستلام بحركة عكسية والراجع بيضل؛ بيرفض لو انباع منه أو بالاستلام تالف/ناقص أو ألوان/قطعة بقطعة)
- `/finance/closing` — الإغلاق اليومي (finance.cashbox_view)
- `/finance/wallets` — المحافظ والحركات (finance.cashbox_view) — لبلد وضع فلوسه «شغّال» (`erp.money.mode:<البلد>` = ON) بتفتح «حركات المتجر»: حركات محافظ الإدارة العامة بقراءة من الخادم (بدون رصيد المحفظة) مع فلتر المحفظة، وإذا الإدارة العامة ما ردّت بتطلع آخر صفحة محفوظة مع «آخر تحديث …»؛ غير هيك بتبقى قائمة المحافظ متل ما هي [new] — تعديل المحفظة (الاسم · الإيقاف · الحذف · الشكل والصورة · العدّ الافتتاحي) بس لمحفظة المتجر اللي واقفة فيه، والمحفظة اللي ما إلها متجر بس لمين بيدخل كل المتاجر؛ القراءة واختيار المحفظة للتحويل ولصرف العمولة بيضلّوا لكل الشركة (F-12)
- `/finance/transfers` — التحويلات (finance.cashbox_view)
- `/finance/profit` — الأرباح (finance.view)
- `/finance/rules` — قواعد المال: تسوية السطور · الشركاء والنسب · أسعار الصرف (settings.view)
- `/settings/commission` — قواعد العمولات (commission.view) — انظر المحرر ٢-٨

### النمو والذكاء
- `/growth/performance` — لوحة الأداء (reports.view)
- `/growth/campaigns` — الحملات الإعلانية (campaigns.view)
- `/growth/intelligence` — مركز الذكاء (growth.intelligence)
- `/growth/bench` — منصّة التجريب (growth.intelligence)
- `/assistant` — المساعد الذكي (ai.use)

### المتجر والصفحات (يملكها وكيل آخر — خريطة فقط)
- `/store` — المتجر: الهوية والدومين والواجهة (storefront.view/manage)
- `/store/landing-pages` — قائمة صفحات الهبوط (landing_pages.view)

### الإعدادات والإدارة
- `/settings` — مدخل الإعدادات (بطاقات من `settings-home.ts`)
- `/settings/geo` — البلدان والمتاجر والمحافظات والمستودعات (geo.view)
- `/settings/couriers` — شركات الشحن وأجورها وحساباتها (settings.view)
- `/settings/channels` — قنوات الطلبات وأدائها (settings.view)
- `/settings/tracking` — بكسل وحسابات الإعلانات وتحويلات مخصصة وربط «ذكي» (settings.view)
- `/settings/links` — ربط واتساب/تلجرام وحقول التكامل (whatsapp.manage / telegram.connect) — فيها بطاقة «سكور التأكيد اليومي» (telegram.connect): مفتاح تشغيل (مطفي افتراضياً) · اسم مستخدم المستلم على تيليجرام · ساعة الإرسال (22:00) · المنطقة الزمنية (عمّان) · «اربط المستلم» · «ابعت تجربة»؛ رمز البوت الجديد بخانة «رمز بوت سكور التأكيد» (TELEGRAM_SCORE_BOT_TOKEN، مشفّر). المهمة `score-digest` كل 15 دقيقة بترسل مرة باليوم ملخص كل متجر (سحبت · أكّدت · ملغي · النسبة لكل بنت)، بنات المتجر بقسمو لحاله، بلا بيانات زبائن
- `/settings/ai` — الذكاء الاصطناعي والنصوص (settings.view)
- `/settings/system` — إعدادات النظام: اسم الشركة · العرض بعد الطلب · «تعديل السطور بيربط الطلب بالعرض الجديد» · «يوم التقارير بتوقيت المتجر» [new] (settings.view)
- `/settings/authenticity` — رموز الأصالة QR (settings.view) — القائمة بصفحات (100) وبحث على الخادم بالرمز أو الملاحظة و«اعرض المزيد»؛ العدّ بالعنوان من count مو من طول القائمة؛ اسم منتج الرمز بيجي معه
- `/settings/product-barcodes` — باركود المنتجات (settings.view) — بحث على الخادم (اسم/اسم إنجليزي/SKU) وصفحات (100) و«اعرض المزيد» — ما بينقطع عند 500
- `/apps/store` · `/apps/installed` — متجر التطبيقات والمثبّت منها وتوكناتها (apps.view) · بطاقة «تسليم ومرتجع المكاتب: مين بيسمع؟» (F-20) بالمثبّتة [new]
- `/admin/jobs` — المهام المجدولة (settings.view)
- `/admin/staff-rules` — قواعد الموظفين: سكور الأداء · قواعد الخصم (settings.view)
- `/admin/users` — الموظفون (users.view)
- `/admin/permissions` — مصفوفة الأدوار والصلاحيات (roles.view)
- `/admin/profile` — ملفي الشخصي والقائمة والمفاتيح (بلا صلاحية)

### الرقابة
- `/control/change-requests` — طلبات التعديل (control.change_requests)
- `/control/discount-alerts` — تنبيهات الخصم (control.discount_alerts)
- `/control/penalties` — خصومات الموظفين (penalties.view)
- `/control/audit` — سجل التدقيق (audit.view)
- `/control/app-errors` — أعطال التطبيق (audit.view)
- `/control/blacklist` — القائمة السوداء (control.blacklist)

### شاشات بلا قائمة (تفاصيل وملحقات)
- `/orders/[id]` · `/products/[id]` · `/abandoned-carts/[id]` · `/admin/users/[id]` — تفاصيل (نفس مفتاح أمها؛ المستخدم: وردية/أيام راحة/راتب)
- `/products/[id]` ← بطاقة «نقل قطع بين منتجين» [new] (`ProductMovePieces` + `MovePiecesDialog`، الباب `GET/POST /api/products/[id]/move-pieces`، PR-7): بتظهر وبتشتغل بس لمين عنده **المفتاحين معاً** `inventory.adjust` + `products.piece_correction` (واحد لحاله ما بيكفي، والباب بيرفض 403 `MOVE_FORBIDDEN` قبل أي قراءة). بتنقل القطع **المتاحة** بس (مش المحجوزة ولا اللي مع المندوب ولا الراجعة لسا ما وصلت) من منتج لمنتج تاني بنفس الخيارات، كل لون لمقابلو، وللمتجر الموزّع على مخازن من مخزن بعينو (مش مخزن موقوف بجرد ولا مش من وصول الشخص). بسبب مكتوب (3..300 حرف) و`Idempotency-Key`؛ «راجع النقلة» = تجربة كاملة بلا كتابة (`dryRun`)، وبعدها «انقل هلأ»، وبعدها «تراجع عن النقلة» (نفس الباب بالاتجاه المعاكس). الكلفة بتتبع القطع (الأقدم أول، أو دفعة `RET-` لطلب مرتجع المكتب استلمو إذا انكتب رقمو) وبتتقرّب مرة وحدة ويقول الباب الفرق؛ بيكتب سطرين `PRODUCT_MOVE_OUT` و`PRODUCT_MOVE_IN` بحركات المخزون (بنفس رقم النقلة) وبحركات الألوان للمتجر الموزّع، وأثر بالتدقيق `PRODUCT_PIECES_MOVED`. ما بيلمس طلب ولا سعر ولا عمولة، ولا بيشغّل وصلة الخليفة التلقائية (`SUCCESSOR_*`). المعاينة (`GET`) بلقطة قراءة فقط، والنقلة بتسأل المتاح مرة تانية بعد الكتابات (تسليم التزم بين قراءتين ← `STOCK_CHANGED` والمعاملة بترجع). المفتاحين شركة كاملة (مش بنطاق منتجات الشخص) — STK-35. حدود الباب: لحد 60 سطر والسطر لحد 100000 قطعة. بلا migration.
- `/store/landing-pages/[id]` · `…/[id]/editor` · `…/library` — تفاصيل ومحرر ومكتبة صفحات الهبوط (وكيل المتجر)
- دخول: `/login` `/register` `/forgot-password` `/reset-password` `/entry` `/pending` `/no-access` — بلا قائمة

## ٢. المحررات

### ٢-١ محرر القواعد `/confirmation/rules` — سجل المحرك (مصدر الحقيقة)
> المصدر: `src/lib/confirmation-center/rules-engine/registry.ts` — التصدير `WIRED_PROOFS` (مفاتيحه `kind:key`)
> والقوائم `FIELDS` `BUCKETS` `OPERATORS` `SORT_PIECES` `ACTIONS` `EVENTS`؛ حقل المعرّف `key`، والحالة `status` (`WIRED`|`PLANNED`).
> المحرر بيعرض `wiredOnly(...)` فقط. كل معرّف WIRED تحت بسطر لحاله.

### السلال (BUCKETS)
- `NEW` — الجديد
- `DEFERRED_DUE` — المؤجّل اللي إجا وقته
- `NO_ANSWER_DUE` — لا رد اللي إجا وقته
- `WINBACK_NEW` — استرجاع جديد
- `WINBACK_OLD` — استرجاع قديم
- `RETURNS` — المرتجع
- ISSUES «المشاكل» — PLANNED (مخفية، بلا عدّادات)

### المعاملات (OPERATORS)
- `is` — هو
- `isNot` — مش
- `in` — من بين
- `notIn` — مش من بين
- `gt` — أكبر من
- `gte` — أكبر أو يساوي
- `lt` — أقل من
- `lte` — أقل أو يساوي
- `between` — بين
- `olderThan` — أقدم من
- `newerThan` — أحدث من

### قطع الترتيب (SORT_PIECES)
- `SOURCE_RANK` — ترتيب المصادر
- `OLDEST` — الأقدم أول
- `NEWEST` — الأحدث أول
- `TIME_WINDOW` — طلبات وقت معيّن (متل طلبات الليل)
- `FRESH_UNDER` — الطازج أول
- `LATE_RETRY_SHARE` — حصة الإعادات المتأخرة
- `PROMISED_TIME` — الموعد الموعود
- `VALUE_RANGE_FIRST` — نطاق القيمة أول

### الأحداث (EVENTS)
- `NEW_EMPTY` — لما يفضى الجديد
- `AGENT_DONE_QUOTA` — لما بنت تخلّص حصتها
- `QUEUE_OVER` — لما الطابور يزيد عن
- `SHIFT_START` — أول الدوام
- `SHIFT_END` — آخر الدوام
- `PEER_DONE_QUOTA` — لما وحدة من الزميلات المحدّدات تخلّص حصتها

### الأفعال (ACTIONS) — المزج: يستبدل REPLACE · يضيف ADD · يقيّد RESTRICT · يرتّب ORDER
- `PULL` — تسحب من (buckets حتى 7 + stack) · كل المزجات · زناد PULL
- `QUOTA` — حصة: bucket · per=`RUN|HOUR|DAY|AGENT|IN_HAND|EVERY` · limit 0..10000 · everyMinutes 1..10080 · REPLACE/ADD/RESTRICT
- `CYCLE` — دورة مسارات: slots 1..8 (اسم · سلة · take 1..100 · شرط طلب فقط) · REPLACE
- `TWINS` — «توأم الطلب يلحق السحب» on bool (بلا قاعدة = شغّال) · REPLACE
- `FEED` — تغذية سلة الاسترجاع: bucket=WINBACK_NEW|WINBACK_OLD|RETURNS · lanes من `LIST|RETURNED|POOL` حتى 3 · REPLACE
- `LIST_POLICY` — expireDays 1..90 (3) · idleShifts 1..14 (1) · ADD · زناد PERIODIC
- `DUPLICATE` — قرار المكرر verdict من 7: `KEEP_BEST_CANCEL_REST` `KEEP_OLDEST` `KEEP_ONE_CLEAR_VARIANT` `CANCEL_NEW` `CANCEL_CONTAINED` `ASK_RAISE_QTY` `KEEP_NEW` · INTAKE
- `DUPLICATE_WINDOW` — hours 1..168 (بلا قاعدة = نفس يوم المتجر) · INTAKE · ADD
- `POSTPONE` — تأجيل السحب: bucket · minutes 1..10080 · REPLACE
- `ALERT` — نبّه: textAr حتى 200 · toSupervisors bool · INTAKE/PERIODIC · ADD
- `NOTIFY` — تنبيه جرس: textAr حتى 200 · ADD (سقف يومي `notifyDailyCap` 1..50 (5))
- `SWITCH_RULE` — شغّل/طفّي قاعدة: ruleId · on · REPLACE
- `SWITCH_PLAN` — بدّل الخطة: planId · REPLACE
- الزنادات (`trigger`): `PULL` (لما تضغط اسحب) · `INTAKE` (لما يدخل طلب) · `PERIODIC` (كل 5..10080 دقيقة)
- أبواب الدخول للمكرر (`intake.door`): `PUBLIC_ORDER` `MANUAL_FORM` `AI_INTAKE` `API_V1` `TELEGRAM` `ABANDONED_CART` `FILE_IMPORT`
- حدود الوثيقة (`ENGINE_LIMITS`): قواعد 200 · خطط 50 · تعيينات 500 · أفعال/قاعدة 10 · تجارب 50 · اسم 80 حرف · تجربة 2..28 يوم
- الجدولة (`Schedule`): `ONCE` · `RECURRING` (أيام+نافذة) · `RANGE` · `RELATIVE` (يوم/أسبوع) · نهاية `AT|DURATION|COUNT|UNTIL|MANUAL`
- حقول الشرط ما قبل التفعيل (PLANNED، مش بالمحرر): ISSUES (كل عدّاداتها) و`agent.pulledSince` · `team/peer.doneToday` · `bucket.*` لسلال الاسترجاع/المرتجع

### حقول الشروط (FIELDS — كلها WIRED ما عدا ISSUES)
**طلب داخل (INTAKE)**
- `intake.door` — الباب اللي دخل منه الطلب (enum)
- `intake.twin.stage` — وين وصل الطلب السابق (enum)
- `intake.twin.inHand` — الطلب السابق عند موظفة (enum)
- `intake.twin.quantity` — الكمية مقابل السابق (enum)
- `intake.twin.variant` — الخيار (المقاس/اللون) (enum)
- `intake.twin.offer` — العرض مقابل السابق (enum)
- `intake.twin.lines` — المنتجات مقابل السابق (enum)
- `intake.twin.identity` — الاسم والعنوان (enum)
- `intake.twin.count` — عدد الطلبات السابقة المشابهة (number)
**الطلب**
- `order.bucket` — السلة (enum)
- `order.status` — حالة التأكيد (enum)
- `order.age` — عمر الطلب بالدقائق (minutes)
- `order.source` — المصدر (text)
- `order.channelKind` — نوع القناة (enum)
- `order.product` — المنتج (id)
- `order.offer` — العرض (id)
- `order.cancelReason` — سبب الإلغاء (enum)
- `order.region` — المحافظة / المنطقة (id)
- `order.value` — قيمة الطلب (بعملة الطلب نفسه) (decimal)
- `order.attempts` — عدد المحاولات (number)
- `order.lastOutcome` — آخر نتيجة (enum)
- `order.isFresh` — طلب طازج (bool)
- `order.promisedIn` — الموعد الموعود (دقائق من هلق) (minutes)
- `order.sinceLastCall` — دقائق من آخر اتصال (minutes)
- `order.sinceCancel` — دقائق من الإلغاء (minutes)
- `order.createdOn` — يوم إنشاء الطلب (date)
- `order.currency` — عملة الطلب (text)
- `order.postponements` — عدد مرات التأجيل (number)
- `order.lastCallSeconds` — مدة آخر مكالمة (ثواني) (number)
**الموظفة**
- `agent.role` — دور الموظفة (id)
- `agent.inShift` — ضمن جدول دوامها هلق (مش تسجيل الدخول) (bool)
- `agent.inHand` — طلبات بإيدها (number)
- `agent.doneToday.NEW` — سحبت اليوم من الجديد (number)
- `agent.doneToday.DEFERRED_DUE` — سحبت اليوم من المؤجّل اللي إجا وقته (number)
- `agent.doneToday.NO_ANSWER_DUE` — سحبت اليوم من لا رد اللي إجا وقته (number)
- `agent.doneToday.WINBACK_NEW` — سحبت اليوم من استرجاع جديد (number)
- `agent.doneToday.WINBACK_OLD` — سحبت اليوم من استرجاع قديم (number)
- `agent.doneToday.RETURNS` — سحبت اليوم من المرتجع (number)
- `agent.pulledSince.NEW` — طلبات سحبتها منذ آخر سحبة من الجديد (number)
- `agent.pulledSince.DEFERRED_DUE` — طلبات سحبتها منذ آخر سحبة من المؤجّل اللي إجا وقته (number)
- `agent.pulledSince.NO_ANSWER_DUE` — طلبات سحبتها منذ آخر سحبة من لا رد اللي إجا وقته (number)
- `agent.checkedIn` — سجّلت دخول اليوم (bool)
- `agent.checkedOut` — سجّلت خروج اليوم (bool)
- `agent.minutesSinceCheckIn` — دقائق من أول تسجيل دخول إلها اليوم (minutes)
- `agent.minutesSinceShiftStart` — دقائق من بداية دوامها (minutes)
- `agent.forcedHoursNow` — ساعة إجبارية شغّالة هلق (bool)
- `agent.list.open` — طلبات مفتوحة بقايمة الاسترجاع إلها (number)
- `agent.list.untouched` — طلبات ما انلمست بقايمة الاسترجاع إلها (number)
- `agent.list.ageMinutes` — دقائق من أقدم تسليم بقايمة الاسترجاع إلها (minutes)
- `agent.quotaLeft.NEW` — الباقي من حصتها بـالجديد (number)
- `agent.quotaLeft.DEFERRED_DUE` — الباقي من حصتها بـالمؤجّل اللي إجا وقته (number)
- `agent.quotaLeft.NO_ANSWER_DUE` — الباقي من حصتها بـلا رد اللي إجا وقته (number)
- `agent.quotaLeft.WINBACK_NEW` — الباقي من حصتها بـاسترجاع جديد (number)
- `agent.quotaLeft.WINBACK_OLD` — الباقي من حصتها بـاسترجاع قديم (number)
- `agent.quotaLeft.RETURNS` — الباقي من حصتها بـالمرتجع (number)
**الطابور**
- `queue.count.NEW` — عدد الجديد بالطابور (number)
- `queue.count.DEFERRED_DUE` — عدد المؤجّل اللي إجا وقته بالطابور (number)
- `queue.count.NO_ANSWER_DUE` — عدد لا رد اللي إجا وقته بالطابور (number)
- `queue.count.WINBACK_NEW` — عدد استرجاع جديد بالطابور (number)
- `queue.count.WINBACK_OLD` — عدد استرجاع قديم بالطابور (number)
- `queue.count.RETURNS` — عدد المرتجع بالطابور (number)
- `queue.oldest.NEW` — عمر أقدم طلب بـالجديد (دقائق) (minutes)
- `queue.oldest.DEFERRED_DUE` — عمر أقدم طلب بـالمؤجّل اللي إجا وقته (دقائق) (minutes)
- `queue.oldest.NO_ANSWER_DUE` — عمر أقدم طلب بـلا رد اللي إجا وقته (دقائق) (minutes)
- `queue.oldest.WINBACK_NEW` — عمر أقدم طلب بـاسترجاع جديد (دقائق) (minutes)
- `queue.oldest.WINBACK_OLD` — عمر أقدم طلب بـاسترجاع قديم (دقائق) (minutes)
- `queue.oldest.RETURNS` — عمر أقدم طلب بـالمرتجع (دقائق) (minutes)
**السلة**
- `bucket.NEW.freshCount` — عدد الطازج بـالجديد (number)
- `bucket.DEFERRED_DUE.freshCount` — عدد الطازج بـالمؤجّل اللي إجا وقته (number)
- `bucket.NO_ANSWER_DUE.freshCount` — عدد الطازج بـلا رد اللي إجا وقته (number)
- `bucket.NEW.newestAgeMinutes` — عمر أحدث طلب بـالجديد (دقائق) (minutes)
- `bucket.DEFERRED_DUE.newestAgeMinutes` — عمر أحدث طلب بـالمؤجّل اللي إجا وقته (دقائق) (minutes)
- `bucket.NO_ANSWER_DUE.newestAgeMinutes` — عمر أحدث طلب بـلا رد اللي إجا وقته (دقائق) (minutes)
**الوقت**
- `time.hour` — الساعة (number)
- `time.weekday` — يوم الأسبوع (weekday)
- `time.date` — التاريخ (date)
**الفريق**
- `team.doneToday.NEW` — سحب الفريق اليوم من الجديد (number)
- `team.doneToday.DEFERRED_DUE` — سحب الفريق اليوم من المؤجّل اللي إجا وقته (number)
- `team.doneToday.NO_ANSWER_DUE` — سحب الفريق اليوم من لا رد اللي إجا وقته (number)
- `team.inHand` — الطلبات اللي بإيد الفريق هلق (number)
**الزميلات المحدّدات (`of` بالشرط)**
- `peer.doneToday.NEW` — سحب الزميلات المحدّدات اليوم من الجديد (number)
- `peer.doneToday.DEFERRED_DUE` — سحب الزميلات المحدّدات اليوم من المؤجّل اللي إجا وقته (number)
- `peer.doneToday.NO_ANSWER_DUE` — سحب الزميلات المحدّدات اليوم من لا رد اللي إجا وقته (number)
- `peer.inHand` — الطلبات اللي بإيد الزميلات المحدّدات هلق (number)

### ٢-٢ إعدادات المركز لكل متجر `/confirmation/rules` (`settings-model.ts` · `CENTER_RANGES`)
- الوضع `mode`: `RULES` (افتراضي: زر اسحبي) · `MANUAL` · `AI` — يتبدّل من `/confirmation/distribution` (mode_switch)
- `manualSubMode`: `SUPERVISOR_ASSIGNS` (افتراضي) | `AGENTS_PICK`
- ترتيب السحب `pullOrder`: `NEW` · `DEFERRED_DUE` · `NO_ANSWER_DUE` · `WINBACK`؛ «الجديد» مقفول أول؛ null = ترتيب اليوم
- خطة «لا رد» `noAnswerPlan`: minGapMinutes 0..720 · محاولات بعد الأولى 1..6 (يعني 2..7) · day 1..7
  - when: `HANDLER_HOUR` (ساعة لا رد) | `AFTER` دقائق 10..720 | `AT` HH:mm؛ who: `SAME` `NEXT` `SECOND_NEXT` `ANY`
  - null = جدول «أرقام القاعدة» (أدناه)
- الساعات الإجبارية `forced.noAnswer` / `forced.winback`: start HH:mm · slotMinutes 15..480 · agentsAtOnce 1..10 · newInterrupts bool؛ null = بلا
- المؤجلة `deferred.returnLeadDays`: `0|1|2` (يوم الموعد · قبله بيوم · بيومين؛ افتراضي ثابت `POSTPONE_LEAD_DAYS`)
- المشاكل `issues.noAnswerToCadence`: bool — ⚠️ مخزّن ومعروض لكن غير مفعّل (لا يقرأه السحب)
- تدفّق الموظفات `agentFlow`: `OLD` (افتراضي) | `NEW` — بطاقة `AgentFlowCard` (`/api/settings/confirmation-center/agent-flow`، mode_switch)
- أرقام القاعدة `numbers` (`CONFIRMATION_RULE_RANGES`، افتراضي بين قوسين):
  - steps 1..6 · after دقائق 10..720 · floorHours 1..24 · minDays 1..3 (2) · proofSeconds 15..90 (30)
  - hand حد اليد 1..10 (3) · idleMinutes 10..60 (20) · freshMinutes 5..720 (120) · postponeMax 1..5 (2)
  - morning (11:00) · evening (19:30)؛ الخطوات الافتراضية: بعد 30د · بعد 2س · صبح مش قبل 8س · مسا مش قبل 3س
- أرقام اللعبة (`GameNumbersCard`، `game-numbers.ts`): claimWithoutAttempt 1..200 (40) · claimTotal 10..2000 (500) · autoReleaseMinutes 10..600 (90) · pullPerHour 10..80 (40)
  - aiFactsDays 7..60 (14) · aiSuggestMax 1..8 (4) · aiApplyMax 1..200 (40) · queuePageSize 5..100 (25) · changeRequestSlaMinutes 10..1440 (120) · twinConfirmWindowHours 1..720 (72)
  - إنذارات: healthBacklogAlert 1..5000 (150) · healthOldestDueHours 1..720 (24) · healthCoverageMinutes 5..240 (20) · healthUnclaimedMinutes 5..480 (30) · notifyDailyCap 1..50 (5)
- أولوية الطابور `QueuePriorityCard` (مفتاح on/off): حصة المتأخر 0.25..0.5 (0.37) · طازج + تقادم
- وضعا الوقت `QueueModesCard`: nightFrom/nightTo/peakFrom/peakTo ساعات صحيحة 0..24، البداية قبل النهاية، بلا تداخل
- إثبات المكالمة `CallProofCard` (مفتاح) · مكالمة قبل القرار `CallBeforeDecisionCard` (مفتاح)
- أدوات (كل واحدة مفتاح + `rules_edit`): فلتر الاستقبال `IntakeFilterCard` · ليدز الصفحات `LeadsV2Card` · الاسترجاع اليومي `WinbackV2Card`
- `WrongNumberSourcesCard` — مصادر «رقم خاطئ» اللي بترجع لصاحبها (settings.manage) · `StoreConfirmCard` — الحقول المطلوبة قبل التأكيد
- `RulesEditorSwitchCard` — مفتاح «المحرر الجديد (تجريبي)» (`{editor}`، mode_switch)؛ `?classic=1` = الصفحة القديمة
- أقسام المحرر الجديد (`shell/slots.ts`): ابدأ بسرعة · قواعد المكرر · الملخّص/اليوم/افحص موظفة · جرّب على أمس · الأداء · التحليل · النسخ السابقة · المكتبة · بنّاء القاعدة · شريط الحفظ
  - بسيط/احترافي (`simple/` `pro/`)؛ تحت 768px افتراضي «بسيط» وإقليم واحد مفتوح (`PhoneRegions`)
  - مساعد: «اقترح عليّ» (rules_edit + ai.assist، 3/دقيقة، حتى 4 اقتراحات) · القواعد الجاهزة `POST …/rules-engine/defaults`

### ٢-٣ الاسترجاع والمرتجعات (قسم «الاسترجاع» + `winback/WinbackBucketControls`)
- قواعد المتجر `winback`: `afterDays` **0..90** [0 = نفس اليوم — new] · `returnsAfterDays` 0..90 (اختياري، سلة المرتجع) [0 new]
- أسباب الإلغاء `reasons[]`: code + `pricing` (`DISCOUNT`|`NORMAL`)؛ خصومات `discounts[]` حتى 500: لكل عرض `PERCENT` (>0..100) أو `AMOUNT` (>0..1,000,000)
- قاعدة الشركة (`WINBACK_BOUNDS`): coolingDays 1..90 · lookbackDays 30..365 · maxDiscountShare 0..0.5
- مفاتيح المتجر (كلها `…/rules-engine/switch`، mode_switch، افتراضي OFF إلا المكتب):
  - `winbackDesk` «الاسترجاع بنفس الكرت» (افتراضي ON) · `winbackPull` «لما الجديد يفضى ينزل استرجاع»
  - `winbackRules` قواعد الاسترجاع الجديدة (بيرفض التشغيل بلا قواعد محفوظة) · `winbackPool` المخزن المشترك بلا قوايم (بيحتاج winbackRules)
  - `winbackPause` وقّف لما الجديد المستني فوق `newWaiting` 1..500
  - `winbackRelease` نزول المتراكم: `time` HH:mm · `max` 1..500 يومياً (دفعات 200/ربع ساعة) · `order` `OLDEST` (افتراضي) | `NEWEST` [new]
- سياسة القوايم (`LIST_POLICY`): انتهاء 1..90 يوم (3) · وردية خاملة 1..14 (1)
- التغذية `FEED`: القايمة/اللي رجع/البنك بالترتيب (القاطع = قاعدة FEED بشرط `agent.list.*`)
- شاشات الاسترجاع: `/confirmation/winback-list` (الموظفة) · `/confirmation/follow-up` (المشرف: وزّع، قاعدة الملغى)

### ٢-٤ بداية الدوام تلقائياً (الحضور) [new]
- مفتاح `autoCheckIn.enabled` لكل متجر، **افتراضي ON** — `AutoCheckInCard` أعلى `/confirmation/rules`
- الباب: `GET/PUT /api/settings/confirmation-center/auto-check-in` `{enabled}` (rules_view + mode_switch، 30/دقيقة، audit)
- الأثر: أول قراءة لحضور موظفة بالمكتب (`confirmation.pull`، مش الإدارة) بتكتب `CHECK_IN` `source: 'AUTO'` (`/api/attendance/mark` — `attendance-auto.ts`)
- الزر اليدوي «استلمت/سلّمت» (`POST /api/attendance/mark` `{kind: CHECK_IN|CHECK_OUT, note}`) باقي

### ٢-٥ الدوام والورديات
- موظفة (`/admin/users/[id]`، `UserShift`، users.edit): `shiftStart` HH:mm · `shiftEnd` HH:mm · `restDays` أرقام 0..6 (0=أحد؛ null = عطلة البلد)
- بلد (`/settings/geo`، geo.manage): `workHoursStart` (09:00) · `workHoursEnd` (17:00) · `weekendDays` [5] · `timezone`؛ الخطأ بـ`workHoursError`
- ساعات الدوام ما بتتغيّر من محرر القواعد (بتنقال لصفحة الموظفة وإعدادات البلد)

### ٢-٦ المكرر `/confirmation/rules` ← «قواعد المكرر» (`simple/duplicates`)
- النافذة `DUPLICATE_WINDOW`: ساعات 1..168 (بلا = نفس يوم المتجر) — قاعدة وحدة `dup-window`، بتتطفّى لما تتفضّى
- القرار `DUPLICATE`: أحد 7 قرارات (فوق) · الوضع بشروط `intake.twin.*` (انظر الحقول) وبـ`intake.door`
- التنبيه `ALERT`: دايماً لمشرفي التأكيد (`toSupervisors`)، نص حتى 200
- الإلغاء الفعلي بعد الشروط (P7a): فقط لطلب مفتوح مش بإيد موظفة · استيراد الملف تنبيه فقط
- «زبون جملة»: مفتاح على بطاقة العميل `PUT /api/customers/[id]/duplicates-exempt` `{exempt}` (rules_edit)
- «جرّب على أمس»: يعدّ فقط ولا يكتب

### ٢-٧ إعدادات الذكاء `/settings/ai` (settings.view / manage)
- المزوّد `provider`: `OPENROUTER` `OPENAI` `ANTHROPIC` `LOCAL` `OPENAI_COMPATIBLE` · `model` حتى 120 · `apiKey` 8..400 (write-only)
- مفتاح لكل مزوّد · `prompts` لكل وظيفة حتى 4000 حرف · `intelligenceScopes` حتى 20
- `spendCap`: dailyTokens / monthlyTokens 1..1,000,000,000 (null = بلا سقف)
- المساعدون: `landing_copy` `order_intake` `confirmation` `picking` `distribution` `rules` `intelligence` — لكل واحد مزوّد ونموذج
- النظام (`/api/settings/ai/system`): حسابات المزوّد على مستوى التثبيت وعنوان النموذج المحلي · قوالب الرسائل `MessageTemplatesCard`
- قاعدة: بيانات الزبون لنموذج محلي فقط (`localOnly`) إلا استثناءات `AGENTS.md`

### ٢-٨ العمولات `/settings/commission` (commission.view)
- قاعدة (`POST`، تاريخ سريان `effectiveFrom`؛ لا تعديل — إنهاء `PATCH` بـ`effectiveTo`): name 2..80 · دور أو موظف · `type` `PERCENT|FIXED|PER_ORDER` · value 0..1,000,000
- `metric`: `ORDER_DELIVERED` `CONFIRMED_COUNT` `SOURCED_COUNT` `DELIVERY_RATE` `CROSS_SELL_UNITS` `UPSELL_UNITS` `MULTI_UNIT_ORDERS` · `period`: `PER_ORDER` `DAILY` `WEEKLY` `MONTHLY` `EVERY_N_DAYS`
- «كل N يوم» (ج٢): `periodDays` 2..366 (مقترح 14) · `periodAnchor` يوم بداية أول فترة بتقويم المتجر (مقترح 2026-12-12) · `settleLagDays` 0..60 أيام انتظار بعد نهاية الفترة قبل الدفع (مقترح 10) — الحقول الثلاثة لهالفترة فقط · «كل طلب مسلَّم» ممكن يُدفع بنهاية فترة «كل N يوم» فقط (عدد المسلَّم × القيمة) بدل لحظة التسليم (على يومي/أسبوعي/شهري يبقى مرفوض) · يُحتسب بمهمة `accrue-period-commission` كل ساعة
- مرتجع داخل فترة (CM-P1): لما يرجع طلب (استلام مرتجع أو «تراجع عن التسليم») قيد الفترة اللي ضمّه («٢٢ طلب باليوم») ينعكس بقيد سالب ويُكتب بدله قيد بالقيمة الجديدة (٢٢×٥٠٠ ← ٢١×٥٠٠)؛ مقاييس التسليم فقط (المسلَّم · نسبة التسليم · البيع المتقاطع · متعدد الوحدات)، والمدفوع ما بينلمس — بلا شاشة ولا خيار جديد
- حاجز نسبة التسليم (ج٣، لقواعد «كل N يوم» فقط — لها أيام الانتظار): `gateMinRate` 0..100 (فارغ = بلا حاجز؛ مقترح 70) · `gateInclusive` (أكبر تماماً افتراضياً، أو «تساويها») · `gateMinSample` أقل طلبات أكّدتها قبل تطبيقه (اختياري) · `gateBelowSample` `HOLD` ما تُدفع | `PAY` بلا حاجز — النسبة = المسلَّم ÷ المؤكَّد (دون المرفوض) للموظفة نفسها، مقارنة دقيقة مو بالرقم المقرَّب · ما بيقيس بحسب المنتج (زي مقياس نسبة التسليم) · يُعاد كل ساعة حتى الدفع أو الفترة التالية
- شرائح `tiers` حتى 20 (from/to/value/label≤40) · منتج اختياري · `minOrders` 0..100,000
- `currency` (اختياري، «عملة المبلغ» بنموذج القاعدة): فارغ = عملة الموظف ثم المتجر (كما كان) · مرفوض مع PERCENT ومع شرائح على قيمة البيع · قيد العمولة يُكتب بهالعملة وبدقّتها، وإجماليات الشاشة لكل عملة لحالها (ما في جمع عملتين)
- نسبة المشرف (ج٤، بطاقة «نسبة المشرف» بالشاشة، `/api/settings/commission/team` — الكتابة commission.manage): جدول إشراف بتواريخ (`commission_supervisions`: مشرفة · عضو · من · إلى، لا تعديل ولا حذف — «إنهاء الإشراف» بيحط الانتهاء) · عضو واحد تحت مشرفة واحدة بوقت واحد (409) · المشرفة مش عضو بفريقها · قاعدة `TEAM_PERCENT` (`/team/rule`، مقترح 20٪، 0.01..100، قاعدة سارية وحدة لكل مشرفة؛ بتنتهي من «إنهاء العمل بها» مثل غيرها) · حصّتها قيد باسمها **فوق** عمولة البنات (ما بينقص منهن) = النسبة × كل قيد عضو كتبته وهي تحتها، بعملة القيد وبدقّتها (ما في تحويل)، قيد واحد لكل قيد مصدر (`sourceEntryId`) يكتبه `accrueForTeams` بنفس مهمة الساعة بعد قيود الأعضاء · قيد عضو انعكس (مرتجع) ← تنعكس حصّته هو بالضبط · ما بتشمل قيد حصّة ولا قيد معكوس · الجائزة اليومية (ج٥) خارج النسبة: مكتوبة بـ`EXCLUDED_FROM_TEAM_SHARE` (ما بتاخد المشرفة نسبة منها)
- متى يصير القيد قابلاً للدفع (ج٤.٥): قيد طلب ← عند تسوية طلبه (كما كان) · **قيد فترة** (بلا طلب: «يومي/أسبوعي/شهري/كل N يوم») ← لحظة كتابته، لأنه ما بينكتب إلا بعد إغلاق فترته (و«كل N يوم» بعد أيام الانتظار) · **حصّة المشرفة** ← لما يصير مصدرها قابلاً للدفع أو مدفوعاً، وما بتنصرف أبداً وهو معكوس. الشرط واحد (`PROMOTABLE_BY_PAYOUT` + `PROMOTABLE_PERIOD_ENTRY`) والرصيد والشاشة وباب الدفع بيقرؤوه
- الجائزة اليومية (ج٥، قاعدة بمقياس «جائزة الترتيب اليومي» `RANK_PRIZE` من نافذة «قاعدة عمولة جديدة» — الكتابة commission.manage): بين أفراد دور، يومياً بعد انتهاء اليوم، أول `rankTop` مراتب (1..50، مقترح 1) بـ`rankMeasure` (الطلبات المؤكَّدة افتراضياً | الطلبات اللي جلبها | القطع المضافة بالمكالمة | الطلبات متعددة القطع) تاخد مبلغ القاعدة (`value`، نوع ثابت، عملة القاعدة اختيارية) · `minOrders` أقل عدد ليدخل الترتيب (مقترح 10، قابل للتعديل، 0 مسموح) — اللي دونه ما بتنافس ولا بتنزّل غيرها · التعادل `rankTie`: `SPLIT` يقتسمون بالتساوي (افتراضي) | `ALL` كل واحدة الجائزة كاملة | `EARLIEST` للّي وصلت للرقم أول (وقت آخر تأكيد، لمقياس المؤكَّد فقط) · قيد واحد لكل (موظفة، قاعدة، يوم) بالمفتاح الفريد نفسه، وبصفته قيد فترة عادي (بلا طلب، بلا مصدر) فيتبع ما يتبعه قيد الفترة · يوم اتحسب مرة ما بيتحسب ثانية · ما بتاخد المشرفة نسبة منها · قاعدة ليست بدور (موظف بعينه) أو بفترة غير اليومي أو بشرائح أو بحاجز أو بمنتج = مرفوضة · migration `20261212130000_commission_rule_rank_prize` (3 أعمدة nullable)
- ترتيب اليوم وحصة المشرفة بالشاشات (ج٦، عرض فقط — بلا حساب ولا كتابة ولا migration): بطاقة «الفترة الجارية» بشاشة العمولة بتعرض لمن يشوف الفريق (commission.view) جدول ترتيب اليوم لكل قاعدة جائزة سارية (القاعدة بكلماتها: المقياس · عدد المراتب · المبلغ · التعادل · الحدّ الأدنى؛ المتصدّرة أول، علامة «الجائزة» أو «تقتسم الجائزة» لمن ستاخدها لو انتهى اليوم هلّق، والمكان «—» لمن لم تدخل الترتيب) من `/api/finance/commission/progress` (حقل `prizes`؛ من غير commission.view ما بيجيه الحقل لأن ترتيب وحدة بيقيس الكل) · وبـ«شغلي» بطاقة تحت الهيدر (`MyStanding`) من `GET /api/confirmation/shughli/standing` (confirmation.work، شخص الجلسة بس): مكانها ورقمها ورقم المتصدّرة بدون اسم أي زميلة، وللمشرفة حصتها هالشهر لكل عملة لحالها (النسبة وعدد من تحتها) — ما بتظهر البطاقة لمتجر بلا قاعدة جائزة ولا مشرفة بلا فريق · الأرقام بتتحرّك لحد ما ينتهي اليوم وبتصير مال بعد انتهائه (بمهمة الساعة `accrueRankPrize`)؛ الترتيب بنفس `awardRank` ونفس قارئات المقاييس يعني نفس نتيجة القيد (اختبار توافق) · لوحة ٣٠ ثانية بالسيرفر لكل متجر لباب «شغلي» (كل المؤكِّدات بتسأل نفس السؤال) · «عملة كل موظفة» مكتوبة لما القاعدة بلا عملة
- أب سيل وكروس سيل (من نافذة «قاعدة عمولة جديدة»، ⚠️ migration `20261212160000_upsell_units_count_by`: عمودان على `order_items` (`entryQuantity` كمية دخول السطر · `raisedById` مين رفعها) وعمود `countBy` على `commission_rules` — كلها nullable، الفارغ = السلوك القديم): المقياس `UPSELL_UNITS` «القطع التي زادتها على سطر الطلب (أب سيل)» = كمية السطر المسلَّمة فوق كمية دخوله باسم اللي رفعتها، والنزول بينقصها، والراجع صفر، وسطر قديم بلا كمية دخول صفر (ما في أثر رجعي). خيار «نعدّ»: `لكل قطعة` (الافتراضي = اليوم) أو `لكل طلب مسلَّم` (مرة وحدة للطلب) للمقياسين `UPSELL_UNITS` و`CROSS_SELL_UNITS`. المبلغ وعملته من القاعدة (نوع «مبلغ لكل طلب» + قيمة + عملة). كمية الدخول بتتسجّل بأول تعديل أسطر معتمد (`line-upsell.ts › stampLine`، باسم صاحبة الطلب لا المعتمِد). وبـ«شغلي» سطر «أب سيل» و«كروس سيل» بعددهم ومبلغهم لو انتهت الفترة الجارية (`/api/confirmation/shughli/standing` › `sales`، عرض فقط). **تصحيحات ما قبل النشر:** الباب بيقبل للأب سيل نوع «مبلغ لكل طلب» بس (النسبة و«مبلغ ثابت» مرفوضين — الثابت كان بيدفع المبلغ كامل بعدّ صفر) · المرتجع/تراجع التسليم بيصحّح قيد اللي رفعت الكمية كمان (`raisedById`) وبيكتب ملاحظة داخلية بالطلب لو في قيد فترة مدفوع انترك · حصة المشرفة المدفوعة اللي انعكست بتنخصم من دفعتها الجاية (الصافي ≤ صفر = ما يُدفع شي والفرق بيضل) والقيد البديل بينقرا بتاريخ فترته الأصلية لا بتاريخ كتابته · والقيد المنعكس ما بينصرف حتى لو لسا مكتوب «قابل للدفع».
- حاسبة الموظفات `AgentCommissionCard` (`/api/settings/agent-commission`، settings.manage): شرائح حتى 12 (افتراضي من 100→25,000 … 200→100,000) · بونص `minOrders`≥1 (2000) و`perOrder` (500) · بوابة جودة `minDeliveryRate` 1..100 (80، OFF)

- خط الربح (`commissionCostForOrders`) بيطرح قيود عملة الطلب بس؛ لوحة المشرفات (`/api/moderators` · analytics) بتعطي `commissionsOtherCurrencies` لباقي العملات لحالها — ما في تحويل صامت

- ⚠️ قرار مفتوح لأحمد: الحاجز مقصور على «كل N يوم» لأن الفترات الثابتة (يومي/أسبوعي/شهري) ما إلها أيام انتظار فنسبة التسليم بتكون غير مستقرّة وقت الحساب؛ لو بدّه الحاجز عليها لازم نضيف إلها أيام انتظار.

### ٢-٩ بقية المحررات (سطر لكل واحد)
- الجغرافيا `/settings/geo`: بلدان (عملة، دوام، عطلة، منطقة) · متاجر · محافظات · مستودعات · هوية المتجر والبوليصة (`StoreIdentityCard` `WaybillPrintCard`)
- الأدوار والصلاحيات `/admin/permissions` (roles.view/create/edit/delete): مصفوفة المفاتيح لكل دور · ترتيب القائمة `MenuOrderCard`
- قواعد الموظفين `/admin/staff-rules`: سكور الأداء `PerformanceSettingsCard` (team.settings) · قواعد الخصم `PenaltyRulesCard` (penalties.rules، تقترح فقط)
- قواعد المال `/finance/rules`: تسوية السطور `PerLineSettlementCard` (مفتاح) · الشركاء والنسب (مجموع النسب) · أسعار الصرف
- وضع فلوس المتجر `/settings/system` ← بطاقة «الربط مع الإدارة العامة» (`ErpLinkCard`): للمالك وحده: لكل بلد `erp.money.mode:<البلد>` ∈ OFF|SHADOW|ON (افتراضي OFF؛ أي قيمة غريبة = OFF): SHADOW = مصروف المتجر متل اليوم + إشعار `expense.recorded` بنفس العملية · ON = المصروف وإشعاره بس بلا حركة محفظة محلية · التشغيل (ON) بيرفض لو مفتاح ربط الشركة مطفي؛ كل تغيير بيتسجّل `ERP_MONEY_MODE` · حقول المصروف (محفظة الإدارة العامة المربوطة بالمتجر + نوع المصروف + العمولة) بتظهر بنموذج المصروف لبلد SHADOW/ON بس (`StoreExpenseForm`؛ ملاحظة المصروف ما بتنبعت للإدارة العامة أبداً) · صرف الإعلان اليدوي بالمقعد (`bench-book`) بيطلّع `ads.manual_spend` بنفس العملية بوضع SHADOW/ON · كشوف شركات الشحن (S30): بوضع SHADOW/ON كل باب بيغيّر كشف أو طلب مطابَق بيبلّغ الإدارة العامة بعد ما يخلص (مطفي = ولا قراءة غير مفتاح البلد): `statement.matched` مرة وحدة أول ما ما يضل سطر بلا بتّ، و`statement.order_corrected` مع كل تغيّر بأرقام طلب (قطع مسلَّمة بتسليم جزئي · بتّ جديد · «صلّح الطلب»)؛ الأرقام هي أرقام سطر المطابقة نفسها (صافي + أجرة الشركة) بلا أي حقل زبون · «استلمت منه» اليدوي (`CollectDialog`، finance.cashbox): بوضع ON بيختار محفظة الإدارة العامة المربوطة بالمتجر ولا بتنكتب حركة محفظة محلية وبيطلع `collection.recorded` لكل طلب بنفس العملية؛ SHADOW: الباب متل اليوم + محفظة الإدارة العامة اختيارية · إيصالات الكشف (`CollectionScreen` و`HandoverPanel`): بوضع SHADOW/ON بتظهر محفظة الإدارة العامة المربوطة بالمتجر (بعملة الكشف)؛ ON بتحلّ محل المحفظة العادية وبيتخزّن الإيصال بلا محفظة محلية، وSHADOW بتضل المحفظة العادية والإدارة العامة اختيارية · اعتماد الكشف: ON بلا حركة محفظة محلية وبيطلع `statement.approved` مرة وحدة بنفس العملية (`statement.matched` قبله لو لسا ما انبلّغ)، ورفض بكود لو الربط مطفي أو إيصال بلا محفظة إدارة عامة أو في سطر ما انبتّ فيه؛ SHADOW الاعتماد متل اليوم + الحدث (migration `statement_receipt_erp_wallet`) [new]
- صرف العمولة والراتب بوضع فلوس البلد (`PayoutDialog` بصفحة العمولة + حوار «اصرف الراتب» بـ`UserSalary`): OFF = متل اليوم بالظبط · SHADOW = محفظة قديمة + محفظة إدارة عامة اختيارية بجنبها وبينطلع `payout.requested` لو انختارت · ON = قائمة محافظ الإدارة العامة المربوطة بالمتجر بعملته بس، وما بيتحرّك شي بالمحافظ المحلية؛ الحدث بيحمل رمز الدور الثابت مش الاسم ولا اسم دور مخصّص (`erp/payout-money.ts`) · صرف عمولة قيودها بوضعين مختلفين أو بمتجر غير المختار = 409 `MIXED_MONEY_MODE` · بطاقة الشركاء (`settings/PartnersCard` و`screens/finance/PartnersSection`) بوضع ON بتعرض «انتقلت للإدارة العامة» (رابط من عنوان الإدارة العامة المحفوظ، أو كلام عادي) وكل كتابة على `/api/finance/partners/**` (وعكس سحب شريك من حركات المحفظة) بترجع 409 `MOVED_TO_ERP` والقراءات بتضل شغّالة [new]
- شركات الشحن `/settings/couriers`: حسابات · أجور `delivery-fees` (settings.delivery_fees) · أكواد المدن
- التتبع `/settings/tracking`: حسابات إعلانات (OAuth/يدوي) · بكسلات + CAPI · تحويلات مخصصة · `PagesLinkCard` (apps.manage)
- «تسليم ومرتجع المكاتب: مين بيسمع؟» `/apps/installed` ← `DeskAnnouncementsCard` (`/api/settings/desk-announcements`، القراءة apps.view والتغيير apps.manage، والتالت — تشغيله أو النزول عنه — كمان settings.tracking): خيار الشركة `Company.settings.deskAnnouncements` ∈ `OFF` ما حدا (افتراضي، وأي قيمة غريبة = OFF) · `APPS` التطبيقات بس · `APPS_AND_CONVERSIONS` التطبيقات ومنصة الإعلانات (قرار D-16 المفتوح، F-20) — لما يكون شغّال: «استلم» · «استلم المحدد» · «رفض / ملغى» · «استلام مرتجع» · «استلام الكل» · تسليم الكشف (الاعتماد · «إغلاق المطابقة» · «سوّي الطلبات النظيفة») بيبعتوا `order.delivered`/`order.returned` بنفس حقول نافذة الطلب بعد ما تخلص العملية، مرة وحدة للطلب (حالة ما تغيّرت ما بتنبعت)، والتسليم الكامل بس بيحط تحويل الإعلانات؛ التسليم الجزئي ما بيبعت شي؛ «تراجع عن التسليم» ما بيسحب الخبر وبيقولها؛ متجر بلا تطبيق ولا تحويل ما بينكتب له شي. مش داخلين: «أغلقه كخسارة» · نتيجة المطابقة المفروضة · «تسليم جزئي» من بطاقة المطابقة (BACKLOG F20-1) [new]
- العرض بعد الطلب `/settings/system` (offers.rules) · رموز الأصالة QR · باركود المنتجات
- «تعديل السطور بيربط الطلب بالعرض الجديد (شامل التوصيل والهدية)» `/settings/system` ← `OfferFollowsLinesCard` (`/api/settings/offer-follows-lines`، القراءة لأي حدا داخل، التغيير settings.manage، F-10 · A-007 · قرار D-03 المفتوح): `Company.settings.offerFollowsLines` مطفي افتراضياً (أي قراءة فاشلة أو قيمة غريبة = مطفي) = تعديل السطور متل اليوم بالظبط (الكميات والأسعار بس، والطلب بيضل على عرضه و«شامل التوصيل» تبعه)؛ مشغّل = حفظ سطور تحرّكت بضاعتها (مباشر أو طلب تعديل معتمد، مش قلم طاولة التجهيز) بيربط الطلب بعرض سطوره الجديدة من الرقم — طلب التعديل المختصر (كمية/سعر بلا لقطة سطور، اللي بترفعه الشاشات اليوم) بينكتب متل ما انعتمد وما بيربط، والكرت بيقول هالشي على الطلب المؤكَّد (BACKLOG AU-F10-7) — (عرض الطلب نفسه — حتى لو انتهى — بيضل مع سطره طول ما السطر ما تغيّر)، و«شامل التوصيل» بيتبع العرض لما يتغيّر (نعم العرض، وإلا سياسة المتجر)، ومعاينة التعديل ومعاينة صاحب القرار بيحسبوا نفس المبلغ، وطلب معتمد مبلغه تغيّر بيترفض TOTAL_CHANGED، وعدد الهدايا والتكلفة بيمشوا مع السطور، والعرض بينمسح لما ما في سطر على عرض؛ هدية المنتج بتضل (21/10). بطاقة «بيانات الطلب» بتقول العرض المسجّل ووعده، وبتنبّه ⚠️ مع 🔧 لما العرض المختار وعده غير [new]
- «يوم التقارير بتوقيت المتجر» `/settings/system` ← `StoreDayReportsCard` [new] (`/api/settings/store-day-reports`، القراءة لأي حدا داخل، التغيير settings.manage، F-33 · A-114 · A-115 · قرار D-27 المفتوح): `Company.settings.storeDayReports` مطفي افتراضياً (أي قراءة فاشلة أو قيمة غريبة أو منطقة زمنية مش مفهومة = مطفي) = كل يوم بالتقارير بينقصّ عند نص ليل السيرفر (UTC، يعني 3 الصبح بعمّان ودمشق) متل اليوم بالظبط؛ مشغّل = «اليوم» و«أمس» وأي يوم بينختار بينقصّوا عند نص الليل بتوقيت بلد المتجر (`Country.timezone`): مربعات لوحة التحكم ولوحة الأداء ولوحة الخسارة (`getDateRange(filter, timeZone)` — المنطقة بس كمتغيّر تاني صريح، مش حقل بالفلتر — والمنطقة جوّا مفتاح الجواب المشترك) · الحملات (`campaignWindow`) · المصادر · فريق التأكيد وأداؤه و«لا يرد» · سكور الفريق وبطاقة الأداء (`scorecard`) · مصاريف «هذا الشهر» بالمالية · القنوات ودرجات المنتجات · «طلبات اليوم» بالبحث · «تاريخ الطلب» بقائمة الطلبات وملخّصها وأسهمها (`createdBetween`) · «أكّدتها اليوم» و«أُغلقت اليوم» على «شغلي» (`deskDayOf`، نفس يوم «أرقامي اليوم») · و«اليوم»/«بكرة»/الشهر بالشاشات (تأجيل الطلب · «بكرة» السريعة · تأجيل الشحنة · تاريخ المصروف · الإغلاق · بداية ونهاية قاعدة العمولة · محرر الحملة · نسبة الفريق · تواريخ الاسترجاع المعروضة؛ شهر العمولة بيضل UTC لأنو القيود بتنحفظ بـ`periodOf` UTC) عن طريق `useStoreDayZone()` اللي بيجي مع سياق الشِّل بلا طلب زيادة. ما في شي محفوظ بيتغيّر، بس على أي يوم بينحسب الرقم المعروض؛ لما ينشغّل كل رقم يومي بيتحرك بشريحة 00:00–03:00 مرة وحدة. التغيير بيتسجّل بسجل التدقيق تحت قفل صف الشركة (`STORE_DAY_REPORTS_SWITCHED`).
- الربط `/settings/links`: واتساب (بوت الطلبات `WhatsAppBotCard` · دول رقم الشركة · «واتساب بعد لا يرد») · تلجرام (`TelegramSourcesCard`) · حقول التكامل · «الإدارة العامة» (`IntegrationFieldsCard group=erp`، settings.manage): `ERP_BASE_URL` (https بإسم نطاق حقيقي، مش رقم IP ولا عنوان داخلي) و`ERP_READ_KEY` (مختوم، كتابة فقط) — للمالك وحده (`hasFullAccess`)، وتغيير العنوان بيمسح المفتاح المحفوظ؛ بيقراهم الخادم من الموقع بس، ما بيجوا من البيئة [new]
- محررات المتجر (وكيل آخر): `/store` (واجهة · دومين · شعار) · `/store/landing-pages/[id]/editor` (بنّاء صفحة الهبوط) · المكتبة

## ٣. مفاتيح بلا شاشة (تُحرَّك بالـAPI فقط)
> الفحص: كل `PUT` تحت `src/app/api/settings/**` + `rules-engine/switch` مقابل مكوّنات `src/components` اللي بتناديه.
- ⚠️ no screen — `PUT …/rules-engine/switch` `{enabled}`: تشغيل/إطفاء المحرك نفسه للمتجر (mode_switch؛ التشغيل يرفض عند تعارض ERROR). الشاشات بتحرّك `editor` وجماعة الاسترجاع فقط
- ⚠️ no screen — `GET/PUT /api/settings/launch-flags` (settings.edit): بوابة الإطلاق `ads-agent` · `late-thresholds-p80` · `ai-proposal-only`؛ الشاشة غايبة والمالك بيحرّكها بالـAPI
- ⚠️ no screen (باب مكرّر) — `GET/PUT …/confirmation-center/seats`: أدوار/مقاعد المكتب؛ نفس البيانات بتتحرّك من `AgentsColumn` عبر `PUT …/confirmation-center` `{seats}`
- ⚠️ no screen (مُتقاعد) — `…/no-answer-rounds` و`…/no-answer-returns`: PUT يرجّع 409 `RULE_RETIRED`؛ بطاقتهم طلعت من «قواعد مركز التأكيد»، القراءة فقط
- ⚠️ no screen (نصف) — `issues.noAnswerToCadence`: له مفتاح بالشاشة لكنه غير مفعّل بالخادم (لا شي بيقراه)
- ✅ لها شاشة (للتأكيد): `winbackDesk/Pull/Rules/Pool/Pause/Release` = `WinbackBucketControls` · `editor` = `RulesEditorSwitchCard` · `agent-flow` = `AgentFlowCard` · `auto-check-in` = `AutoCheckInCard` [new]
- ✅ لها شاشة: `call-proof` `call-before-decision` `game-numbers` `intake-filter` `leads-v2` `winback-v2` `queue-priority` `queue-modes` `store-confirm` `wrong-number-sources` (كلها بـ`RulesCenter`)
- ✅ لها شاشة: `agent-commission` `per-line-settlement` `performance` `penalty-rules` `post-order-offer` `pages-link` `messages` `whatsapp-countries` `whatsapp-after-no-answer` `delivery-fees` `integrations` `conversions` `desk-announcements` `offer-follows-lines` `store-day-reports`
- ملاحظة: `ai/test` و`integrations/test` أزرار «جرّب» داخل شاشاتهم (ليست مفاتيح)

## ٤. كيف تحافظ على الخريطة
- كل PR بيضيف أو بيغيّر شاشة أو خيار أو مفتاح (أو مدى رقم) بيحدّث هالملف بنفس الـPR.
- معرّف سجل جديد بيصير `WIRED` (سطر بـ`WIRED_PROOFS`) → سطر `` `id` `` هنا بنفس الـPR (الاختبار بيفشل غير هيك).
- أي `PUT/POST` جديد تحت `api/settings/**` أو `rules-engine/switch`: إما بطاقة بالشاشة، أو سطر بقسم ٣ بعلامة ⚠️ no screen.
- شاشة جديدة بـ`route-registry.ts` → سطرها بقسم ١ مع مفتاح الصلاحية؛ المتجر/الهبوط تبع الوكيل الثاني: سطر خريطة فقط.
- لما يتغيّر افتراضي أو مدى → عدّل `min..max (default)` هنا، ومعلّم `[new]` بالـPR الأول وبينشال بعد الدمج.
