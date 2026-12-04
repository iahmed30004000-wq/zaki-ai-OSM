-- Rollback: redeploy the old release. That is enough: it never reads the column.
-- Run this file only to remove the schema too. CAUTION: an older release does NOT withhold a hidden offer — every
-- offer marked hidden becomes an ordinary bundle on the landing pages and in the quantity match. Stop (INACTIVE) the
-- hidden offers first if the old release is going to run.
ALTER TABLE "offers" DROP COLUMN IF EXISTS "hidden";
DELETE FROM "_prisma_migrations" WHERE "migration_name" = '20261204120000_offer_hidden';
