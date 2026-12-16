-- Rollback of 20261215110000_statement_receipt_erp_wallet.
-- ⚠️ It REFUSES (fails loudly, changes nothing) while any receipt has no local wallet: those are the receipts of an ON country, whose only wallet is the ERP's, and putting NOT NULL back
-- would lose them or invent a wallet. Put every country's money mode back to OFF first, and move or delete those receipts by hand; then run this again.
-- What is dropped with the column — which ERP wallet a receipt landed in — is lost; the receipt rows themselves stay.
SET lock_timeout = '5s';

DO $$
DECLARE n integer;
BEGIN
  SELECT count(*) INTO n FROM "statement_receipts" WHERE "walletId" IS NULL;
  IF n > 0 THEN
    RAISE EXCEPTION 'rollback refused: % statement receipt(s) have no local wallet (they live in an ERP wallet). Nothing was changed.', n;
  END IF;
  ALTER TABLE "statement_receipts" DROP CONSTRAINT IF EXISTS "statement_receipts_a_wallet_check";
  ALTER TABLE "statement_receipts" ALTER COLUMN "walletId" SET NOT NULL;
  ALTER TABLE "statement_receipts" DROP COLUMN IF EXISTS "erp_wallet_id";
END $$;

RESET lock_timeout;
