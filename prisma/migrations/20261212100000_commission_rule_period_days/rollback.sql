-- تراجع ج٢: يحذف الأعمدة الثلاثة (القواعد «كل N يوم» تفقد فترتها — أنهِها قبل التراجع).
ALTER TABLE "commission_rules"
  DROP COLUMN IF EXISTS "periodDays",
  DROP COLUMN IF EXISTS "periodAnchor",
  DROP COLUMN IF EXISTS "settleLagDays";
