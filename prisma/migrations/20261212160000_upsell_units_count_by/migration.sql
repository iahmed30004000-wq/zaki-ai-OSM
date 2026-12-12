-- أب سيل (UPSELL_UNITS) + خيار العدّ «لكل قطعة / لكل طلب مسلّم» — إضافي بحت: ثلاثة أعمدة NULLABLE بلا قيمة افتراضية ولا تعبئة + فهرس جزئي صغير.
-- الفارغ = كل سطر وكل قاعدة قائمين: سطر بلا كمية دخول لا يُحسب له أب سيل (ما في دفع بأثر رجعي)، وقاعدة بلا countBy تعدّ القطع كما كانت.
-- (order_items.entryQuantity) الكمية اللي إجا فيها السطر · (order_items.raisedById) مين رفعها · (commission_rules.countBy) UNIT | ORDER.
SET lock_timeout = '5s';

ALTER TABLE "order_items" ADD COLUMN IF NOT EXISTS "entryQuantity" INTEGER;
ALTER TABLE "order_items" ADD COLUMN IF NOT EXISTS "raisedById" TEXT;
ALTER TABLE "commission_rules" ADD COLUMN IF NOT EXISTS "countBy" VARCHAR(8);

-- فهرس جزئي للقراءة «سطور اللي رفعتها هالشخص»: العمود نادر (فقط سطور رُفعت كميتها) فالفهرس صغير جداً. إضافي، IF NOT EXISTS.
CREATE INDEX IF NOT EXISTS "order_items_raised_by_idx" ON "order_items" ("companyId", "raisedById") WHERE "raisedById" IS NOT NULL;

RESET lock_timeout;
