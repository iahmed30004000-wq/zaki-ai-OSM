-- Rollback for 20261207235000_piece_correction.
-- Run ONLY after the code that reads these columns/tables is reverted. It DROPS the audit and the requests (their data is lost —
-- export them first if any exist: SELECT * FROM order_piece_corrections / piece_change_requests). It does NOT undo stock that was
-- already moved by a correction or a successor receipt: those are ordinary variant rows and ledger lines and stay.
-- Removes only the grant rows that migration wrote (ids starting with 'pc7-'); a row the owner saved since has a new id and stays.
DELETE FROM "role_permission_defaults" WHERE "id" LIKE 'pc7-%';
DELETE FROM "role_permissions"         WHERE "id" LIKE 'pc7-%';
DROP TABLE IF EXISTS "piece_change_requests";
DROP TABLE IF EXISTS "order_piece_corrections";
ALTER TABLE "products" DROP CONSTRAINT IF EXISTS "products_successor_product_id_fkey";
ALTER TABLE "products" DROP COLUMN IF EXISTS "successor_product_id";
ALTER TABLE "products" DROP COLUMN IF EXISTS "piece_correction";
ALTER TABLE "stores" DROP COLUMN IF EXISTS "real_colours_before";
DELETE FROM "_prisma_migrations" WHERE "migration_name" = '20261207235000_piece_correction';
