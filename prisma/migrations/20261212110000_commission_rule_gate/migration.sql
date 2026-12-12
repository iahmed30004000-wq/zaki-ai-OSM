-- حاجز نسبة التسليم على قاعدة العمولة (ج٣ من خطة العمولة): «تُدفع فقط لو نسبة التسليم أكبر من 70٪».
--
-- إضافي بالكامل وNULLABLE: الفارغ = قاعدة بلا حاجز = كما اليوم حرفياً، فكل قاعدة قائمة تبقى تعمل بلا لمسها.
ALTER TABLE "commission_rules"
  ADD COLUMN IF NOT EXISTS "gateMinRate" DECIMAL(5,2),
  ADD COLUMN IF NOT EXISTS "gateInclusive" BOOLEAN,
  ADD COLUMN IF NOT EXISTS "gateMinSample" INTEGER,
  ADD COLUMN IF NOT EXISTS "gateBelowSample" VARCHAR(8);
