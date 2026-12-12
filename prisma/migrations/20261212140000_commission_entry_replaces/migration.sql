-- تصحيح قيد الفترة لمرتجع (CM-P1): القيد المعكوس لا يُعدَّل ولا يُحذف، ويحلّ محلّه قيد بمبلغ ما تساويه الفترة الآن.
--
-- ملاحظة: القيد الأصلي ما بيتغيّر (حالته تبقى ACCRUED/PAYABLE) — الصف السالب وحده REVERSED؛ لذلك الشرط الجديد (replaces_entry_id IS NULL) هو اللي بيخلّي البديل يجلس بجانب أصله.
--
-- إضافي: عمود NULLABLE (الفارغ = كل قيد قائم) ومفتاح أجنبي، ثم الفهرس الفريد للفترة يُعاد بناؤه بشرط إضافي — الجديد يُبنى (باسم مؤقت) قبل أن يُزال القديم،
-- فلا لحظة بلا حماية من الدفع المزدوج. كل قيد قائم يستوفي شرط الفهرس الجديد (عموده فارغ)، فالبناء لا يفشل بسبب بيانات.
-- لا ننتظر قفلاً طويلاً: لو تعذّر القفل بـ٥ ثوانٍ تفشل الهجرة بلا أذى وتُعاد بوقت أهدأ.
SET lock_timeout = '5s';

ALTER TABLE "commission_entries" ADD COLUMN IF NOT EXISTS "replaces_entry_id" TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS "commission_entries_replaces_entry_id_key" ON "commission_entries" ("replaces_entry_id");

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'commission_entries_replaces_entry_id_fkey') THEN
    ALTER TABLE "commission_entries"
      ADD CONSTRAINT "commission_entries_replaces_entry_id_fkey"
      FOREIGN KEY ("replaces_entry_id") REFERENCES "commission_entries"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
END $$;

-- الفهرس الجديد أولاً (اسم مؤقت)، ثم يُزال القديم، ثم يأخذ الجديد الاسم المعروف.
CREATE UNIQUE INDEX IF NOT EXISTS "commission_entries_period_key_next"
  ON "commission_entries" ("userId", "ruleId", "period_start")
  WHERE "period_start" IS NOT NULL AND "status" <> 'REVERSED' AND "replaces_entry_id" IS NULL;

DROP INDEX IF EXISTS "commission_entries_period_key";
ALTER INDEX "commission_entries_period_key_next" RENAME TO "commission_entries_period_key";

-- فهرس لقراءة التصحيح (قيود فترة شخص ما بتاريخ): بدونه القراءة بتمشي على كل قيود الشخص. إضافي، جزئي.
CREATE INDEX IF NOT EXISTS "commission_entries_user_period_idx"
  ON "commission_entries" ("userId", "period_start")
  WHERE "period_start" IS NOT NULL;

RESET lock_timeout;
