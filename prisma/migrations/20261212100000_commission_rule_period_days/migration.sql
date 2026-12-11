-- فترة «كل N يوم» على قاعدة العمولة (ج٢ من خطة العمولة): أسبوعين = 14 يوم من تاريخ بداية معلوم، وتُدفع بعد نهايتها بعدد أيام انتظار.
--
-- إضافي بالكامل وNULLABLE: الفارغ = كما اليوم حرفياً (الفترات الثابتة يومي/أسبوعي/شهري ومع كل طلب)، فكل قاعدة قائمة تبقى تعمل بلا لمسها.
ALTER TABLE "commission_rules"
  ADD COLUMN IF NOT EXISTS "periodDays" INTEGER,
  ADD COLUMN IF NOT EXISTS "periodAnchor" DATE,
  ADD COLUMN IF NOT EXISTS "settleLagDays" INTEGER;
