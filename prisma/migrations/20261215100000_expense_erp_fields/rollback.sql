-- Rollback of 20261215100000_expense_erp_fields: drops the four columns.
-- ⚠️ What is in them is lost: which ERP wallet and type an expense named, its commission and its announcement state. The expense rows themselves stay.
-- Before rolling back, put every country's money mode (`erp.money.mode:<countryId>`) back to OFF: an ON country's expenses live only in the ERP wallet
-- (they have no local `wallet_id`), and the old code cannot read which wallet that was.
SET lock_timeout = '5s';

ALTER TABLE "expenses" DROP COLUMN IF EXISTS "sync_state";
ALTER TABLE "expenses" DROP COLUMN IF EXISTS "commission_amount";
ALTER TABLE "expenses" DROP COLUMN IF EXISTS "erp_type_id";
ALTER TABLE "expenses" DROP COLUMN IF EXISTS "erp_wallet_id";

RESET lock_timeout;
