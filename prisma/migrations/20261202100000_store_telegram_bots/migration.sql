-- A store's own Telegram orders bot (the owner, 2/12: every country on its own, nothing shared).
-- ADDITIVE ONLY: one new, EMPTY table. No existing table, column or row is touched, and NO ROW IS WRITTEN. Until the owner
-- gives a store a bot of its own on the settings screen, every store keeps the shared bot exactly as before.
-- Hand-written from `prisma migrate diff` (AGENTS.md: never `migrate dev`, never a reset), idempotent (IF NOT EXISTS).
-- Applied in production by `prisma migrate deploy` when the container starts.
-- Rollback: rollback.sql beside this file â€” an older release runs correctly even WITHOUT it.
CREATE TABLE IF NOT EXISTS "store_telegram_bots" (
  "id"                       TEXT         NOT NULL,
  "company_id"               TEXT         NOT NULL,
  "store_id"                 TEXT         NOT NULL,
  "bot_id"                   TEXT         NOT NULL,
  "bot_username"             TEXT,
  "bot_token_encrypted"      TEXT         NOT NULL,
  "bot_token_hint"           TEXT         NOT NULL,
  "webhook_secret_encrypted" TEXT         NOT NULL,
  "webhook_set_at"           TIMESTAMP(3),
  "updated_by_id"            TEXT,
  "created_at"               TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at"               TIMESTAMP(3) NOT NULL,
  CONSTRAINT "store_telegram_bots_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "store_telegram_bots_store_id_key" ON "store_telegram_bots" ("store_id");
CREATE UNIQUE INDEX IF NOT EXISTS "store_telegram_bots_bot_id_key" ON "store_telegram_bots" ("bot_id");
CREATE INDEX IF NOT EXISTS "store_telegram_bots_company_id_idx" ON "store_telegram_bots" ("company_id");

DO $$ BEGIN
  ALTER TABLE "store_telegram_bots"
    ADD CONSTRAINT "store_telegram_bots_store_id_fkey" FOREIGN KEY ("store_id") REFERENCES "stores"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
