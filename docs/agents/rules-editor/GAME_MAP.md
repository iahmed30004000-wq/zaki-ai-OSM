# خريطة لعبة التأكيد — هندسة عكسية من الكود (GAME-MAP)

> مصدر الحقيقة: **الكود** (file:line). لما الوثائق والكود بيختلفوا، الكود بيربح وبنقول.
> الـregistry = `src/lib/confirmation-center/rules-engine/registry.ts`. «WIRED» = مثبت بـproof؛ «PLANNED» = مخفي عن المحرر.
> تحليل فقط: ما في أي تغيير بـ`src/`، وما في أي رقم/نمط مكتوب بالكود. «الناقص» مكتوب كـ**مواد عامة** (حقل/عملية/فعل بيعبّيه المالك)، مش كقطع خاصة بنمط.
> مختصرات الملفات (ضمن `src/lib/` إلا إذا ذُكر غير هيك): `RE` = `confirmation-center/rules-engine` · `CC` = `confirmation-center` · `Q` = `confirmation-queue.ts`.

## ملخص الناقص (مواد عامة) — M1…M12

| # | المادة الناقصة | الدليل |
|---|---|---|
| M1 | حقل «دقائق من آخر اتصال» (`order.sinceLastCall`) | `OrderContactAttempt.createdAt` موجودة (prisma/schema.prisma:1775)؛ `WINDOW_SELECT` بيجيب `result` بس (RE/pull.ts:266-273)؛ مش بالـregistry |
| M2 | حقل «دقائق من الإلغاء/الخسارة» لكل السلال | ما في `Order.cancelledAt`؛ التاريخ بـ`OrderStatusLog` (schema:1738) و`ReturnReceipt.inspectedAt` (schema:3436)؛ بس سلال الاسترجاع بتحسبه ضمنياً بـ`order.age` (RE/pull.ts:323) |
| M3 | حقل «تاريخ إنشاء الطلب» (نوع date بتوقيت المتجر) + **معامل نسبي** «اليوم / اليوم−N» | RE/pull.ts:279-280 بيحسب العمر والدقيقة المحلية فقط؛ `Condition.value` ثابت (RE/model.ts:43) فما في مقارنة مع «اليوم» |
| M4 | عدّاد لكل موظفة: «كم طلب سحبت منذ آخر سحبة من سلة X» | `lastPullMs` موجود (RE/pull.ts:163) بس بس لـPOSTPONE (RE/effects.ts:23-31)؛ `pulled` الإجمالي لـLATE_RETRY_SHARE بس (RE/pull.ts:358) |
| M5 | حقائق **الفريق** وزميلاتها (`team.doneToday.<سلة>`, `team.inHand`, عدّاد زميلة أخرى) + حدث «زميلة خلّصت حصتها» | `countersOf`/`contextOf` بياخدوا userId وحدة (RE/pull.ts:143,435)؛ `AGENT_DONE_QUOTA` بيقرأ حصة السحّابة نفسها بس (RE/resolve.ts:402-415) |
| M6 | عملية **حذف خطة** (`REMOVE_PLAN`) | `EngineChange` بلا REMOVE_PLAN (RE/guard.ts:29-40)؛ الباب (`api/settings/confirmation-center/rules-engine/route.ts:73-78`) فيه REMOVE_RULE فقط؛ ما في أي مطابقة بالكود غير الاسترجاع RESTORE |
| M7 | فترة حصة بطول حر (كل N دقيقة / نافذة القاعدة) | `QUOTA_PERIODS` = RUN·HOUR·DAY·AGENT·IN_HAND فقط (RE/registry.ts:450) |
| M8 | حقائق وقت-الموظفة: «دقائق من تسجيل دخولها/بداية دوامها»، حالة تسجيل الدخول، ساعات إجبارية الآن | `firstInAtMs` بيغذي `doneThisRun` بس (RE/pull.ts:146,166)؛ `forcedHours` داخل Prepared فقط (RE/pull.ts:484) |
| M9 | حقائق طلب غير مقروءة: حالة الشحن/المرتجع، عدد المشاكل المفتوحة، المدينة، العملة، رابط الاسترجاع، محجوز لمين، عدد التأجيلات، مدة المكالمة | schema:1022,1046-1049,3368,1181,999-1000,1157,1774؛ `currency` بـOrderFacts بلا حقل (RE/registry.ts:41) |
| M10 | `agent.role` بيقرأ أول دور فقط؛ ما في أدوار متعددة | RE/pull.ts:443 (`jobRoleIds[0]`) |
| M11 | سلة المشاكل + فعلا LIST وMOVE ما زالوا PLANNED | RE/registry.ts:197,487-503 |
| M12 | أرقام اللعبة الأساسية خارج المحرر (سقف اليد، السرعة/ساعة، انتظار الإفراج، فترات الجولات…) — ما بيقراها ولا بيعدّلها | القسم C |

> ملاحظات تعارض كود/وثائق:
> 1. حقل `agent.doneToday.*` اسمه «خلّصت» (RE/registry.ts:354) لكن الكود بيعدّ **السحبات** (CLAIMED/PULL_NEXT) مش المخلَّص (RE/pull.ts:143-166).
> 2. `NO_ANSWER_LIMIT=3` (confirmation-workflow.ts:201) مسار قديم؛ الافتراضي الحي `attempts=5` (confirmation-rule.ts:26).
> 3. `deferred.returnLeadDays` و`issues.noAnswerToCadence` محفوظين بالإعدادات بس **ما حدا بيقراهم** بالسيرفر؛ السحب بيستعمل الثابت `POSTPONE_LEAD_DAYS=2` (CC/settings-model.ts:118؛ Q:98).
> 4. خيارات `order.lastOutcome` ناقصها UNREACHABLE/CONFIRMED/REJECTED بينما بتنكتب كنتيجة اتصال (RE/registry.ts:314-321 مقابل `api/orders/[id]/contact-attempts/route.ts:188`).
> 5. `order.cancelReason` بسلال الاسترجاع بيقرأ سبب **الطلب البديل** مش الأصلي (RE/pull.ts:332).
> 6. `agent.inShift` = جدول الدوام فقط، بيتجاهل تسجيل الدخول (RE/pull.ts:443؛ segments.ts:67).

---

## A — الحقائق (Facts)

### A1 — الطلب

