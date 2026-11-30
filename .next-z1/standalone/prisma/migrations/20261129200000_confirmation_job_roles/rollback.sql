-- Rollback: redeploy the old release. That is enough: it ignores the new columns and tables.
--   · a rule moved to a role kept its names, so the old release binds exactly the people it bound before;
--   · a rule written for roles only has no names (`user_ids` = [] or no `payload.toUserIds`), which the old release
--     refuses to read and leaves out — it never reads such a rule as «everyone».
-- Run this file only to remove the schema too. It forgets the job roles, their holders and the weekly schedule, and
-- which roles a rule was for. No order, customer or money row is touched.
DROP TABLE IF EXISTS "confirmation_shifts";
DROP TABLE IF EXISTS "confirmation_job_role_members";
DROP TABLE IF EXISTS "confirmation_job_roles";
ALTER TABLE "confirmation_rules" DROP COLUMN IF EXISTS "job_role_ids";
ALTER TABLE "confirmation_rules" DROP COLUMN IF EXISTS "exclude_shift_role_ids";
DELETE FROM "_prisma_migrations" WHERE "migration_name" = '20261129200000_confirmation_job_roles';
