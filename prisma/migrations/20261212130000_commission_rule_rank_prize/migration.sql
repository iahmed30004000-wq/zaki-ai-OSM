-- الجائزة اليومية على قاعدة العمولة (ج٥ من خطة العمولة): «أعلى مؤكِّدة باليوم تاخد ٥٠,٠٠٠».
--
-- إضافي بالكامل وNULLABLE: الفارغ = قاعدة عادية = كما اليوم حرفياً، فكل قاعدة قائمة تبقى تعمل بلا لمسها.
ALTER TABLE "commission_rules"
  ADD COLUMN IF NOT EXISTS "rankTop" INTEGER,
  ADD COLUMN IF NOT EXISTS "rankMeasure" VARCHAR(24),
  ADD COLUMN IF NOT EXISTS "rankTie" VARCHAR(8);