| الحالة (case) | من الكود (file:line) | شو بيغطيها بالمحرر اليوم | ناقص؟ |
|---|---|---|---|
| السلة الحالية للطلب | RE/pull.ts:287 | حقل `order.bucket` (WIRED) | لا |
| حالة التأكيد (NEW/IN_PROGRESS/NO_ANSWER/FOLLOW_UP_REQUIRED/POSTPONED/CONFIRMED/REJECTED/CANCELLED) | RE/pull.ts:287؛ RE/registry.ts:292-301 | `order.status` (WIRED) | لا (سلال الاسترجاع بتجيب 'NEW' ثابتة: RE/pull.ts:331) |
| عمر الطلب بالدقائق (من createdAt؛ بالاسترجاع/المرتجع من تاريخ الخسارة `lostAt ?? createdAt`) | RE/pull.ts:279,323-324 | `order.age` (WIRED) + معاملات `olderThan/newerThan` | لا |
| تاريخ الإنشاء (يوم تقويمي بتوقيت المتجر) | schema:1249؛ RE/pull.ts:280,290 (دقيقة اليوم المحلية فقط، لقطعة TIME_WINDOW: RE/sort.ts:19,78) | ناقص | **نعم — M3** |
| آخر نتيجة اتصال (كود فقط) | RE/pull.ts:269-272,288 | `order.lastOutcome` (WIRED) | جزئي — القائمة ناقصها 3 نتائج؛ سلال الاسترجاع null |
| عدد المحاولات (كل صفوف OrderContactAttempt) | RE/pull.ts:270,288 | `order.attempts` (WIRED) | جزئي — الخطة بتعدّ غير هيك: لا-رد فقط بفاصل ≥ minGap (CC/no-answer-plan/plan-pull.ts:23-40)؛ ما في حقل «محاولات الخطة/موعد استحقاقها» |
| وقت آخر مكالمة | schema:1775؛ CC/no-answer-plan/plan-pull.ts:36 (`lastAttemptAt`) | ناقص | **نعم — M1** |
| وقت أول محاولة / مدة المكالمة | plan-pull.ts:35؛ schema:1774 | ناقص | نعم — M1/M9 (مدة المكالمة NULL إذا إثبات الاتصال طافي) |
| سبب الإلغاء/الرفض (= `Order.rejectionReason`) | RE/pull.ts:288,332 | `order.cancelReason` (WIRED) | لا (انظر ملاحظة 5) |
| وقت الإلغاء | ما في `Order.cancelledAt`؛ `OrderStatusLog` schema:1738-1748؛ CC/../winback-pool-pull.ts:133-146 | ناقص (ضمنياً `order.age` للاسترجاع فقط) | **نعم — M2** |
| المصدر / نوع القناة | RE/pull.ts:287؛ schema:1064 | `order.source` · `order.channelKind` (WIRED) | لا |
| المنتج / العرض | RE/pull.ts:287 | `order.product` · `order.offer` (WIRED) | لا |
| القيمة (totalAmount بعملته) | RE/pull.ts:285,288 | `order.value` (WIRED، قراءة فقط) | جزئي — العملة بلا حقل (RE/registry.ts:41) — M9 |
| المنطقة (regionId) | RE/pull.ts:288؛ schema:1171 | `order.region` (WIRED) | جزئي — المدينة/الدولة بلا حقل — M9 |
| الموعد الموعود (postponedUntil ?? nextFollowUpAt) − الآن | RE/pull.ts:278,281 | `order.promisedIn` (WIRED) + قطعة PROMISED_TIME | لا |
| عدد التأجيلات / وقت التأجيل المفضّل / سبب المتابعة / حالتها | schema:1157-1158,1030-1031 | ناقص | نعم — M9 |
| حالة الشحن (NOT_READY…RETURNED) / مزوّد التوصيل / تاريخ ورجوع الشحنة | schema:1022,1035,1046,1047,1049؛ returns-from-courier.ts:36-52 | سلة `RETURNS` (WIRED) كوكيل فقط | جزئي — بلا حقل — M9 |
| استبدال/استرجاع: الطلب بديل لمين (`replacesOrderId`) | schema:1181؛ winback-pool-pull.ts:181 | سلتا `WINBACK_NEW/OLD` كوكيل | جزئي — M9 |
| قائمة الاسترجاع الشخصية (winbackListUserId/At/Terms) | schema:1185,1188,1193؛ RE/pull.ts:408 | بلا حقل (بتأثر على الترتيب بين المسارات فقط) | نعم — M9 |
| مشاكل الطلب (OrderIssue: OPEN/CORRECTED/VOIDED) | schema:3368-3378؛ Q:1625 | سلة `ISSUES` (PLANNED، بلا عدّادات) | **نعم — M11/M9** |
| محجوز لموظفة (assignedToId، حجز 24س) | schema:999-1000؛ order-reservation.ts:60,69-100؛ Q:1704,1740 | ما في (بيطبّق قبل المحرر: `notHeldForOthersWhere`) | جزئي — M9 |
| صاحب الاستلام الحالي (claimedById) / تاريخ الاستلام (OrderClaimHistory) | schema:1002,1693-1713؛ RE/pull.ts:119-127,153 | ما في حقل للطلب؛ مجمّع بـ`agent.inHand` | جزئي — M9 |
| طلب مكرّر/مشتبه (intake flags) | intake-flags.ts:7-11؛ order-reservation.ts:69-90 | ما في | نعم — M9 |
| منشئ/مؤكّد/قافل الطلب، حملة، جهاز، كمية، خصم، شحن | schema:973,977,980-983,993,996,1007,1027,1087 | ما في (الأسعار ممنوعة بالتصميم: RE/registry.ts:11) | لا — خارج النطاق بالتصميم (مال/عميل) |
| اسم/هاتف/عنوان الزبون | schema:1175 | ممنوع بالتصميم (RE/registry.ts:11) | لا |

### A2 — الموظفة

| الحالة (case) | من الكود (file:line) | شو بيغطيها بالمحرر اليوم | ناقص؟ |
|---|---|---|---|
| دور الوظيفة | RE/pull.ts:443؛ RE/desk.ts:109 | `agent.role` (WIRED) | جزئي — أول دور فقط — M10 |
| على الدوام هلق (جدول فقط) | RE/pull.ts:443؛ segments.ts:67-69 | `agent.inShift` (WIRED) | جزئي — بتتجاهل تسجيل الدخول (ملاحظة 6) |
| نوافذ دوامها / أيام راحتها / عدد ورديّاتها اليوم | RE/desk.ts:70-80,108-120؛ schema:310,311,314؛ ConfirmationShift 4198-4205 | القاعدة بتعرف النافذة عبر جدول `RECURRING/RANGE` (RE/model.ts:52) والحدثين SHIFT_START/SHIFT_END (WIRED؛ SHIFT_EDGE_MINUTES=60 RE/resolve.ts:179) | جزئي — بلا حقل |
| سجّلت دخول/خروج، وقت الدخول، دقائق من الدخول | RE/desk.ts:80,121؛ CC/center-pull.ts:65-79؛ schema:4676-4685 | ناقص | **نعم — M8** |
| حالة استراحة/بريك | بحث بـCC وattendance.ts: ما في مفهوم استراحة؛ العلامات LOGIN/CHECK_IN/CHECK_OUT فقط (schema:4681) | ناقص | **نعم — ما في بيانات أصلاً (M8)** |
| طلبات بإيدها | RE/pull.ts:153,176 | `agent.inHand` (WIRED) | لا (يختلف عن حساب السقف Q:502-545) |
| محجوزة لإلها | Q:1740؛ ownedCounts Q:502-520 | ما في | جزئي — M9 |
| عدّاد اليوم لكل سلة (سحبات CLAIMED/PULL_NEXT من منتصف الليل المحلي؛ السلة من `metadata.why`) | RE/pull.ts:143-166,150,435-441 | `agent.doneToday.<سلة>` (WIRED لـ6 سلال؛ ISSUES لا) | جزئي — بتعدّ **السحب** مش المخلَّص (ملاحظة 1) |
| عدّاد الساعة / عدّاد الجلسة (منذ دخولها) | RE/pull.ts:165-166؛ RE/resolve.ts:51-56,402-415 | فقط ضمن فترات الحصة HOUR/RUN (ما هي حقول) | جزئي — M8 |
| الباقي من حصتها | RE/resolve.ts:476 (تمريرتين)؛ RE/pull.ts:443 | `agent.quotaLeft.<سلة>` (WIRED) + حدث `AGENT_DONE_QUOTA` | لا |
| إجمالي ما سحبته اليوم (كل السلال) | RE/pull.ts:161,502 | فترة الحصة `AGENT` (RE/resolve.ts:410-411) + `LATE_RETRY_SHARE` | جزئي — بلا حقل |
| سحبات الساعة الأخيرة (وتيرة) | Q:824-842 | ما في (سلطة المنع بـ`pullNextOrder`) | نعم — M12 |
| **كم طلب سحبت منذ آخر سحبة من سلة X** | `lastPullMs` RE/pull.ts:163؛ السطور بـOrderClaimHistory فهرس schema:1705-1711 | ناقص | **نعم — M4** |
| وقت آخر سحبة لكل سلة | RE/pull.ts:143-165 (اليوم فقط، :150) | بس لفعل POSTPONE (RE/effects.ts:23-31) | جزئي — M4 |
| ساعات إجبارية الآن / ساعات خاصة / تاخذ استرجاع / دور المقعد | RE/pull.ts:484,522؛ CC/pull-decision.ts:52-77,321-350؛ CC/conflicts.ts:20-30؛ CC/turn-seats.ts | شاشة `/confirmation/rules` (الساعات الإجبارية) خارج المحرر؛ المحرر بيقرأ `takesWinback` ضمنياً (RE/pull.ts:511-512) | **نعم — M8/M12** |
| حد اليد للموظفة | CC/settings-model.ts:136؛ RE/today.ts:57-62 | فترة الحصة `IN_HAND` (WIRED) | جزئي |

