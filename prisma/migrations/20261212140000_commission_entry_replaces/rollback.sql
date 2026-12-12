-- تراجع تصحيح قيد الفترة: يعيد الفهرس الفريد كما كان ويحذف العمود.
--
-- ⚠️ لو وُجد قيد بديل (replaces_entry_id غير فارغ) بجانب أصله المعكوس فإعادة الفهرس القديم تفشل (قيدان غير REVERSED لنفس الفترة): الفشل صريح وما بيضيع شي.
-- عندها: لا تحذف مالاً — راجع القيود البديلة يدوياً مع المالك أولاً. (القيد الأصلي يبقى بحالته وله صف سالب يعكسه، فلا يُحسب مرتين بالدفع.)
DROP INDEX IF EXISTS "commission_entries_user_period_idx";

CREATE UNIQUE INDEX IF NOT EXISTS "commission_entries_period_key_prev"
  ON "commission_entries" ("userId", "ruleId", "period_start")
  WHERE "period_start" IS NOT NULL AND "status" <> 'REVERSED';

DROP INDEX IF EXISTS "commission_entries_period_key";
ALTER INDEX "commission_entries_period_key_prev" RENAME TO "commission_entries_period_key";

ALTER TABLE "commission_entries" DROP CONSTRAINT IF EXISTS "commission_entries_replaces_entry_id_fkey";
DROP INDEX IF EXISTS "commission_entries_replaces_entry_id_key";
ALTER TABLE "commission_entries" DROP COLUMN IF EXISTS "replaces_entry_id";
