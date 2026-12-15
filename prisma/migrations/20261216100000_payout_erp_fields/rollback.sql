-- Rollback of 20261216100000_payout_erp_fields.
-- ⚠️ Before rolling back, put every country's money mode (`erp.money.mode:<countryId>`) back to OFF. A payout or payslip paid from an ERP wallet has NO local wallet:
-- the old code cannot read which wallet that was, and `SET NOT NULL` below FAILS while such a row exists — by design, so no payout is ever given a made-up wallet.
-- The step stops there: leave the column nullable (the old code never writes NULL into it) and ask the owner what to do with those rows. What is in the two new columns is lost.
SET lock_timeout = '5s';

ALTER TABLE "payslips" DROP CONSTRAINT IF EXISTS "payslips_names_a_wallet";
ALTER TABLE "commission_payouts" DROP CONSTRAINT IF EXISTS "commission_payouts_names_a_wallet";

ALTER TABLE "payslips" ALTER COLUMN "wallet_id" SET NOT NULL;
ALTER TABLE "commission_payouts" ALTER COLUMN "walletId" SET NOT NULL;

ALTER TABLE "payslips" DROP COLUMN IF EXISTS "sync_state";
ALTER TABLE "payslips" DROP COLUMN IF EXISTS "erp_wallet_id";
ALTER TABLE "commission_payouts" DROP COLUMN IF EXISTS "sync_state";
ALTER TABLE "commission_payouts" DROP COLUMN IF EXISTS "erp_wallet_id";

RESET lock_timeout;