### A3 — الفريق

| الحالة (case) | من الكود (file:line) | شو بيغطيها بالمحرر اليوم | ناقص؟ |
|---|---|---|---|
| عدّادات زميلة غير السحّابة | RE/pull.ts:143,435 (userId واحد)؛ البيانات موجودة بنفس السطور لأي userId (schema:1705) | ناقص | **نعم — M5** |
| إجماليات الفريق (سُحب اليوم، بإيد الجميع) | ما في بالمحرك؛ أقرب شي `held-flow.ts`, `performance-metrics.ts` خارج المحرك | ناقص | **نعم — M5** |
| حجم الطابور لكل سلة (للسحّابة؛ بيستثني المحجوز لغيرها) | RE/pull.ts:207-229 | `queue.count.<سلة>` (WIRED، 6 سلال) | لا |
| عمر أقدم طلب بالسلة | RE/pull.ts:216,225 | `queue.oldest.<سلة>` (WIRED؛ ISSUES=0) | لا |
| طابور لكل مصدر/منتج | ما في | ناقص | جزئي — يُقرأ كفلتر على الطلب لكن مش كعدّاد |
| عدد الموظفات على المكتب/المناوبة | CC/center-pull.ts:103-104 | ما في (للخطة/الدور فقط) | جزئي — M5 |
| أحداث: يفضى الجديد · الطابور يزيد · أول/آخر الدوام · خلّصت حصتها | RE/registry.ts:540-546 | `NEW_EMPTY`,`QUEUE_OVER`,`SHIFT_START`,`SHIFT_END`,`AGENT_DONE_QUOTA` (WIRED) | جزئي — حدث «زميلة أخرى» — M5 |

### A4 — الوقت

| الحالة (case) | من الكود (file:line) | شو بيغطيها بالمحرر اليوم | ناقص؟ |
|---|---|---|---|
| المنطقة الزمنية | `Country.timezone` افتراضي Asia/Damascus (schema:2338)؛ geo-context.ts:397-402؛ `api/confirmation/pull/route.ts:41-54`. المتجر ما إله عمود (schema:2410) | — | لا (على مستوى الدولة) |
| الساعة / يوم الأسبوع / التاريخ (بتوقيت المتجر) | RE/resolve.ts:44-48,486؛ business-calendar.ts:61 | `time.hour` · `time.weekday` · `time.date` (WIRED) | لا — التاريخ مقارنته بقيمة ثابتة فقط (M3) |
| دقيقة اليوم (أدق من الساعة) | RE/resolve.ts:36-47 (`Moment.minute`) | داخل نوافذ الجدول، مش حقل | جزئي |
| نافذة الجدول (مرة/متكرر/مدى/نسبي) | RE/model.ts:52-56 | `Schedule` ONCE·RECURRING·RANGE·RELATIVE (RE5a) | لا |
| حدود يوم الحصة | RE/pull.ts:144-145 (منتصف الليل بتوقيت المتجر) | عدّادات اليوم | لا |

---

## B — الحركات (Moves)

### B1 — السحب (POST /api/confirmation/pull) بالترتيب

