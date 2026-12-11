-- تراجع ج٣: يحذف أعمدة الحاجز (القواعد بحاجز تصير بلا حاجز — أنهِها قبل التراجع إن لزم).
ALTER TABLE "commission_rules"
  DROP COLUMN IF EXISTS "gateMinRate",
  DROP COLUMN IF EXISTS "gateInclusive",
  DROP COLUMN IF EXISTS "gateMinSample",
  DROP COLUMN IF EXISTS "gateBelowSample";
