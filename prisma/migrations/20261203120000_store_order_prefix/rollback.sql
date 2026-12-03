-- Rollback: redeploy the old release. That is enough: it never reads the column and numbers on the country's «ORD».
-- Run this file only to remove the schema too. No order row is touched: orders numbered «SY1-…»/«JO1-…» keep their numbers.
DROP INDEX IF EXISTS "stores_companyId_orderPrefix_key";
ALTER TABLE "stores" DROP COLUMN IF EXISTS "orderPrefix";
DELETE FROM "_prisma_migrations" WHERE "migration_name" = '20261203120000_store_order_prefix';
