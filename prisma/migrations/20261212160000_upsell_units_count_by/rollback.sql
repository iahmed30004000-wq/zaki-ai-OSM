-- تراجع أب سيل: يحذف الأعمدة الثلاثة. ⚠️ كمية الدخول ومين رفعها تضيع (ما بتنحسب من مكان تاني) وقواعد countBy ترجع تعدّ القطع؛ قاعدة UPSELL_UNITS
-- لازم تُعطَّل أو تُحذف قبل التراجع (القارئ ما بيعود موجوداً بالكود القديم).
DROP INDEX IF EXISTS "order_items_raised_by_idx";
ALTER TABLE "commission_rules" DROP COLUMN IF EXISTS "countBy";
ALTER TABLE "order_items" DROP COLUMN IF EXISTS "raisedById";
ALTER TABLE "order_items" DROP COLUMN IF EXISTS "entryQuantity";
