-- «الإدارة العامة» (ERP) — S29, the store expense: four NULLABLE columns on `expenses`, so an expense typed in a store can name the ERP wallet it left,
-- the ERP expense type, an optional commission and where its announcement stands.
-- ADDITIVE ONLY, AND IT WRITES NO DATA: no backfill, no default, no NOT NULL, no index, no foreign key (the wallet and the type are rows of the ERP's mirror,
-- `erp_wallets` / `erp_expense_types`, whose key is (company_id, id) — not a foreign key target of this table on purpose: the ERP is master and may stop a wallet).
-- Every existing row keeps NULL in all four and is read exactly as before; nothing reads them until a country's money mode (`erp.money.mode:<countryId>`) is SHADOW or ON,
-- and every country is OFF. Idempotent (IF NOT EXISTS). Hand-written (never `migrate dev`, never a reset). Rollback: rollback.sql beside this file.
--
--   erp_wallet_id      the ERP's wallet id the money left (a row of `erp_wallets`); NULL = the order system's own wallet (`wallet_id`) or none
--   erp_type_id        the ERP's expense type id (a row of `erp_expense_types`)
--   commission_amount  the optional commission of the payment, same precision as the other money columns of the order system (14,3)
--   sync_state         where the announcement stands: 'SENT' (written to the outbox with the row) · 'NOT_SENT' (SHADOW with no ERP fields, or the link off) · 'VOIDED' (`expense.voided` written)

SET lock_timeout = '5s';

ALTER TABLE "expenses" ADD COLUMN IF NOT EXISTS "erp_wallet_id" TEXT;
ALTER TABLE "expenses" ADD COLUMN IF NOT EXISTS "erp_type_id" TEXT;
ALTER TABLE "expenses" ADD COLUMN IF NOT EXISTS "commission_amount" DECIMAL(14,3);
ALTER TABLE "expenses" ADD COLUMN IF NOT EXISTS "sync_state" TEXT;

RESET lock_timeout;
