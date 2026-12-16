-- عمولة الطلب بعد «تراجع عن التسليم» ثم تسليم حقيقي (A-081 / RV2229).
--
-- التراجع ما بيغيّر القيد الأصلي: بيكتب صفاً سالباً REVERSED يشير إليه (reversalOfId)، والأصلي يبقى ACCRUED. الفهرس الفريد القديم على
-- (orderId, userId, status) ما كان يترك محلاً لقيد ACCRUED جديد للتسليم الثاني (الأصلي المعكوس قاعد ACCRUED)، ولا لصف REVERSED ثانٍ لتراجع ثانٍ.
-- البديل: نفس المفتاح، لكن على الأصول فقط — لا صفوف العكس (لكل قيد عكس واحد أصلاً: "commission_entries_reversalOfId_key")، ولا القيد الجديد
-- الذي يحلّ محلّ قيد معكوس (يسمّيه بـ replaces_entry_id، ولكل قيد معكوس بديل واحد أصلاً: "commission_entries_replaces_entry_id_key").
-- والفهرس العادي (غير الفريد) على نفس الأعمدة يبقى لكل قراءة بـ orderId (الاحتساب، العكس، التسوية، خط الربح، مهمة الليل، حذف الطلب المتسلسل):
-- الفهرس الجزئي ما بيخدمها لأن استعلاماتها ما بتذكر شرطه.
--
-- إضافي: لا عمود ولا بيانات ولا UPDATE/DELETE — فهارس فقط. الفهرس الفريد الجديد شرطه أضيق من القديم (مجموعة جزئية من الصفوف بنفس المفتاح)،
-- فكل صف قائم يستوفيه والبناء لا يفشل بسبب بيانات. الجديدان يُبنيان أولاً ثم يُزال القديم، فلا لحظة بلا حماية ولا بلا فهرس للقراءة.
-- إزالة فهرس وبناء غيره لا يمسّ أي صف: الفهرس نسخة مرتّبة من أعمدة موجودة، والجدول نفسه لا يتغيّر.
--
-- ⚠️ وقت التطبيق: الكتابة على commission_entries بتستنى طول ما الفهرسين عم ينبنوا (CREATE INDEX بلا CONCURRENTLY، داخل معاملة الهجرة).
-- طبّقها بوقت هادي، بعيد عن مهمة احتساب العمولة الساعة 23:00 وعن الموافقة على كشوفات التحصيل.
-- ⚠️ لو تعذّر القفل بـ٥ ثوانٍ (lock_timeout) المعاملة بتنلغى وما بيتغيّر ولا فهرس — بس prisma بيسجّل الهجرة فاشلة، و`docker-entrypoint.sh`
-- (set -e) بيوقف كل إقلاع بعدها (P3009) لحد ما حدا يشغّل من حاوية التطبيق:
--   npx prisma migrate resolve --rolled-back 20261216120000_commission_entry_order_live_key
-- وبعدها Redeploy بوقت أهدأ.
SET lock_timeout = '5s';

CREATE INDEX IF NOT EXISTS "commission_entries_orderId_userId_status_idx"
  ON "commission_entries" ("orderId", "userId", "status");

-- بلا IF NOT EXISTS: فهرس قديم بنفس الاسم (مثلاً بناء سابق فشل وترك فهرساً غير صالح) لازم يوقّف الهجرة بصوت، مش ينحفظ بصمت.
CREATE UNIQUE INDEX "commission_entries_order_live_key"
  ON "commission_entries" ("orderId", "userId", "status")
  WHERE "reversalOfId" IS NULL AND "replaces_entry_id" IS NULL;

DROP INDEX IF EXISTS "commission_entries_orderId_userId_status_key";

RESET lock_timeout;
