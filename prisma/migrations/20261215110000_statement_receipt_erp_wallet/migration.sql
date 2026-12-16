-- «الإدارة العامة» (ERP) — S30b, the statement receipt names an ERP wallet: `statement_receipts` gets ONE nullable column and its `walletId` may now be NULL.
-- ADDITIVE ONLY, AND IT WRITES NO DATA: no backfill, no default, no index; the one constraint added (a receipt names at least one wallet) is born NOT VALID and then VALIDATEd in this same file. The foreign key to `wallets` STAYS (a null passes it); every existing row keeps its
-- local wallet and gets NULL in the new column, and is read exactly as before. Nothing writes the new column, and nothing writes a NULL `walletId`, until a country's money mode
-- (`erp.money.mode:<countryId>`) is SHADOW or ON — and every country is OFF.
--
--   erp_wallet_id   the ERP's wallet id the money landed in (a row of `erp_wallets`, not a foreign key target on purpose: the ERP is master and may stop a wallet).
--                   NULL = the order system's own wallet (`walletId`).
--   walletId        NULL only for a receipt of an ON country (the ERP wallet is then the only wallet); a SHADOW receipt keeps both.
--
-- Idempotent (IF NOT EXISTS; DROP NOT NULL on a column already nullable is a no-op). Hand-written (never `migrate dev`, never a reset). Rollback: rollback.sql beside this file.

SET lock_timeout = '5s';

ALTER TABLE "statement_receipts" ADD COLUMN IF NOT EXISTS "erp_wallet_id" TEXT;
ALTER TABLE "statement_receipts" ALTER COLUMN "walletId" DROP NOT NULL;


-- A receipt names a wallet: the order system's own (`walletId`) or the ERP's (`erp_wallet_id`), never neither. Every existing row has a local wallet, so VALIDATE passes at once.
-- NOT VALID first so the ADD takes no long scan lock; VALIDATE then only needs a light lock. Drop-if-exists first so the file can be applied twice.
ALTER TABLE "statement_receipts" DROP CONSTRAINT IF EXISTS "statement_receipts_a_wallet_check";
ALTER TABLE "statement_receipts" ADD CONSTRAINT "statement_receipts_a_wallet_check" CHECK ("walletId" IS NOT NULL OR "erp_wallet_id" IS NOT NULL) NOT VALID;
ALTER TABLE "statement_receipts" VALIDATE CONSTRAINT "statement_receipts_a_wallet_check";

RESET lock_timeout;
