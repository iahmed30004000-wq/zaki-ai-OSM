-- Rollback: redeploy the old release. That is enough: it never reads the new table, and every store goes back to the
-- shared bot (re-register the shared webhook from آ«ط§ظ„ط¥ط¹ط¯ط§ط¯ط§طھ â†گ ط§ظ„ط±ط¨ط·آ» if a store's own bot had taken its place).
-- Run this file only to remove the schema too. It forgets the stores' own bot tokens. No order, message or source row is touched.
DROP TABLE IF EXISTS "store_telegram_bots";
DELETE FROM "_prisma_migrations" WHERE "migration_name" = '20261202100000_store_telegram_bots';
