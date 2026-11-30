-- Rollback: redeploy the old release. That is enough: it never reads the new table.
-- Run this file only to remove the schema too. It forgets the AI mode's decision log. No order, customer or money row is
-- touched: an order a person handed over with «نفّذ الاقتراح» stays with whoever holds it, and its history lines stay.
DROP TABLE IF EXISTS "ai_distribution_decisions";
DELETE FROM "_prisma_migrations" WHERE "migration_name" = '20261130130000_ai_distribution_decisions';
