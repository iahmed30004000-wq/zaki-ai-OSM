-- Rollback for 20261130100000_confirmation_center_keys.
-- Redeploying the old release is enough by itself: it asks only the old keys, which this migration never touched, and the
-- new rows are inert to it.
-- Run this file ONLY to remove the rows too, and ONLY after the code that asks for the three keys is reverted: with that code
-- in place, removing them closes the confirmation rules to everybody but the owner.
-- Removes only the rows that migration wrote (ids starting with 'cck-'), in all three places a grant lives. It also takes back
-- the supervisor role's confirmation.reassign / team.monitor WHERE THIS MIGRATION ADDED THEM; a row the role already held
-- has its own id and stays, and so does a row the owner saved again since (a new id).
DELETE FROM "user_permissions"         WHERE "id" LIKE 'cck-%';
DELETE FROM "role_permission_defaults" WHERE "id" LIKE 'cck-%';
DELETE FROM "role_permissions"         WHERE "id" LIKE 'cck-%';
DELETE FROM "_prisma_migrations" WHERE "migration_name" = '20261130100000_confirmation_center_keys';
