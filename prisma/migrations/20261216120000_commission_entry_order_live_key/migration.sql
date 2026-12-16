-- عمولة الطلب بعد «تراجع عن التسليم» ثم تسليم حقيقي (A-081 / RV2229).
--
-- التراجع ما بيغيّر القيد الأصلي: بيكتب صفاً سالباً REVERSED يشير إليه (reversalOfId)، والأصلي يبقى ACCRUED. الفهرس الفريد القديم على
-- (orderId, userId, status) ما كان يترك محلاً لقيد ACCRUED جديد للتسليم الثاني (الأصلي المعكوس قاعد ACCRUED)، ولا لصف REVERSED ثانٍ لتراجع ثانٍ.
-- البديل: نفس المفتاح، لكن على الأصول فقط — لا صفوف العكس (لكل قيد عكس واحد أصلاً: "commission_entries_reversalOfId_key")، ولا القيد الجديد
-- الذي يحلّ محلّ قيد معكوس (يسمّيه بـ replaces_entry_id، ولكل قيد معكوس بديل واحد أصلاً: "commission_entries_replaces_entry_id_key").
--
-- إضافي: لا عمود ولا بيانات ولا UPDATE/DELETE — فهرس فقط. الفهرس الجديد شرطه أضيق من القديم (مجموعة جزئية من الصفوف بنفس المفتاح)، فكل صف قائم
-- يستوفيه والبناء لا يفشل بسبب بيانات. يُبنى الجديد أولاً ثم يُزال القديم، فلا لحظة بلا حماية من قيدين أصليين لنفس الطلب والشخص والحالة.
-- إزالة فهرس وبناء غيره لا يمسّ أي صف: الفهرس نسخة مرتّبة من أعمدة موجودة، والجدول نفسه لا يتغيّر.
-- لا ننتظر قفلاً طويلاً: لو تعذّر القفل بـ٥ ثوانٍ تفشل الهجرة بلا أذى وتُعاد بوقت أهدأ.
SET lock_timeout = '5s';

CREATE UNIQUE INDEX IF NOT EXISTS "commission_entries_order_live_key"
  ON "commission_entries" ("orderId", "userId", "status")
  WHERE "reversalOfId" IS NULL AND "replaces_entry_id" IS NULL;

DROP INDEX IF EXISTS "commission_entries_orderId_userId_status_key";

RESET lock_timeout;