| الحالة (case) | من الكود (file:line) | شو بيغطيها بالمحرر اليوم | ناقص؟ |
|---|---|---|---|
| باب السحب + صلاحية `confirmation.pull` | `api/confirmation/pull/route.ts:41` | — | لا |
| حجز طلب الزبون العائد لمن اشتغلت عليه (job كل 120ث) | pull/route.ts:45؛ reserve-returning-customers.ts:34 | ما في | جزئي — M12 (خارج القواعد) |
| كنس فلتر الاستقبال (رقم مكرر/غريب) | pull/route.ts:48 | ما في | لا (إعدادات الاستقبال) |
| فلتر التوجيه «هالطلبات بس لهالموظفات» | pull/route.ts:59 | ما في (شاشة قواعد قديمة `/confirmation/rules`) | جزئي — بيتقاطع مع المحرر لكن ما بيتشاركوا |
| `centerPickFor`: MANUAL ← يرجع null | CC/center-pull.ts:97 | شاشة `/confirmation/distribution` | لا |
| لا شي محفوظ وبلا إشارات ← null | CC/center-pull.ts:100 | — | لا |
| مفتاح `agent-flow` طافي ← null | CC/center-pull.ts:102؛ CC/agent-flow.ts:14 | `settings/confirmation-center/agent-flow` | لا |
| المحرك شغّال (hint && rulesEngineOn، بلا كاش) | CC/center-pull.ts:108؛ RE/engine-switch.ts:12 | مفتاح المحرك (افتراضي OFF: RE/model.ts:687) | لا |
| استرجاع بالسحب (`winback.pull` افتراضي **OFF**) | CC/center-pull.ts:111,170؛ RE/engine-switch.ts:29 | `PUT rules-engine/switch {winbackPull}` | لا — **يبقى OFF** حسب المالك |
| سلال افتراضية 4 لما الاسترجاع ON ولا pullOrder | CC/center-pull.ts:118 | `WINBACK_NEW/OLD` (WIRED) | لا |
| المحرك بيوزّع أول، null ← `decidePull` | CC/center-pull.ts:125-131 | أفعال `PULL`,`QUOTA`,`SWITCH_RULE` (WIRED) | لا |
| ساعة إجبارية: السلة أولاً، «الجديد بيقطعها» | CC/pull-decision.ts:321-350 | ما في بالـregistry (إعداد مركز) | **نعم — M8 (مادة «سلة مُجبَرة بوقت»؛ بيعبّر عنها اليوم بقاعدة REPLACE+time.hour)** |
| أول سلة بتجاوب بتوزّع؛ الخطة بتستبدل NO_ANSWER_DUE والاسترجاع بيستبدل WINBACK | CC/center-pull.ts:265-272 | ترتيب `PULL.buckets` (سقوط للتالية) | لا |
| NEW: ما اتّصل فيه، `createdAt` تصاعدي | CC/center-pull.ts:148-151 | سلة `NEW` (WIRED) | لا |
| DEFERRED_DUE: PROMISE (cadence) ثم POSTPONED_DUE (قبل الموعد بـ`POSTPONE_LEAD_DAYS`) | CC/center-pull.ts:152-159؛ Q:1684,1784,98 | `DEFERRED_DUE` + قطعة `PROMISED_TIME` (WIRED) | جزئي — الـ2 أيام ثابتة (C) |
| NO_ANSWER_DUE: RETRY_DUE ثم OLDEST | CC/center-pull.ts:160-168؛ Q:1828 | `NO_ANSWER_DUE` + قطعة `LATE_RETRY_SHARE` | لا |
| خطة «لا رد» محفوظة: المستحق حسب الخطة + طلباتها (60 أقدم) | CC/center-pull.ts:198,206-214,229-238؛ plan-pull.ts:376,407,420 | فعل `SWITCH_PLAN` (WIRED)؛ شاشة «خطة لا رد» (PlanEditor.tsx) | لا |
| الخطة بتسدّ الاسترجاع المرنّ سابقاً | CC/center-pull.ts:252-262 | ما في | لا (داخلي) |
| WINBACK: قائمتها ← رجعت ← الأقدم بالمجمّع | CC/center-pull.ts:174-179؛ winback-pool-pull.ts:108,213 | `WINBACK_NEW`,`WINBACK_OLD`,`RETURNS` (WIRED) | لا |
| محرك: سلال قابلة للوصول، حصة≠0، سلة POSTPONE محجوبة، NOTIFY | RE/pull.ts:501-523؛ RE/effects.ts:20,23,45 | `QUOTA`,`POSTPONE`,`NOTIFY` (WIRED) | لا |
| محرك: سلة بسيطة ← دالة اليوم؛ مع فلتر/قطعة ← نافذة 200 مرتّبة | RE/pull.ts:97,388,403-421 | 8 قطع ترتيب (WIRED) + 11 معامل | لا |
| محرك: سلال الاسترجاع بس إن `takesWinback`؛ RETURNS بس إن returnsSplit | RE/pull.ts:511-512 | `RETURNS` (WIRED) | لا |
| حصص منتهية ← 404 مع جملة عربية | RE/pull.ts:525-531؛ pull/route.ts:77,87 | `AGENT_DONE_QUOTA` (WIRED) | لا |
| ISSUES ما بتتوزّع | RE/pull.ts:86 | `ISSUES` PLANNED | **نعم — M11** |
| `pullNextOrder`: تحرير المطالبات العالقة أول شي | Q:2195 (`releaseStaleClaims` Q:847) | ما في | جزئي — M12 |
| رفض: سقف اليد (500 افتراضي/5 وضع المرتجع/3 بالقاعدة) | Q:68,566,1048,2198 | ما في | **نعم — M12** |
| رفض: 40 بلا محاولة / طلب ما اتّصل فيه | Q:705-750 | ما في | نعم — M12 |
| رفض: WORK_FIRST (عليها اتصالات) | Q:2203؛ work-first.ts:369 | ما في | نعم — M12 |
| رفض: وتيرة 40/ساعة | Q:824,2207؛ confirmation-rules.ts:94 | ما في (قاعدة أرقام الموظفات القديمة) | نعم — M12 |
| الأولوية: المحجوز لإلها أولاً ثم اختيار المركز | Q:2049-2062,2213 | ما في | جزئي — M9/M12 |
| عند السقف: المحجوز لإلها بس | Q:2210,2216-2218 | ما في | M12 |
| بلا اختيار مركز: أولوية الطابور v2 (افتراضي OFF) | Q:1928-1985,2067؛ queue-priority-switch.ts:34 | شاشة «أولوية الطابور» (`settings/queue-priority:41`) | جزئي — قطعتها تشبه `LATE_RETRY_SHARE` لكن بأرقام ثابتة (C) |
| بلا مركز، سحب اليوم: NEW → PROMISE → POSTPONED_DUE → RETRY_DUE → OLDEST | Q:2073-2110؛ RE/today.ts | الأساس اللي بيقرأه المحرر (`today.golden.test.ts`) | لا |
| الاستلام: قفل لكل زبون، استرجاع واحد/زبون، IN_PROGRESS، سجل CLAIMED + why + توأم | Q:2233-2296؛ twins-follow-the-pull.ts:98 | ما في | لا (داخلي) |
| الاستلام من قائمتها يخرجه منها | Q:2237-2243 | ما في | لا |
| QUEUE_EMPTY 404 / QUEUE_BUSY 503 | pull/route.ts:87,113-121 | ما في | لا |
| استلام بالاسم «الزبون على الخط» | `api/confirmation/callback-take/route.ts:33`؛ customer-on-the-line.ts:566 | ما في | لا |
| استلام بالمعرّف (غير للموظفات: USE_THE_PULL) | `api/orders/[id]/claim/route.ts:28` | ما في | لا |
| وضع يدوي: الموظفة بتختار | `api/confirmation/distribution/manual/pick/route.ts:21` | شاشة `/confirmation/distribution` | لا |

### B2 — النتائج (OUTCOMES) اللي بتسجّلها الموظفة

(الأبواب بلا zod: if/switch على `action`.)

