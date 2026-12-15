-- Rollback of 20261216100000_payout_erp_fields.
-- ⚠️ Before rolling back, put every country's money mode (`erp.money.mode:<countryId>`) back to OFF. A payout or payslip paid from an ERP wallet has NO local wallet:
-- the old code cannot read which wallet that was, and the NOT NULL below cannot come back while such a row exists. THE GUARD AT THE TOP STOPS THE WHOLE SCRIPT FIRST, before anything is dropped
-- (this script is one statement list: nothing below runs after the exception), so no payout is ever given a made-up wallet and no column holding the ERP wallet is lost.
-- When it stops: leave the columns as they are and ask the owner what to do with those rows. After a clean rollback what was in the two new columns is lost.
DO $$
DECLARE n integer;
BEGIN
  SELECT (SELECT count(*) FROM "commission_payouts" WHERE "walletId" IS NULL) + (SELECT count(*) FROM "payslips" WHERE "wallet_id" IS NULL) INTO n;
  IF n > 0 THEN
    RAISE EXCEPTION 'S31 rollback refused: % payout/payslip row(s) were paid from an ERP wallet and have no local wallet. Nothing was changed.', n;
  END IF;
END $$;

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
