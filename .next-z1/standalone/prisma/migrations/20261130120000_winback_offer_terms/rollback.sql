-- Rollback: redeploy the old release. That is enough: it ignores the new column. An order made under the new rules stays an ordinary
-- win-back order of the old release (its lines, total and cost were written the way every win-back order's are).
-- Run this file only to remove the schema too. It forgets which orders were made under the new rules and which offer was picked.
-- No money column, line, commission or customer row is touched.
ALTER TABLE "orders" DROP COLUMN IF EXISTS "winbackTerms";
DELETE FROM "_prisma_migrations" WHERE "migration_name" = '20261130120000_winback_offer_terms';
