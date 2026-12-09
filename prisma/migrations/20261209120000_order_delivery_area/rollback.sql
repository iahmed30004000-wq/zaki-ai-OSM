-- Rollback: redeploy the old release. That is enough: it never reads the columns.
-- Run this file only to remove the schema too. CAUTION: it DELETES the areas girls chose after this release — they are not stored anywhere else.
-- Keep them first if they matter: `SELECT "id", "deliveryArea", "deliveryAreaRef" FROM "orders" WHERE "deliveryArea" IS NOT NULL;`
ALTER TABLE "orders" DROP COLUMN IF EXISTS "deliveryAreaRef";
ALTER TABLE "orders" DROP COLUMN IF EXISTS "deliveryArea";
DELETE FROM "_prisma_migrations" WHERE "migration_name" = '20261209120000_order_delivery_area';
