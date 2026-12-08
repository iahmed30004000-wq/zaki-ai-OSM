-- Rollback for 20261208120000_decide_without_call.
-- Removes only the grant rows that migration wrote (ids starting with 'dwc8-'); a row the owner saved since has a new id and stays.
-- Run ONLY after the code that asks the key is reverted (with the key gone and the gate still in the code, nobody but a full-access session could decide without a call).
-- Nothing else to undo: the migration changed no table, and CUSTOMER_CALLBACK lines already written are ordinary rows of order_contact_attempts that stay.
DELETE FROM "role_permission_defaults" WHERE "id" LIKE 'dwc8-%';
DELETE FROM "role_permissions"         WHERE "id" LIKE 'dwc8-%';
DELETE FROM "_prisma_migrations" WHERE "migration_name" = '20261208120000_decide_without_call';
