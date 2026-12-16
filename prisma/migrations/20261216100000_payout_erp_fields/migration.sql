-- «الإدارة العامة» (ERP) — S31, the staff payouts: a commission payout and a payslip can be paid from an ERP wallet, which is NOT a row of `wallets`.
-- ADDITIVE, AND IT WRITES NO DATA: no backfill, no default, no index. Four things, all about two tables (`commission_payouts`, `payslips`):
--
--   1. `erp_wallet_id` TEXT NULL   the ERP's wallet the payout was requested from (a row of `erp_wallets`; not a foreign key target on purpose — the ERP is master and may stop a wallet)
--   2. `sync_state`   TEXT NULL   'SENT' (`payout.requested` written with the row) · 'NOT_SENT' (SHADOW with no ERP wallet, or the link off); NULL = never meant to be told
--   3. the local wallet column DROP NOT NULL — a payout of a country whose money mode (`erp.money.mode:<countryId>`) is ON moves NO local wallet, so it has none to name. This only RELAXES a constraint:
--      every existing row holds a wallet and keeps it (the same shape as `20261021100000_ad_account_can_be_manual`).
--   4. a CHECK so a row can never name no wallet at all:  local wallet IS NOT NULL  OR  erp_wallet_id IS NOT NULL.
--      Every existing row has a local wallet, so it validates and changes nothing. Prisma has no syntax for a CHECK, so it lives only here. It is added NOT VALID (a brief lock, no scan) and then
--      VALIDATEd (a scan that does not block writes), so a big table is never held.
--
-- Every existing row keeps NULL in both new columns and is read exactly as before; nothing reads them until a country's money mode is SHADOW or ON, and every country is OFF.
-- Idempotent where the engine allows (IF NOT EXISTS; the CHECK is added only when absent). Hand-written (never `migrate dev`, never a reset), applied with `prisma db execute`, then recorded with
-- `prisma migrate resolve --applied`. Rollback: rollback.sql beside this file.

SET lock_timeout = '5s';

ALTER TABLE "commission_payouts" ADD COLUMN IF NOT EXISTS "erp_wallet_id" TEXT;
ALTER TABLE "commission_payouts" ADD COLUMN IF NOT EXISTS "sync_state" TEXT;
ALTER TABLE "commission_payouts" ALTER COLUMN "walletId" DROP NOT NULL;

ALTER TABLE "payslips" ADD COLUMN IF NOT EXISTS "erp_wallet_id" TEXT;
ALTER TABLE "payslips" ADD COLUMN IF NOT EXISTS "sync_state" TEXT;
ALTER TABLE "payslips" ALTER COLUMN "wallet_id" DROP NOT NULL;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'commission_payouts_names_a_wallet') THEN
    ALTER TABLE "commission_payouts"
      ADD CONSTRAINT "commission_payouts_names_a_wallet" CHECK ("walletId" IS NOT NULL OR "erp_wallet_id" IS NOT NULL) NOT VALID;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'payslips_names_a_wallet') THEN
    ALTER TABLE "payslips"
      ADD CONSTRAINT "payslips_names_a_wallet" CHECK ("wallet_id" IS NOT NULL OR "erp_wallet_id" IS NOT NULL) NOT VALID;
  END IF;
END $$;

-- Validating takes only a SHARE UPDATE EXCLUSIVE lock: reads and writes go on while the existing rows are checked (they all hold a local wallet).
RESET lock_timeout;
ALTER TABLE "commission_payouts" VALIDATE CONSTRAINT "commission_payouts_names_a_wallet";
ALTER TABLE "payslips" VALIDATE CONSTRAINT "payslips_names_a_wallet";