| الحالة (case) | من الكود (file:line) | شو بيغطيها بالمحرر اليوم | ناقص؟ |
|---|---|---|---|
| `action`: start · contact_result · confirm · reject · schedule_follow_up · resolve_follow_up · cancel | `api/orders/[id]/confirmation/route.ts:208-326` | ما في فعل نتيجة بالمحرر (المحرر بيقرر **مين تسحب شو** بس) | لا — خارج النطاق بالتصميم |
| contact_result: ANSWERED→IN_PROGRESS؛ NO_ANSWER/BUSY/WRONG_NUMBER→NO_ANSWER؛ CALLBACK_REQUESTED/OTHER→FOLLOW_UP_REQUIRED | confirmation/route.ts:219-243 | بتنقرأ كـ`order.lastOutcome` (WIRED) | جزئي — M1 (وقتها) |
| confirm → CONFIRMED (منطقة، version، حارس التوأم، حجز مخزون) | confirmation/route.ts:245-258,424,547 | ما في | لا |
| reject: PRICE_TOO_HIGH · CUSTOMER_CHANGED_MIND · CUSTOMER_DOES_NOT_WANT_PRODUCT · DUPLICATE_ORDER · WRONG_NUMBER · FAKE_ORDER · OUT_OF_SERVICE_AREA · FOUND_CHEAPER_ELSEWHERE · NO_ANSWER_3_ATTEMPTS · NO_ANSWER_5_ATTEMPTS · MODERATOR_DATA_ERROR · OTHER | confirmation/route.ts:260-285؛ confirmation-workflow.ts:56 | `order.cancelReason` (WIRED، قائمته 8 أسباب فقط: RE/registry.ts:303-312) | جزئي — القائمة ناقصها FOUND_CHEAPER_ELSEWHERE, NO_ANSWER_*, MODERATOR_DATA_ERROR |
| `NO_ANSWER_*` للنظام فقط لما الخطة شغّالة | confirmation/route.ts:273 | — | لا |
| تأجيل / نرجعله: NO_ANSWER · CUSTOMER_REQUESTED_CALLBACK · POSTPONED · FAILED_CONFIRMATION · OTHER | confirmation/route.ts:287-292,325-362؛ confirmation-workflow.ts:218؛ postpone-reasons.ts:7 | سلة `DEFERRED_DUE` + `order.promisedIn` + `PROMISED_TIME` | لا |
| سقف التأجيل (`postponeMax`) / NO_ANSWER مرفوض كتأجيل بوجود الخطة | confirmation/route.ts:332,361 | `settings/confirmation-rule` (`postponeMax` 1..5) | لا |
| إنهاء المتابعة | confirmation/route.ts:294-299 | ما في | لا |
| إلغاء (`orders.cancel`، ملاحظة ≥5، للمدير) | confirmation/route.ts:301-312,471؛ order-cancel.ts:229 | ما في | لا |
| سجل اتصال: PHONE/WHATSAPP/SMS/OTHER | `api/orders/[id]/contact-attempts/route.ts:185` | ما في | لا |
| نتيجة اتصال: ANSWERED · NO_ANSWER · BUSY · WRONG_NUMBER · CALLBACK_REQUESTED · CONFIRMED · REJECTED · MESSAGE_SENT · OPENED · UNREACHABLE · OTHER (لا-رد = NO_ANSWER,BUSY,UNREACHABLE) | contact-attempts/route.ts:188؛ confirmation-workflow.ts:224,285 | `order.lastOutcome` (WIRED) | جزئي — ملاحظة 4 |
| إثبات الاتصال: ضغطة «اتصل» عمرها ≥ 30ث (15..90) | contact-attempts/route.ts:214؛ call-proof-words.ts:17 | `settings/call-proof` | لا |
| إغلاق تلقائي عند ثالث لا-رد أو CLOSE الخطة | contact-attempts/route.ts:322-396؛ next-attempt.ts:115 | `SWITCH_PLAN` / محرر الخطة | لا — الإغلاق نفسه مش فعل |
| ضغطة لا-رد معدودة بترجّع الطلب للمجمّع (وضع المرتجع/الخطة) | contact-attempts/route.ts:417-436؛ Q:1093؛ no-answer-returns.ts:59 | شاشة الخطة + «الأرقام الأساسية» | جزئي — M12 |
| تعديل (اسم، هاتف، عنوان، منطقة، ملاحظات، بنود، سعر/خصم، قناة، postponedUntil، حالة) — لازم محاولة اتصال أول (409 CONTACT_FIRST) | `api/orders/[id]/route.ts:94-128,584,1664`؛ change-request-fields.ts:49 | ما في | لا |
| طلب تغيير بعد الختم: EDIT/CANCEL/POSTPONE (يتصاعد بعد 120 دقيقة، job/60ث) | `api/orders/[id]/change-requests/route.ts:63,66-90`؛ change-request-intent.ts:38 | ما في | لا |
| إعادة طلب بعد تعديل على شحنة (طلب جديد، القديم RETURN_REQUESTED) | `api/orders/[id]/reorder/route.ts:47-56` | ما في | لا |
| رفع مشكلة: WRONG_PHONE · WRONG_ADDRESS · WRONG_PRODUCT · MISSING_DATA · DUPLICATE · OTHER ← الطلب يرجع NEW | `api/confirmation/issues/route.ts:37-53,104,171-190` | `ISSUES` PLANNED؛ شاشة `/confirmation/issues` | **نعم — M11** |
| حل مشكلة: correct / void | `api/confirmation/issues/[id]/route.ts:23,56` | شاشة المشاكل | M11 |
| تحويل طلب لزميلة (سبب ≥3) | `api/orders/[id]/transfer/route.ts:107` | فعل `MOVE` PLANNED | **نعم — M11** |
| قفل/فك قفل التعديل | `api/orders/[id]/lock/route.ts:21,98,125` | ما في | لا |
| ملاحظات/خط زمني/محاولات توصيل | `api/orders/[id]/notes/route.ts:61`؛ `delivery-attempts/route.ts:42` | ما في | لا |
| إنشاء طلب (دخول يدوي/confirmNow/استيراد/استقبال AI) | `api/orders/route.ts:190,284`؛ `import/route.ts:94`؛ `ai-intake/route.ts:172` | ما في | لا |
| شحن: انتقال (…RETURN_REQUESTED, RETURNED, CANCELLED)، تعيين مزود/دفعة، تتبّع | `api/orders/[id]/shipping/route.ts:166,369,382,429`؛ shipping-workflow.ts:8 | سلة `RETURNS` بتتغذى منه | لا |
| مزامنة حالة الشركة (ممكن تحط RETURNED) كل 120ث | jobs/definitions/sync-courier-status.ts:48 | ما في | لا |
| استلام شحنة راجعة (ReturnReceipt) | `api/ops/returns/route.ts:235`؛ return-receipt.ts | بتصير مؤهلة لـ`RETURNS` | لا |
| تغيير العرض لطلب عادي | ما في باب مخصّص: عبر PATCH بنود أو اختيار عرض الاسترجاع (`api/confirmation/winback/card/[id]/route.ts:30`)؛ البوت/صفحات زكي بأبوابهم | ما في | لا |

### B3 — الإفراج / الإغلاق / النقل / الاسترجاع / الجداول

