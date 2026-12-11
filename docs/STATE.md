# STATE — مرجع الجلسة (اقراه أول شي بعد كل تلخيص أو انقطاع)

> ≤ 60 سطر. بيتحدّث بآخر كل خطوة. هو المرجع، مش الذاكرة. (أمر أحمد 11/12)

## المهمة الأساسية
تنفيذ خطة إصلاح تدقيق نظام الطلبات 12/2026 (`docs/audit/2026-12-oms-audit/02-fix-plan.md` على فرع `claude/oms-audit`، PR #694) خطوة خطوة بالترتيب، على `iahmed30004000-wq/zaki-ai-OSM`. خطوة = فرع = PR.

## تعريف الإنجاز (لكل خطوة)
فرع من main محدّث · الاختبار يفشل قبل الإصلاح وينجح بعده · الاختبارات القديمة خضراء · reviewers التلاتة (code/security/performance) قبل الـPR وقبل الدمج · PR بـDEFINITION OF DONE فوق وبند «noticed, not fixed» (+ `BACKLOG_P2.md`) · CI أخضر · دمج squash منّي **فقط** لو جدول الخطوة «no» على: migration · money · stock · customer data · order creation · published contract، وما بتلمس مسارات المتجر. غير هيك: PR مفتوح + «سؤال لـClaude: PR #N جاهز للفحص». بعد كل دمج سطر عربي واحد (الخطوة · الـPR · شو بتلاحظ البنات/أحمد).

## قيود ثابتة
ما بنكتب على main · ما force-push · ما بنضغط Redeploy ولا بنبعت لـ`coolify` · ما في reset لقاعدة بيانات · migration بإيدي وإضافية مع rollback وبتستنى Claude · ما بيانات زباين لنموذج خارجي · ما بنلمس مسارات المتجر (`src/app/s`, `lp`, `components/store*`, `landing*`…) · ما شغل برّا الخطة.

## الخطوة الحالية
**العمولة ج١ (عملة بالقاعدة + إجماليات لكل عملة)** — فرع `claude/commission-j1-currency-period`، migration `20261212090000_commission_rule_currency` (إضافية، nullable، rollback) بتستنى Claude. بعدها ج٢→ج٥ حسب `docs/agents/commission/PLAN.md` (PR #720)، كل واحد PR وبيستنى فحص Claude.

(سابقاً) **خيارات محرر القواعد (طلب المنسّق 14:40، أحمد)** — فرع `claude/auto-check-in`، PR مفتوح: «بداية الدوام تلقائياً» (خيار بالمتجر، ON افتراضياً) · الاسترجاع بعد 0 يوم · أزرار `rulesOn`/`sharedPool`/`release` (+ترتيب الأحدث/الأقدم) · قاعدة AGENTS.md «تأكد إنه مش موجود» · `docs/SITE-MAP.md` + `site-map.test.ts`. بلا migration ولا فلوس. العمولة (حاجز نسبة التسليم، فترة أسبوعين، نسبة مشرف، أفضل مؤكِّدة، عملة بالقاعدة) = **migration + فلوس** → وقفت وسألت Claude. المناوبات موجودة: `/confirmation/rules` ← «أدوار المتجر والمناوبات».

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
