-- فهرس الترتيب/العدّ لعمولة الفترة: كل مقياس بيقرأ طلبات متجر بنافذة تاريخ (`confirmedAt` أو `deliveredAt`) — الجائزة اليومية (ج٥) بتقيس كل فرد بالدور، والتصحيح لمرتجع (CM-P1) بيعيد العدّ.
-- الموجود: (companyId, confirmationStatus) و(companyId, shippingStatus) و(companyId, createdAt) — ولا واحد بيبدأ بـ(companyId, storeId) ثم التاريخ، فالنافذة بتمشي على كل طلبات الشركة.
--
-- التطبيق: يدوي وبوقت هادئ (عند الـRedeploy ليلاً). بناء الفهرس العادي بيمسك قفل مشاركة على "orders" فالكتابة بتنتظر البناء؛ `lock_timeout` بيحدّ الانتظار على القفل مش البناء. ما استعملنا CONCURRENTLY بقصد (سابقة `20261114230000_log_table_indexes`): بناء متزامن فاشل بيخلّف فهرساً INVALID بيبقيه IF NOT EXISTS.
--
-- إضافي بحت: فهرسان عاديان، بلا عمود ولا بيانات ولا حذف. IF NOT EXISTS فيعاد تشغيله بأمان. طلبات بالآلاف فالبناء لحظات؛ مهلة القفل ٥ ثوانٍ فلو في كتابة طويلة بتفشل الهجرة بلا أذى وتُعاد.
SET lock_timeout = '5s';

CREATE INDEX IF NOT EXISTS "orders_companyId_storeId_confirmedAt_idx" ON "orders" ("companyId", "storeId", "confirmedAt");
CREATE INDEX IF NOT EXISTS "orders_companyId_storeId_deliveredAt_idx" ON "orders" ("companyId", "storeId", "deliveredAt");

RESET lock_timeout;