| الحالة (case) | من الكود (file:line) | شو بيغطيها بالمحرر اليوم | ناقص؟ |
|---|---|---|---|
| إفراج من الموظفة (DELETE claim) / سحب المدير (سبب ≥3) | `api/orders/[id]/claim/route.ts:302-427` | ما في | لا |
| إفراج 90 دقيقة عمل لطلب بلا محاولة (job 300ث + عند كل سحب) | Q:96,847,875,877؛ jobs/definitions/release-stale-claims.ts:17-18 | ما في | **نعم — M12 (C)** |
| إفراج الجولات (12 ساعة عمل بعد لا-رد / الموعد+3س / إعادة سحب 90د) | Q:933,954,1306؛ no-answer-rounds.ts:49-67 | ما في | **نعم — M12 (C)** |
| إرجاع بالخمول («الـ20 دقيقة»): 20 مع الخطة/الأولوية/القاعدة، 30 بوضع المرتجع | Q:1048,1202,1226؛ confirmation-rule.ts:30؛ returns-mode.ts:11 | شاشة `/confirmation/rules` «الأرقام الأساسية» (`settings/confirmation-rule:80`) | جزئي — شاشة، مش المحرر |
| المدير بيرجّع كومة لا-رد لزميلة (≤200) | `api/confirmation/desks/[agentId]/return-no-answer/route.ts:40`؛ return-no-answer-pile.ts:75,212 | ما في | لا |
| إرجاع مؤجّل جاء وقته للمجمّع | `api/confirmation/postponed/route.ts:136` | ما في | لا |
| نقل المدير طلب لموظفة/طابور (لوحة) | `api/confirmation/distribution/move/route.ts:57` | `MOVE` PLANNED؛ شاشة `/confirmation/distribution` | **نعم — M11** |
| توزيع يدوي / توزيع متساوي | `api/confirmation/distribution/manual/assign/route.ts:29` | شاشة التوزيع (يدوي) | لا |
| تطبيق قرارات وضع AI | `api/confirmation/ai-distribution/apply/route.ts:20`؛ CC/ai-apply.ts | وضع AI، والحَكَم بيقرأ `resolve()` عبر RE/ai-read.ts | لا |
| تبديل الوضع RULES/MANUAL/AI | `api/confirmation/distribution/mode/route.ts:84` | شاشة التوزيع | لا |
| إنهاء «عابرة»/ends job (300ث) | jobs/definitions/rules-engine-ends.ts:23 | أزرار العابرة (`rules-engine/route.ts:85-88`) | لا |
| استرجاع: عرض واحد (`offerOne`) | `api/confirmation/winback/route.ts:245`؛ winback-creator.ts:105 | شاشة قائمة الاسترجاع | لا |
| استرجاع: دفعة/إعادة تسليم | winback/route.ts:289-299 | ما في | لا |
| استرجاع: اختيار عرض بالكرت (السيرفر بيسعّر) | `winback/card/[id]/route.ts:30`؛ winback-card.ts:195 | ما في | لا |
| استرجاع: تغيير عدد القطع / «ما بدو أبداً» / قائمة يومية | `winback/list/[id]/route.ts:31`؛ `list/[id]/never/route.ts:23`؛ `winback/daily/route.ts:48` | ما في | لا |
| استرجاع: قواعد/أسعار/عروض | `winback/rule/route.ts:41`؛ `prices/route.ts:40`؛ `offers/route.ts:27` | ما في | جزئي |
| job الاسترجاع (900ث): انتهاء القائمة الشخصية بعد 3 أيام، نقل الخامل، إسقاط تلقائي، تحرير الراكد (OFF) | jobs/definitions/winback-lists.ts:26-70؛ winback-private-list.ts:35,180,263؛ winback-auto-drop.ts:39,73؛ winback-backlog-release.ts:58 | مفاتيح `winbackRules/winbackPool/winbackRelease` + `WINBACK_NEW/OLD` | جزئي — الأيام ثابتة (C) |
| إعادة إرسال شحنة راجعة = طلب بديل من الاسترجاع بعد `returnsAfterDays` وسلة RETURNS بتوزّعه | returns-from-courier.ts:28-60؛ winback-pool-pull.ts:161؛ RE/pull.ts:92 | سلة `RETURNS` (WIRED) | لا — **ما في باب إعادة إرسال مستقل** |
| إلغاء / قبول زبون على واتساب (بوت النظام): تعديل اسم/عنوان/مدينة/ملاحظات/عرض، تأكيد بـ«نعم» صريحة | whatsapp/bot/order-door.ts:229,269,302 | ما في | لا |
| دردشة صفحات زكي: تأكيد/إلغاء/عنوان/عرض/متابعة | v1/landing-chat.ts:64-70 | ما في | لا |
| سلة مهجورة: تحويل لطلب (300ث) / تنظيف (04:00) | jobs/definitions/convert-waiting-carts.ts:23؛ prune-abandoned-carts.ts:19 | ما في | لا |
| تنبيهات: مؤجّل جاء (08:00) / مرتجع راكد (09:00) — تنبيه فقط | jobs/definitions/surface-postponed.ts:21؛ stale-returns.ts:12 | `NOTIFY` (WIRED) تنبيه من القاعدة | لا |
| **حذف خطة** (قواعد: REMOVE_RULE موجود؛ خطة: لا) | RE/guard.ts:29-40؛ `api/settings/confirmation-center/rules-engine/route.ts:73-78,112-120`؛ `RE/storage.ts:504` (يوصف «انحذفت الخطة» فقط لما RESTORE)؛ `PlanEditor.tsx:38-40` (خطة لا رد فقط ترجع null) | ناقص: `SET_PLAN`/`SWITCH_PLAN` بس | **نعم — M6** |
| إيقاف قاعدة قديمة (بدون حذف) | `api/confirmation/rules/[id]/route.ts:118`؛ test «never delete» | شاشة قواعد قديمة | لا |
| LIST (قائمة) / MOVE (نقل بين السلال) | RE/registry.ts:487-503 | PLANNED | **نعم — M11** |

### B4 — شاشات المالك

| الحالة (case) | من الكود (file:line) | شو بيغطيها بالمحرر اليوم | ناقص؟ |
|---|---|---|---|
| إعدادات المركز: الوضع، ترتيب السلال، الساعات الإجبارية، خطة لا رد، المؤجّل، المشاكل | `api/settings/confirmation-center/route.ts:211`؛ `components/confirmation/rules/RulesCenter.tsx:129-153` | صفحة `/confirmation/rules` (`app/(system)/(shell)/confirmation/rules/page.tsx:18`) | جزئي — منفصلة عن المحرر |
| محرر المحرك (SAVE/EDIT/REMOVE_RULE · ASSIGN · SWITCH_RULE · SWITCH_PLAN · SET_PLAN · RESTORE · عابرة) | `api/settings/confirmation-center/rules-engine/route.ts:73-89,219`؛ RE/guard.ts:29 | `components/confirmation/rules-editor/*` | ناقص REMOVE_PLAN (M6) |
| أرقام: القاعدة، أولوية الطابور، الجولات، المرتجع، إثبات الاتصال، أوضاع الطابور | `settings/confirmation-rule/route.ts:80`؛ `queue-priority:41`؛ `no-answer-rounds:38`؛ `no-answer-returns:47`؛ `call-proof:33`؛ `queue-modes:24` | «الأرقام الأساسية» / «أولوية الطابور» | جزئي — خارج المحرر (M12) |

---

## C — الأرقام المقفولة بالكود

العمود «يتغيّر من شاشة؟»: اسم الإعداد أو «لا». العمود «ناقص؟» بيقول إذا لازم تصير إعداد للمالك.

### C1 — أهم المقفولة (لازم تصير إعدادات مالك)

