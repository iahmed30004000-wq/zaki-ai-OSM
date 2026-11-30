# DEPLOY LOG — what is merged and waiting for «Redeploy»

The deployer (the owner's own session) reads this file on `main` and deploys each new line. One line per merged PR, newest at the bottom. Only the orchestrator edits this file (so it never conflicts).

A redeploy runs `prisma migrate deploy` at container start (`docker-entrypoint.sh`), so a line marked **migration** applies it. Every migration is additive and has a `rollback.sql` next to it. After each deploy: `https://crm.zakiai.io/api/health` must answer `{"status":"ok","db":"up","scheduler":"alive"}` for 10 minutes.

Rollback point before this log started: `fbb4b5e7`.

| PR | main at merge | What the owner can now see or do | Migration | Deployed? |
|---|---|---|---|---|
| #504 | `a23d245c` | رقم «مع الشحن» والتوزيع الافتتاحي بيطرحوا من الرف نفس الجرد (بوليصة مطبوعة أو انشحن) | no | — |
| #505 | `cf7197db` | أساس مركز التأكيد: مفتاح «شاشة البنات الجديدة» لكل متجر (مطفي افتراضياً = شغل اليوم بالضبط) + 3 صلاحيات (عرض/تعديل القواعد، تبديل وضع التوزيع) بنفس شاشة «الصلاحيات»؛ المشرفة بتاخد عرض القواعد + التحويل + أرقام الفريق | **yes** `20261130100000_confirmation_center_keys` (additive، `rollback.sql`) | — |
| #507 | `d7ec6314` | لا شي ظاهر: تست إعادة تشغيل السحب 7 أيام («التدفق مطفي = نفس السحب») بالـCI فقط | no | — |
| #513 | `a87f22e1` | محرّك خطة «لا رد» (وقت المحاولة الجاية + مين + «ليش»)؛ بيشتغل بس لما مفتاح البنات شغّال بالمتجر وفيه خطة محفوظة | no | — |
| #515 | `d30118ab` | API مسار الطلب و«ليش هون» لشاشة التوزيع (قراءة فقط، بلا واجهة ظاهرة لسا) | no | — |
| #516 | `8e1c0663` | السحب بيتبع مفتاح البنات: مع OFF ما في أي إعداد محفوظ بيأثر على السحب (= اليوم)؛ وضع الذكاء بيسحب بالقواعد | no | — |
| #510 | `74e5f347` | الاسترجاع: خصم لكل منتج ولكل عرض، جدول أسباب، قسم «الاسترجاع» بمركز القواعد وكرت الاسترجاع للموظفة (بيشتغل بالمتجر اللي حفظ قواعد استرجاع جديدة بس) | **yes** `20261130120000_winback_offer_terms` (عمود nullable إضافة فقط، `rollback.sql`) | — |
| #514 | `898357d8` | API شريط الموظفات لشاشة التوزيع (قراءة فقط، بلا واجهة ظاهرة لسا) | no | — |
| #517 | `468aefb0` | باب المحاولات بيسكّر الطلب عند آخر محاولة بالخطة المحفوظة (مع مفتاح البنات شغّال فقط) | no | — |
| #518 | `36e3ce70` | وثيقة فقط: `docs/agents/BACKLOG_ROWS.md` | no | — |
| #519 | `89d0f2d4` | API تبديل وضع التوزيع + شريط الوضع (يدوي/قواعد/ذكاء) مع تسجيل بالـaudit (بلا واجهة ظاهرة لسا؛ الذكاء مرفوض لحد X2) | no | — |

ملاحظة: كل اللي فوق ما بيغيّر شي على شغل البنات طالما مفتاح «شاشة البنات الجديدة» OFF (الافتراضي). الـmigration الوحيد بعد #505 هو #510.
