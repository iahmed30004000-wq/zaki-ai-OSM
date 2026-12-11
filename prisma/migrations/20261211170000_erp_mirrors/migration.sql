-- «الإدارة العامة» (ERP) link, step S25: the mirrors the ERP writes into the order system (02-architecture §10.2, 05 «mirror»).
-- Used only by `PUT /api/v1/erp/mirror`. Nothing existing reads them yet (the wallet and expense screens of S29/S30 will).
-- ADDITIVE: three NEW tables and two NEW nullable columns. Nothing existing is altered, moved, rewritten or deleted; no row is written by this migration.
-- Hand-written (AGENTS.md: never `migrate dev`, never a reset), idempotent. Rollback: rollback.sql beside this file — an older release ignores all of it.

-- A busy table must never freeze the order screens while this waits for its lock: fail after 3 s and be run again.
SET LOCAL lock_timeout = '3s';

-- ── Wallets of the ERP, as the order system sees them (the ERP is master; the order system never deletes, it stops) ───────────
CREATE TABLE IF NOT EXISTS "erp_wallets" (
  "company_id" TEXT NOT NULL,
  "id"         TEXT NOT NULL,          -- the ERP's wallet id
  "name"       TEXT NOT NULL,
  "currency"   TEXT NOT NULL,
  "kind"       TEXT NOT NULL,
  "country_id" TEXT,
  "is_active"  BOOLEAN NOT NULL DEFAULT TRUE,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "erp_wallets_pkey" PRIMARY KEY ("company_id", "id"),
  CONSTRAINT "erp_wallets_kind_known" CHECK ("kind" IN ('CASH', 'BANK', 'EWALLET', 'CRYPTO', 'AD_ACCOUNT'))
);

-- The stores a wallet serves (a store sees its share). Replaced as a whole for every wallet a call names.
CREATE TABLE IF NOT EXISTS "erp_wallet_stores" (
  "company_id" TEXT NOT NULL,
  "wallet_id"  TEXT NOT NULL,
  "store_id"   TEXT NOT NULL,
  CONSTRAINT "erp_wallet_stores_pkey" PRIMARY KEY ("company_id", "wallet_id", "store_id")
);
CREATE INDEX IF NOT EXISTS "erp_wallet_stores_company_id_store_id_idx" ON "erp_wallet_stores" ("company_id", "store_id");

-- The expense types the ERP keeps (the order system's expense form picks from these once S30 reads them).
CREATE TABLE IF NOT EXISTS "erp_expense_types" (
  "company_id" TEXT NOT NULL,
  "id"         TEXT NOT NULL,
  "name"       TEXT NOT NULL,
  "group_name" TEXT NOT NULL,
  "is_active"  BOOLEAN NOT NULL DEFAULT TRUE,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "erp_expense_types_pkey" PRIMARY KEY ("company_id", "id")
);

-- ── When the ERP took the row over (null = still the order system's own) ────────────────────────────────────────────────────
ALTER TABLE "countries"  ADD COLUMN IF NOT EXISTS "erp_managed_at" TIMESTAMP(3);
ALTER TABLE "warehouses" ADD COLUMN IF NOT EXISTS "erp_managed_at" TIMESTAMP(3);