| الحالة (case) | من الكود (file:line) | شو بيغطيها بالمحرر اليوم (القيمة / هل شاشة بتغيّرها) | ناقص؟ |
|---|---|---|---|
| سقف اليد لما وضع المرتجع/الأولوية طافي: بلا محاولة | `CLAIM_CAPS.withoutAttempt` Q:68 = **40** | لا | **نعم** — حد عدد الطلبات اللي ما اتّصل فيها |
| سقف اليد الكلي | `CLAIM_CAPS.total` Q:68 = **500** | لا؛ `hand` (افتراضي 3، 1..10: confirmation-rule.ts:29) بس مع وضع المرتجع/الأولوية → يناقضه | **نعم** — توحيدهم تحت `hand` |
| انتهاء استلام طلب بلا محاولة | `AUTO_RELEASE_BUSINESS_MINUTES` Q:96 = **90** دقيقة عمل | لا (غير `idleMinutes`=20 اللي بيتعدّل) | **نعم** — هاد «TTL الحقيقي» |
| رجوع التأجيل للطابور قبل موعده | `POSTPONE_LEAD_DAYS` Q:98 = **2** يوم | لا (وإعداد `returnLeadDays` محفوظ ومش مقروء — ملاحظة 3) | **نعم** |
| عائلة الجولات: فاصل الجولة / مدة بقاء اللا-رد / إعادة السحب / سماح بعد الموعد | `no-answer-rounds.ts:49,55,57,62` = 180 / 720 / 90 / 180 دقيقة عمل | لا | **نعم** |
| أقل أيام لإغلاق الجولات | `ROUND_CLOSE_MIN_DAYS` no-answer-rounds.ts:69 = 2 | لا (`minDays` 1..3 بيتعدّل؛ هاد نسخة مكررة) | نعم — دمج مع `minDays` |
| أولوية الطابور: ساعات الإعادة المتأخرة · حصة الراكد (أدنى/أعلى/افتراضي) · مخزون راكد (ساعات/عتبة/قاسم) | `QUEUE_PRIORITY` queue-priority.ts:23 = 2 · 0.25/0.5/0.37 · 48/50/5 | لا (`LATE_RETRY_SHARE` 0..100% بيتجاوزها فقط لما المحرك ON) | **نعم** |
| وتيرة السحب بالساعة | `PULL_PACE.perHour` confirmation-rules.ts:94 = **40** (نطاق 10..80 :96) | جزئي — قاعدة `pullPerHour` فقط (أرقام الموظفات) | **نعم** — إعداد متجر بسيط |
| عتبات إنذار صحة الطابور: راكد / أقدم مستحق / تغطية / بلا استلام | `QUEUE_HEALTH` queue-health-words.ts:17 = 150 / 24س / 20د / 30د | لا | **نعم** |
| حد التنبيهات اليومي للموظفة | `NOTIFY_DAILY_CAP` RE/effects.ts:20 = **5** | لا | **نعم** |
| حدّ «أول/آخر الدوام» للحدثين | `SHIFT_EDGE_MINUTES` RE/resolve.ts:179 = **60** | لا | **نعم** |
| مهلة الإسقاط التلقائي للاسترجاع | `AUTO_DROP_GRACE_DAYS` winback-auto-drop.ts:39 = 2 | لا | **نعم** |
| أيام القائمة الشخصية للاسترجاع | `LIST_DAYS` winback-private-list.ts:35 = 3 | لا | **نعم** |
| عمر القائمة اليومية للاسترجاع | `DAILY_FROM/TO_HOURS` winback-daily-words.ts:7,9 = 24 / 72 | لا | **نعم** |
| أيام «عالق» / ساعات «جديد طازج» لمراقبة اللا-رد | `STUCK_BUSINESS_DAYS` / `FRESH_NEW_HOURS` no-answer-watch.ts:35,37 = 2 / 2 | لا | نعم |
| عتبات أخرى | `AI_APPLY_MAX` CC/ai-apply.ts:56 = 40 · `CHANGE_REQUEST_SLA_MINUTES` change-requests/route.ts:63 = 120 · `TWIN_CONFIRM_WINDOW_HOURS` confirmed-twin.ts:49 = 72 · `INTAKE_WINDOW_MS` intake-flags.ts:11 = 24س · `CART_MERGE_HOURS` abandoned-cart-rules.ts:199 = 24 · `HAS_ORDER_DAYS` :207 = 7 · `AUTO_ORDER_BACKLOG_DAYS` :156 = 7 · `MAX_REPLIES_PER_HOUR` (بوت واتساب) whatsapp/bot/engine.ts:44 = 20 · `EVENING_BEFORE_END_MIN` no-answer-cadence.ts:139 = 60 | لا | نعم (الأخير «ممكن») |
| حد عدد المحاولات للمسار القديم | `NO_ANSWER_LIMIT` confirmation-workflow.ts:201 = **3** | لا (احتياطي لما المفتاح طافي؛ الافتراضي الحي 5) | لا — مسار قديم |
| وضع المرتجع القديم (يد 5 / خمول 30) | `RETURNS_MODE` returns-mode.ts:11 | لا (بيستبدلها `hand`/`idle` لما الأولوية ON) | لا — للتقاعد |

### C2 — أرقام بتتغيّر من شاشة اليوم (إعدادات المالك)

| الحالة (case) | من الكود (file:line) | شو بيغطيها بالمحرر اليوم | ناقص؟ |
|---|---|---|---|
| عدد خطوات اللا-رد (attempts) 5 · أيام الإغلاق 2 · ثواني الإثبات 30 · اليد 3 · الخمول 20 د · طازج 15 د · تأجيلات 2 | confirmation-rule.ts:26-36؛ حدودها confirmation-rule-settings.ts:82-91 (1..6 · 1..3 · 15..90 · 1..10 · 10..60 · 5..60 · 1..5) | `settings/confirmation-rule` (شاشة «الأرقام الأساسية») | لا |
| فواصل الخطوات (30/120 د) · أرضيات (8/3 س) · مراسي الصباح/المساء (11:00/19:30) | confirmation-rule.ts:31-35 | نفس الشاشة (`afterMinutes` 10..720, `floorHours` 1..24) | لا |
| أوضاع الطابور (ليل أول 09-11، ذروة الجديد 21-24) | queue-priority.ts:62؛ queue-modes-settings.ts:33 | `nightFrom/nightTo/peakFrom/peakTo` | لا |
| الاسترجاع: فترة التبريد 14 · نظرة للخلف 120 · أقصى حصة خصم 0.25 | winback.ts:146,149,152؛ حدود :212 | قاعدة الاسترجاع (`coolingDays`,`lookbackDays`,`maxDiscountShare`) | لا |
| احتفاظ السلات المهجورة 60 (7..365) | abandoned-cart-rules.ts:69-71 | إعداد الاحتفاظ | لا |
| مهلة التوجيه (30 د، 5..480) | confirmation-rules.ts:102 | قاعدة توجيه | لا |
| إعدادات الخطة: محاولات (`planAttempts` 1..6 ← حد أقصى 7 مجموعاً) · يوم · فاصل أدنى 0..720 · ساعات إجبارية (فتحة 15..480، موظفات 1..10) · أيام الاسترجاع 1..90 | CC/settings-model.ts:156-163 | شاشة المركز + محرر الخطة | لا — **سقف 7 يبقى** |
| حدود قطع/أفعال المحرر: تأجيل 1..10080 د · طازج 1..1440 · حصة % 0..100 · حصة عدد 0..10000 · عتبة الطابور 1..100000 · نص تنبيه 200 · مصادر مرتبة 50 | RE/registry.ts:411,412,425,426,432,484,493,511,514,543 | حدود تحقق | لا — أمان |

### C3 — تقنية (تبقى بالكود)

