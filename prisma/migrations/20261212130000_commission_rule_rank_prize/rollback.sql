-- تراجع ج٥: يحذف أعمدة الجائزة (قاعدة «الجائزة اليومية» تفقد إعداداتها — أنهِها قبل التراجع إن لزم؛ القيود المكتوبة تبقى).
ALTER TABLE "commission_rules"
  DROP COLUMN IF EXISTS "rankTop",
  DROP COLUMN IF EXISTS "rankMeasure",
  DROP COLUMN IF EXISTS "rankTie";
