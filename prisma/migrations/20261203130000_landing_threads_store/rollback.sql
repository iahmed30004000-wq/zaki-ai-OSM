-- Rollback: redeploy the previous release. That is enough: it reads "storeId" on no staff screen, and every thread is
-- shown to everyone again, as before.
-- This migration only filled empty "storeId" / "countryId" values; which ones it filled is not recorded, and an empty
-- value is not wanted back by anything, so there is nothing to undo in the data. Only the migration's row, if it must run
-- again:
DELETE FROM "_prisma_migrations" WHERE "migration_name" = '20261203130000_landing_threads_store';
