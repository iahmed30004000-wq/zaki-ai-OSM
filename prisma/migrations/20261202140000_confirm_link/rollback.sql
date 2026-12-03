-- Rollback: redeploy the old release. That is enough: it ignores the new columns, and the links already sent open a 404.
-- An order confirmed through a link stays confirmed (its status, status log, contact line and reservation are the ordinary ones).
-- Run this file only to remove the schema too. It forgets which orders were answered through a link, what the customers wrote
-- under «بدي عدّل», and which numbers were proved working. No money column, line, commission or status is touched.
ALTER TABLE "orders" DROP COLUMN IF EXISTS "confirm_link_answer";
ALTER TABLE "orders" DROP COLUMN IF EXISTS "confirm_link_answered_at";
ALTER TABLE "orders" DROP COLUMN IF EXISTS "confirm_link_note";
ALTER TABLE "customers" DROP COLUMN IF EXISTS "phoneWorkingAt";
DELETE FROM "_prisma_migrations" WHERE "migration_name" = '20261202140000_confirm_link';
