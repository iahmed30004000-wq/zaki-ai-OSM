-- نسبة المشرف (ج٤ من خطة العمولة): «المشرفة تأخذ ٢٠٪ مما حصّلته بناتها» — من تحت من، ورابط كل حصّة بالقيد الذي أخذت نسبته.
--
-- إضافي بالكامل: جدول جديد، وعمود NULLABLE على القيود (الفارغ = قيد عادي = كما اليوم حرفياً). لا يُحذف شيء ولا يُغيَّر نوع عمود.
CREATE TABLE IF NOT EXISTS "commission_supervisions" (
  "id" TEXT NOT NULL,
  "companyId" TEXT NOT NULL,
  "storeId" TEXT NOT NULL,
  "supervisorId" TEXT NOT NULL,
  "memberId" TEXT NOT NULL,
  "validFrom" TIMESTAMP(3) NOT NULL,
  "validTo" TIMESTAMP(3),
  "createdById" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "commission_supervisions_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "commission_supervisions_companyId_storeId_supervisorId_idx"
  ON "commission_supervisions" ("companyId", "storeId", "supervisorId");
CREATE INDEX IF NOT EXISTS "commission_supervisions_companyId_storeId_memberId_idx"
  ON "commission_supervisions" ("companyId", "storeId", "memberId");

ALTER TABLE "commission_entries" ADD COLUMN IF NOT EXISTS "source_entry_id" TEXT;
DO $$ BEGIN
  ALTER TABLE "commission_entries"
    ADD CONSTRAINT "commission_entries_source_entry_id_fkey"
    FOREIGN KEY ("source_entry_id") REFERENCES "commission_entries"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
-- حصّة واحدة لكل (قاعدة، قيد مصدر): المهمة قد تُعاد ولا يجوز أن تدفع مرتين. الفراغ (قيد عادي) لا يتعارض مع بعضه في Postgres.
CREATE UNIQUE INDEX IF NOT EXISTS "commission_entries_team_share_key"
  ON "commission_entries" ("ruleId", "source_entry_id");

-- عضو واحد تحت مشرفة واحدة مفتوحة بوقت واحد، وقاعدة نسبة مشرف واحدة سارية لكل مشرفة: يضمنها الفهرس نفسه (الفحص بالـAPI قراءة، والقراءة لقطة — حفظان معاً يمرّان كلاهما).
CREATE UNIQUE INDEX IF NOT EXISTS "commission_supervisions_one_open_key"
  ON "commission_supervisions" ("companyId", "storeId", "memberId")
  WHERE "validTo" IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS "commission_rules_one_team_percent_key"
  ON "commission_rules" ("companyId", "store_id", "appliesToUserId")
  WHERE "type" = 'TEAM_PERCENT' AND "isActive" = true;
