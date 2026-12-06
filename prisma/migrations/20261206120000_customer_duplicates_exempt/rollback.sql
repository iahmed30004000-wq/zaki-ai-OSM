-- Rollback: redeploy the old release. That is enough: it never reads the columns.
-- Run this file only to remove the schema too. CAUTION: an older release (or this one with the duplicates rule on) decides again about every customer
-- that was marked «جملة» — a wholesale buyer's second identical order would be cancelled as a duplicate. Switch the duplicates rules off first if the old
-- release is going to run, or note who was marked: `SELECT id FROM "customers" WHERE "duplicatesExemptAt" IS NOT NULL;`
ALTER TABLE "customers" DROP COLUMN IF EXISTS "duplicatesExemptById";
ALTER TABLE "customers" DROP COLUMN IF EXISTS "duplicatesExemptAt";
DELETE FROM "_prisma_migrations" WHERE "migration_name" = '20261206120000_customer_duplicates_exempt';
