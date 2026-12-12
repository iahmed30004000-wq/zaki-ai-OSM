-- تراجع فهرسَي نافذة العمولة: يحذف الفهرسين فقط (لا بيانات ولا عمود)؛ الاستعلامات ترجع للمسح الأبطأ نفسه كما قبل.
DROP INDEX IF EXISTS "orders_companyId_storeId_confirmedAt_idx";
DROP INDEX IF EXISTS "orders_companyId_storeId_deliveredAt_idx";
