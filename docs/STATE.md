# STATE — مرجع الجلسة (اقراه أول شي بعد كل تلخيص أو انقطاع)

> ≤ 60 سطر. بيتحدّث بآخر كل خطوة. هو المرجع، مش الذاكرة. (أمر أحمد 11/12)

## المهمة الأساسية
تنفيذ خطة إصلاح تدقيق نظام الطلبات 12/2026 (`docs/audit/2026-12-oms-audit/02-fix-plan.md` على فرع `claude/oms-audit`، PR #694) خطوة خطوة بالترتيب، على `iahmed30004000-wq/zaki-ai-OSM`. خطوة = فرع = PR.

## تعريف الإنجاز (لكل خطوة)
فرع من main محدّث · الاختبار يفشل قبل الإصلاح وينجح بعده · الاختبارات القديمة خضراء · reviewers التلاتة (code/security/performance) قبل الـPR وقبل الدمج · PR بـDEFINITION OF DONE فوق وبند «noticed, not fixed» (+ `BACKLOG_P2.md`) · CI أخضر · دمج squash منّي **فقط** لو جدول الخطوة «no» على: migration · money · stock · customer data · order creation · published contract، وما بتلمس مسارات المتجر. غير هيك: PR مفتوح + «سؤال لـClaude: PR #N جاهز للفحص». بعد كل دمج سطر عربي واحد (الخطوة · الـPR · شو بتلاحظ البنات/أحمد).

## قيود ثابتة
ما بنكتب على main · ما force-push · ما بنضغط Redeploy ولا بنبعت لـ`coolify` · ما في reset لقاعدة بيانات · migration بإيدي وإضافية مع rollback وبتستنى Claude · ما بيانات زباين لنموذج خارجي · ما بنلمس مسارات المتجر (`src/app/s`, `lp`, `components/store*`, `landing*`…) · ما شغل برّا الخطة.

## الخطوة الحالية

**أربع إصلاحات مطابقة (أحمد 13/12 «تم اعتمدنا»)** — فرع/PR لكل واحد، مسودة، بالترتيب: ① #740 `claude/matching-cards-display` (عرض فقط: بطاقات منفصلة تنطوي بعد البتّ، القائمة تحفظ مكانها، أسهم للمفتوح) · ② #741 `claude/matching-return-fee` (فلوس — بيستنى مراجعة Claude قبل ready: سطر الشركة بالسالب على مرتجع = أجرة مرتجع على الإيصال، `return-fee.ts`) · ③ الجزئي = رقم الشركة · ④ تصحيح مرتجع كامل غلط حتى بعد استلام المخزن — ما بدأوا بعد. ما في migration، ما في دمج ولا نشر مني.

**مخزون «مشحون» (نموذج المالك 13/12 — الخطة `docs/agents/stock-buckets/PLAN.md` على الفرع `claude/gallant-albattani-ccuowl`، لسا ما اندمجت بـmain؛ PR-1→PR-6 + PR-7 بالترتيب، واحد بالمرة وكل واحد بعد دمج اللي قبلو)** — **PR-1 (القارئ، lib بس)** فرع `claude/stock-buckets-pr1-reader-1797186207`: `handedToCourierWhere` + `shippedForProducts` + `shippedOfVariants` + `stock-buckets.ts` (الدلاء الأربعة لكل منتج ولكل تركيبة ولكل مخزن، و«غير موزّع» = المنتج − مجموع التركيبات)، بلا migration ولا فلوس ولا شاشة؛ الدلاء رقم مشتق مش عمود. **الحالة:** مراجعتين (3 reviewers × جولتين) خلصوا وكل الإصلاحات داخلة (تعادل توقيت القطع ← «غير موزّع»، «مسلَّم» بلا OR، حارس a-bench)؛ بدّو CI أخضر ثم دمج المنسّق/المالك (التفويض ما بيشمل المخزون) وبـSTK-13/14/15 قرارات للمالك. التالي PR-2 (تقرير اليوم الأول + runbook الهودي) ثم PR-7 (نقل القطع يدوياً بين منتجين) ثم PR-3. **PR-4 وPR-7 بيكتبوا مخزون: بيوقفوا بعد الأخضر لحد مراجعة المنسّق.** PR-5/PR-6 بيلمسوا كتابة مخزون وعقد الإدارة العامة: بيستنوا المالك.

**أب سيل (PR #738، فلوس + migration — بيستنى أحمد)** — فرع `claude/commission-upsell`، أخضر على `6af179a`: مقياس `UPSELL_UNITS` + خيار «لكل قطعة / لكل طلب مسلَّم» + سطرين «أب سيل / كروس سيل» بـ«شغلي». migration `20261212160000_upsell_units_count_by` (+rollback) لازم تنطبق قبل Redeploy. ما انضرب دمج. اللي قبله: #736 و#737 مدموجين (migration 140000 و150000 بانتظار التطبيق)، #739 (صفحات المالية) مدموج.
**صفحات المالية (مدموج #739)** — فرع `claude/finance-statements-list`: قائمة الكشوف بصفحات وبحث برقم الكشف وفلتر حالة/تاريخ، عمود تاريخ، «افتح بالمطابقة»، وبحث برقم الكشف بالمطابقة. عرض وبحث فقط، بلا حساب مال ولا migration. (ج: شاشة واحدة = ربط بين الشاشتين بهالمرحلة؛ الدمج الكامل سؤال لـClaude.)
خطة العمولة (#720، `docs/agents/commission/PLAN.md`) موافَق عليها من أحمد وبتنفّذ ج١→ج٥ بالترتيب.

**العمولة CM-P1 (عكس قيد الفترة لما يرجع طلب — فلوس + migration)** — فرع `claude/commission-reverse-period`، ⚠️ **لا يُدمج ولا يُطبَّق قبل كلمة أحمد**: عمود `replaces_entry_id` (nullable، فريد، migration `20261212140000_commission_entry_replaces` + rollback؛ الفهرس الجديد بينبنى قبل ما ينشال القديم) · `commission-period-correction.ts` بعد `reverseForOrder` بمستند المرتجع وبتراجع التسليم: القيد اللي ضمّ الطلب ينعكس بقيد سالب (الأصلي ما بيتغيّر) ويُكتب بدله قيد بالقيمة الجديدة (٢٢×٥٠٠ ← ٢١×٥٠٠: ١١٬٠٠٠ ← ١٠٬٥٠٠)، الوحيد المحسوب ← عكس بلا بديل، PAID ما بينلمس. البند التالي: علامة «اليوم اتقرّر» (بلا migration)، بعدها فهرس الترتيب (migration، وقّف)، بعدها صفحات المالية.

**العمولة ج٦ (شاشات الفريق والجائزة)** — فرع `claude/commission-j6-screens` (PR #733، على main بعد نزول #732): عرض فقط — «ترتيب اليوم» ببطاقة الفترة الجارية (commission.view) و«جائزتي وحصتي» بـ«شغلي» (`/api/confirmation/shughli/standing`). بلا migration ولا حساب. #731 و#732 مدموجين ومنشورين.

**العمولة — قيد الفترة صالح للدفع (ج٤.٥، PR #731 مالي)** — فرع `claude/commission-period-payable`: `PROMOTABLE_PERIOD_ENTRY` (قيد فترة بلا طلب ← قابل للدفع لحظة كتابته؛ حصّة المشرفة تتبع مصدرها ولا تُصرف وهو معكوس) بلا migration. ⚠️ **لا يُدمج** قبل ما أحمد يشوف قفزة الأرصدة «المستحقة» (استعلام العدّ بالـPR). ج٥ (الجائزة) على فرع من main بلا اعتماد عليه.

**العمولة ج٥ (الجائزة اليومية)** — فرع `claude/commission-j5-prize` (من main، ما بتعتمد على #731): مقياس `RANK_PRIZE` على قاعدة FIXED يومية بين أفراد دور، `rankTop/rankMeasure/rankTie` + `minOrders` (migration `20261212130000_commission_rule_rank_prize` إضافية nullable + rollback، بيطبّقها Claude)، `commission-rank.ts` (الترتيب والتعادل SPLIT/ALL/EARLIEST) و`accrueRankPrize` بمهمة الساعة، خارج نسبة المشرف. قيدها قيد فترة عادي (`orderId` فاضي) ← بيتبع قرار أحمد على #731 لما ينمزج. (#731 مدموج؛ #732 بيستنى دمج وmigration من Claude.)


(مدموج #730، مطبَّق ونازل) **العمولة ج٤ (نسبة المشرف)** — فرع `claude/commission-j4-team`: جدول `commission_supervisions` (من تحت من بتواريخ، إضافي) + عمود `source_entry_id` على القيود (migration `20261212120000_commission_supervisions` + rollback، بيطبّقها Claude) · نوع `TEAM_PERCENT` (مقترح 20٪) · `commission-team.ts › accrueForTeams` بمهمة الساعة بعد قيود الأعضاء · بطاقة «نسبة المشرف» بالشاشة. ج٥ (الجائزة) بعدها. ⚠️ لقطة بالطريق: قيود الفترة (`orderId` فاضي) ما بتصير PAYABLE بباب الدفع أبداً (قديم، بيشمل ج٢/ج٣ والحصص) — سؤال لـClaude بالـPR.

(مدموج) **العمولة ج٣ (حاجز نسبة التسليم)** — فرع `claude/commission-j3-gate`: `commission-gate.ts`، أعمدة `gateMinRate/gateInclusive/gateMinSample/gateBelowSample` (migration `20261212110000_commission_rule_gate`، إضافية nullable + rollback)، القراءة بـ`accrueRuleOverSpan` قبل العدّ. ج٤ (المشرف) ثم ج٥ (الجائزة) بعدها. ج١ ج٢ مدموجين.

**العمولة ج٢ (فترة «كل N يوم»)** — فرع `claude/commission-j2-period-days` (PR #726): `periodDays`/`periodAnchor`/`settleLagDays` (migration `20261212100000_commission_rule_period_days`، إضافية nullable + rollback)، `commission-cycle.ts`، `accrueForCycles`، السماح بـ«كل طلب مسلَّم» مع فترة. ج٣→ج٥ بعدها.

ج١ (#722) وخط الربح (#724) مدموجين.

(سابقاً) **خيارات محرر القواعد** — #718 مدموج ومنشور.

## اللي انعمل
- مدموج (بلا قرار): F-01 · F-02 · F-03 · F-05 · F-06 · F-08 · F-09 نصف الإعدادات · F-13 · F-16 · F-21 · F-23 · F-31 · F-35 · F-36 (#695…#708، دمجها Claude ونشرها حتى 11:50 11/12).

## الجاية (بترتيب الخطة، بلا قرار)
F-41 · F-44 · F-48 (بعد F-13 ✓) بقيت بلا قرار. F-24 وF-50 فلوس: بيستنوا «نعم» من أحمد. F-14 بيستنى D-09/D-10. F-37 بعد F-33 (D-27). جزء المتجر من F-09 وF-32/F-41…F-44/F-46 بيمرّوا باتفاق على فرع المتجر.

## القرارات المهمة
- C-1: Coolify backup يومي شغّال. ما جاوب أحمد على أي D-/P- بعد.
- ورقة الجرد: السطر اللي شافته الأمينة بلا عدّ ما بيحمل `seenCountedAt` (الإثبات بيثبّت الجسم) — AU-F21-2 سؤال لـClaude.
- الخانات الغايبة (`onHandWas`/`shownAvailable`/`seenCountedAt`) = السلوك القديم، للتوافق والملف الذهبي.
- اختبارات بتثبّت نص المصدر/شكل الجسم بتتحدّث بنفس الـPR وبذكره.

## مستني أحمد أو Claude
- Claude: فحص مخدّم اللغة لـSerena بالبيئة (npm و`typescript-language-server@5.1.3` + شهادة الـproxy) · AU-F05-1/2 · AU-F09-1 · AU-F21-2 · AU-F31-1 · فحص يدوي بعد نشر F-03 (زر «شغّلها الآن» على نسخة النهار وشوف حجم الملف).
- أحمد: «نعم» على F-24 وF-50 · قرارات D-.

## أدوات (تذكير)
`gh pr create` ما بيشتغل ← `gh api repos/iahmed30004000-wq/zaki-ai-OSM/pulls -f title=… -f head=… -f base=main -F body=@file`. الدمج: `gh api -X PUT …/pulls/N/merge -f merge_method=squash`. تعارض `BACKLOG_P2.md` ← دمج main وربط الطرفين. CI: فحص واحد كل ~10 دقايق بـgh، بلا monitors؛ اختبارات محلية للملفات اللي اتغيّرت بس. بحث واسع ← subagent Explore؛ مخرجات طويلة ← tail/grep.