| الحالة (case) | من الكود (file:line) | القيمة | ناقص؟ |
|---|---|---|---|
| نوافذ القراءة: سحب المحرك / خطة لا رد / مجمّع الاسترجاع / عمر الاستخدام | RE/pull.ts:97,100؛ CC/center-pull.ts:198؛ winback-pool-pull.ts:39 (`WINBACK_WINDOW`) | 200 · 30 يوم · 60 · 100 | لا |
| كاش المحرك/المركز/الأوضاع/القواعد | RE/pull.ts:104؛ CC/center-pull.ts:33؛ queue-modes-settings.ts:59؛ confirmation-rule-settings.ts:225 | 30 ثانية | لا |
| محاولات استلام/معاملة | Q:2127 (maxWait 3000 · timeout 10000 ms)؛ Q:2212 (5 محاولات) | — | لا |
| دفعات الإفراج والمسح | Q:1288,1290,1292,1759,1765 | 200 / 25 / 500 / 2000 / 1500 | لا |
| سماح الضغطات | confirmation-queue.ts:1140؛ call-proof-words.ts:26,32 | 120000 ms / 2000 / 120000 | لا |
| مهام جداول | jobs/definitions: release-stale-claims 300ث · queue-health 300ث · convert-waiting-carts 300ث · winback-lists 900ث · prune 04:00 · reserve-returning 120ث · sync-courier 120ث · rules-engine-ends 300ث | — | لا |
| المنطقة الزمنية الافتراضية للجداول | jobs/schedule.ts:47 | `SCHEDULER_TZ` أو Asia/Damascus (جداول المتجر: منطقة الدولة) | لا |
| حدود تحجيم القواعد | confirmation-rules.ts:167-169 (50 موظفة / 20 دور / 80 حرف)؛ confirmation-job-roles.ts:14-17 | — | لا |
| حدود معدّل الاستدعاء (rate limits) | `api/confirmation/{rules,check,preview,fired,people,job-roles,pull-reasons}/route.ts` 30/60ث؛ `rules-editor/door.ts:19` 60؛ `distribution/*` 10-120 | — | لا |
| حدود قوائم وصفحات | queue/issues 200؛ mine 25/50؛ distribution orders 300 (3..30 يوم)؛ لوحة النقل 30/400؛ pull-reasons 7 أيام | — | لا |
| بوت واتساب والذكاء الاصطناعي | whatsapp/bot/engine.ts:40-46 (4000ms / 150000 / 5 / 8 / 20 / 40)؛ llm.ts:47 (45000)؛ CC/ai-model.ts:19-22 | — | `MAX_REPLIES_PER_HOUR` فقط (C1) |
| سقوف الاستيراد والتجربة | `api/orders/import/route.ts:28-32` (1000 صف/4MB)؛ RE/dryrun/* (3000/2000) | — | لا |

---

## أنماط المالك — هل بتتركّب من المواد الحالية (كبيانات)؟

> اختبار فقط للمواد. ما في ولا رقم من هدول مكتوب بالكود ولا بقالب. كل رقم/سلة/موظفة/شرط بيعبّيه المالك بالمحرر. الموظفة/الدور بيتحدد عند **تعيين** القاعدة (`ASSIGN`، RE/guard.ts:34).

| # | النمط | المواد الموجودة اليوم (أسماء الـregistry) | الناقص (مادة عامة) |
|---|---|---|---|
| 1 | «كل N جديد بعدين 1 لا-رد أقدم من ساعتين» | `PULL` سلتين `NEW`+`NO_ANSWER_DUE` + فلتر على السلة `order.age olderThan` + قطعة `LATE_RETRY_SHARE` (نسبة %) | **جزئي**: النسبة ≈ مش تناوب بالعدد. للتناوب بالضبط لازم **M4** (`agent.pullsSinceLast.<سلة>` ≥ N) كشرط لقاعدة تسحب من لا-رد |
| 2 | «نص لا-رد ونص جديد» لموظفة أو للكل | `LATE_RETRY_SHARE` (50%) على `NEW`+`NO_ANSWER_DUE` + تعيين لموظفة/دور/الكل (`ASSIGN`) | **لا** — مغطّى |
| 3 | «كل ساعتين، موظفة بتشتغل ساعة على لا-رد» | قاعدة REPLACE `PULL: NO_ANSWER_DUE` + جدول `RECURRING window` أو شرط `time.hour in […]` + تعيين | **جزئي**: بتنكتب كنوافذ منفصلة (قاعدة لكل نافذة) أو قائمة ساعات؛ ما في «كل N ساعة لمدة M». لو لازم نسبي لدخول الموظفة: **M8** |
| 4 | «كل ساعتين 10 لا-رد» | `QUOTA` (سلة `NO_ANSWER_DUE`، فترة `HOUR`/`RUN`/`DAY`، عدد) + نافذة `time.hour` | **جزئي**: ما في فترة «كل N دقيقة» → **M7** (أو M4 كعدّ سحبات) |
| 5 | «لما موظفة تخلّص 10 جديد، زميلة بتسحب 2 لا-رد أقدم من 6 س» | `AGENT_DONE_QUOTA` (للسحّابة نفسها)، `QUOTA` + فلتر `order.age` | **نعم — M5**: حدث/حقل على **عدّاد زميلة/الفريق** (`team.doneToday.NEW`) + إمكانية تقييده بدور |
| 6 | «2 استرجاع ملغى من يومين فأكثر» | سلة `WINBACK_NEW`/`WINBACK_OLD` + `order.age` (بسلال الاسترجاع بيحسب من تاريخ الخسارة: RE/pull.ts:323) + `QUOTA` | **جزئي**: «من الإلغاء» ضمنياً للاسترجاع فقط → **M2** لتصير صريحة وعامة. **الاسترجاع بالسحب يبقى OFF** (`winback.pull`، RE/engine-switch.ts:29) |
| 7 | «لا-رد أو مرتجع من اليوم بس» | سلتا `NO_ANSWER_DUE` + `RETURNS` + `order.age newerThan` (تقريب بالدقائق ≠ يوم تقويمي) | **نعم — M3** (`order.createdDate` + معامل «اليوم») و**M2** لتاريخ الراجع/الخسارة |
| 8 | «لا-رد فاضي قبل ما تخلص النافذة ← تنزل لسلة بعدها» | `PULL.buckets` مرتّبة (أول سلة بتجاوب بتوزّع؛ CC/center-pull.ts:265-272؛ RE/pull.ts:501-523) + `NEW_EMPTY`/`QUEUE_OVER` | **لا** — مغطّى |

---

## طريقة الفحص وحدودها

- الصفوف مبنية من قراءة الكود المباشرة ومن 3 محللين متوازيين؛ فحصت بنفسي: الـregistry كاملاً، `RE/guard.ts`, `RE/model.ts`, `RE/resolve.ts:398-420`، وعيّنة 19 سطراً من الأسطر المذكورة (كلها تطابقت).
- بقية الأسطر جاية من المحللين وما اتفتحت كلها واحد واحد؛ سطور الـjobs (`jobs/definitions/*`) وشاشات الاسترجاع بعضها من grep. إذا اختلف سطر، الحقل المسمّى هو المرجع.
- «الناقص» اتأكد منه بمقابلته مع الـregistry (لا يوجد حقل/فعل بهالاسم) ومع كود السحب (لا تُقرأ/لا تُحسب).
